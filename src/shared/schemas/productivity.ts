import { z } from 'zod';

// =============================================================================
// F6-01: Atendimento ao Cliente
// =============================================================================

export const appointmentChannelSchema = z.enum(['presencial', 'video', 'telefone', 'whatsapp']);
export const appointmentStatusSchema = z.enum([
  'agendado',
  'em_andamento',
  'realizado',
  'convertido',
  'cancelado',
]);

export const appointmentCreateSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).nullable().optional(),
  legalAreaId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(2, 'Informe o título do atendimento.').max(200),
  prospectName: z.string().trim().max(180).optional().default(''),
  prospectPhone: z.string().trim().max(60).optional().default(''),
  channel: appointmentChannelSchema.optional().default('presencial'),
  attendanceAt: z.string().trim().min(10, 'Data/hora do atendimento obrigatória.'),
  summary: z.string().trim().max(8000).optional().default(''),
  factsText: z.string().trim().max(20000).optional().default(''),
  clientGoal: z.string().trim().max(4000).optional().default(''),
  pendingDocuments: z.array(z.string().trim().min(1).max(200)).max(50).optional().default([]),
  nextSteps: z.string().trim().max(4000).optional().default(''),
  nextAttendanceAt: z.string().trim().nullable().optional(),
  status: appointmentStatusSchema.optional().default('realizado'),
});

export const appointmentUpdateSchema = appointmentCreateSchema.partial().extend({
  id: z.string().min(1),
});

export const appointmentAudioAttachSchema = z.object({
  appointmentId: z.string().min(1),
  filePath: z.string().trim().min(1).optional(),
  audioBase64: z.string().min(4).optional(),
  originalName: z.string().trim().min(1).max(200).optional(),
  consentConfirmed: z.literal(true, {
    message: 'É obrigatório registrar consentimento expresso do cliente para gravar ou anexar áudio.',
  }),
  consentText: z
    .string()
    .trim()
    .min(10, 'Descreva os termos de consentimento confirmados pelo cliente (mínimo 10 caracteres).')
    .max(1000),
  transcript: z.string().trim().max(40000).optional().default(''),
});

export interface AppointmentRecordDto {
  id: string;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseTitle: string | null;
  legalAreaId: string | null;
  legalAreaName: string | null;
  title: string;
  prospectName: string;
  prospectPhone: string;
  channel: 'presencial' | 'video' | 'telefone' | 'whatsapp';
  attendanceAt: string;
  summary: string;
  factsText: string;
  clientGoal: string;
  pendingDocuments: string[];
  nextSteps: string;
  nextAttendanceAt: string | null;
  calendarEventId: string | null;
  status: 'agendado' | 'em_andamento' | 'realizado' | 'convertido' | 'cancelado';
  audioConsentRecorded: boolean;
  audioConsentText: string;
  audioDocumentId: string | null;
  audioTranscript: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

// =============================================================================
// F6-02 / F6-03: Modelos de Documentos e Petições
// =============================================================================

export const templateCategorySchema = z.enum([
  'procuracao',
  'substabelecimento',
  'declaracao',
  'contrato',
  'honorarios',
  'peticao',
  'requerimento',
  'notificar',
  'administrativo',
  'financeiro',
  'atendimento',
  'relatorio',
  'checklist',
  'termo_acordo',
  'snippet',
]);

export type TemplateCategory = z.infer<typeof templateCategorySchema>;

export const templateKindSchema = z.enum(['template', 'snippet']);

export const documentTemplateCreateSchema = z.object({
  name: z.string().trim().min(2).max(200),
  category: templateCategorySchema,
  kind: templateKindSchema.optional().default('template'),
  legalAreaCode: z.string().trim().max(60).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
  bodyTemplate: z.string().trim().min(5).max(120000),
});

export const documentTemplateUpdateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(200).optional(),
  category: templateCategorySchema.optional(),
  legalAreaCode: z.string().trim().max(60).optional(),
  description: z.string().trim().max(500).optional(),
  bodyTemplate: z.string().trim().min(5).max(120000).optional(),
  isActive: z.boolean().optional(),
});

export const documentTemplateImportDocxSchema = z.object({
  filePath: z.string().trim().min(1),
  name: z.string().trim().min(2).max(200).optional(),
  category: templateCategorySchema.optional().default('peticao'),
  legalAreaCode: z.string().trim().max(60).optional().default(''),
  description: z.string().trim().max(500).optional().default(''),
});

export const generateDocumentSchema = z.object({
  templateId: z.string().min(1),
  clientId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).nullable().optional(),
  processId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(2).max(200).optional(),
  outputFormat: z.enum(['docx', 'pdf']),
  customVariables: z.record(z.string(), z.string()).optional().default({}),
  overrideBodyText: z.string().max(150000).optional(),
  exportToPath: z.string().trim().min(1).optional(),
  includeLetterhead: z.boolean().optional().default(true),
});

export const checkConsistencyRequestSchema = z.object({
  bodyText: z.string().max(150000),
  missingFields: z.array(z.string()).optional().default([]),
  clientId: z.string().min(1).nullable().optional(),
  processId: z.string().min(1).nullable().optional(),
});

export interface DocumentTemplateDto {
  id: string;
  name: string;
  category: TemplateCategory;
  kind: 'template' | 'snippet';
  legalAreaCode: string;
  description: string;
  purpose?: string;
  bodyTemplate: string;
  sourceFormat: 'text' | 'docx';
  sourceVaultPath: string | null;
  variables: string[];
  isSystem: boolean;
  isActive: boolean;
  isFavorite?: boolean;
  isArchived?: boolean;
  versionNumber?: number;
  defaultLetterheadId?: string | null;
  richContentJson?: string | null;
  pageConfigJson?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConsistencyWarningDto {
  code: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface GeneratedDocumentDto {
  id: string;
  templateId: string | null;
  clientId: string | null;
  caseId: string | null;
  processId: string | null;
  documentId: string | null;
  title: string;
  outputFormat: 'docx' | 'pdf';
  missingFields: string[];
  warnings: ConsistencyWarningDto[];
  resolvedVariables: Record<string, string>;
  renderedPreview: string;
  exportedPath: string | null;
  createdAt: string;
}

// =============================================================================
// F6-04: Busca Global (FTS5)
// =============================================================================

export const searchEntityTypeSchema = z.enum([
  'client',
  'case',
  'process',
  'document',
  'deadline',
  'appointment',
  'template',
]);

export const globalSearchQuerySchema = z.object({
  query: z.string().trim().min(1).max(200),
  limit: z.number().int().min(1).max(60).optional().default(25),
  entityTypes: z.array(searchEntityTypeSchema).optional(),
});

export interface GlobalSearchHitDto {
  entityType: z.infer<typeof searchEntityTypeSchema>;
  entityId: string;
  title: string;
  subtitle: string;
  snippet: string;
  routeTarget: string;
  rank: number;
}

// =============================================================================
// F6-05: Comunicação Preparada (WhatsApp / E-mail)
// =============================================================================

export const communicationChannelSchema = z.enum(['whatsapp', 'email', 'telefone', 'presencial']);

export const prepareCommunicationSchema = z.object({
  clientId: z.string().min(1),
  caseId: z.string().min(1).nullable().optional(),
  channel: communicationChannelSchema.optional().default('whatsapp'),
  templateCode: z.string().trim().min(1).max(80).optional().default('custom'),
  recipient: z.string().trim().max(180).optional(),
  subject: z.string().trim().max(200).optional().default(''),
  messageBody: z.string().trim().min(2).max(8000),
});

export const markCommunicationStatusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['rascunho', 'aberto', 'enviado_confirmado']),
});

export interface CommunicationTemplateDto {
  code: string;
  title: string;
  channel: 'whatsapp' | 'email';
  subject: string;
  body: string;
}

export interface CommunicationRecordDto {
  id: string;
  clientId: string;
  clientName: string;
  caseId: string | null;
  caseTitle: string | null;
  channel: 'whatsapp' | 'email' | 'telefone' | 'presencial';
  templateCode: string;
  recipient: string;
  subject: string;
  messageBody: string;
  externalUrl: string;
  status: 'rascunho' | 'aberto' | 'enviado_confirmado';
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// =============================================================================
// F6-06: Importadores Trello & Clientes CSV/XLSX
// =============================================================================

export const trelloPreviewSchema = z.object({
  filePath: z.string().trim().min(1).optional(),
  rawContent: z.string().min(2).optional(),
  fileName: z.string().trim().min(1).max(200).optional(),
  sourceFormat: z.enum(['trello_json', 'trello_csv']).optional(),
});

export const trelloImportSchema = z.object({
  filePath: z.string().trim().min(1).optional(),
  rawContent: z.string().min(2).optional(),
  fileName: z.string().trim().min(1).max(200).optional(),
  sourceFormat: z.enum(['trello_json', 'trello_csv']).optional(),
  targetBoardId: z.string().min(1).nullable().optional(),
  boardName: z.string().trim().min(2).max(160).optional(),
  createClientCardsLink: z.boolean().optional().default(false),
});

export const clientsImportSchema = z.object({
  filePath: z.string().trim().min(1).optional(),
  rawBase64: z.string().min(4).optional(),
  fileName: z.string().trim().min(1).max(200).optional(),
  sourceFormat: z.enum(['csv', 'xlsx']).optional(),
  legalAreaId: z.string().min(1).nullable().optional(),
  columnMap: z
    .object({
      fullName: z.string().optional(),
      cpfCnpj: z.string().optional(),
      personType: z.string().optional(),
      phone: z.string().optional(),
      whatsapp: z.string().optional(),
      email: z.string().optional(),
      rg: z.string().optional(),
      address: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
});

export interface TrelloPreviewDto {
  sourceFormat: 'trello_json' | 'trello_csv';
  boardName: string;
  columnsCount: number;
  cardsCount: number;
  labelsCount: number;
  duplicateCardsCount: number;
  columns: Array<{ name: string; cardsCount: number }>;
  sampleCards: Array<{ title: string; listName: string; dueAt: string | null; isDuplicate: boolean }>;
}

export interface ClientsImportPreviewDto {
  sourceFormat: 'csv' | 'xlsx';
  headers: string[];
  totalRows: number;
  suggestedMap: Record<string, string>;
  sampleRows: Array<Record<string, string>>;
}

export interface ImportBatchSummaryDto {
  id: string;
  sourceName: string;
  sourceFormat: 'trello_json' | 'trello_csv' | 'clients_csv' | 'clients_xlsx';
  boardId: string | null;
  importedCount: number;
  skippedCount: number;
  status: 'applied' | 'undone';
  createdAt: string;
  undoneAt: string | null;
}
