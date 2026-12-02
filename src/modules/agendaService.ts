import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { addDaysIso } from '@core/deadlines/calculator';
import type { AgendaItemDto, HearingDto } from '@shared/schemas/deadlines';
import type { AuditService } from '@services/auditService';

function buildHearingReminderIso(dateIso: string, daysBefore: number): string {
  const target = daysBefore === 0 ? dateIso : addDaysIso(dateIso, -daysBefore);
  const [y, m, d] = target.split('-').map(Number);
  return new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 8, 30, 0, 0).toISOString();
}

export class AgendaService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public listHearings(
    sqlite: Database.Database,
    filters: { status?: string; caseId?: string; clientId?: string } = {},
  ): HearingDto[] {
    const rows = sqlite
      .prepare(
        `SELECT h.id, h.process_id, h.case_id, lc.title AS case_title, h.client_id, c.full_name AS client_name,
                h.title, h.hearing_type, h.scheduled_at, h.location_or_link, h.modality,
                h.script_notes, h.status, h.created_at
         FROM hearings h
         LEFT JOIN legal_cases lc ON lc.id = h.case_id
         LEFT JOIN clients c ON c.id = h.client_id
         WHERE h.deleted_at IS NULL
         ORDER BY h.scheduled_at ASC`,
      )
      .all() as Array<{
      id: string;
      process_id: string | null;
      case_id: string | null;
      case_title: string | null;
      client_id: string | null;
      client_name: string | null;
      title: string;
      hearing_type: string;
      scheduled_at: string;
      location_or_link: string;
      modality: string;
      script_notes: string;
      status: string;
      created_at: string;
    }>;

    return rows
      .filter((r) => {
        if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
        if (filters.caseId && r.case_id !== filters.caseId) return false;
        if (filters.clientId && r.client_id !== filters.clientId) return false;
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
        hearingType: r.hearing_type,
        scheduledAt: r.scheduled_at,
        locationOrLink: r.location_or_link,
        modality: r.modality,
        scriptNotes: r.script_notes,
        status: r.status,
        createdAt: r.created_at,
      }));
  }

  public createHearing(
    sqlite: Database.Database,
    userId: string,
    input: {
      processId: string | null;
      caseId: string | null;
      clientId: string | null;
      title: string;
      hearingType: string;
      scheduledAt: string;
      locationOrLink: string;
      modality: string;
      scriptNotes: string;
    },
  ): HearingDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO hearings (
            id, process_id, case_id, client_id, title, hearing_type, scheduled_at,
            location_or_link, modality, script_notes, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
        )
        .run(
          id,
          input.processId,
          input.caseId,
          input.clientId,
          input.title,
          input.hearingType,
          input.scheduledAt,
          input.locationOrLink,
          input.modality,
          input.scriptNotes,
          now,
          now,
        );

      sqlite
        .prepare(
          `INSERT INTO calendar_events (
            id, event_kind, title, description, start_at, end_at, all_day,
            client_id, case_id, process_id, deadline_id, hearing_id, created_at, updated_at
          ) VALUES (?, 'hearing', ?, ?, ?, NULL, 0, ?, ?, ?, NULL, ?, ?, ?)`,
        )
        .run(
          crypto.randomUUID(),
          `[Audiência] ${input.title}`,
          `${input.modality} • ${input.locationOrLink}`.trim(),
          input.scheduledAt,
          input.clientId,
          input.caseId,
          input.processId,
          id,
          now,
          now,
        );

      this.scheduleHearingReminders(sqlite, id, input.scheduledAt.slice(0, 10), now);

      this.audit.append(sqlite, {
        userId,
        action: 'hearings.created',
        entityType: 'hearings',
        entityId: id,
        summary: { title: input.title, scheduledAt: input.scheduledAt, modality: input.modality },
      });
    });

    tx();
    return this.listHearings(sqlite).find((h) => h.id === id)!;
  }

  public updateHearing(
    sqlite: Database.Database,
    userId: string,
    input: {
      id: string;
      title?: string;
      hearingType?: string;
      scheduledAt?: string;
      locationOrLink?: string;
      modality?: string;
      scriptNotes?: string;
      status?: string;
    },
  ): HearingDto {
    const existing = sqlite
      .prepare('SELECT * FROM hearings WHERE id = ? AND deleted_at IS NULL')
      .get(input.id) as
      | {
          id: string;
          title: string;
          hearing_type: string;
          scheduled_at: string;
          location_or_link: string;
          modality: string;
          script_notes: string;
          status: string;
        }
      | undefined;
    if (!existing) throw new AppError('NOT_FOUND', 'Audiência não encontrada.');

    const now = new Date().toISOString();
    const title = input.title ?? existing.title;
    const hearingType = input.hearingType ?? existing.hearing_type;
    const scheduledAt = input.scheduledAt ?? existing.scheduled_at;
    const locationOrLink = input.locationOrLink ?? existing.location_or_link;
    const modality = input.modality ?? existing.modality;
    const scriptNotes = input.scriptNotes ?? existing.script_notes;
    const status = input.status ?? existing.status;

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE hearings
           SET title = ?, hearing_type = ?, scheduled_at = ?, location_or_link = ?,
               modality = ?, script_notes = ?, status = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          title,
          hearingType,
          scheduledAt,
          locationOrLink,
          modality,
          scriptNotes,
          status,
          now,
          input.id,
        );

      sqlite
        .prepare(
          `UPDATE calendar_events
           SET title = ?, description = ?, start_at = ?, updated_at = ?
           WHERE hearing_id = ?`,
        )
        .run(
          `[Audiência] ${title}`,
          `${modality} • ${locationOrLink}`.trim(),
          scheduledAt,
          now,
          input.id,
        );

      if (status === 'canceled' || status === 'completed') {
        sqlite
          .prepare("UPDATE reminders SET is_active = 0 WHERE target_type = 'hearing' AND target_id = ?")
          .run(input.id);
      }

      this.audit.append(sqlite, {
        userId,
        action: 'hearings.updated',
        entityType: 'hearings',
        entityId: input.id,
        summary: { status, scheduledAt },
      });
    });

    tx();
    return this.listHearings(sqlite).find((h) => h.id === input.id)!;
  }

  public deleteHearing(sqlite: Database.Database, userId: string, hearingId: string): void {
    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      const res = sqlite
        .prepare('UPDATE hearings SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .run(now, now, hearingId);
      if (res.changes === 0) throw new AppError('NOT_FOUND', 'Audiência não encontrada.');
      sqlite
        .prepare('UPDATE calendar_events SET deleted_at = ?, updated_at = ? WHERE hearing_id = ?')
        .run(now, now, hearingId);
      sqlite
        .prepare("UPDATE reminders SET is_active = 0 WHERE target_type = 'hearing' AND target_id = ?")
        .run(hearingId);
      this.audit.append(sqlite, {
        userId,
        action: 'hearings.deleted',
        entityType: 'hearings',
        entityId: hearingId,
      });
    });
    tx();
  }

  public createEvent(
    sqlite: Database.Database,
    userId: string,
    input: {
      eventKind: 'appointment' | 'meeting' | 'task' | 'personal';
      title: string;
      description: string;
      startAt: string;
      endAt: string | null;
      allDay: boolean;
      clientId: string | null;
      caseId: string | null;
      processId: string | null;
    },
  ): AgendaItemDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO calendar_events (
            id, event_kind, title, description, start_at, end_at, all_day,
            client_id, case_id, process_id, deadline_id, hearing_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
        )
        .run(
          id,
          input.eventKind,
          input.title,
          input.description,
          input.startAt,
          input.endAt,
          input.allDay ? 1 : 0,
          input.clientId,
          input.caseId,
          input.processId,
          now,
          now,
        );

      const dateIso = input.startAt.slice(0, 10);
      if (dateIso >= now.slice(0, 10)) {
        sqlite
          .prepare(
            `INSERT INTO reminders (id, target_type, target_id, offset_rule, scheduled_for, snoozed_until, is_active, created_at)
             VALUES (?, 'calendar_event', ?, 'same_day', ?, NULL, 1, ?)`,
          )
          .run(crypto.randomUUID(), id, buildHearingReminderIso(dateIso, 0), now);
      }

      this.audit.append(sqlite, {
        userId,
        action: 'agenda.event_created',
        entityType: 'calendar_events',
        entityId: id,
        summary: { eventKind: input.eventKind, startAt: input.startAt },
      });
    });

    tx();
    return this.listRange(sqlite, {
      startDate: input.startAt.slice(0, 10),
      endDate: input.startAt.slice(0, 10),
    }).find((e) => e.id === id)!;
  }

  public deleteEvent(sqlite: Database.Database, userId: string, eventId: string): void {
    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      const res = sqlite
        .prepare('UPDATE calendar_events SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
        .run(now, now, eventId);
      if (res.changes === 0) throw new AppError('NOT_FOUND', 'Compromisso não encontrado.');
      sqlite
        .prepare("UPDATE reminders SET is_active = 0 WHERE target_type = 'calendar_event' AND target_id = ?")
        .run(eventId);
      this.audit.append(sqlite, {
        userId,
        action: 'agenda.event_deleted',
        entityType: 'calendar_events',
        entityId: eventId,
      });
    });
    tx();
  }

  public listRange(
    sqlite: Database.Database,
    input: { startDate: string; endDate: string; eventKinds?: string[] },
  ): AgendaItemDto[] {
    const eventRows = sqlite
      .prepare(
        `SELECT ce.id, ce.event_kind, ce.title, ce.description, ce.start_at, ce.end_at, ce.all_day,
                ce.client_id, c.full_name AS client_name,
                ce.case_id, lc.title AS case_title, ce.process_id, ce.deadline_id, ce.hearing_id,
                COALESCE(d.status, h.status) AS linked_status,
                COALESCE(d.is_preliminary, 0) AS is_preliminary,
                d.priority AS deadline_priority
         FROM calendar_events ce
         LEFT JOIN clients c ON c.id = ce.client_id
         LEFT JOIN legal_cases lc ON lc.id = ce.case_id
         LEFT JOIN deadlines d ON d.id = ce.deadline_id
         LEFT JOIN hearings h ON h.id = ce.hearing_id
         WHERE ce.deleted_at IS NULL
           AND substr(ce.start_at, 1, 10) >= ?
           AND substr(ce.start_at, 1, 10) <= ?
         ORDER BY ce.start_at ASC`,
      )
      .all(input.startDate, input.endDate) as Array<{
      id: string;
      event_kind: AgendaItemDto['eventKind'];
      title: string;
      description: string;
      start_at: string;
      end_at: string | null;
      all_day: number;
      client_id: string | null;
      client_name: string | null;
      case_id: string | null;
      case_title: string | null;
      process_id: string | null;
      deadline_id: string | null;
      hearing_id: string | null;
      linked_status: string | null;
      is_preliminary: number;
      deadline_priority: string | null;
    }>;

    const taskRows = sqlite
      .prepare(
        `SELECT t.id, t.title, t.description, t.due_at, t.client_id, c.full_name AS client_name,
                t.case_id, lc.title AS case_title, t.process_id, t.status, t.priority
         FROM tasks t
         LEFT JOIN clients c ON c.id = t.client_id
         LEFT JOIN legal_cases lc ON lc.id = t.case_id
         WHERE t.deleted_at IS NULL
           AND t.due_at IS NOT NULL
           AND t.status NOT IN ('done', 'canceled')
           AND substr(t.due_at, 1, 10) >= ?
           AND substr(t.due_at, 1, 10) <= ?`,
      )
      .all(input.startDate, input.endDate) as Array<{
      id: string;
      title: string;
      description: string;
      due_at: string;
      client_id: string | null;
      client_name: string | null;
      case_id: string | null;
      case_title: string | null;
      process_id: string | null;
      status: string;
      priority: string;
    }>;

    const merged: AgendaItemDto[] = [
      ...eventRows.map((r) => ({
        id: r.id,
        eventKind: r.event_kind,
        title: r.title,
        description: r.description,
        startAt: r.start_at,
        endAt: r.end_at,
        allDay: r.all_day === 1,
        clientId: r.client_id,
        clientName: r.client_name,
        caseId: r.case_id,
        caseTitle: r.case_title,
        processId: r.process_id,
        deadlineId: r.deadline_id,
        hearingId: r.hearing_id,
        status: r.linked_status,
        isPreliminary: r.is_preliminary === 1,
        priority: r.deadline_priority,
      })),
      ...taskRows.map((t) => ({
        id: `task-${t.id}`,
        eventKind: 'task' as const,
        title: `[Tarefa] ${t.title}`,
        description: t.description,
        startAt: t.due_at,
        endAt: null,
        allDay: true,
        clientId: t.client_id,
        clientName: t.client_name,
        caseId: t.case_id,
        caseTitle: t.case_title,
        processId: t.process_id,
        deadlineId: null,
        hearingId: null,
        status: t.status,
        isPreliminary: false,
        priority: t.priority,
      })),
    ];

    const filtered =
      input.eventKinds && input.eventKinds.length > 0
        ? merged.filter((m) => input.eventKinds!.includes(m.eventKind))
        : merged;

    return filtered.sort((a, b) => a.startAt.localeCompare(b.startAt));
  }

  private scheduleHearingReminders(
    sqlite: Database.Database,
    hearingId: string,
    dateIso: string,
    nowIso: string,
  ): void {
    const todayIso = nowIso.slice(0, 10);
    const insertRem = sqlite.prepare(
      `INSERT INTO reminders (id, target_type, target_id, offset_rule, scheduled_for, snoozed_until, is_active, created_at)
       VALUES (?, 'hearing', ?, ?, ?, NULL, 1, ?)`,
    );
    for (const [rule, days] of [
      ['7d', 7],
      ['3d', 3],
      ['1d', 1],
      ['same_day', 0],
    ] as const) {
      const target = days === 0 ? dateIso : addDaysIso(dateIso, -days);
      if (target >= todayIso) {
        insertRem.run(
          crypto.randomUUID(),
          hearingId,
          rule,
          buildHearingReminderIso(dateIso, days),
          nowIso,
        );
      }
    }
  }
}
