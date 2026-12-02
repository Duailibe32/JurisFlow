import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import {
  notificationPrefsSchema,
  type DailyBriefingDto,
  type NotificationItemDto,
  type NotificationPreferencesDto,
} from '@shared/schemas/deadlines';
import type { AuditService } from './auditService';

const DEFAULT_PREFS: NotificationPreferencesDto = notificationPrefsSchema.parse({});

export class NotificationService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public getPreferences(sqlite: Database.Database): NotificationPreferencesDto {
    const row = sqlite
      .prepare("SELECT value_json FROM app_settings WHERE key = 'notification_prefs'")
      .get() as { value_json: string } | undefined;
    if (!row) return DEFAULT_PREFS;
    try {
      return notificationPrefsSchema.parse(JSON.parse(row.value_json));
    } catch {
      return DEFAULT_PREFS;
    }
  }

  public savePreferences(
    sqlite: Database.Database,
    userId: string,
    prefs: NotificationPreferencesDto,
  ): NotificationPreferencesDto {
    const parsed = notificationPrefsSchema.parse(prefs);
    sqlite
      .prepare(
        `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
         VALUES ('notification_prefs', ?, 0, ?, ?)`,
      )
      .run(JSON.stringify(parsed), userId, new Date().toISOString());

    this.audit.append(sqlite, {
      userId,
      action: 'notifications.preferences_updated',
      entityType: 'app_settings',
      entityId: 'notification_prefs',
      summary: {
        enabled: parsed.enabled,
        windowsToastEnabled: parsed.windowsToastEnabled,
        minimizeToTray: parsed.minimizeToTray,
        launchAtStartup: parsed.launchAtStartup,
      },
    });
    return parsed;
  }

  public processDueReminders(
    sqlite: Database.Database,
    userId: string,
    options: {
      now?: Date;
      isStartupRecovery?: boolean;
      dispatchNativeToast?: (n: NotificationItemDto) => unknown;
    } = {},
  ): NotificationItemDto[] {
    const prefs = this.getPreferences(sqlite);
    if (!prefs.enabled) return [];

    const nowDate = options.now ?? new Date();
    const nowIso = nowDate.toISOString();

    const dueReminders = sqlite
      .prepare(
        `SELECT id, target_type, target_id, offset_rule, scheduled_for, snoozed_until, last_triggered_at
         FROM reminders
         WHERE is_active = 1
           AND COALESCE(
             (SELECT responsible_user_id FROM deadlines WHERE reminders.target_type = 'deadline' AND id = reminders.target_id),
             (SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
              WHERE r.code = 'admin' AND u.is_active = 1 AND u.deleted_at IS NULL ORDER BY u.created_at, u.rowid LIMIT 1)
           ) = ?
           AND COALESCE(snoozed_until, scheduled_for) <= ?
           AND (
             last_triggered_at IS NULL
             OR (snoozed_until IS NOT NULL AND last_triggered_at < snoozed_until)
           )`,
      )
      .all(userId, nowIso) as Array<{
      id: string;
      target_type: string;
      target_id: string;
      offset_rule: string;
      scheduled_for: string;
      snoozed_until: string | null;
      last_triggered_at: string | null;
    }>;

    const created: NotificationItemDto[] = [];

    const tx = sqlite.transaction(() => {
      for (const rem of dueReminders) {
        const resolved = this.resolveTargetContent(
          sqlite,
          rem.target_type,
          rem.target_id,
          rem.offset_rule,
        );
        if (!resolved) {
          sqlite.prepare('UPDATE reminders SET is_active = 0 WHERE id = ?').run(rem.id);
          continue;
        }

        const scheduledMs = Date.parse(rem.snoozed_until ?? rem.scheduled_for);
        const recoveredAfterRestart =
          Boolean(options.isStartupRecovery) &&
          !Number.isNaN(scheduledMs) &&
          nowDate.getTime() - scheduledMs > 5 * 60_000;

        const notifId = crypto.randomUUID();
        const channel = 'in_app';

        sqlite
          .prepare(
            `INSERT INTO notifications (
              id, reminder_id, user_id, title, body, severity, delivery_channel,
              delivered_at, read_at, acknowledged_at, recovered_after_restart, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
          )
          .run(
            notifId,
            rem.id,
            userId,
            resolved.title,
            resolved.body,
            resolved.severity,
            channel,
            nowIso,
            recoveredAfterRestart ? 1 : 0,
            nowIso,
          );

        sqlite
          .prepare(
            `UPDATE reminders
             SET last_triggered_at = ?, snoozed_until = NULL,
                 is_active = CASE WHEN offset_rule = 'same_day' AND snoozed_until IS NULL THEN 0 ELSE is_active END
             WHERE id = ?`,
          )
          .run(nowIso, rem.id);

        created.push({
          id: notifId,
          reminderId: rem.id,
          title: resolved.title,
          body: resolved.body,
          severity: resolved.severity,
          deliveryChannel: channel,
          deliveredAt: nowIso,
          readAt: null,
          acknowledgedAt: null,
          recoveredAfterRestart,
        });
      }
    });

    tx();

    if (prefs.windowsToastEnabled && options.dispatchNativeToast) {
      for (const dto of created) {
        try {
          if (options.dispatchNativeToast(dto) === true) {
            sqlite.prepare("UPDATE notifications SET delivery_channel = 'windows_toast' WHERE id = ?").run(dto.id);
            dto.deliveryChannel = 'windows_toast';
          }
        } catch {
          // A notificação já foi persistida e continua disponível na caixa de entrada.
        }
      }
    }

    return created;
  }

  public listNotifications(
    sqlite: Database.Database,
    userId: string,
    unreadOnly = false,
  ): NotificationItemDto[] {
    const sql = unreadOnly
      ? `SELECT id, reminder_id, title, body, severity, delivery_channel, delivered_at, read_at, acknowledged_at, recovered_after_restart
         FROM notifications WHERE user_id = ? AND read_at IS NULL
         ORDER BY created_at DESC LIMIT 80`
      : `SELECT id, reminder_id, title, body, severity, delivery_channel, delivered_at, read_at, acknowledged_at, recovered_after_restart
         FROM notifications WHERE user_id = ?
         ORDER BY created_at DESC LIMIT 80`;

    const rows = sqlite.prepare(sql).all(userId) as Array<{
      id: string;
      reminder_id: string | null;
      title: string;
      body: string;
      severity: 'info' | 'warning' | 'urgent';
      delivery_channel: string;
      delivered_at: string;
      read_at: string | null;
      acknowledged_at: string | null;
      recovered_after_restart: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      reminderId: r.reminder_id,
      title: r.title,
      body: r.body,
      severity: r.severity,
      deliveryChannel: r.delivery_channel,
      deliveredAt: r.delivered_at,
      readAt: r.read_at,
      acknowledgedAt: r.acknowledged_at,
      recoveredAfterRestart: r.recovered_after_restart === 1,
    }));
  }

  public markRead(sqlite: Database.Database, userId: string, notificationId: string): void {
    const now = new Date().toISOString();
    sqlite
      .prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?')
      .run(now, notificationId, userId);
  }

  public acknowledge(sqlite: Database.Database, userId: string, notificationId: string): void {
    const now = new Date().toISOString();
    sqlite
      .prepare(
        'UPDATE notifications SET read_at = COALESCE(read_at, ?), acknowledged_at = ? WHERE id = ? AND user_id = ?',
      )
      .run(now, now, notificationId, userId);
  }

  public markAllRead(sqlite: Database.Database, userId: string): void {
    const now = new Date().toISOString();
    sqlite
      .prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
      .run(now, userId);
  }

  public snoozeNotification(
    sqlite: Database.Database,
    userId: string,
    notificationId: string,
    minutes: number,
    nowDate = new Date(),
  ): string {
    const notif = sqlite
      .prepare('SELECT id, reminder_id FROM notifications WHERE id = ? AND user_id = ?')
      .get(notificationId, userId) as { id: string; reminder_id: string | null } | undefined;
    if (!notif) throw new AppError('NOT_FOUND', 'Notificação não encontrada.');

    const nowIso = nowDate.toISOString();
    const snoozedUntil = new Date(nowDate.getTime() + minutes * 60_000).toISOString();

    const txSnooze = sqlite.transaction(() => {
      sqlite.prepare('UPDATE notifications SET read_at = ? WHERE id = ?').run(nowIso, notificationId);
      if (notif.reminder_id) {
        sqlite
          .prepare('UPDATE reminders SET is_active = 1, snoozed_until = ? WHERE id = ?')
          .run(snoozedUntil, notif.reminder_id);
      }
    });
    txSnooze();

    return snoozedUntil;
  }

  public createTestNotification(
    sqlite: Database.Database,
    userId: string,
    dispatchNativeToast?: (n: NotificationItemDto) => void,
  ): NotificationItemDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const dto: NotificationItemDto = {
      id,
      reminderId: null,
      title: 'JurisFlow — Teste de Notificação Windows',
      body: 'As notificações locais nativas estão ativas. Lembrete: alertas locais só são disparados com o computador ligado.',
      severity: 'info',
      deliveryChannel: 'windows_toast',
      deliveredAt: now,
      readAt: null,
      acknowledgedAt: null,
      recoveredAfterRestart: false,
    };

    sqlite
      .prepare(
        `INSERT INTO notifications (
          id, reminder_id, user_id, title, body, severity, delivery_channel,
          delivered_at, read_at, acknowledged_at, recovered_after_restart, created_at
        ) VALUES (?, NULL, ?, ?, ?, 'info', 'windows_toast', ?, NULL, NULL, 0, ?)`,
      )
      .run(id, userId, dto.title, dto.body, now, now);

    if (dispatchNativeToast) {
      dispatchNativeToast(dto);
    }
    return dto;
  }

  public getDailyBriefing(sqlite: Database.Database, userId?: string): DailyBriefingDto {
    const todayIso = new Date().toISOString().slice(0, 10);

    const dueTodayDeadlines = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM deadlines
           WHERE deleted_at IS NULL AND status IN ('pending_confirmation', 'active')
             AND substr(COALESCE(confirmed_due_at, calculated_due_at), 1, 10) = ?`,
        )
        .get(todayIso) as { total: number }
    ).total;

    const overdueDeadlines = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM deadlines
           WHERE deleted_at IS NULL AND (
             status = 'overdue' OR (
               status IN ('pending_confirmation', 'active')
               AND substr(COALESCE(confirmed_due_at, calculated_due_at), 1, 10) < ?
             )
           )`,
        )
        .get(todayIso) as { total: number }
    ).total;

    const pendingConfirmationDeadlines = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM deadlines
           WHERE deleted_at IS NULL AND status = 'pending_confirmation'`,
        )
        .get() as { total: number }
    ).total;

    const todayHearings = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM hearings
           WHERE deleted_at IS NULL AND status = 'scheduled' AND substr(scheduled_at, 1, 10) = ?`,
        )
        .get(todayIso) as { total: number }
    ).total;

    const unreadNotifications = userId
      ? (
          sqlite
            .prepare('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND read_at IS NULL')
            .get(userId) as { total: number }
        ).total
      : (
          sqlite
            .prepare('SELECT COUNT(*) AS total FROM notifications WHERE read_at IS NULL')
            .get() as { total: number }
        ).total;

    return {
      todayIso,
      dueTodayDeadlines,
      overdueDeadlines,
      pendingConfirmationDeadlines,
      todayHearings,
      unreadNotifications,
    };
  }

  private resolveTargetContent(
    sqlite: Database.Database,
    targetType: string,
    targetId: string,
    offsetRule: string,
  ): { title: string; body: string; severity: 'info' | 'warning' | 'urgent' } | null {
    if (targetType === 'deadline') {
      const d = sqlite
        .prepare(
          `SELECT d.title, d.status, d.is_preliminary,
                  COALESCE(d.confirmed_due_at, d.calculated_due_at) AS due_at,
                  c.full_name AS client_name
           FROM deadlines d
           LEFT JOIN clients c ON c.id = d.client_id
           WHERE d.id = ? AND d.deleted_at IS NULL`,
        )
        .get(targetId) as
        | {
            title: string;
            status: string;
            is_preliminary: number;
            due_at: string;
            client_name: string | null;
          }
        | undefined;
      if (!d || d.status === 'completed' || d.status === 'canceled') return null;

      const urgent = offsetRule === 'same_day' || offsetRule === '1d' || offsetRule === '2d';
      const clientLabel = d.client_name ? ` (${d.client_name})` : '';
      const prelimLabel = d.is_preliminary === 1 ? ' [PRELIMINAR - confirmar]' : '';
      return {
        title: `Prazo${prelimLabel}: ${d.title}`,
        body: `Vencimento em ${d.due_at}${clientLabel} • Regra de alerta: ${offsetRule}`,
        severity: urgent ? 'urgent' : 'warning',
      };
    }

    if (targetType === 'hearing') {
      const h = sqlite
        .prepare(
          `SELECT h.title, h.status, h.scheduled_at, h.modality, c.full_name AS client_name
           FROM hearings h
           LEFT JOIN clients c ON c.id = h.client_id
           WHERE h.id = ? AND h.deleted_at IS NULL`,
        )
        .get(targetId) as
        | {
            title: string;
            status: string;
            scheduled_at: string;
            modality: string;
            client_name: string | null;
          }
        | undefined;
      if (!h || h.status === 'completed' || h.status === 'canceled') return null;
      return {
        title: `Audiência (${h.modality}): ${h.title}`,
        body: `Agendada para ${h.scheduled_at}${h.client_name ? ` — ${h.client_name}` : ''}`,
        severity: offsetRule === 'same_day' || offsetRule === '1d' ? 'urgent' : 'warning',
      };
    }

    if (targetType === 'calendar_event') {
      const ev = sqlite
        .prepare('SELECT title, start_at FROM calendar_events WHERE id = ? AND deleted_at IS NULL')
        .get(targetId) as { title: string; start_at: string } | undefined;
      if (!ev) return null;
      return {
        title: `Compromisso hoje: ${ev.title}`,
        body: `Horário: ${ev.start_at}`,
        severity: 'info',
      };
    }

    return null;
  }
}
