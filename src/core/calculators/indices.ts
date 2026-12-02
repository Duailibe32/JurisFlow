import embeddedDataset from './data/economicIndices.json';
import { monthFromIndex, monthIndex, type MonthKey, reaisToCents } from './common';

export const INDEX_IDS = ['IPCA', 'IPCA_E', 'INPC', 'IGPM', 'SELIC', 'TR', 'POUPANCA', 'SALARIO_MINIMO'] as const;
export type IndexId = (typeof INDEX_IDS)[number];

/** Índices de correção que o usuário pode escolher na calculadora financeira. */
export const CORRECTION_INDEX_IDS = ['IPCA', 'IPCA_E', 'INPC', 'IGPM', 'SELIC', 'TR'] as const;
export type CorrectionIndexId = (typeof CORRECTION_INDEX_IDS)[number];

export interface EconomicSeries {
  label: string;
  sgsCode: string;
  unit: 'percent' | 'brl';
  firstMonth: string | null;
  lastMonth: string | null;
  values: Record<string, number>;
}

export interface EconomicIndexDataset {
  version: string;
  generatedAt: string;
  source: string;
  series: Record<IndexId, EconomicSeries>;
}

/** Códigos das séries no SGS do Banco Central (mesma configuração de scripts/fetch-economic-indices.mjs). */
export const SGS_SERIES: ReadonlyArray<{
  id: IndexId;
  code: number;
  codeFrom201206?: number;
  kind: 'monthly' | 'daily-first';
  unit: 'percent' | 'brl';
  label: string;
  dropCurrentMonth?: boolean;
}> = [
  { id: 'IPCA', code: 433, kind: 'monthly', unit: 'percent', label: 'IPCA (IBGE)' },
  { id: 'IPCA_E', code: 10764, kind: 'monthly', unit: 'percent', label: 'IPCA-E (IBGE)' },
  { id: 'INPC', code: 188, kind: 'monthly', unit: 'percent', label: 'INPC (IBGE)' },
  { id: 'IGPM', code: 189, kind: 'monthly', unit: 'percent', label: 'IGP-M (FGV)' },
  {
    id: 'SELIC',
    code: 4390,
    kind: 'monthly',
    unit: 'percent',
    label: 'SELIC acumulada no mês (BCB)',
    dropCurrentMonth: true,
  },
  { id: 'TR', code: 7811, kind: 'monthly', unit: 'percent', label: 'TR mensal, período iniciado no dia 1 (BCB)' },
  {
    id: 'POUPANCA',
    code: 25,
    codeFrom201206: 195,
    kind: 'daily-first',
    unit: 'percent',
    label: 'Rendimento da poupança, aniversário no dia 1 (BCB 25 até 05/2012; 195 desde 06/2012)',
  },
  { id: 'SALARIO_MINIMO', code: 1619, kind: 'monthly', unit: 'brl', label: 'Salário mínimo vigente (BCB)' },
];

export const INDEX_LABELS: Record<IndexId, string> = {
  IPCA: 'IPCA',
  IPCA_E: 'IPCA-E',
  INPC: 'INPC',
  IGPM: 'IGP-M',
  SELIC: 'SELIC',
  TR: 'TR',
  POUPANCA: 'Poupança',
  SALARIO_MINIMO: 'Salário mínimo',
};

export function getEmbeddedDataset(): EconomicIndexDataset {
  return embeddedDataset as unknown as EconomicIndexDataset;
}

/**
 * Junta a tabela embutida com uma atualização baixada pelo usuário: os meses da atualização
 * prevalecem; os demais continuam os da tabela embutida.
 */
export function mergeDatasets(base: EconomicIndexDataset, update: EconomicIndexDataset | null): EconomicIndexDataset {
  if (!update) return base;
  const series = {} as Record<IndexId, EconomicSeries>;
  for (const id of INDEX_IDS) {
    const a = base.series[id];
    const b = update.series[id];
    const values = { ...(a?.values ?? {}), ...(b?.values ?? {}) };
    const keys = Object.keys(values).sort();
    series[id] = {
      label: b?.label ?? a?.label ?? id,
      sgsCode: b?.sgsCode ?? a?.sgsCode ?? '',
      unit: b?.unit ?? a?.unit ?? 'percent',
      firstMonth: keys[0] ?? null,
      lastMonth: keys[keys.length - 1] ?? null,
      values,
    };
  }
  return { version: update.version, generatedAt: update.generatedAt, source: update.source, series };
}

/** Registro de meses sem índice publicado encontrados durante um cálculo. */
export class MissingIndexCollector {
  private readonly missing = new Map<IndexId, Set<MonthKey>>();

  add(id: IndexId, month: MonthKey): void {
    const set = this.missing.get(id) ?? new Set<MonthKey>();
    set.add(month);
    this.missing.set(id, set);
  }

  warnings(): string[] {
    const out: string[] = [];
    for (const [id, months] of this.missing) {
      const list = [...months].sort();
      const shown = list.length > 6 ? `${list.slice(0, 3).join(', ')} … ${list.slice(-2).join(', ')}` : list.join(', ');
      out.push(
        `${INDEX_LABELS[id]}: ${list.length} mês(es) sem índice na tabela (${shown}). Esses meses foram considerados com variação zero; atualize os índices ou confira o resultado.`,
      );
    }
    return out;
  }
}

export class IndexTable {
  constructor(readonly dataset: EconomicIndexDataset) {}

  get version(): string {
    return this.dataset.version;
  }

  label(id: IndexId): string {
    return this.dataset.series[id]?.label ?? INDEX_LABELS[id];
  }

  lastMonth(id: IndexId): string | null {
    return this.dataset.series[id]?.lastMonth ?? null;
  }

  /** Variação mensal em percentual, ou `undefined` se o mês não estiver na tabela. */
  rate(id: IndexId, month: MonthKey): number | undefined {
    const v = this.dataset.series[id]?.values[month];
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  }

  private rateOrZero(id: IndexId, month: MonthKey, missing?: MissingIndexCollector): number {
    const v = this.rate(id, month);
    if (v === undefined) {
      missing?.add(id, month);
      return 0;
    }
    return v;
  }

  /** Fator composto Π(1 + i/100) dos meses [from, toExclusive). Retorna 1 se o intervalo for vazio. */
  compoundFactor(id: IndexId, from: MonthKey, toExclusive: MonthKey, missing?: MissingIndexCollector): number {
    let factor = 1;
    for (let i = monthIndex(from); i < monthIndex(toExclusive); i += 1) {
      factor *= 1 + this.rateOrZero(id, monthFromIdx(i), missing) / 100;
    }
    return factor;
  }

  /** Soma simples das taxas (em %) dos meses [from, toExclusive). */
  simpleSum(id: IndexId, from: MonthKey, toExclusive: MonthKey, missing?: MissingIndexCollector): number {
    let sum = 0;
    for (let i = monthIndex(from); i < monthIndex(toExclusive); i += 1) {
      sum += this.rateOrZero(id, monthFromIdx(i), missing);
    }
    return sum;
  }

  /**
   * Parcela de juros da poupança no mês (%), isto é, rendimento descontada a TR:
   * ((1 + poupança) / (1 + TR) − 1). Usada nos juros de mora da Fazenda Pública (Lei 9.494/97, art. 1º-F).
   */
  savingsInterest(month: MonthKey, missing?: MissingIndexCollector): number {
    const p = this.rateOrZero('POUPANCA', month, missing);
    const tr = this.rateOrZero('TR', month, missing);
    return ((1 + p / 100) / (1 + tr / 100) - 1) * 100;
  }

  /** Taxa legal do art. 406, § 1º, do Código Civil (Lei 14.905/2024): SELIC − IPCA do mês, nunca negativa. */
  legalRateCc406(month: MonthKey, missing?: MissingIndexCollector): number {
    const selic = this.rateOrZero('SELIC', month, missing);
    const ipca = this.rateOrZero('IPCA', month, missing);
    return Math.max(0, selic - ipca);
  }

  /** Salário mínimo vigente na competência, em centavos. Usa o último valor conhecido se o mês faltar. */
  minimumWageCents(month: MonthKey, missing?: MissingIndexCollector): number {
    const v = this.rate('SALARIO_MINIMO', month);
    if (v !== undefined) return reaisToCents(v);
    missing?.add('SALARIO_MINIMO', month);
    const last = this.lastMonth('SALARIO_MINIMO');
    if (last && monthIndex(month) > monthIndex(last)) {
      return reaisToCents(this.rate('SALARIO_MINIMO', last) ?? 0);
    }
    return 0;
  }
}

function monthFromIdx(i: number): MonthKey {
  return monthFromIndex(i);
}

export function createDefaultIndexTable(update: EconomicIndexDataset | null = null): IndexTable {
  return new IndexTable(mergeDatasets(getEmbeddedDataset(), update));
}
