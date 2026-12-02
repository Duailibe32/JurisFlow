import {
  addMonths,
  completedYears,
  daysInMonth,
  formatBrl,
  formatDateBr,
  formatMonthBr,
  fromDayNumber,
  monthFromIndex,
  monthIndex,
  monthOf,
  parseIsoDate,
  roundCents,
  roundFactor,
  toDayNumber,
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

export type Sex = 'M' | 'F';
export type PeriodType = 'common' | 'special25' | 'special20' | 'special15';

export const PERIOD_TYPE_LABELS: Record<PeriodType, string> = {
  common: 'Comum',
  special25: 'Especial 25 anos',
  special20: 'Especial 20 anos',
  special15: 'Especial 15 anos',
};

export interface ContributionPeriod {
  description: string;
  start: string;
  end: string;
  type: PeriodType;
}

export interface ArrearsInput {
  enabled: boolean;
  /** Data de início do benefício. */
  dib: string;
  /** Último dia de parcelas devidas (ex.: véspera do início do pagamento administrativo). */
  endDate: string;
  citationDate: string;
  /** RMI informada; se ausente, usa a maior RMI entre as regras cumpridas na DER. */
  rmiCents?: number | null;
}

export interface SocialSecurityInput {
  title?: string;
  sex: Sex;
  birthDate: string;
  /** Data de entrada do requerimento (ou data de referência da simulação). */
  derDate: string;
  /** Data do cálculo dos atrasados. */
  baseDate: string;
  periods: ContributionPeriod[];
  salaries: Array<{ month: MonthKey; cents: number }>;
  /** Expectativa de sobrevida na DER (tábua do IBGE), para o fator previdenciário do pedágio de 50%. */
  lifeExpectancyYears?: number | null;
  arrears?: ArrearsInput | null;
}

/** Teto do RGPS (salário de contribuição e benefício) por vigência — portarias interministeriais anuais. */
export const INSS_CEILING_CENTS: ReadonlyArray<{ from: string; cents: number; source: string }> = [
  { from: '2019-01-01', cents: 583945, source: 'Portaria ME 9/2019' },
  { from: '2020-01-01', cents: 610106, source: 'Portaria SEPRT 3.659/2020' },
  { from: '2021-01-01', cents: 643357, source: 'Portaria SEPRT/ME 477/2021' },
  { from: '2022-01-01', cents: 708722, source: 'Portaria Interministerial MTP/ME 12/2022' },
  { from: '2023-01-01', cents: 750749, source: 'Portaria Interministerial MPS/MF 26/2023' },
  { from: '2024-01-01', cents: 778602, source: 'Portaria Interministerial MPS/MF 2/2024' },
  { from: '2025-01-01', cents: 815741, source: 'Portaria Interministerial MPS/MF 6/2025' },
  { from: '2026-01-01', cents: 847555, source: 'Portaria Interministerial MPS/MF 13/2026' },
];

export function inssCeilingCents(dateIso: string): { cents: number; source: string } {
  let found = INSS_CEILING_CENTS[0]!;
  for (const row of INSS_CEILING_CENTS) if (row.from <= dateIso) found = row;
  return found;
}

const EC103 = '2019-11-13';
const DAYS_YEAR = 365;

function conversionFactor(type: PeriodType, sex: Sex): number {
  if (type === 'special25') return sex === 'M' ? 1.4 : 1.2;
  if (type === 'special20') return sex === 'M' ? 1.75 : 1.5;
  if (type === 'special15') return sex === 'M' ? 2.33 : 2.0;
  return 1;
}

export function formatYmd(days: number): string {
  const total = Math.floor(days + 1e-9);
  const y = Math.floor(total / DAYS_YEAR);
  const rest = total - y * DAYS_YEAR;
  const m = Math.floor(rest / 30);
  const d = rest - m * 30;
  return `${y} ano(s), ${m} mês(es) e ${d} dia(s)`;
}

export interface ContributionTime {
  /** Dias convertidos até a DER. */
  totalDays: number;
  /** Dias convertidos até 13/11/2019. */
  daysUntilEc103: number;
  /** Competências com ao menos um dia de atividade (estimativa de carência). */
  graceMonths: number;
  perPeriod: Array<{ rawDays: number; countedDays: number; concurrentDays: number; convertedDays: number; factor: number }>;
  firstAffiliation: string | null;
}

/** Tempo de contribuição sem contar duas vezes os dias concomitantes (prevalece o período de maior fator). */
export function computeContributionTime(periods: ContributionPeriod[], sex: Sex, derDate: string): ContributionTime {
  const der = toDayNumber(derDate);
  const ec = toDayNumber(EC103);
  const owner = new Map<number, number>();
  const perPeriod = periods.map(() => ({ rawDays: 0, countedDays: 0, concurrentDays: 0, convertedDays: 0, factor: 1 }));
  let first: number | null = null;
  periods.forEach((p, idx) => {
    const s = toDayNumber(p.start);
    const e = Math.min(toDayNumber(p.end), der);
    if (toDayNumber(p.end) < s) throw new CalculationInputError(`Período "${p.description}" termina antes de começar.`);
    perPeriod[idx]!.factor = conversionFactor(p.type, sex);
    for (let d = s; d <= e; d += 1) {
      perPeriod[idx]!.rawDays += 1;
      first = first === null ? d : Math.min(first, d);
      const f = d <= ec ? conversionFactor(p.type, sex) : 1;
      const current = owner.get(d);
      if (current === undefined) {
        owner.set(d, idx);
      } else {
        const cf = d <= ec ? conversionFactor(periods[current]!.type, sex) : 1;
        if (f > cf) owner.set(d, idx);
      }
    }
  });
  let totalDays = 0;
  let daysUntilEc103 = 0;
  const months = new Set<MonthKey>();
  for (const [d, idx] of owner) {
    const f = d <= ec ? conversionFactor(periods[idx]!.type, sex) : 1;
    totalDays += f;
    if (d <= ec) daysUntilEc103 += f;
    perPeriod[idx]!.countedDays += 1;
    perPeriod[idx]!.convertedDays += f;
    months.add(fromDayNumber(d).slice(0, 7));
  }
  perPeriod.forEach((p) => {
    p.concurrentDays = p.rawDays - p.countedDays;
    p.convertedDays = roundFactor(p.convertedDays, 2);
  });
  return {
    totalDays,
    daysUntilEc103,
    graceMonths: months.size,
    perPeriod,
    firstAffiliation: first === null ? null : fromDayNumber(first),
  };
}

function ageYears(birth: string, dateIso: string): number {
  const full = completedYears(birth, dateIso);
  const lastBirthday = toDayNumber(addYearsSafe(birth, full));
  return full + (toDayNumber(dateIso) - lastBirthday) / DAYS_YEAR;
}

function addYearsSafe(iso: string, years: number): string {
  const { y, m, d } = parseIsoDate(iso);
  const ny = y + years;
  return `${ny}-${String(m).padStart(2, '0')}-${String(Math.min(d, daysInMonth(ny, m))).padStart(2, '0')}`;
}

type RuleId = 'points' | 'progressive_age' | 'toll50' | 'toll100' | 'age_transition' | 'permanent';

interface RuleDef {
  id: RuleId;
  label: string;
  basis: string;
  requirement: (sex: Sex) => string;
  /** Retorna verdadeiro se cumpre os requisitos na data, dado o tempo (dias) e a idade (anos). */
  check: (ctx: { date: string; year: number; days: number; age: number; sex: Sex; daysEc: number; grace: number }) => boolean;
  coefficient: 'ec103' | 'full' | 'factor';
  transition: boolean;
}

function y(n: number): number {
  return n * DAYS_YEAR;
}

function tollRequirement(base: number, daysEc: number, share: number): number {
  return y(base) + Math.max(0, y(base) - daysEc) * share;
}

const RULES: RuleDef[] = [
  {
    id: 'points',
    label: 'Transição por pontos',
    basis: 'EC 103/2019, art. 15',
    requirement: (s) =>
      s === 'M' ? '35 anos de contribuição + pontos (96 em 2019, +1 por ano até 105)' : '30 anos de contribuição + pontos (86 em 2019, +1 por ano até 100)',
    check: ({ year, days, age, sex }) => {
      const need = sex === 'M' ? Math.min(105, 96 + (year - 2019)) : Math.min(100, 86 + (year - 2019));
      return days >= y(sex === 'M' ? 35 : 30) && age + days / DAYS_YEAR >= need;
    },
    coefficient: 'ec103',
    transition: true,
  },
  {
    id: 'progressive_age',
    label: 'Transição por idade mínima progressiva',
    basis: 'EC 103/2019, art. 16',
    requirement: (s) =>
      s === 'M' ? '35 anos de contribuição + idade (61 em 2019, +6 meses por ano até 65)' : '30 anos de contribuição + idade (56 em 2019, +6 meses por ano até 62)',
    check: ({ year, days, age, sex }) => {
      const need = sex === 'M' ? Math.min(65, 61 + 0.5 * (year - 2019)) : Math.min(62, 56 + 0.5 * (year - 2019));
      return days >= y(sex === 'M' ? 35 : 30) && age >= need;
    },
    coefficient: 'ec103',
    transition: true,
  },
  {
    id: 'toll50',
    label: 'Transição com pedágio de 50%',
    basis: 'EC 103/2019, art. 17',
    requirement: (s) =>
      s === 'M'
        ? 'mais de 33 anos em 13/11/2019; 35 anos + 50% do que faltava; fator previdenciário'
        : 'mais de 28 anos em 13/11/2019; 30 anos + 50% do que faltava; fator previdenciário',
    check: ({ days, sex, daysEc }) => {
      const base = sex === 'M' ? 35 : 30;
      if (daysEc <= y(base - 2)) return false;
      return days >= tollRequirement(base, daysEc, 0.5);
    },
    coefficient: 'factor',
    transition: true,
  },
  {
    id: 'toll100',
    label: 'Transição com pedágio de 100%',
    basis: 'EC 103/2019, art. 20',
    requirement: (s) =>
      s === 'M' ? 'idade de 60 anos; 35 anos + 100% do que faltava em 13/11/2019' : 'idade de 57 anos; 30 anos + 100% do que faltava em 13/11/2019',
    check: ({ days, age, sex, daysEc }) => {
      const base = sex === 'M' ? 35 : 30;
      return age >= (sex === 'M' ? 60 : 57) && days >= tollRequirement(base, daysEc, 1);
    },
    coefficient: 'full',
    transition: true,
  },
  {
    id: 'age_transition',
    label: 'Transição da aposentadoria por idade',
    basis: 'EC 103/2019, art. 18',
    requirement: (s) =>
      s === 'M' ? '65 anos de idade; 15 anos de contribuição; 180 meses de carência' : 'idade de 60 anos em 2019, +6 meses por ano até 62; 15 anos; 180 meses de carência',
    check: ({ year, days, age, sex, grace }) => {
      const need = sex === 'M' ? 65 : Math.min(62, 60 + 0.5 * Math.max(0, year - 2019));
      return age >= need && days >= y(15) && grace >= 180;
    },
    coefficient: 'ec103',
    transition: true,
  },
  {
    id: 'permanent',
    label: 'Regra permanente (aposentadoria programada)',
    basis: 'EC 103/2019, art. 19',
    requirement: (s) => (s === 'M' ? '65 anos de idade e 20 anos de contribuição' : '62 anos de idade e 15 anos de contribuição'),
    check: ({ days, age, sex, grace }) => age >= (sex === 'M' ? 65 : 62) && days >= y(sex === 'M' ? 20 : 15) && grace >= 180,
    coefficient: 'ec103',
    transition: false,
  },
];

export function ec103Coefficient(sex: Sex, days: number): number {
  const years = Math.floor(days / DAYS_YEAR + 1e-9);
  const extra = Math.max(0, years - (sex === 'M' ? 20 : 15));
  return 0.6 + 0.02 * extra;
}

/** Fator previdenciário (Lei 8.213/91, art. 29, § 7º a § 9º). */
export function socialSecurityFactor(sex: Sex, contributionDays: number, age: number, lifeExpectancy: number): number {
  const a = 0.31;
  const tc = contributionDays / DAYS_YEAR + (sex === 'F' ? 5 : 0);
  const f = ((tc * a) / lifeExpectancy) * (1 + (age + tc * a) / 100);
  return Math.round(f * 10000) / 10000;
}

interface BenefitAverage {
  averageCents: number;
  rows: MemorySection['rows'];
  count: number;
}

function computeAverage(input: SocialSecurityInput, table: IndexTable, missing: MissingIndexCollector): BenefitAverage {
  const derMonth = monthOf(input.derDate);
  const rows: MemorySection['rows'] = [];
  let sum = 0;
  let count = 0;
  const sorted = [...input.salaries].sort((a, b) => a.month.localeCompare(b.month));
  for (const s of sorted) {
    if (s.month < '1994-07' || monthIndex(s.month) >= monthIndex(derMonth)) continue;
    const factor = table.compoundFactor('INPC', s.month, derMonth, missing);
    const corrected = roundCents(s.cents * factor);
    sum += corrected;
    count += 1;
    rows.push({ month: s.month, salary: s.cents, factor: roundFactor(factor), corrected });
  }
  return { averageCents: count ? roundCents(sum / count) : 0, rows, count };
}

interface RuleOutcome {
  rule: RuleDef;
  eligibleAtDer: boolean;
  date: string | null;
  coefficient: number | null;
  rmiCents: number | null;
  note: string;
}

const PROJECTION_LIMIT_DAYS = 45 * DAYS_YEAR;

export function calculateSocialSecurity(input: SocialSecurityInput, table: IndexTable): CalculationResult {
  if (input.periods.length === 0) throw new CalculationInputError('Informe ao menos um período de contribuição.');
  if (toDayNumber(input.derDate) <= toDayNumber(input.birthDate)) throw new CalculationInputError('A DER deve ser posterior ao nascimento.');
  const missing = new MissingIndexCollector();
  const warnings: string[] = [];
  const rules: AppliedRule[] = [];
  const time = computeContributionTime(input.periods, input.sex, input.derDate);
  const ageAtDer = ageYears(input.birthDate, input.derDate);
  const affiliatedBefore = time.firstAffiliation !== null && time.firstAffiliation <= EC103;

  if (input.derDate < EC103) {
    warnings.push('DER anterior a 13/11/2019: as regras anteriores à EC 103/2019 (direito adquirido) não são calculadas nesta versão.');
  }
  if (input.periods.some((p) => p.type !== 'common' && p.end > EC103)) {
    rules.push({
      basis: 'EC 103/2019, art. 25, § 2º',
      text: 'Tempo especial posterior a 13/11/2019 foi contado como comum (sem conversão).',
    });
  }

  const avg = input.salaries.length ? computeAverage(input, table, missing) : null;
  const ceiling = inssCeilingCents(input.derDate);
  const minWage = table.minimumWageCents(monthOf(input.derDate), missing);
  const benefitBase = avg ? Math.min(avg.averageCents, ceiling.cents) : null;

  const outcomes: RuleOutcome[] = [];
  const derDay = toDayNumber(input.derDate);
  for (const rule of RULES) {
    if (rule.transition && !affiliatedBefore) {
      outcomes.push({ rule, eligibleAtDer: false, date: null, coefficient: null, rmiCents: null, note: 'Exige filiação até 13/11/2019.' });
      continue;
    }
    let date: string | null = null;
    for (let k = 0; k <= PROJECTION_LIMIT_DAYS; k += 1) {
      const day = derDay + k;
      const iso = fromDayNumber(day);
      const ok = rule.check({
        date: iso,
        year: parseIsoDate(iso).y,
        days: time.totalDays + k,
        age: ageYears(input.birthDate, iso),
        sex: input.sex,
        daysEc: time.daysUntilEc103,
        grace: time.graceMonths + Math.floor(k / 30),
      });
      if (ok) {
        date = iso;
        break;
      }
    }
    const eligibleAtDer = date === input.derDate;
    let coefficient: number | null = null;
    let rmi: number | null = null;
    let note = eligibleAtDer ? 'Requisitos cumpridos na DER.' : date ? 'Data provável, supondo contribuição contínua após a DER.' : 'Não alcançada no horizonte da projeção.';
    if (eligibleAtDer) {
      if (rule.coefficient === 'full') coefficient = 1;
      else if (rule.coefficient === 'ec103') coefficient = ec103Coefficient(input.sex, time.totalDays);
      else if (input.lifeExpectancyYears && input.lifeExpectancyYears > 0) {
        coefficient = socialSecurityFactor(input.sex, time.totalDays, ageAtDer, input.lifeExpectancyYears);
        note += ` Fator previdenciário com expectativa de sobrevida de ${input.lifeExpectancyYears} anos (informada).`;
      } else {
        note += ' Informe a expectativa de sobrevida (tábua do IBGE) para calcular o fator previdenciário.';
      }
      if (coefficient !== null && benefitBase !== null) {
        rmi = Math.min(ceiling.cents, Math.max(minWage, roundCents(benefitBase * coefficient)));
      }
    }
    outcomes.push({ rule, eligibleAtDer, date, coefficient, rmiCents: rmi, note });
  }

  const sections: MemorySection[] = [];
  sections.push({
    id: 'periodos',
    title: 'Tempo de contribuição por período',
    description: 'Dias concomitantes são contados uma única vez, prevalecendo o período de maior fator de conversão.',
    columns: [
      { key: 'description', label: 'Período', type: 'text' },
      { key: 'start', label: 'Início', type: 'date' },
      { key: 'end', label: 'Fim', type: 'date' },
      { key: 'type', label: 'Natureza', type: 'text' },
      { key: 'rawDays', label: 'Dias', type: 'number' },
      { key: 'concurrentDays', label: 'Concomitantes', type: 'number' },
      { key: 'factor', label: 'Fator', type: 'number' },
      { key: 'convertedDays', label: 'Dias convertidos', type: 'number' },
    ],
    rows: input.periods.map((p, i) => ({
      description: p.description,
      start: p.start,
      end: p.end,
      type: PERIOD_TYPE_LABELS[p.type],
      rawDays: time.perPeriod[i]!.rawDays,
      concurrentDays: time.perPeriod[i]!.concurrentDays,
      factor: time.perPeriod[i]!.factor,
      convertedDays: time.perPeriod[i]!.convertedDays,
    })),
    totalRow: { description: 'Total', convertedDays: roundFactor(time.totalDays, 2) },
  });
  sections.push({
    id: 'resumo-tempo',
    title: 'Resumo',
    columns: [
      { key: 'item', label: 'Item', type: 'text' },
      { key: 'value', label: 'Valor', type: 'text' },
    ],
    rows: [
      { item: 'Tempo de contribuição na DER', value: formatYmd(time.totalDays) },
      { item: 'Tempo até 13/11/2019', value: formatYmd(time.daysUntilEc103) },
      { item: 'Carência estimada (competências com atividade)', value: `${time.graceMonths} mês(es)` },
      { item: 'Idade na DER', value: `${ageYears(input.birthDate, input.derDate).toFixed(2).replace('.', ',')} anos` },
      { item: 'Pontos na DER (idade + tempo)', value: (ageAtDer + time.totalDays / DAYS_YEAR).toFixed(2).replace('.', ',') },
    ],
  });
  sections.push({
    id: 'regras',
    title: 'Regras de aposentadoria (EC 103/2019)',
    columns: [
      { key: 'label', label: 'Regra', type: 'text' },
      { key: 'basis', label: 'Fundamento', type: 'text' },
      { key: 'requirement', label: 'Requisitos', type: 'text' },
      { key: 'status', label: 'Situação na DER', type: 'text' },
      { key: 'date', label: 'Data de cumprimento', type: 'date' },
      { key: 'coefficient', label: 'Coeficiente / fator', type: 'number' },
      { key: 'rmi', label: 'RMI estimada', type: 'money' },
      { key: 'note', label: 'Observação', type: 'text' },
    ],
    rows: outcomes.map((o) => ({
      label: o.rule.label,
      basis: o.rule.basis,
      requirement: o.rule.requirement(input.sex),
      status: o.eligibleAtDer ? 'Cumpre' : 'Não cumpre',
      date: o.date,
      coefficient: o.coefficient === null ? null : roundFactor(o.coefficient, 4),
      rmi: o.rmiCents,
      note: o.note,
    })),
  });

  if (avg) {
    sections.push({
      id: 'salarios',
      title: 'Salários de contribuição corrigidos (média de 100% desde 07/1994)',
      columns: [
        { key: 'month', label: 'Competência', type: 'month' },
        { key: 'salary', label: 'Salário de contribuição', type: 'money' },
        { key: 'factor', label: 'Fator INPC', type: 'factor' },
        { key: 'corrected', label: 'Corrigido', type: 'money' },
      ],
      rows: avg.rows,
      totalRow: { month: `Média (${avg.count})`, corrected: avg.averageCents },
    });
    rules.push({
      basis: 'EC 103/2019, art. 26; Lei 8.213/91, art. 29-B',
      text: `Salário de benefício = média aritmética de 100% dos salários de contribuição desde 07/1994, corrigidos pelo INPC da competência até o mês anterior à DER, limitada ao teto de ${formatBrl(
        ceiling.cents,
      )} (${ceiling.source}). RMI não inferior ao salário mínimo (${formatBrl(minWage)}).`,
    });
    rules.push({
      basis: 'EC 103/2019, art. 26, § 2º',
      text: 'Coeficiente de 60% + 2% por ano completo de contribuição acima de 20 anos (homem) ou 15 anos (mulher). Pedágio de 100%: coeficiente de 100%. Pedágio de 50%: salário de benefício × fator previdenciário.',
    });
    if (avg.count < input.salaries.length) {
      warnings.push('Competências anteriores a 07/1994 ou a partir do mês da DER foram desconsideradas na média.');
    }
    warnings.push('O descarte de contribuições que reduzam a média (EC 103/2019, art. 26, § 6º) não foi aplicado nesta versão.');
  } else {
    warnings.push('Sem salários de contribuição informados: a RMI não foi calculada.');
  }
  rules.push({
    basis: 'Convenção de contagem',
    text: 'Tempo apurado em dias; exibido em anos de 365 dias e meses de 30 dias. Conversão de tempo especial em comum (homem 1,4 / 1,75 / 2,33; mulher 1,2 / 1,5 / 2,0) somente até 13/11/2019. Carência estimada pelas competências com atividade; confira no CNIS.',
  });

  const totals: CalculationTotal[] = [];
  const best = outcomes
    .filter((o) => o.eligibleAtDer && o.rmiCents !== null)
    .sort((a, b) => (b.rmiCents ?? 0) - (a.rmiCents ?? 0))[0];
  if (best) totals.push({ label: `Maior RMI na DER (${best.rule.label})`, cents: best.rmiCents ?? 0, emphasis: !input.arrears?.enabled });
  if (benefitBase !== null) totals.push({ label: 'Salário de benefício', cents: benefitBase });

  const indices: IndexUsage[] = [];
  if (avg && avg.rows.length) {
    indices.push({ id: 'INPC', label: table.label('INPC'), from: String(avg.rows[0]!.month), to: addMonths(monthOf(input.derDate), -1) });
  }

  if (input.arrears?.enabled) {
    const rmi = input.arrears.rmiCents ?? best?.rmiCents ?? null;
    if (!rmi) throw new CalculationInputError('Informe a RMI para calcular os atrasados (nenhuma regra com RMI calculada na DER).');
    const a = computeArrears(input.arrears, rmi, input.baseDate, table, missing);
    sections.push(a.section);
    rules.push(...a.rules);
    indices.push(...a.indices);
    totals.push({ label: 'Atrasados — valor original', cents: a.principal });
    totals.push({ label: 'Atrasados — correção', cents: a.corrected - a.principal });
    totals.push({ label: 'Atrasados — juros e SELIC', cents: a.total - a.corrected });
    totals.push({ label: 'Total dos atrasados', cents: a.total, emphasis: true });
  }

  return {
    kind: 'social_security',
    title: input.title?.trim() || 'Planejamento previdenciário — RGPS',
    baseDate: input.arrears?.enabled ? input.baseDate : input.derDate,
    inputSummary: [
      { label: 'Sexo', value: input.sex === 'M' ? 'Masculino' : 'Feminino' },
      { label: 'Nascimento', value: formatDateBr(input.birthDate) },
      { label: 'DER / referência', value: formatDateBr(input.derDate) },
      { label: 'Períodos', value: String(input.periods.length) },
      { label: 'Salários informados', value: String(input.salaries.length) },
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

const EC113_FROM: MonthKey = '2021-12';
const LAW_11960_FROM: MonthKey = '2009-07';

interface ArrearsOutcome {
  section: MemorySection;
  rules: AppliedRule[];
  indices: IndexUsage[];
  principal: number;
  corrected: number;
  total: number;
}

/** Reajuste anual pro rata (Lei 8.213/91, art. 41-A): INPC acumulado do mês de início até dezembro, em %, 2 casas. */
export function annualAdjustmentPercent(table: IndexTable, startMonth: MonthKey, year: number, missing?: MissingIndexCollector): number {
  const from = monthIndex(startMonth) > monthIndex(`${year}-01`) ? startMonth : `${year}-01`;
  const f = table.compoundFactor('INPC', from, `${year + 1}-01`, missing);
  return Math.round((f - 1) * 10000) / 100;
}

function computeArrears(
  arrears: ArrearsInput,
  rmiCents: number,
  baseDate: string,
  table: IndexTable,
  missing: MissingIndexCollector,
): ArrearsOutcome {
  const dib = parseIsoDate(arrears.dib);
  const end = parseIsoDate(arrears.endDate);
  if (toDayNumber(arrears.endDate) < toDayNumber(arrears.dib)) throw new CalculationInputError('O fim das parcelas é anterior à DIB.');
  const baseMonth = monthOf(baseDate);
  const citationMonth = monthOf(arrears.citationDate);
  const dibMonth = monthOf(arrears.dib);
  const endMonth = monthOf(arrears.endDate);
  const rows: MemorySection['rows'] = [];
  let principal = 0;
  let corrected = 0;
  let total = 0;
  let value = rmiCents;
  const avosByYear = new Map<number, number>();
  const valueByYear = new Map<number, number>();

  const pushParcel = (label: string, competence: MonthKey, cents: number): void => {
    const due = addMonths(competence, 1);
    const inpcEnd = monthIndex(baseMonth) < monthIndex(EC113_FROM) ? baseMonth : EC113_FROM;
    const factor = monthIndex(due) < monthIndex(inpcEnd) ? table.compoundFactor('INPC', due, inpcEnd, missing) : 1;
    const c = cents * factor;
    let interestPercent = 0;
    const jStart = monthIndex(due) > monthIndex(citationMonth) ? due : citationMonth;
    for (let i = monthIndex(jStart); i < monthIndex(inpcEnd); i += 1) {
      const m = monthFromIndex(i);
      interestPercent += monthIndex(m) < monthIndex(LAW_11960_FROM) ? 1 : table.savingsInterest(m, missing);
    }
    const withInterest = c * (1 + interestPercent / 100);
    const selicStart = monthIndex(due) > monthIndex(EC113_FROM) ? due : EC113_FROM;
    const selic = monthIndex(selicStart) < monthIndex(baseMonth) ? table.simpleSum('SELIC', selicStart, baseMonth, missing) : 0;
    const final = roundCents(withInterest * (1 + selic / 100));
    principal += cents;
    corrected += roundCents(c);
    total += final;
    rows.push({
      label,
      competence,
      due: cents,
      factor: roundFactor(factor),
      corrected: roundCents(c),
      interestPercent: roundFactor(interestPercent, 4),
      selicPercent: roundFactor(selic, 4),
      total: final,
    });
  };

  for (let i = monthIndex(dibMonth); i <= monthIndex(endMonth); i += 1) {
    const m = monthFromIndex(i);
    const [yy, mm] = m.split('-').map(Number) as [number, number];
    if (mm === 1 && i > monthIndex(dibMonth)) {
      const pct = annualAdjustmentPercent(table, dibMonth, yy - 1, missing);
      value = roundCents(value * (1 + pct / 100));
    }
    const floor = table.minimumWageCents(m, missing);
    const monthValue = Math.max(value, floor);
    const dim = daysInMonth(yy, mm);
    const firstDay = i === monthIndex(dibMonth) ? dib.d : 1;
    const lastDay = i === monthIndex(endMonth) ? end.d : dim;
    const days = lastDay - firstDay + 1;
    const share = days >= dim ? 1 : Math.min(30, days) / 30;
    const cents = roundCents(monthValue * share);
    pushParcel(share < 1 ? `Benefício (${days} dia(s))` : 'Benefício', m, cents);
    if (days >= 15) avosByYear.set(yy, (avosByYear.get(yy) ?? 0) + 1);
    valueByYear.set(yy, monthValue);
    if (mm === 12 || i === monthIndex(endMonth)) {
      const avos = avosByYear.get(yy) ?? 0;
      if (avos > 0) pushParcel(`Abono anual ${yy} (${avos}/12)`, m, roundCents(((valueByYear.get(yy) ?? monthValue) * avos) / 12));
    }
  }

  const section: MemorySection = {
    id: 'atrasados',
    title: 'Atrasados mês a mês',
    description: `RMI de ${formatBrl(rmiCents)}; DIB ${formatDateBr(arrears.dib)}; parcelas até ${formatDateBr(arrears.endDate)}; citação ${formatDateBr(
      arrears.citationDate,
    )}; atualização até ${formatMonthBr(baseMonth)}.`,
    columns: [
      { key: 'label', label: 'Parcela', type: 'text' },
      { key: 'competence', label: 'Competência', type: 'month' },
      { key: 'due', label: 'Valor devido', type: 'money' },
      { key: 'factor', label: 'Fator INPC', type: 'factor' },
      { key: 'corrected', label: 'Corrigido', type: 'money' },
      { key: 'interestPercent', label: 'Juros até 11/2021 (%)', type: 'percent' },
      { key: 'selicPercent', label: 'SELIC desde 12/2021 (%)', type: 'percent' },
      { key: 'total', label: 'Total', type: 'money' },
    ],
    rows,
    totalRow: { label: 'Total', due: principal, corrected, total },
  };
  const rules: AppliedRule[] = [
    {
      basis: 'Lei 8.213/91, art. 41-A',
      text: 'Reajuste anual em janeiro pelo INPC acumulado do ano anterior, pro rata no primeiro ano a partir do mês de início (percentual com 2 casas, como nas portarias). Nenhuma parcela inferior ao salário mínimo.',
    },
    {
      basis: 'Lei 8.213/91, art. 40',
      text: 'Abono anual proporcional aos meses com 15 dias ou mais de benefício no ano, calculado sobre o valor de dezembro (ou do último mês devido).',
    },
    {
      basis: 'STJ, Tema 905; Lei 9.494/97, art. 1º-F; EC 113/2021, art. 3º',
      text: 'Até 11/2021: correção pelo INPC a partir do mês seguinte à competência e juros de mora desde a citação — 1% ao mês até 06/2009 e juros da poupança desde 07/2009 (juros simples). Desde 12/2021: SELIC, uma única vez, soma simples das taxas mensais até o mês anterior ao cálculo.',
    },
  ];
  const indices: IndexUsage[] = [{ id: 'INPC', label: table.label('INPC'), from: dibMonth, to: endMonth }];
  if (monthIndex(citationMonth) < monthIndex(EC113_FROM)) {
    indices.push({ id: 'POUPANCA', label: table.label('POUPANCA'), from: citationMonth, to: '2021-11' });
  }
  if (monthIndex(baseMonth) > monthIndex(EC113_FROM)) {
    indices.push({ id: 'SELIC', label: table.label('SELIC'), from: EC113_FROM, to: addMonths(baseMonth, -1) });
  }
  indices.push({ id: 'SALARIO_MINIMO', label: table.label('SALARIO_MINIMO'), from: dibMonth, to: endMonth });
  return { section, rules, indices, principal, corrected, total };
}
