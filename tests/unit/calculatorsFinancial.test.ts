/**
 * Calculadora financeira — casos de referência calculados à mão (dados sintéticos).
 *
 * Tabela sintética: IPCA 01/2024 = 1%, 02/2024 = 2%, 03/2024 = 0,5%.
 *
 * Caso A — parcela de R$ 1.000,00 vencida em 10/01/2024, cálculo em 10/04/2024:
 *   fator = 1,01 × 1,02 × 1,005 = 1,035351 → corrigido R$ 1.035,35
 *   juros simples 1% a.m. pro rata: 91 dias / 30 = 3,0333… meses → 3,0333…% × 1.035,35 = 31,4056 → R$ 31,41
 *   multa 2% × 1.035,35 = 20,707 → R$ 20,71; subtotal = 1.087,47
 *   honorários 10% = 108,747 → R$ 108,75; débito = 1.196,22
 *   art. 523: multa 10% = 119,622 → R$ 119,62 e honorários 10% = R$ 119,62; total = R$ 1.435,46
 *
 * Caso B — Price, R$ 1.000,00, 1% a.m., 3 parcelas:
 *   PMT = 1000 × 0,01 / (1 − 1,01^−3) = 340,0221 → R$ 340,02
 *   1ª: juros 10,00, amortização 330,02, saldo 669,98
 *   2ª: juros 6,6998 → 6,70, amortização 333,32, saldo 336,66
 *   3ª: juros 3,3666 → 3,37, amortização 336,66, prestação 340,03; total pago 1.020,07
 *
 * Caso C — SAC, R$ 1.200,00, 1% a.m., 3 parcelas: amortização 400,00; juros 12,00 / 8,00 / 4,00.
 */
import { describe, expect, it } from 'vitest';
import { calculateFinancial } from '@core/calculators/financial';
import { createDefaultIndexTable } from '@core/calculators/indices';
import { syntheticIndexTable } from '../fixtures/calculatorIndices';

const table = syntheticIndexTable({ IPCA: { '2024-01': 1, '2024-02': 2, '2024-03': 0.5 } });

describe('calculadora financeira', () => {
  it('caso A: atualização por IPCA, juros simples, multa, honorários e art. 523', () => {
    const r = calculateFinancial(
      {
        mode: 'update',
        baseDate: '2024-04-10',
        index: 'IPCA',
        installments: [{ description: 'Nota promissória', dueDate: '2024-01-10', amountCents: 100000 }],
        interest: { type: 'simple', monthlyRatePercent: 1, startRule: 'due_date' },
        finePercent: 2,
        feesPercent: 10,
        art523: true,
      },
      table,
    );
    const row = r.sections[0]!.rows[0]!;
    expect(row.factor).toBeCloseTo(1.035351, 8);
    expect(row.corrected).toBe(103535);
    expect(row.interest).toBe(3141);
    const byLabel = Object.fromEntries(r.totals.map((t) => [t.label, t.cents]));
    expect(byLabel['Multa']).toBe(2071);
    expect(byLabel['Honorários']).toBe(10875);
    expect(byLabel['Acréscimos do art. 523 do CPC']).toBe(23924);
    expect(byLabel['Total devido']).toBe(143546);
    expect(r.requiresLawyerReview).toBe(true);
    expect(r.rules.some((rule) => rule.basis.includes('523'))).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it('avisa quando falta índice e considera variação zero', () => {
    const r = calculateFinancial(
      {
        mode: 'update',
        baseDate: '2024-06-01',
        index: 'IPCA',
        installments: [{ description: 'Parcela', dueDate: '2024-01-01', amountCents: 100000 }],
        interest: { type: 'none', monthlyRatePercent: 0, startRule: 'due_date' },
        finePercent: 0,
        feesPercent: 0,
        art523: false,
      },
      table,
    );
    expect(r.sections[0]!.rows[0]!.corrected).toBe(103535);
    expect(r.warnings.join(' ')).toMatch(/2 mês\(es\) sem índice/);
  });

  it('SELIC por soma simples das taxas e alerta contra juros em duplicidade', () => {
    const t = syntheticIndexTable({ SELIC: { '2024-01': 1, '2024-02': 1 } });
    const r = calculateFinancial(
      {
        mode: 'update',
        baseDate: '2024-03-15',
        index: 'SELIC',
        installments: [{ description: 'Débito', dueDate: '2024-01-15', amountCents: 100000 }],
        interest: { type: 'simple', monthlyRatePercent: 1, startRule: 'due_date' },
        finePercent: 0,
        feesPercent: 0,
        art523: false,
      },
      t,
    );
    expect(r.sections[0]!.rows[0]!.corrected).toBe(102000);
    expect(r.warnings.join(' ')).toMatch(/duplicidade/);
  });

  it('caso B: Tabela Price', () => {
    const r = calculateFinancial(
      {
        mode: 'amortization',
        system: 'price',
        principalCents: 100000,
        monthlyRatePercent: 1,
        installments: 3,
        firstDueDate: '2025-01-31',
      },
      table,
    );
    const rows = r.sections[0]!.rows;
    expect(rows.map((x) => x.payment)).toEqual([34002, 34002, 34003]);
    expect(rows.map((x) => x.interest)).toEqual([1000, 670, 337]);
    expect(rows.map((x) => x.dueDate)).toEqual(['2025-01-31', '2025-02-28', '2025-03-31']);
    expect(rows[2]!.closing).toBe(0);
    expect(r.totals.at(-1)!.cents).toBe(102007);
  });

  it('caso C: SAC', () => {
    const r = calculateFinancial(
      {
        mode: 'amortization',
        system: 'sac',
        principalCents: 120000,
        monthlyRatePercent: 1,
        installments: 3,
        firstDueDate: '2025-01-10',
      },
      table,
    );
    const rows = r.sections[0]!.rows;
    expect(rows.map((x) => x.amortization)).toEqual([40000, 40000, 40000]);
    expect(rows.map((x) => x.interest)).toEqual([1200, 800, 400]);
  });

  it('tabela embutida do Banco Central reproduz acumulados anuais oficiais', () => {
    const real = createDefaultIndexTable();
    // IPCA 2023 = 4,62% e INPC 2024 = 4,77% (IBGE).
    expect((real.compoundFactor('IPCA', '2023-01', '2024-01') - 1) * 100).toBeCloseTo(4.62, 2);
    expect((real.compoundFactor('INPC', '2024-01', '2025-01') - 1) * 100).toBeCloseTo(4.77, 2);
    expect(real.minimumWageCents('2025-03')).toBe(151800);
  });
});
