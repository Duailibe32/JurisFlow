import { calculateFinancial, type FinancialInput } from './financial';
import type { IndexTable } from './indices';
import { calculateLabor, type LaborInput } from './labor';
import { calculateSocialSecurity, type SocialSecurityInput } from './socialSecurity';
import type { CalculationResult } from './types';

export type CalculationRequest =
  | { kind: 'financial'; input: FinancialInput }
  | { kind: 'labor'; input: LaborInput }
  | { kind: 'social_security'; input: SocialSecurityInput };

export function runCalculation(request: CalculationRequest, table: IndexTable): CalculationResult {
  switch (request.kind) {
    case 'financial':
      return calculateFinancial(request.input, table);
    case 'labor':
      return calculateLabor(request.input, table);
    case 'social_security':
      return calculateSocialSecurity(request.input, table);
  }
}

/** Valor principal do resultado (total destacado ou último total). */
export function headlineTotalCents(result: CalculationResult): number {
  const emphasis = result.totals.find((t) => t.emphasis);
  return (emphasis ?? result.totals[result.totals.length - 1])?.cents ?? 0;
}

export * from './types';
