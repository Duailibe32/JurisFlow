import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import {
  buildStandardizedFilename,
  classifyDocument,
  type KnownClientCandidate,
} from '@core/triage/classifier';
import { getDocumentTypeByCode } from '@core/triage/documentTypes';
import type {
  ImportBatchSummaryDto,
  ReviewDetailDto,
  ReviewQueueItemDto,
} from '@shared/schemas/documents';
import type { AuditService } from '@services/auditService';
import { runOcrExtraction } from '@services/ocrRunner';
import type { VaultService } from '@services/vaultService';
import type { ChecklistsService } from './checklistsService';

/** Limites da importação recursiva de pastas (1.5.0): evita laços e varreduras gigantes. */
export const IMPORT_MAX_DEPTH = 16;
export const IMPORT_MAX_FILES = 5000;

export function collectFilesRecursively(inputPaths: string[]): string[] {
  const collected: string[] = [];
  const visit = (target: string, depth: number) => {
    if (collected.length >= IMPORT_MAX_FILES) return;
    if (!fs.existsSync(target)) return;
    // lstat: links simbólicos/junções NÃO são seguidos (evita laços e fuga da pasta escolhida).
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) return;
    if (stat.isFile()) {
      collected.push(target);
      return;
    }
    if (stat.isDirectory() && depth < IMPORT_MAX_DEPTH) {
      for (const entry of fs.readdirSync(target)) {
        visit(path.join(target, entry), depth + 1);
      }
    }
  };
  for (const p of inputPaths) {
    visit(path.resolve(p), 0);
  }
  return collected;
}

export class TriageService {
  private readonly vault: VaultService;
  private readonly checklists: ChecklistsService;
  private readonly audit: AuditService;

  public constructor(
    vault: VaultService,
    checklists: ChecklistsService,
    audit: AuditService,
  ) {
    this.vault = vault;
    this.checklists = checklists;
    this.audit = audit;
  }

  public async importPaths(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    input: {
      paths: string[];
      sourceType: 'drag_drop' | 'folder_import' | 'watched_folder';
    },
  ): Promise<ImportBatchSummaryDto> {
    const filePaths = collectFilesRecursively(input.paths);
    if (filePaths.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Nenhum arquivo encontrado nos caminhos informados.');
    }

    const batchId = crypto.randomUUID();
    const startedAt = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO import_batches (
          id, source_type, total_files, processed_files, pending_review_files, failed_files, status, started_by, started_at
        ) VALUES (?, ?, ?, 0, 0, 0, 'running', ?, ?)`,
      )
      .run(batchId, input.sourceType, filePaths.length, userId, startedAt);

    const { knownClients, areasByCode } = this.loadClassificationContext(sqlite);

    let processedFiles = 0;
    let pendingReviewFiles = 0;
    let failedFiles = 0;
    const failures: Array<{ filename: string; reason: string }> = [];

    for (const filePath of filePaths) {
      const originalFilename = path.basename(filePath);
      try {
        if (!fs.existsSync(filePath)) {
          throw new AppError('NOT_FOUND', 'Arquivo não encontrado no caminho informado.');
        }
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) {
          throw new AppError('VALIDATION_ERROR', 'O item selecionado não é um arquivo regular.');
        }
        if (stat.size <= 0 || stat.size > 100 * 1024 * 1024) {
          throw new AppError('VALIDATION_ERROR', 'Arquivo excede o limite de 100 MB ou está vazio.');
        }
        const buffer = fs.readFileSync(filePath);
        const info = this.vault.validateFileBuffer(originalFilename, buffer);

        // Detecção de duplicata exata pelo SHA-256
        const duplicateRow = sqlite
          .prepare(
            `SELECT id, original_filename FROM documents
             WHERE sha256 = ? AND deleted_at IS NULL
             LIMIT 1`,
          )
          .get(info.sha256) as { id: string; original_filename: string } | undefined;

        const documentId = crypto.randomUUID();
        const versionId = crypto.randomUUID();
        const now = new Date().toISOString();

        // Preserva o arquivo original intacto e cifrado antes de qualquer processamento
        const vaultRelPath = this.vault.storeOriginal(
          vaultRootPath,
          dek,
          buffer,
          documentId,
          info.sha256,
        );

        sqlite.transaction(() => {
          sqlite.prepare(`INSERT INTO documents (
            id, import_batch_id, original_filename, mime_type, extension, byte_size, sha256,
            vault_original_relpath, has_digital_signature, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'received', ?, ?)`)
            .run(documentId, batchId, originalFilename, info.mimeType, info.extension, info.byteSize,
              info.sha256, vaultRelPath, info.hasDigitalSignature ? 1 : 0, now, now);
          sqlite.prepare(`INSERT INTO document_versions (
            id, document_id, vault_relpath, sha256, byte_size, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`)
            .run(versionId, documentId, vaultRelPath, info.sha256, info.byteSize, userId, now);
        })();

        // Extração de texto / OCR local
        const extraction = await runOcrExtraction(buffer, info.extension);

        const classification = classifyDocument({
          originalFilename,
          extension: info.extension,
          pages: extraction.pages,
          knownClients,
          knownAreasByCode: areasByCode,
        });

        const warnings: string[] = [];
        if (duplicateRow) {
          warnings.push(
            `Possível duplicata exata (mesmo SHA-256) do arquivo "${duplicateRow.original_filename}".`,
          );
        }
        if (info.hasDigitalSignature) {
          warnings.push(
            'Documento assinado digitalmente detectado. O original será preservado sem modificações.',
          );
        }
        if (classification.isAmbiguous && classification.ambiguityReason) {
          warnings.push(classification.ambiguityReason);
        }

        const insertDocTx = sqlite.transaction(() => {
          sqlite.prepare(`UPDATE documents SET has_searchable_text = ?, page_count = ?,
            status = 'awaiting_review', updated_at = ? WHERE id = ?`)
            .run(extraction.hasSearchableText ? 1 : 0, extraction.pageCount, now, documentId);

          sqlite
            .prepare(
              `INSERT INTO ocr_results (
                id, document_id, engine, language, full_text, pages_json, avg_confidence, processing_ms, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              crypto.randomUUID(),
              documentId,
              extraction.engine,
              extraction.language,
              extraction.fullText,
              JSON.stringify(extraction.pages),
              extraction.avgConfidence,
              extraction.processingMs,
              now,
            );

          sqlite
            .prepare(
              `INSERT INTO document_classifications (
                id, document_id, suggested_doc_type, confirmed_doc_type, confidence,
                extracted_entities_json, candidate_holders_json, is_ambiguous, ambiguity_reason, created_at
              ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              crypto.randomUUID(),
              documentId,
              classification.suggestedDocType,
              classification.confidence,
              JSON.stringify(classification.extractedEntities),
              JSON.stringify(classification.candidateHolders),
              classification.isAmbiguous ? 1 : 0,
              classification.ambiguityReason,
              now,
            );

          sqlite
            .prepare(
              `INSERT INTO review_queue (
                id, document_id, import_batch_id, suggested_client_id, suggested_case_id,
                suggested_area_id, suggested_subfolder_code, suggested_filename,
                duplicate_of_document_id, warnings_json, review_status, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
            )
            .run(
              crypto.randomUUID(),
              documentId,
              batchId,
              classification.suggestedClientId,
              classification.suggestedCaseId,
              classification.suggestedAreaId,
              classification.suggestedSubfolderCode,
              classification.suggestedFilename,
              duplicateRow?.id ?? null,
              JSON.stringify(warnings),
              now,
            );
        });

        insertDocTx();
        processedFiles += 1;
        pendingReviewFiles += 1;
      } catch (err) {
        failedFiles += 1;
        failures.push({
          filename: originalFilename,
          reason: err instanceof Error ? err.message : 'Falha desconhecida ao importar arquivo.',
        });
      }
    }

    const finalStatus =
      failedFiles === filePaths.length
        ? 'failed'
        : failedFiles > 0
          ? 'partial'
          : 'completed';
    const finishedAt = new Date().toISOString();

    sqlite
      .prepare(
        `UPDATE import_batches
         SET processed_files = ?, pending_review_files = ?, failed_files = ?, status = ?, finished_at = ?
         WHERE id = ?`,
      )
      .run(processedFiles, pendingReviewFiles, failedFiles, finalStatus, finishedAt, batchId);

    this.audit.append(sqlite, {
      userId,
      action: 'triage.batch_imported',
      entityType: 'import_batches',
      entityId: batchId,
      summary: {
        sourceType: input.sourceType,
        totalFiles: filePaths.length,
        processedFiles,
        failedFiles,
      },
    });

    return {
      batchId,
      totalFiles: filePaths.length,
      processedFiles,
      pendingReviewFiles,
      failedFiles,
      status: finalStatus,
      failures,
    };
  }

  public recoverInterruptedBatches(sqlite: Database.Database): number {
    const res = sqlite
      .prepare(
        `UPDATE import_batches
         SET status = 'interrupted', finished_at = COALESCE(finished_at, ?)
         WHERE status = 'running'`,
      )
      .run(new Date().toISOString());
    const pending = sqlite.prepare(`SELECT id, import_batch_id, original_filename FROM documents
      WHERE status = 'received' AND deleted_at IS NULL`).all() as Array<{
      id: string; import_batch_id: string | null; original_filename: string;
    }>;
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      for (const doc of pending) {
        sqlite.prepare(`INSERT INTO ocr_results (id, document_id, engine, created_at)
          VALUES (?, ?, 'interrupted', ?)`).run(crypto.randomUUID(), doc.id, now);
        sqlite.prepare(`INSERT INTO document_classifications
          (id, document_id, suggested_doc_type, is_ambiguous, ambiguity_reason, created_at)
          VALUES (?, ?, 'desconhecido', 1, 'Processamento interrompido', ?)`)
          .run(crypto.randomUUID(), doc.id, now);
        sqlite.prepare(`INSERT INTO review_queue
          (id, document_id, import_batch_id, suggested_filename, warnings_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), doc.id, doc.import_batch_id,
          doc.original_filename, JSON.stringify(['Importação interrompida. Solicite o reprocessamento.']), now);
        sqlite.prepare("UPDATE documents SET status = 'awaiting_review', updated_at = ? WHERE id = ?").run(now, doc.id);
      }
    })();
    return res.changes;
  }

  public listReviewQueue(
    sqlite: Database.Database,
    statusFilter: 'pending' | 'all' | 'approved' | 'rejected' = 'pending',
  ): ReviewQueueItemDto[] {
    const rows = sqlite
      .prepare(
        `SELECT rq.id AS review_id, rq.document_id, rq.suggested_client_id, rq.suggested_case_id,
                rq.suggested_area_id, rq.suggested_subfolder_code, rq.suggested_filename,
                rq.duplicate_of_document_id, rq.warnings_json, rq.review_status, rq.created_at,
                d.original_filename, d.extension, d.byte_size, d.sha256, d.has_digital_signature,
                d.has_searchable_text, d.page_count,
                o.engine AS ocr_engine, o.avg_confidence AS ocr_confidence,
                dc.suggested_doc_type, dc.confidence AS classification_confidence,
                dc.is_ambiguous, dc.ambiguity_reason,
                c.full_name AS suggested_client_name
         FROM review_queue rq
         JOIN documents d ON d.id = rq.document_id
         LEFT JOIN ocr_results o ON o.document_id = d.id
         LEFT JOIN document_classifications dc ON dc.document_id = d.id
         LEFT JOIN clients c ON c.id = rq.suggested_client_id
         WHERE d.deleted_at IS NULL
           AND (? = 'all' OR rq.review_status = ?)
         ORDER BY rq.created_at DESC`,
      )
      .all(statusFilter, statusFilter) as Array<{
      review_id: string;
      document_id: string;
      suggested_client_id: string | null;
      suggested_case_id: string | null;
      suggested_area_id: string | null;
      suggested_subfolder_code: string;
      suggested_filename: string;
      duplicate_of_document_id: string | null;
      warnings_json: string;
      review_status: string;
      created_at: string;
      original_filename: string;
      extension: string;
      byte_size: number;
      sha256: string;
      has_digital_signature: number;
      has_searchable_text: number;
      page_count: number;
      ocr_engine: string | null;
      ocr_confidence: number | null;
      suggested_doc_type: string | null;
      classification_confidence: number | null;
      is_ambiguous: number | null;
      ambiguity_reason: string | null;
      suggested_client_name: string | null;
    }>;

    return rows.map((r) => {
      const docTypeCode = r.suggested_doc_type ?? 'desconhecido';
      const def = getDocumentTypeByCode(docTypeCode);
      let warnings: string[];
      try {
        warnings = JSON.parse(r.warnings_json) as string[];
      } catch {
        warnings = [];
      }

      return {
        reviewId: r.review_id,
        documentId: r.document_id,
        originalFilename: r.original_filename,
        extension: r.extension,
        byteSize: r.byte_size,
        sha256: r.sha256,
        hasDigitalSignature: r.has_digital_signature === 1,
        hasSearchableText: r.has_searchable_text === 1,
        pageCount: r.page_count,
        ocrEngine: r.ocr_engine ?? 'unknown',
        ocrConfidence: r.ocr_confidence ?? 0,
        suggestedDocType: docTypeCode,
        suggestedDocLabel: def.label,
        classificationConfidence: r.classification_confidence ?? 0,
        isAmbiguous: (r.is_ambiguous ?? 1) === 1,
        ambiguityReason: r.ambiguity_reason ?? '',
        suggestedClientId: r.suggested_client_id,
        suggestedClientName: r.suggested_client_name,
        suggestedCaseId: r.suggested_case_id,
        suggestedAreaId: r.suggested_area_id,
        suggestedSubfolderCode: r.suggested_subfolder_code,
        suggestedFilename: r.suggested_filename,
        duplicateOfDocumentId: r.duplicate_of_document_id,
        warnings,
        reviewStatus: r.review_status,
        createdAt: r.created_at,
      };
    });
  }

  public getReviewDetail(sqlite: Database.Database, reviewId: string): ReviewDetailDto {
    const item = this.listReviewQueue(sqlite, 'all').find((i) => i.reviewId === reviewId);
    if (!item) throw new AppError('NOT_FOUND', 'Item da fila de revisão não encontrado.');

    const ocrRow = sqlite
      .prepare('SELECT full_text FROM ocr_results WHERE document_id = ?')
      .get(item.documentId) as { full_text: string } | undefined;

    const clsRow = sqlite
      .prepare(
        'SELECT extracted_entities_json, candidate_holders_json FROM document_classifications WHERE document_id = ?',
      )
      .get(item.documentId) as
      | { extracted_entities_json: string; candidate_holders_json: string }
      | undefined;

    let extractedEntities: ReviewDetailDto['extractedEntities'] = [];
    let candidateHolders: ReviewDetailDto['candidateHolders'] = [];

    try {
      if (clsRow) {
        extractedEntities = JSON.parse(clsRow.extracted_entities_json);
        candidateHolders = JSON.parse(clsRow.candidate_holders_json);
      }
    } catch {
      // fallback vazio
    }

    return {
      ...item,
      ocrText: ocrRow?.full_text ?? '',
      extractedEntities,
      candidateHolders,
    };
  }

  public approveReviewItem(
    sqlite: Database.Database,
    userId: string,
    input: {
      reviewId: string;
      docTypeCode: string;
      clientId: string;
      caseId: string | null;
      legalAreaId: string;
      subfolderCode: string;
      standardizedName: string;
      processId: string | null;
    },
  ): void {
    const rq = sqlite
      .prepare("SELECT id, document_id FROM review_queue WHERE id = ? AND review_status = 'pending'")
      .get(input.reviewId) as { id: string; document_id: string } | undefined;
    if (!rq) throw new AppError('NOT_FOUND', 'Item de revisão não encontrado.');

    const client = sqlite
      .prepare('SELECT id, full_name FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(input.clientId) as { id: string; full_name: string } | undefined;
    if (!client) throw new AppError('NOT_FOUND', 'Cliente de destino não encontrado.');
    if (input.caseId && !sqlite.prepare(
      'SELECT 1 FROM legal_cases WHERE id = ? AND client_id = ? AND deleted_at IS NULL',
    ).get(input.caseId, input.clientId)) {
      throw new AppError('VALIDATION_ERROR', 'O caso não pertence ao cliente selecionado.');
    }
    if (input.processId && (!input.caseId || !sqlite.prepare(
      'SELECT 1 FROM processes WHERE id = ? AND case_id = ? AND deleted_at IS NULL',
    ).get(input.processId, input.caseId))) {
      throw new AppError('VALIDATION_ERROR', 'O processo não pertence ao caso selecionado.');
    }

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE document_classifications
           SET confirmed_doc_type = ?, is_ambiguous = 0
           WHERE document_id = ?`,
        )
        .run(input.docTypeCode, rq.document_id);

      sqlite
        .prepare(
          `UPDATE documents
           SET status = 'approved', updated_at = ?
           WHERE id = ?`,
        )
        .run(now, rq.document_id);

      sqlite
        .prepare(
          `UPDATE review_queue
           SET review_status = 'approved', reviewed_by = ?, reviewed_at = ?,
               suggested_client_id = ?, suggested_case_id = ?, suggested_area_id = ?,
               suggested_subfolder_code = ?, suggested_filename = ?
           WHERE id = ?`,
        )
        .run(
          userId,
          now,
          input.clientId,
          input.caseId,
          input.legalAreaId,
          input.subfolderCode,
          input.standardizedName,
          rq.id,
        );

      sqlite
        .prepare('DELETE FROM document_links WHERE document_id = ? AND is_primary = 1')
        .run(rq.document_id);

      sqlite
        .prepare(
          `INSERT INTO document_links (
            id, document_id, client_id, case_id, process_id, legal_area_id,
            subfolder_code, standardized_name, is_primary, linked_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          rq.document_id,
          input.clientId,
          input.caseId,
          input.processId,
          input.legalAreaId,
          input.subfolderCode,
          input.standardizedName,
          userId,
          now,
        );

      if (input.caseId) {
        this.checklists.syncWithApprovedDocument(
          sqlite,
          input.caseId,
          input.docTypeCode,
          rq.document_id,
        );
      }

      this.audit.append(sqlite, {
        userId,
        action: 'triage.approved',
        entityType: 'documents',
        entityId: rq.document_id,
        summary: {
          docTypeCode: input.docTypeCode,
          clientId: input.clientId,
          caseId: input.caseId,
          subfolderCode: input.subfolderCode,
        },
      });
    });

    tx();
  }

  public batchApproveLowRisk(
    sqlite: Database.Database,
    userId: string,
    reviewIds: string[],
  ): { approvedCount: number; skippedIds: string[] } {
    let approvedCount = 0;
    const skippedIds: string[] = [];
    const pendingById = new Map(
      this.listReviewQueue(sqlite, 'pending').map((item) => [item.reviewId, item]),
    );

    for (const reviewId of new Set(reviewIds)) {
      const item = pendingById.get(reviewId);
      if (!item) {
        skippedIds.push(reviewId);
        continue;
      }

      // Nunca aprovar automaticamente documentos ambíguos, desconhecidos, duplicados ou sem cliente/área
      if (
        item.isAmbiguous ||
        item.suggestedDocType === 'desconhecido' ||
        item.duplicateOfDocumentId !== null ||
        !item.suggestedClientId ||
        !item.suggestedAreaId
      ) {
        skippedIds.push(reviewId);
        continue;
      }

      const finalName = buildStandardizedFilename({
        docTypeCode: item.suggestedDocType,
        clientName: item.suggestedClientName,
        extension: item.extension,
      });

      this.approveReviewItem(sqlite, userId, {
        reviewId: item.reviewId,
        docTypeCode: item.suggestedDocType,
        clientId: item.suggestedClientId,
        caseId: item.suggestedCaseId,
        legalAreaId: item.suggestedAreaId,
        subfolderCode: item.suggestedSubfolderCode,
        standardizedName: finalName,
        processId: null,
      });
      approvedCount += 1;
    }

    return { approvedCount, skippedIds };
  }

  public rejectReviewItem(
    sqlite: Database.Database,
    userId: string,
    reviewId: string,
    reason: string,
  ): void {
    const rq = sqlite
      .prepare('SELECT id, document_id FROM review_queue WHERE id = ?')
      .get(reviewId) as { id: string; document_id: string } | undefined;
    if (!rq) throw new AppError('NOT_FOUND', 'Item não encontrado.');

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE review_queue SET review_status = 'rejected', reviewed_by = ?, reviewed_at = ? WHERE id = ?`,
        )
        .run(userId, now, rq.id);
      sqlite
        .prepare("UPDATE documents SET status = 'rejected', updated_at = ? WHERE id = ?")
        .run(now, rq.document_id);

      this.audit.append(sqlite, {
        userId,
        action: 'triage.rejected',
        entityType: 'documents',
        entityId: rq.document_id,
        summary: { reason },
      });
    });
    tx();
  }

  public async reprocessReviewItem(
    sqlite: Database.Database,
    dek: Buffer,
    vaultRootPath: string,
    userId: string,
    reviewId: string,
  ): Promise<ReviewDetailDto> {
    const rq = sqlite
      .prepare(
        `SELECT rq.id, rq.document_id, d.original_filename, d.extension, d.vault_original_relpath, d.sha256
         FROM review_queue rq
         JOIN documents d ON d.id = rq.document_id
         WHERE rq.id = ?`,
      )
      .get(reviewId) as
      | {
          id: string;
          document_id: string;
          original_filename: string;
          extension: string;
          vault_original_relpath: string;
          sha256: string;
        }
      | undefined;

    if (!rq) throw new AppError('NOT_FOUND', 'Item não encontrado.');

    const plainBuf = this.vault.readDecrypted(vaultRootPath, dek, rq.vault_original_relpath, rq.sha256);
    const extraction = await runOcrExtraction(plainBuf, rq.extension);
    const { knownClients, areasByCode } = this.loadClassificationContext(sqlite);

    const classification = classifyDocument({
      originalFilename: rq.original_filename,
      extension: rq.extension,
      pages: extraction.pages,
      knownClients,
      knownAreasByCode: areasByCode,
    });

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE ocr_results
           SET engine = ?, full_text = ?, pages_json = ?, avg_confidence = ?, processing_ms = ?
           WHERE document_id = ?`,
        )
        .run(
          extraction.engine,
          extraction.fullText,
          JSON.stringify(extraction.pages),
          extraction.avgConfidence,
          extraction.processingMs,
          rq.document_id,
        );

      sqlite
        .prepare(
          `UPDATE document_classifications
           SET suggested_doc_type = ?, confidence = ?, extracted_entities_json = ?,
               candidate_holders_json = ?, is_ambiguous = ?, ambiguity_reason = ?
           WHERE document_id = ?`,
        )
        .run(
          classification.suggestedDocType,
          classification.confidence,
          JSON.stringify(classification.extractedEntities),
          JSON.stringify(classification.candidateHolders),
          classification.isAmbiguous ? 1 : 0,
          classification.ambiguityReason,
          rq.document_id,
        );

      sqlite
        .prepare(
          `UPDATE review_queue
           SET suggested_client_id = ?, suggested_case_id = ?, suggested_area_id = ?,
               suggested_subfolder_code = ?, suggested_filename = ?, review_status = 'pending'
           WHERE id = ?`,
        )
        .run(
          classification.suggestedClientId,
          classification.suggestedCaseId,
          classification.suggestedAreaId,
          classification.suggestedSubfolderCode,
          classification.suggestedFilename,
          rq.id,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'triage.reprocessed',
        entityType: 'documents',
        entityId: rq.document_id,
        summary: { suggestedDocType: classification.suggestedDocType },
      });
    });
    tx();

    return this.getReviewDetail(sqlite, reviewId);
  }

  private loadClassificationContext(sqlite: Database.Database): {
    knownClients: KnownClientCandidate[];
    areasByCode: Map<string, string>;
  } {
    const clientsRows = sqlite
      .prepare(
        `SELECT id, full_name, cpf_cnpj_normalized
         FROM clients
         WHERE deleted_at IS NULL`,
      )
      .all() as Array<{
      id: string;
      full_name: string;
      cpf_cnpj_normalized: string | null;
    }>;

    const caseRows = sqlite
      .prepare(
        `SELECT id, client_id, legal_area_id
         FROM legal_cases
         WHERE deleted_at IS NULL
         ORDER BY created_at DESC`,
      )
      .all() as Array<{ id: string; client_id: string; legal_area_id: string }>;

    const primaryCaseByClient = new Map<string, { caseId: string; areaId: string }>();
    for (const c of caseRows) {
      if (!primaryCaseByClient.has(c.client_id)) {
        primaryCaseByClient.set(c.client_id, { caseId: c.id, areaId: c.legal_area_id });
      }
    }

    const knownClients: KnownClientCandidate[] = clientsRows.map((c) => {
      const primary = primaryCaseByClient.get(c.id);
      return {
        id: c.id,
        fullName: c.full_name,
        cpfCnpjNormalized: c.cpf_cnpj_normalized,
        primaryAreaId: primary?.areaId ?? null,
        primaryCaseId: primary?.caseId ?? null,
      };
    });

    const areas = sqlite
      .prepare('SELECT id, code FROM legal_areas')
      .all() as Array<{ id: string; code: string }>;
    const areasByCode = new Map(areas.map((a) => [a.code, a.id]));

    return { knownClients, areasByCode };
  }
}
