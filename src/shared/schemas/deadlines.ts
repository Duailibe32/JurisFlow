import { z } from 'zod';
import { isCivilDate, type CountingRegime } from '@core/deadlines/calculator';

export interface ParsedIntimationResult {
  cnjCandidates: string[];
  primaryCnj: string | null;
  sourceSystem: string;
  disponibilizationDate: string | null;
  publicationDate: string | null;
  serviceDate: string | null;
  suggestedInitialEventDate: string | null;
  suggestedAmount: number;
  suggestedUnit: 'days' | 'hours';
  suggestedRegime: CountingRegime;
  suggestedTitle: string;
  suggestedDeadlineType: string;
  excerpt: string;
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
}

export const countingRegimeSchema = z.enum([
  'cpc_dias_uteis',
  'penal_dias_corridos',
  'clt_dias_uteis',
  'administrativo_corridos',
  'horas',
  'data_fixa',
  'personalizado',
]);

export const holidayScopeSchema = z.enum([
  'national',
  'state',
  'municipal',
  'forensic',
  'recess',
  'suspension',
]);

export const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const calculateDeadlinePreviewSchema = z.object({
  initialEventDate: z.string().refine(isCivilDate, 'Informe uma data válida no formato YYYY-MM-DD.'),
  initialEventTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
  countingRegime: countingRegimeSchema,
  amount: z.number().int().min(1).max(3650).default(15),
  unit: z.enum(['days', 'hours']).default('days'),
  courtCalendarId: z.string().nullable().default('cal-br-nacional-base'),
  includeStartDay: z.boolean().optional(),
  countBusinessDays: z.boolean().optional(),
  suspendDuringRecess: z.boolean().optional(),
  extendToNextBusinessDay: z.boolean().optional(),
});

export const createDeadlineSchema = calculateDeadlinePreviewSchema.extend({
  title: z.string().trim().min(2, 'Informe o título do prazo.').max(180),
  deadlineType: z.string().trim().min(2).max(60).default('processual'),
  processId: z.string().nullable().default(null),
  caseId: z.string().nullable().default(null),
  clientId: z.string().nullable().default(null),
  infoSource: z.string().trim().max(200).default('Intimação/Movimentação manual'),
  publicationDate: z.string().nullable().default(null),
  serviceDate: z.string().nullable().default(null),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('high'),
  notes: z.string().max(2000).default(''),
});

export const confirmDeadlineSchema = z.object({
  deadlineId: z.string().min(1),
  confirmedDueAt: z.string().refine(
    (value) => isCivilDate(value.slice(0, 10)) &&
      (value.length === 10 || /^T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.slice(10))),
    'Informe uma data e hora válidas.',
  ),
  notes: z.string().max(2000).optional(),
});

export const completeDeadlineSchema = z.object({
  deadlineId: z.string().min(1),
  fulfillmentDocumentId: z.string().nullable().default(null),
  notes: z.string().max(1000).optional(),
});

export const reopenDeadlineSchema = z.object({
  deadlineId: z.string().min(1),
  reason: z
    .string()
    .trim()
    .min(3, 'Informe a justificativa para reabrir o prazo concluído ou cancelado.')
    .max(500),
});

export const createCourtCalendarSchema = z.object({
  courtCode: z.string().trim().min(2).max(40),
  name: z.string().trim().min(3).max(160),
  uf: z.string().trim().min(2).max(4).default('BR'),
  year: z.number().int().min(2020).max(2040),
  sourceName: z.string().trim().max(160).default('Cadastro manual do escritório'),
  sourceUrl: z.string().trim().max(300).default(''),
  versionTag: z.string().trim().max(30).default('1.0'),
  isVerified: z.boolean().default(false),
});

export const verifyCourtCalendarSchema = z.object({
  calendarId: z.string().min(1),
  isVerified: z.boolean(),
});

export const createHolidaySchema = z.object({
  courtCalendarId: z.string().nullable().default('cal-br-nacional-base'),
  holidayDate: z.string().regex(isoDateRegex, 'Data deve estar em YYYY-MM-DD.'),
  scope: holidayScopeSchema,
  uf: z.string().trim().max(4).default(''),
  city: z.string().trim().max(80).default(''),
  name: z.string().trim().min(2).max(160),
  suspendsDeadline: z.boolean().default(true),
  sourceReference: z.string().trim().max(160).default('Cadastro manual'),
});

export const createHearingSchema = z.object({
  processId: z.string().nullable().default(null),
  caseId: z.string().nullable().default(null),
  clientId: z.string().nullable().default(null),
  title: z.string().trim().min(2, 'Informe o título da audiência.').max(180),
  hearingType: z
    .enum(['conciliation', 'instruction', 'initial', 'pericia', 'other'])
    .default('conciliation'),
  scheduledAt: z.string().min(10, 'Informe data e hora da audiência.'),
  locationOrLink: z.string().trim().max(400).default(''),
  modality: z.enum(['presencial', 'virtual', 'hibrida']).default('virtual'),
  scriptNotes: z.string().max(5000).default(''),
});

export const updateHearingSchema = createHearingSchema.partial().extend({
  id: z.string().min(1),
  status: z.enum(['scheduled', 'completed', 'postponed', 'canceled']).optional(),
});

export const createCalendarEventSchema = z.object({
  eventKind: z
    .enum(['appointment', 'meeting', 'task', 'personal'])
    .default('appointment'),
  title: z.string().trim().min(2).max(180),
  description: z.string().max(2000).default(''),
  startAt: z.string().min(10),
  endAt: z.string().nullable().default(null),
  allDay: z.boolean().default(false),
  clientId: z.string().nullable().default(null),
  caseId: z.string().nullable().default(null),
  processId: z.string().nullable().default(null),
});

export const updateCalendarEventSchema = createCalendarEventSchema.partial().extend({
  id: z.string().min(1),
});

export const agendaRangeSchema = z.object({
  startDate: z.string().regex(isoDateRegex),
  endDate: z.string().regex(isoDateRegex),
  eventKinds: z.array(z.string()).optional(),
});

export const snoozeNotificationSchema = z.object({
  notificationId: z.string().min(1),
  minutes: z.number().int().min(5).max(10080), // 5 min até 7 dias
});

export const reminderOffsetRuleSchema = z.enum([
  '30d',
  '15d',
  '7d',
  '5d',
  '3d',
  '2d',
  '1d',
  'same_day',
]);

export const notificationPrefsSchema = z.object({
  enabled: z.boolean().default(true),
  windowsToastEnabled: z.boolean().default(true),
  minimizeToTray: z.boolean().default(true),
  launchAtStartup: z.boolean().default(false),
  defaultOffsets: z
    .array(reminderOffsetRuleSchema)
    .default(['30d', '15d', '7d', '5d', '3d', '2d', '1d', 'same_day']),
  morningSummaryTime: z.string().regex(/^\d{2}:\d{2}$/).default('08:30'),
  eveningSummaryTime: z.string().regex(/^\d{2}:\d{2}$/).default('17:30'),
});

// === DTOs ===

export interface CourtCalendarDto {
  id: string;
  courtCode: string;
  name: string;
  uf: string;
  year: number;
  sourceName: string;
  sourceUrl: string;
  versionTag: string;
  isVerified: boolean;
  holidaysCount: number;
}

export interface HolidayDto {
  id: string;
  courtCalendarId: string | null;
  holidayDate: string;
  scope: string;
  uf: string;
  city: string;
  name: string;
  suspendsDeadline: boolean;
  sourceReference: string;
}

export interface DeadlineListItemDto {
  id: string;
  processId: string | null;
  caseId: string | null;
  caseTitle: string | null;
  clientId: string | null;
  clientName: string | null;
  title: string;
  deadlineType: string;
  initialEventDate: string;
  countingRegime: string;
  amount: number;
  unit: string;
  courtCalendarId: string | null;
  courtCalendarName: string | null;
  calculatedDueAt: string;
  confirmedDueAt: string | null;
  effectiveDueAt: string;
  isPreliminary: boolean;
  confirmedByUserId: string | null;
  confirmedAt: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'pending_confirmation' | 'active' | 'completed' | 'overdue' | 'canceled';
  fulfillmentDocumentId: string | null;
  notes: string;
  createdAt: string;
}

export interface DeadlineDetailDto extends DeadlineListItemDto {
  infoSource: string;
  publicationDate: string | null;
  serviceDate: string | null;
  dayByDayLog: Array<{
    date: string;
    weekdayLabel: string;
    status: string;
    countedNumber: number | null;
    reason: string;
  }>;
  warnings: string[];
}

export interface HearingDto {
  id: string;
  processId: string | null;
  caseId: string | null;
  caseTitle: string | null;
  clientId: string | null;
  clientName: string | null;
  title: string;
  hearingType: string;
  scheduledAt: string;
  locationOrLink: string;
  modality: string;
  scriptNotes: string;
  status: string;
  createdAt: string;
}

export interface AgendaItemDto {
  id: string;
  eventKind: 'deadline' | 'hearing' | 'appointment' | 'meeting' | 'task' | 'personal';
  title: string;
  description: string;
  startAt: string;
  endAt: string | null;
  allDay: boolean;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseTitle: string | null;
  processId: string | null;
  deadlineId: string | null;
  hearingId: string | null;
  status: string | null;
  isPreliminary: boolean;
  priority: string | null;
}

export interface NotificationItemDto {
  id: string;
  reminderId: string | null;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'urgent';
  deliveryChannel: string;
  deliveredAt: string;
  readAt: string | null;
  acknowledgedAt: string | null;
  recoveredAfterRestart: boolean;
}

export type NotificationPreferencesDto = z.infer<typeof notificationPrefsSchema>;

export interface DailyBriefingDto {
  todayIso: string;
  dueTodayDeadlines: number;
  overdueDeadlines: number;
  pendingConfirmationDeadlines: number;
  todayHearings: number;
  unreadNotifications: number;
}

export const parseIntimationTextSchema = z.object({
  rawText: z
    .string()
    .trim()
    .min(10, 'Cole ou informe o texto completo da intimação (mínimo 10 caracteres).')
    .max(50_000),
});

export const parseIntimationFileSchema = z.object({
  filePath: z.string().trim().min(1, 'Selecione o arquivo PDF, imagem, DOCX ou TXT da intimação.'),
});

export interface IntimationMatchedProcessDto {
  processId: string;
  cnjNumber: string;
  courtOrOrgan: string;
  varaOrUnit: string;
  caseId: string;
  caseCode: string;
  caseTitle: string;
  clientId: string;
  clientName: string;
}

export interface IntimationParseResultDto extends ParsedIntimationResult {
  matchedProcess: IntimationMatchedProcessDto | null;
  sourceFileName: string | null;
  extractionEngine: string | null;
  extractedTextPreview: string;
  suggestedRegime: CountingRegime;
}
