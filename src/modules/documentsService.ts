import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { LOGICAL_SUBFOLDERS } from '@core/triage/documentTypes';
import { sha256Hex } from '@security/crypto';
import { assertPathInsideRoot, assertSafeExportPath, publishNewFile, sanitizeWindowsFilename } from '@security/pathGuard';
import type {
  DocumentItemDto,
  DocumentPreviewDto,
  DocumentVersionDto,
  DossierResultDto,
  FolderExportResultDto,
  PdfFilingPreset,
  PdfOptimizeInput,
  PdfOptimizeResultDto,
  PdfOptimizeVolumeDto,
  RedactionResultDto,
} from '@shared/schemas/documents';
import type { AuditService } from '@services/auditService';
import type { PdfService } from '@services/pdfService';
import type { VaultService } from '@services/vaultService';

export class DocumentsService {
  private readonly vault: VaultService;
  private readonly pdf: PdfService;
  private readonly audit: AuditService;

  public constructor(vault: VaultService, pdf: PdfService, audit: AuditService) {
    this.vault = vault;
    this.pdf = pdf;
    this.audit = audit;
  }

  private readStoredDocument(sqlite: Database.Database, root: string, dek: Buffer, relative: string): Buffer {
    const record = sqlite.prepare('SELECT sha256 FROM documents WHERE vault_original_relpath = ?')
      .get(relative) as { sha256: string } | undefined;
    if (!record) throw new AppError('SECURITY_ERROR', 'Arquivo sem registro no cofre.');
    return this.vault.readDecrypted(root, dek, relative, record.sha256);
  }

  public listDocuments(
    sqlite: Database.Database,
    filters: {
      clientId?: string;
      caseId?: string;
      legalAreaId?: string;
      includeTrashed?: boolean;
      search?: string;
    } = {},
  ): DocumentItemDto[] {
    const rows = sqlite
      .prepare(
        `SELECT d.id, dl.id AS link_id, d.original_filename,
                COALESCE(dl.standardized_name, d.original_filename) AS standardized_name,
                COALESCE(dc.confirmed_doc_type, dc.suggested_doc_type, 'desconhecido') AS doc_type_code,
                d.mime_type, d.extension, d.byte_size, d.sha256, d.has_digital_signature,
                d.has_searchable_text, d.page_count,
                dl.client_id, c.full_name AS client_name,
                dl.case_id, lc.case_code, lc.title AS case_title,
                dl.legal_area_id, la.name AS legal_area_name,
                COALESCE(dl.subfolder_code, '05') AS subfolder_code,
                d.status, d.created_at, d.deleted_at
         FROM documents d
         LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1 AND dl.deleted_at IS NULL
         LEFT JOIN document_classifications dc ON dc.document_id = d.id
         LEFT JOIN clients c ON c.id = dl.client_id
         LEFT JOIN legal_cases lc ON lc.id = dl.case_id
         LEFT JOIN legal_areas la ON la.id = dl.legal_area_id
         ORDER BY d.created_at DESC`,
      )
      .all() as Array<{
      id: string;
      link_id: string | null;
      original_filename: string;
      standardized_name: string;
      doc_type_code: string;
      mime_type: string;
      extension: string;
      byte_size: number;
      sha256: string;
      has_digital_signature: number;
      has_searchable_text: number;
      page_count: number;
      client_id: string | null;
      client_name: string | null;
      case_id: string | null;
      case_code: string | null;
      case_title: string | null;
      legal_area_id: string | null;
      legal_area_name: string | null;
      subfolder_code: string;
      status: string;
      created_at: string;
      deleted_at: string | null;
    }>;

    const searchLower = filters.search?.trim().toLowerCase() ?? '';
    const results: DocumentItemDto[] = [];

    for (const r of rows) {
      const isTrashed = r.deleted_at !== null || r.status === 'trashed';
      if (filters.includeTrashed ? !isTrashed : isTrashed) continue;
      if (filters.clientId && r.client_id !== filters.clientId) continue;
      if (filters.caseId && r.case_id !== filters.caseId) continue;
      if (filters.legalAreaId && r.legal_area_id !== filters.legalAreaId) continue;

      if (searchLower) {
        const hit =
          r.standardized_name.toLowerCase().includes(searchLower) ||
          r.original_filename.toLowerCase().includes(searchLower) ||
          (r.client_name?.toLowerCase().includes(searchLower) ?? false) ||
          (r.case_title?.toLowerCase().includes(searchLower) ?? false);
        if (!hit) continue;
      }

      results.push({
        id: r.id,
        linkId: r.link_id,
        originalFilename: r.original_filename,
        standardizedName: r.standardized_name,
        docTypeCode: r.doc_type_code,
        mimeType: r.mime_type,
        extension: r.extension,
        byteSize: r.byte_size,
        sha256: r.sha256,
        hasDigitalSignature: r.has_digital_signature === 1,
        hasSearchableText: r.has_searchable_text === 1,
        pageCount: r.page_count,
        clientId: r.client_id,
        clientName: r.client_name,
        caseId: r.case_id,
        caseCode: r.case_code,
        caseTitle: r.case_title,
        legalAreaId: r.legal_area_id,
        legalAreaName: r.legal_area_name,
        subfolderCode: r.subfolder_code,
        status: r.status,
        createdAt: r.created_at,
      });
    }

    return results;
  }

  public getPreview(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    documentId: string,
  ): DocumentPreviewDto {
    const doc = sqlite
      .prepare(
        `SELECT d.id, d.original_filename, d.mime_type, d.extension, d.vault_original_relpath,
                d.has_digital_signature, COALESCE(dl.standardized_name, d.original_filename) AS display_name,
                o.full_text
         FROM documents d
         LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1
         LEFT JOIN ocr_results o ON o.document_id = d.id
         WHERE d.id = ?`,
      )
      .get(documentId) as
      | {
          id: string;
          original_filename: string;
          mime_type: string;
          extension: string;
          vault_original_relpath: string;
          has_digital_signature: number;
          display_name: string;
          full_text: string | null;
        }
      | undefined;

    if (!doc) throw new AppError('NOT_FOUND', 'Documento não encontrado.');

    const plainBuf = this.readStoredDocument(sqlite, vaultRootPath, dek, doc.vault_original_relpath);
    return {
      documentId: doc.id,
      filename: doc.display_name,
      mimeType: doc.mime_type,
      extension: doc.extension,
      base64Data: plainBuf.toString('base64'),
      hasDigitalSignature: doc.has_digital_signature === 1,
      ocrText: doc.full_text ?? '',
    };
  }

  public listVersions(sqlite: Database.Database, documentId: string): DocumentVersionDto[] {
    const rows = sqlite
      .prepare(
        `SELECT id, version_number, version_kind, sha256, byte_size, preserves_signature, notes, created_at
         FROM document_versions
         WHERE document_id = ?
         ORDER BY version_number DESC`,
      )
      .all(documentId) as Array<{
      id: string;
      version_number: number;
      version_kind: string;
      sha256: string;
      byte_size: number;
      preserves_signature: number;
      notes: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      versionNumber: r.version_number,
      versionKind: r.version_kind,
      sha256: r.sha256,
      byteSize: r.byte_size,
      preservesSignature: r.preserves_signature === 1,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  }

  public renameDocument(
    sqlite: Database.Database,
    userId: string,
    documentId: string,
    newName: string,
  ): void {
    const clean = sanitizeWindowsFilename(newName, 120);
    const link = sqlite
      .prepare('SELECT id, standardized_name FROM document_links WHERE document_id = ? AND is_primary = 1')
      .get(documentId) as { id: string; standardized_name: string } | undefined;

    if (!link) {
      throw new AppError('NOT_FOUND', 'Vínculo do documento não encontrado.');
    }

    sqlite
      .prepare('UPDATE document_links SET standardized_name = ? WHERE id = ?')
      .run(clean, link.id);

    this.audit.append(sqlite, {
      userId,
      action: 'document.renamed',
      entityType: 'documents',
      entityId: documentId,
      summary: { oldName: link.standardized_name, newName: clean },
    });
  }

  public moveToTrash(sqlite: Database.Database, userId: string, documentId: string): void {
    const now = new Date().toISOString();
    sqlite
      .prepare("UPDATE documents SET status = 'trashed', deleted_at = ?, updated_at = ? WHERE id = ?")
      .run(now, now, documentId);
    this.audit.append(sqlite, {
      userId,
      action: 'document.trashed',
      entityType: 'documents',
      entityId: documentId,
      summary: {},
    });
  }

  public restoreFromTrash(sqlite: Database.Database, userId: string, documentId: string): void {
    const now = new Date().toISOString();
    sqlite
      .prepare("UPDATE documents SET status = 'approved', deleted_at = NULL, updated_at = ? WHERE id = ?")
      .run(now, documentId);
    this.audit.append(sqlite, {
      userId,
      action: 'document.restored',
      entityType: 'documents',
      entityId: documentId,
      summary: {},
    });
  }

  public exportFolderStructure(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: { targetDir: string; clientId?: string; caseId?: string },
  ): FolderExportResultDto {
    const targetRoot = assertSafeExportPath(input.targetDir, [vaultRootPath]);
    fs.mkdirSync(targetRoot, { recursive: true });

    const docs = this.listDocuments(sqlite, {
      clientId: input.clientId,
      caseId: input.caseId,
      includeTrashed: false,
    }).filter((d) => d.clientId !== null && d.legalAreaId !== null);

    const rowsRaw = sqlite
      .prepare('SELECT id, vault_original_relpath FROM documents WHERE deleted_at IS NULL')
      .all() as Array<{ id: string; vault_original_relpath: string }>;
    const relPathMap = new Map(rowsRaw.map((r) => [r.id, r.vault_original_relpath]));

    const areaSlugs = sqlite
      .prepare('SELECT id, folder_slug FROM legal_areas')
      .all() as Array<{ id: string; folder_slug: string }>;
    const areaSlugMap = new Map(areaSlugs.map((a) => [a.id, a.folder_slug]));

    const exportedFiles: string[] = [];

    for (const doc of docs) {
      const vaultRel = relPathMap.get(doc.id);
      if (!vaultRel) continue;

      const areaFolder = sanitizeWindowsFilename(
        areaSlugMap.get(doc.legalAreaId!) ?? doc.legalAreaName ?? 'Geral',
        50,
      );
      const clientFolder = sanitizeWindowsFilename(doc.clientName ?? 'Cliente', 45) + ' - ' + doc.clientId;
      const caseFolder = doc.caseTitle
        ? sanitizeWindowsFilename(`${doc.caseCode ?? 'Caso'} — ${doc.caseTitle}`, 55)
        : 'Documentos Gerais';
      const subDef =
        LOGICAL_SUBFOLDERS.find((s) => s.code === doc.subfolderCode) ?? LOGICAL_SUBFOLDERS[4]!;

      const folderRel = path.join(areaFolder, clientFolder, caseFolder, subDef.folderName);
      const destDir = assertPathInsideRoot(targetRoot, folderRel);
      fs.mkdirSync(destDir, { recursive: true });

      const baseSafeName = sanitizeWindowsFilename(doc.standardizedName, 80);
      let destPath = assertPathInsideRoot(destDir, baseSafeName);

      // Controle de limite de caminho Windows (< 240 chars) e prevenção de colisão
      if (destPath.length > 235) {
        const ext = path.extname(baseSafeName);
        const shorter = `${path.basename(baseSafeName, ext).slice(0, 28)}${ext}`;
        destPath = assertPathInsideRoot(destDir, shorter);
      }

      let suffix = 2;
      while (fs.existsSync(destPath)) {
        const ext = path.extname(baseSafeName);
        const stem = path.basename(baseSafeName, ext);
        destPath = assertPathInsideRoot(destDir, `${stem} (${suffix})${ext}`);
        suffix += 1;
      }

      const plainBytes = this.readStoredDocument(sqlite, vaultRootPath, dek, vaultRel);
      publishNewFile(destPath, plainBytes, [vaultRootPath]);
      exportedFiles.push(destPath);
    }

    this.audit.append(sqlite, {
      userId,
      action: 'documents.folders_exported',
      entityType: 'document_links',
      entityId: input.caseId ?? input.clientId ?? null,
      summary: { exportedCount: exportedFiles.length },
    });

    return {
      rootPath: targetRoot,
      exportedCount: exportedFiles.length,
      files: exportedFiles,
    };
  }

  public async buildDossier(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: {
      documentIds: string[];
      title: string;
      preset: string;
      clientId: string | null;
      caseId: string | null;
      includeCover: boolean;
      includeIndex: boolean;
      includePageNumbers: boolean;
      maxVolumeSizeMb: number | null;
      saveToCaseVault: boolean;
      exportTargetDir: string | null;
    },
  ): Promise<DossierResultDto> {
    const office = sqlite
      .prepare('SELECT office_name, lawyer_name, oab_number, oab_uf FROM office_settings WHERE id = ?')
      .get('default-office') as
      | { office_name: string; lawyer_name: string; oab_number: string; oab_uf: string }
      | undefined;

    const clientRow = input.clientId
      ? (sqlite
          .prepare('SELECT full_name FROM clients WHERE id = ?')
          .get(input.clientId) as { full_name: string } | undefined)
      : undefined;

    const caseRow = input.caseId
      ? (sqlite
          .prepare('SELECT id, title, legal_area_id FROM legal_cases WHERE id = ?')
          .get(input.caseId) as { id: string; title: string; legal_area_id: string } | undefined)
      : undefined;

    if (input.caseId && (!input.clientId || !sqlite.prepare(
      'SELECT 1 FROM legal_cases WHERE id = ? AND client_id = ? AND deleted_at IS NULL',
    ).get(input.caseId, input.clientId))) {
      throw new AppError('VALIDATION_ERROR', 'O caso não pertence ao cliente selecionado.');
    }

    const sourceItems = input.documentIds.map((docId) => {
      if (input.clientId && !sqlite.prepare(
        'SELECT 1 FROM document_links WHERE document_id = ? AND client_id = ? AND (? IS NULL OR case_id IS NULL OR case_id = ?) AND deleted_at IS NULL',
      ).get(docId, input.clientId, input.caseId, input.caseId)) {
        throw new AppError('FORBIDDEN', 'O dossiê contém documento fora do cliente ou caso selecionado.');
      }
      const row = sqlite
        .prepare(
          `SELECT d.id, d.extension, d.vault_original_relpath, d.has_digital_signature,
                  COALESCE(dl.standardized_name, d.original_filename) AS display_name
           FROM documents d
           LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1
           WHERE d.id = ? AND d.deleted_at IS NULL`,
        )
        .get(docId) as
        | {
            id: string;
            extension: string;
            vault_original_relpath: string;
            has_digital_signature: number;
            display_name: string;
          }
        | undefined;

      if (!row) {
        throw new AppError('NOT_FOUND', `Documento ${docId} não encontrado.`);
      }

      return {
        documentId: row.id,
        title: row.display_name,
        extension: row.extension,
        buffer: this.readStoredDocument(sqlite, vaultRootPath, dek, row.vault_original_relpath),
        hasDigitalSignature: row.has_digital_signature === 1,
      };
    });

    const built = await this.pdf.buildDossier({
      title: input.title,
      officeName: office?.office_name ?? 'JurisFlow',
      lawyerDisplay: office
        ? `${office.lawyer_name} — OAB ${office.oab_number}/${office.oab_uf}`
        : 'Advocacia',
      clientName: clientRow?.full_name ?? null,
      caseTitle: caseRow?.title ?? null,
      items: sourceItems,
      includeCover: input.includeCover,
      includeIndex: input.includeIndex,
      includePageNumbers: input.includePageNumbers,
      maxVolumeSizeMb: input.maxVolumeSizeMb,
    });

    const outputDocumentIds: string[] = [];
    const exportedPaths: string[] = [];
    const now = new Date().toISOString();

    const txSave = sqlite.transaction(() => {
      for (const vol of built.volumes) {
        if (input.saveToCaseVault) {
          const docId = crypto.randomUUID();
          const verId = crypto.randomUUID();
          const hash = sha256Hex(vol.buffer);
          const relPath = this.vault.storeOriginal(vaultRootPath, dek, vol.buffer, docId, hash);

          sqlite
            .prepare(
              `INSERT INTO documents (
                id, original_filename, mime_type, extension, byte_size, sha256,
                vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
                page_count, status, created_at, updated_at
              ) VALUES (?, ?, 'application/pdf', '.pdf', ?, ?, ?, 1, 0, 1, ?, 'approved', ?, ?)`,
            )
            .run(docId, vol.filename, vol.buffer.length, hash, relPath, vol.pageCount, now, now);

          sqlite
            .prepare(
              `INSERT INTO document_versions (
                id, document_id, version_number, version_kind, vault_relpath, sha256,
                byte_size, preserves_signature, notes, created_by, created_at
              ) VALUES (?, ?, 1, 'merged_dossier', ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              verId,
              docId,
              relPath,
              hash,
              vol.buffer.length,
              built.signatureWarnings.length === 0 ? 1 : 0,
              `Dossiê (${input.preset}) gerado a partir de ${input.documentIds.length} documento(s).`,
              userId,
              now,
            );

          if (input.clientId) {
            sqlite
              .prepare(
                `INSERT INTO document_links (
                  id, document_id, client_id, case_id, legal_area_id, subfolder_code,
                  standardized_name, is_primary, linked_by, created_at
                ) VALUES (?, ?, ?, ?, ?, '10', ?, 1, ?, ?)`,
              )
              .run(
                crypto.randomUUID(),
                docId,
                input.clientId,
                input.caseId,
                caseRow?.legal_area_id ?? null,
                vol.filename,
                userId,
                now,
              );
          }

          outputDocumentIds.push(docId);
        }

        if (input.exportTargetDir) {
          const safeDir = assertSafeExportPath(input.exportTargetDir, [vaultRootPath]);
          fs.mkdirSync(safeDir, { recursive: true });
          const dest = assertPathInsideRoot(safeDir, sanitizeWindowsFilename(vol.filename, 120));
          publishNewFile(dest, vol.buffer, [vaultRootPath]);
          exportedPaths.push(dest);
        }
      }

      this.audit.append(sqlite, {
        userId,
        action: 'pdf.dossier_saved',
        entityType: 'documents',
        entityId: outputDocumentIds[0] ?? null,
        summary: {
          title: input.title,
          preset: input.preset,
          volumesCount: built.volumes.length,
          sourceCount: input.documentIds.length,
        },
      });
    });

    txSave();

    let zipPath: string | null = null;
    if (input.preset === 'zip_package' && input.exportTargetDir) {
      const safeDir = assertSafeExportPath(input.exportTargetDir, [vaultRootPath]);
      const zipName = `${sanitizeWindowsFilename(input.title, 80).replace(/\.pdf$/i, '')}.zip`;
      const targetZip = assertPathInsideRoot(safeDir, zipName);
      zipPath = await this.pdf.createZipPackage(
        sourceItems.map((item, idx) => ({
          archivePath: `${String(idx + 1).padStart(2, '0')} - ${sanitizeWindowsFilename(item.title, 90)}`,
          buffer: item.buffer,
        })),
        targetZip,
      );
    }

    if (zipPath) {
      this.audit.append(sqlite, {
        userId,
        action: 'pdf.dossier_zip_exported',
        entityType: 'documents',
        entityId: outputDocumentIds[0] ?? null,
        summary: { sourceCount: input.documentIds.length },
      });
    }

    return {
      title: input.title,
      outputDocumentIds,
      exportedPaths,
      volumesCount: built.volumes.length,
      signatureWarnings: built.signatureWarnings,
      zipPath,
    };
  }

  public async extractOrRotatePdf(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: {
      documentId: string;
      pages: number[];
      rotationDegrees: number;
      outputName: string;
    },
  ): Promise<{ newDocumentId: string; preservesSignature: boolean }> {
    const src = sqlite
      .prepare('SELECT id, vault_original_relpath, extension FROM documents WHERE id = ?')
      .get(input.documentId) as
      | { id: string; vault_original_relpath: string; extension: string }
      | undefined;

    if (!src || src.extension.toLowerCase() !== '.pdf') {
      throw new AppError('VALIDATION_ERROR', 'Selecione um documento PDF válido.');
    }

    const plainBuf = this.readStoredDocument(sqlite, vaultRootPath, dek, src.vault_original_relpath);
    const out = await this.pdf.extractOrRotatePages(
      plainBuf,
      input.pages,
      input.rotationDegrees,
    );

    const newDocId = crypto.randomUUID();
    const hash = sha256Hex(out.buffer);
    const filename = sanitizeWindowsFilename(
      input.outputName.toLowerCase().endsWith('.pdf') ? input.outputName : `${input.outputName}.pdf`,
      120,
    );
    const relPath = this.vault.storeOriginal(vaultRootPath, dek, out.buffer, newDocId, hash);
    const now = new Date().toISOString();

    const txExtract = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO documents (
            id, original_filename, mime_type, extension, byte_size, sha256,
            vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
            page_count, status, created_at, updated_at
          ) VALUES (?, ?, 'application/pdf', '.pdf', ?, ?, ?, 1, 0, 1, ?, 'approved', ?, ?)`,
        )
        .run(newDocId, filename, out.buffer.length, hash, relPath, input.pages.length, now, now);

      sqlite
        .prepare(
          `INSERT INTO document_versions (
            id, document_id, version_number, version_kind, vault_relpath, sha256,
            byte_size, preserves_signature, notes, created_by, created_at
          ) VALUES (?, ?, 1, 'standardized_copy', ?, ?, ?, ?, 'Extração/rotação preservando original', ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          newDocId,
          relPath,
          hash,
          out.buffer.length,
          out.preservesSignature ? 1 : 0,
          userId,
          now,
        );

      // Copiar vínculo de cliente/caso/área se existir no documento fonte
      const srcLink = sqlite
        .prepare(
          'SELECT client_id, case_id, legal_area_id, subfolder_code FROM document_links WHERE document_id = ? AND is_primary = 1',
        )
        .get(src.id) as
        | {
            client_id: string | null;
            case_id: string | null;
            legal_area_id: string | null;
            subfolder_code: string;
          }
        | undefined;

      if (srcLink) {
        sqlite
          .prepare(
            `INSERT INTO document_links (
              id, document_id, client_id, case_id, legal_area_id, subfolder_code,
              standardized_name, is_primary, linked_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            newDocId,
            srcLink.client_id,
            srcLink.case_id,
            srcLink.legal_area_id,
            srcLink.subfolder_code,
            filename,
            userId,
            now,
          );
      }

      this.audit.append(sqlite, {
        userId,
        action: 'pdf.extracted_rotated',
        entityType: 'documents',
        entityId: newDocId,
        summary: { sourceDocumentId: src.id, pages: input.pages, rotation: input.rotationDegrees },
      });
    });

    txExtract();

    return { newDocumentId: newDocId, preservesSignature: out.preservesSignature };
  }

  public async applyVerifiedRedaction(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: {
      documentId: string;
      redactions: Array<{
        page: number;
        xRatio: number;
        yRatio: number;
        widthRatio: number;
        heightRatio: number;
      }>;
      outputName: string;
    },
  ): Promise<RedactionResultDto> {
    const src = sqlite
      .prepare('SELECT id, vault_original_relpath, extension, page_count FROM documents WHERE id = ?')
      .get(input.documentId) as
      | { id: string; vault_original_relpath: string; extension: string; page_count: number }
      | undefined;

    if (!src || src.extension.toLowerCase() !== '.pdf') {
      throw new AppError('VALIDATION_ERROR', 'Tarja definitiva disponível apenas para PDFs.');
    }

    const plainBuf = this.readStoredDocument(sqlite, vaultRootPath, dek, src.vault_original_relpath);
    const res = await this.pdf.applyVerifiedRedaction(plainBuf, input.redactions);

    const newDocId = crypto.randomUUID();
    const hash = sha256Hex(res.buffer);
    const filename = sanitizeWindowsFilename(
      input.outputName.toLowerCase().endsWith('.pdf') ? input.outputName : `${input.outputName}.pdf`,
      120,
    );
    const relPath = this.vault.storeOriginal(vaultRootPath, dek, res.buffer, newDocId, hash);
    const now = new Date().toISOString();

    const txRedact = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO documents (
            id, original_filename, mime_type, extension, byte_size, sha256,
            vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
            page_count, status, created_at, updated_at
          ) VALUES (?, ?, 'application/pdf', '.pdf', ?, ?, ?, 1, 0, 0, ?, 'approved', ?, ?)`,
        )
        .run(newDocId, filename, res.buffer.length, hash, relPath, src.page_count, now, now);

      sqlite
        .prepare(
          `INSERT INTO document_versions (
            id, document_id, version_number, version_kind, vault_relpath, sha256,
            byte_size, preserves_signature, notes, created_by, created_at
          ) VALUES (?, ?, 1, 'redacted', ?, ?, ?, ?, 'Versão tarjada definitivamente com verificação', ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          newDocId,
          relPath,
          hash,
          res.buffer.length,
          res.preservesSignature ? 1 : 0,
          userId,
          now,
        );

      const srcLink = sqlite
        .prepare(
          'SELECT client_id, case_id, legal_area_id, subfolder_code FROM document_links WHERE document_id = ? AND is_primary = 1',
        )
        .get(src.id) as
        | {
            client_id: string | null;
            case_id: string | null;
            legal_area_id: string | null;
            subfolder_code: string;
          }
        | undefined;

      if (srcLink) {
        sqlite
          .prepare(
            `INSERT INTO document_links (
              id, document_id, client_id, case_id, legal_area_id, subfolder_code,
              standardized_name, is_primary, linked_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            newDocId,
            srcLink.client_id,
            srcLink.case_id,
            srcLink.legal_area_id,
            srcLink.subfolder_code,
            filename,
            userId,
            now,
          );
      }

      this.audit.append(sqlite, {
        userId,
        action: 'pdf.redacted',
        entityType: 'documents',
        entityId: newDocId,
        summary: { sourceDocumentId: src.id, verifiedTextRemoved: res.verifiedTextRemoved },
      });
    });

    txRedact();

    return {
      newDocumentId: newDocId,
      verifiedTextRemoved: res.verifiedTextRemoved,
      preservesSignature: res.preservesSignature,
    };
  }

  public async optimizePdfForFiling(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: PdfOptimizeInput,
  ): Promise<PdfOptimizeResultDto> {
    const src = sqlite
      .prepare(
        'SELECT id, original_filename, vault_original_relpath, extension, has_digital_signature FROM documents WHERE id = ?',
      )
      .get(input.documentId) as
      | {
          id: string;
          original_filename: string;
          vault_original_relpath: string;
          extension: string;
          has_digital_signature: number;
        }
      | undefined;

    if (!src || src.extension.toLowerCase() !== '.pdf') {
      throw new AppError(
        'VALIDATION_ERROR',
        'A otimização para protocolo está disponível apenas para documentos PDF.',
      );
    }

    const srcLink = sqlite
      .prepare(
        'SELECT client_id, case_id, legal_area_id, subfolder_code, standardized_name FROM document_links WHERE document_id = ? AND is_primary = 1',
      )
      .get(src.id) as
      | {
          client_id: string | null;
          case_id: string | null;
          legal_area_id: string | null;
          subfolder_code: string;
          standardized_name: string;
        }
      | undefined;

    const preset: PdfFilingPreset = input.preset ?? 'pje_1_5mb';
    const splitIfExceedsLimit = input.splitIfExceedsLimit ?? true;
    const convertToGrayscale = input.convertToGrayscale ?? false;
    const saveToVault = input.saveToVault ?? true;

    const presetTagMap: Record<PdfFilingPreset, string> = {
      pje_1_5mb: 'PJe',
      eproc_3mb: 'eProc',
      inss_5mb: 'INSS',
      custom: 'Protocolo',
    };
    const defaultBase = (srcLink?.standardized_name || src.original_filename).replace(/\.pdf$/i, '');
    const outputBaseName = input.outputBaseName?.trim() || `${defaultBase} - Otimizado (${presetTagMap[preset]})`;

    const plainBuf = this.readStoredDocument(sqlite, vaultRootPath, dek, src.vault_original_relpath);
    const optimized = await this.pdf.optimizePdfForFiling(plainBuf, {
      preset,
      customMaxSizeMb: input.customMaxSizeMb ?? null,
      splitIfExceedsLimit,
      convertToGrayscale,
      outputBaseName,
    });

    const signatureWarning =
      optimized.signatureWarning ??
      (src.has_digital_signature === 1
        ? 'O PDF original possui assinatura digital; a cópia otimizada para protocolo não preserva a assinatura criptográfica original (que permanece intacta no cofre).'
        : null);

    const exportDir = input.exportTargetDir ? assertSafeExportPath(input.exportTargetDir, [vaultRootPath]) : null;
    if (exportDir) {
      fs.mkdirSync(exportDir, { recursive: true });
    }

    const now = new Date().toISOString();
    const resultVolumes: PdfOptimizeVolumeDto[] = [];

    const insertDocStmt = sqlite.prepare(
      `INSERT INTO documents (
        id, original_filename, mime_type, extension, byte_size, sha256,
        vault_original_relpath, is_encrypted, has_digital_signature, has_searchable_text,
        page_count, status, created_at, updated_at
      ) VALUES (?, ?, 'application/pdf', '.pdf', ?, ?, ?, 1, 0, 1, ?, 'approved', ?, ?)`,
    );
    const insertVersionStmt = sqlite.prepare(
      `INSERT INTO document_versions (
        id, document_id, version_number, version_kind, vault_relpath, sha256,
        byte_size, preserves_signature, notes, created_by, created_at
      ) VALUES (?, ?, 1, 'optimized_filing', ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertLinkStmt = sqlite.prepare(
      `INSERT INTO document_links (
        id, document_id, client_id, case_id, legal_area_id, subfolder_code,
        standardized_name, is_primary, linked_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    );

    const preparedVaultItems: Array<{
      vol: (typeof optimized.volumes)[number];
      docId: string | null;
      hash: string;
      relPath: string | null;
      exportedPath: string | null;
    }> = [];

    for (const vol of optimized.volumes) {
      const safeFilename = sanitizeWindowsFilename(vol.filename, 120);
      let newDocId: string | null = null;
      let relPath: string | null = null;
      const hash = sha256Hex(vol.buffer);

      if (saveToVault) {
        newDocId = crypto.randomUUID();
        relPath = this.vault.storeOriginal(vaultRootPath, dek, vol.buffer, newDocId, hash);
      }

      let exportedPath: string | null = null;
      if (exportDir) {
        const dest = assertPathInsideRoot(exportDir, safeFilename);
        publishNewFile(dest, vol.buffer, [vaultRootPath]);
        exportedPath = dest;
      }

      preparedVaultItems.push({
        vol: { ...vol, filename: safeFilename },
        docId: newDocId,
        hash,
        relPath,
        exportedPath,
      });
    }

    const persistTx = sqlite.transaction(() => {
      for (const item of preparedVaultItems) {
        if (item.docId && item.relPath) {
          insertDocStmt.run(
            item.docId,
            item.vol.filename,
            item.vol.byteSize,
            item.hash,
            item.relPath,
            item.vol.pageCount,
            now,
            now,
          );

          insertVersionStmt.run(
            crypto.randomUUID(),
            item.docId,
            item.relPath,
            item.hash,
            item.vol.byteSize,
            signatureWarning ? 0 : 1,
            `Otimizado para protocolo (${presetTagMap[preset]} — máx. ${optimized.targetMaxMb} MB, redução de ${optimized.reductionPercent}%).`,
            userId,
            now,
          );

          if (srcLink) {
            insertLinkStmt.run(
              crypto.randomUUID(),
              item.docId,
              srcLink.client_id,
              srcLink.case_id,
              srcLink.legal_area_id,
              srcLink.subfolder_code,
              item.vol.filename,
              userId,
              now,
            );
          }
        }

        resultVolumes.push({
          filename: item.vol.filename,
          documentId: item.docId,
          exportedPath: item.exportedPath,
          byteSize: item.vol.byteSize,
          pageCount: item.vol.pageCount,
          withinLimit: item.vol.withinLimit,
        });
      }

      this.audit.append(sqlite, {
        userId,
        action: 'pdf.optimized_for_filing',
        entityType: 'documents',
        entityId: src.id,
        summary: {
          preset,
          targetMaxMb: optimized.targetMaxMb,
          originalBytes: optimized.originalBytes,
          finalTotalBytes: optimized.finalTotalBytes,
          reductionPercent: optimized.reductionPercent,
          volumesCount: resultVolumes.length,
          meetsLimit: optimized.meetsLimit,
          savedDocumentIds: resultVolumes.map((v) => v.documentId).filter(Boolean),
        },
      });
    });

    persistTx();

    return {
      sourceDocumentId: src.id,
      preset,
      targetMaxMb: optimized.targetMaxMb,
      targetMaxBytes: optimized.targetMaxBytes,
      originalBytes: optimized.originalBytes,
      finalTotalBytes: optimized.finalTotalBytes,
      reductionPercent: optimized.reductionPercent,
      meetsLimit: optimized.meetsLimit,
      strategyApplied: optimized.strategyApplied,
      signatureWarning,
      volumes: resultVolumes,
    };
  }
}
