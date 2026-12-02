import type Database from 'better-sqlite3-multiple-ciphers';
import type { DashboardSummaryDto, MyDaySummaryDto } from '@shared/schemas/kanban';
import type { TasksService } from './tasksService';
import type { KanbanService } from './kanbanService';

export class DashboardService {
  private readonly tasksService: TasksService;

  public constructor(tasksService: TasksService, _kanbanService?: KanbanService) {
    this.tasksService = tasksService;
  }

  public getDashboardSummary(sqlite: Database.Database, userId?: string): DashboardSummaryDto {
    const now = new Date();
    const monthPrefix = now.toISOString().slice(0, 7);
    const todayIso = now.toISOString().slice(0, 10);

    const activeClients = (
      sqlite
        .prepare("SELECT COUNT(*) AS total FROM clients WHERE status = 'active' AND deleted_at IS NULL")
        .get() as { total: number }
    ).total;

    const newClientsThisMonth = (
      sqlite
        .prepare(
          'SELECT COUNT(*) AS total FROM clients WHERE created_at LIKE ? AND deleted_at IS NULL',
        )
        .get(`${monthPrefix}%`) as { total: number }
    ).total;

    const activeCases = (
      sqlite
        .prepare(
          "SELECT COUNT(*) AS total FROM legal_cases WHERE status = 'active' AND deleted_at IS NULL",
        )
        .get() as { total: number }
    ).total;

    const judicialProcesses = (
      sqlite
        .prepare(
          "SELECT COUNT(*) AS total FROM processes WHERE process_kind = 'judicial' AND status != 'archived' AND deleted_at IS NULL",
        )
        .get() as { total: number }
    ).total;

    const adminProcesses = (
      sqlite
        .prepare(
          "SELECT COUNT(*) AS total FROM processes WHERE process_kind = 'administrative' AND status != 'archived' AND deleted_at IS NULL",
        )
        .get() as { total: number }
    ).total;

    const awaitingFilingProcesses = (
      sqlite
        .prepare(
          "SELECT COUNT(*) AS total FROM processes WHERE status = 'awaiting_filing' AND deleted_at IS NULL",
        )
        .get() as { total: number }
    ).total;

    const pendingTasks = (
      sqlite
        .prepare(
          "SELECT COUNT(*) AS total FROM tasks WHERE status IN ('todo', 'doing', 'waiting') AND deleted_at IS NULL",
        )
        .get() as { total: number }
    ).total;

    const overdueTasks = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM tasks
           WHERE status IN ('todo', 'doing', 'waiting')
             AND due_at IS NOT NULL AND substr(due_at, 1, 10) < ?
             AND deleted_at IS NULL`,
        )
        .get(todayIso) as { total: number }
    ).total;

    const inSevenDays = new Date(now.getTime() + 7 * 86400_000).toISOString().slice(0, 10);

    const deadlinesToday = (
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

    const deadlinesNext7Days = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM deadlines
           WHERE deleted_at IS NULL AND status IN ('pending_confirmation', 'active')
             AND substr(COALESCE(confirmed_due_at, calculated_due_at), 1, 10) >= ?
             AND substr(COALESCE(confirmed_due_at, calculated_due_at), 1, 10) <= ?`,
        )
        .get(todayIso, inSevenDays) as { total: number }
    ).total;

    const pendingConfirmationDeadlines = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM deadlines
           WHERE deleted_at IS NULL AND status = 'pending_confirmation'`,
        )
        .get() as { total: number }
    ).total;

    const upcomingHearings = (
      sqlite
        .prepare(
          `SELECT COUNT(*) AS total FROM hearings
           WHERE deleted_at IS NULL AND status = 'scheduled'
             AND substr(scheduled_at, 1, 10) >= ?`,
        )
        .get(todayIso) as { total: number }
    ).total;

    const unreadNotifications = (
      (userId
        ? sqlite
            .prepare('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND read_at IS NULL')
            .get(userId)
        : sqlite.prepare('SELECT COUNT(*) AS total FROM notifications WHERE read_at IS NULL').get()) as {
        total: number;
      }
    ).total;

    const lastBackupRow = sqlite
      .prepare('SELECT created_at, status FROM backups ORDER BY created_at DESC LIMIT 1')
      .get() as { created_at: string; status: string } | undefined;

    let feesReceivableCents = 0;
    let feesReceivedMonthCents = 0;
    let officeExpensesMonthCents = 0;
    let clientFundsBalanceCents = 0;

    const financeTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='installments'")
      .get() as { name: string } | undefined;
    if (financeTable) {
      const recRow = sqlite
        .prepare(
          `SELECT COALESCE(SUM(i.amount_cents - i.paid_cents), 0) AS total
           FROM installments i
           JOIN fee_contracts fc ON fc.id = i.fee_contract_id
           WHERE fc.deleted_at IS NULL AND fc.ownership_type = 'office'
             AND i.status != 'canceled' AND i.amount_cents > i.paid_cents`,
        )
        .get() as { total: number };
      feesReceivableCents = recRow.total;

      const recMonthRow = sqlite
        .prepare(
          `SELECT COALESCE(SUM(p.amount_cents), 0) AS total
           FROM payments p
           LEFT JOIN installments i ON i.id = p.installment_id
           LEFT JOIN fee_contracts fc ON fc.id = i.fee_contract_id
           LEFT JOIN financial_entries fe ON fe.id = p.financial_entry_id
           WHERE COALESCE(fc.ownership_type, fe.ownership_type, 'office') = 'office'
             AND COALESCE(fe.entry_kind, 'income') IN ('income', 'reimbursement')
             AND p.paid_at LIKE ?`,
        )
        .get(`${monthPrefix}%`) as { total: number };
      feesReceivedMonthCents = recMonthRow.total;

      const expMonthRow = sqlite
        .prepare(
          `SELECT COALESCE(SUM(amount_cents), 0) AS total
           FROM financial_entries
           WHERE deleted_at IS NULL AND ownership_type = 'office'
             AND entry_kind IN ('expense', 'court_cost') AND status = 'settled'
             AND COALESCE(settled_at, due_date) LIKE ?`,
        )
        .get(`${monthPrefix}%`) as { total: number };
      officeExpensesMonthCents = expMonthRow.total;

      const cfInRow = sqlite
        .prepare(
          `SELECT COALESCE(SUM(amount_cents), 0) AS total
           FROM financial_entries
           WHERE deleted_at IS NULL AND ownership_type = 'client_funds'
             AND entry_kind IN ('income', 'reimbursement') AND status = 'settled'`,
        )
        .get() as { total: number };
      const cfOutRow = sqlite
        .prepare(
          `SELECT COALESCE(SUM(amount_cents), 0) AS total
           FROM financial_entries
           WHERE deleted_at IS NULL AND ownership_type = 'client_funds'
             AND entry_kind IN ('expense', 'court_cost') AND status = 'settled'`,
        )
        .get() as { total: number };
      clientFundsBalanceCents = cfInRow.total - cfOutRow.total;
    }

    const casesByArea = sqlite
      .prepare(
        `SELECT la.id AS areaId, la.name AS areaName, la.color_hex AS colorHex, COUNT(lc.id) AS count
         FROM legal_areas la
         LEFT JOIN legal_cases lc ON lc.legal_area_id = la.id AND lc.deleted_at IS NULL
         WHERE la.is_active = 1
         GROUP BY la.id
         ORDER BY count DESC, la.sort_order ASC`,
      )
      .all() as Array<{ areaId: string; areaName: string; colorHex: string; count: number }>;

    const recentActivities = sqlite
      .prepare(
        `SELECT id, action, entity_type AS entityType, occurred_at AS occurredAt, summary_json AS summaryJson
         FROM audit_logs
         ORDER BY rowid DESC
         LIMIT 12`,
      )
      .all() as Array<{
      id: string;
      action: string;
      entityType: string;
      occurredAt: string;
      summaryJson: string;
    }>;

    const prefRow = sqlite
      .prepare("SELECT value_json FROM app_settings WHERE key = 'dashboard_widget_prefs'")
      .get() as { value_json: string } | undefined;

    let widgetPrefs = {
      hiddenWidgets: [] as string[],
      widgetOrder: [
        'kpis_clients',
        'kpis_processes',
        'kpis_tasks',
        'cases_by_area',
        'recent_activities',
      ],
    };
    if (prefRow) {
      try {
        const parsed = JSON.parse(prefRow.value_json) as Partial<typeof widgetPrefs>;
        widgetPrefs = {
          hiddenWidgets: Array.isArray(parsed.hiddenWidgets) ? parsed.hiddenWidgets : [],
          widgetOrder: Array.isArray(parsed.widgetOrder)
            ? parsed.widgetOrder
            : widgetPrefs.widgetOrder,
        };
      } catch {
        // Mantém padrão
      }
    }

    return {
      activeClients,
      newClientsThisMonth,
      activeCases,
      judicialProcesses,
      adminProcesses,
      awaitingFilingProcesses,
      pendingTasks,
      overdueTasks,
      deadlinesToday,
      overdueDeadlines,
      deadlinesNext7Days,
      pendingConfirmationDeadlines,
      upcomingHearings,
      unreadNotifications,
      lastBackupAt: lastBackupRow?.created_at ?? null,
      lastBackupStatus: lastBackupRow?.status ?? null,
      feesReceivableCents,
      feesReceivedMonthCents,
      officeExpensesMonthCents,
      clientFundsBalanceCents,
      casesByArea,
      recentActivities,
      widgetPrefs,
    };
  }

  public saveWidgetPreferences(
    sqlite: Database.Database,
    userId: string,
    prefs: { hiddenWidgets: string[]; widgetOrder: string[] },
  ): void {
    sqlite
      .prepare(
        `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
         VALUES ('dashboard_widget_prefs', ?, 0, ?, ?)`,
      )
      .run(JSON.stringify(prefs), userId, new Date().toISOString());
  }

  public getMyDaySummary(sqlite: Database.Database, userId?: string): MyDaySummaryDto {
    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const inSevenDays = new Date(now.getTime() + 7 * 86400_000).toISOString().slice(0, 10);

    const allOpenTasks = this.tasksService
      .list(sqlite)
      .filter((t) => t.status !== 'done' && t.status !== 'canceled');

    const overdueTasks = allOpenTasks.filter(
      (t) => t.dueAt !== null && t.dueAt.slice(0, 10) < todayIso,
    );
    const todayTasks = allOpenTasks.filter(
      (t) => t.dueAt !== null && t.dueAt.slice(0, 10) === todayIso,
    );
    const upcomingTasks = allOpenTasks.filter(
      (t) =>
        t.dueAt === null ||
        (t.dueAt.slice(0, 10) > todayIso && t.dueAt.slice(0, 10) <= inSevenDays),
    );

    const awaitingFilingProcesses = sqlite
      .prepare(
        `SELECT p.id, p.case_id AS caseId, lc.title AS caseTitle, c.full_name AS clientName,
                p.process_kind AS processKind, p.next_action AS nextAction
         FROM processes p
         JOIN legal_cases lc ON lc.id = p.case_id
         JOIN clients c ON c.id = lc.client_id
         WHERE p.status = 'awaiting_filing' AND p.deleted_at IS NULL AND lc.deleted_at IS NULL
         ORDER BY p.updated_at DESC
         LIMIT 20`,
      )
      .all() as MyDaySummaryDto['awaitingFilingProcesses'];

    const cardRows = sqlite
      .prepare(
        `SELECT c.id, c.board_id AS boardId, c.column_id AS columnId,
                c.client_id AS clientId, cl.full_name AS clientName,
                c.case_id AS caseId, lc.case_code AS caseCode,
                c.process_id AS processId,
                c.legal_area_id AS legalAreaId, la.name AS legalAreaName, la.color_hex AS legalAreaColor,
                c.title, c.description, c.priority, c.position,
                c.start_date AS startDate, c.due_date AS dueDate,
                c.involved_value_cents AS involvedValueCents, c.next_action AS nextAction,
                c.stage_entered_at AS stageEnteredAt, c.is_archived AS isArchived,
                c.created_at AS createdAt, c.updated_at AS updatedAt
         FROM cards c
         JOIN boards b ON b.id = c.board_id
         LEFT JOIN clients cl ON cl.id = c.client_id
         LEFT JOIN legal_cases lc ON lc.id = c.case_id
         LEFT JOIN legal_areas la ON la.id = c.legal_area_id
         WHERE c.deleted_at IS NULL AND b.deleted_at IS NULL AND c.is_archived = 0
           AND c.due_date IS NOT NULL AND substr(c.due_date, 1, 10) <= ?
         ORDER BY c.due_date ASC
         LIMIT 15`,
      )
      .all(inSevenDays) as Array<{
      id: string;
      boardId: string;
      columnId: string;
      clientId: string | null;
      clientName: string | null;
      caseId: string | null;
      caseCode: string | null;
      processId: string | null;
      legalAreaId: string | null;
      legalAreaName: string | null;
      legalAreaColor: string | null;
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      position: number;
      startDate: string | null;
      dueDate: string | null;
      involvedValueCents: number;
      nextAction: string;
      stageEnteredAt: string;
      isArchived: number;
      createdAt: string;
      updatedAt: string;
    }>;

    const upcomingCards: MyDaySummaryDto['upcomingCards'] = cardRows.map((c) => ({
      ...c,
      isArchived: c.isArchived === 1,
      labels: [],
      checklistTotal: 0,
      checklistDone: 0,
      commentsCount: 0,
    }));

    const deadlineRows = sqlite
      .prepare(
        `SELECT d.id, d.title,
                COALESCE(d.confirmed_due_at, d.calculated_due_at) AS effective_due_at,
                c.full_name AS client_name, lc.title AS case_title,
                d.is_preliminary, d.status
         FROM deadlines d
         LEFT JOIN clients c ON c.id = d.client_id
         LEFT JOIN legal_cases lc ON lc.id = d.case_id
         WHERE d.deleted_at IS NULL AND d.status IN ('pending_confirmation', 'active', 'overdue')
         ORDER BY effective_due_at ASC`,
      )
      .all() as Array<{
      id: string;
      title: string;
      effective_due_at: string;
      client_name: string | null;
      case_title: string | null;
      is_preliminary: number;
      status: string;
    }>;

    const mapDl = (d: (typeof deadlineRows)[number]) => ({
      id: d.id,
      title: d.title,
      effectiveDueAt: d.effective_due_at,
      clientName: d.client_name,
      caseTitle: d.case_title,
      isPreliminary: d.is_preliminary === 1,
      status: d.status,
    });

    const overdueDeadlines = deadlineRows
      .filter((d) => d.status === 'overdue' || d.effective_due_at.slice(0, 10) < todayIso)
      .map(mapDl);
    const todayDeadlines = deadlineRows
      .filter((d) => d.status !== 'overdue' && d.effective_due_at.slice(0, 10) === todayIso)
      .map(mapDl);
    const upcomingDeadlines = deadlineRows
      .filter(
        (d) =>
          d.effective_due_at.slice(0, 10) > todayIso &&
          d.effective_due_at.slice(0, 10) <= inSevenDays,
      )
      .map(mapDl);

    const todayHearings = sqlite
      .prepare(
        `SELECT h.id, h.title, h.scheduled_at AS scheduledAt, h.modality,
                h.location_or_link AS locationOrLink, c.full_name AS clientName
         FROM hearings h
         LEFT JOIN clients c ON c.id = h.client_id
         WHERE h.deleted_at IS NULL AND h.status = 'scheduled' AND substr(h.scheduled_at, 1, 10) = ?
         ORDER BY h.scheduled_at ASC`,
      )
      .all(todayIso) as MyDaySummaryDto['todayHearings'];

    const unreadNotifications = (
      (userId
        ? sqlite
            .prepare('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND read_at IS NULL')
            .get(userId)
        : sqlite.prepare('SELECT COUNT(*) AS total FROM notifications WHERE read_at IS NULL').get()) as {
        total: number;
      }
    ).total;

    return {
      todayIso,
      overdueTasks,
      todayTasks,
      upcomingTasks,
      overdueDeadlines,
      todayDeadlines,
      upcomingDeadlines,
      todayHearings,
      unreadNotifications,
      awaitingFilingProcesses,
      upcomingCards: upcomingCards.slice(0, 15),
    };
  }
}
