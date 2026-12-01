import { z } from 'zod';
import { prioritySchema } from './legal';

export const boardCreateSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do quadro.').max(100),
  description: z.string().trim().max(400).default(''),
  legalAreaId: z.string().nullable().default(null),
  useDefaultStages: z.boolean().default(true),
});

export const boardColumnCreateSchema = z.object({
  boardId: z.string().min(1),
  name: z.string().trim().min(2, 'Informe o nome da coluna.').max(60),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#263D57'),
});

export const cardCreateSchema = z.object({
  boardId: z.string().min(1),
  columnId: z.string().min(1),
  clientId: z.string().nullable().default(null),
  caseId: z.string().nullable().default(null),
  processId: z.string().nullable().default(null),
  legalAreaId: z.string().nullable().default(null),
  title: z.string().trim().min(2, 'Informe o título do cartão.').max(180),
  description: z.string().trim().max(3000).default(''),
  priority: prioritySchema.default('medium'),
  startDate: z.string().nullable().default(null),
  dueDate: z.string().nullable().default(null),
  involvedValueCents: z.number().int().min(0).default(0),
  nextAction: z.string().trim().max(300).default(''),
});

export const cardUpdateSchema = cardCreateSchema
  .omit({ boardId: true })
  .extend({
    id: z.string().min(1),
    isArchived: z.boolean().default(false),
  });

export const cardMoveSchema = z.object({
  cardId: z.string().min(1),
  targetColumnId: z.string().min(1),
  targetPosition: z.number().int().min(0),
});

export const labelCreateSchema = z.object({
  boardId: z.string().min(1),
  name: z.string().trim().min(1).max(40),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#14263D'),
});

export const cardLabelToggleSchema = z.object({
  cardId: z.string().min(1),
  labelId: z.string().min(1),
});

export const cardCommentCreateSchema = z.object({
  cardId: z.string().min(1),
  content: z.string().trim().min(1, 'Digite o comentário.').max(2000),
});

export const taskStatusSchema = z.enum(['todo', 'doing', 'waiting', 'done', 'canceled']);

export const taskCreateSchema = z.object({
  clientId: z.string().nullable().default(null),
  caseId: z.string().nullable().default(null),
  processId: z.string().nullable().default(null),
  cardId: z.string().nullable().default(null),
  title: z.string().trim().min(2, 'Informe o título da tarefa.').max(200),
  description: z.string().trim().max(2000).default(''),
  priority: prioritySchema.default('medium'),
  status: taskStatusSchema.default('todo'),
  dueAt: z.string().nullable().default(null),
});

export const taskUpdateSchema = taskCreateSchema.extend({
  id: z.string().min(1),
});

export const checklistItemCreateSchema = z.object({
  taskId: z.string().nullable().default(null),
  cardId: z.string().nullable().default(null),
  title: z.string().trim().min(1, 'Informe o item do checklist.').max(200),
});

export const dashboardWidgetPrefsSchema = z.object({
  hiddenWidgets: z.array(z.string()),
  widgetOrder: z.array(z.string()),
});

// === DTOs ===

export interface LabelDto {
  id: string;
  boardId: string | null;
  name: string;
  colorHex: string;
}

export interface ChecklistItemDto {
  id: string;
  taskId: string | null;
  cardId: string | null;
  title: string;
  isDone: boolean;
  position: number;
  completedAt: string | null;
}

export interface CardCommentDto {
  id: string;
  cardId: string;
  userName: string;
  content: string;
  createdAt: string;
}

export interface CardDto {
  id: string;
  boardId: string;
  columnId: string;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseCode: string | null;
  processId: string | null;
  legalAreaId: string | null;
  legalAreaName: string | null;
  legalAreaColor: string | null;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  position: number;
  startDate: string | null;
  dueDate: string | null;
  involvedValueCents: number;
  nextAction: string;
  stageEnteredAt: string;
  isArchived: boolean;
  labels: LabelDto[];
  checklistTotal: number;
  checklistDone: number;
  commentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CardDetailDto extends CardDto {
  checklist: ChecklistItemDto[];
  comments: CardCommentDto[];
}

export interface BoardColumnDto {
  id: string;
  boardId: string;
  name: string;
  stageKey: string;
  position: number;
  wipLimit: number | null;
  colorHex: string;
}

export interface BoardSummaryDto {
  id: string;
  legalAreaId: string | null;
  legalAreaName: string | null;
  name: string;
  description: string;
  isDefault: boolean;
  cardsCount: number;
}

export interface BoardDataDto {
  board: BoardSummaryDto;
  columns: BoardColumnDto[];
  cards: CardDto[];
  labels: LabelDto[];
}

export interface TaskDto {
  id: string;
  clientId: string | null;
  clientName: string | null;
  caseId: string | null;
  caseCode: string | null;
  processId: string | null;
  cardId: string | null;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'doing' | 'waiting' | 'done' | 'canceled';
  dueAt: string | null;
  completedAt: string | null;
  checklist: ChecklistItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummaryDto {
  activeClients: number;
  newClientsThisMonth: number;
  activeCases: number;
  judicialProcesses: number;
  adminProcesses: number;
  awaitingFilingProcesses: number;
  pendingTasks: number;
  overdueTasks: number;
  deadlinesToday: number;
  overdueDeadlines: number;
  deadlinesNext7Days: number;
  pendingConfirmationDeadlines: number;
  upcomingHearings: number;
  unreadNotifications: number;
  lastBackupAt: string | null;
  lastBackupStatus: string | null;
  feesReceivableCents: number;
  feesReceivedMonthCents: number;
  officeExpensesMonthCents: number;
  clientFundsBalanceCents: number;
  casesByArea: Array<{
    areaId: string;
    areaName: string;
    colorHex: string;
    count: number;
  }>;
  recentActivities: Array<{
    id: string;
    action: string;
    entityType: string;
    occurredAt: string;
    summaryJson: string;
  }>;
  widgetPrefs: {
    hiddenWidgets: string[];
    widgetOrder: string[];
  };
}

export interface MyDaySummaryDto {
  todayIso: string;
  overdueTasks: TaskDto[];
  todayTasks: TaskDto[];
  upcomingTasks: TaskDto[];
  overdueDeadlines: Array<{
    id: string;
    title: string;
    effectiveDueAt: string;
    clientName: string | null;
    caseTitle: string | null;
    isPreliminary: boolean;
    status: string;
  }>;
  todayDeadlines: Array<{
    id: string;
    title: string;
    effectiveDueAt: string;
    clientName: string | null;
    caseTitle: string | null;
    isPreliminary: boolean;
    status: string;
  }>;
  upcomingDeadlines: Array<{
    id: string;
    title: string;
    effectiveDueAt: string;
    clientName: string | null;
    caseTitle: string | null;
    isPreliminary: boolean;
    status: string;
  }>;
  todayHearings: Array<{
    id: string;
    title: string;
    scheduledAt: string;
    modality: string;
    locationOrLink: string;
    clientName: string | null;
  }>;
  unreadNotifications: number;
  awaitingFilingProcesses: Array<{
    id: string;
    caseId: string;
    caseTitle: string;
    clientName: string;
    processKind: 'judicial' | 'administrative';
    nextAction: string;
  }>;
  upcomingCards: CardDto[];
}
