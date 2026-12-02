import { z } from 'zod';
import type { CountingRegime } from '@core/deadlines/calculator';
import type { CommunicationRecordDto } from './productivity';

export const personTypeSchema = z.enum(['PF', 'PJ']);
export const prioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);
export const clientStatusSchema = z.enum(['active', 'inactive', 'archived']);
export const processKindSchema = z.enum(['judicial', 'administrative']);
export const partyRoleSchema = z.enum([
  'author',
  'defendant',
  'adverse',
  'witness',
  'representative',
  'third_party',
]);

export const clientContactInputSchema = z.object({
  contactType: z.enum(['phone', 'whatsapp', 'email', 'other']),
  value: z.string().trim().min(2).max(150),
  label: z.string().trim().max(40).default('Principal'),
  isPrimary: z.boolean().default(false),
});

export const clientCreateSchema = z.object({
  personType: personTypeSchema.default('PF'),
  fullName: z.string().trim().min(2, 'Informe o nome completo ou razão social.').max(160),
  socialName: z.string().trim().max(160).default(''),
  cpfCnpj: z.string().trim().max(24).default(''),
  rg: z.string().trim().max(30).default(''),
  rgIssuer: z.string().trim().max(30).default(''),
  birthDate: z.string().trim().max(20).nullable().default(null),
  nationality: z.string().trim().max(60).default('Brasileira'),
  maritalStatus: z.string().trim().max(40).default(''),
  profession: z.string().trim().max(80).default(''),
  address: z.string().trim().max(300).default(''),
  cep: z.string().trim().max(12).default(''),
  legalRepresentative: z.string().trim().max(160).default(''),
  leadSource: z.string().trim().max(80).default(''),
  firstAttendanceAt: z.string().trim().max(30).nullable().default(null),
  status: clientStatusSchema.default('active'),
  notes: z.string().trim().max(2000).default(''),
  contacts: z.array(clientContactInputSchema).default([]),
});

export type ClientCreateInput = z.infer<typeof clientCreateSchema>;

export const clientUpdateSchema = clientCreateSchema.extend({
  id: z.string().min(1),
});
export type ClientUpdateInput = z.infer<typeof clientUpdateSchema>;

export const clientListQuerySchema = z.object({
  search: z.string().trim().default(''),
  status: z.enum(['all', 'active', 'inactive', 'archived']).default('all'),
  legalAreaId: z.string().optional(),
});

export const conflictCheckInputSchema = z.object({
  fullName: z.string().trim().default(''),
  cpfCnpj: z.string().trim().default(''),
  excludeClientId: z.string().optional(),
});

export const casePartyInputSchema = z.object({
  roleInCase: partyRoleSchema,
  name: z.string().trim().min(2, 'Informe o nome da parte.').max(160),
  cpfCnpj: z.string().trim().max(24).default(''),
  notes: z.string().trim().max(500).default(''),
});

export const caseCreateSchema = z.object({
  clientId: z.string().min(1, 'Selecione o cliente.'),
  legalAreaId: z.string().min(1, 'Selecione a área jurídica.'),
  title: z.string().trim().min(3, 'Informe o título do caso.').max(180),
  demandType: z.string().trim().max(120).default(''),
  factsSummary: z.string().trim().max(5000).default(''),
  clientGoal: z.string().trim().max(1000).default(''),
  preliminaryBasis: z.string().trim().max(3000).default(''),
  existingEvidence: z.string().trim().max(2000).default(''),
  missingEvidence: z.string().trim().max(2000).default(''),
  strategy: z.string().trim().max(2000).default(''),
  risks: z.string().trim().max(2000).default(''),
  estimatedValueCents: z.number().int().min(0).default(0),
  stage: z.string().trim().min(1).default('new_attendance'),
  priority: prioritySchema.default('medium'),
  nextAction: z.string().trim().max(300).default(''),
  parties: z.array(casePartyInputSchema).default([]),
  createKanbanCard: z.boolean().default(true),
  boardId: z.string().optional(),
});
export type CaseCreateInput = z.infer<typeof caseCreateSchema>;

export const caseUpdateSchema = caseCreateSchema
  .omit({ createKanbanCard: true, boardId: true })
  .extend({
    id: z.string().min(1),
    status: z.enum(['active', 'suspended', 'finished', 'archived']).default('active'),
  });
export type CaseUpdateInput = z.infer<typeof caseUpdateSchema>;

export const caseListQuerySchema = z.object({
  search: z.string().trim().default(''),
  clientId: z.string().optional(),
  legalAreaId: z.string().optional(),
  status: z.string().default('all'),
});

export const processCreateSchema = z.object({
  caseId: z.string().min(1, 'Selecione o caso jurídico.'),
  processKind: processKindSchema.default('judicial'),
  cnjNumber: z.string().trim().max(40).default(''),
  adminNumber: z.string().trim().max(60).default(''),
  courtOrOrgan: z.string().trim().max(140).default(''),
  comarca: z.string().trim().max(100).default(''),
  varaOrUnit: z.string().trim().max(140).default(''),
  instance: z.string().trim().max(40).default('1º Grau'),
  legalClass: z.string().trim().max(120).default(''),
  subject: z.string().trim().max(200).default(''),
  partiesSummary: z.string().trim().max(500).default(''),
  lawyersSummary: z.string().trim().max(500).default(''),
  causeValueCents: z.number().int().min(0).default(0),
  filedAt: z.string().trim().max(30).nullable().default(null),
  status: z
    .enum([
      'awaiting_filing',
      'active',
      'suspended',
      'appeal',
      'finished',
      'archived',
    ])
    .default('awaiting_filing'),
  nextAction: z.string().trim().max(300).default(''),
  officialUrl: z
    .string()
    .trim()
    .refine(
      (v) => v === '' || v.startsWith('https://') || v.startsWith('http://'),
      'URL deve iniciar com http:// ou https://',
    )
    .default(''),
});
export type ProcessCreateInput = z.infer<typeof processCreateSchema>;

export const processUpdateSchema = processCreateSchema.extend({
  id: z.string().min(1),
});
export type ProcessUpdateInput = z.infer<typeof processUpdateSchema>;

export const processListQuerySchema = z.object({
  processKind: z.enum(['all', 'judicial', 'administrative']).default('all'),
  search: z.string().trim().default(''),
  caseId: z.string().optional(),
  clientId: z.string().optional(),
  status: z.string().default('all'),
});

export const processFilingSchema = z.object({
  processId: z.string().min(1),
  filedAt: z.string().trim().min(4, 'Informe a data do protocolo.'),
  protocolNumber: z.string().trim().max(80).default(''),
  notes: z.string().trim().max(1000).default(''),
});

export const processMovementCreateSchema = z.object({
  processId: z.string().min(1),
  movementDate: z.string().trim().min(4, 'Informe a data da movimentação.'),
  title: z.string().trim().min(2, 'Informe o título da movimentação.').max(200),
  description: z.string().trim().max(3000).default(''),
  requiresDeadline: z.boolean().default(false),
});

// === DTOs ===

export interface ClientContactDto {
  id: string;
  contactType: 'phone' | 'whatsapp' | 'email' | 'other';
  value: string;
  label: string;
  isPrimary: boolean;
}

export interface ClientSummaryDto {
  id: string;
  internalCode: string;
  personType: 'PF' | 'PJ';
  fullName: string;
  socialName: string;
  cpfCnpjFormatted: string;
  primaryPhone: string;
  primaryEmail: string;
  status: string;
  casesCount: number;
  areas: Array<{ id: string; name: string; colorHex: string }>;
  createdAt: string;
}

export interface ConflictAlertDto {
  type: 'exact_cpf' | 'similar_name' | 'adverse_party';
  severity: 'danger' | 'warning';
  message: string;
  relatedId: string;
  relatedLabel: string;
}

export interface ClientDetailDto extends ClientSummaryDto {
  cpfCnpjNormalized: string | null;
  rg: string;
  rgIssuer: string;
  birthDate: string | null;
  nationality: string;
  maritalStatus: string;
  profession: string;
  address: string;
  cep: string;
  legalRepresentative: string;
  leadSource: string;
  firstAttendanceAt: string | null;
  notes: string;
  updatedAt: string;
  contacts: ClientContactDto[];
  conflicts: ConflictAlertDto[];
}

export interface CasePartyDto {
  id: string;
  roleInCase: string;
  name: string;
  cpfCnpjNormalized: string | null;
  notes: string;
}

export interface LegalCaseDto {
  id: string;
  caseCode: string;
  clientId: string;
  clientName: string;
  legalAreaId: string;
  legalAreaName: string;
  legalAreaColor: string;
  title: string;
  demandType: string;
  factsSummary: string;
  clientGoal: string;
  preliminaryBasis: string;
  existingEvidence: string;
  missingEvidence: string;
  strategy: string;
  risks: string;
  estimatedValueCents: number;
  stage: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  nextAction: string;
  status: string;
  processesCount: number;
  parties: CasePartyDto[];
  createdAt: string;
  updatedAt: string;
}

export interface ProcessMovementDto {
  id: string;
  processId: string;
  movementDate: string;
  title: string;
  description: string;
  source: string;
  requiresDeadline: boolean;
  createdAt: string;
}

export interface ProcessDto {
  id: string;
  caseId: string;
  caseCode: string;
  caseTitle: string;
  clientId: string;
  clientName: string;
  legalAreaName: string;
  processKind: 'judicial' | 'administrative';
  cnjNumber: string;
  adminNumber: string;
  courtOrOrgan: string;
  comarca: string;
  varaOrUnit: string;
  instance: string;
  legalClass: string;
  subject: string;
  partiesSummary: string;
  lawyersSummary: string;
  causeValueCents: number;
  filedAt: string | null;
  lastMovementAt: string | null;
  status: string;
  nextAction: string;
  officialUrl: string;
  movements: ProcessMovementDto[];
  createdAt: string;
  updatedAt: string;
}

export const datajudConfigUpdateSchema = z.object({
  enabled: z.boolean(),
  customApiKey: z.string().trim().max(300).nullable().optional(),
});
export type DatajudConfigUpdateInput = z.infer<typeof datajudConfigUpdateSchema>;

export const datajudSyncProcessSchema = z.object({
  processId: z.string().min(1),
  consentConfirmed: z.boolean().default(false),
});
export type DatajudSyncProcessInput = z.infer<typeof datajudSyncProcessSchema>;

export interface DatajudConfigDto {
  enabled: boolean;
  usingCustomKey: boolean;
  apiKeyHint: string;
  lastSyncedAt: string | null;
}

export interface DatajudSyncResultDto {
  process: ProcessDto;
  found: boolean;
  tribunalCode: string;
  alias: string;
  suggestedRegime: CountingRegime;
  importedCount: number;
  skippedDuplicatesCount: number;
  deadlineSuggestionsCount: number;
  updatedMetadataFields: string[];
  message: string;
}

export const clientReportGenerateSchema = z.object({
  processId: z.string().min(1),
  maxMovements: z.number().int().min(1).max(50).default(12),
  includeUpcomingHearings: z.boolean().default(true),
  includeTechnicalReference: z.boolean().default(true),
  customNote: z.string().trim().max(1000).default(''),
  saveToVault: z.boolean().default(true),
  exportTargetPath: z.string().nullable().default(null),
  prepareCommunicationChannel: z.enum(['whatsapp', 'email']).nullable().default(null),
});
export type ClientReportGenerateInput = z.input<typeof clientReportGenerateSchema>;

export interface ClientReportResultDto {
  processId: string;
  clientId: string;
  caseId: string;
  filename: string;
  byteSize: number;
  pageCount: number;
  documentId: string | null;
  exportedPath: string | null;
  plainSummaryText: string;
  translatedMovementsCount: number;
  upcomingHearingsCount: number;
  communication: CommunicationRecordDto | null;
}

export const cepLookupInputSchema = z.object({
  cep: z.string().trim().min(8, 'Informe um CEP com 8 dígitos.').max(12),
});

export const cnpjLookupInputSchema = z.object({
  cnpj: z.string().trim().min(14, 'Informe um CNPJ com 14 dígitos.').max(24),
});

export interface CepLookupResultDto {
  cep: string;
  street: string;
  neighborhood: string;
  city: string;
  state: string;
  formattedAddress: string;
  provider: 'BrasilAPI' | 'ViaCEP';
}

export interface CnpjLookupResultDto {
  cnpj: string;
  legalName: string;
  tradeName: string;
  registrationStatus: string;
  mainActivity: string;
  cep: string;
  formattedAddress: string;
  phone: string;
  email: string;
  legalRepresentative: string;
  provider: 'BrasilAPI' | 'ReceitaWS';
}

export type CaseTimelineEventKind =
  | 'appointment'
  | 'document'
  | 'movement'
  | 'deadline'
  | 'hearing'
  | 'finance'
  | 'communication'
  | 'time_entry';

export interface CaseTimelineEventDto {
  id: string;
  kind: CaseTimelineEventKind;
  occurredAt: string;
  title: string;
  subtitle: string;
  statusLabel?: string;
  badgeTone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
}

export interface CaseUnifiedTimelineDto {
  caseItem: LegalCaseDto;
  counts: Record<CaseTimelineEventKind, number>;
  totalEvents: number;
  events: CaseTimelineEventDto[];
}
