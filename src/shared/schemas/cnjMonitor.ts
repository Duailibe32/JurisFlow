import { z } from 'zod';
import type { ExtractedHearing } from '@core/deadlines/hearingExtractor';
import type { CountingRegime } from '@core/deadlines/calculator';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;

export const oabEntrySchema = z.object({
  numero: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, '').replace(/^0+/, ''))
    .pipe(z.string().min(1, 'Informe o número da OAB.').max(7, 'Número da OAB inválido.')),
  uf: z.enum(UFS, { message: 'UF da OAB inválida.' }),
});
export type OabEntry = z.infer<typeof oabEntrySchema>;

export const cnjMonitorConfigUpdateSchema = z
  .object({
    enabled: z.boolean(),
    autoDaily: z.boolean(),
    oabs: z.array(oabEntrySchema).max(10),
    /** Exigido para ligar o monitoramento: consulta externa só com consentimento explícito. */
    consentConfirmed: z.boolean().default(false),
  })
  .refine((v) => !v.enabled || v.consentConfirmed, {
    message: 'Para ligar o monitoramento é preciso autorizar a consulta ao CNJ.',
    path: ['consentConfirmed'],
  });
export type CnjMonitorConfigUpdateInput = z.infer<typeof cnjMonitorConfigUpdateSchema>;

export const djenListSchema = z.object({
  status: z.enum(['open', 'new', 'read', 'dismissed', 'all']).default('open'),
  search: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(500).default(200),
});
export type DjenListInput = z.infer<typeof djenListSchema>;

export const djenLinkSchema = z.object({
  id: z.string().min(1),
  processId: z.string().min(1).nullable(),
});

export const djenStatusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['new', 'read', 'dismissed']),
});

export const djenMarkActionSchema = z
  .object({
    id: z.string().min(1),
    deadlineId: z.string().min(1).optional(),
    hearingId: z.string().min(1).optional(),
  })
  .refine((v) => Boolean(v.deadlineId || v.hearingId), { message: 'Informe o prazo ou a audiência criada.' });

export interface CnjMonitorConfigDto {
  enabled: boolean;
  autoDaily: boolean;
  oabs: OabEntry[];
  /** OAB do advogado do escritório, sugerida para cadastro (não é usada sem confirmação). */
  suggestedOabs: OabEntry[];
  lastRunAt: string | null;
  lastRunMessage: string;
  lastRunError: string;
  lastOabCheckDate: string | null;
  lastDailyRunDate: string | null;
  monitoredProcesses: number;
}

export interface CnjMonitorRunResultDto {
  mode: 'manual' | 'daily';
  newCount: number;
  duplicateCount: number;
  linkedCount: number;
  hearingSuggestions: number;
  processesSynced: number;
  processesFailed: number;
  errors: string[];
  message: string;
}

export interface DjenSuggestedDeadlineDto {
  title: string;
  deadlineType: string;
  initialEventDate: string | null;
  amount: number;
  unit: 'days' | 'hours';
  regime: CountingRegime;
  warnings: string[];
}

export interface DjenCommunicationDto {
  id: string;
  externalId: string;
  cnjDigits: string;
  cnjMasked: string;
  tribunal: string;
  kind: string;
  organ: string;
  legalClass: string;
  documentType: string;
  publishedAt: string;
  body: string;
  link: string | null;
  matchedOab: string;
  requiresDeadline: boolean;
  hearing: ExtractedHearing | null;
  suggestedDeadline: DjenSuggestedDeadlineDto | null;
  status: 'new' | 'read' | 'dismissed';
  processId: string | null;
  processNumber: string | null;
  caseId: string | null;
  caseTitle: string | null;
  clientId: string | null;
  clientName: string | null;
  deadlineId: string | null;
  hearingId: string | null;
}
