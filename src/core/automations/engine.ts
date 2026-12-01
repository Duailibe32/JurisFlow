import crypto from 'node:crypto';

export type AutomationTriggerEvent =
  | 'case.created'
  | 'deadline.created'
  | 'document.approved'
  | 'payment.received'
  | 'appointment.created'
  | 'card.moved';

export type AutomationConditionField =
  | 'legalAreaCode'
  | 'priority'
  | 'status'
  | 'ownershipType'
  | 'amountCents'
  | 'stageKey'
  | 'docTypeCode';

export type AutomationConditionOperator = 'eq' | 'neq' | 'gte' | 'contains';

export interface AutomationConditionSpec {
  field: AutomationConditionField;
  operator: AutomationConditionOperator;
  value: string | number;
}

export type AutomationActionType =
  | 'create_task'
  | 'create_notification'
  | 'add_card_comment'
  | 'log_audit';

export interface AutomationActionSpec {
  type: AutomationActionType;
  title: string;
  body: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent' | 'info' | 'warning';
}

export type AutomationPayload = Record<string, string | number | boolean | null | undefined>;

/**
 * Avalia todas as condições (AND lógico) sobre o payload do evento local.
 */
export function evaluateAutomationConditions(
  conditions: AutomationConditionSpec[],
  payload: AutomationPayload,
): boolean {
  for (const cond of conditions) {
    const rawActual = payload[cond.field];
    if (cond.operator === 'gte') {
      const numActual = typeof rawActual === 'number' ? rawActual : Number(rawActual ?? NaN);
      const numExpected = typeof cond.value === 'number' ? cond.value : Number(cond.value);
      if (!Number.isFinite(numActual) || !Number.isFinite(numExpected) || numActual < numExpected) {
        return false;
      }
      continue;
    }

    const actualStr = String(rawActual ?? '').trim().toLowerCase();
    const expectedStr = String(cond.value ?? '').trim().toLowerCase();
    if (cond.operator === 'eq' && actualStr !== expectedStr) {
      return false;
    }
    if (cond.operator === 'neq' && actualStr === expectedStr) {
      return false;
    }
    if (cond.operator === 'contains' && (!expectedStr || !actualStr.includes(expectedStr))) {
      return false;
    }
  }
  return true;
}

/**
 * Substitui marcadores `{{chave}}` em textos de tarefa/notificação de automação.
 */
export function renderActionTemplate(template: string, payload: AutomationPayload): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_m, key: string) => {
    const val = payload[key];
    if (val === null || val === undefined || String(val).trim() === '') {
      return '';
    }
    return String(val);
  });
}

/**
 * Gera chave determinística de idempotência para impedir disparo duplicado da mesma regra
 * sobre o mesmo evento e entidade (modos dry_run recebem sufixo aleatório para permitir múltiplos testes).
 */
export function buildIdempotencyKey(
  automationId: string,
  triggerEvent: AutomationTriggerEvent,
  entityId: string,
  isDryRun: boolean,
): string {
  if (isDryRun) {
    return `dry:${automationId}:${triggerEvent}:${entityId}:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`;
  }
  return crypto
    .createHash('sha256')
    .update(`${automationId}|${triggerEvent}|${entityId}`)
    .digest('hex');
}
