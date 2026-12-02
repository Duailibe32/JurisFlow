import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { normalizeNameForSearch, onlyDigits, validateCnjNumber } from '@core/validators';
import type {
  ProcessCreateInput,
  ProcessDto,
  ProcessMovementDto,
  ProcessUpdateInput,
} from '@shared/schemas/legal';
import type { AuditService } from '@services/auditService';

interface RawProcessRow {
  id: string;
  case_id: string;
  case_code: string;
  case_title: string;
  client_id: string;
  client_name: string;
  legal_area_name: string;
  process_kind: 'judicial' | 'administrative';
  cnj_number: string;
  admin_number: string;
  court_or_organ: string;
  comarca: string;
  vara_or_unit: string;
  instance: string;
  legal_class: string;
  subject: string;
  parties_summary: string;
  lawyers_summary: string;
  cause_value_cents: number;
  filed_at: string | null;
  last_movement_at: string | null;
  status: string;
  next_action: string;
  official_url: string;
  created_at: string;
  updated_at: string;
}

export class ProcessesService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public list(
    sqlite: Database.Database,
    filters: {
      processKind: 'all' | 'judicial' | 'administrative';
      search: string;
      caseId?: string;
      clientId?: string;
      status: string;
    },
  ): ProcessDto[] {
    const rows = sqlite
      .prepare(
        `SELECT p.*, lc.case_code, lc.title AS case_title, lc.client_id,
                c.full_name AS client_name, la.name AS legal_area_name
         FROM processes p
         JOIN legal_cases lc ON lc.id = p.case_id
         JOIN clients c ON c.id = lc.client_id
         JOIN legal_areas la ON la.id = lc.legal_area_id
         WHERE p.deleted_at IS NULL AND lc.deleted_at IS NULL
         ORDER BY p.updated_at DESC`,
      )
      .all() as RawProcessRow[];

    const movementsByProc = this.loadMovementsMap(sqlite);
    const searchNorm = normalizeNameForSearch(filters.search);
    const searchDigits = onlyDigits(filters.search);

    const results: ProcessDto[] = [];
    for (const r of rows) {
      if (filters.processKind !== 'all' && r.process_kind !== filters.processKind) continue;
      if (filters.caseId && r.case_id !== filters.caseId) continue;
      if (filters.clientId && r.client_id !== filters.clientId) continue;
      if (filters.status !== 'all' && r.status !== filters.status) continue;

      if (searchNorm || searchDigits) {
        const textHit =
          normalizeNameForSearch(r.case_title).includes(searchNorm) ||
          normalizeNameForSearch(r.client_name).includes(searchNorm) ||
          normalizeNameForSearch(r.court_or_organ).includes(searchNorm) ||
          normalizeNameForSearch(r.admin_number).includes(searchNorm) ||
          normalizeNameForSearch(r.cnj_number).includes(searchNorm);
        const digitHit =
          searchDigits.length >= 2 &&
          (onlyDigits(r.cnj_number).includes(searchDigits) ||
            onlyDigits(r.admin_number).includes(searchDigits));
        if (!textHit && !digitHit) continue;
      }

      results.push(this.mapRow(r, movementsByProc.get(r.id) ?? []));
    }

    return results;
  }

  public getById(sqlite: Database.Database, id: string): ProcessDto {
    const r = sqlite
      .prepare(
        `SELECT p.*, lc.case_code, lc.title AS case_title, lc.client_id,
                c.full_name AS client_name, la.name AS legal_area_name
         FROM processes p
         JOIN legal_cases lc ON lc.id = p.case_id
         JOIN clients c ON c.id = lc.client_id
         JOIN legal_areas la ON la.id = lc.legal_area_id
         WHERE p.id = ? AND p.deleted_at IS NULL`,
      )
      .get(id) as RawProcessRow | undefined;

    if (!r) {
      throw new AppError('NOT_FOUND', 'Processo não encontrado.');
    }

    const movements = sqlite
      .prepare(
        `SELECT id, process_id, movement_date, title, description, source, requires_deadline, created_at
         FROM process_movements
         WHERE process_id = ?
         ORDER BY movement_date DESC, created_at DESC`,
      )
      .all(id) as Array<{
      id: string;
      process_id: string;
      movement_date: string;
      title: string;
      description: string;
      source: string;
      requires_deadline: number;
      created_at: string;
    }>;

    return this.mapRow(
      r,
      movements.map((m) => ({
        id: m.id,
        processId: m.process_id,
        movementDate: m.movement_date,
        title: m.title,
        description: m.description,
        source: m.source,
        requiresDeadline: m.requires_deadline === 1,
        createdAt: m.created_at,
      })),
    );
  }

  public create(
    sqlite: Database.Database,
    userId: string,
    input: ProcessCreateInput,
  ): ProcessDto {
    const caseRow = sqlite
      .prepare('SELECT id FROM legal_cases WHERE id = ? AND deleted_at IS NULL')
      .get(input.caseId) as { id: string } | undefined;
    if (!caseRow) {
      throw new AppError('NOT_FOUND', 'Caso jurídico vinculado não encontrado.');
    }

    let cnjNormalized = input.cnjNumber.trim();
    if (input.processKind === 'judicial' && cnjNormalized) {
      const check = validateCnjNumber(cnjNormalized);
      if (!check.validFormat) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Número CNJ inválido. Utilize o padrão 0000000-00.0000.0.00.0000 (20 dígitos).',
        );
      }
      cnjNormalized = check.normalized;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO processes (
          id, case_id, process_kind, cnj_number, admin_number, court_or_organ,
          comarca, vara_or_unit, instance, legal_class, subject, parties_summary,
          lawyers_summary, cause_value_cents, filed_at, status, next_action, official_url,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.caseId,
        input.processKind,
        cnjNormalized,
        input.adminNumber,
        input.courtOrOrgan,
        input.comarca,
        input.varaOrUnit,
        input.instance,
        input.legalClass,
        input.subject,
        input.partiesSummary,
        input.lawyersSummary,
        input.causeValueCents,
        input.filedAt,
        input.status,
        input.nextAction,
        input.officialUrl,
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'process.created',
      entityType: 'processes',
      entityId: id,
      summary: { processKind: input.processKind, caseId: input.caseId },
    });

    return this.getById(sqlite, id);
  }

  public update(
    sqlite: Database.Database,
    userId: string,
    input: ProcessUpdateInput,
  ): ProcessDto {
    const current = sqlite
      .prepare('SELECT id FROM processes WHERE id = ? AND deleted_at IS NULL')
      .get(input.id) as { id: string } | undefined;
    if (!current) {
      throw new AppError('NOT_FOUND', 'Processo não encontrado.');
    }

    let cnjNormalized = input.cnjNumber.trim();
    if (input.processKind === 'judicial' && cnjNormalized) {
      const check = validateCnjNumber(cnjNormalized);
      if (!check.validFormat) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Número CNJ inválido. Utilize o padrão de 20 dígitos.',
        );
      }
      cnjNormalized = check.normalized;
    }

    const now = new Date().toISOString();
    sqlite
      .prepare(
        `UPDATE processes
         SET case_id = ?, process_kind = ?, cnj_number = ?, admin_number = ?,
             court_or_organ = ?, comarca = ?, vara_or_unit = ?, instance = ?,
             legal_class = ?, subject = ?, parties_summary = ?, lawyers_summary = ?,
             cause_value_cents = ?, filed_at = ?, status = ?, next_action = ?,
             official_url = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.caseId,
        input.processKind,
        cnjNormalized,
        input.adminNumber,
        input.courtOrOrgan,
        input.comarca,
        input.varaOrUnit,
        input.instance,
        input.legalClass,
        input.subject,
        input.partiesSummary,
        input.lawyersSummary,
        input.causeValueCents,
        input.filedAt,
        input.status,
        input.nextAction,
        input.officialUrl,
        now,
        input.id,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'process.updated',
      entityType: 'processes',
      entityId: input.id,
      summary: { status: input.status },
    });

    return this.getById(sqlite, input.id);
  }

  public registerFiling(
    sqlite: Database.Database,
    userId: string,
    input: { processId: string; filedAt: string; protocolNumber: string; notes: string },
  ): ProcessDto {
    const proc = sqlite
      .prepare('SELECT id, status FROM processes WHERE id = ? AND deleted_at IS NULL')
      .get(input.processId) as { id: string; status: string } | undefined;
    if (!proc) {
      throw new AppError('NOT_FOUND', 'Processo não encontrado.');
    }

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE processes
           SET filed_at = ?, last_movement_at = ?,
               status = CASE WHEN status = 'awaiting_filing' THEN 'active' ELSE status END,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(input.filedAt, input.filedAt, now, input.processId);

      const descParts = [
        input.protocolNumber ? `Protocolo nº ${input.protocolNumber}.` : '',
        input.notes,
      ].filter(Boolean);

      sqlite
        .prepare(
          `INSERT INTO process_movements (
            id, process_id, movement_date, title, description, source, requires_deadline, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, 'manual', 0, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          input.processId,
          input.filedAt,
          'Protocolo registrado',
          descParts.join(' '),
          userId,
          now,
        );

      this.audit.append(sqlite, {
        userId,
        action: 'process.filing_registered',
        entityType: 'processes',
        entityId: input.processId,
        summary: { filedAt: input.filedAt },
      });
    });

    tx();
    return this.getById(sqlite, input.processId);
  }

  public addMovement(
    sqlite: Database.Database,
    userId: string,
    input: {
      processId: string;
      movementDate: string;
      title: string;
      description: string;
      requiresDeadline: boolean;
    },
  ): ProcessDto {
    const proc = sqlite
      .prepare('SELECT id FROM processes WHERE id = ? AND deleted_at IS NULL')
      .get(input.processId) as { id: string } | undefined;
    if (!proc) {
      throw new AppError('NOT_FOUND', 'Processo não encontrado.');
    }

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO process_movements (
            id, process_id, movement_date, title, description, source, requires_deadline, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          input.processId,
          input.movementDate,
          input.title,
          input.description,
          input.requiresDeadline ? 1 : 0,
          userId,
          now,
        );

      sqlite
        .prepare('UPDATE processes SET last_movement_at = ?, updated_at = ? WHERE id = ?')
        .run(input.movementDate, now, input.processId);

      this.audit.append(sqlite, {
        userId,
        action: 'process.movement_added',
        entityType: 'processes',
        entityId: input.processId,
        summary: { movementDate: input.movementDate, requiresDeadline: input.requiresDeadline },
      });
    });

    tx();
    return this.getById(sqlite, input.processId);
  }

  /** O que continua vinculado ao processo (mostrado na confirmação de exclusão). */
  public getDeletionImpact(
    sqlite: Database.Database,
    id: string,
  ): { pendingDeadlines: number; upcomingHearings: number; linkedDocuments: number; movements: number } {
    const proc = sqlite
      .prepare('SELECT id FROM processes WHERE id = ? AND deleted_at IS NULL')
      .get(id) as { id: string } | undefined;
    if (!proc) throw new AppError('NOT_FOUND', 'Processo não encontrado.');
    const count = (sql: string): number =>
      (sqlite.prepare(sql).get(id) as { total: number } | undefined)?.total ?? 0;
    return {
      pendingDeadlines: count(
        "SELECT COUNT(*) AS total FROM deadlines WHERE process_id = ? AND deleted_at IS NULL AND status NOT IN ('completed','canceled')",
      ),
      upcomingHearings: count(
        "SELECT COUNT(*) AS total FROM hearings WHERE process_id = ? AND deleted_at IS NULL AND date(scheduled_at) >= date('now')",
      ),
      linkedDocuments: count(
        'SELECT COUNT(DISTINCT document_id) AS total FROM document_links WHERE process_id = ? AND deleted_at IS NULL',
      ),
      movements: count('SELECT COUNT(*) AS total FROM process_movements WHERE process_id = ?'),
    };
  }

  /**
   * Exclusão lógica (lixeira): o processo sai das listas, mas nada é apagado do banco.
   * Prazos, audiências, documentos e movimentações continuam guardados e podem ser restaurados com `restore`.
   */
  public softDelete(sqlite: Database.Database, userId: string, id: string): void {
    const proc = sqlite
      .prepare('SELECT id, cnj_number, admin_number FROM processes WHERE id = ? AND deleted_at IS NULL')
      .get(id) as { id: string; cnj_number: string; admin_number: string } | undefined;
    if (!proc) throw new AppError('NOT_FOUND', 'Processo não encontrado.');
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      sqlite.prepare('UPDATE processes SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id);
      this.audit.append(sqlite, {
        userId,
        action: 'process.deleted',
        entityType: 'processes',
        entityId: id,
        summary: { soft: true },
      });
    })();
  }

  public restore(sqlite: Database.Database, userId: string, id: string): ProcessDto {
    const proc = sqlite
      .prepare('SELECT id FROM processes WHERE id = ? AND deleted_at IS NOT NULL')
      .get(id) as { id: string } | undefined;
    if (!proc) throw new AppError('NOT_FOUND', 'Processo excluído não encontrado.');
    const now = new Date().toISOString();
    sqlite.transaction(() => {
      sqlite.prepare('UPDATE processes SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(now, id);
      this.audit.append(sqlite, {
        userId,
        action: 'process.restored',
        entityType: 'processes',
        entityId: id,
        summary: {},
      });
    })();
    return this.getById(sqlite, id);
  }

  private loadMovementsMap(sqlite: Database.Database): Map<string, ProcessMovementDto[]> {
    const rows = sqlite
      .prepare(
        `SELECT id, process_id, movement_date, title, description, source, requires_deadline, created_at
         FROM process_movements
         ORDER BY movement_date DESC, created_at DESC`,
      )
      .all() as Array<{
      id: string;
      process_id: string;
      movement_date: string;
      title: string;
      description: string;
      source: string;
      requires_deadline: number;
      created_at: string;
    }>;

    const map = new Map<string, ProcessMovementDto[]>();
    for (const m of rows) {
      const list = map.get(m.process_id) ?? [];
      list.push({
        id: m.id,
        processId: m.process_id,
        movementDate: m.movement_date,
        title: m.title,
        description: m.description,
        source: m.source,
        requiresDeadline: m.requires_deadline === 1,
        createdAt: m.created_at,
      });
      map.set(m.process_id, list);
    }
    return map;
  }

  private mapRow(r: RawProcessRow, movements: ProcessMovementDto[]): ProcessDto {
    return {
      id: r.id,
      caseId: r.case_id,
      caseCode: r.case_code,
      caseTitle: r.case_title,
      clientId: r.client_id,
      clientName: r.client_name,
      legalAreaName: r.legal_area_name,
      processKind: r.process_kind,
      cnjNumber: r.cnj_number,
      adminNumber: r.admin_number,
      courtOrOrgan: r.court_or_organ,
      comarca: r.comarca,
      varaOrUnit: r.vara_or_unit,
      instance: r.instance,
      legalClass: r.legal_class,
      subject: r.subject,
      partiesSummary: r.parties_summary,
      lawyersSummary: r.lawyers_summary,
      causeValueCents: r.cause_value_cents,
      filedAt: r.filed_at,
      lastMovementAt: r.last_movement_at,
      status: r.status,
      nextAction: r.next_action,
      officialUrl: r.official_url,
      movements,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }
}
