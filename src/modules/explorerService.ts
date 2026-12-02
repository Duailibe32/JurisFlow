import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { LOGICAL_SUBFOLDERS } from '@core/triage/documentTypes';
import { normalizeNameForSearch } from '@core/validators';
import { sanitizeFtsQuery } from './searchService';
import { assertPathInsideRoot, assertSafeExportPath, publishNewFile, sanitizeWindowsFilename } from '@security/pathGuard';
import type {
  ExplorerFolderDto,
  ExplorerFolderSuggestionDto,
  ExplorerStateDto,
  ExplorerTransferResultDto,
} from '@shared/schemas/explorer';
import type { AuditService } from '@services/auditService';
import type { VaultService } from '@services/vaultService';

interface FolderRow {
  id: string;
  parent_id: string | null;
  name: string;
  client_id: string | null;
  case_id: string | null;
  is_favorite: number;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

const MAX_DEPTH = 12;

/**
 * Explorador de Documentos (1.5.0): pastas virtuais persistidas no banco SQLCipher.
 *
 * Regras de integridade:
 * - Pastas guardam apenas REFERÊNCIAS a documentos; nenhum arquivo físico é copiado ou movido no cofre.
 * - Pastas vinculadas a um cliente só aceitam documentos desse cliente (sem troca silenciosa de titular).
 * - Subpastas herdam o cliente/caso da pasta-mãe; mover entre clientes é bloqueado.
 * - Excluir pasta é lógico (lixeira) e nunca remove documentos.
 */
export class ExplorerService {
  public constructor(
    private readonly vault: VaultService,
    private readonly audit: AuditService,
  ) {}

  private getFolder(sqlite: Database.Database, id: string): FolderRow {
    const row = sqlite.prepare('SELECT * FROM explorer_folders WHERE id = ?').get(id) as FolderRow | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Pasta não encontrada.');
    return row;
  }

  private assertSiblingNameFree(sqlite: Database.Database, parentId: string | null, name: string, exceptId?: string) {
    const siblings = sqlite
      .prepare(
        `SELECT id, name FROM explorer_folders
         WHERE deleted_at IS NULL AND ${parentId ? 'parent_id = ?' : 'parent_id IS NULL'}`,
      )
      .all(...(parentId ? [parentId] : [])) as Array<{ id: string; name: string }>;
    const norm = normalizeNameForSearch(name);
    if (siblings.some((s) => s.id !== exceptId && normalizeNameForSearch(s.name) === norm)) {
      throw new AppError('CONFLICT', `Já existe uma pasta chamada "${name}" neste local.`);
    }
  }

  private assertClientCase(sqlite: Database.Database, clientId: string | null, caseId: string | null) {
    if (clientId) {
      const c = sqlite.prepare('SELECT id FROM clients WHERE id = ? AND deleted_at IS NULL').get(clientId);
      if (!c) throw new AppError('NOT_FOUND', 'Cliente vinculado à pasta não encontrado.');
    }
    if (caseId) {
      const lc = sqlite
        .prepare('SELECT client_id FROM legal_cases WHERE id = ? AND deleted_at IS NULL')
        .get(caseId) as { client_id: string } | undefined;
      if (!lc) throw new AppError('NOT_FOUND', 'Caso vinculado à pasta não encontrado.');
      if (clientId && lc.client_id !== clientId) {
        throw new AppError('SECURITY_ERROR', 'Isolamento violado: o caso pertence a outro cliente.');
      }
    }
  }

  private descendants(sqlite: Database.Database, rootId: string): string[] {
    const all = sqlite.prepare('SELECT id, parent_id FROM explorer_folders').all() as Array<{
      id: string;
      parent_id: string | null;
    }>;
    const byParent = new Map<string, string[]>();
    for (const r of all) {
      if (!r.parent_id) continue;
      const list = byParent.get(r.parent_id) ?? [];
      list.push(r.id);
      byParent.set(r.parent_id, list);
    }
    const out: string[] = [];
    const stack = [rootId];
    while (stack.length) {
      const cur = stack.pop()!;
      out.push(cur);
      for (const child of byParent.get(cur) ?? []) stack.push(child);
    }
    return out;
  }

  private depthOf(sqlite: Database.Database, folderId: string | null): number {
    let depth = 0;
    let cur = folderId;
    while (cur) {
      depth += 1;
      if (depth > MAX_DEPTH + 2) break;
      const r = sqlite.prepare('SELECT parent_id FROM explorer_folders WHERE id = ?').get(cur) as
        | { parent_id: string | null }
        | undefined;
      cur = r?.parent_id ?? null;
    }
    return depth;
  }

  private folderPath(sqlite: Database.Database, folderId: string): string {
    const parts: string[] = [];
    let cur: string | null = folderId;
    let guard = 0;
    while (cur && guard < MAX_DEPTH + 2) {
      const r = sqlite.prepare('SELECT name, parent_id FROM explorer_folders WHERE id = ?').get(cur) as
        | { name: string; parent_id: string | null }
        | undefined;
      if (!r) break;
      parts.unshift(r.name);
      cur = r.parent_id;
      guard += 1;
    }
    return parts.join(' › ');
  }

  public getState(sqlite: Database.Database): ExplorerStateDto {
    const rows = sqlite
      .prepare(
        `SELECT f.*, c.full_name AS client_name, lc.title AS case_title,
                (SELECT COUNT(*) FROM explorer_folder_items i
                   JOIN documents d ON d.id = i.document_id AND d.deleted_at IS NULL
                  WHERE i.folder_id = f.id) AS item_count
         FROM explorer_folders f
         LEFT JOIN clients c ON c.id = f.client_id
         LEFT JOIN legal_cases lc ON lc.id = f.case_id
         ORDER BY f.name COLLATE NOCASE`,
      )
      .all() as Array<FolderRow & { client_name: string | null; case_title: string | null; item_count: number }>;
    const folders: ExplorerFolderDto[] = rows.map((r) => ({
      id: r.id,
      parentId: r.parent_id,
      name: r.name,
      clientId: r.client_id,
      clientName: r.client_name,
      caseId: r.case_id,
      caseTitle: r.case_title,
      isFavorite: r.is_favorite === 1,
      archivedAt: r.archived_at,
      deletedAt: r.deleted_at,
      itemCount: r.item_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
    const itemRows = sqlite
      .prepare(
        `SELECT i.folder_id, i.document_id FROM explorer_folder_items i
         JOIN explorer_folders f ON f.id = i.folder_id AND f.deleted_at IS NULL
         ORDER BY i.added_at DESC`,
      )
      .all() as Array<{ folder_id: string; document_id: string }>;
    const items: Record<string, string[]> = {};
    for (const r of itemRows) (items[r.folder_id] ??= []).push(r.document_id);
    const favoriteDocumentIds = (
      sqlite.prepare('SELECT document_id FROM explorer_document_favorites').all() as Array<{ document_id: string }>
    ).map((r) => r.document_id);
    return { folders, items, favoriteDocumentIds };
  }

  public createFolder(
    sqlite: Database.Database,
    userId: string,
    input: { name: string; parentId?: string | null; clientId?: string | null; caseId?: string | null },
  ): ExplorerFolderDto {
    const parentId = input.parentId ?? null;
    let clientId = input.clientId ?? null;
    let caseId = input.caseId ?? null;
    if (parentId) {
      const parent = this.getFolder(sqlite, parentId);
      if (parent.deleted_at) throw new AppError('VALIDATION_ERROR', 'Não é possível criar pastas dentro da lixeira.');
      if (parent.client_id) {
        if (clientId && clientId !== parent.client_id) {
          throw new AppError('SECURITY_ERROR', 'A subpasta deve pertencer ao mesmo cliente da pasta-mãe.');
        }
        clientId = parent.client_id;
      }
      if (parent.case_id) {
        if (caseId && caseId !== parent.case_id) {
          throw new AppError('VALIDATION_ERROR', 'A subpasta deve pertencer ao mesmo caso da pasta-mãe.');
        }
        caseId = parent.case_id;
      }
      if (this.depthOf(sqlite, parentId) >= MAX_DEPTH) {
        throw new AppError('VALIDATION_ERROR', `Limite de ${MAX_DEPTH} níveis de subpastas atingido.`);
      }
    }
    this.assertClientCase(sqlite, clientId, caseId);
    this.assertSiblingNameFree(sqlite, parentId, input.name);
    const now = new Date().toISOString();
    const folderId = crypto.randomUUID();
    sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO explorer_folders (id, parent_id, name, client_id, case_id, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(folderId, parentId, input.name.trim(), clientId, caseId, userId, now, now);
      this.audit.append(sqlite, {
        userId,
        action: 'explorer.folder_created',
        entityType: 'explorer_folder',
        entityId: folderId,
        summary: { hasParent: Boolean(parentId), linkedToClient: Boolean(clientId) },
      });
    })();
    return this.getState(sqlite).folders.find((f) => f.id === folderId)!;
  }

  public renameFolder(sqlite: Database.Database, userId: string, input: { id: string; name: string }): void {
    const f = this.getFolder(sqlite, input.id);
    this.assertSiblingNameFree(sqlite, f.parent_id, input.name, f.id);
    sqlite.transaction(() => {
      sqlite
        .prepare('UPDATE explorer_folders SET name = ?, updated_at = ? WHERE id = ?')
        .run(input.name.trim(), new Date().toISOString(), f.id);
      this.audit.append(sqlite, { userId, action: 'explorer.folder_renamed', entityType: 'explorer_folder', entityId: f.id });
    })();
  }

  public moveFolder(sqlite: Database.Database, userId: string, input: { id: string; newParentId: string | null }): void {
    const f = this.getFolder(sqlite, input.id);
    if (input.newParentId) {
      if (this.descendants(sqlite, f.id).includes(input.newParentId)) {
        throw new AppError('VALIDATION_ERROR', 'Não é possível mover uma pasta para dentro dela mesma.');
      }
      const target = this.getFolder(sqlite, input.newParentId);
      if (target.deleted_at) throw new AppError('VALIDATION_ERROR', 'A pasta de destino está na lixeira.');
      if (target.client_id && f.client_id !== target.client_id) {
        throw new AppError(
          'SECURITY_ERROR',
          'Pastas só podem ser movidas dentro da estrutura do mesmo cliente (o titular nunca é alterado silenciosamente).',
        );
      }
      if (this.depthOf(sqlite, input.newParentId) + 1 > MAX_DEPTH) {
        throw new AppError('VALIDATION_ERROR', `Limite de ${MAX_DEPTH} níveis de subpastas atingido.`);
      }
    }
    this.assertSiblingNameFree(sqlite, input.newParentId, f.name, f.id);
    sqlite.transaction(() => {
      sqlite
        .prepare('UPDATE explorer_folders SET parent_id = ?, updated_at = ? WHERE id = ?')
        .run(input.newParentId, new Date().toISOString(), f.id);
      this.audit.append(sqlite, { userId, action: 'explorer.folder_moved', entityType: 'explorer_folder', entityId: f.id });
    })();
  }

  /** Duplica apenas a estrutura (pastas), nunca os documentos. */
  public duplicateStructure(sqlite: Database.Database, userId: string, folderId: string): ExplorerFolderDto {
    const root = this.getFolder(sqlite, folderId);
    const ids = this.descendants(sqlite, folderId);
    const rows = ids.map((id) => this.getFolder(sqlite, id)).filter((r) => !r.deleted_at);
    const now = new Date().toISOString();
    const map = new Map<string, string>();
    let copyName = `${root.name} (cópia)`;
    let n = 2;
    const siblingNames = (
      sqlite
        .prepare(
          `SELECT name FROM explorer_folders WHERE deleted_at IS NULL AND ${root.parent_id ? 'parent_id = ?' : 'parent_id IS NULL'}`,
        )
        .all(...(root.parent_id ? [root.parent_id] : [])) as Array<{ name: string }>
    ).map((r) => normalizeNameForSearch(r.name));
    while (siblingNames.includes(normalizeNameForSearch(copyName))) copyName = `${root.name} (cópia ${n++})`;
    sqlite.transaction(() => {
      for (const r of rows) {
        const newId = crypto.randomUUID();
        map.set(r.id, newId);
        const parent = r.id === root.id ? root.parent_id : (map.get(r.parent_id ?? '') ?? null);
        sqlite
          .prepare(
            `INSERT INTO explorer_folders (id, parent_id, name, client_id, case_id, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(newId, parent, r.id === root.id ? copyName : r.name, r.client_id, r.case_id, userId, now, now);
      }
      this.audit.append(sqlite, {
        userId,
        action: 'explorer.structure_duplicated',
        entityType: 'explorer_folder',
        entityId: folderId,
        summary: { folders: rows.length },
      });
    })();
    return this.getState(sqlite).folders.find((f) => f.id === map.get(root.id))!;
  }

  public setArchived(sqlite: Database.Database, userId: string, input: { id: string; archived: boolean }): void {
    this.getFolder(sqlite, input.id);
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      sqlite
        .prepare('UPDATE explorer_folders SET archived_at = ?, updated_at = ? WHERE id = ?')
        .run(input.archived ? now : null, now, input.id);
      this.audit.append(sqlite, {
        userId,
        action: input.archived ? 'explorer.folder_archived' : 'explorer.folder_unarchived',
        entityType: 'explorer_folder',
        entityId: input.id,
      });
    })();
  }

  /** Envia a pasta e subpastas à lixeira. Documentos permanecem intactos no cofre. */
  public trashFolder(sqlite: Database.Database, userId: string, folderId: string): number {
    this.getFolder(sqlite, folderId);
    const ids = this.descendants(sqlite, folderId);
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      const stmt = sqlite.prepare('UPDATE explorer_folders SET deleted_at = COALESCE(deleted_at, ?), updated_at = ? WHERE id = ?');
      for (const id of ids) stmt.run(now, now, id);
      this.audit.append(sqlite, {
        userId,
        action: 'explorer.folder_trashed',
        entityType: 'explorer_folder',
        entityId: folderId,
        summary: { folders: ids.length },
      });
    })();
    return ids.length;
  }

  public restoreFolder(sqlite: Database.Database, userId: string, folderId: string): void {
    const f = this.getFolder(sqlite, folderId);
    let parentId = f.parent_id;
    if (parentId) {
      const parent = sqlite.prepare('SELECT deleted_at FROM explorer_folders WHERE id = ?').get(parentId) as
        | { deleted_at: string | null }
        | undefined;
      if (!parent || parent.deleted_at) parentId = null; // restaura na raiz se a mãe ainda está na lixeira
    }
    this.assertSiblingNameFree(sqlite, parentId, f.name, f.id);
    const ids = this.descendants(sqlite, folderId);
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      sqlite.prepare('UPDATE explorer_folders SET parent_id = ? WHERE id = ?').run(parentId, folderId);
      const stmt = sqlite.prepare('UPDATE explorer_folders SET deleted_at = NULL, updated_at = ? WHERE id = ?');
      for (const id of ids) stmt.run(now, id);
      this.audit.append(sqlite, { userId, action: 'explorer.folder_restored', entityType: 'explorer_folder', entityId: folderId });
    })();
  }

  /** Remove definitivamente pastas que já estão na lixeira (somente metadados; documentos preservados). */
  public purgeFolder(sqlite: Database.Database, userId: string, folderId: string): void {
    const f = this.getFolder(sqlite, folderId);
    if (!f.deleted_at) throw new AppError('VALIDATION_ERROR', 'Envie a pasta para a lixeira antes de excluí-la definitivamente.');
    const ids = this.descendants(sqlite, folderId);
    sqlite.transaction(() => {
      for (const id of [...ids].reverse()) {
        sqlite.prepare('DELETE FROM explorer_folder_items WHERE folder_id = ?').run(id);
        sqlite.prepare('DELETE FROM explorer_folders WHERE id = ?').run(id);
      }
      this.audit.append(sqlite, {
        userId,
        action: 'explorer.folder_purged',
        entityType: 'explorer_folder',
        entityId: folderId,
        summary: { folders: ids.length, documentsPreserved: true },
      });
    })();
  }

  public toggleFolderFavorite(sqlite: Database.Database, folderId: string): boolean {
    const f = this.getFolder(sqlite, folderId);
    const next = f.is_favorite ? 0 : 1;
    sqlite.prepare('UPDATE explorer_folders SET is_favorite = ? WHERE id = ?').run(next, folderId);
    return next === 1;
  }

  public toggleDocumentFavorite(sqlite: Database.Database, documentId: string): boolean {
    const doc = sqlite.prepare('SELECT id FROM documents WHERE id = ?').get(documentId);
    if (!doc) throw new AppError('NOT_FOUND', 'Documento não encontrado.');
    const fav = sqlite.prepare('SELECT 1 FROM explorer_document_favorites WHERE document_id = ?').get(documentId);
    if (fav) {
      sqlite.prepare('DELETE FROM explorer_document_favorites WHERE document_id = ?').run(documentId);
      return false;
    }
    sqlite
      .prepare('INSERT INTO explorer_document_favorites (document_id, created_at) VALUES (?, ?)')
      .run(documentId, new Date().toISOString());
    return true;
  }

  private documentOwners(sqlite: Database.Database, documentIds: string[]) {
    const stmt = sqlite.prepare(
      `SELECT d.id, d.deleted_at, dl.client_id, dl.case_id
       FROM documents d
       LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1 AND dl.deleted_at IS NULL
       WHERE d.id = ?`,
    );
    return documentIds.map((docId) => {
      const r = stmt.get(docId) as
        | { id: string; deleted_at: string | null; client_id: string | null; case_id: string | null }
        | undefined;
      if (!r) throw new AppError('NOT_FOUND', 'Documento não encontrado.');
      return r;
    });
  }

  /** Garante que a pasta aceite os documentos sem alterar titularidade/vínculo jurídico. */
  private assertFolderAccepts(sqlite: Database.Database, folder: FolderRow, documentIds: string[]): void {
    if (folder.deleted_at) throw new AppError('VALIDATION_ERROR', 'A pasta de destino está na lixeira.');
    for (const owner of this.documentOwners(sqlite, documentIds)) {
      if (folder.client_id && owner.client_id !== folder.client_id) {
        throw new AppError(
          'SECURITY_ERROR',
          owner.client_id
            ? 'Este documento pertence a outro cliente. Pastas de cliente só aceitam documentos do próprio cliente.'
            : 'Documento sem cliente vinculado não pode ir para a pasta de um cliente. Vincule-o pela Triagem primeiro.',
        );
      }
      if (folder.case_id && owner.case_id && owner.case_id !== folder.case_id) {
        throw new AppError('SECURITY_ERROR', 'Este documento está vinculado a outro caso/processo.');
      }
    }
  }

  public transferDocuments(
    sqlite: Database.Database,
    userId: string,
    input: { fromFolderId: string | null; toFolderId: string; documentIds: string[]; mode: 'copy' | 'move' },
  ): ExplorerTransferResultDto {
    const target = this.getFolder(sqlite, input.toFolderId);
    const docIds = [...new Set(input.documentIds)];
    this.assertFolderAccepts(sqlite, target, docIds);
    if (input.mode === 'move' && !input.fromFolderId) {
      throw new AppError('VALIDATION_ERROR', 'Informe a pasta de origem para mover. Use "Adicionar à pasta" para documentos sem pasta.');
    }
    if (input.fromFolderId === input.toFolderId) return { affected: 0, undo: null };
    const now = new Date().toISOString();
    const inserted: string[] = [];
    sqlite.transaction(() => {
      const ins = sqlite.prepare(
        'INSERT OR IGNORE INTO explorer_folder_items (folder_id, document_id, added_by, added_at) VALUES (?, ?, ?, ?)',
      );
      for (const d of docIds) {
        if (ins.run(input.toFolderId, d, userId, now).changes > 0) inserted.push(d);
      }
      if (input.mode === 'move' && input.fromFolderId) {
        const del = sqlite.prepare('DELETE FROM explorer_folder_items WHERE folder_id = ? AND document_id = ?');
        for (const d of docIds) del.run(input.fromFolderId, d);
      }
      this.audit.append(sqlite, {
        userId,
        action: input.mode === 'move' ? 'explorer.documents_moved' : 'explorer.documents_added',
        entityType: 'explorer_folder',
        entityId: input.toFolderId,
        summary: { count: docIds.length, fromFolder: input.fromFolderId ?? null },
      });
    })();
    const undo =
      input.mode === 'move' && input.fromFolderId
        ? { kind: 'move' as const, fromFolderId: input.toFolderId, toFolderId: input.fromFolderId, documentIds: docIds }
        : inserted.length
          ? { kind: 'remove' as const, folderId: input.toFolderId, documentIds: inserted }
          : null;
    return { affected: docIds.length, undo };
  }

  public removeDocuments(sqlite: Database.Database, userId: string, input: { folderId: string; documentIds: string[] }): number {
    this.getFolder(sqlite, input.folderId);
    let n = 0;
    sqlite.transaction(() => {
      const del = sqlite.prepare('DELETE FROM explorer_folder_items WHERE folder_id = ? AND document_id = ?');
      for (const d of input.documentIds) n += del.run(input.folderId, d).changes;
      this.audit.append(sqlite, {
        userId,
        action: 'explorer.documents_removed_from_folder',
        entityType: 'explorer_folder',
        entityId: input.folderId,
        summary: { count: n, documentsPreserved: true },
      });
    })();
    return n;
  }

  /** Sugere pastas compatíveis (mesmo cliente) com base no tipo documental classificado na triagem. */
  public suggestFolders(sqlite: Database.Database, documentId: string): ExplorerFolderSuggestionDto[] {
    const doc = sqlite
      .prepare(
        `SELECT d.id, dl.client_id, dl.case_id, COALESCE(dl.subfolder_code, '05') AS subfolder_code,
                dc.confidence AS confidence
         FROM documents d
         LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1 AND dl.deleted_at IS NULL
         LEFT JOIN document_classifications dc ON dc.document_id = d.id
         WHERE d.id = ?`,
      )
      .get(documentId) as
      | { id: string; client_id: string | null; case_id: string | null; subfolder_code: string; confidence: number | null }
      | undefined;
    if (!doc) throw new AppError('NOT_FOUND', 'Documento não encontrado.');
    const sub = LOGICAL_SUBFOLDERS.find((s) => s.code === doc.subfolder_code);
    const subNorm = sub ? normalizeNameForSearch(sub.name) : '';
    const folders = this.getState(sqlite).folders.filter((f) => !f.deletedAt && !f.archivedAt);
    // Aprendizado: onde documentos do MESMO cliente e do MESMO tipo já foram guardados.
    const learned = new Map<string, number>();
    const learnedRows = sqlite
      .prepare(
        `SELECT fi.folder_id AS folder_id, COUNT(*) AS n
         FROM explorer_folder_items fi
         JOIN document_links dl ON dl.document_id = fi.document_id AND dl.is_primary = 1 AND dl.deleted_at IS NULL
         JOIN documents d ON d.id = fi.document_id AND d.deleted_at IS NULL
         WHERE fi.document_id <> ?
           AND COALESCE(dl.subfolder_code, '05') = ?
           AND COALESCE(dl.client_id, '') = COALESCE(?, '')
         GROUP BY fi.folder_id`,
      )
      .all(doc.id, doc.subfolder_code, doc.client_id) as Array<{ folder_id: string; n: number }>;
    for (const r of learnedRows) learned.set(r.folder_id, r.n);

    const out: Array<ExplorerFolderSuggestionDto & { score: number }> = [];
    for (const f of folders) {
      // Nunca sugerir pasta de outro cliente; documento sem cliente só vai para pastas gerais.
      if (f.clientId !== null && f.clientId !== doc.client_id) continue;
      if (f.caseId && doc.case_id && f.caseId !== doc.case_id) continue;
      // Já está na pasta: nada a sugerir.
      if (sqlite.prepare('SELECT 1 FROM explorer_folder_items WHERE folder_id = ? AND document_id = ?').get(f.id, doc.id)) continue;
      const nameNorm = normalizeNameForSearch(f.name);
      const nameMatch = subNorm.length > 0 && (nameNorm.includes(subNorm) || subNorm.includes(nameNorm));
      const caseMatch = Boolean(f.caseId && doc.case_id && f.caseId === doc.case_id);
      const habit = learned.get(f.id) ?? 0;
      if (!nameMatch && !caseMatch && habit < 2) continue;
      const sameClient = f.clientId === doc.client_id && doc.client_id !== null;
      const high = (nameMatch && sameClient && (doc.confidence ?? 0) >= 75) || (habit >= 3 && (sameClient || doc.client_id === null));
      const reasons: string[] = [];
      if (habit >= 2) reasons.push(`Você costuma guardar ${sub?.name ?? 'este tipo de documento'} aqui (${habit} documentos)`);
      if (nameMatch) reasons.push(`Tipo documental: ${sub?.name ?? 'documento'}`);
      if (caseMatch) reasons.push('Mesmo caso/processo');
      out.push({
        folderId: f.id,
        folderPath: this.folderPath(sqlite, f.id),
        confidence: high ? 'alta' : 'baixa',
        reason: reasons.join(' · '),
        score: (high ? 1000 : 0) + habit * 10 + (nameMatch ? 5 : 0) + (caseMatch ? 3 : 0),
      });
    }
    return out
      .sort((a, b) => b.score - a.score || a.folderPath.localeCompare(b.folderPath, 'pt-BR'))
      .slice(0, 8)
      .map(({ score: _score, ...s }) => s);
  }

  /**
   * Busca pelo conteúdo (texto extraído/OCR) via FTS5. Retorna só documentos ativos, com trecho destacado.
   * O renderer cruza o resultado com os documentos visíveis na pasta atual.
   */
  public searchContent(
    sqlite: Database.Database,
    input: { query: string; limit?: number },
  ): Array<{ documentId: string; snippet: string }> {
    const fts = sanitizeFtsQuery(input.query);
    if (!fts) return [];
    try {
      const rows = sqlite
        .prepare(
          `SELECT f.document_id AS document_id,
                  snippet(document_content_fts, 1, '[', ']', '…', 14) AS snippet
           FROM document_content_fts f
           JOIN documents d ON d.id = f.document_id AND d.deleted_at IS NULL
           WHERE document_content_fts MATCH ?
           ORDER BY bm25(document_content_fts) ASC
           LIMIT ?`,
        )
        .all(fts, input.limit ?? 500) as Array<{ document_id: string; snippet: string }>;
      return rows.map((r) => ({ documentId: r.document_id, snippet: r.snippet.replace(/\s+/g, ' ').trim() }));
    } catch {
      throw new AppError('INTERNAL_ERROR', 'A busca pelo conteúdo está indisponível. Tente novamente.');
    }
  }

  /** Miniaturas persistidas e ainda válidas (mesmo SHA-256 do original). */
  public getThumbnails(sqlite: Database.Database, documentIds: string[], width: number): Record<string, string> {
    const out: Record<string, string> = {};
    const stmt = sqlite.prepare(
      `SELECT t.data_url FROM explorer_thumbnails t JOIN documents d ON d.id = t.document_id
       WHERE t.document_id = ? AND t.sha256 = d.sha256 AND t.width = ?`,
    );
    for (const id of documentIds) {
      const r = stmt.get(id, width) as { data_url: string } | undefined;
      if (r) out[id] = r.data_url;
    }
    return out;
  }

  public saveThumbnail(sqlite: Database.Database, input: { documentId: string; width: number; dataUrl: string }): boolean {
    const doc = sqlite.prepare('SELECT sha256 FROM documents WHERE id = ?').get(input.documentId) as { sha256: string } | undefined;
    if (!doc) throw new AppError('NOT_FOUND', 'Documento não encontrado.');
    sqlite
      .prepare(
        `INSERT INTO explorer_thumbnails (document_id, sha256, width, data_url, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(document_id) DO UPDATE SET sha256 = excluded.sha256, width = excluded.width,
           data_url = excluded.data_url, created_at = excluded.created_at`,
      )
      .run(input.documentId, doc.sha256, input.width, input.dataUrl, new Date().toISOString());
    return true;
  }

  /** Exporta um único documento para um diretório escolhido (sem sobrescrever; fora do cofre). */
  public exportDocument(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: { documentId: string; targetDir: string },
  ): { path: string } {
    const targetRoot = assertSafeExportPath(input.targetDir, [vaultRootPath]);
    const r = sqlite
      .prepare(
        `SELECT d.vault_original_relpath, d.sha256, d.extension, d.deleted_at,
                COALESCE(dl.standardized_name, d.original_filename) AS name
         FROM documents d
         LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1 AND dl.deleted_at IS NULL
         WHERE d.id = ?`,
      )
      .get(input.documentId) as
      | { vault_original_relpath: string; sha256: string; extension: string; deleted_at: string | null; name: string }
      | undefined;
    if (!r) throw new AppError('NOT_FOUND', 'Documento não encontrado.');
    let base = sanitizeWindowsFilename(r.name, 110);
    if (!path.extname(base) && r.extension) base += r.extension;
    let dest = assertPathInsideRoot(targetRoot, base);
    let n = 2;
    while (fs.existsSync(dest)) {
      const ext = path.extname(base);
      dest = assertPathInsideRoot(targetRoot, `${path.basename(base, ext)} (${n++})${ext}`);
    }
    const bytes = this.vault.readDecrypted(vaultRootPath, dek, r.vault_original_relpath, r.sha256);
    try {
      publishNewFile(dest, bytes, [vaultRootPath]);
    } finally {
      bytes.fill(0);
    }
    this.audit.append(sqlite, {
      userId,
      action: 'explorer.document_exported',
      entityType: 'document',
      entityId: input.documentId,
    });
    return { path: dest };
  }

  /**
   * Exporta a pasta (e subpastas) para um diretório do Windows escolhido pelo usuário,
   * preservando a estrutura. Cada pasta recebe sufixo curto do identificador para impedir
   * mistura de homônimos. Nunca sobrescreve arquivos; nunca grava dentro do cofre.
   */
  public exportFolder(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: { folderId: string; targetDir: string },
  ): { rootPath: string; exportedCount: number } {
    const root = this.getFolder(sqlite, input.folderId);
    const targetRoot = assertSafeExportPath(input.targetDir, [vaultRootPath]);
    fs.mkdirSync(targetRoot, { recursive: true });
    const state = this.getState(sqlite);
    const byId = new Map(state.folders.map((f) => [f.id, f]));
    // Cada exportação ganha uma pasta-raiz própria: nunca mistura nem sobrescreve exportações anteriores.
    const rootBase = `${sanitizeWindowsFilename(root.name, 60)} [${root.id.slice(0, 8)}]`;
    let exportRoot = assertPathInsideRoot(targetRoot, rootBase);
    for (let n = 2; fs.existsSync(exportRoot); n += 1) {
      exportRoot = assertPathInsideRoot(targetRoot, `${rootBase} (${n})`);
    }
    fs.mkdirSync(exportRoot, { recursive: false });
    /** Caminho relativo à raiz da exportação (subpastas com sufixo de id para homônimos). */
    const relDir = (fid: string): string => {
      const parts: string[] = [];
      let cur: string | null = fid;
      while (cur && cur !== root.id) {
        const f = byId.get(cur);
        if (!f) break;
        parts.unshift(`${sanitizeWindowsFilename(f.name, 60)} [${f.id.slice(0, 8)}]`);
        cur = f.parentId;
      }
      return parts.length ? path.join(...parts) : '.';
    };
    const docRow = sqlite.prepare(
      `SELECT d.vault_original_relpath, d.sha256, d.extension, d.deleted_at,
              COALESCE(dl.standardized_name, d.original_filename) AS name
       FROM documents d
       LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1 AND dl.deleted_at IS NULL
       WHERE d.id = ?`,
    );
    let count = 0;
    for (const fid of this.descendants(sqlite, root.id)) {
      const f = byId.get(fid);
      if (!f || f.deletedAt) continue;
      const rel = relDir(fid);
      const destDir = rel === '.' ? exportRoot : assertPathInsideRoot(exportRoot, rel);
      fs.mkdirSync(destDir, { recursive: true });
      for (const docId of state.items[fid] ?? []) {
        const r = docRow.get(docId) as
          | { vault_original_relpath: string; sha256: string; extension: string; deleted_at: string | null; name: string }
          | undefined;
        if (!r || r.deleted_at) continue;
        let base = sanitizeWindowsFilename(r.name, 90);
        if (!path.extname(base) && r.extension) base += r.extension;
        let dest = assertPathInsideRoot(destDir, base);
        let n = 2;
        while (fs.existsSync(dest)) {
          const ext = path.extname(base);
          dest = assertPathInsideRoot(destDir, `${path.basename(base, ext)} (${n++})${ext}`);
        }
        const bytes = this.vault.readDecrypted(vaultRootPath, dek, r.vault_original_relpath, r.sha256);
        try {
          publishNewFile(dest, bytes, [vaultRootPath]);
        } finally {
          bytes.fill(0);
        }
        count += 1;
      }
    }
    this.audit.append(sqlite, {
      userId,
      action: 'explorer.folder_exported',
      entityType: 'explorer_folder',
      entityId: root.id,
      summary: { exportedCount: count },
    });
    return { rootPath: exportRoot, exportedCount: count };
  }
}
