import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { openEncryptedDatabase } from '@database/connection';
import { PHASE1_MIGRATIONS, runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { CasesService } from '@modules/casesService';
import { ChecklistsService } from '@modules/checklistsService';
import { ClientsService } from '@modules/clientsService';
import { DocumentsService } from '@modules/documentsService';
import { DocumentStudioService } from '@modules/documentStudioService';
import { ExplorerService } from '@modules/explorerService';
import { ProcessesService } from '@modules/processesService';
import { TemplatesService } from '@modules/templatesService';
import { collectFilesRecursively, IMPORT_MAX_DEPTH, TriageService } from '@modules/triageService';
import { sha256Hex } from '@security/crypto';
import { AuditService } from '@services/auditService';
import { PdfService } from '@services/pdfService';
import { VaultService } from '@services/vaultService';
import { caseCreateSchema, clientCreateSchema, processCreateSchema } from '@shared/schemas/legal';
import { explorerCreateFolderSchema, explorerFolderNameSchema } from '@shared/schemas/explorer';

/**
 * JurisFlow 1.5.0 — Explorador de Documentos (pastas virtuais no SQLCipher).
 * Dados 100% sintéticos (CPFs matematicamente válidos e fictícios; PDFs gerados no teste).
 */

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows pode manter o handle do SQLCipher por alguns ms
      }
    }
  }
});

async function makePdf(target: string, pages: Array<[number, number]>, label: string): Promise<void> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach(([w, h], i) => {
    const p = doc.addPage([w, h]);
    p.drawText(`${label} - pagina ${i + 1}`, { x: 40, y: h - 60, size: 12, font });
  });
  fs.writeFileSync(target, Buffer.from(await doc.save()));
}

function setup() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-explorer-'));
  tempDirs.push(baseDir);
  const vaultRoot = path.join(baseDir, 'vault');
  const dbDir = path.join(vaultRoot, 'db');
  fs.mkdirSync(dbDir, { recursive: true });
  const dbPath = path.join(dbDir, 'jurisflow.db');
  const dek = crypto.randomBytes(32);
  const conn = openEncryptedDatabase(dbPath, dek);
  runDatabaseMigrations(conn.sqlite, dbPath, PHASE1_MIGRATIONS);
  runDatabaseSeeds(conn.sqlite, ['civel', 'previdenciario']);

  const userId = crypto.randomUUID();
  const roleRow = conn.sqlite.prepare("SELECT id FROM roles WHERE code = 'admin'").get() as { id: string };
  const now = new Date().toISOString();
  conn.sqlite
    .prepare(
      `INSERT INTO users (id, role_id, username, full_name, password_hash, password_salt,
         wrapped_dek, recovery_wrapped_dek, is_active, created_at, updated_at)
       VALUES (?, ?, 'adv_explorer', 'Advogada Explorer Sintética', 'hash', 'salt', 'wd', 'rwd', 1, ?, ?)`,
    )
    .run(userId, roleRow.id, now, now);

  const audit = new AuditService();
  const vault = new VaultService();
  const clients = new ClientsService(audit);
  const cases = new CasesService(audit);
  const processes = new ProcessesService(audit);
  const checklists = new ChecklistsService(audit);
  const triage = new TriageService(vault, checklists, audit);
  const documents = new DocumentsService(vault, new PdfService(), audit);
  const explorer = new ExplorerService(vault, audit);
  const templates = new TemplatesService(vault, audit);
  const studio = new DocumentStudioService(vault, audit, templates);
  const areaId = (
    conn.sqlite.prepare("SELECT id FROM legal_areas WHERE code = 'civel' LIMIT 1").get() as { id: string }
  ).id;
  return { baseDir, vaultRoot, dbPath, dek, conn, userId, audit, vault, clients, cases, processes, triage, documents, explorer, studio, areaId };
}

type Ctx = ReturnType<typeof setup>;

function auditActions(sqlite: Database.Database): string[] {
  return (sqlite.prepare('SELECT action FROM audit_logs ORDER BY rowid').all() as Array<{ action: string }>).map((r) => r.action);
}

async function importAndApprove(ctx: Ctx, srcDir: string, assign: (filename: string) => { clientId: string; caseId: string | null }) {
  const batch = await ctx.triage.importPaths(ctx.conn.sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, {
    paths: [srcDir],
    sourceType: 'folder_import',
  });
  const queue = ctx.triage.listReviewQueue(ctx.conn.sqlite, 'pending');
  for (const item of queue) {
    const a = assign(item.originalFilename);
    ctx.triage.approveReviewItem(ctx.conn.sqlite, ctx.userId, {
      reviewId: item.reviewId,
      docTypeCode: item.suggestedDocType === 'desconhecido' ? 'peticao' : item.suggestedDocType,
      clientId: a.clientId,
      caseId: a.caseId,
      legalAreaId: ctx.areaId,
      subfolderCode: item.suggestedSubfolderCode,
      standardizedName: item.suggestedFilename,
      processId: null,
    });
  }
  return { batch, approved: queue.length };
}

describe('Explorador de Documentos 1.5.0 — pastas virtuais, isolamento e exportação segura', () => {
  it('organiza pastas, isola homônimos, exporta sem sobrescrever e preserva originais do cofre', async () => {
    const ctx = setup();
    const sqlite = ctx.conn.sqlite;
    try {
      // --- Homônimos: mesmo nome, CPFs distintos (fictícios, válidos) -------------------------
      const mariaA = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Maria Sintética da Silva', cpfCnpj: '52998224725', address: 'Rua A, 1' }),
      );
      const mariaB = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Maria Sintética da Silva', cpfCnpj: '11144477735', address: 'Rua B, 2' }),
      );
      const caseA = ctx.cases.create(
        sqlite,
        ctx.userId,
        caseCreateSchema.parse({ clientId: mariaA.id, legalAreaId: ctx.areaId, title: 'Caso A sintético', demandType: 'civel', createKanbanCard: false }),
      );

      // --- Importação recursiva com subpastas e PDFs de formatos variados ------------------------
      const src = path.join(ctx.baseDir, 'entrada');
      const nested = path.join(src, 'nivel1', 'nivel2');
      fs.mkdirSync(nested, { recursive: true });
      await makePdf(path.join(src, 'peticao_retrato_a.pdf'), [[595.28, 841.89]], 'Peticao retrato A');
      await makePdf(path.join(src, 'nivel1', 'planilha_paisagem_a.pdf'), [[841.89, 595.28]], 'Planilha paisagem A');
      await makePdf(path.join(nested, 'misto_a.pdf'), [[595.28, 841.89], [612, 1008], [841.89, 595.28]], 'Misto A');
      await makePdf(
        path.join(nested, 'longo_b.pdf'),
        Array.from({ length: 60 }, () => [595.28, 841.89] as [number, number]),
        'Longo B',
      );
      // Laço de junção (não exige privilégio de administrador no Windows): não pode travar a importação.
      let junctionCreated = false;
      try {
        fs.symlinkSync(src, path.join(nested, 'laco'), 'junction');
        junctionCreated = true;
      } catch {
        junctionCreated = false;
      }
      const collected = collectFilesRecursively([src]);
      expect(collected).toHaveLength(4);
      expect(IMPORT_MAX_DEPTH).toBeGreaterThanOrEqual(8);

      const originalsBefore = new Map<string, string>();
      for (const f of collected) originalsBefore.set(path.basename(f), sha256Hex(fs.readFileSync(f)));

      const { batch, approved } = await importAndApprove(ctx, src, (name) =>
        name.endsWith('_b.pdf') ? { clientId: mariaB.id, caseId: null } : { clientId: mariaA.id, caseId: caseA.caseItem.id },
      );
      expect(batch.totalFiles).toBe(4);
      expect(batch.failedFiles).toBe(0);
      expect(approved).toBe(4);
      if (junctionCreated) expect(collected.some((f) => f.includes(`${path.sep}laco${path.sep}`))).toBe(false);

      const docs = ctx.documents.listDocuments(sqlite);
      expect(docs).toHaveLength(4);
      const docsA = docs.filter((d) => d.clientId === mariaA.id);
      const docB = docs.find((d) => d.clientId === mariaB.id)!;
      expect(docsA).toHaveLength(3);
      expect(docB.pageCount).toBe(60);
      const mixed = docs.find((d) => d.originalFilename === 'misto_a.pdf')!;
      expect(mixed.pageCount).toBe(3);

      // --- Pastas: criação, subpastas, nomes ------------------------------------------------------
      expect(explorerFolderNameSchema.safeParse('Provas: 2026').success).toBe(false);
      expect(explorerFolderNameSchema.safeParse('..').success).toBe(false);
      expect(explorerCreateFolderSchema.safeParse({ name: '  ' }).success).toBe(false);

      const geral = ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Processos ativos' });
      const sub = ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Provas', parentId: geral.id });
      expect(sub.parentId).toBe(geral.id);
      expect(() => ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'provas', parentId: geral.id })).toThrow(/já existe|mesmo nome/i);

      const pastaA = ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Maria A — Dossiê', clientId: mariaA.id });
      const subA = ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Petições', parentId: pastaA.id });
      expect(subA.clientId).toBe(mariaA.id); // herda o vínculo do cliente
      expect(() =>
        ctx.explorer.createFolder(sqlite, ctx.userId, { name: 'Intrusa', parentId: pastaA.id, clientId: mariaB.id }),
      ).toThrow(/mesmo cliente/i);

      // --- Isolamento de clientes homônimos -------------------------------------------------------
      const addA = ctx.explorer.transferDocuments(sqlite, ctx.userId, {
        fromFolderId: null,
        toFolderId: pastaA.id,
        documentIds: docsA.map((d) => d.id),
        mode: 'copy',
      });
      expect(addA.affected).toBe(3);
      expect(addA.undo).toMatchObject({ kind: 'remove', folderId: pastaA.id });
      expect(() =>
        ctx.explorer.transferDocuments(sqlite, ctx.userId, { fromFolderId: null, toFolderId: pastaA.id, documentIds: [docB.id], mode: 'copy' }),
      ).toThrow();
      // Pasta geral aceita documentos de qualquer cliente; o vínculo jurídico do documento NÃO muda.
      ctx.explorer.transferDocuments(sqlite, ctx.userId, { fromFolderId: null, toFolderId: sub.id, documentIds: [docB.id, mixed.id], mode: 'copy' });
      expect(ctx.documents.listDocuments(sqlite).find((d) => d.id === docB.id)!.clientId).toBe(mariaB.id);

      // Mover entre pastas + desfazer (o serviço devolve a operação inversa pronta).
      const moved = ctx.explorer.transferDocuments(sqlite, ctx.userId, {
        fromFolderId: pastaA.id,
        toFolderId: subA.id,
        documentIds: [mixed.id],
        mode: 'move',
      });
      let state = ctx.explorer.getState(sqlite);
      expect(state.items[pastaA.id]).not.toContain(mixed.id);
      expect(state.items[subA.id]).toContain(mixed.id);
      expect(moved.undo?.kind).toBe('move');
      if (moved.undo?.kind === 'move') {
        ctx.explorer.transferDocuments(sqlite, ctx.userId, { ...moved.undo, mode: 'move' });
      }
      state = ctx.explorer.getState(sqlite);
      expect(state.items[pastaA.id]).toContain(mixed.id);
      expect(state.items[subA.id] ?? []).not.toContain(mixed.id);

      // Sugestões: nunca de outro cliente.
      const sugB = ctx.explorer.suggestFolders(sqlite, docB.id);
      expect(sugB.every((s) => s.folderId !== pastaA.id && s.folderId !== subA.id)).toBe(true);

      // Mover pasta: ciclo bloqueado; pasta do cliente A não pode ir para dentro de pasta de outro cliente.
      expect(() => ctx.explorer.moveFolder(sqlite, ctx.userId, { id: geral.id, newParentId: sub.id })).toThrow();
      ctx.explorer.moveFolder(sqlite, ctx.userId, { id: pastaA.id, newParentId: geral.id });
      expect(ctx.explorer.getState(sqlite).folders.find((f) => f.id === pastaA.id)!.parentId).toBe(geral.id);

      // Duplicar estrutura: somente pastas, sem documentos.
      const dup = ctx.explorer.duplicateStructure(sqlite, ctx.userId, geral.id);
      state = ctx.explorer.getState(sqlite);
      const dupChildren = state.folders.filter((f) => f.parentId === dup.id);
      expect(dupChildren.length).toBeGreaterThanOrEqual(2);
      expect(dupChildren.every((f) => (state.items[f.id] ?? []).length === 0)).toBe(true);

      // Favoritos e arquivamento.
      expect(ctx.explorer.toggleFolderFavorite(sqlite, geral.id)).toBe(true);
      expect(ctx.explorer.toggleDocumentFavorite(sqlite, docB.id)).toBe(true);
      ctx.explorer.setArchived(sqlite, ctx.userId, { id: dup.id, archived: true });
      expect(ctx.explorer.getState(sqlite).folders.find((f) => f.id === dup.id)!.archivedAt).not.toBeNull();

      // Lixeira de pastas: subárvore, restauração e exclusão definitiva só de metadados.
      const trashed = ctx.explorer.trashFolder(sqlite, ctx.userId, dup.id);
      expect(trashed).toBeGreaterThanOrEqual(3);
      ctx.explorer.restoreFolder(sqlite, ctx.userId, dup.id);
      expect(ctx.explorer.getState(sqlite).folders.find((f) => f.id === dup.id)!.deletedAt).toBeNull();
      expect(() => ctx.explorer.purgeFolder(sqlite, ctx.userId, sub.id)).toThrow(/lixeira/i);
      ctx.explorer.trashFolder(sqlite, ctx.userId, sub.id);
      ctx.explorer.purgeFolder(sqlite, ctx.userId, sub.id);
      expect(ctx.explorer.getState(sqlite).folders.some((f) => f.id === sub.id)).toBe(false);
      expect(ctx.documents.listDocuments(sqlite)).toHaveLength(4); // documentos preservados

      // Retirar da pasta não apaga documento.
      expect(ctx.explorer.removeDocuments(sqlite, ctx.userId, { folderId: pastaA.id, documentIds: [mixed.id] })).toBe(1);
      expect(ctx.documents.listDocuments(sqlite).some((d) => d.id === mixed.id)).toBe(true);

      // --- Exportação segura ----------------------------------------------------------------------
      const exportDir = path.join(ctx.baseDir, 'exportacao');
      fs.mkdirSync(exportDir);
      const exp1 = ctx.explorer.exportFolder(sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, { folderId: geral.id, targetDir: exportDir });
      expect(exp1.exportedCount).toBe(2); // pastaA (2 docs) dentro de "Processos ativos"
      const exp2 = ctx.explorer.exportFolder(sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, { folderId: geral.id, targetDir: exportDir });
      expect(exp2.rootPath).not.toBe(exp1.rootPath); // nunca sobrescreve
      const exportedFiles = fs.readdirSync(exp1.rootPath, { recursive: true }).map(String).filter((f) => f.endsWith('.pdf'));
      expect(exportedFiles).toHaveLength(2);
      for (const rel of exportedFiles) {
        const bytes = fs.readFileSync(path.join(exp1.rootPath, rel));
        expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
        expect([...originalsBefore.values()]).toContain(sha256Hex(bytes)); // conteúdo idêntico ao original
      }
      const one1 = ctx.explorer.exportDocument(sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, { documentId: docB.id, targetDir: exportDir });
      const one2 = ctx.explorer.exportDocument(sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, { documentId: docB.id, targetDir: exportDir });
      expect(one2.path).not.toBe(one1.path);
      expect(sha256Hex(fs.readFileSync(one1.path))).toBe(originalsBefore.get('longo_b.pdf'));
      // Exportar para dentro do cofre é bloqueado.
      expect(() =>
        ctx.explorer.exportDocument(sqlite, ctx.dek, ctx.vaultRoot, ctx.userId, { documentId: docB.id, targetDir: ctx.vaultRoot }),
      ).toThrow();

      // --- Originais do cofre intactos (nenhuma operação de pasta altera arquivos) ---------------
      const vaultRows = sqlite.prepare('SELECT vault_original_relpath, sha256 FROM documents').all() as Array<{
        vault_original_relpath: string;
        sha256: string;
      }>;
      for (const r of vaultRows) {
        const plain = ctx.vault.readDecrypted(ctx.vaultRoot, ctx.dek, r.vault_original_relpath, r.sha256);
        expect(sha256Hex(plain)).toBe(r.sha256);
      }

      // --- Auditoria ------------------------------------------------------------------------------
      const actions = auditActions(sqlite);
      for (const a of [
        'explorer.folder_created',
        'explorer.documents_added',
        'explorer.documents_moved',
        'explorer.documents_removed_from_folder',
      ]) {
        expect(actions).toContain(a);
      }
      expect(actions.some((a) => a.startsWith('explorer.') && a.includes('export'))).toBe(true);
      const summaries = (sqlite.prepare("SELECT summary_json FROM audit_logs WHERE action LIKE 'explorer.%'").all() as Array<{
        summary_json: string;
      }>).map((r) => r.summary_json);
      // Logs sanitizados: sem nomes de cliente nem caminhos absolutos.
      expect(summaries.join('\n')).not.toContain('Maria Sintética');
      expect(summaries.join('\n')).not.toContain(ctx.baseDir);
    } finally {
      ctx.conn.close();
    }
  }, 120_000);

  it('aplica migração 0013 de forma aditiva/idempotente e restaura pastas a partir do banco copiado', () => {
    const ctx = setup();
    try {
      const tables = (
        ctx.conn.sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'explorer_%' ORDER BY name")
          .all() as Array<{ name: string }>
      ).map((r) => r.name);
      expect(tables).toEqual(['explorer_document_favorites', 'explorer_folder_items', 'explorer_folders', 'explorer_thumbnails']);
      const versions = (ctx.conn.sqlite.prepare('SELECT version FROM _jurisflow_migrations').all() as Array<{ version: string }>).map(
        (r) => r.version,
      );
      expect(versions).toContain('0013');
      // Reexecutar migrações não falha nem duplica.
      runDatabaseMigrations(ctx.conn.sqlite, ctx.dbPath, PHASE1_MIGRATIONS);
      expect(
        (ctx.conn.sqlite.prepare("SELECT COUNT(*) AS n FROM _jurisflow_migrations WHERE version = '0013'").get() as { n: number }).n,
      ).toBe(1);

      const f = ctx.explorer.createFolder(ctx.conn.sqlite, ctx.userId, { name: 'Pasta para backup' });
      ctx.explorer.toggleFolderFavorite(ctx.conn.sqlite, f.id);
      ctx.conn.sqlite.pragma('wal_checkpoint(TRUNCATE)');
      // Cópia íntegra do arquivo do banco (é o que o backup .jfbackup empacota).
      const copyPath = path.join(ctx.baseDir, 'copia.db');
      fs.copyFileSync(ctx.dbPath, copyPath);
      const reopened = openEncryptedDatabase(copyPath, ctx.dek);
      try {
        const st = new ExplorerService(ctx.vault, ctx.audit).getState(reopened.sqlite);
        expect(st.folders.find((x) => x.id === f.id)).toMatchObject({ name: 'Pasta para backup', isFavorite: true });
      } finally {
        reopened.close();
      }
    } finally {
      ctx.conn.close();
    }
  });

  it('atualiza cadastro a partir da revisão somente com validação, isolamento e auditoria', () => {
    const ctx = setup();
    const sqlite = ctx.conn.sqlite;
    try {
      const a = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Cliente Revisão A', cpfCnpj: '', address: 'Rua R, 1' }),
      );
      const b = ctx.clients.create(
        sqlite,
        ctx.userId,
        clientCreateSchema.parse({ personType: 'PF', fullName: 'Cliente Revisão B', cpfCnpj: '11144477735', address: 'Rua R, 2' }),
      );
      const caseA = ctx.cases.create(
        sqlite,
        ctx.userId,
        caseCreateSchema.parse({ clientId: a.id, legalAreaId: ctx.areaId, title: 'Caso revisão', demandType: 'civel', createKanbanCard: false }),
      );
      const proc = ctx.processes.create(
        sqlite,
        ctx.userId,
        processCreateSchema.parse({ caseId: caseA.caseItem.id, processKind: 'judicial', cnjNumber: '', courtOrOrgan: 'TJMA' }),
      );

      // CPF inválido é recusado.
      expect(() =>
        ctx.studio.applyReviewRecordUpdate(sqlite, ctx.userId, { token: 'cliente.cpf', value: '123.456.789-00', clientId: a.id }),
      ).toThrow();
      // CPF já pertencente a outro cliente é recusado (sem sobrescrita silenciosa).
      expect(() =>
        ctx.studio.applyReviewRecordUpdate(sqlite, ctx.userId, { token: 'cliente.cpf', value: '111.444.777-35', clientId: a.id }),
      ).toThrow();
      const ok = ctx.studio.applyReviewRecordUpdate(sqlite, ctx.userId, { token: 'cliente.cpf', value: '529.982.247-25', clientId: a.id });
      expect(ok).toMatchObject({ entity: 'client', entityId: a.id });
      const row = sqlite.prepare('SELECT cpf_cnpj_normalized AS cpf_cnpj FROM clients WHERE id = ?').get(a.id) as { cpf_cnpj: string };
      expect(row.cpf_cnpj.replace(/\D/g, '')).toBe('52998224725');
      // B não é afetado.
      const rowB = sqlite.prepare('SELECT cpf_cnpj_normalized AS cpf_cnpj FROM clients WHERE id = ?').get(b.id) as { cpf_cnpj: string };
      expect(rowB.cpf_cnpj.replace(/\D/g, '')).toBe('11144477735');

      // CNJ: validação de dígito verificador e gravação no processo.
      expect(() =>
        ctx.studio.applyReviewRecordUpdate(sqlite, ctx.userId, { token: 'processo.numero', value: '0801234-99.2026.8.10.0001', processId: proc.id }),
      ).toThrow();
      const okProc = ctx.studio.applyReviewRecordUpdate(sqlite, ctx.userId, {
        token: 'processo.numero',
        value: '0801234-20.2026.8.10.0001',
        processId: proc.id,
      });
      expect(okProc.entity).toBe('process');
      // Campo sem destino de cadastro não pode ser gravado por este fluxo.
      expect(() => ctx.studio.applyReviewRecordUpdate(sqlite, ctx.userId, { token: 'campo_livre_teste', value: 'x', clientId: a.id })).toThrow();

      const actions = auditActions(sqlite);
      expect(actions).toContain('studio.review.update_client_record');
      expect(actions).toContain('studio.review.update_process_record');
    } finally {
      ctx.conn.close();
    }
  });
});
