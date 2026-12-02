import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import type {
  CalculationRequestInput,
  CalculationSaveInput,
  EconomicIndexStatusDto,
  LegalCalculationDto,
  LegalCalculationSummaryDto,
} from '@shared/schemas/calculators';
import { headlineTotalCents, runCalculation, type CalculationRequest } from '@core/calculators';
import { CalculationInputError, type CalculationResult } from '@core/calculators/types';
import {
  INDEX_IDS,
  IndexTable,
  getEmbeddedDataset,
  mergeDatasets,
  type EconomicIndexDataset,
} from '@core/calculators/indices';
import { resultToCsv, resultToMatrix, resultToStudioAst } from '@core/calculators/exporters';
import { buildXlsxBuffer } from '@core/spreadsheets/xlsxLite';
import type { StudioDocumentAst } from '@shared/templates/studioDocument';
import type { AuditService } from '@services/auditService';
import { fetchEconomicDataset } from '@integrations/bcb/sgsClient';
import type { FetchLike } from '@integrations/ai/adapters';

export type CalculationPdfRenderer = (input: {
  title: string;
  ast: StudioDocumentAst;
  letterheadId?: string | null;
  clientId?: string | null;
  caseId?: string | null;
  processId?: string | null;
}) => Promise<Buffer>;

interface CalculationRow {
  id: string;
  kind: LegalCalculationSummaryDto['kind'];
  title: string;
  input_json: string;
  result_json: string;
  total_cents: number;
  base_date: string;
  indices_version: string;
  client_id: string | null;
  case_id: string | null;
  process_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  client_name: string | null;
  case_title: string | null;
  cnj_number: string | null;
  admin_number: string | null;
}

const SELECT_WITH_LINKS = `
  SELECT lc.*, c.full_name AS client_name, k.title AS case_title, p.cnj_number, p.admin_number
  FROM legal_calculations lc
  LEFT JOIN clients c ON c.id = lc.client_id
  LEFT JOIN legal_cases k ON k.id = lc.case_id
  LEFT JOIN processes p ON p.id = lc.process_id
`;

function isValidDataset(value: unknown): value is EconomicIndexDataset {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<EconomicIndexDataset>;
  if (typeof v.version !== 'string' || typeof v.series !== 'object' || v.series === null) return false;
  return INDEX_IDS.every((id) => {
    const s = (v.series as Record<string, unknown>)[id] as { values?: unknown } | undefined;
    return (
      s !== undefined &&
      typeof s.values === 'object' &&
      s.values !== null &&
      Object.entries(s.values as Record<string, unknown>).every(
        ([k, n]) => /^\d{4}-\d{2}$/.test(k) && typeof n === 'number' && Number.isFinite(n),
      )
    );
  });
}

export class CalculatorsService {
  private cachedTable: { key: string; table: IndexTable } | null = null;

  public constructor(
    private readonly audit: AuditService,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  // ---------------------------------------------------------------------------
  // Índices
  // ---------------------------------------------------------------------------

  private latestUpdate(sqlite: Database.Database): { id: string; dataset: EconomicIndexDataset } | null {
    const row = sqlite
      .prepare('SELECT id, payload_json FROM economic_index_updates ORDER BY created_at DESC, rowid DESC LIMIT 1')
      .get() as { id: string; payload_json: string } | undefined;
    if (!row) return null;
    try {
      const parsed: unknown = JSON.parse(row.payload_json);
      return isValidDataset(parsed) ? { id: row.id, dataset: parsed } : null;
    } catch {
      return null;
    }
  }

  public getIndexTable(sqlite: Database.Database): IndexTable {
    const update = this.latestUpdate(sqlite);
    const key = update?.id ?? 'embedded';
    if (this.cachedTable?.key !== key) {
      this.cachedTable = { key, table: new IndexTable(mergeDatasets(getEmbeddedDataset(), update?.dataset ?? null)) };
    }
    return this.cachedTable.table;
  }

  public indexStatus(sqlite: Database.Database): EconomicIndexStatusDto {
    const update = this.latestUpdate(sqlite);
    const dataset = this.getIndexTable(sqlite).dataset;
    return {
      version: dataset.version,
      generatedAt: dataset.generatedAt,
      source: dataset.source,
      origin: update ? 'downloaded' : 'embedded',
      series: INDEX_IDS.map((id) => ({
        id,
        label: dataset.series[id].label,
        sgsCode: dataset.series[id].sgsCode,
        firstMonth: dataset.series[id].firstMonth,
        lastMonth: dataset.series[id].lastMonth,
      })),
    };
  }

  /** Consulta o Banco Central. Só deve ser chamado após consentimento explícito do usuário (validado no IPC). */
  public async updateIndices(sqlite: Database.Database, userId: string, now = new Date()): Promise<EconomicIndexStatusDto> {
    const dataset = await fetchEconomicDataset(this.fetchImpl, now);
    if (!isValidDataset(dataset)) throw new AppError('INTERNAL_ERROR', 'Resposta do Banco Central em formato inesperado. Nada foi alterado.');
    sqlite.transaction(() => {
      sqlite
        .prepare('INSERT INTO economic_index_updates (id, version, source, payload_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(crypto.randomUUID(), dataset.version, dataset.source, JSON.stringify(dataset), userId, now.toISOString());
      this.audit.append(sqlite, {
        userId,
        action: 'calculations.indices_updated',
        entityType: 'economic_index_updates',
        summary: { version: dataset.version, series: INDEX_IDS.length },
      });
    })();
    this.cachedTable = null;
    return this.indexStatus(sqlite);
  }

  // ---------------------------------------------------------------------------
  // Cálculo
  // ---------------------------------------------------------------------------

  public compute(sqlite: Database.Database, request: CalculationRequestInput): CalculationResult {
    try {
      return runCalculation(request as CalculationRequest, this.getIndexTable(sqlite));
    } catch (err) {
      if (err instanceof CalculationInputError) throw new AppError('VALIDATION_ERROR', err.message);
      if (err instanceof Error && /^Data inválida/.test(err.message)) throw new AppError('VALIDATION_ERROR', err.message);
      throw err;
    }
  }

  private resolveLinks(
    sqlite: Database.Database,
    input: { clientId?: string | null; caseId?: string | null; processId?: string | null },
  ): { clientId: string | null; caseId: string | null; processId: string | null } {
    let clientId = input.clientId ?? null;
    let caseId = input.caseId ?? null;
    const processId = input.processId ?? null;
    if (processId) {
      const p = sqlite
        .prepare(
          `SELECT p.case_id, k.client_id FROM processes p JOIN legal_cases k ON k.id = p.case_id
           WHERE p.id = ? AND p.deleted_at IS NULL AND k.deleted_at IS NULL`,
        )
        .get(processId) as { case_id: string; client_id: string } | undefined;
      if (!p) throw new AppError('NOT_FOUND', 'Processo vinculado não encontrado.');
      if (caseId && caseId !== p.case_id) throw new AppError('VALIDATION_ERROR', 'O processo escolhido não pertence ao caso informado.');
      if (clientId && clientId !== p.client_id) throw new AppError('VALIDATION_ERROR', 'O processo escolhido não pertence ao cliente informado.');
      caseId = p.case_id;
      clientId = p.client_id;
    }
    if (caseId) {
      const k = sqlite
        .prepare('SELECT client_id FROM legal_cases WHERE id = ? AND deleted_at IS NULL')
        .get(caseId) as { client_id: string } | undefined;
      if (!k) throw new AppError('NOT_FOUND', 'Caso vinculado não encontrado.');
      if (clientId && clientId !== k.client_id) throw new AppError('VALIDATION_ERROR', 'O caso escolhido não pertence ao cliente informado.');
      clientId = k.client_id;
    }
    if (clientId) {
      const c = sqlite.prepare('SELECT id FROM clients WHERE id = ? AND deleted_at IS NULL').get(clientId);
      if (!c) throw new AppError('NOT_FOUND', 'Cliente vinculado não encontrado.');
    }
    return { clientId, caseId, processId };
  }

  public save(sqlite: Database.Database, userId: string, input: CalculationSaveInput): LegalCalculationDto {
    const result = this.compute(sqlite, input.request);
    const links = this.resolveLinks(sqlite, input);
    const now = new Date().toISOString();
    const id = input.id ?? crypto.randomUUID();
    const total = headlineTotalCents(result);
    sqlite.transaction(() => {
      if (input.id) {
        const existing = sqlite
          .prepare('SELECT id FROM legal_calculations WHERE id = ? AND deleted_at IS NULL')
          .get(input.id);
        if (!existing) throw new AppError('NOT_FOUND', 'Cálculo não encontrado.');
        sqlite
          .prepare(
            `UPDATE legal_calculations SET kind = ?, title = ?, input_json = ?, result_json = ?, total_cents = ?, base_date = ?,
               indices_version = ?, client_id = ?, case_id = ?, process_id = ?, notes = ?, updated_at = ? WHERE id = ?`,
          )
          .run(
            input.request.kind,
            input.title,
            JSON.stringify(input.request),
            JSON.stringify(result),
            total,
            result.baseDate,
            result.indicesVersion,
            links.clientId,
            links.caseId,
            links.processId,
            input.notes ?? '',
            now,
            id,
          );
      } else {
        sqlite
          .prepare(
            `INSERT INTO legal_calculations (id, kind, title, input_json, result_json, total_cents, base_date, indices_version,
               client_id, case_id, process_id, notes, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            id,
            input.request.kind,
            input.title,
            JSON.stringify(input.request),
            JSON.stringify(result),
            total,
            result.baseDate,
            result.indicesVersion,
            links.clientId,
            links.caseId,
            links.processId,
            input.notes ?? '',
            userId,
            now,
            now,
          );
      }
      this.audit.append(sqlite, {
        userId,
        action: input.id ? 'calculations.updated' : 'calculations.created',
        entityType: 'legal_calculations',
        entityId: id,
        summary: { kind: input.request.kind, linkedToClient: Boolean(links.clientId), linkedToProcess: Boolean(links.processId) },
      });
    })();
    return this.get(sqlite, id);
  }

  private toSummary(row: CalculationRow): LegalCalculationSummaryDto {
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      totalCents: row.total_cents,
      baseDate: row.base_date,
      indicesVersion: row.indices_version,
      clientId: row.client_id,
      clientName: row.client_name,
      caseId: row.case_id,
      caseTitle: row.case_title,
      processId: row.process_id,
      processNumber: row.cnj_number || row.admin_number || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public list(
    sqlite: Database.Database,
    filters: { kind?: 'all' | LegalCalculationSummaryDto['kind']; clientId?: string; caseId?: string; processId?: string; search?: string } = {},
  ): LegalCalculationSummaryDto[] {
    const where: string[] = ['lc.deleted_at IS NULL'];
    const params: string[] = [];
    if (filters.kind && filters.kind !== 'all') {
      where.push('lc.kind = ?');
      params.push(filters.kind);
    }
    if (filters.clientId) {
      where.push('lc.client_id = ?');
      params.push(filters.clientId);
    }
    if (filters.caseId) {
      where.push('lc.case_id = ?');
      params.push(filters.caseId);
    }
    if (filters.processId) {
      where.push('lc.process_id = ?');
      params.push(filters.processId);
    }
    const rows = sqlite
      .prepare(`${SELECT_WITH_LINKS} WHERE ${where.join(' AND ')} ORDER BY lc.updated_at DESC LIMIT 500`)
      .all(...params) as CalculationRow[];
    const term = filters.search?.trim().toLocaleLowerCase('pt-BR');
    return rows
      .map((r) => this.toSummary(r))
      .filter(
        (r) =>
          !term ||
          [r.title, r.clientName, r.caseTitle, r.processNumber].some((v) => v?.toLocaleLowerCase('pt-BR').includes(term)),
      );
  }

  public get(sqlite: Database.Database, id: string): LegalCalculationDto {
    const row = sqlite.prepare(`${SELECT_WITH_LINKS} WHERE lc.id = ? AND lc.deleted_at IS NULL`).get(id) as CalculationRow | undefined;
    if (!row) throw new AppError('NOT_FOUND', 'Cálculo não encontrado.');
    return {
      ...this.toSummary(row),
      notes: row.notes,
      request: JSON.parse(row.input_json) as CalculationRequestInput,
      result: JSON.parse(row.result_json) as CalculationResult,
    };
  }

  public softDelete(sqlite: Database.Database, userId: string, id: string): void {
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      const res = sqlite
        .prepare('UPDATE legal_calculations SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .run(now, now, id);
      if (res.changes === 0) throw new AppError('NOT_FOUND', 'Cálculo não encontrado.');
      this.audit.append(sqlite, { userId, action: 'calculations.deleted', entityType: 'legal_calculations', entityId: id, summary: { soft: true } });
    })();
  }

  public restore(sqlite: Database.Database, userId: string, id: string): LegalCalculationDto {
    sqlite.transaction(() => {
      const res = sqlite
        .prepare('UPDATE legal_calculations SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL')
        .run(new Date().toISOString(), id);
      if (res.changes === 0) throw new AppError('NOT_FOUND', 'Cálculo excluído não encontrado.');
      this.audit.append(sqlite, { userId, action: 'calculations.restored', entityType: 'legal_calculations', entityId: id, summary: {} });
    })();
    return this.get(sqlite, id);
  }

  // ---------------------------------------------------------------------------
  // Exportação
  // ---------------------------------------------------------------------------

  public async exportFile(
    sqlite: Database.Database,
    userId: string,
    input: { id: string; format: 'pdf' | 'csv' | 'xlsx'; targetPath: string; letterheadId?: string | null },
    renderPdf: CalculationPdfRenderer | null,
  ): Promise<string> {
    const calc = this.get(sqlite, input.id);
    let buffer: Buffer;
    if (input.format === 'csv') {
      buffer = Buffer.from(resultToCsv(calc.result), 'utf8');
    } else if (input.format === 'xlsx') {
      const matrix = resultToMatrix(calc.result);
      const width = Math.max(...matrix.map((r) => r.length));
      const padRow = (r: Array<string | number | null>): Array<string | number | null> => [...r, ...Array(width - r.length).fill(null)];
      const [head, ...rest] = matrix;
      buffer = buildXlsxBuffer('Memória de cálculo', padRow(head ?? []).map((c) => (c === null ? '' : String(c))), rest.map(padRow));
    } else {
      if (!renderPdf) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
      buffer = await renderPdf({
        title: calc.title,
        ast: resultToStudioAst({ ...calc.result, title: calc.title }),
        letterheadId: input.letterheadId ?? null,
        clientId: calc.clientId,
        caseId: calc.caseId,
        processId: calc.processId,
      });
    }
    const resolved = path.resolve(input.targetPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    const tmp = `${resolved}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, resolved);
    this.audit.append(sqlite, {
      userId,
      action: 'calculations.exported',
      entityType: 'legal_calculations',
      entityId: calc.id,
      summary: { format: input.format, kind: calc.kind },
    });
    return resolved;
  }
}
