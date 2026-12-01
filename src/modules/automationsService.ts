import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import {
  buildIdempotencyKey,
  evaluateAutomationConditions,
  renderActionTemplate,
  type AutomationActionSpec,
  type AutomationConditionSpec,
  type AutomationPayload,
  type AutomationTriggerEvent,
} from '@core/automations/engine';
import type { AutomationRuleDto, AutomationRunDto } from '@shared/schemas/finance';
import type { AuditService } from '@services/auditService';

interface RawAutomationRow {
  id: string;
  name: string;
  description: string;
  trigger_event: AutomationTriggerEvent;
  conditions_json: string;
  actions_json: string;
  is_enabled: number;
  test_mode: number;
  created_at: string;
  updated_at: string;
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapRule(row: RawAutomationRow): AutomationRuleDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    triggerEvent: row.trigger_event,
    conditions: parseJson<AutomationConditionSpec[]>(row.conditions_json, []),
    actions: parseJson<AutomationActionSpec[]>(row.actions_json, []),
    isEnabled: row.is_enabled === 1,
    testMode: row.test_mode === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class AutomationsService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public listRules(sqlite: Database.Database): AutomationRuleDto[] {
    const rows = sqlite
      .prepare('SELECT * FROM automations ORDER BY created_at ASC, name ASC')
      .all() as RawAutomationRow[];
    return rows.map(mapRule);
  }

  public createRule(
    sqlite: Database.Database,
    userId: string,
    input: {
      name: string;
      description?: string;
      triggerEvent: AutomationTriggerEvent;
      conditions: AutomationConditionSpec[];
      actions: AutomationActionSpec[];
      isEnabled?: boolean;
      testMode?: boolean;
    },
  ): AutomationRuleDto {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `INSERT INTO automations (
          id, name, description, trigger_event, conditions_json, actions_json,
          is_enabled, test_mode, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.name.trim(),
        (input.description ?? '').trim(),
        input.triggerEvent,
        JSON.stringify(input.conditions),
        JSON.stringify(input.actions),
        input.isEnabled ? 1 : 0,
        input.testMode !== false ? 1 : 0,
        now,
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'automation.create',
      entityType: 'automation',
      entityId: id,
      summary: { name: input.name.trim(), triggerEvent: input.triggerEvent },
    });

    return this.listRules(sqlite).find((r) => r.id === id)!;
  }

  public updateRule(
    sqlite: Database.Database,
    userId: string,
    input: {
      id: string;
      name?: string;
      description?: string;
      isEnabled?: boolean;
      testMode?: boolean;
      conditions?: AutomationConditionSpec[];
      actions?: AutomationActionSpec[];
    },
  ): AutomationRuleDto {
    const existing = this.listRules(sqlite).find((r) => r.id === input.id);
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Regra de automação não encontrada.');
    }
    const now = new Date().toISOString();

    sqlite
      .prepare(
        `UPDATE automations
         SET name = ?, description = ?, is_enabled = ?, test_mode = ?,
             conditions_json = ?, actions_json = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.name?.trim() ?? existing.name,
        input.description?.trim() ?? existing.description,
        (input.isEnabled !== undefined ? input.isEnabled : existing.isEnabled) ? 1 : 0,
        (input.testMode !== undefined ? input.testMode : existing.testMode) ? 1 : 0,
        JSON.stringify(input.conditions ?? existing.conditions),
        JSON.stringify(input.actions ?? existing.actions),
        now,
        existing.id,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'automation.update',
      entityType: 'automation',
      entityId: existing.id,
      summary: {
        isEnabled: input.isEnabled ?? existing.isEnabled,
        testMode: input.testMode ?? existing.testMode,
      },
    });

    return this.listRules(sqlite).find((r) => r.id === existing.id)!;
  }

  public deleteRule(sqlite: Database.Database, userId: string, id: string): boolean {
    const res = sqlite.prepare('DELETE FROM automations WHERE id = ?').run(id);
    if (res.changes === 0) {
      throw new AppError('NOT_FOUND', 'Regra de automação não encontrada.');
    }
    this.audit.append(sqlite, {
      userId,
      action: 'automation.delete',
      entityType: 'automation',
      entityId: id,
      summary: { id },
    });
    return true;
  }

  public listRuns(sqlite: Database.Database, automationId?: string): AutomationRunDto[] {
    const rows = sqlite
      .prepare(
        `SELECT r.*, a.name AS automation_name
         FROM automation_runs r
         JOIN automations a ON a.id = r.automation_id
         ORDER BY r.executed_at DESC LIMIT 100`,
      )
      .all() as Array<{
      id: string;
      automation_id: string;
      automation_name: string;
      idempotency_key: string;
      trigger_payload_json: string;
      executed_actions_json: string;
      status: AutomationRunDto['status'];
      error_message: string;
      executed_at: string;
    }>;

    return rows
      .filter((r) => !automationId || r.automation_id === automationId)
      .map((r) => ({
        id: r.id,
        automationId: r.automation_id,
        automationName: r.automation_name,
        idempotencyKey: r.idempotency_key,
        triggerPayload: parseJson<Record<string, unknown>>(r.trigger_payload_json, {}),
        executedActions: parseJson<string[]>(r.executed_actions_json, []),
        status: r.status,
        errorMessage: r.error_message,
        executedAt: r.executed_at,
      }));
  }

  /**
   * Executa simulação dry-run de uma regra sem produzir efeitos colaterais reais.
   */
  public testRule(
    sqlite: Database.Database,
    userId: string,
    input: { automationId: string; samplePayload: AutomationPayload },
  ): AutomationRunDto {
    const rule = this.listRules(sqlite).find((r) => r.id === input.automationId);
    if (!rule) {
      throw new AppError('NOT_FOUND', 'Regra de automação não encontrada.');
    }

    const matched = evaluateAutomationConditions(rule.conditions, input.samplePayload);
    const simulatedActions = matched
      ? rule.actions.map(
          (a) =>
            `[SIMULAÇÃO ${a.type}] ${renderActionTemplate(a.title, input.samplePayload)} — ${renderActionTemplate(a.body, input.samplePayload)}`,
        )
      : ['Condições não satisfeitas para este payload de teste.'];

    const runId = crypto.randomUUID();
    const now = new Date().toISOString();
    const key = buildIdempotencyKey(rule.id, rule.triggerEvent, 'manual-test', true);

    sqlite
      .prepare(
        `INSERT INTO automation_runs (
          id, automation_id, idempotency_key, trigger_payload_json, executed_actions_json,
          status, error_message, executed_at
        ) VALUES (?, ?, ?, ?, ?, 'dry_run', '', ?)`,
      )
      .run(
        runId,
        rule.id,
        key,
        JSON.stringify(input.samplePayload),
        JSON.stringify(simulatedActions),
        now,
      );

    this.audit.append(sqlite, {
      userId,
      action: 'automation.dry_run',
      entityType: 'automation_run',
      entityId: runId,
      summary: { automationId: rule.id, matched },
    });

    return this.listRuns(sqlite, rule.id).find((r) => r.id === runId)!;
  }

  /**
   * Avalia e executa regras habilitadas para um evento interno, com idempotência estrita.
   */
  public dispatchEvent(
    sqlite: Database.Database,
    userId: string,
    event: {
      triggerEvent: AutomationTriggerEvent;
      entityId: string;
      payload: AutomationPayload;
    },
  ): AutomationRunDto[] {
    const rules = this.listRules(sqlite).filter(
      (r) => r.isEnabled && r.triggerEvent === event.triggerEvent,
    );
    const results: AutomationRunDto[] = [];

    for (const rule of rules) {
      const idempotencyKey = buildIdempotencyKey(
        rule.id,
        event.triggerEvent,
        event.entityId,
        rule.testMode,
      );

      // Bloqueio estrito de idempotência para execuções reais
      if (!rule.testMode) {
        const alreadyRan = sqlite
          .prepare('SELECT id FROM automation_runs WHERE idempotency_key = ?')
          .get(idempotencyKey) as { id: string } | undefined;
        if (alreadyRan) {
          continue;
        }
      }

      const matched = evaluateAutomationConditions(rule.conditions, event.payload);
      const now = new Date().toISOString();
      const runId = crypto.randomUUID();

      if (!matched) {
        if (!rule.testMode) {
          sqlite
            .prepare(
              `INSERT OR IGNORE INTO automation_runs (
                id, automation_id, idempotency_key, trigger_payload_json, executed_actions_json,
                status, error_message, executed_at
              ) VALUES (?, ?, ?, ?, '[]', 'skipped', '', ?)`,
            )
            .run(runId, rule.id, idempotencyKey, JSON.stringify(event.payload), now);
        }
        continue;
      }

      if (rule.testMode) {
        const dryActions = rule.actions.map(
          (a) => `[MODO TESTE ${a.type}] ${renderActionTemplate(a.title, event.payload)}`,
        );
        sqlite
          .prepare(
            `INSERT INTO automation_runs (
              id, automation_id, idempotency_key, trigger_payload_json, executed_actions_json,
              status, error_message, executed_at
            ) VALUES (?, ?, ?, ?, ?, 'dry_run', '', ?)`,
          )
          .run(
            runId,
            rule.id,
            idempotencyKey,
            JSON.stringify(event.payload),
            JSON.stringify(dryActions),
            now,
          );
        const createdRun = this.listRuns(sqlite, rule.id).find((r) => r.id === runId);
        if (createdRun) results.push(createdRun);
        continue;
      }

      const executedDescriptions: string[] = [];
      const tx = sqlite.transaction(() => {
        for (const action of rule.actions) {
          const title = renderActionTemplate(action.title, event.payload);
          const body = renderActionTemplate(action.body, event.payload);

          if (action.type === 'create_task') {
            const taskPriority =
              action.priority === 'low' ||
              action.priority === 'medium' ||
              action.priority === 'high' ||
              action.priority === 'urgent'
                ? action.priority
                : 'medium';
            sqlite
              .prepare(
                `INSERT INTO tasks (
                  id, client_id, case_id, process_id, card_id, assigned_user_id,
                  title, description, priority, status, due_at, completed_at, created_at, updated_at, deleted_at
                ) VALUES (?, ?, ?, NULL, NULL, ?, ?, ?, ?, 'todo', NULL, NULL, ?, ?, NULL)`,
              )
              .run(
                crypto.randomUUID(),
                typeof event.payload.clientId === 'string' ? event.payload.clientId : null,
                typeof event.payload.caseId === 'string' ? event.payload.caseId : null,
                userId,
                title,
                body,
                taskPriority,
                now,
                now,
              );
            executedDescriptions.push(`Tarefa criada: ${title}`);
          } else if (action.type === 'create_notification') {
            const severity =
              action.priority === 'warning' || action.priority === 'urgent'
                ? action.priority
                : 'info';
            sqlite
              .prepare(
                `INSERT INTO notifications (
                  id, reminder_id, user_id, title, body, severity, delivery_channel,
                  delivered_at, read_at, acknowledged_at, recovered_after_restart, created_at
                ) VALUES (?, NULL, ?, ?, ?, ?, 'in_app', ?, NULL, NULL, 0, ?)`,
              )
              .run(crypto.randomUUID(), userId, title, body, severity, now, now);
            executedDescriptions.push(`Notificação gerada: ${title}`);
          } else if (action.type === 'add_card_comment') {
            if (typeof event.payload.cardId === 'string' && event.payload.cardId) {
              sqlite
                .prepare(
                  `INSERT INTO card_comments (id, card_id, user_id, content, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?)`,
                )
                .run(crypto.randomUUID(), event.payload.cardId, userId, `${title}: ${body}`, now, now);
              executedDescriptions.push(`Comentário adicionado ao cartão: ${title}`);
            }
          } else if (action.type === 'log_audit') {
            this.audit.append(sqlite, {
              userId,
              action: 'automation.custom_log',
              entityType: 'automation',
              entityId: rule.id,
              summary: { title, body },
            });
            executedDescriptions.push(`Registro de auditoria: ${title}`);
          }
        }

        sqlite
          .prepare(
            `INSERT INTO automation_runs (
              id, automation_id, idempotency_key, trigger_payload_json, executed_actions_json,
              status, error_message, executed_at
            ) VALUES (?, ?, ?, ?, ?, 'success', '', ?)`,
          )
          .run(
            runId,
            rule.id,
            idempotencyKey,
            JSON.stringify(event.payload),
            JSON.stringify(executedDescriptions),
            now,
          );
      });

      tx();
      const createdRun = this.listRuns(sqlite, rule.id).find((r) => r.id === runId);
      if (createdRun) results.push(createdRun);
    }

    return results;
  }
}
