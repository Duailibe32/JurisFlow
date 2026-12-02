import { z } from 'zod';

// =============================================================================
// F7-01 & F7-02: Financeiro em Centavos Inteiros (Escritório vs Valores de Clientes)
// =============================================================================

export const ownershipTypeSchema = z.enum(['office', 'client_funds']);
export const feeTypeSchema = z.enum(['contractual', 'sucumbencia', 'success', 'consultation']);
export const entryKindSchema = z.enum(['income', 'expense', 'reimbursement', 'court_cost']);
export const paymentMethodSchema = z.enum([
  'pix',
  'boleto',
  'transferencia',
  'cartao',
  'dinheiro',
  'alvara',
]);

export const feeContractCreateSchema = z.object({
  clientId: z.string().min(1, 'Selecione o cliente.'),
  caseId: z.string().min(1).nullable().optional(),
  title: z.string().trim().min(2, 'Informe a descrição do contrato.').max(180),
  feeType: feeTypeSchema.default('contractual'),
  ownershipType: ownershipTypeSchema.default('office'),
  totalAmountCents: z.number().int().positive('Valor deve ser maior que zero.'),
  installmentsCount: z.number().int().min(1).max(120).default(1),
  firstDueDate: z.string().trim().min(10, 'Data do primeiro vencimento obrigatória.'),
  notes: z.string().trim().max(2000).optional().default(''),
});

export const financialEntryCreateSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).nullable().optional(),
  entryKind: entryKindSchema,
  ownershipType: ownershipTypeSchema.default('office'),
  category: z.string().trim().min(2).max(80).default('Geral'),
  description: z.string().trim().min(2, 'Informe a descrição do lançamento.').max(200),
  amountCents: z.number().int().positive('Valor deve ser positivo.'),
  dueDate: z.string().trim().min(10, 'Data de vencimento obrigatória.'),
  settledImmediately: z.boolean().optional().default(false),
  paymentMethod: paymentMethodSchema.optional().default('pix'),
});

export const recordPaymentSchema = z
  .object({
    requestId: z.uuid().optional(),
    installmentId: z.string().min(1).optional(),
    financialEntryId: z.string().min(1).optional(),
    amountCents: z.number().int().positive('Valor pago deve ser maior que zero.'),
    paidAt: z.string().trim().min(10).optional(),
    paymentMethod: paymentMethodSchema.default('pix'),
    notes: z.string().trim().max(1000).optional().default(''),
    exportReceiptPath: z.string().trim().min(1).optional(),
  })
  .refine((v) => Boolean(v.installmentId) !== Boolean(v.financialEntryId), {
    message: 'Informe exatamente uma parcela ou um lançamento financeiro a quitar.',
  });

export const financeExportSchema = z.object({
  format: z.enum(['csv', 'xlsx']),
  targetPath: z.string().trim().min(1),
  ownershipType: z.enum(['all', 'office', 'client_funds']).optional().default('all'),
});

export interface InstallmentDto {
  id: string;
  feeContractId: string;
  installmentNumber: number;
  dueDate: string;
  amountCents: number;
  paidCents: number;
  status: 'pending' | 'partial' | 'paid' | 'overdue' | 'canceled';
  updatedAt: string;
}

export interface FeeContractDto {
  id: string;
  clientId: string;
  clientName: string;
  caseId: string | null;
  caseTitle: string | null;
  title: string;
  feeType: 'contractual' | 'sucumbencia' | 'success' | 'consultation';
  ownershipType: 'office' | 'client_funds';
  totalAmountCents: number;
  installmentsCount: number;
  firstDueDate: string;
  status: 'active' | 'completed' | 'canceled';
  notes: string;
  installments: InstallmentDto[];
  createdAt: string;
  updatedAt: string;
}

export interface FinancialEntryDto {
  id: string;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseTitle: string | null;
  entryKind: 'income' | 'expense' | 'reimbursement' | 'court_cost';
  ownershipType: 'office' | 'client_funds';
  category: string;
  description: string;
  amountCents: number;
  dueDate: string;
  settledAt: string | null;
  status: 'pending' | 'settled' | 'overdue' | 'canceled';
  createdAt: string;
  updatedAt: string;
}

export interface PaymentDto {
  id: string;
  installmentId: string | null;
  financialEntryId: string | null;
  clientName: string | null;
  description: string;
  ownershipType: 'office' | 'client_funds';
  paidAt: string;
  amountCents: number;
  paymentMethod: 'pix' | 'boleto' | 'transferencia' | 'cartao' | 'dinheiro' | 'alvara';
  receiptNumber: string;
  receiptDocumentId: string | null;
  notes: string;
  createdAt: string;
}

export interface AreaProfitabilityDto {
  areaId: string;
  areaName: string;
  colorHex: string;
  contractedCents: number;
  receivedCents: number;
  expensesCents: number;
  netCents: number;
}

export interface FinanceSummaryDto {
  office: {
    receivableCents: number;
    overdueCents: number;
    receivedMonthCents: number;
    expensesMonthCents: number;
    netMonthCents: number;
    totalReceivedCents: number;
    totalExpensesCents: number;
  };
  clientFunds: {
    inflowCents: number;
    outflowCents: number;
    balanceCents: number;
    pendingEntriesCents: number;
  };
  profitabilityByArea: AreaProfitabilityDto[];
}

// =============================================================================
// F7-03: Relatórios Gerenciais Exportáveis
// =============================================================================

export const reportKindSchema = z.enum([
  'cases_by_area',
  'deadlines_compliance',
  'financial_summary',
  'productivity',
]);

export const reportQuerySchema = z.object({
  kind: reportKindSchema,
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  legalAreaId: z.string().trim().optional(),
  clientId: z.string().trim().optional(),
  status: z.string().trim().optional(),
});

export const reportExportSchema = reportQuerySchema.extend({
  format: z.enum(['pdf', 'csv', 'xlsx']),
  targetPath: z.string().trim().min(1),
});

export interface ReportDataDto {
  kind: z.infer<typeof reportKindSchema>;
  title: string;
  subtitle: string;
  generatedAt: string;
  kpis: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string>>;
}

// =============================================================================
// F7-04: Motor de Automações Locais (com idempotência e test_mode)
// =============================================================================

export const automationTriggerSchema = z.enum([
  'case.created',
  'deadline.created',
  'document.approved',
  'payment.received',
  'appointment.created',
  'card.moved',
]);

export const automationConditionSchema = z.object({
  field: z.enum([
    'legalAreaCode',
    'priority',
    'status',
    'ownershipType',
    'amountCents',
    'stageKey',
    'docTypeCode',
  ]),
  operator: z.enum(['eq', 'neq', 'gte', 'contains']),
  value: z.union([z.string(), z.number()]),
});

export const automationActionSchema = z.object({
  type: z.enum(['create_task', 'create_notification', 'add_card_comment', 'log_audit']),
  title: z.string().trim().min(2).max(200),
  body: z.string().trim().min(1).max(1000),
  priority: z.enum(['low', 'medium', 'high', 'urgent', 'info', 'warning']).optional(),
});

export const automationCreateSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().default(''),
  triggerEvent: automationTriggerSchema,
  conditions: z.array(automationConditionSchema).max(10).default([]),
  actions: z.array(automationActionSchema).min(1).max(5),
  isEnabled: z.boolean().optional().default(false),
  testMode: z.boolean().optional().default(true),
});

export const automationUpdateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(500).optional(),
  isEnabled: z.boolean().optional(),
  testMode: z.boolean().optional(),
  conditions: z.array(automationConditionSchema).max(10).optional(),
  actions: z.array(automationActionSchema).min(1).max(5).optional(),
});

export const automationTestSchema = z.object({
  automationId: z.string().min(1),
  samplePayload: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
});

export interface AutomationRuleDto {
  id: string;
  name: string;
  description: string;
  triggerEvent: z.infer<typeof automationTriggerSchema>;
  conditions: Array<z.infer<typeof automationConditionSchema>>;
  actions: Array<z.infer<typeof automationActionSchema>>;
  isEnabled: boolean;
  testMode: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRunDto {
  id: string;
  automationId: string;
  automationName: string;
  idempotencyKey: string;
  triggerPayload: Record<string, unknown>;
  executedActions: string[];
  status: 'success' | 'failed' | 'skipped' | 'dry_run';
  errorMessage: string;
  executedAt: string;
}

// =============================================================================
// v1.2.0 — Controle de Horas Trabalhadas (Time Tracking)
// =============================================================================

export const timeEntryStartSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).nullable().optional(),
  taskId: z.string().min(1).nullable().optional(),
  description: z.string().trim().max(300).default(''),
  hourlyRateCents: z.number().int().min(0).default(0),
  billable: z.boolean().default(true),
});

export const timeEntryStopSchema = z.object({
  id: z.string().min(1),
  description: z.string().trim().max(300).optional(),
});

export const timeEntryManualSchema = z.object({
  clientId: z.string().min(1).nullable().optional(),
  caseId: z.string().min(1).nullable().optional(),
  taskId: z.string().min(1).nullable().optional(),
  description: z.string().trim().min(2, 'Descreva a atividade realizada.').max(300),
  durationMinutes: z.number().int().min(1).max(14400),
  hourlyRateCents: z.number().int().min(0).default(0),
  billable: z.boolean().default(true),
  workDate: z.string().optional(),
});

export const timeEntryBillSchema = z.object({
  timeEntryIds: z.array(z.string().min(1)).min(1, 'Selecione ao menos um apontamento.'),
  dueDate: z.string().min(10),
  description: z.string().trim().max(240).optional(),
  hourlyRateCentsOverride: z.number().int().min(1).optional(),
});

export interface TimeEntryDto {
  id: string;
  userId: string;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseTitle: string | null;
  taskId: string | null;
  taskTitle: string | null;
  description: string;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  hourlyRateCents: number;
  estimatedAmountCents: number;
  billable: boolean;
  status: 'running' | 'stopped' | 'billed';
  billedEntryId: string | null;
  createdAt: string;
}

export interface TimeTrackingSummaryDto {
  activeEntry: TimeEntryDto | null;
  entries: TimeEntryDto[];
  totalSeconds: number;
  unbilledSeconds: number;
  unbilledAmountCents: number;
}
