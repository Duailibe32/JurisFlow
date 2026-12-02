import { z } from 'zod';
import type { CalculationResult } from '@core/calculators/types';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida (use AAAA-MM-DD).')
  .refine((v) => {
    const [y, m, d] = v.split('-').map(Number) as [number, number, number];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && y >= 1900 && y <= 2200;
  }, 'Data inválida.');
const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Competência inválida (use AAAA-MM).');
const cents = z.number().int('Valor em centavos deve ser inteiro.').min(0).max(1_000_000_000_000);
const percent = z.number().min(0).max(1000);
const hours = z.number().min(0).max(744);
const text = (max: number) => z.string().trim().max(max);

export const financialInputSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('update'),
    title: text(200).optional(),
    baseDate: isoDate,
    index: z.enum(['IPCA', 'IPCA_E', 'INPC', 'IGPM', 'SELIC', 'TR', 'NONE']),
    selicAccumulation: z.enum(['simple', 'compound']).optional(),
    installments: z
      .array(z.object({ description: text(200).min(1, 'Descreva a parcela.'), dueDate: isoDate, amountCents: cents }))
      .min(1, 'Informe ao menos uma parcela.')
      .max(600),
    interest: z.object({
      type: z.enum(['none', 'simple', 'compound']),
      monthlyRatePercent: percent,
      startRule: z.enum(['due_date', 'fixed_date']),
      fixedStartDate: isoDate.optional(),
    }),
    finePercent: percent,
    feesPercent: percent,
    art523: z.boolean(),
  }),
  z.object({
    mode: z.literal('amortization'),
    title: text(200).optional(),
    system: z.enum(['price', 'sac']),
    principalCents: cents.min(1),
    monthlyRatePercent: percent,
    installments: z.number().int().min(1).max(600),
    firstDueDate: isoDate,
  }),
]);

export const laborInputSchema = z.object({
  title: text(200).optional(),
  baseDate: isoDate,
  admissionDate: isoDate,
  terminationDate: isoDate,
  monthlySalaryCents: cents.min(1, 'Informe o salário mensal.'),
  averageVariableCents: cents.optional(),
  includeRescission: z.boolean(),
  terminationType: z.enum(['without_cause', 'resignation', 'just_cause', 'mutual_agreement', 'fixed_term_end']),
  noticeMode: z.enum(['indemnified', 'worked', 'waived']),
  expiredVacationPeriods: z.number().int().min(0).max(10),
  doubleVacationPeriods: z.number().int().min(0).max(10),
  thirteenthAdvancePaidCents: cents.optional(),
  fgtsBalanceCents: cents.nullable().optional(),
  overtime: z
    .object({
      months: z
        .array(
          z.object({
            month: monthKey,
            salaryCents: cents.optional(),
            he50Hours: hours,
            he100Hours: hours,
            nightHours: hours,
          }),
        )
        .max(600),
      divisor: z.number().min(1).max(400),
      unhealthyGrade: z.union([z.literal(0), z.literal(10), z.literal(20), z.literal(40)]),
      hazardous: z.boolean(),
      fgtsFinePercent: z.union([z.literal(0), z.literal(20), z.literal(40)]),
      reflectOnNotice: z.boolean(),
    })
    .nullable()
    .optional(),
  correction: z
    .object({
      enabled: z.boolean(),
      filingDate: isoDate,
      regime: z.enum(['tst_2024', 'adc58']),
      preJudicialTrInterest: z.boolean(),
    })
    .nullable()
    .optional(),
});

export const socialSecurityInputSchema = z.object({
  title: text(200).optional(),
  sex: z.enum(['M', 'F']),
  birthDate: isoDate,
  derDate: isoDate,
  baseDate: isoDate,
  periods: z
    .array(
      z.object({
        description: text(200).min(1, 'Descreva o período.'),
        start: isoDate,
        end: isoDate,
        type: z.enum(['common', 'special25', 'special20', 'special15']),
      }),
    )
    .min(1, 'Informe ao menos um período de contribuição.')
    .max(200),
  salaries: z.array(z.object({ month: monthKey, cents })).max(1000),
  lifeExpectancyYears: z.number().min(1).max(60).nullable().optional(),
  arrears: z
    .object({
      enabled: z.boolean(),
      dib: isoDate,
      endDate: isoDate,
      citationDate: isoDate,
      rmiCents: cents.nullable().optional(),
    })
    .nullable()
    .optional(),
});

export const calculationRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('financial'), input: financialInputSchema }),
  z.object({ kind: z.literal('labor'), input: laborInputSchema }),
  z.object({ kind: z.literal('social_security'), input: socialSecurityInputSchema }),
]);
export type CalculationRequestInput = z.infer<typeof calculationRequestSchema>;

const optionalId = z.string().min(1).max(80).nullable().optional();

export const calculationSaveSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  title: text(200).min(1, 'Dê um título ao cálculo.'),
  notes: text(4000).optional(),
  request: calculationRequestSchema,
  clientId: optionalId,
  caseId: optionalId,
  processId: optionalId,
});
export type CalculationSaveInput = z.infer<typeof calculationSaveSchema>;

export const calculationListSchema = z
  .object({
    kind: z.enum(['all', 'financial', 'labor', 'social_security']).default('all'),
    clientId: z.string().max(80).optional(),
    caseId: z.string().max(80).optional(),
    processId: z.string().max(80).optional(),
    search: z.string().max(200).optional(),
  })
  .optional();

export const calculationExportSchema = z.object({
  id: z.string().min(1).max(80),
  format: z.enum(['pdf', 'csv', 'xlsx']),
  targetPath: z.string().min(1).max(1024),
  letterheadId: z.string().min(1).max(80).nullable().optional(),
});

export const economicIndexUpdateSchema = z.object({
  /** O usuário precisa confirmar explicitamente a consulta à internet. */
  consent: z.literal(true, { message: 'Confirme a consulta ao Banco Central para atualizar os índices.' }),
});

export interface LegalCalculationSummaryDto {
  id: string;
  kind: 'financial' | 'labor' | 'social_security';
  title: string;
  totalCents: number;
  baseDate: string;
  indicesVersion: string;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseTitle: string | null;
  processId: string | null;
  processNumber: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LegalCalculationDto extends LegalCalculationSummaryDto {
  notes: string;
  request: CalculationRequestInput;
  result: CalculationResult;
}

export interface EconomicIndexStatusDto {
  version: string;
  generatedAt: string;
  source: string;
  origin: 'embedded' | 'downloaded';
  series: Array<{ id: string; label: string; sgsCode: string; firstMonth: string | null; lastMonth: string | null }>;
}
