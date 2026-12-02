/** Contrato comum do resultado de qualquer calculadora jurídica (memória de cálculo). */

export type CalculationKind = 'financial' | 'labor' | 'social_security';

export type MemoryColumnType = 'text' | 'money' | 'percent' | 'factor' | 'number' | 'date' | 'month';

export interface MemoryColumn {
  key: string;
  label: string;
  type: MemoryColumnType;
}

export type MemoryCell = string | number | null;

export interface MemorySection {
  id: string;
  title: string;
  description?: string;
  columns: MemoryColumn[];
  rows: Array<Record<string, MemoryCell>>;
  /** Linha de total opcional (mesmas chaves das colunas). */
  totalRow?: Record<string, MemoryCell>;
}

export interface CalculationTotal {
  label: string;
  cents: number;
  emphasis?: boolean;
}

export interface AppliedRule {
  /** Fundamento legal ou jurisprudencial (ex.: "CLT, art. 477"). */
  basis: string;
  text: string;
}

export interface IndexUsage {
  id: string;
  label: string;
  from: string;
  to: string;
}

export interface CalculationResult {
  kind: CalculationKind;
  title: string;
  /** Data-base do cálculo (AAAA-MM-DD). */
  baseDate: string;
  inputSummary: Array<{ label: string; value: string }>;
  sections: MemorySection[];
  totals: CalculationTotal[];
  rules: AppliedRule[];
  indices: IndexUsage[];
  indicesVersion: string;
  warnings: string[];
  /** Sempre verdadeiro: cálculo jurídico exige conferência do advogado. */
  requiresLawyerReview: true;
}

export const LAWYER_REVIEW_NOTICE =
  'Cálculo gerado automaticamente a partir dos dados informados. Exige conferência do advogado antes de qualquer uso, protocolo ou envio. Confira as regras, os índices e as datas indicados nesta memória.';

export class CalculationInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CalculationInputError';
  }
}
