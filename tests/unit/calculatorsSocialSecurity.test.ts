/**
 * Calculadora previdenciária — casos de referência calculados à mão (segurados fictícios).
 *
 * Caso A — homem; P1 comum 01/01/2000–31/12/2000 (366 dias); P2 especial 25 anos 01/07/2000–30/06/2001 (365 dias).
 *   Concomitância jul–dez/2000 (184 dias) fica com P2 (fator 1,4 > 1).
 *   P1: 366 − 184 = 182 dias; P2: 365 × 1,4 = 511 dias; total 693 dias = 1 ano, 10 meses e 28 dias.
 *   Carência estimada: 01/2000 a 06/2001 = 18 competências.
 *
 * Caso B — homem nascido em 10/03/1960; período comum 01/01/1985–01/01/2025; DER 01/01/2025.
 *   Tempo: 40 × 365 + 10 dias bissextos + 1 = 14.611 dias (40 anos completos); idade 64 + 297/365.
 *   Pontos 2025 (exige 102): 64,81 + 40,03 = 104,84 → cumpre; coeficiente 60% + 2% × 20 = 100%.
 *   Idade progressiva 2025 (exige 64): cumpre. Pedágio 100%: 60 anos e tempo suficiente → cumpre, 100%.
 *   Pedágio 50%: tinha mais de 33 anos em 13/11/2019 → cumpre (fator depende da expectativa de sobrevida).
 *   Transição por idade e regra permanente: 65 anos em 10/03/2025.
 *   Salários (INPC sintético 10/2024 = 1%, 11/2024 = 1%, 12/2024 = 0%): 3 × R$ 3.000,00
 *     corrigidos: 3.060,30; 3.030,00; 3.000,00 → média R$ 3.030,10 = RMI (coeficiente 100%).
 *
 * Fator previdenciário — homem, 35 anos de contribuição, 60 anos, sobrevida 21,5:
 *   (35 × 0,31 / 21,5) × (1 + (60 + 10,85) / 100) = 0,504651 × 1,7085 = 0,8622.
 *
 * Caso C — atrasados: RMI R$ 2.000,00; DIB 16/11/2023; parcelas até 29/02/2024; citação 10/01/2024; cálculo 10/04/2024.
 *   SELIC sintética 1% ao mês de 12/2023 a 03/2024; INPC 11/2023 e 12/2023 = 0,5% → reajuste 2024 = 1,0025% → 1,00%.
 *   11/2023: 15 dias = 1.000,00 × (1 + 4%) = 1.040,00
 *   12/2023: 2.000,00 × 1,03 = 2.060,00; abono 2023 (2/12) = 333,33 × 1,03 = 343,33
 *   01/2024: 2.020,00 × 1,02 = 2.060,40; 02/2024: 2.020,00 × 1,01 = 2.040,20; abono 2024 (2/12) = 336,67 × 1,01 = 340,04
 *   Total original 7.710,00; total atualizado 7.883,97.
 */
import { describe, expect, it } from 'vitest';
import {
  annualAdjustmentPercent,
  calculateSocialSecurity,
  computeContributionTime,
  formatYmd,
  inssCeilingCents,
  socialSecurityFactor,
} from '@core/calculators/socialSecurity';
import { createDefaultIndexTable } from '@core/calculators/indices';
import { syntheticIndexTable } from '../fixtures/calculatorIndices';

describe('calculadora previdenciária — tempo de contribuição', () => {
  it('caso A: concomitância e conversão de tempo especial', () => {
    const t = computeContributionTime(
      [
        { description: 'Empresa Alfa (fictícia)', start: '2000-01-01', end: '2000-12-31', type: 'common' },
        { description: 'Metalúrgica Beta (fictícia)', start: '2000-07-01', end: '2001-06-30', type: 'special25' },
      ],
      'M',
      '2024-01-01',
    );
    expect(t.perPeriod[0]).toMatchObject({ rawDays: 366, countedDays: 182, concurrentDays: 184, convertedDays: 182 });
    expect(t.perPeriod[1]).toMatchObject({ rawDays: 365, countedDays: 365, convertedDays: 511 });
    expect(t.totalDays).toBeCloseTo(693, 6);
    expect(formatYmd(t.totalDays)).toBe('1 ano(s), 10 mês(es) e 28 dia(s)');
    expect(t.graceMonths).toBe(18);
  });

  it('não converte tempo especial posterior a 13/11/2019', () => {
    const t = computeContributionTime(
      [{ description: 'Especial', start: '2019-11-01', end: '2019-11-30', type: 'special25' }],
      'M',
      '2024-01-01',
    );
    // 13 dias × 1,4 + 17 dias × 1
    expect(t.totalDays).toBeCloseTo(13 * 1.4 + 17, 6);
  });

  it('fator previdenciário e teto do INSS', () => {
    expect(socialSecurityFactor('M', 35 * 365, 60, 21.5)).toBe(0.8622);
    expect(inssCeilingCents('2026-05-10').cents).toBe(847555);
    expect(inssCeilingCents('2025-12-31').cents).toBe(815741);
  });

  it('reajuste pro rata reproduz a Portaria Interministerial MPS/MF 6/2025 com o INPC oficial', () => {
    const real = createDefaultIndexTable();
    expect(annualAdjustmentPercent(real, '2023-05', 2024)).toBe(4.77);
    expect(annualAdjustmentPercent(real, '2024-02', 2024)).toBe(4.17);
    expect(annualAdjustmentPercent(real, '2024-03', 2024)).toBe(3.34);
    expect(annualAdjustmentPercent(real, '2024-04', 2024)).toBe(3.14);
  });
});

describe('calculadora previdenciária — regras e RMI', () => {
  it('caso B: regras de transição da EC 103/2019 e RMI pela média', () => {
    const table = syntheticIndexTable({
      INPC: { '2024-10': 1, '2024-11': 1, '2024-12': 0 },
      SALARIO_MINIMO: { '2025-01': 1518 },
    });
    const r = calculateSocialSecurity(
      {
        sex: 'M',
        birthDate: '1960-03-10',
        derDate: '2025-01-01',
        baseDate: '2025-01-01',
        periods: [{ description: 'Comércio Gama (fictício)', start: '1985-01-01', end: '2025-01-01', type: 'common' }],
        salaries: [
          { month: '2024-10', cents: 300000 },
          { month: '2024-11', cents: 300000 },
          { month: '2024-12', cents: 300000 },
        ],
      },
      table,
    );
    const rules = Object.fromEntries(r.sections.find((s) => s.id === 'regras')!.rows.map((row) => [String(row.label), row]));
    expect(rules['Transição por pontos']).toMatchObject({ status: 'Cumpre', coefficient: 1, rmi: 303010, date: '2025-01-01' });
    expect(rules['Transição por idade mínima progressiva']).toMatchObject({ status: 'Cumpre', rmi: 303010 });
    expect(rules['Transição com pedágio de 100%']).toMatchObject({ status: 'Cumpre', coefficient: 1 });
    expect(rules['Transição com pedágio de 50%']).toMatchObject({ status: 'Cumpre', coefficient: null, rmi: null });
    expect(rules['Transição da aposentadoria por idade']).toMatchObject({ status: 'Não cumpre', date: '2025-03-10' });
    expect(rules['Regra permanente (aposentadoria programada)']).toMatchObject({ status: 'Não cumpre', date: '2025-03-10' });
    const salaries = r.sections.find((s) => s.id === 'salarios')!;
    expect(salaries.rows.map((x) => x.corrected)).toEqual([306030, 303000, 300000]);
    expect(salaries.totalRow!.corrected).toBe(303010);
    expect(r.totals[0]).toMatchObject({ label: 'Maior RMI na DER (Transição por pontos)', cents: 303010 });
    expect(r.requiresLawyerReview).toBe(true);
  });

  it('segurado filiado depois de 13/11/2019 só tem a regra permanente', () => {
    const r = calculateSocialSecurity(
      {
        sex: 'F',
        birthDate: '1990-01-01',
        derDate: '2025-01-01',
        baseDate: '2025-01-01',
        periods: [{ description: 'Primeiro emprego', start: '2020-01-01', end: '2024-12-31', type: 'common' }],
        salaries: [],
      },
      syntheticIndexTable({}),
    );
    const rows = r.sections.find((s) => s.id === 'regras')!.rows;
    expect(rows.filter((x) => x.note === 'Exige filiação até 13/11/2019.')).toHaveLength(5);
  });

  it('caso C: atrasados com reajuste, abono, piso e SELIC (EC 113/2021)', () => {
    const table = syntheticIndexTable({
      INPC: { '2023-11': 0.5, '2023-12': 0.5 },
      SELIC: { '2023-12': 1, '2024-01': 1, '2024-02': 1, '2024-03': 1 },
      SALARIO_MINIMO: { '2023-11': 1320, '2023-12': 1320, '2024-01': 1412, '2024-02': 1412 },
    });
    const r = calculateSocialSecurity(
      {
        sex: 'F',
        birthDate: '1960-01-01',
        derDate: '2023-11-16',
        baseDate: '2024-04-10',
        periods: [{ description: 'Período', start: '1990-01-01', end: '2023-11-15', type: 'common' }],
        salaries: [],
        arrears: { enabled: true, dib: '2023-11-16', endDate: '2024-02-29', citationDate: '2024-01-10', rmiCents: 200000 },
      },
      table,
    );
    const rows = r.sections.find((s) => s.id === 'atrasados')!.rows;
    expect(rows.map((x) => [x.label, x.due, x.total])).toEqual([
      ['Benefício (15 dia(s))', 100000, 104000],
      ['Benefício', 200000, 206000],
      ['Abono anual 2023 (2/12)', 33333, 34333],
      ['Benefício', 202000, 206040],
      ['Benefício', 202000, 204020],
      ['Abono anual 2024 (2/12)', 33667, 34004],
    ]);
    expect(r.totals.find((t) => t.label === 'Atrasados — valor original')!.cents).toBe(771000);
    expect(r.totals.find((t) => t.label === 'Total dos atrasados')!.cents).toBe(788397);
  });
});
