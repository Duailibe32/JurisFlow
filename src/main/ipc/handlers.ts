import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
  changePasswordInputSchema,
  loginInputSchema,
  onboardingInputSchema,
  recoverPasswordInputSchema,
  securitySettingsUpdateSchema,
  themeModeSchema,
} from '@shared/schemas/auth';
import { IPC_CHANNELS } from '@shared/schemas/ipc';
import {
  auditListQuerySchema,
  legalAreaCreateSchema,
  legalAreaToggleSchema,
  officeSettingsUpdateSchema,
} from '@shared/schemas/office';
import {
  caseCreateSchema,
  caseListQuerySchema,
  caseUpdateSchema,
  clientCreateSchema,
  clientListQuerySchema,
  clientUpdateSchema,
  conflictCheckInputSchema,
  processCreateSchema,
  processFilingSchema,
  processListQuerySchema,
  processMovementCreateSchema,
  processUpdateSchema,
} from '@shared/schemas/legal';
import {
  boardColumnCreateSchema,
  boardCreateSchema,
  cardCommentCreateSchema,
  cardCreateSchema,
  cardLabelToggleSchema,
  cardMoveSchema,
  cardUpdateSchema,
  checklistItemCreateSchema,
  dashboardWidgetPrefsSchema,
  labelCreateSchema,
  taskCreateSchema,
  taskStatusSchema,
} from '@shared/schemas/kanban';
import { generateRecoveryKey } from '@security/crypto';
import { detectCloudSyncPath } from '@security/pathGuard';
import type { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';
import type { AuthService } from '@services/authService';
import type { OfficeService } from '@services/officeService';
import type { AuditService } from '@services/auditService';
import type { ClientsService } from '@modules/clientsService';
import type { CasesService } from '@modules/casesService';
import type { ProcessesService } from '@modules/processesService';
import type { KanbanService } from '@modules/kanbanService';
import type { TasksService } from '@modules/tasksService';
import type { DashboardService } from '@modules/dashboardService';
import {
  defineSecureHandler,
  executeSecureHandler,
  type SecureHandlerOptions,
} from './router';
import { AppError } from '@shared/errors';

export interface MainIpcServices {
  session: SessionManager;
  getConnection: () => DatabaseConnection | null;
  authService: AuthService;
  officeService: OfficeService;
  auditService: AuditService;
  clientsService: ClientsService;
  casesService: CasesService;
  processesService: ProcessesService;
  kanbanService: KanbanService;
  tasksService: TasksService;
  dashboardService: DashboardService;
  selectDirectory: (defaultPath?: string) => Promise<string | null>;
  selectImageFile: () => Promise<string | null>;
  applyNativeTheme: (theme: 'light' | 'dark' | 'system') => void;
}

const emptySchema = z.union([z.undefined(), z.null(), z.object({})]).optional();

export function createHandlersRegistry(services: MainIpcServices) {
  function requireConn(conn: DatabaseConnection | null): DatabaseConnection {
    if (!conn) {
      throw new AppError('UNAUTHORIZED', 'Banco de dados bloqueado.');
    }
    return conn;
  }

  function requireUserId(userId: string | null): string {
    if (!userId) {
      throw new AppError('UNAUTHORIZED', 'Usuário não autenticado.');
    }
    return userId;
  }

  return {
    [IPC_CHANNELS.SYSTEM_STATUS]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: () => services.authService.getStatus(),
    }),
    [IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY]: defineSecureHandler({
      requireAuth: false,
      schema: z.object({ defaultPath: z.string().optional() }).optional(),
      handler: async ({ input }) => services.selectDirectory(input?.defaultPath),
    }),
    [IPC_CHANNELS.SYSTEM_SELECT_IMAGE]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: async () => services.selectImageFile(),
    }),
    [IPC_CHANNELS.SYSTEM_CHECK_CLOUD_PATH]: defineSecureHandler({
      requireAuth: false,
      schema: z.object({ path: z.string().min(1) }),
      handler: ({ input }) => detectCloudSyncPath(input.path),
    }),
    [IPC_CHANNELS.SYSTEM_SET_THEME]: defineSecureHandler({
      requireAuth: false,
      schema: z.object({ theme: themeModeSchema }),
      handler: ({ input, conn, userId }) => {
        const next = services.officeService.updateTheme(
          conn?.sqlite ?? null,
          userId,
          input.theme,
        );
        services.applyNativeTheme(next);
        return next;
      },
    }),
    [IPC_CHANNELS.AUTH_GENERATE_RECOVERY_KEY]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: () => generateRecoveryKey(),
    }),
    [IPC_CHANNELS.AUTH_COMPLETE_ONBOARDING]: defineSecureHandler({
      requireAuth: false,
      schema: onboardingInputSchema,
      handler: ({ input }) => {
        const status = services.authService.completeOnboarding(input);
        services.applyNativeTheme(status.theme);
        return status;
      },
    }),
    [IPC_CHANNELS.AUTH_LOGIN]: defineSecureHandler({
      requireAuth: false,
      schema: loginInputSchema,
      handler: ({ input }) => {
        const status = services.authService.loginWithPassword(input.password);
        services.applyNativeTheme(status.theme);
        return status;
      },
    }),
    [IPC_CHANNELS.AUTH_UNLOCK_DPAPI]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: () => {
        const status = services.authService.unlockWithDpapi();
        services.applyNativeTheme(status.theme);
        return status;
      },
    }),
    [IPC_CHANNELS.AUTH_RECOVER]: defineSecureHandler({
      requireAuth: false,
      schema: recoverPasswordInputSchema,
      handler: ({ input }) => services.authService.recoverWithOfflineKey(input),
    }),
    [IPC_CHANNELS.AUTH_CHANGE_PASSWORD]: defineSecureHandler({
      requireAuth: true,
      permission: 'security:manage',
      schema: changePasswordInputSchema,
      handler: ({ input }) => {
        services.authService.changePassword(input);
        return true;
      },
    }),
    [IPC_CHANNELS.AUTH_LOCK]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: () => services.authService.lock('manual'),
    }),
    [IPC_CHANNELS.AUTH_HEARTBEAT]: defineSecureHandler({
      requireAuth: true,
      schema: emptySchema,
      handler: () => true,
    }),
    [IPC_CHANNELS.OFFICE_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: emptySchema,
      handler: ({ conn }) => services.officeService.getOfficeSettings(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.OFFICE_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
      schema: officeSettingsUpdateSchema,
      handler: ({ input, conn, userId }) =>
        services.officeService.updateOfficeSettings(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.OFFICE_UPLOAD_LOGO]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
      schema: z.object({ filePath: z.string().min(1) }),
      handler: ({ input, conn, userId }) =>
        services.officeService.saveOfficeLogo(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.filePath,
        ),
    }),
    [IPC_CHANNELS.AREAS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'areas:read',
      schema: emptySchema,
      handler: ({ conn }) => services.officeService.listLegalAreas(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.AREAS_TOGGLE]: defineSecureHandler({
      requireAuth: true,
      permission: 'areas:write',
      schema: legalAreaToggleSchema,
      handler: ({ input, conn, userId }) =>
        services.officeService.toggleLegalArea(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
          input.isActive,
        ),
    }),
    [IPC_CHANNELS.AREAS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'areas:write',
      schema: legalAreaCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.officeService.createLegalArea(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.name,
          input.colorHex,
        ),
    }),
    [IPC_CHANNELS.SETTINGS_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: emptySchema,
      handler: ({ conn }) => services.officeService.getAppSettings(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.SETTINGS_UPDATE_SECURITY]: defineSecureHandler({
      requireAuth: true,
      permission: 'security:manage',
      schema: securitySettingsUpdateSchema,
      handler: ({ input }) => services.authService.updateSecuritySettings(input),
    }),
    [IPC_CHANNELS.AUDIT_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'audit:read',
      schema: auditListQuerySchema.optional(),
      handler: ({ input, conn }) =>
        services.auditService.list(
          requireConn(conn).sqlite,
          input?.limit ?? 50,
          input?.offset ?? 0,
        ),
    }),
    [IPC_CHANNELS.AUDIT_VERIFY]: defineSecureHandler({
      requireAuth: true,
      permission: 'audit:read',
      schema: emptySchema,
      handler: ({ conn }) => services.auditService.verifyChain(requireConn(conn).sqlite),
    }),

    // === Fase 2: Clientes ===
    [IPC_CHANNELS.CLIENTS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:read',
      schema: clientListQuerySchema.optional(),
      handler: ({ input, conn }) =>
        services.clientsService.list(
          requireConn(conn).sqlite,
          input ?? { search: '', status: 'all' },
        ),
    }),
    [IPC_CHANNELS.CLIENTS_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:read',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.clientsService.getById(requireConn(conn).sqlite, input.id),
    }),
    [IPC_CHANNELS.CLIENTS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: clientCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.clientsService.create(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.CLIENTS_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: clientUpdateSchema,
      handler: ({ input, conn, userId }) =>
        services.clientsService.update(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.CLIENTS_ARCHIVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.clientsService.archive(requireConn(conn).sqlite, requireUserId(userId), input.id);
        return true;
      },
    }),
    [IPC_CHANNELS.CLIENTS_CHECK_CONFLICTS]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:read',
      schema: conflictCheckInputSchema,
      handler: ({ input, conn }) =>
        services.clientsService.checkDuplicatesAndConflicts(requireConn(conn).sqlite, input),
    }),

    // === Fase 2: Casos Jurídicos ===
    [IPC_CHANNELS.CASES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'cases:read',
      schema: caseListQuerySchema.optional(),
      handler: ({ input, conn }) =>
        services.casesService.list(
          requireConn(conn).sqlite,
          input ?? { search: '', status: 'all' },
        ),
    }),
    [IPC_CHANNELS.CASES_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'cases:read',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.casesService.getById(requireConn(conn).sqlite, input.id),
    }),
    [IPC_CHANNELS.CASES_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'cases:write',
      schema: caseCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.casesService.create(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.CASES_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'cases:write',
      schema: caseUpdateSchema,
      handler: ({ input, conn, userId }) =>
        services.casesService.update(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.CASES_CHECK_CONFLICTS]: defineSecureHandler({
      requireAuth: true,
      permission: 'cases:read',
      schema: z.object({ caseId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.casesService.detectPartyConflicts(requireConn(conn).sqlite, input.caseId),
    }),

    // === Fase 2: Processos ===
    [IPC_CHANNELS.PROCESSES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:read',
      schema: processListQuerySchema.optional(),
      handler: ({ input, conn }) =>
        services.processesService.list(
          requireConn(conn).sqlite,
          input ?? { processKind: 'all', search: '', status: 'all' },
        ),
    }),
    [IPC_CHANNELS.PROCESSES_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:read',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.processesService.getById(requireConn(conn).sqlite, input.id),
    }),
    [IPC_CHANNELS.PROCESSES_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: processCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.processesService.create(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.PROCESSES_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: processUpdateSchema,
      handler: ({ input, conn, userId }) =>
        services.processesService.update(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.PROCESSES_REGISTER_FILING]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: processFilingSchema,
      handler: ({ input, conn, userId }) =>
        services.processesService.registerFiling(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.PROCESSES_ADD_MOVEMENT]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: processMovementCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.processesService.addMovement(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),

    // === Fase 2: Kanban ===
    [IPC_CHANNELS.KANBAN_BOARDS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:read',
      schema: emptySchema,
      handler: ({ conn }) => services.kanbanService.listBoards(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.KANBAN_BOARDS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: boardCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.kanbanService.createBoard(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.KANBAN_BOARD_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:read',
      schema: z.object({ boardId: z.string().min(1), includeArchived: z.boolean().default(false) }),
      handler: ({ input, conn }) =>
        services.kanbanService.getBoardData(
          requireConn(conn).sqlite,
          input.boardId,
          input.includeArchived,
        ),
    }),
    [IPC_CHANNELS.KANBAN_COLUMNS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: boardColumnCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.kanbanService.createColumn(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: cardCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.kanbanService.createCard(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:read',
      schema: z.object({ cardId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.kanbanService.getCardDetail(requireConn(conn).sqlite, input.cardId),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: cardUpdateSchema,
      handler: ({ input, conn, userId }) =>
        services.kanbanService.updateCard(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_MOVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: cardMoveSchema,
      handler: ({ input, conn, userId }) =>
        services.kanbanService.moveCard(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_DUPLICATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: z.object({ cardId: z.string().min(1) }),
      handler: ({ input, conn, userId }) =>
        services.kanbanService.duplicateCard(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.cardId,
        ),
    }),
    [IPC_CHANNELS.KANBAN_LABELS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: labelCreateSchema,
      handler: ({ input, conn }) => services.kanbanService.createLabel(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_TOGGLE_LABEL]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: cardLabelToggleSchema,
      handler: ({ input, conn }) =>
        services.kanbanService.toggleCardLabel(
          requireConn(conn).sqlite,
          input.cardId,
          input.labelId,
        ),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_ADD_COMMENT]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: cardCommentCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.kanbanService.addComment(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.KANBAN_CARDS_ADD_CHECKLIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: checklistItemCreateSchema.extend({ cardId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.kanbanService.addCardChecklistItem(
          requireConn(conn).sqlite,
          input.cardId,
          input.title,
        ),
    }),
    [IPC_CHANNELS.KANBAN_CHECKLIST_TOGGLE]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: z.object({ itemId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.kanbanService.toggleChecklistItem(requireConn(conn).sqlite, input.itemId),
    }),

    // === Fase 2: Tarefas ===
    [IPC_CHANNELS.TASKS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:read',
      schema: z
        .object({
          status: z.string().optional(),
          clientId: z.string().optional(),
          caseId: z.string().optional(),
          search: z.string().optional(),
        })
        .optional(),
      handler: ({ input, conn }) => services.tasksService.list(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.TASKS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: taskCreateSchema,
      handler: ({ input, conn, userId }) =>
        services.tasksService.create(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.TASKS_UPDATE_STATUS]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: z.object({ id: z.string().min(1), status: taskStatusSchema }),
      handler: ({ input, conn, userId }) =>
        services.tasksService.updateStatus(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
          input.status,
        ),
    }),
    [IPC_CHANNELS.TASKS_ADD_CHECKLIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: z.object({ taskId: z.string().min(1), title: z.string().min(1).max(200) }),
      handler: ({ input, conn }) =>
        services.tasksService.addChecklistItem(
          requireConn(conn).sqlite,
          input.taskId,
          input.title,
        ),
    }),
    [IPC_CHANNELS.TASKS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.tasksService.deleteTask(requireConn(conn).sqlite, requireUserId(userId), input.id);
        return true;
      },
    }),

    // === Fase 2: Dashboard e Meu Dia ===
    [IPC_CHANNELS.DASHBOARD_SUMMARY]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: emptySchema,
      handler: ({ conn }) => services.dashboardService.getDashboardSummary(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.DASHBOARD_SAVE_WIDGETS]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: dashboardWidgetPrefsSchema,
      handler: ({ input, conn, userId }) => {
        services.dashboardService.saveWidgetPreferences(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.MY_DAY_SUMMARY]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:read',
      schema: emptySchema,
      handler: ({ conn }) => services.dashboardService.getMyDaySummary(requireConn(conn).sqlite),
    }),
  };
}

export function registerAllIpcHandlers(
  services: MainIpcServices,
  getMainWindow: () => BrowserWindow | null,
): void {
  const registry = createHandlersRegistry(services);

  for (const [channel, definition] of Object.entries(registry)) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (event: IpcMainInvokeEvent, rawInput: unknown) => {
      const win = getMainWindow();
      if (win && event.sender.id !== win.webContents.id) {
        return {
          ok: false,
          error: {
            code: 'FORBIDDEN',
            message: 'Origem IPC não autorizada.',
          },
        };
      }
      return executeSecureHandler(
        {
          session: services.session,
          getConnection: services.getConnection,
        },
        definition as unknown as SecureHandlerOptions<z.ZodTypeAny, unknown>,
        rawInput,
      );
    });
  }
}
