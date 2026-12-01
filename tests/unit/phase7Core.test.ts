import { describe, expect, it } from 'vitest';
import {
  buildCsvBuffer,
  computeInstallmentStatus,
  formatCentsBrl,
  splitAmountIntoInstallments,
} from '@core/finance/calculations';
import {
  buildIdempotencyKey,
  evaluateAutomationConditions,
  renderActionTemplate,
} from '@core/automations/engine';
import { automationActionSchema } from '@shared/schemas/finance';

describe('Core Fase 7 — Cálculos Financeiros em Centavos & Motor de Automações', () => {
  it('distribui centavos exatos pelas parcelas sem perder restos e calcula datas mensais', () => {
    const specs = splitAmountIntoInstallments(10_000, 3, '2026-01-31');
    expect(specs).toEqual([
      { installmentNumber: 1, dueDate: '2026-01-31', amountCents: 3334 },
      { installmentNumber: 2, dueDate: '2026-02-28', amountCents: 3333 },
      { installmentNumber: 3, dueDate: '2026-03-31', amountCents: 3333 },
    ]);
    const totalSum = specs.reduce((acc, s) => acc + s.amountCents, 0);
    expect(totalSum).toBe(10_000);

    expect(computeInstallmentStatus(3334, 0, '2026-01-10', '2026-01-15')).toBe('overdue');
    expect(computeInstallmentStatus(3334, 1000, '2026-02-10', '2026-01-15')).toBe('partial');
    expect(computeInstallmentStatus(3334, 3334, '2026-01-10', '2026-01-15')).toBe('paid');
    expect(formatCentsBrl(150_050)).toContain('1.500,50');
  });

  it('gera CSV com BOM UTF-8 e separador ponto-e-vírgula compatível com Excel BR', () => {
    const csv = buildCsvBuffer(
      ['Cliente', 'Descrição', 'Valor'],
      [['Antônio Duailibe', 'Honorários; Parcela 1', 'R$ 1.000,00']],
    ).toString('utf8');
    expect(csv.startsWith('\uFEFFCliente;Descrição;Valor')).toBe(true);
    expect(csv).toContain('"Honorários; Parcela 1"');
  });

  it('avalia condições de automação, renderiza templates e bloqueia ações externas via Zod', () => {
    expect(
      evaluateAutomationConditions(
        [
          { field: 'legalAreaCode', operator: 'eq', value: 'previdenciario' },
          { field: 'amountCents', operator: 'gte', value: 100_000 },
        ],
        { legalAreaCode: 'previdenciario', amountCents: 150_000 },
      ),
    ).toBe(true);

    expect(
      evaluateAutomationConditions(
        [{ field: 'legalAreaCode', operator: 'eq', value: 'previdenciario' }],
        { legalAreaCode: 'consumidor' },
      ),
    ).toBe(false);

    const text = renderActionTemplate('Conferir {{title}} de {{clientName}}', {
      title: 'Aposentadoria',
      clientName: 'Antônio Duailibe',
    });
    expect(text).toBe('Conferir Aposentadoria de Antônio Duailibe');

    const k1 = buildIdempotencyKey('rule-1', 'case.created', 'case-99', false);
    const k2 = buildIdempotencyKey('rule-1', 'case.created', 'case-99', false);
    expect(k1).toBe(k2);

    const parsedUnsafe = automationActionSchema.safeParse({
      type: 'send_whatsapp_auto',
      title: 'Enviar',
      body: 'Msg',
    });
    expect(parsedUnsafe.success).toBe(false);
  });
});
