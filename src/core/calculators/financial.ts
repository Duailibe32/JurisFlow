import {
  addMonthsIso,
  formatBrl,
  formatDateBr,
  formatPercent,
  monthIndex,
  monthOf,
  roundCents,
  roundFactor,
  toDayNumber,
} from './common';
import { INDEX_LABELS, MissingIndexCollector, type CorrectionIndexId, type IndexTable } from './indices';
import {
  CalculationInputError,
  type AppliedRule,
  type CalculationResult,
  type CalculationTotal,
  type IndexUsage,
  type MemorySection,
} from './types';

export interface FinancialInstallment {
  description: string;
  dueDate: string;
  amountCents: number;
}

export interface FinancialUpdateInput {
  mode: 'update';
  title?: string;
  baseDate: string;
  index: CorrectionIndexId | 'NONE';
  /** Só para SELIC: soma simples das taxas mensais (padrão) ou capitalização composta. */
  selicAccumulation?: 'simple' | 'compound';
  installments: FinancialInstallment[];
  interest: {
    type: 'none' | 'simple' | 'compound';
    monthlyRatePercent: number;
    startRule: 'due_date' | 'fixed_date';
    fixedStartDate?: string;
  };
  /** Multa (%) sobre o valor corrigido. */
  finePercent: number;
  /** Honorários (%) sobre o valor corrigido + juros + multa. */
  feesPercent: number;
  /** Cumprimento de sentença sem pagamento voluntário: multa de 10% + honorários de 10% (CPC, art. 523, § 1º). */
  art523: boolean;
}

export interface AmortizationInput {
  mode: 'amortization';
  title?: string;
  system: 'price' | 'sac';
  principalCents: number;
  monthlyRatePercent: number;
  installments: number;
  firstDueDate: string;
}

export type FinancialInput = FinancialUpdateInput | AmortizationInput;

export function calculateFinancial(input: FinancialInput, table: IndexTable): CalculationResult {
  return input.mode === 'amortization' ? calculateAmortization(input, table) : calculateUpdate(input, table);
}

function correctionFactor(
  input: FinancialUpdateInput,
  table: IndexTable,
  fromMonth: string,
  toExclusive: string,
  missing: MissingIndexCollector,
): number {
  if (input.index === 'NONE') return 1;
  if (input.index === 'SELIC' && (input.selicAccumulation ?? 'simple') === 'simple') {
    return 1 + table.simpleSum('SELIC', fromMonth, toExclusive, missing) / 100;
  }
  return table.compoundFactor(input.index, fromMonth, toExclusive, missing);
}

function calculateUpdate(input: FinancialUpdateInput, table: IndexTable): CalculationResult {
  if (input.installments.length === 0) throw new CalculationInputError('Informe ao menos uma parcela.');
  const missing = new MissingIndexCollector();
  const warnings: string[] = [];
  const baseMonth = monthOf(input.baseDate);
  const baseDay = toDayNumber(input.baseDate);
  const rate = input.interest.monthlyRatePercent / 100;

  if (input.interest.startRule === 'fixed_date' && !input.interest.fixedStartDate) {
    throw new CalculationInputError('Informe a data inicial dos juros (ex.: citação).');
  }
  if (input.index === 'SELIC' && input.interest.type !== 'none') {
    warnings.push(
      'A SELIC já engloba correção monetária e juros. Somar juros a ela pode gerar cobrança em duplicidade (STJ, Tema 99 e Tema 1.368); confira se é o caso.',
    );
  }

  let principal = 0;
  let corrected = 0;
  let interestTotal = 0;
  let minMonth = baseMonth;
  const rows: MemorySection['rows'] = [];

  for (const inst of input.installments) {
    if (!Number.isInteger(inst.amountCents) || inst.amountCents < 0) {
      throw new CalculationInputError(`Valor inválido na parcela "${inst.description}".`);
    }
    const dueMonth = monthOf(inst.dueDate);
    if (monthIndex(dueMonth) < monthIndex(minMonth)) minMonth = dueMonth;
    const future = toDayNumber(inst.dueDate) > baseDay;
    if (future) warnings.push(`A parcela "${inst.description}" vence depois da data do cálculo e não foi corrigida.`);
    const factor = future ? 1 : correctionFactor(input, table, dueMonth, baseMonth, missing);
    const correctedCents = roundCents(inst.amountCents * factor);

    let interestPercent = 0;
    if (input.interest.type !== 'none') {
      const startIso =
        input.interest.startRule === 'fixed_date' && input.interest.fixedStartDate
          ? toDayNumber(input.interest.fixedStartDate) > toDayNumber(inst.dueDate)
            ? input.interest.fixedStartDate
            : inst.dueDate
          : inst.dueDate;
      const days = Math.max(0, baseDay - toDayNumber(startIso));
      const months = days / 30;
      interestPercent =
        input.interest.type === 'simple' ? rate * months * 100 : (Math.pow(1 + rate, months) - 1) * 100;
    }
    const interestCents = roundCents((correctedCents * interestPercent) / 100);
    principal += inst.amountCents;
    corrected += correctedCents;
    interestTotal += interestCents;
    rows.push({
      description: inst.description,
      dueDate: inst.dueDate,
      original: inst.amountCents,
      factor: roundFactor(factor),
      corrected: correctedCents,
      interestPercent: roundFactor(interestPercent, 4),
      interest: interestCents,
      subtotal: correctedCents + interestCents,
    });
  }

  const fine = roundCents((corrected * input.finePercent) / 100);
  const subtotal = corrected + interestTotal + fine;
  const fees = roundCents((subtotal * input.feesPercent) / 100);
  const debt = subtotal + fees;
  const fine523 = input.art523 ? roundCents(debt * 0.1) : 0;
  const fees523 = input.art523 ? roundCents(debt * 0.1) : 0;
  const total = debt + fine523 + fees523;

  const sections: MemorySection[] = [
    {
      id: 'parcelas',
      title: 'Atualização parcela a parcela',
      columns: [
        { key: 'description', label: 'Parcela', type: 'text' },
        { key: 'dueDate', label: 'Vencimento', type: 'date' },
        { key: 'original', label: 'Valor original', type: 'money' },
        { key: 'factor', label: 'Fator de correção', type: 'factor' },
        { key: 'corrected', label: 'Valor corrigido', type: 'money' },
        { key: 'interestPercent', label: 'Juros (%)', type: 'percent' },
        { key: 'interest', label: 'Juros', type: 'money' },
        { key: 'subtotal', label: 'Subtotal', type: 'money' },
      ],
      rows,
      totalRow: {
        description: 'Total',
        original: principal,
        corrected,
        interest: interestTotal,
        subtotal: corrected + interestTotal,
      },
    },
  ];

  const summaryRows: MemorySection['rows'] = [
    { item: 'Valor corrigido', basis: '', value: corrected },
    { item: 'Juros', basis: '', value: interestTotal },
  ];
  if (input.finePercent > 0) {
    summaryRows.push({ item: `Multa de ${formatPercent(input.finePercent, 2)}`, basis: 'sobre o valor corrigido', value: fine });
  }
  if (input.feesPercent > 0) {
    summaryRows.push({
      item: `Honorários de ${formatPercent(input.feesPercent, 2)}`,
      basis: 'sobre corrigido + juros + multa',
      value: fees,
    });
  }
  if (input.art523) {
    summaryRows.push({ item: 'Multa de 10% (CPC, art. 523, § 1º)', basis: `sobre ${formatBrl(debt)}`, value: fine523 });
    summaryRows.push({
      item: 'Honorários de 10% (CPC, art. 523, § 1º)',
      basis: `sobre ${formatBrl(debt)}`,
      value: fees523,
    });
  }
  sections.push({
    id: 'composicao',
    title: 'Composição do débito',
    columns: [
      { key: 'item', label: 'Item', type: 'text' },
      { key: 'basis', label: 'Base', type: 'text' },
      { key: 'value', label: 'Valor', type: 'money' },
    ],
    rows: summaryRows,
    totalRow: { item: 'Total devido', value: total },
  });

  const rules: AppliedRule[] = [];
  const indices: IndexUsage[] = [];
  if (input.index === 'NONE') {
    rules.push({ basis: 'Escolha do usuário', text: 'Sem correção monetária.' });
  } else {
    const selicSimple = input.index === 'SELIC' && (input.selicAccumulation ?? 'simple') === 'simple';
    rules.push({
      basis: 'Convenção de cálculo',
      text: `Correção pelo ${INDEX_LABELS[input.index]}: ${
        selicSimple ? 'soma simples das taxas mensais' : 'variações mensais acumuladas (capitalização composta)'
      } do mês do vencimento até o mês anterior à data do cálculo (${formatDateBr(input.baseDate)}).`,
    });
    indices.push({ id: input.index, label: table.label(input.index), from: minMonth, to: monthOfPrev(baseMonth) });
  }
  if (input.interest.type !== 'none') {
    rules.push({
      basis: input.interest.startRule === 'fixed_date' ? 'Termo inicial informado' : 'Termo inicial no vencimento',
      text: `Juros ${input.interest.type === 'simple' ? 'simples' : 'compostos'} de ${formatPercent(
        input.interest.monthlyRatePercent,
        4,
      )} ao mês, pro rata die (mês de 30 dias), sobre o valor corrigido, contados ${
        input.interest.startRule === 'fixed_date' && input.interest.fixedStartDate
          ? `a partir de ${formatDateBr(input.interest.fixedStartDate)} (ou do vencimento, se posterior)`
          : 'a partir de cada vencimento'
      }.`,
    });
  }
  if (input.art523) {
    rules.push({
      basis: 'CPC, art. 523, § 1º',
      text: 'Sem pagamento voluntário em 15 dias, o débito é acrescido de multa de 10% e de honorários de 10%, ambos calculados sobre o débito.',
    });
  }

  const totals: CalculationTotal[] = [
    { label: 'Principal original', cents: principal },
    { label: 'Valor corrigido', cents: corrected },
    { label: 'Juros', cents: interestTotal },
  ];
  if (fine) totals.push({ label: 'Multa', cents: fine });
  if (fees) totals.push({ label: 'Honorários', cents: fees });
  if (input.art523) totals.push({ label: 'Acréscimos do art. 523 do CPC', cents: fine523 + fees523 });
  totals.push({ label: 'Total devido', cents: total, emphasis: true });

  return {
    kind: 'financial',
    title: input.title?.trim() || (input.art523 ? 'Cálculo de débito judicial (art. 523 do CPC)' : 'Atualização monetária'),
    baseDate: input.baseDate,
    inputSummary: [
      { label: 'Data do cálculo', value: formatDateBr(input.baseDate) },
      { label: 'Índice', value: input.index === 'NONE' ? 'Sem correção' : INDEX_LABELS[input.index] },
      {
        label: 'Juros',
        value:
          input.interest.type === 'none'
            ? 'Sem juros'
            : `${formatPercent(input.interest.monthlyRatePercent, 4)} a.m. (${input.interest.type === 'simple' ? 'simples' : 'compostos'})`,
      },
      { label: 'Parcelas', value: String(input.installments.length) },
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

function monthOfPrev(month: string): string {
  const idx = monthIndex(month) - 1;
  const y = Math.floor(idx / 12);
  return `${y}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

function calculateAmortization(input: AmortizationInput, table: IndexTable): CalculationResult {
  const n = input.installments;
  if (!Number.isInteger(n) || n < 1 || n > 600) throw new CalculationInputError('Número de parcelas deve estar entre 1 e 600.');
  if (!Number.isInteger(input.principalCents) || input.principalCents <= 0) {
    throw new CalculationInputError('Informe o valor financiado.');
  }
  const i = input.monthlyRatePercent / 100;
  if (i < 0) throw new CalculationInputError('A taxa de juros não pode ser negativa.');
  const rows: MemorySection['rows'] = [];
  let balance = input.principalCents;
  let totalPaid = 0;
  let totalInterest = 0;

  const pmt =
    input.system === 'price'
      ? i === 0
        ? input.principalCents / n
        : (input.principalCents * i) / (1 - Math.pow(1 + i, -n))
      : 0;
  const pmtCents = roundCents(pmt);
  const sacAmort = Math.floor(input.principalCents / n);

  for (let k = 1; k <= n; k += 1) {
    const interest = roundCents(balance * i);
    let amort: number;
    if (input.system === 'price') {
      amort = k === n ? balance : pmtCents - interest;
    } else {
      amort = k === n ? balance : sacAmort;
    }
    const payment = amort + interest;
    const opening = balance;
    balance -= amort;
    totalPaid += payment;
    totalInterest += interest;
    rows.push({
      number: k,
      dueDate: addMonthsIso(input.firstDueDate, k - 1),
      opening,
      interest,
      amortization: amort,
      payment,
      closing: balance,
    });
  }

  const label = input.system === 'price' ? 'Tabela Price (prestações iguais)' : 'SAC (amortizações constantes)';
  return {
    kind: 'financial',
    title: input.title?.trim() || `Parcelamento — ${label}`,
    baseDate: input.firstDueDate,
    inputSummary: [
      { label: 'Sistema', value: label },
      { label: 'Valor financiado', value: formatBrl(input.principalCents) },
      { label: 'Taxa', value: `${formatPercent(input.monthlyRatePercent, 4)} a.m.` },
      { label: 'Parcelas', value: String(n) },
      { label: 'Primeiro vencimento', value: formatDateBr(input.firstDueDate) },
    ],
    sections: [
      {
        id: 'tabela',
        title: label,
        columns: [
          { key: 'number', label: 'Nº', type: 'number' },
          { key: 'dueDate', label: 'Vencimento', type: 'date' },
          { key: 'opening', label: 'Saldo inicial', type: 'money' },
          { key: 'interest', label: 'Juros', type: 'money' },
          { key: 'amortization', label: 'Amortização', type: 'money' },
          { key: 'payment', label: 'Prestação', type: 'money' },
          { key: 'closing', label: 'Saldo final', type: 'money' },
        ],
        rows,
        totalRow: { number: null, interest: totalInterest, amortization: input.principalCents, payment: totalPaid },
      },
    ],
    totals: [
      { label: 'Valor financiado', cents: input.principalCents },
      { label: 'Total de juros', cents: totalInterest },
      { label: 'Total pago', cents: totalPaid, emphasis: true },
    ],
    rules: [
      input.system === 'price'
        ? {
            basis: 'Sistema Francês (Price)',
            text: 'Prestação constante PMT = P·i / (1 − (1 + i)^−n); juros do mês = saldo devedor × taxa, arredondados ao centavo; a última parcela absorve a diferença de arredondamento.',
          }
        : {
            basis: 'Sistema de Amortização Constante (SAC)',
            text: 'Amortização constante = P / n (centavos restantes na última parcela); juros do mês = saldo devedor × taxa.',
          },
    ],
    indices: [],
    indicesVersion: table.version,
    warnings: [],
    requiresLawyerReview: true,
  };
}
