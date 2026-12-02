import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import type { AuditService } from '@services/auditService';
import type { TimeEntryDto, TimeTrackingSummaryDto } from '@shared/schemas/finance';

interface RawTimeRow {
  id: string;
  user_id: string;
  client_id: string | null;
  client_name: string | null;
  case_id: string | null;
  case_title: string | null;
  task_id: string | null;
  task_title: string | null;
  description: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  hourly_rate_cents: number;
  billable: number;
  status: 'running' | 'stopped' | 'billed';
  billed_entry_id: string | null;
  created_at: string;
}

function estimateAmount(durationSeconds: number, hourlyRateCents: number): number {
  if (durationSeconds <= 0 || hourlyRateCents <= 0) return 0;
  return Math.round((durationSeconds / 3600) * hourlyRateCents);
}

function mapTimeRow(r: RawTimeRow): TimeEntryDto {
  const effectiveSeconds =
    r.status === 'running'
      ? Math.max(0, Math.floor((Date.now() - new Date(r.started_at).getTime()) / 1000))
      : r.duration_seconds;

  return {
    id: r.id,
    userId: r.user_id,
    clientId: r.client_id,
    clientName: r.client_name,
    caseId: r.case_id,
    caseTitle: r.case_title,
    taskId: r.task_id,
    taskTitle: r.task_title,
    description: r.description,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSeconds: effectiveSeconds,
    hourlyRateCents: r.hourly_rate_cents,
    estimatedAmountCents: estimateAmount(effectiveSeconds, r.hourly_rate_cents),
    billable: r.billable === 1,
    status: r.status,
    billedEntryId: r.billed_entry_id,
    createdAt: r.created_at,
  };
}

export class TimeTrackingService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public list(
    sqlite: Database.Database,
    filters: { caseId?: string; clientId?: string } = {},
  ): TimeTrackingSummaryDto {
    const rows = sqlite
      .prepare(
        `SELECT te.*, c.full_name AS client_name, lc.title AS case_title, t.title AS task_title
         FROM time_entries te
         LEFT JOIN clients c ON c.id = te.client_id
         LEFT JOIN legal_cases lc ON lc.id = te.case_id
         LEFT JOIN tasks t ON t.id = te.task_id
         ORDER BY te.created_at DESC
         LIMIT 200`,
      )
      .all() as RawTimeRow[];

    const mapped = rows
      .filter((r) => {
        if (filters.caseId && r.case_id !== filters.caseId) return false;
        if (filters.clientId && r.client_id !== filters.clientId) return false;
        return true;
      })
      .map(mapTimeRow);

    const activeEntry = mapped.find((e) => e.status === 'running') ?? null;
    const totalSeconds = mapped.reduce((acc, e) => acc + e.durationSeconds, 0);
    const unbilledEntries = mapped.filter((e) => e.status === 'stopped' && e.billable);
    const unbilledSeconds = unbilledEntries.reduce((acc, e) => acc + e.durationSeconds, 0);
    const unbilledAmountCents = unbilledEntries.reduce((acc, e) => acc + e.estimatedAmountCents, 0);

    return {
      activeEntry,
      entries: mapped,
      totalSeconds,
      unbilledSeconds,
      unbilledAmountCents,
    };
  }

  public startTimer(
    sqlite: Database.Database,
    userId: string,
    input: {
      clientId?: string | null;
      caseId?: string | null;
      taskId?: string | null;
      description?: string;
      hourlyRateCents?: number;
      billable?: boolean;
    },
  ): TimeEntryDto {
    let resolvedClientId = input.clientId ?? null;
    if (!resolvedClientId && input.caseId) {
      const lc = sqlite
        .prepare('SELECT client_id FROM legal_cases WHERE id = ?')
        .get(input.caseId) as { client_id: string } | undefined;
      resolvedClientId = lc?.client_id ?? null;
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    const tx = sqlite.transaction(() => {
      // Encerra qualquer timer em andamento do mesmo usuário para evitar sobreposição
      const runningRows = sqlite
        .prepare("SELECT id, started_at FROM time_entries WHERE user_id = ? AND status = 'running'")
        .all(userId) as Array<{ id: string; started_at: string }>;

      for (const rr of runningRows) {
        const elapsed = Math.max(
          1,
          Math.floor((Date.now() - new Date(rr.started_at).getTime()) / 1000),
        );
        sqlite
          .prepare(
            "UPDATE time_entries SET status = 'stopped', ended_at = ?, duration_seconds = ?, updated_at = ? WHERE id = ?",
          )
          .run(now, elapsed, now, rr.id);
      }

      sqlite
        .prepare(
          `INSERT INTO time_entries (
            id, user_id, client_id, case_id, task_id, description, started_at,
            ended_at, duration_seconds, hourly_rate_cents, billable, status,
            billed_entry_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?, 'running', NULL, ?, ?)`,
        )
        .run(
          id,
          userId,
          resolvedClientId,
          input.caseId ?? null,
          input.taskId ?? null,
          (input.description ?? '').trim(),
          now,
          input.hourlyRateCents ?? 0,
          input.billable === false ? 0 : 1,
          now,
          now,
        );
    });

    tx();

    const created = this.list(sqlite).entries.find((e) => e.id === id);
    if (!created) throw new AppError('INTERNAL_ERROR', 'Falha ao iniciar cronômetro.');
    return created;
  }

  public stopTimer(
    sqlite: Database.Database,
    userId: string,
    input: { id: string; description?: string },
  ): TimeEntryDto {
    const row = sqlite
      .prepare('SELECT id, started_at, description, status FROM time_entries WHERE id = ?')
      .get(input.id) as
      | { id: string; started_at: string; description: string; status: string }
      | undefined;

    if (!row) {
      throw new AppError('NOT_FOUND', 'Apontamento de horas não encontrado.');
    }

    if (row.status === 'running') {
      const now = new Date().toISOString();
      const elapsed = Math.max(
        1,
        Math.floor((Date.now() - new Date(row.started_at).getTime()) / 1000),
      );
      sqlite
        .prepare(
          "UPDATE time_entries SET status = 'stopped', ended_at = ?, duration_seconds = ?, description = ?, updated_at = ? WHERE id = ?",
        )
        .run(now, elapsed, input.description?.trim() ?? row.description, now, row.id);

      this.audit.append(sqlite, {
        userId,
        action: 'time_entry.stopped',
        entityType: 'time_entry',
        entityId: row.id,
        summary: { durationSeconds: elapsed },
      });
    }

    const updated = this.list(sqlite).entries.find((e) => e.id === row.id);
    if (!updated) throw new AppError('INTERNAL_ERROR', 'Apontamento não localizado.');
    return updated;
  }

  public logManual(
    sqlite: Database.Database,
    userId: string,
    input: {
      clientId?: string | null;
      caseId?: string | null;
      taskId?: string | null;
      description: string;
      durationMinutes: number;
      hourlyRateCents?: number;
      billable?: boolean;
      workDate?: string;
    },
  ): TimeEntryDto {
    let resolvedClientId = input.clientId ?? null;
    if (!resolvedClientId && input.caseId) {
      const lc = sqlite
        .prepare('SELECT client_id FROM legal_cases WHERE id = ?')
        .get(input.caseId) as { client_id: string } | undefined;
      resolvedClientId = lc?.client_id ?? null;
    }

    const now = new Date().toISOString();
    const startedAt = input.workDate ? `${input.workDate.slice(0, 10)}T09:00:00.000Z` : now;
    const durationSeconds = Math.max(60, Math.round(input.durationMinutes * 60));
    const id = crypto.randomUUID();

    sqlite
      .prepare(
        `INSERT INTO time_entries (
          id, user_id, client_id, case_id, task_id, description, started_at,
          ended_at, duration_seconds, hourly_rate_cents, billable, status,
          billed_entry_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'stopped', NULL, ?, ?)`,
      )
      .run(
        id,
        userId,
        resolvedClientId,
        input.caseId ?? null,
        input.taskId ?? null,
        input.description.trim(),
        startedAt,
        now,
        durationSeconds,
        input.hourlyRateCents ?? 0,
        input.billable === false ? 0 : 1,
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'time_entry.manual_logged',
      entityType: 'time_entry',
      entityId: id,
      summary: { durationMinutes: input.durationMinutes, caseId: input.caseId ?? null },
    });

    const created = this.list(sqlite).entries.find((e) => e.id === id);
    if (!created) throw new AppError('INTERNAL_ERROR', 'Falha ao salvar apontamento.');
    return created;
  }

  public deleteEntry(sqlite: Database.Database, userId: string, id: string): void {
    const row = sqlite
      .prepare('SELECT id, status FROM time_entries WHERE id = ?')
      .get(id) as { id: string; status: string } | undefined;
    if (!row) {
      throw new AppError('NOT_FOUND', 'Registro de horas não encontrado.');
    }
    if (row.status === 'billed') {
      throw new AppError(
        'VALIDATION_ERROR',
        'Não é possível excluir apontamento já convertido em cobrança no Financeiro.',
      );
    }
    sqlite.prepare('DELETE FROM time_entries WHERE id = ?').run(id);
    this.audit.append(sqlite, {
      userId,
      action: 'time_entry.deleted',
      entityType: 'time_entry',
      entityId: id,
      summary: { id },
    });
  }

  public billToFinance(
    sqlite: Database.Database,
    userId: string,
    input: {
      timeEntryIds: string[];
      dueDate: string;
      description?: string;
      hourlyRateCentsOverride?: number;
    },
  ): { financialEntryId: string; totalAmountCents: number; billedCount: number } {
    const placeholders = input.timeEntryIds.map(() => '?').join(',');
    const rows = sqlite
      .prepare(
        `SELECT te.*, lc.client_id AS case_client_id
         FROM time_entries te
         LEFT JOIN legal_cases lc ON lc.id = te.case_id
         WHERE te.id IN (${placeholders})`,
      )
      .all(...input.timeEntryIds) as Array<RawTimeRow & { case_client_id: string | null }>;

    if (rows.length !== input.timeEntryIds.length) {
      throw new AppError('NOT_FOUND', 'Um ou mais registros de horas não foram encontrados.');
    }

    for (const r of rows) {
      if (r.status !== 'stopped') {
        throw new AppError(
          'VALIDATION_ERROR',
          'Pare o cronômetro e selecione apenas horas ainda não faturadas.',
        );
      }
      if (r.billable !== 1) {
        throw new AppError('VALIDATION_ERROR', 'Existem horas marcadas como não faturáveis.');
      }
    }

    const clientIds = Array.from(
      new Set(rows.map((r) => r.client_id ?? r.case_client_id).filter(Boolean)),
    ) as string[];
    if (clientIds.length > 1) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Selecione horas pertencentes ao mesmo cliente para gerar uma cobrança única.',
      );
    }

    const resolvedClientId = clientIds[0] ?? null;
    const resolvedCaseId = rows.find((r) => r.case_id)?.case_id ?? null;

    let totalAmountCents = 0;
    let totalSeconds = 0;
    for (const r of rows) {
      const rate = input.hourlyRateCentsOverride ?? r.hourly_rate_cents;
      if (rate <= 0) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Informe o valor por hora (R$/h) antes de converter em cobrança financeira.',
        );
      }
      totalSeconds += r.duration_seconds;
      totalAmountCents += Math.max(100, estimateAmount(r.duration_seconds, rate));
    }

    const hoursLabel = (totalSeconds / 3600).toFixed(2).replace('.', ',');
    const finalDescription =
      input.description?.trim() ||
      `Honorários consultivos por hora (${hoursLabel}h — ${rows.length} apontamento(s))`;

    const financialEntryId = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO financial_entries (
            id, client_id, case_id, entry_kind, ownership_type, category, description,
            amount_cents, due_date, settled_at, status, created_at, updated_at, deleted_at
          ) VALUES (?, ?, ?, 'income', 'office', 'Honorários por Hora', ?, ?, ?, NULL, 'pending', ?, ?, NULL)`,
        )
        .run(
          financialEntryId,
          resolvedClientId,
          resolvedCaseId,
          finalDescription,
          totalAmountCents,
          input.dueDate.slice(0, 10),
          now,
          now,
        );

      const updateStmt = sqlite.prepare(
        "UPDATE time_entries SET status = 'billed', billed_entry_id = ?, updated_at = ? WHERE id = ?",
      );
      for (const r of rows) {
        updateStmt.run(financialEntryId, now, r.id);
      }

      this.audit.append(sqlite, {
        userId,
        action: 'time_entry.billed_to_finance',
        entityType: 'financial_entry',
        entityId: financialEntryId,
        summary: {
          billedCount: rows.length,
          totalSeconds,
          totalAmountCents,
        },
      });
    });

    tx();

    return {
      financialEntryId,
      totalAmountCents,
      billedCount: rows.length,
    };
  }
}
