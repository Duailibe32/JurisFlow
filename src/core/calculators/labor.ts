import {
  addDays,
  addMonths,
  addMonthsIso,
  completedYears,
  daysInMonth,
  formatBrl,
  formatDateBr,
  formatMonthBr,
  monthFromIndex,
  monthIndex,
  monthOf,
  pad2,
  parseIsoDate,
  roundCents,
  roundFactor,
  toDayNumber,
  workAndRestDays,
  type MonthKey,
} from './common';
import { MissingIndexCollector, type IndexTable } from './indices';
import {
  CalculationInputError,
  type AppliedRule,
  type CalculationResult,
  type CalculationTotal,
  type IndexUsage,
  type MemorySection,
} from './types';

export type TerminationType = 'without_cause' | 'resignation' | 'just_cause' | 'mutual_agreement' | 'fixed_term_end';

export const TERMINATION_LABELS: Record<TerminationType, string> = {
  without_cause: 'Dispensa sem justa causa',
  resignation: 'Pedido de demissão',
  just_cause: 'Dispensa por justa causa',
  mutual_agreement: 'Acordo entre as partes (CLT, art. 484-A)',
  fixed_term_end: 'Término de contrato por prazo determinado',
};

export interface OvertimeMonth {
  month: MonthKey;
  /** Salário-base da competência; se ausente, usa o salário do contrato. */
  salaryCents?: number;
  he50Hours: number;
  he100Hours: number;
  /** Horas noturnas de relógio (22h às 5h). */
  nightHours: number;
}

export interface OvertimeInput {
  months: OvertimeMonth[];
  divisor: number;
  unhealthyGrade: 0 | 10 | 20 | 40;
  hazardous: boolean;
  /** Multa sobre o FGTS dos reflexos (40% sem justa causa, 20% acordo, 0 nos demais). */
  fgtsFinePercent: 0 | 20 | 40;
  /** Integrar a média das parcelas variáveis no aviso prévio indenizado. */
  reflectOnNotice: boolean;
}

export type LaborCorrectionRegime = 'tst_2024' | 'adc58';

export interface LaborCorrectionInput {
  enabled: boolean;
  filingDate: string;
  regime: LaborCorrectionRegime;
  /** Juros de mora pela TR na fase pré-judicial (Lei 8.177/91, art. 39, caput). */
  preJudicialTrInterest: boolean;
}

export interface LaborInput {
  title?: string;
  baseDate: string;
  admissionDate: string;
  terminationDate: string;
  monthlySalaryCents: number;
  averageVariableCents?: number;
  includeRescission: boolean;
  terminationType: TerminationType;
  /** Sem justa causa/acordo: 'indemnified' ou 'worked'. Pedido de demissão: 'worked', 'waived' ou 'indemnified' (não cumprido, descontado). */
  noticeMode: 'indemnified' | 'worked' | 'waived';
  expiredVacationPeriods: number;
  doubleVacationPeriods: number;
  thirteenthAdvancePaidCents?: number;
  /** Saldo do FGTS para fins rescisórios; null = estimativa pelo salário. */
  fgtsBalanceCents?: number | null;
  overtime?: OvertimeInput | null;
  correction?: LaborCorrectionInput | null;
}

interface Verba {
  description: string;
  basis: string;
  quantity: string;
  cents: number;
  fgts: boolean;
}

/** Meses completos de `start` até `endExclusive` e dias restantes. */
function monthsAndDays(start: string, endExclusive: string): { months: number; days: number } {
  const a = parseIsoDate(start);
  const b = parseIsoDate(endExclusive);
  let months = (b.y - a.y) * 12 + (b.m - a.m);
  if (b.d < a.d) months -= 1;
  months = Math.max(0, months);
  const anchor = addMonthsIso(start, months);
  const days = Math.max(0, toDayNumber(endExclusive) - toDayNumber(anchor));
  return { months, days };
}

/** Avos de 13º no ano: meses com 15 dias ou mais trabalhados (Lei 4.090/62, art. 1º, § 2º). */
function thirteenthAvos(start: string, end: string, year: number): number {
  let avos = 0;
  for (let m = 1; m <= 12; m += 1) {
    const first = `${year}-${pad2(m)}-01`;
    const last = `${year}-${pad2(m)}-${pad2(daysInMonth(year, m))}`;
    const from = toDayNumber(start) > toDayNumber(first) ? start : first;
    const to = toDayNumber(end) < toDayNumber(last) ? end : last;
    const days = toDayNumber(to) - toDayNumber(from) + 1;
    if (days >= 15) avos += 1;
  }
  return avos;
}

export function noticeDaysFor(admissionDate: string, terminationDate: string): number {
  return Math.min(90, 30 + 3 * completedYears(admissionDate, terminationDate));
}

function validate(input: LaborInput): void {
  if (toDayNumber(input.terminationDate) < toDayNumber(input.admissionDate)) {
    throw new CalculationInputError('A data de desligamento é anterior à admissão.');
  }
  if (!Number.isInteger(input.monthlySalaryCents) || input.monthlySalaryCents <= 0) {
    throw new CalculationInputError('Informe o salário mensal.');
  }
  if (input.expiredVacationPeriods < 0 || input.doubleVacationPeriods < 0) {
    throw new CalculationInputError('Quantidade de férias vencidas inválida.');
  }
}

interface RescissionOutcome {
  verbas: Verba[];
  noticeDays: number;
  projectedEnd: string;
  fgtsDeposit: number;
  fgtsFine: number;
  fgtsFinePercent: number;
  rules: AppliedRule[];
  warnings: string[];
  indemnifiedNoticeDays: number;
}

function computeRescission(input: LaborInput): RescissionOutcome {
  const type = input.terminationType;
  const salary = input.monthlySalaryCents;
  const remuneration = salary + (input.averageVariableCents ?? 0);
  const daily = remuneration / 30;
  const noticeDays = noticeDaysFor(input.admissionDate, input.terminationDate);
  const years = completedYears(input.admissionDate, input.terminationDate);
  const verbas: Verba[] = [];
  const rules: AppliedRule[] = [];
  const warnings: string[] = [];

  // Saldo de salário
  const term = parseIsoDate(input.terminationDate);
  const workedDays = Math.min(30, term.d);
  verbas.push({
    description: 'Saldo de salário',
    basis: `${formatBrl(salary)} ÷ 30 × dias`,
    quantity: `${workedDays} dia(s)`,
    cents: roundCents((salary / 30) * workedDays),
    fgts: true,
  });

  // Aviso prévio
  let projectionDays = 0;
  let indemnifiedNoticeDays = 0;
  if (type === 'without_cause') {
    if (input.noticeMode === 'worked') {
      indemnifiedNoticeDays = noticeDays - 30;
      projectionDays = indemnifiedNoticeDays;
      if (indemnifiedNoticeDays > 0) {
        verbas.push({
          description: 'Aviso prévio indenizado — dias proporcionais além dos 30 trabalhados',
          basis: `Lei 12.506/2011 — ${years} ano(s) completo(s)`,
          quantity: `${indemnifiedNoticeDays} dia(s)`,
          cents: roundCents(daily * indemnifiedNoticeDays),
          fgts: true,
        });
      }
    } else {
      indemnifiedNoticeDays = noticeDays;
      projectionDays = noticeDays;
      verbas.push({
        description: 'Aviso prévio indenizado',
        basis: `30 dias + 3 por ano completo (Lei 12.506/2011) — ${years} ano(s)`,
        quantity: `${noticeDays} dia(s)`,
        cents: roundCents(daily * noticeDays),
        fgts: true,
      });
    }
  } else if (type === 'mutual_agreement') {
    if (input.noticeMode === 'worked') {
      projectionDays = 0;
    } else {
      indemnifiedNoticeDays = noticeDays / 2;
      projectionDays = noticeDays;
      verbas.push({
        description: 'Aviso prévio indenizado pela metade',
        basis: `CLT, art. 484-A, I, "a" — metade de ${noticeDays} dias`,
        quantity: `${noticeDays / 2} dia(s)`,
        cents: roundCents(daily * (noticeDays / 2)),
        fgts: true,
      });
      rules.push({
        basis: 'CLT, art. 487, § 1º',
        text: `No acordo, a projeção do aviso considerou os ${noticeDays} dias integrais. Há entendimento de que a projeção seria só pela metade; confira.`,
      });
    }
  } else if (type === 'resignation' && input.noticeMode === 'indemnified') {
    verbas.push({
      description: 'Desconto do aviso prévio não cumprido pelo empregado',
      basis: 'CLT, art. 487, § 2º — limitado a 30 dias',
      quantity: '30 dia(s)',
      cents: -roundCents(salary),
      fgts: false,
    });
  }

  const projectedEnd = projectionDays > 0 ? addDays(input.terminationDate, Math.ceil(projectionDays)) : input.terminationDate;
  if (projectionDays > 0) {
    rules.push({
      basis: 'CLT, art. 487, § 1º; OJ 82 da SDI-1 do TST',
      text: `O aviso indenizado integra o tempo de serviço: data projetada ${formatDateBr(projectedEnd)}, usada para 13º e férias proporcionais.`,
    });
  }

  // 13º proporcional (por ano civil atingido pela projeção)
  if (type !== 'just_cause') {
    const startYear = term.y;
    const endYear = parseIsoDate(projectedEnd).y;
    for (let y = startYear; y <= endYear; y += 1) {
      const start = toDayNumber(input.admissionDate) > toDayNumber(`${y}-01-01`) ? input.admissionDate : `${y}-01-01`;
      const avos = thirteenthAvos(start, projectedEnd, y);
      if (avos <= 0) continue;
      let value = roundCents((remuneration / 12) * avos);
      const isFirst = y === startYear;
      const advance = isFirst ? input.thirteenthAdvancePaidCents ?? 0 : 0;
      value -= advance;
      verbas.push({
        description: `13º salário proporcional de ${y}`,
        basis: `Lei 4.090/62${advance ? ` — descontado adiantamento de ${formatBrl(advance)}` : ''}`,
        quantity: `${avos}/12`,
        cents: value,
        fgts: true,
      });
    }
  } else {
    rules.push({ basis: 'Lei 4.090/62, art. 3º', text: 'Na justa causa não há 13º proporcional.' });
  }

  // Férias vencidas
  if (input.expiredVacationPeriods > 0) {
    const base = remuneration * input.expiredVacationPeriods;
    verbas.push({
      description: 'Férias vencidas',
      basis: 'CLT, arts. 146 e 129',
      quantity: `${input.expiredVacationPeriods} período(s)`,
      cents: roundCents(base),
      fgts: false,
    });
    verbas.push({ description: '1/3 sobre férias vencidas', basis: 'CF, art. 7º, XVII', quantity: '1/3', cents: roundCents(base / 3), fgts: false });
  }
  if (input.doubleVacationPeriods > 0) {
    const base = remuneration * 2 * input.doubleVacationPeriods;
    verbas.push({
      description: 'Férias vencidas em dobro',
      basis: 'CLT, art. 137 — concedidas fora do prazo',
      quantity: `${input.doubleVacationPeriods} período(s) × 2`,
      cents: roundCents(base),
      fgts: false,
    });
    verbas.push({ description: '1/3 sobre férias em dobro', basis: 'CF, art. 7º, XVII', quantity: '1/3', cents: roundCents(base / 3), fgts: false });
  }

  // Férias proporcionais
  if (type !== 'just_cause') {
    const yearsToProjection = completedYears(input.admissionDate, projectedEnd);
    const anniversary = addMonthsIso(input.admissionDate, yearsToProjection * 12);
    const { months, days } = monthsAndDays(anniversary, addDays(projectedEnd, 1));
    const avos = Math.min(12, months + (days >= 15 ? 1 : 0));
    if (avos > 0) {
      const value = roundCents((remuneration / 12) * avos);
      verbas.push({
        description: 'Férias proporcionais',
        basis: `CLT, art. 146, par. único — período aquisitivo desde ${formatDateBr(anniversary)}`,
        quantity: `${avos}/12`,
        cents: value,
        fgts: false,
      });
      verbas.push({ description: '1/3 sobre férias proporcionais', basis: 'CF, art. 7º, XVII', quantity: '1/3', cents: roundCents(value / 3), fgts: false });
    }
    if (type === 'resignation') {
      rules.push({ basis: 'Súmulas 171 e 261 do TST', text: 'No pedido de demissão são devidas férias proporcionais + 1/3, mesmo com menos de um ano.' });
    }
  } else {
    rules.push({ basis: 'CLT, art. 146, par. único; Súmula 171 do TST', text: 'Na justa causa não há férias proporcionais; as vencidas continuam devidas.' });
  }

  // FGTS
  const fgtsBase = verbas.filter((v) => v.fgts && v.cents > 0).reduce((s, v) => s + v.cents, 0);
  const fgtsDeposit = roundCents(fgtsBase * 0.08);
  const fgtsFinePercent = type === 'without_cause' ? 40 : type === 'mutual_agreement' ? 20 : 0;
  let balance = input.fgtsBalanceCents ?? null;
  if (balance === null || balance === undefined) {
    const { months } = monthsAndDays(input.admissionDate, addDays(input.terminationDate, 1));
    balance = roundCents(salary * 0.08 * months * (13 / 12));
    if (fgtsFinePercent > 0) {
      warnings.push(
        `Saldo do FGTS estimado em ${formatBrl(balance)} (8% do salário atual × ${months} mês(es) × 13/12, sem rendimentos). Use o extrato da conta vinculada para o valor exato da multa.`,
      );
    }
  }
  const fgtsFine = roundCents(((balance + fgtsDeposit) * fgtsFinePercent) / 100);
  rules.push({
    basis: 'Lei 8.036/90, art. 15 e art. 18; Súmula 305 e OJ 195 da SDI-1 do TST',
    text: `FGTS de 8% sobre saldo de salário, aviso indenizado e 13º (não incide sobre férias indenizadas).${
      fgtsFinePercent ? ` Multa de ${fgtsFinePercent}% sobre o saldo para fins rescisórios mais os depósitos da rescisão.` : ' Sem multa rescisória nesta modalidade.'
    }`,
  });

  return { verbas, noticeDays, projectedEnd, fgtsDeposit, fgtsFine, fgtsFinePercent, rules, warnings, indemnifiedNoticeDays };
}

interface OvertimeOutcome {
  rows: MemorySection['rows'];
  /** Valores mensais devidos (para correção): competência → centavos (sem FGTS). */
  dues: Array<{ month: MonthKey; cents: number; fgtsCents: number }>;
  total: number;
  fgtsTotal: number;
  noticeReflex: number;
  rules: AppliedRule[];
  warnings: string[];
}

const DSR_REFLEX_FROM: MonthKey = '2023-04';

function computeOvertime(
  ot: OvertimeInput,
  contractSalary: number,
  table: IndexTable,
  missing: MissingIndexCollector,
  noticeDaysForReflex: number,
): OvertimeOutcome {
  if (ot.divisor <= 0) throw new CalculationInputError('O divisor de horas deve ser positivo.');
  const rows: MemorySection['rows'] = [];
  const dues: OvertimeOutcome['dues'] = [];
  let total = 0;
  let fgtsTotal = 0;
  const reflexBases: number[] = [];
  const sorted = [...ot.months].sort((a, b) => a.month.localeCompare(b.month));

  for (const m of sorted) {
    const salary = m.salaryCents ?? contractSalary;
    const unhealthy = ot.unhealthyGrade > 0 ? roundCents((table.minimumWageCents(m.month, missing) * ot.unhealthyGrade) / 100) : 0;
    const hazard = ot.hazardous ? roundCents(salary * 0.3) : 0;
    const hourly = (salary + unhealthy + hazard) / ot.divisor;
    const he50 = roundCents(m.he50Hours * hourly * 1.5);
    const he100 = roundCents(m.he100Hours * hourly * 2);
    const fictHours = (m.nightHours * 60) / 52.5;
    const night = roundCents(fictHours * hourly * 0.2);
    const { workDays, restDays } = workAndRestDays(m.month);
    const variable = he50 + he100 + night;
    const dsr = workDays > 0 ? roundCents((variable / workDays) * restDays) : 0;
    const reflexBase = variable + unhealthy + hazard + (monthIndex(m.month) >= monthIndex(DSR_REFLEX_FROM) ? dsr : 0);
    const r13 = roundCents(reflexBase / 12);
    const rVac = roundCents((reflexBase / 12) * (4 / 3));
    const fgts = roundCents((variable + dsr + unhealthy + hazard + r13) * 0.08);
    const fine = roundCents((fgts * ot.fgtsFinePercent) / 100);
    const monthTotal = variable + dsr + unhealthy + hazard + r13 + rVac;
    reflexBases.push(reflexBase);
    total += monthTotal;
    fgtsTotal += fgts + fine;
    dues.push({ month: m.month, cents: monthTotal, fgtsCents: fgts + fine });
    rows.push({
      month: m.month,
      salary,
      unhealthy,
      hazard,
      hourly: roundFactor(hourly / 100, 4),
      he50,
      he100,
      night,
      days: `${workDays}/${restDays}`,
      dsr,
      r13,
      rVac,
      fgts: fgts + fine,
      total: monthTotal,
    });
  }

  let noticeReflex = 0;
  if (ot.reflectOnNotice && noticeDaysForReflex > 0 && reflexBases.length > 0) {
    const last12 = reflexBases.slice(-12);
    const avg = last12.reduce((s, v) => s + v, 0) / last12.length;
    noticeReflex = roundCents((avg / 30) * noticeDaysForReflex);
    total += noticeReflex;
  }

  const rules: AppliedRule[] = [
    {
      basis: 'CF, art. 7º, XVI; CLT, art. 59',
      text: `Horas extras com adicional de 50% (dias úteis) e 100% (repousos e feriados) sobre o valor da hora: (salário + adicionais) ÷ ${ot.divisor}. Súmula 264 do TST; adicionais de insalubridade e periculosidade integram a base (Súmulas 139 e 132 do TST).`,
    },
    {
      basis: 'Lei 605/49, art. 7º; Súmula 172 do TST',
      text: 'DSR sobre parcelas variáveis = (valor do mês ÷ dias úteis) × domingos e feriados. Considerados apenas feriados nacionais; feriados estaduais e municipais devem ser conferidos.',
    },
    {
      basis: 'TST, IRR 10169-57.2013.5.05.0024 (Tema 9) e OJ 394 da SDI-1',
      text: `O DSR majorado pelas horas extras repercute em 13º, férias e aviso a partir de 20/03/2023 (aplicado desde a competência ${formatMonthBr(
        DSR_REFLEX_FROM,
      )}); antes disso, segue a redação original da OJ 394 (sem repercussão).`,
    },
    {
      basis: 'Reflexos',
      text: '13º = base ÷ 12; férias + 1/3 = base ÷ 12 × 4/3; FGTS de 8% sobre horas extras, DSR, adicionais e reflexo em 13º (não incide sobre férias indenizadas).',
    },
  ];
  if (sorted.some((m) => m.nightHours > 0)) {
    rules.push({
      basis: 'CLT, art. 73',
      text: 'Adicional noturno de 20% sobre a hora normal, com hora noturna reduzida de 52min30s (horas de relógio × 60 ÷ 52,5).',
    });
  }
  if (ot.unhealthyGrade > 0) {
    rules.push({
      basis: 'CLT, art. 192; Súmula Vinculante 4 do STF',
      text: `Insalubridade em grau de ${ot.unhealthyGrade}% sobre o salário mínimo vigente em cada competência (base mantida enquanto não houver lei ou norma coletiva em sentido diverso; confira a norma coletiva).`,
    });
  }
  if (ot.hazardous) {
    rules.push({ basis: 'CLT, art. 193, § 1º', text: 'Periculosidade de 30% sobre o salário-base, sem acréscimos de gratificações e prêmios.' });
  }
  if (noticeReflex > 0) {
    rules.push({
      basis: 'CLT, art. 487, § 5º; Súmula 347 do TST',
      text: `Reflexo no aviso prévio indenizado: média das últimas ${Math.min(12, reflexBases.length)} competências × ${noticeDaysForReflex} ÷ 30.`,
    });
  }
  const warnings: string[] = [];
  if (ot.unhealthyGrade > 0 && ot.hazardous) {
    warnings.push('Insalubridade e periculosidade foram somadas. A cumulação é vedada pelo TST (Tema 17 de IRR) salvo situações específicas; confira.');
  }
  return { rows, dues, total, fgtsTotal, noticeReflex, rules, warnings };
}

interface CorrectionOutcome {
  corrected: number;
  interest: number;
  detail: Record<string, number>;
}

const LAW_14905_FROM: MonthKey = '2024-09';

/**
 * Atualiza um valor trabalhista vencido em `dueMonth` até a data do cálculo.
 * Regime 'tst_2024' (TST, SDI-1, E-ED-RR-713-03.2010.5.04.0008, 17/10/2024, aplicando ADC 58 e Lei 14.905/2024):
 *  - até 29/08/2024, fase pré-judicial: IPCA-E + juros da TR (Lei 8.177/91, art. 39, caput);
 *  - até 29/08/2024, a partir do ajuizamento: SELIC (correção e juros);
 *  - a partir de 30/08/2024: IPCA + juros pela taxa legal (SELIC − IPCA, piso zero — CC, art. 406).
 * Regime 'adc58': IPCA-E (+ TR) antes do ajuizamento e SELIC depois, até a data do cálculo.
 */
export function correctLaborAmount(
  cents: number,
  dueMonth: MonthKey,
  correction: LaborCorrectionInput,
  baseMonth: MonthKey,
  table: IndexTable,
  missing: MissingIndexCollector,
): CorrectionOutcome {
  const filingMonth = monthOf(correction.filingDate);
  const cut = correction.regime === 'tst_2024' ? LAW_14905_FROM : addMonths(baseMonth, 1);
  const clamp = (m: MonthKey, lo: MonthKey, hi: MonthKey): MonthKey =>
    monthIndex(m) < monthIndex(lo) ? lo : monthIndex(m) > monthIndex(hi) ? hi : m;
  const minM = (a: MonthKey, b: MonthKey): MonthKey => (monthIndex(a) <= monthIndex(b) ? a : b);
  const maxM = (a: MonthKey, b: MonthKey): MonthKey => (monthIndex(a) >= monthIndex(b) ? a : b);

  // Fase pré-judicial (antes do ajuizamento e antes do corte da Lei 14.905)
  const preEnd = minM(minM(filingMonth, cut), baseMonth);
  const preStart = minM(dueMonth, preEnd);
  const fIpcae = table.compoundFactor('IPCA_E', preStart, preEnd, missing);
  const trPercent = correction.preJudicialTrInterest ? table.simpleSum('TR', preStart, preEnd, missing) : 0;
  const p1 = cents * fIpcae;
  const interestPre = (p1 * trPercent) / 100;

  // Fase judicial com SELIC (do ajuizamento até o corte)
  const selStart = clamp(maxM(dueMonth, filingMonth), filingMonth, minM(cut, baseMonth));
  const selEnd = minM(cut, baseMonth);
  const selicPercent = table.simpleSum('SELIC', selStart, selEnd, missing);
  const p2 = p1 * (1 + selicPercent / 100);

  // A partir de 30/08/2024: IPCA + taxa legal
  let fIpca = 1;
  let legalPercent = 0;
  if (correction.regime === 'tst_2024') {
    const start = maxM(dueMonth, LAW_14905_FROM);
    if (monthIndex(start) < monthIndex(baseMonth)) {
      fIpca = table.compoundFactor('IPCA', start, baseMonth, missing);
      for (let i = monthIndex(start); i < monthIndex(baseMonth); i += 1) {
        legalPercent += table.legalRateCc406(monthFromIndex(i), missing);
      }
    }
  }
  const p3 = p2 * fIpca;
  const interestPost = (p3 * legalPercent) / 100;
  const corrected = roundCents(p3);
  const interest = roundCents(interestPre + interestPost);
  return {
    corrected,
    interest,
    detail: {
      fIpcae: roundFactor(fIpcae),
      trPercent: roundFactor(trPercent, 4),
      selicPercent: roundFactor(selicPercent, 4),
      fIpca: roundFactor(fIpca),
      legalPercent: roundFactor(legalPercent, 4),
    },
  };
}

export function calculateLabor(input: LaborInput, table: IndexTable): CalculationResult {
  validate(input);
  const missing = new MissingIndexCollector();
  const sections: MemorySection[] = [];
  const rules: AppliedRule[] = [];
  const warnings: string[] = [];
  const totals: CalculationTotal[] = [];
  const indices: IndexUsage[] = [];
  const dues: Array<{ label: string; month: MonthKey; cents: number }> = [];
  let grand = 0;

  let rescission: RescissionOutcome | null = null;
  if (input.includeRescission) {
    rescission = computeRescission(input);
    const verbasTotal = rescission.verbas.reduce((s, v) => s + v.cents, 0);
    sections.push({
      id: 'rescisao',
      title: `Verbas rescisórias — ${TERMINATION_LABELS[input.terminationType]}`,
      description: `Admissão ${formatDateBr(input.admissionDate)}; desligamento ${formatDateBr(input.terminationDate)}; aviso de ${rescission.noticeDays} dias; data projetada ${formatDateBr(rescission.projectedEnd)}.`,
      columns: [
        { key: 'description', label: 'Verba', type: 'text' },
        { key: 'basis', label: 'Fundamento / base', type: 'text' },
        { key: 'quantity', label: 'Quantidade', type: 'text' },
        { key: 'value', label: 'Valor', type: 'money' },
      ],
      rows: rescission.verbas.map((v) => ({ description: v.description, basis: v.basis, quantity: v.quantity, value: v.cents })),
      totalRow: { description: 'Total das verbas rescisórias', value: verbasTotal },
    });
    sections.push({
      id: 'fgts',
      title: 'FGTS da rescisão (depósito na conta vinculada)',
      columns: [
        { key: 'item', label: 'Item', type: 'text' },
        { key: 'value', label: 'Valor', type: 'money' },
      ],
      rows: [
        { item: 'Depósito de 8% sobre as verbas da rescisão', value: rescission.fgtsDeposit },
        { item: `Multa de ${rescission.fgtsFinePercent}%`, value: rescission.fgtsFine },
      ],
      totalRow: { item: 'Total de FGTS', value: rescission.fgtsDeposit + rescission.fgtsFine },
    });
    rules.push(...rescission.rules);
    warnings.push(...rescission.warnings);
    totals.push({ label: 'Verbas rescisórias', cents: verbasTotal });
    totals.push({ label: 'FGTS da rescisão (depósito + multa)', cents: rescission.fgtsDeposit + rescission.fgtsFine });
    grand += verbasTotal + rescission.fgtsDeposit + rescission.fgtsFine;
    const dueDate = addDays(input.terminationDate, 10);
    dues.push({ label: 'Verbas rescisórias e FGTS', month: monthOf(dueDate), cents: verbasTotal + rescission.fgtsDeposit + rescission.fgtsFine });
    rules.push({ basis: 'CLT, art. 477, § 6º', text: `Verbas rescisórias exigíveis em até 10 dias do término (${formatDateBr(dueDate)}); a correção parte desse mês.` });
    warnings.push('Descontos de INSS e IRRF não foram calculados nesta versão; os valores são brutos.');
  }

  if (input.overtime && input.overtime.months.length > 0) {
    const noticeDays =
      rescission && input.overtime.reflectOnNotice ? rescission.indemnifiedNoticeDays : 0;
    const ot = computeOvertime(input.overtime, input.monthlySalaryCents, table, missing, noticeDays);
    sections.push({
      id: 'horas-extras',
      title: 'Horas extras, adicionais, DSR e reflexos — mês a mês',
      columns: [
        { key: 'month', label: 'Competência', type: 'month' },
        { key: 'salary', label: 'Salário', type: 'money' },
        { key: 'unhealthy', label: 'Insalubridade', type: 'money' },
        { key: 'hazard', label: 'Periculosidade', type: 'money' },
        { key: 'hourly', label: 'Valor-hora (R$)', type: 'number' },
        { key: 'he50', label: 'HE 50%', type: 'money' },
        { key: 'he100', label: 'HE 100%', type: 'money' },
        { key: 'night', label: 'Ad. noturno', type: 'money' },
        { key: 'days', label: 'Úteis/repouso', type: 'text' },
        { key: 'dsr', label: 'DSR', type: 'money' },
        { key: 'r13', label: 'Reflexo 13º', type: 'money' },
        { key: 'rVac', label: 'Reflexo férias + 1/3', type: 'money' },
        { key: 'fgts', label: 'FGTS (+ multa)', type: 'money' },
        { key: 'total', label: 'Total do mês', type: 'money' },
      ],
      rows: ot.rows,
      totalRow: {
        month: 'Total',
        total: ot.total - ot.noticeReflex,
        fgts: ot.fgtsTotal,
      },
    });
    rules.push(...ot.rules);
    warnings.push(...ot.warnings);
    totals.push({ label: 'Horas extras, adicionais e reflexos', cents: ot.total - ot.noticeReflex });
    if (ot.noticeReflex > 0) totals.push({ label: 'Reflexo no aviso prévio', cents: ot.noticeReflex });
    totals.push({ label: 'FGTS sobre horas extras e reflexos', cents: ot.fgtsTotal });
    grand += ot.total + ot.fgtsTotal;
    for (const d of ot.dues) {
      dues.push({ label: `Competência ${formatMonthBr(d.month)}`, month: addMonths(d.month, 1), cents: d.cents + d.fgtsCents });
    }
    if (ot.noticeReflex > 0 && rescission) {
      dues.push({ label: 'Reflexo no aviso prévio', month: monthOf(addDays(input.terminationDate, 10)), cents: ot.noticeReflex });
    }
    rules.push({ basis: 'Súmula 381 do TST', text: 'Parcelas mensais corrigidas a partir do mês seguinte ao da prestação do serviço.' });
  }

  totals.push({ label: 'Total sem atualização', cents: grand, emphasis: !input.correction?.enabled });

  if (input.correction?.enabled) {
    const corr = input.correction;
    const baseMonth = monthOf(input.baseDate);
    const rows: MemorySection['rows'] = [];
    let sumPrincipal = 0;
    let sumCorrected = 0;
    let sumInterest = 0;
    for (const d of dues) {
      const r = correctLaborAmount(d.cents, d.month, corr, baseMonth, table, missing);
      sumPrincipal += d.cents;
      sumCorrected += r.corrected;
      sumInterest += r.interest;
      rows.push({
        label: d.label,
        dueMonth: d.month,
        principal: d.cents,
        fIpcae: r.detail.fIpcae ?? 1,
        trPercent: r.detail.trPercent ?? 0,
        selicPercent: r.detail.selicPercent ?? 0,
        fIpca: r.detail.fIpca ?? 1,
        legalPercent: r.detail.legalPercent ?? 0,
        corrected: r.corrected,
        interest: r.interest,
        total: r.corrected + r.interest,
      });
    }
    sections.push({
      id: 'atualizacao',
      title: 'Correção monetária e juros',
      description: `Ajuizamento em ${formatDateBr(corr.filingDate)}; atualização até ${formatDateBr(input.baseDate)}.`,
      columns: [
        { key: 'label', label: 'Parcela', type: 'text' },
        { key: 'dueMonth', label: 'Exigível em', type: 'month' },
        { key: 'principal', label: 'Valor', type: 'money' },
        { key: 'fIpcae', label: 'Fator IPCA-E', type: 'factor' },
        { key: 'trPercent', label: 'Juros TR (%)', type: 'percent' },
        { key: 'selicPercent', label: 'SELIC (%)', type: 'percent' },
        { key: 'fIpca', label: 'Fator IPCA', type: 'factor' },
        { key: 'legalPercent', label: 'Taxa legal (%)', type: 'percent' },
        { key: 'corrected', label: 'Valor atualizado', type: 'money' },
        { key: 'interest', label: 'Juros', type: 'money' },
        { key: 'total', label: 'Total', type: 'money' },
      ],
      rows,
      totalRow: { label: 'Total', principal: sumPrincipal, corrected: sumCorrected, interest: sumInterest, total: sumCorrected + sumInterest },
    });
    if (corr.regime === 'tst_2024') {
      rules.push({
        basis: 'STF, ADC 58 e 59; TST, SDI-1, E-ED-RR-713-03.2010.5.04.0008 (17/10/2024); Lei 14.905/2024',
        text: `Até 29/08/2024: IPCA-E${corr.preJudicialTrInterest ? ' + juros pela TR (Lei 8.177/91, art. 39, caput)' : ''} na fase pré-judicial e SELIC (correção e juros, soma simples) a partir do ajuizamento. Desde 30/08/2024: IPCA + juros pela taxa legal (SELIC − IPCA do mês, nunca negativa — CC, art. 406). Granularidade mensal: o mês do ajuizamento já entra na fase judicial; agosto/2024 fica na SELIC.`,
      });
    } else {
      rules.push({
        basis: 'STF, ADC 58 e 59',
        text: `IPCA-E${corr.preJudicialTrInterest ? ' + juros pela TR' : ''} até o ajuizamento e SELIC (soma simples) do ajuizamento até a data do cálculo, sem a alteração da Lei 14.905/2024.`,
      });
      if (monthIndex(monthOf(input.baseDate)) > monthIndex(LAW_14905_FROM)) {
        warnings.push('O regime escolhido não aplica a Lei 14.905/2024 (vigente desde 30/08/2024). Confira se é o caso dos autos.');
      }
    }
    indices.push({ id: 'IPCA_E', label: table.label('IPCA_E'), from: dues[0]?.month ?? baseMonth, to: baseMonth });
    indices.push({ id: 'SELIC', label: table.label('SELIC'), from: monthOf(corr.filingDate), to: baseMonth });
    if (corr.preJudicialTrInterest) indices.push({ id: 'TR', label: table.label('TR'), from: dues[0]?.month ?? baseMonth, to: baseMonth });
    if (corr.regime === 'tst_2024') indices.push({ id: 'IPCA', label: table.label('IPCA'), from: LAW_14905_FROM, to: baseMonth });
    totals.push({ label: 'Valor atualizado', cents: sumCorrected });
    totals.push({ label: 'Juros', cents: sumInterest });
    totals.push({ label: 'Total atualizado', cents: sumCorrected + sumInterest, emphasis: true });
  }
  if (input.overtime?.unhealthyGrade) {
    indices.push({
      id: 'SALARIO_MINIMO',
      label: table.label('SALARIO_MINIMO'),
      from: input.overtime.months[0]?.month ?? '',
      to: input.overtime.months.at(-1)?.month ?? '',
    });
  }

  if (sections.length === 0) throw new CalculationInputError('Marque a rescisão ou informe ao menos uma competência de horas extras.');

  return {
    kind: 'labor',
    title: input.title?.trim() || `Cálculo trabalhista — ${TERMINATION_LABELS[input.terminationType]}`,
    baseDate: input.baseDate,
    inputSummary: [
      { label: 'Admissão', value: formatDateBr(input.admissionDate) },
      { label: 'Desligamento', value: formatDateBr(input.terminationDate) },
      { label: 'Modalidade', value: TERMINATION_LABELS[input.terminationType] },
      { label: 'Salário', value: formatBrl(input.monthlySalaryCents) },
      ...(input.averageVariableCents ? [{ label: 'Média de variáveis', value: formatBrl(input.averageVariableCents) }] : []),
      { label: 'Data do cálculo', value: formatDateBr(input.baseDate) },
    ],
    sections,
    totals,
    rules,
    indices,
    indicesVersion: table.version,
    warnings: [...warnings, ...missing.warnings()],
    requiresLawyerReview: true,
  };
}
