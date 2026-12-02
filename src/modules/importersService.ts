import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { parseTrelloCsv, parseTrelloJson, type ParsedTrelloBoard } from '@core/importers/trelloParser';
import { parseCsvRows, parseXlsxRows, type ParsedTableResult } from '@core/spreadsheets/xlsxLite';
import { isValidCpfOrCnpj, onlyDigits } from '@core/validators';
import type {
  ClientsImportPreviewDto,
  ImportBatchSummaryDto,
  TrelloPreviewDto,
} from '@shared/schemas/productivity';
import type { ClientsService } from '@modules/clientsService';
import type { AuditService } from '@services/auditService';

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

function resolveTrelloSource(input: {
  filePath?: string;
  rawContent?: string;
  fileName?: string;
  sourceFormat?: 'trello_json' | 'trello_csv';
}): { parsed: ParsedTrelloBoard; sourceName: string } {
  let raw = input.rawContent ?? '';
  let sourceName = input.fileName?.trim() || 'Trello';
  let format = input.sourceFormat;

  if (input.filePath) {
    if (!fs.existsSync(input.filePath)) {
      throw new AppError('NOT_FOUND', 'Arquivo do Trello não encontrado.');
    }
    const stat = fs.statSync(input.filePath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_IMPORT_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'Arquivo do Trello inválido ou excede 25 MB.');
    }
    raw = fs.readFileSync(input.filePath, 'utf8');
    sourceName = path.basename(input.filePath);
    if (!format) {
      format = input.filePath.toLowerCase().endsWith('.csv') ? 'trello_csv' : 'trello_json';
    }
  }

  if (Buffer.byteLength(raw, 'utf8') > MAX_IMPORT_BYTES) {
    throw new AppError('VALIDATION_ERROR', 'Conteúdo do Trello excede o limite de 25 MB.');
  }

  if (!raw.trim()) {
    throw new AppError('VALIDATION_ERROR', 'Conteúdo do arquivo do Trello está vazio.');
  }

  if (!format) {
    const trimmed = raw.trimStart();
    format = trimmed.startsWith('{') || trimmed.startsWith('[') ? 'trello_json' : 'trello_csv';
  }

  const parsed =
    format === 'trello_json'
      ? parseTrelloJson(raw)
      : parseTrelloCsv(raw, sourceName.replace(/\.(csv|json)$/i, '') || 'Quadro Trello');

  return { parsed, sourceName };
}

function resolveClientsTable(input: {
  filePath?: string;
  rawBase64?: string;
  fileName?: string;
  sourceFormat?: 'csv' | 'xlsx';
}): { table: ParsedTableResult; sourceFormat: 'csv' | 'xlsx'; sourceName: string } {
  let buffer: Buffer;
  let sourceName = input.fileName?.trim() || 'clientes';
  let format = input.sourceFormat;

  if (input.filePath) {
    if (!fs.existsSync(input.filePath)) {
      throw new AppError('NOT_FOUND', 'Planilha de clientes não encontrada.');
    }
    const stat = fs.statSync(input.filePath);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_IMPORT_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'Planilha de clientes inválida ou excede 25 MB.');
    }
    buffer = fs.readFileSync(input.filePath);
    sourceName = path.basename(input.filePath);
    if (!format) {
      format = input.filePath.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv';
    }
  } else if (input.rawBase64) {
    buffer = Buffer.from(input.rawBase64, 'base64');
    if (buffer.length > MAX_IMPORT_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'Planilha de clientes excede 25 MB.');
    }
    if (!format) {
      format = sourceName.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv';
    }
  } else {
    throw new AppError('VALIDATION_ERROR', 'Informe o arquivo CSV/XLSX de clientes.');
  }

  if (
    format === 'xlsx' &&
    (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04)
  ) {
    throw new AppError('SECURITY_ERROR', 'Arquivo XLSX inválido: assinatura OOXML/ZIP ausente.');
  }

  const table =
    format === 'xlsx' ? parseXlsxRows(buffer) : parseCsvRows(buffer.toString('utf8'));

  return { table, sourceFormat: format, sourceName };
}

function suggestClientColumnMapping(headers: string[]): Record<string, string> {
  const find = (candidates: string[]): string => {
    for (const c of candidates) {
      const exact = headers.find((h) => h.trim().toLowerCase() === c);
      if (exact) return exact;
    }
    for (const c of candidates) {
      const partial = headers.find((h) => h.trim().toLowerCase().includes(c));
      if (partial) return partial;
    }
    return '';
  };

  return {
    fullName: find(['nome completo', 'nome', 'cliente', 'razao social', 'full_name']),
    cpfCnpj: find(['cpf/cnpj', 'cpf', 'cnpj', 'documento']),
    personType: find(['tipo', 'pessoa', 'person_type']),
    phone: find(['telefone', 'fone', 'celular', 'phone']),
    whatsapp: find(['whatsapp', 'zap']),
    email: find(['e-mail', 'email']),
    rg: find(['rg', 'identidade']),
    address: find(['endereco', 'endereço', 'logradouro', 'address']),
    notes: find(['observacoes', 'observações', 'notas', 'notes']),
  };
}

export class ImportersService {
  private readonly clients: ClientsService;
  private readonly audit: AuditService;

  public constructor(clients: ClientsService, audit: AuditService) {
    this.clients = clients;
    this.audit = audit;
  }

  public listImportBatches(sqlite: Database.Database): ImportBatchSummaryDto[] {
    const rows = sqlite
      .prepare(
        `SELECT id, source_name, source_format, board_id, imported_count, skipped_count, status, created_at, undone_at
         FROM trello_import_batches
         ORDER BY created_at DESC LIMIT 50`,
      )
      .all() as Array<{
      id: string;
      source_name: string;
      source_format: ImportBatchSummaryDto['sourceFormat'];
      board_id: string | null;
      imported_count: number;
      skipped_count: number;
      status: 'applied' | 'undone';
      created_at: string;
      undone_at: string | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      sourceName: r.source_name,
      sourceFormat: r.source_format,
      boardId: r.board_id,
      importedCount: r.imported_count,
      skippedCount: r.skipped_count,
      status: r.status,
      createdAt: r.created_at,
      undoneAt: r.undone_at,
    }));
  }

  public previewTrello(
    sqlite: Database.Database,
    input: {
      filePath?: string;
      rawContent?: string;
      fileName?: string;
      sourceFormat?: 'trello_json' | 'trello_csv';
    },
  ): TrelloPreviewDto {
    const { parsed } = resolveTrelloSource(input);
    const existingTitles = new Set(
      (
        sqlite
          .prepare('SELECT title FROM cards WHERE deleted_at IS NULL')
          .all() as Array<{ title: string }>
      ).map((r) => r.title.trim().toLowerCase()),
    );

    const sampleCards = parsed.cards.slice(0, 15).map((c) => ({
      title: c.title,
      listName: c.listName,
      dueAt: c.dueAt,
      isDuplicate: existingTitles.has(c.title.trim().toLowerCase()),
    }));

    const duplicateCardsCount = parsed.cards.filter((c) =>
      existingTitles.has(c.title.trim().toLowerCase()),
    ).length;

    const countsByCol = new Map<string, number>();
    for (const c of parsed.cards) {
      countsByCol.set(c.listName, (countsByCol.get(c.listName) ?? 0) + 1);
    }

    return {
      sourceFormat: parsed.sourceFormat,
      boardName: parsed.boardName,
      columnsCount: parsed.columns.length,
      cardsCount: parsed.cards.length,
      labelsCount: parsed.labels.length,
      duplicateCardsCount,
      columns: parsed.columns.map((col) => ({
        name: col.name,
        cardsCount: countsByCol.get(col.name) ?? 0,
      })),
      sampleCards,
    };
  }

  public importTrello(
    sqlite: Database.Database,
    userId: string,
    input: {
      filePath?: string;
      rawContent?: string;
      fileName?: string;
      sourceFormat?: 'trello_json' | 'trello_csv';
      targetBoardId?: string | null;
      boardName?: string;
    },
  ): ImportBatchSummaryDto {
    const { parsed, sourceName } = resolveTrelloSource(input);
    const batchId = crypto.randomUUID();
    const now = new Date().toISOString();

    const createdColumnIds: string[] = [];
    const createdCardIds: string[] = [];
    const createdLabelIds: string[] = [];
    let importedCount = 0;
    let skippedCount = 0;
    let boardId = input.targetBoardId ?? '';
    let createdBoard = false;

    const tx = sqlite.transaction(() => {
      if (boardId) {
        const boardRow = sqlite
          .prepare('SELECT id FROM boards WHERE id = ? AND deleted_at IS NULL')
          .get(boardId) as { id: string } | undefined;
        if (!boardRow) {
          throw new AppError('NOT_FOUND', 'Quadro Kanban de destino não encontrado.');
        }
      } else {
        boardId = crypto.randomUUID();
        createdBoard = true;
        sqlite
          .prepare(
            `INSERT INTO boards (id, legal_area_id, name, description, is_default, created_at, updated_at, deleted_at)
             VALUES (?, NULL, ?, ?, 0, ?, ?, NULL)`,
          )
          .run(
            boardId,
            input.boardName?.trim() || parsed.boardName,
            `Importado de ${sourceName}`,
            now,
            now,
          );
      }

      const existingCols = sqlite
        .prepare('SELECT id, name, position FROM board_columns WHERE board_id = ?')
        .all(boardId) as Array<{ id: string; name: string; position: number }>;
      const colByName = new Map(existingCols.map((c) => [c.name.trim().toLowerCase(), c.id]));
      let nextColPos = existingCols.length;

      const colExternalToDb = new Map<string, string>();
      for (const col of parsed.columns) {
        const key = col.name.trim().toLowerCase();
        const existingId = colByName.get(key);
        if (existingId) {
          colExternalToDb.set(col.externalId, existingId);
        } else {
          const newColId = crypto.randomUUID();
          const stageKey = key
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '') || `stage_${nextColPos + 1}`;
          sqlite
            .prepare(
              `INSERT INTO board_columns (id, board_id, name, stage_key, position, wip_limit, color_hex, created_at)
               VALUES (?, ?, ?, ?, ?, NULL, '#263D57', ?)`,
            )
            .run(newColId, boardId, col.name, stageKey, nextColPos, now);
          nextColPos += 1;
          colByName.set(key, newColId);
          colExternalToDb.set(col.externalId, newColId);
          createdColumnIds.push(newColId);
        }
      }

      const existingLabels = sqlite
        .prepare('SELECT id, name FROM labels WHERE board_id = ? OR board_id IS NULL')
        .all(boardId) as Array<{ id: string; name: string }>;
      const labelByName = new Map(existingLabels.map((l) => [l.name.trim().toLowerCase(), l.id]));

      for (const lbl of parsed.labels) {
        const key = lbl.name.trim().toLowerCase();
        if (!labelByName.has(key)) {
          const newLblId = crypto.randomUUID();
          sqlite
            .prepare('INSERT INTO labels (id, board_id, name, color_hex, created_at) VALUES (?, ?, ?, ?, ?)')
            .run(newLblId, boardId, lbl.name, lbl.color, now);
          labelByName.set(key, newLblId);
          createdLabelIds.push(newLblId);
        }
      }

      const existingCards = new Set(
        (
          sqlite
            .prepare('SELECT title FROM cards WHERE board_id = ? AND deleted_at IS NULL')
            .all(boardId) as Array<{ title: string }>
        ).map((c) => c.title.trim().toLowerCase()),
      );

      for (const card of parsed.cards) {
        const normTitle = card.title.trim().toLowerCase();
        if (existingCards.has(normTitle)) {
          skippedCount += 1;
          continue;
        }
        existingCards.add(normTitle);

        const targetColId =
          colExternalToDb.get(card.listExternalId) ??
          colByName.get(card.listName.trim().toLowerCase()) ??
          Array.from(colByName.values())[0];

        if (!targetColId) {
          skippedCount += 1;
          continue;
        }

        const cardId = crypto.randomUUID();
        sqlite
          .prepare(
            `INSERT INTO cards (
              id, board_id, column_id, client_id, case_id, process_id, legal_area_id,
              responsible_user_id, title, description, priority, position, start_date, due_date,
              involved_value_cents, next_action, stage_entered_at, is_archived, created_at, updated_at, deleted_at
            ) VALUES (?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, 'medium', ?, NULL, ?, 0, '', ?, 0, ?, ?, NULL)`,
          )
          .run(
            cardId,
            boardId,
            targetColId,
            userId,
            card.title,
            card.description,
            card.position,
            card.dueAt,
            now,
            now,
            now,
          );

        for (const lblName of card.labelNames) {
          const lblId = labelByName.get(lblName.trim().toLowerCase());
          if (lblId) {
            sqlite
              .prepare('INSERT OR IGNORE INTO card_labels (card_id, label_id) VALUES (?, ?)')
              .run(cardId, lblId);
          }
        }

        createdCardIds.push(cardId);
        importedCount += 1;
      }

      sqlite
        .prepare(
          `INSERT INTO trello_import_batches (
            id, source_name, source_format, board_id, created_board,
            created_column_ids_json, created_card_ids_json, created_label_ids_json,
            created_client_ids_json, imported_count, skipped_count, status, created_by_user_id, created_at, undone_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, 'applied', ?, ?, NULL)`,
        )
        .run(
          batchId,
          sourceName,
          parsed.sourceFormat,
          boardId,
          createdBoard ? 1 : 0,
          JSON.stringify(createdColumnIds),
          JSON.stringify(createdCardIds),
          JSON.stringify(createdLabelIds),
          importedCount,
          skippedCount,
          userId,
          now,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'importer.trello_apply',
        entityType: 'import_batch',
        entityId: batchId,
        summary: {
          message: `Importação Trello (${sourceName}): ${importedCount} cartões importados, ${skippedCount} duplicados ignorados`,
        },
      });
    });

    tx();

    return {
      id: batchId,
      sourceName,
      sourceFormat: parsed.sourceFormat,
      boardId,
      importedCount,
      skippedCount,
      status: 'applied',
      createdAt: now,
      undoneAt: null,
    };
  }

  public previewClients(input: {
    filePath?: string;
    rawBase64?: string;
    fileName?: string;
    sourceFormat?: 'csv' | 'xlsx';
  }): ClientsImportPreviewDto {
    const { table, sourceFormat } = resolveClientsTable(input);
    return {
      sourceFormat,
      headers: table.headers,
      totalRows: table.totalRows,
      suggestedMap: suggestClientColumnMapping(table.headers),
      sampleRows: table.rows.slice(0, 10),
    };
  }

  public importClients(
    sqlite: Database.Database,
    userId: string,
    input: {
      filePath?: string;
      rawBase64?: string;
      fileName?: string;
      sourceFormat?: 'csv' | 'xlsx';
      columnMap?: Record<string, string | undefined>;
    },
  ): ImportBatchSummaryDto {
    const { table, sourceFormat, sourceName } = resolveClientsTable(input);
    const map = {
      ...suggestClientColumnMapping(table.headers),
      ...(input.columnMap ?? {}),
    };

    const fullNameCol = map.fullName;
    if (!fullNameCol) {
      throw new AppError('VALIDATION_ERROR', 'Mapeie a coluna de Nome Completo antes de importar.');
    }

    const batchId = crypto.randomUUID();
    const now = new Date().toISOString();
    const createdClientIds: string[] = [];
    let importedCount = 0;
    let skippedCount = 0;

    const tx = sqlite.transaction(() => {
      for (const row of table.rows) {
        const fullName = (row[fullNameCol] ?? '').trim();
        if (fullName.length < 2) {
          skippedCount += 1;
          continue;
        }

        const rawCpf = (map.cpfCnpj ? row[map.cpfCnpj] : '')?.trim() ?? '';
        const cpfDigits = onlyDigits(rawCpf);
        if (cpfDigits && !isValidCpfOrCnpj(cpfDigits)) {
          skippedCount += 1;
          continue;
        }

        if (cpfDigits) {
          const dup = sqlite
            .prepare('SELECT id FROM clients WHERE cpf_cnpj_normalized = ? AND deleted_at IS NULL')
            .get(cpfDigits) as { id: string } | undefined;
          if (dup) {
            skippedCount += 1;
            continue;
          }
        }

        const phone = (map.phone ? row[map.phone] : '')?.trim() ?? '';
        const whatsapp = (map.whatsapp ? row[map.whatsapp] : '')?.trim() ?? '';
        const email = (map.email ? row[map.email] : '')?.trim() ?? '';
        const rawType = (map.personType ? row[map.personType] : '')?.trim().toUpperCase() ?? '';
        const personType =
          rawType === 'PJ' || cpfDigits.length === 14 ? ('PJ' as const) : ('PF' as const);

        const contacts: Array<{
          contactType: 'phone' | 'whatsapp' | 'email' | 'other';
          value: string;
          label: string;
          isPrimary: boolean;
        }> = [];
        if (whatsapp) {
          contacts.push({ contactType: 'whatsapp', value: whatsapp, label: 'WhatsApp', isPrimary: true });
        }
        if (phone && phone !== whatsapp) {
          contacts.push({
            contactType: 'phone',
            value: phone,
            label: 'Telefone',
            isPrimary: contacts.length === 0,
          });
        }
        if (email) {
          contacts.push({
            contactType: 'email',
            value: email,
            label: 'E-mail',
            isPrimary: contacts.length === 0,
          });
        }

        const created = this.clients.create(sqlite, userId, {
          personType,
          fullName,
          socialName: '',
          cpfCnpj: cpfDigits,
          rg: (map.rg ? row[map.rg] : '')?.trim() ?? '',
          rgIssuer: '',
          birthDate: null,
          nationality: 'Brasileira',
          maritalStatus: '',
          profession: '',
          address: (map.address ? row[map.address] : '')?.trim() ?? '',
          cep: '',
          legalRepresentative: '',
          leadSource: `Importação ${sourceFormat.toUpperCase()}`,
          firstAttendanceAt: null,
          status: 'active',
          notes: (map.notes ? row[map.notes] : '')?.trim() ?? '',
          contacts,
        });

        createdClientIds.push(created.id);
        importedCount += 1;
      }

      const dbFormat = sourceFormat === 'xlsx' ? 'clients_xlsx' : 'clients_csv';
      sqlite
        .prepare(
          `INSERT INTO trello_import_batches (
            id, source_name, source_format, board_id, created_board,
            created_column_ids_json, created_card_ids_json, created_label_ids_json,
            created_client_ids_json, imported_count, skipped_count, status, created_by_user_id, created_at, undone_at
          ) VALUES (?, ?, ?, NULL, 0, '[]', '[]', '[]', ?, ?, ?, 'applied', ?, ?, NULL)`,
        )
        .run(
          batchId,
          sourceName,
          dbFormat,
          JSON.stringify(createdClientIds),
          importedCount,
          skippedCount,
          userId,
          now,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'importer.clients_apply',
        entityType: 'import_batch',
        entityId: batchId,
        summary: {
          message: `Importação de clientes (${sourceName}): ${importedCount} importados, ${skippedCount} ignorados`,
        },
      });
    });

    tx();

    return {
      id: batchId,
      sourceName,
      sourceFormat: sourceFormat === 'xlsx' ? 'clients_xlsx' : 'clients_csv',
      boardId: null,
      importedCount,
      skippedCount,
      status: 'applied',
      createdAt: now,
      undoneAt: null,
    };
  }

  /**
   * Desfaz transacionalmente uma importação (Trello ou Clientes) sem apagar dados anteriores.
   */
  public undoImportBatch(
    sqlite: Database.Database,
    userId: string,
    batchId: string,
  ): ImportBatchSummaryDto {
    const batch = sqlite
      .prepare('SELECT * FROM trello_import_batches WHERE id = ?')
      .get(batchId) as
      | {
          id: string;
          source_name: string;
          source_format: ImportBatchSummaryDto['sourceFormat'];
          board_id: string | null;
          created_board: number;
          created_column_ids_json: string;
          created_card_ids_json: string;
          created_label_ids_json: string;
          created_client_ids_json: string;
          imported_count: number;
          skipped_count: number;
          status: 'applied' | 'undone';
          created_at: string;
        }
      | undefined;

    if (!batch) {
      throw new AppError('NOT_FOUND', 'Lote de importação não encontrado.');
    }
    if (batch.status === 'undone') {
      throw new AppError('CONFLICT', 'Este lote de importação já foi desfeito.');
    }

    const now = new Date().toISOString();
    const cardIds: string[] = JSON.parse(batch.created_card_ids_json);
    const colIds: string[] = JSON.parse(batch.created_column_ids_json);
    const labelIds: string[] = JSON.parse(batch.created_label_ids_json);
    const clientIds: string[] = JSON.parse(batch.created_client_ids_json);

    const tx = sqlite.transaction(() => {
      for (const cardId of cardIds) {
        sqlite.prepare('DELETE FROM card_labels WHERE card_id = ?').run(cardId);
        sqlite
          .prepare('UPDATE cards SET deleted_at = ?, updated_at = ? WHERE id = ?')
          .run(now, now, cardId);
      }

      for (const lblId of labelIds) {
        sqlite.prepare('DELETE FROM labels WHERE id = ?').run(lblId);
      }

      if (batch.created_board === 1 && batch.board_id) {
        sqlite
          .prepare('UPDATE boards SET deleted_at = ?, updated_at = ? WHERE id = ?')
          .run(now, now, batch.board_id);
      } else {
        for (const colId of colIds) {
          const remaining = sqlite
            .prepare('SELECT COUNT(*) AS total FROM cards WHERE column_id = ? AND deleted_at IS NULL')
            .get(colId) as { total: number };
          if (remaining.total === 0) {
            sqlite.prepare('DELETE FROM board_columns WHERE id = ?').run(colId);
          }
        }
      }

      for (const cliId of clientIds) {
        sqlite
          .prepare('UPDATE clients SET deleted_at = ?, updated_at = ? WHERE id = ?')
          .run(now, now, cliId);
      }

      sqlite
        .prepare("UPDATE trello_import_batches SET status = 'undone', undone_at = ? WHERE id = ?")
        .run(now, batch.id);

      this.audit.append(sqlite, {
        userId,
        action: 'importer.undo',
        entityType: 'import_batch',
        entityId: batch.id,
        summary: { message: `Importação desfeita (${batch.source_name})` },
      });
    });

    tx();

    return {
      id: batch.id,
      sourceName: batch.source_name,
      sourceFormat: batch.source_format,
      boardId: batch.board_id,
      importedCount: batch.imported_count,
      skippedCount: batch.skipped_count,
      status: 'undone',
      createdAt: batch.created_at,
      undoneAt: now,
    };
  }
}
