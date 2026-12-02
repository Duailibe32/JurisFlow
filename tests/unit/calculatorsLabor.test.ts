/**
 * Calculadora trabalhista — casos de referência calculados à mão (pessoas e valores fictícios).
 *
 * Caso 1 — sem justa causa, aviso indenizado. Admissão 01/03/2022, desligamento 20/08/2024, salário R$ 3.000,00.
 *   2 anos completos → aviso 30 + 6 = 36 dias; projeção até 25/09/2024.
 *   Saldo: 20 × 100,00 = 2.000,00 | Aviso: 36 × 100,00 = 3.600,00
 *   13º/2024: jan–ago + set (25 dias ≥ 15) = 9/12 → 2.250,00
 *   Férias prop.: período desde 01/03/2024 até 25/09/2024 = 6 meses + 25 dias → 7/12 → 1.750,00; 1/3 = 583,33
 *   Verbas = 8.183,33 | FGTS 8% × (2.000 + 3.600 + 2.250) = 628,00 | multa 40% × (10.000,00 + 628,00) = 4.251,20
 *
 * Caso 2 — justa causa. Admissão 10/01/2023, desligamento 15/05/2024, salário R$ 2.000,00, 1 período vencido.
 *   Saldo 15 dias = 1.000,00; férias vencidas 2.000,00 + 1/3 666,67; sem 13º/férias proporcionais; FGTS 80,00; sem multa.
 *
 * Caso 3 — pedido de demissão sem cumprir aviso. Admissão 05/02/2024, desligamento 31/07/2024, salário R$ 1.800,00.
 *   Saldo 30 dias = 1.800,00; desconto do aviso −1.800,00; 13º 6/12 = 900,00; férias 6/12 = 900,00 + 300,00.
 *
 * Caso 4 — acordo (art. 484-A). Admissão 01/06/2020, desligamento 30/06/2024, salário R$ 4.000,00.
 *   4 anos → 42 dias; metade indenizada = 21 dias = 2.800,00; projeção 42 dias → 11/08/2024.
 *   13º: jan–jul (ago só 11 dias) = 7/12 = 2.333,33; férias 2/12 = 666,67 + 222,22.
 *   FGTS 8% × (4.000 + 2.800 + 2.333,33) = 730,67; multa 20% × (20.000,00 + 730,67) = 4.146,13.
 *
 * Caso 5 — horas extras em 05/2024 (salário mínimo sintético R$ 1.412,00): salário 2.200,00, divisor 220,
 *   10h a 50%, 2h a 100%, 7h noturnas, insalubridade 20%.
 *   insalubridade 282,40; hora = (2.200 + 282,40) / 220 = 11,283636
 *   HE50 = 169,25; HE100 = 45,13; noturno: 7 × 60/52,5 = 8h fictas × 11,283636 × 20% = 18,05
 *   05/2024: 26 úteis e 5 repousos (4 domingos + 1º de maio) → DSR = 232,43 / 26 × 5 = 44,70
 *   base de reflexos (desde 04/2023 inclui DSR) = 232,43 + 282,40 + 44,70 = 559,53
 *   13º = 46,63; férias + 1/3 = 62,17; FGTS = 8% × 606,16 = 48,49 + multa 40% 19,40 = 67,89; total do mês 668,33
 *
 * Caso 6 — correção (regime TST 2024): R$ 1.000,00 exigível em 06/2024, ajuizamento 15/07/2024, cálculo 10/11/2024.
 *   Índices sintéticos: IPCA-E 06/2024 0,5%; TR 06/2024 0,1%; SELIC 07 0,9%, 08 0,8%, 09 0,8%, 10 0,9%; IPCA 09 0,4%, 10 0,5%.
 *   pré-judicial: 1.000 × 1,005 = 1.005,00; juros TR 0,1% = 1,005
 *   SELIC 07–08: 1,7% → 1.022,085; desde 09/2024: × 1,004 × 1,005 = 1.031,3042; taxa legal (0,4 + 0,4)% = 8,2504
 *   corrigido 1.031,30; juros 1,005 + 8,2504 = 9,26
 */
import { describe, expect, it } from 'vitest';
import { calculateLabor, correctLaborAmount, noticeDaysFor, type LaborInput } from '@core/calculators/labor';
import { MissingIndexCollector } from '@core/calculators/indices';
import { syntheticIndexTable } from '../fixtures/calculatorIndices';

const emptyTable = syntheticIndexTable({});

function base(partial: Partial<LaborInput>): LaborInput {
  return {
    baseDate: '2024-12-01',
    admissionDate: '2022-03-01',
    terminationDate: '2024-08-20',
    monthlySalaryCents: 300000,
    includeRescission: true,
    terminationType: 'without_cause',
    noticeMode: 'indemnified',
    expiredVacationPeriods: 0,
    doubleVacationPeriods: 0,
    fgtsBalanceCents: 1000000,
    ...partial,
  };
}

function values(r: ReturnType<typeof calculateLabor>, sectionId: string): Record<string, number> {
  const section = r.sections.find((s) => s.id === sectionId)!;
  return Object.fromEntries(section.rows.map((row) => [String(row.description ?? row.item), Number(row.value)]));
}

describe('calculadora trabalhista — rescisão', () => {
  it('aviso prévio proporcional da Lei 12.506/2011', () => {
    expect(noticeDaysFor('2024-01-01', '2024-12-31')).toBe(30);
    expect(noticeDaysFor('2023-01-01', '2024-01-01')).toBe(33);
    expect(noticeDaysFor('1990-01-01', '2024-01-01')).toBe(90);
  });

  it('caso 1: sem justa causa com aviso indenizado', () => {
    const r = calculateLabor(base({}), emptyTable);
    const v = values(r, 'rescisao');
    expect(v['Saldo de salário']).toBe(200000);
    expect(v['Aviso prévio indenizado']).toBe(360000);
    expect(v['13º salário proporcional de 2024']).toBe(225000);
    expect(v['Férias proporcionais']).toBe(175000);
    expect(v['1/3 sobre férias proporcionais']).toBe(58333);
    const f = values(r, 'fgts');
    expect(f['Depósito de 8% sobre as verbas da rescisão']).toBe(62800);
    expect(f['Multa de 40%']).toBe(425120);
    expect(r.totals.find((t) => t.label === 'Verbas rescisórias')!.cents).toBe(1018333);
    expect(r.totals.find((t) => t.label === 'Total sem atualização')!.cents).toBe(1506253);
    expect(r.requiresLawyerReview).toBe(true);
  });

  it('caso 2: justa causa mantém só saldo e férias vencidas', () => {
    const r = calculateLabor(
      base({
        terminationType: 'just_cause',
        admissionDate: '2023-01-10',
        terminationDate: '2024-05-15',
        monthlySalaryCents: 200000,
        expiredVacationPeriods: 1,
      }),
      emptyTable,
    );
    const v = values(r, 'rescisao');
    expect(v).toEqual({ 'Saldo de salário': 100000, 'Férias vencidas': 200000, '1/3 sobre férias vencidas': 66667 });
    const f = values(r, 'fgts');
    expect(f['Depósito de 8% sobre as verbas da rescisão']).toBe(8000);
    expect(f['Multa de 0%']).toBe(0);
  });

  it('caso 3: pedido de demissão com aviso não cumprido', () => {
    const r = calculateLabor(
      base({
        terminationType: 'resignation',
        noticeMode: 'indemnified',
        admissionDate: '2024-02-05',
        terminationDate: '2024-07-31',
        monthlySalaryCents: 180000,
      }),
      emptyTable,
    );
    const v = values(r, 'rescisao');
    expect(v['Saldo de salário']).toBe(180000);
    expect(v['Desconto do aviso prévio não cumprido pelo empregado']).toBe(-180000);
    expect(v['13º salário proporcional de 2024']).toBe(90000);
    expect(v['Férias proporcionais']).toBe(90000);
    expect(v['1/3 sobre férias proporcionais']).toBe(30000);
    expect(r.totals.find((t) => t.label === 'Verbas rescisórias')!.cents).toBe(210000);
  });

  it('caso 4: acordo do art. 484-A', () => {
    const r = calculateLabor(
      base({
        terminationType: 'mutual_agreement',
        admissionDate: '2020-06-01',
        terminationDate: '2024-06-30',
        monthlySalaryCents: 400000,
        fgtsBalanceCents: 2000000,
      }),
      emptyTable,
    );
    const v = values(r, 'rescisao');
    expect(v['Aviso prévio indenizado pela metade']).toBe(280000);
    expect(v['13º salário proporcional de 2024']).toBe(233333);
    expect(v['Férias proporcionais']).toBe(66667);
    expect(v['1/3 sobre férias proporcionais']).toBe(22222);
    const f = values(r, 'fgts');
    expect(f['Depósito de 8% sobre as verbas da rescisão']).toBe(73067);
    expect(f['Multa de 20%']).toBe(414613);
  });

  it('estima o saldo do FGTS quando não informado e avisa', () => {
    const r = calculateLabor(base({ fgtsBalanceCents: null }), emptyTable);
    expect(r.warnings.join(' ')).toMatch(/Saldo do FGTS estimado/);
  });
});

describe('calculadora trabalhista — horas extras e correção', () => {
  it('caso 5: horas extras, noturno, insalubridade, DSR e reflexos', () => {
    const table = syntheticIndexTable({ SALARIO_MINIMO: { '2024-05': 1412 } });
    const r = calculateLabor(
      base({
        includeRescission: false,
        monthlySalaryCents: 220000,
        overtime: {
          months: [{ month: '2024-05', he50Hours: 10, he100Hours: 2, nightHours: 7 }],
          divisor: 220,
          unhealthyGrade: 20,
          hazardous: false,
          fgtsFinePercent: 40,
          reflectOnNotice: false,
        },
      }),
      table,
    );
    const row = r.sections.find((s) => s.id === 'horas-extras')!.rows[0]!;
    expect(row).toMatchObject({
      unhealthy: 28240,
      he50: 16925,
      he100: 4513,
      night: 1805,
      days: '26/5',
      dsr: 4470,
      r13: 4663,
      rVac: 6217,
      fgts: 6789,
      total: 66833,
    });
  });

  it('caso 6: correção pelo regime do TST (ADC 58 + Lei 14.905/2024)', () => {
    const table = syntheticIndexTable({
      IPCA_E: { '2024-06': 0.5 },
      TR: { '2024-06': 0.1 },
      SELIC: { '2024-07': 0.9, '2024-08': 0.8, '2024-09': 0.8, '2024-10': 0.9 },
      IPCA: { '2024-09': 0.4, '2024-10': 0.5 },
    });
    const r = correctLaborAmount(
      100000,
      '2024-06',
      { enabled: true, filingDate: '2024-07-15', regime: 'tst_2024', preJudicialTrInterest: true },
      '2024-11',
      table,
      new MissingIndexCollector(),
    );
    expect(r.corrected).toBe(103130);
    expect(r.interest).toBe(926);
    expect(r.detail).toMatchObject({ fIpcae: 1.005, trPercent: 0.1, selicPercent: 1.7, legalPercent: 0.8 });
  });

  it('regime ADC 58 original aplica SELIC até a data do cálculo', () => {
    const table = syntheticIndexTable({
      IPCA_E: { '2024-06': 0.5 },
      SELIC: { '2024-07': 0.9, '2024-08': 0.8, '2024-09': 0.8, '2024-10': 0.9 },
    });
    const r = correctLaborAmount(
      100000,
      '2024-06',
      { enabled: true, filingDate: '2024-07-15', regime: 'adc58', preJudicialTrInterest: false },
      '2024-11',
      table,
      new MissingIndexCollector(),
    );
    // 1.005,00 × (1 + 3,4%) = 1.039,17
    expect(r.corrected).toBe(103917);
    expect(r.interest).toBe(0);
  });
});
