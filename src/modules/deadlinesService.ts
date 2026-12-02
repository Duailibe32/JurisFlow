import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import {
  addDaysIso,
  calculateProceduralDeadline,
  type CountingRegime,
  type DeadlineCalculationResult,
  type HolidayRule,
  type HolidayScope,
} from '@core/deadlines/calculator';
import type {
  CourtCalendarDto,
  DeadlineDetailDto,
  DeadlineListItemDto,
  HolidayDto,
} from '@shared/schemas/deadlines';
import type { AuditService } from '@services/auditService';

const DEFAULT_OFFSETS = ['30d', '15d', '7d', '5d', '3d', '2d', '1d', 'same_day'] as const;

function offsetToDays(rule: string): number {
  switch (rule) {
    case '30d':
      return 30;
    case '15d':
      return 15;
    case '7d':
      return 7;
    case '5d':
      return 5;
    case '3d':
      return 3;
    case '2d':
      return 2;
    case '1d':
      return 1;
    case 'same_day':
    default:
      return 0;
  }
}

function officeClock(sqlite: Database.Database): Intl.DateTimeFormat {
  const row = sqlite.prepare("SELECT timezone FROM office_settings WHERE id = 'default-office'")
    .get() as { timezone: string } | undefined;
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: row?.timezone || 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}

function civilToUtc(value: string, clock: Intl.DateTimeFormat): string {
  const civil = value.length === 10 ? value + 'T23:59:59' : value.length === 16 ? value + ':00' : value;
  const requested = Date.parse(civil + 'Z');
  let estimate = requested;
  for (let attempt = 0; attempt < 4 && Number.isFinite(estimate); attempt += 1) {
    const display = clock.format(estimate).replace(' ', 'T');
    if (display === civil) return new Date(estimate).toISOString();
    estimate += requested - Date.parse(display + 'Z');
  }
  throw new AppError('VALIDATION_ERROR', 'Data ou hora inválida no fuso do escritório.');
}

function readPreferredOffsets(sqlite: Database.Database): string[] {
  const row = sqlite
    .prepare("SELECT value_json FROM app_settings WHERE key = 'notification_prefs'")
    .get() as { value_json: string } | undefined;
  if (!row) return [...DEFAULT_OFFSETS];
  try {
    const parsed = JSON.parse(row.value_json) as { defaultOffsets?: unknown };
    if (Array.isArray(parsed.defaultOffsets) && parsed.defaultOffsets.length > 0) {
      return parsed.defaultOffsets.filter((v): v is string => typeof v === 'string');
    }
  } catch {
    // fallback padrão
  }
  return [...DEFAULT_OFFSETS];
}

export class DeadlinesService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public listCalendars(sqlite: Database.Database): CourtCalendarDto[] {
    const rows = sqlite
      .prepare(
        `SELECT cc.id, cc.court_code, cc.name, cc.uf, cc.year, cc.source_name,
                cc.source_url, cc.version_tag, cc.is_verified,
                COUNT(h.id) AS holidays_count
         FROM court_calendars cc
         LEFT JOIN holidays h ON h.court_calendar_id = cc.id
         GROUP BY cc.id
         ORDER BY cc.is_verified DESC, cc.year DESC, cc.name ASC`,
      )
      .all() as Array<{
      id: string;
      court_code: string;
      name: string;
      uf: string;
      year: number;
      source_name: string;
      source_url: string;
      version_tag: string;
      is_verified: number;
      holidays_count: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      courtCode: r.court_code,
      name: r.name,
      uf: r.uf,
      year: r.year,
      sourceName: r.source_name,
      sourceUrl: r.source_url,
      versionTag: r.version_tag,
      isVerified: r.is_verified === 1,
      holidaysCount: r.holidays_count,
    }));
  }

  public createCalendar(
    sqlite: Database.Database,
    userId: string,
    input: {
      courtCode: string;
      name: string;
      uf: string;
      year: number;
      sourceName: string;
      sourceUrl: string;
      versionTag: string;
      isVerified: boolean;
    },
  ): CourtCalendarDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO court_calendars (
          id, court_code, name, uf, year, source_name, source_url, version_tag, is_verified, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.courtCode.toUpperCase(),
        input.name,
        input.uf.toUpperCase(),
        input.year,
        input.sourceName,
        input.sourceUrl,
        input.versionTag,
        input.isVerified ? 1 : 0,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'deadlines.calendar_created',
      entityType: 'court_calendars',
      entityId: id,
      summary: { courtCode: input.courtCode, year: input.year, isVerified: input.isVerified },
    });

    return {
      id,
      courtCode: input.courtCode.toUpperCase(),
      name: input.name,
      uf: input.uf.toUpperCase(),
      year: input.year,
      sourceName: input.sourceName,
      sourceUrl: input.sourceUrl,
      versionTag: input.versionTag,
      isVerified: input.isVerified,
      holidaysCount: 0,
    };
  }

  public setCalendarVerified(
    sqlite: Database.Database,
    userId: string,
    calendarId: string,
    isVerified: boolean,
  ): void {
    const row = sqlite.prepare('SELECT id FROM court_calendars WHERE id = ?').get(calendarId);
    if (!row) throw new AppError('NOT_FOUND', 'Calendário forense não encontrado.');

    sqlite
      .prepare('UPDATE court_calendars SET is_verified = ? WHERE id = ?')
      .run(isVerified ? 1 : 0, calendarId);

    this.audit.append(sqlite, {
      userId,
      action: 'deadlines.calendar_verified',
      entityType: 'court_calendars',
      entityId: calendarId,
      summary: { isVerified },
    });
  }

  public listHolidays(sqlite: Database.Database, courtCalendarId?: string): HolidayDto[] {
    const rows = (
      courtCalendarId
        ? sqlite
            .prepare(
              `SELECT id, court_calendar_id, holiday_date, scope, uf, city, name, suspends_deadline, source_reference
               FROM holidays
               WHERE court_calendar_id = ? OR court_calendar_id = 'cal-br-nacional-base' OR court_calendar_id IS NULL
               ORDER BY holiday_date ASC`,
            )
            .all(courtCalendarId)
        : sqlite
            .prepare(
              `SELECT id, court_calendar_id, holiday_date, scope, uf, city, name, suspends_deadline, source_reference
               FROM holidays
               ORDER BY holiday_date ASC`,
            )
            .all()
    ) as Array<{
      id: string;
      court_calendar_id: string | null;
      holiday_date: string;
      scope: string;
      uf: string;
      city: string;
      name: string;
      suspends_deadline: number;
      source_reference: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      courtCalendarId: r.court_calendar_id,
      holidayDate: r.holiday_date,
      scope: r.scope,
      uf: r.uf,
      city: r.city,
      name: r.name,
      suspendsDeadline: r.suspends_deadline === 1,
      sourceReference: r.source_reference,
    }));
  }

  public createHoliday(
    sqlite: Database.Database,
    userId: string,
    input: {
      courtCalendarId: string | null;
      holidayDate: string;
      scope: HolidayScope;
      uf: string;
      city: string;
      name: string;
      suspendsDeadline: boolean;
      sourceReference: string;
    },
  ): HolidayDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO holidays (
          id, court_calendar_id, holiday_date, scope, uf, city, name, suspends_deadline, source_reference, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.courtCalendarId,
        input.holidayDate,
        input.scope,
        input.uf.toUpperCase(),
        input.city,
        input.name,
        input.suspendsDeadline ? 1 : 0,
        input.sourceReference,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'deadlines.holiday_created',
      entityType: 'holidays',
      entityId: id,
      summary: { holidayDate: input.holidayDate, scope: input.scope, suspends: input.suspendsDeadline },
    });

    return {
      id,
      courtCalendarId: input.courtCalendarId,
      holidayDate: input.holidayDate,
      scope: input.scope,
      uf: input.uf.toUpperCase(),
      city: input.city,
      name: input.name,
      suspendsDeadline: input.suspendsDeadline,
      sourceReference: input.sourceReference,
    };
  }

  public deleteHoliday(sqlite: Database.Database, userId: string, holidayId: string): void {
    const res = sqlite.prepare('DELETE FROM holidays WHERE id = ?').run(holidayId);
    if (res.changes === 0) throw new AppError('NOT_FOUND', 'Feriado ou suspensão não encontrado.');
    this.audit.append(sqlite, {
      userId,
      action: 'deadlines.holiday_deleted',
      entityType: 'holidays',
      entityId: holidayId,
    });
  }

  public previewCalculation(
    sqlite: Database.Database,
    input: {
      initialEventDate: string;
      initialEventTime?: string;
      countingRegime: CountingRegime;
      amount: number;
      unit: 'days' | 'hours';
      courtCalendarId: string | null;
      includeStartDay?: boolean;
      countBusinessDays?: boolean;
      suspendDuringRecess?: boolean;
      extendToNextBusinessDay?: boolean;
    },
  ): DeadlineCalculationResult {
    let calendarVerified = false;
    if (input.courtCalendarId) {
      const cal = sqlite
        .prepare('SELECT is_verified FROM court_calendars WHERE id = ?')
        .get(input.courtCalendarId) as { is_verified: number } | undefined;
      calendarVerified = cal?.is_verified === 1;
    }

    const calendarId = input.courtCalendarId ?? 'cal-br-nacional-base';
    const holidayRows = this.listHolidays(sqlite, calendarId).filter(
      (holiday) => holiday.courtCalendarId === calendarId ||
        (holiday.scope === 'national' &&
          (holiday.courtCalendarId === 'cal-br-nacional-base' || holiday.courtCalendarId === null)),
    );
    const rules: HolidayRule[] = holidayRows.map((h) => ({
      date: h.holidayDate,
      name: h.name,
      scope: h.scope as HolidayScope,
      suspendsDeadline: h.suspendsDeadline,
    }));

    return calculateProceduralDeadline({
      initialEventDate: input.initialEventDate,
      initialEventTime: input.initialEventTime,
      countingRegime: input.countingRegime,
      amount: input.amount,
      unit: input.unit,
      calendarVerified,
      holidays: rules,
      includeStartDay: input.includeStartDay,
      countBusinessDays: input.countBusinessDays,
      suspendDuringRecess: input.suspendDuringRecess,
      extendToNextBusinessDay: input.extendToNextBusinessDay,
    });
  }

  public createDeadline(
    sqlite: Database.Database,
    userId: string,
    input: {
      title: string;
      deadlineType: string;
      processId: string | null;
      caseId: string | null;
      clientId: string | null;
      initialEventDate: string;
      initialEventTime?: string;
      infoSource: string;
      publicationDate: string | null;
      serviceDate: string | null;
      countingRegime: CountingRegime;
      amount: number;
      unit: 'days' | 'hours';
      courtCalendarId: string | null;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      notes: string;
      includeStartDay?: boolean;
      countBusinessDays?: boolean;
      suspendDuringRecess?: boolean;
      extendToNextBusinessDay?: boolean;
    },
  ): DeadlineDetailDto {
    const calc = this.previewCalculation(sqlite, input);
    const deadlineId = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO deadlines (
            id, process_id, case_id, client_id, title, deadline_type, initial_event_date,
            info_source, publication_date, service_date, counting_regime, amount, unit,
            court_calendar_id, calculated_due_at, confirmed_due_at, is_preliminary,
            confirmed_by_user_id, confirmed_at, priority, responsible_user_id,
            status, fulfillment_document_id, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, NULL, ?, ?, 'pending_confirmation', NULL, ?, ?, ?)`,
        )
        .run(
          deadlineId,
          input.processId,
          input.caseId,
          input.clientId,
          input.title,
          input.deadlineType,
          input.initialEventDate,
          input.infoSource,
          input.publicationDate,
          input.serviceDate,
          input.countingRegime,
          input.amount,
          input.unit,
          input.courtCalendarId,
          calc.calculatedDueAt,
          calc.isPreliminary ? 1 : 0,
          input.priority,
          userId,
          input.notes,
          now,
          now,
        );

      sqlite
        .prepare(
          `INSERT INTO deadline_calculations (
            id, deadline_id, version, input_snapshot_json, day_by_day_log_json, warnings_json, is_preliminary, created_at
          ) VALUES (?, ?, 1, ?, ?, ?, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          deadlineId,
          JSON.stringify(input),
          JSON.stringify(calc.dayByDayLog),
          JSON.stringify(calc.warnings),
          calc.isPreliminary ? 1 : 0,
          now,
        );

      const startAt = calc.calculatedDueAt.includes('T')
        ? calc.calculatedDueAt
        : `${calc.calculatedDueAt}T18:00`;
      sqlite
        .prepare(
          `INSERT INTO calendar_events (
            id, event_kind, title, description, start_at, end_at, all_day,
            client_id, case_id, process_id, deadline_id, hearing_id, created_at, updated_at
          ) VALUES (?, 'deadline', ?, ?, ?, NULL, 1, ?, ?, ?, ?, NULL, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          `[Prazo] ${input.title}`,
          calc.summaryText,
          startAt,
          input.clientId,
          input.caseId,
          input.processId,
          deadlineId,
          now,
          now,
        );

      const dueInstant = civilToUtc(calc.calculatedDueAt, officeClock(sqlite));
      sqlite.prepare('UPDATE deadlines SET due_instant = ? WHERE id = ?').run(dueInstant, deadlineId);
      this.scheduleDeadlineReminders(sqlite, deadlineId, calc.calculatedDueAt, dueInstant, now);

      this.audit.append(sqlite, {
        userId,
        action: 'deadlines.created',
        entityType: 'deadlines',
        entityId: deadlineId,
        summary: {
          title: input.title,
          regime: input.countingRegime,
          calculatedDueAt: calc.calculatedDueAt,
          isPreliminary: calc.isPreliminary,
        },
      });
    });

    tx();
    return this.getDeadlineDetail(sqlite, deadlineId);
  }

  public confirmDeadline(
    sqlite: Database.Database,
    userId: string,
    input: { deadlineId: string; confirmedDueAt: string; notes?: string },
  ): DeadlineDetailDto {
    const existing = sqlite
      .prepare('SELECT id, notes, deleted_at, status FROM deadlines WHERE id = ?')
      .get(input.deadlineId) as { id: string; notes: string; deleted_at: string | null; status: string } | undefined;
    if (!existing || existing.deleted_at !== null) {
      throw new AppError('NOT_FOUND', 'Prazo não encontrado.');
    }

    const now = new Date().toISOString();
    if (existing.status === 'completed' || existing.status === 'canceled') {
      throw new AppError('CONFLICT', 'Prazo concluído ou cancelado não pode ser reconfirmado.');
    }
    const dueInstant = civilToUtc(input.confirmedDueAt, officeClock(sqlite));
    const nextStatus = dueInstant < now ? 'overdue' : 'active';

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE deadlines
           SET confirmed_due_at = ?, confirmed_by_user_id = ?, confirmed_at = ?,
               is_preliminary = 0, status = ?, notes = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.confirmedDueAt,
          userId,
          now,
          nextStatus,
          input.notes !== undefined ? input.notes : existing.notes,
          now,
          input.deadlineId,
        );

      const startAt = input.confirmedDueAt.includes('T')
        ? input.confirmedDueAt
        : `${input.confirmedDueAt}T18:00`;
      sqlite
        .prepare('UPDATE calendar_events SET start_at = ?, updated_at = ? WHERE deadline_id = ?')
        .run(startAt, now, input.deadlineId);

      sqlite
        .prepare("DELETE FROM reminders WHERE target_type = 'deadline' AND target_id = ?")
        .run(input.deadlineId);
      sqlite.prepare('UPDATE deadlines SET due_instant = ? WHERE id = ?').run(dueInstant, input.deadlineId);
      this.scheduleDeadlineReminders(sqlite, input.deadlineId, input.confirmedDueAt, dueInstant, now);

      this.audit.append(sqlite, {
        userId,
        action: 'deadlines.confirmed',
        entityType: 'deadlines',
        entityId: input.deadlineId,
        summary: { confirmedDueAt: input.confirmedDueAt, status: nextStatus },
      });
    });

    tx();
    return this.getDeadlineDetail(sqlite, input.deadlineId);
  }

  public completeDeadline(
    sqlite: Database.Database,
    userId: string,
    input: { deadlineId: string; fulfillmentDocumentId: string | null; notes?: string },
  ): DeadlineDetailDto {
    const existing = sqlite
      .prepare('SELECT id, notes, deleted_at FROM deadlines WHERE id = ?')
      .get(input.deadlineId) as { id: string; notes: string; deleted_at: string | null } | undefined;
    if (!existing || existing.deleted_at !== null) {
      throw new AppError('NOT_FOUND', 'Prazo não encontrado.');
    }

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE deadlines
           SET status = 'completed', fulfillment_document_id = ?, notes = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.fulfillmentDocumentId,
          input.notes !== undefined ? input.notes : existing.notes,
          now,
          input.deadlineId,
        );

      sqlite
        .prepare(
          "UPDATE reminders SET is_active = 0 WHERE target_type = 'deadline' AND target_id = ?",
        )
        .run(input.deadlineId);

      this.audit.append(sqlite, {
        userId,
        action: 'deadlines.completed',
        entityType: 'deadlines',
        entityId: input.deadlineId,
        summary: { fulfillmentDocumentId: input.fulfillmentDocumentId },
      });
    });

    tx();
    return this.getDeadlineDetail(sqlite, input.deadlineId);
  }

  public reopenDeadline(
    sqlite: Database.Database,
    userId: string,
    input: { deadlineId: string; reason: string },
  ): DeadlineDetailDto {
    const reason = input.reason.trim();
    if (reason.length < 3) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Informe uma justificativa com pelo menos 3 caracteres para reabrir o prazo.',
      );
    }

    const existing = sqlite
      .prepare(
        `SELECT id, notes, deleted_at, status, calculated_due_at, confirmed_due_at, due_instant
         FROM deadlines WHERE id = ?`,
      )
      .get(input.deadlineId) as
      | {
          id: string;
          notes: string;
          deleted_at: string | null;
          status: string;
          calculated_due_at: string;
          confirmed_due_at: string | null;
          due_instant: string | null;
        }
      | undefined;

    if (!existing || existing.deleted_at !== null) {
      throw new AppError('NOT_FOUND', 'Prazo não encontrado.');
    }
    if (existing.status !== 'completed' && existing.status !== 'canceled') {
      throw new AppError(
        'CONFLICT',
        'Apenas prazos concluídos ou cancelados podem ser reabertos explicitamente.',
      );
    }

    const now = new Date().toISOString();
    const effectiveDue = existing.confirmed_due_at ?? existing.calculated_due_at;
    const dueInstant = existing.due_instant ?? civilToUtc(effectiveDue, officeClock(sqlite));
    const reopenNote = `[Reaberto em ${now.slice(0, 10)}: ${reason}]`;
    const nextNotes = existing.notes.trim() ? `${existing.notes.trim()}\n${reopenNote}` : reopenNote;

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE deadlines
           SET status = 'pending_confirmation',
               is_preliminary = 1,
               confirmed_by_user_id = NULL,
               confirmed_at = NULL,
               fulfillment_document_id = NULL,
               due_instant = ?,
               notes = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(dueInstant, nextNotes, now, input.deadlineId);

      sqlite
        .prepare("DELETE FROM reminders WHERE target_type = 'deadline' AND target_id = ?")
        .run(input.deadlineId);
      this.scheduleDeadlineReminders(sqlite, input.deadlineId, effectiveDue, dueInstant, now);

      this.audit.append(sqlite, {
        userId,
        action: 'deadlines.reopened',
        entityType: 'deadlines',
        entityId: input.deadlineId,
        summary: {
          previousStatus: existing.status,
          reason,
          requiresReconfirmation: true,
        },
      });
    });

    tx();
    return this.getDeadlineDetail(sqlite, input.deadlineId);
  }

  public deleteDeadline(sqlite: Database.Database, userId: string, deadlineId: string): void {
    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      const res = sqlite
        .prepare('UPDATE deadlines SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .run(now, now, deadlineId);
      if (res.changes === 0) throw new AppError('NOT_FOUND', 'Prazo não encontrado.');

      sqlite
        .prepare('UPDATE calendar_events SET deleted_at = ?, updated_at = ? WHERE deadline_id = ?')
        .run(now, now, deadlineId);
      sqlite
        .prepare("UPDATE reminders SET is_active = 0 WHERE target_type = 'deadline' AND target_id = ?")
        .run(deadlineId);

      this.audit.append(sqlite, {
        userId,
        action: 'deadlines.deleted',
        entityType: 'deadlines',
        entityId: deadlineId,
      });
    });
    tx();
  }

  public refreshOverdueStatuses(sqlite: Database.Database): number {
    const now = new Date().toISOString();
    const todayIso = officeClock(sqlite).format(new Date(now)).slice(0, 10);
    const res = sqlite
      .prepare(
        `UPDATE deadlines
         SET status = 'overdue', updated_at = ?
         WHERE status = 'active'
           AND deleted_at IS NULL
           AND (due_instant < ? OR (due_instant IS NULL AND substr(COALESCE(confirmed_due_at, calculated_due_at), 1, 10) < ?))`,
      )
      .run(now, now, todayIso);
    return res.changes;
  }

  public listDeadlines(
    sqlite: Database.Database,
    filters: { status?: string; clientId?: string; caseId?: string } = {},
  ): DeadlineListItemDto[] {
    const rows = sqlite
      .prepare(
        `SELECT d.id, d.process_id, d.case_id, lc.title AS case_title, d.client_id, c.full_name AS client_name,
                d.title, d.deadline_type, d.initial_event_date, d.counting_regime, d.amount, d.unit,
                d.court_calendar_id, cc.name AS court_calendar_name,
                d.calculated_due_at, d.confirmed_due_at,
                COALESCE(d.confirmed_due_at, d.calculated_due_at) AS effective_due_at,
                d.is_preliminary, d.confirmed_by_user_id, d.confirmed_at, d.priority,
                d.status, d.fulfillment_document_id, d.notes, d.created_at
         FROM deadlines d
         LEFT JOIN clients c ON c.id = d.client_id
         LEFT JOIN legal_cases lc ON lc.id = d.case_id
         LEFT JOIN court_calendars cc ON cc.id = d.court_calendar_id
         WHERE d.deleted_at IS NULL
         ORDER BY effective_due_at ASC`,
      )
      .all() as Array<{
      id: string;
      process_id: string | null;
      case_id: string | null;
      case_title: string | null;
      client_id: string | null;
      client_name: string | null;
      title: string;
      deadline_type: string;
      initial_event_date: string;
      counting_regime: string;
      amount: number;
      unit: string;
      court_calendar_id: string | null;
      court_calendar_name: string | null;
      calculated_due_at: string;
      confirmed_due_at: string | null;
      effective_due_at: string;
      is_preliminary: number;
      confirmed_by_user_id: string | null;
      confirmed_at: string | null;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      status: 'pending_confirmation' | 'active' | 'completed' | 'overdue' | 'canceled';
      fulfillment_document_id: string | null;
      notes: string;
      created_at: string;
    }>;

    return rows
      .filter((r) => {
        if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
        if (filters.clientId && r.client_id !== filters.clientId) return false;
        if (filters.caseId && r.case_id !== filters.caseId) return false;
        return true;
      })
      .map((r) => ({
        id: r.id,
        processId: r.process_id,
        caseId: r.case_id,
        caseTitle: r.case_title,
        clientId: r.client_id,
        clientName: r.client_name,
        title: r.title,
        deadlineType: r.deadline_type,
        initialEventDate: r.initial_event_date,
        countingRegime: r.counting_regime,
        amount: r.amount,
        unit: r.unit,
        courtCalendarId: r.court_calendar_id,
        courtCalendarName: r.court_calendar_name,
        calculatedDueAt: r.calculated_due_at,
        confirmedDueAt: r.confirmed_due_at,
        effectiveDueAt: r.effective_due_at,
        isPreliminary: r.is_preliminary === 1,
        confirmedByUserId: r.confirmed_by_user_id,
        confirmedAt: r.confirmed_at,
        priority: r.priority,
        status: r.status,
        fulfillmentDocumentId: r.fulfillment_document_id,
        notes: r.notes,
        createdAt: r.created_at,
      }));
  }

  public getDeadlineDetail(sqlite: Database.Database, deadlineId: string): DeadlineDetailDto {
    const item = this.listDeadlines(sqlite).find((d) => d.id === deadlineId);
    if (!item) throw new AppError('NOT_FOUND', 'Prazo não encontrado.');

    const raw = sqlite
      .prepare('SELECT info_source, publication_date, service_date FROM deadlines WHERE id = ?')
      .get(deadlineId) as {
      info_source: string;
      publication_date: string | null;
      service_date: string | null;
    };

    const calcRow = sqlite
      .prepare(
        `SELECT day_by_day_log_json, warnings_json
         FROM deadline_calculations
         WHERE deadline_id = ?
         ORDER BY version DESC LIMIT 1`,
      )
      .get(deadlineId) as { day_by_day_log_json: string; warnings_json: string } | undefined;

    let dayByDayLog: DeadlineDetailDto['dayByDayLog'] = [];
    let warnings: string[] = [];
    if (calcRow) {
      try {
        dayByDayLog = JSON.parse(calcRow.day_by_day_log_json) as DeadlineDetailDto['dayByDayLog'];
      } catch {
        dayByDayLog = [];
      }
      try {
        warnings = JSON.parse(calcRow.warnings_json) as string[];
      } catch {
        warnings = [];
      }
    }

    return {
      ...item,
      infoSource: raw.info_source,
      publicationDate: raw.publication_date,
      serviceDate: raw.service_date,
      dayByDayLog,
      warnings,
    };
  }

  private scheduleDeadlineReminders(
    sqlite: Database.Database,
    deadlineId: string,
    dueAt: string,
    dueInstant: string,
    nowIso: string,
  ): void {
    const dueDateIso = dueAt.slice(0, 10);
    const clock = officeClock(sqlite);
    const offsets = [...new Set(readPreferredOffsets(sqlite))];
    const todayIso = clock.format(new Date(nowIso)).slice(0, 10);
    const insertRem = sqlite.prepare(
      `INSERT INTO reminders (id, target_type, target_id, offset_rule, scheduled_for, snoozed_until, is_active, created_at)
       VALUES (?, 'deadline', ?, ?, ?, NULL, 1, ?)`,
    );

    let inserted = 0;
    for (const rule of offsets) {
      const daysBefore = offsetToDays(rule);
      const reminderDate = daysBefore === 0 ? dueDateIso : addDaysIso(dueDateIso, -daysBefore);
      if (reminderDate >= todayIso) {
        insertRem.run(
          crypto.randomUUID(),
          deadlineId,
          rule,
          new Date(Math.min(
            Date.parse(civilToUtc(reminderDate + 'T08:30', clock)),
            Date.parse(dueInstant) - 60_000,
          )).toISOString(),
          nowIso,
        );
        inserted += 1;
      }
    }

    if (inserted === 0 && dueDateIso >= todayIso) {
      insertRem.run(crypto.randomUUID(), deadlineId, 'same_day', nowIso, nowIso);
    }
  }
}
