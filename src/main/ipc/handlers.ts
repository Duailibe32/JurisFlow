import { ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
  changePasswordInputSchema,
  loginInputSchema,
  onboardingInputSchema,
  recoverPasswordInputSchema,
  securitySettingsUpdateSchema,
  teamUserCreateSchema,
  teamUserResetPasswordSchema,
  teamUserUpdateSchema,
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
  cepLookupInputSchema,
  clientCreateSchema,
  clientListQuerySchema,
  clientReportGenerateSchema,
  clientUpdateSchema,
  cnpjLookupInputSchema,
  conflictCheckInputSchema,
  datajudConfigUpdateSchema,
  datajudSyncProcessSchema,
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
import {
  addCaseChecklistItemSchema,
  applyChecklistSchema,
  approveReviewSchema,
  batchApproveSchema,
  buildDossierSchema,
  exportFoldersSchema,
  importPathsSchema,
  pdfExtractPagesSchema,
  pdfOptimizeSchema,
  pdfRedactionSchema,
  rejectReviewSchema,
  toggleCaseChecklistItemSchema,
} from '@shared/schemas/documents';
import { generateRecoveryKey } from '@security/crypto';
import { assertSafeExportPath, detectCloudSyncPath } from '@security/pathGuard';
import { assertPermission, hasPermission } from '@security/rbac';
import { getReviewFieldDef } from '@shared/templates/reviewFields';
import type { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';
import type { AuthService } from '@services/authService';
import type { OfficeService } from '@services/officeService';
import type { AuditService } from '@services/auditService';
import type { ClientsService } from '@modules/clientsService';
import { BrLookupService } from '@modules/brLookupService';
import type { CasesService } from '@modules/casesService';
import type { ProcessesService } from '@modules/processesService';
import { DatajudService } from '@modules/datajudService';
import { CalculatorsService } from '@modules/calculatorsService';
import { CnjMonitorService } from '@modules/cnjMonitorService';
import {
  cnjMonitorConfigUpdateSchema,
  djenLinkSchema,
  djenListSchema,
  djenMarkActionSchema,
  djenStatusSchema,
} from '@shared/schemas/cnjMonitor';
import {
  calculationExportSchema,
  calculationListSchema,
  calculationRequestSchema,
  calculationSaveSchema,
  economicIndexUpdateSchema,
} from '@shared/schemas/calculators';
import type { KanbanService } from '@modules/kanbanService';
import type { TasksService } from '@modules/tasksService';
import type { DashboardService } from '@modules/dashboardService';
import type { TriageService } from '@modules/triageService';
import type { DocumentsService } from '@modules/documentsService';
import type { ExplorerService } from '@modules/explorerService';
import {
  explorerCreateFolderSchema,
  explorerDocumentIdSchema,
  explorerExportDocumentSchema,
  explorerExportFolderSchema,
  explorerFolderIdSchema,
  explorerItemsSchema,
  explorerMoveFolderSchema,
  explorerRenameFolderSchema,
  explorerSetArchivedSchema,
  explorerTransferSchema,
  explorerContentSearchSchema,
  explorerThumbnailGetSchema,
  explorerThumbnailSaveSchema,
  reviewMemoryGetSchema,
  reviewMemoryRememberSchema,
} from '@shared/schemas/explorer';
import { ReviewMemoryService } from '@modules/reviewMemoryService';
import type { ChecklistsService } from '@modules/checklistsService';
import type { DeadlinesService } from '@modules/deadlinesService';
import { IntimationReaderService } from '@modules/intimationReaderService';
import type { AgendaService } from '@modules/agendaService';
import type { NotificationService } from '@services/notificationService';
import type { BackupService } from '@services/backupService';
import type { BootstrapConfigStore } from '@services/bootstrapConfig';
import type { AppointmentsService } from '@modules/appointmentsService';
import type { TemplatesService } from '@modules/templatesService';
import type { DocumentStudioService } from '@modules/documentStudioService';
import type { SearchService } from '@modules/searchService';
import { CommunicationsService } from '@modules/communicationsService';
import { ClientReportService } from '@modules/clientReportService';
import { VaultService } from '@services/vaultService';
import type { ImportersService } from '@modules/importersService';
import type { FinanceService } from '@modules/financeService';
import { TimeTrackingService } from '@modules/timeTrackingService';
import { UpdateCheckService } from '@services/updateCheckService';
import type { ReportsService } from '@modules/reportsService';
import type { AutomationsService } from '@modules/automationsService';
import type { AiAssistantService } from '@modules/aiAssistantService';
import { AiRuntimeService } from '@services/aiRuntimeService';
import {
  aiConfigSaveSchema,
  aiDeleteModelSchema,
  aiPullModelSchema,
  aiRunAnalysisSchema,
  aiRuntimeStatusQuerySchema,
  aiTestConnectionSchema,
  type AiProgressEventDto,
} from '@shared/schemas/ai';
import {
  automationCreateSchema,
  automationTestSchema,
  automationUpdateSchema,
  feeContractCreateSchema,
  financeExportSchema,
  financialEntryCreateSchema,
  recordPaymentSchema,
  reportExportSchema,
  reportQuerySchema,
  timeEntryBillSchema,
  timeEntryManualSchema,
  timeEntryStartSchema,
  timeEntryStopSchema,
} from '@shared/schemas/finance';
import { formatCentsBrl } from '@core/finance/calculations';
import {
  appointmentAudioAttachSchema,
  appointmentCreateSchema,
  appointmentUpdateSchema,
  checkConsistencyRequestSchema,
  clientsImportSchema,
  documentTemplateCreateSchema,
  documentTemplateImportDocxSchema,
  documentTemplateUpdateSchema,
  generateDocumentSchema,
  globalSearchQuerySchema,
  markCommunicationStatusSchema,
  prepareCommunicationSchema,
  trelloImportSchema,
  trelloPreviewSchema,
} from '@shared/schemas/productivity';
import {
  documentDraftSaveSchema,
  documentKitSaveSchema,
  letterheadImportSchema,
  letterheadSaveSchema,
  studioAssetImportSchema,
  studioBatchGenerateSchema,
  studioBatchPreviewSchema,
  studioGenerateSchema,
  studioTemplateSaveSchema,
  visualIdentitySaveSchema,
} from '@shared/schemas/studio';
import {
  backupScheduleConfigSchema,
  createBackupSchema,
  restoreBackupSchema,
  validateBackupSchema,
} from '@shared/schemas/backup';
import {
  agendaRangeSchema,
  calculateDeadlinePreviewSchema,
  completeDeadlineSchema,
  confirmDeadlineSchema,
  reopenDeadlineSchema,
  createCalendarEventSchema,
  createCourtCalendarSchema,
  createDeadlineSchema,
  createHearingSchema,
  createHolidaySchema,
  notificationPrefsSchema,
  parseIntimationFileSchema,
  parseIntimationTextSchema,
  snoozeNotificationSchema,
  updateHearingSchema,
  verifyCourtCalendarSchema,
  type NotificationItemDto,
  type NotificationPreferencesDto,
} from '@shared/schemas/deadlines';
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
  triageService: TriageService;
  documentsService: DocumentsService;
  checklistsService: ChecklistsService;
  deadlinesService: DeadlinesService;
  agendaService: AgendaService;
  notificationService: NotificationService;
  backupService: BackupService;
  configStore: BootstrapConfigStore;
  appointmentsService?: AppointmentsService;
  templatesService?: TemplatesService;
  documentStudioService?: DocumentStudioService;
  explorerService?: ExplorerService;
  searchService?: SearchService;
  communicationsService?: CommunicationsService;
  importersService?: ImportersService;
  financeService?: FinanceService;
  reportsService?: ReportsService;
  automationsService?: AutomationsService;
  aiAssistantService?: AiAssistantService;
  aiRuntimeService?: AiRuntimeService;
  datajudService?: DatajudService;
  calculatorsService?: CalculatorsService;
  cnjMonitorService?: CnjMonitorService;
  intimationReaderService?: IntimationReaderService;
  clientReportService?: ClientReportService;
  brLookupService?: BrLookupService;
  timeTrackingService?: TimeTrackingService;
  updateCheckService?: UpdateCheckService;
  emitAiProgress?: (event: AiProgressEventDto) => void;
  onSessionUnlocked?: () => void;
  onSessionLocked?: () => void;
  applyNotificationPrefs?: (prefs: NotificationPreferencesDto) => void;
  dispatchNativeToast?: (notif: NotificationItemDto) => void;
  selectDirectory: (defaultPath?: string) => Promise<string | null>;
  selectImageFile: () => Promise<string | null>;
  selectImportFiles: () => Promise<string[]>;
  selectBackupFile: () => Promise<string | null>;
  selectProductivityFile?: (kind: 'docx' | 'trello' | 'clients' | 'audio') => Promise<string | null>;
  selectStudioFile?: (kind: 'image_svg' | 'letterhead' | 'template') => Promise<string | null>;
  selectSaveFile?: (
    defaultName: string,
    ext: 'docx' | 'pdf' | 'csv' | 'xlsx',
  ) => Promise<string | null>;
  openExternalUrl?: (url: string) => Promise<boolean>;
  openFolderInExplorer: (folderPath: string) => Promise<void>;
  openExportedDocument: (filePath: string) => Promise<void>;
  getWatchedFolder: () => string | null;
  setWatchedFolder: (folderPath: string | null) => string | null;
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

  let fallbackCnjMonitor: CnjMonitorService | null = null;
  function cnjMonitor(): CnjMonitorService {
    if (services.cnjMonitorService) return services.cnjMonitorService;
    fallbackCnjMonitor ??= new CnjMonitorService(
      services.auditService,
      services.datajudService ?? new DatajudService(services.processesService, services.auditService),
    );
    return fallbackCnjMonitor;
  }

  let fallbackCalculators: CalculatorsService | null = null;
  function calculators(): CalculatorsService {
    if (services.calculatorsService) return services.calculatorsService;
    fallbackCalculators ??= new CalculatorsService(services.auditService);
    return fallbackCalculators;
  }

  function requireUserId(userId: string | null): string {
    if (!userId) {
      throw new AppError('UNAUTHORIZED', 'Usuário não autenticado.');
    }
    return userId;
  }

  const reviewMemory = new ReviewMemoryService();

  function requireExplorer(): ExplorerService {
    if (!services.explorerService) {
      throw new AppError('INTERNAL_ERROR', 'Explorador de documentos indisponível.');
    }
    return services.explorerService;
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
      handler: async ({ input }) => {
        // Permite escolha de pasta antes da inicialização (Onboarding); exige cofre desbloqueado depois
        if (services.configStore.getConfig().initialized && !services.session.isUnlocked()) {
          throw new AppError('UNAUTHORIZED', 'Autentique-se para selecionar pastas.');
        }
        return services.selectDirectory(input?.defaultPath);
      },
    }),
    [IPC_CHANNELS.SYSTEM_SELECT_IMAGE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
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
        services.onSessionUnlocked?.();
        return status;
      },
    }),
    [IPC_CHANNELS.AUTH_LOGIN]: defineSecureHandler({
      requireAuth: false,
      schema: loginInputSchema,
      handler: ({ input }) => {
        const status = services.authService.loginWithPassword(input.password, input.username);
        services.applyNativeTheme(status.theme);
        services.onSessionUnlocked?.();
        return status;
      },
    }),
    [IPC_CHANNELS.AUTH_UNLOCK_DPAPI]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: () => {
        const status = services.authService.unlockWithDpapi();
        services.applyNativeTheme(status.theme);
        services.onSessionUnlocked?.();
        return status;
      },
    }),
    [IPC_CHANNELS.AUTH_RECOVER]: defineSecureHandler({
      requireAuth: false,
      schema: recoverPasswordInputSchema,
      handler: ({ input }) => {
        const res = services.authService.recoverWithOfflineKey(input);
        services.onSessionUnlocked?.();
        return res;
      },
    }),
    [IPC_CHANNELS.AUTH_CHANGE_PASSWORD]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: changePasswordInputSchema,
      handler: ({ input }) => {
        services.authService.changePassword(input);
        return true;
      },
    }),
    [IPC_CHANNELS.AUTH_LOCK]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: () => {
        services.onSessionLocked?.();
        return services.authService.lock('manual');
      },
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
      handler: ({ input, conn, userId }) => {
        const sqlite = requireConn(conn).sqlite;
        const uid = requireUserId(userId);
        const created = services.casesService.create(sqlite, uid, input);
        if (services.automationsService) {
          const areaRow = sqlite
            .prepare('SELECT code FROM legal_areas WHERE id = ?')
            .get(created.caseItem.legalAreaId) as { code: string } | undefined;
          services.automationsService.dispatchEvent(sqlite, uid, {
            triggerEvent: 'case.created',
            entityId: created.caseItem.id,
            payload: {
              caseId: created.caseItem.id,
              clientId: created.caseItem.clientId,
              clientName: created.caseItem.clientName,
              title: created.caseItem.title,
              legalAreaCode: areaRow?.code ?? '',
              priority: created.caseItem.priority,
            },
          });
        }
        return created;
      },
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
    [IPC_CHANNELS.PROCESSES_DELETE_IMPACT]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: z.object({ id: z.string().min(1).max(80) }),
      handler: ({ input, conn }) => services.processesService.getDeletionImpact(requireConn(conn).sqlite, input.id),
    }),
    [IPC_CHANNELS.PROCESSES_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: z.object({ id: z.string().min(1).max(80) }),
      handler: ({ input, conn, userId }) => {
        services.processesService.softDelete(requireConn(conn).sqlite, requireUserId(userId), input.id);
        return { deleted: true };
      },
    }),
    [IPC_CHANNELS.PROCESSES_RESTORE]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: z.object({ id: z.string().min(1).max(80) }),
      handler: ({ input, conn, userId }) =>
        services.processesService.restore(requireConn(conn).sqlite, requireUserId(userId), input.id),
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
      handler: ({ conn, userId, session }) => {
        const role = session.getUser()!.roleCode;
        const data = services.dashboardService.getDashboardSummary(requireConn(conn).sqlite, userId ?? undefined);
        if (!hasPermission(role, 'finance:read')) {
          data.feesReceivableCents = 0;
          data.feesReceivedMonthCents = 0;
          data.officeExpensesMonthCents = 0;
          data.clientFundsBalanceCents = 0;
        }
        if (!hasPermission(role, 'audit:read')) data.recentActivities = [];
        if (!hasPermission(role, 'backup:manage')) {
          data.lastBackupAt = null;
          data.lastBackupStatus = null;
        }
        if (!hasPermission(role, 'deadlines:read')) {
          data.deadlinesToday = 0;
          data.overdueDeadlines = 0;
          data.deadlinesNext7Days = 0;
          data.pendingConfirmationDeadlines = 0;
          data.upcomingHearings = 0;
          data.unreadNotifications = 0;
        }
        return data;
      },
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
      handler: ({ conn, userId, session }) => {
        const role = session.getUser()!.roleCode;
        const data = services.dashboardService.getMyDaySummary(requireConn(conn).sqlite, userId ?? undefined);
        if (!hasPermission(role, 'kanban:read')) data.upcomingCards = [];
        if (!hasPermission(role, 'deadlines:read')) {
          data.overdueDeadlines = [];
          data.todayDeadlines = [];
          data.upcomingDeadlines = [];
          data.todayHearings = [];
          data.unreadNotifications = 0;
        }
        return data;
      },
    }),

    // === Fase 3: Triagem, Documentos, PDF e Checklists ===
    [IPC_CHANNELS.SYSTEM_SELECT_IMPORT_FILES]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: emptySchema,
      handler: async () => services.selectImportFiles(),
    }),
    [IPC_CHANNELS.SYSTEM_OPEN_FOLDER]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ folderPath: z.string().min(1) }),
      handler: async ({ input }) => {
        await services.openFolderInExplorer(input.folderPath);
        return true;
      },
    }),
    [IPC_CHANNELS.SYSTEM_OPEN_EXPORTED_DOCUMENT]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ filePath: z.string().min(1).max(1024) }),
      handler: async ({ input }) => {
        await services.openExportedDocument(input.filePath);
        return true;
      },
    }),
    [IPC_CHANNELS.TRIAGE_IMPORT_PATHS]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: importPathsSchema,
      handler: async ({ input, conn, session, userId }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return await services.triageService.importPaths(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.TRIAGE_QUEUE_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z
        .object({ status: z.enum(['pending', 'all', 'approved', 'rejected']).default('pending') })
        .optional(),
      handler: ({ input, conn }) =>
        services.triageService.listReviewQueue(
          requireConn(conn).sqlite,
          input?.status ?? 'pending',
        ),
    }),
    [IPC_CHANNELS.TRIAGE_QUEUE_DETAIL]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ reviewId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.triageService.getReviewDetail(requireConn(conn).sqlite, input.reviewId),
    }),
    [IPC_CHANNELS.TRIAGE_APPROVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: approveReviewSchema,
      handler: ({ input, conn, userId }) => {
        services.triageService.approveReviewItem(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.TRIAGE_BATCH_APPROVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: batchApproveSchema,
      handler: ({ input, conn, userId }) =>
        services.triageService.batchApproveLowRisk(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.reviewIds,
        ),
    }),
    [IPC_CHANNELS.TRIAGE_REJECT]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: rejectReviewSchema,
      handler: ({ input, conn, userId }) => {
        services.triageService.rejectReviewItem(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.reviewId,
          input.reason,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.TRIAGE_REPROCESS]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ reviewId: z.string().min(1) }),
      handler: async ({ input, conn, session, userId }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return await services.triageService.reprocessReviewItem(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input.reviewId,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.TRIAGE_WATCHED_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: emptySchema,
      handler: () => services.getWatchedFolder(),
    }),
    [IPC_CHANNELS.TRIAGE_WATCHED_SET]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ folderPath: z.string().nullable() }),
      handler: ({ input }) => services.setWatchedFolder(input.folderPath),
    }),
    [IPC_CHANNELS.DOCUMENTS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z
        .object({
          clientId: z.string().optional(),
          caseId: z.string().optional(),
          legalAreaId: z.string().optional(),
          includeTrashed: z.boolean().optional(),
          search: z.string().optional(),
        })
        .optional(),
      handler: ({ input, conn }) =>
        services.documentsService.listDocuments(requireConn(conn).sqlite, input ?? {}),
    }),
    [IPC_CHANNELS.DOCUMENTS_PREVIEW]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ documentId: z.string().min(1) }),
      handler: ({ input, conn, session }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return services.documentsService.getPreview(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            input.documentId,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_VERSIONS]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ documentId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.documentsService.listVersions(requireConn(conn).sqlite, input.documentId),
    }),
    [IPC_CHANNELS.DOCUMENTS_RENAME]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ documentId: z.string().min(1), newName: z.string().min(1).max(140) }),
      handler: ({ input, conn, userId }) => {
        services.documentsService.renameDocument(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.documentId,
          input.newName,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_TRASH]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ documentId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.documentsService.moveToTrash(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.documentId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_RESTORE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ documentId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.documentsService.restoreFromTrash(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.documentId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_EXPORT_FOLDERS]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: exportFoldersSchema,
      handler: ({ input, conn, session, userId }) => {
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        assertSafeExportPath(input.targetDir, [vaultRoot]);
        const dek = session.getDekCopy();
        if (!dek) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return services.documentsService.exportFolderStructure(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_BUILD_DOSSIER]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: buildDossierSchema,
      handler: async ({ input, conn, session, userId }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return await services.documentsService.buildDossier(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_PDF_EXTRACT_ROTATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: pdfExtractPagesSchema,
      handler: async ({ input, conn, session, userId }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return await services.documentsService.extractOrRotatePdf(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_PDF_REDACT]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: pdfRedactionSchema,
      handler: async ({ input, conn, session, userId }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return await services.documentsService.applyVerifiedRedaction(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DOCUMENTS_PDF_OPTIMIZE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: pdfOptimizeSchema,
      handler: async ({ input, conn, session, userId }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          return await services.documentsService.optimizePdfForFiling(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.CHECKLISTS_TEMPLATES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: emptySchema,
      handler: ({ conn }) =>
        services.checklistsService.listTemplates(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.CHECKLISTS_CASE_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ caseId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.checklistsService.getCaseChecklist(requireConn(conn).sqlite, input.caseId),
    }),
    [IPC_CHANNELS.CHECKLISTS_CASE_APPLY]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: applyChecklistSchema,
      handler: ({ input, conn, userId }) =>
        services.checklistsService.applyTemplateToCase(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.caseId,
          input.templateId,
        ),
    }),
    [IPC_CHANNELS.CHECKLISTS_CASE_TOGGLE_ITEM]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: toggleCaseChecklistItemSchema,
      handler: ({ input, conn }) =>
        services.checklistsService.toggleItemStatus(
          requireConn(conn).sqlite,
          input.itemId,
          input.status,
          input.linkedDocumentId,
        ),
    }),
    [IPC_CHANNELS.CHECKLISTS_CASE_ADD_ITEM]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: addCaseChecklistItemSchema,
      handler: ({ input, conn }) =>
        services.checklistsService.addCustomItem(requireConn(conn).sqlite, input),
    }),

    // === Fase 4: Prazos, Calendários, Feriados, Audiências, Agenda e Notificações ===
    [IPC_CHANNELS.DEADLINES_PREVIEW]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:read',
      schema: calculateDeadlinePreviewSchema,
      handler: ({ input, conn }) =>
        services.deadlinesService.previewCalculation(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.DEADLINES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:read',
      schema: z
        .object({
          status: z.string().optional(),
          clientId: z.string().optional(),
          caseId: z.string().optional(),
        })
        .optional(),
      handler: ({ input, conn }) =>
        services.deadlinesService.listDeadlines(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.DEADLINES_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:read',
      schema: z.object({ deadlineId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.deadlinesService.getDeadlineDetail(requireConn(conn).sqlite, input.deadlineId),
    }),
    [IPC_CHANNELS.DEADLINES_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: createDeadlineSchema,
      handler: ({ input, conn, userId }) => {
        const sqlite = requireConn(conn).sqlite;
        const uid = requireUserId(userId);
        const created = services.deadlinesService.createDeadline(sqlite, uid, input);
        services.automationsService?.dispatchEvent(sqlite, uid, {
          triggerEvent: 'deadline.created',
          entityId: created.id,
          payload: {
            caseId: created.caseId,
            clientId: created.clientId,
            clientName: created.clientName ?? '',
            title: created.title,
            priority: created.priority,
          },
        });
        return created;
      },
    }),
    [IPC_CHANNELS.DEADLINES_CONFIRM]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: confirmDeadlineSchema,
      handler: ({ input, conn, userId }) =>
        services.deadlinesService.confirmDeadline(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.DEADLINES_COMPLETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: completeDeadlineSchema,
      handler: ({ input, conn, userId }) =>
        services.deadlinesService.completeDeadline(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.DEADLINES_REOPEN]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: reopenDeadlineSchema,
      handler: ({ input, conn, userId }) =>
        services.deadlinesService.reopenDeadline(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.DEADLINES_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: z.object({ deadlineId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.deadlinesService.deleteDeadline(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.deadlineId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.CALENDARS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:read',
      schema: emptySchema,
      handler: ({ conn }) => services.deadlinesService.listCalendars(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.CALENDARS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: createCourtCalendarSchema,
      handler: ({ input, conn, userId }) =>
        services.deadlinesService.createCalendar(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.CALENDARS_SET_VERIFIED]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: verifyCourtCalendarSchema,
      handler: ({ input, conn, userId }) => {
        services.deadlinesService.setCalendarVerified(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.calendarId,
          input.isVerified,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.HOLIDAYS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:read',
      schema: z.object({ courtCalendarId: z.string().optional() }).optional(),
      handler: ({ input, conn }) =>
        services.deadlinesService.listHolidays(requireConn(conn).sqlite, input?.courtCalendarId),
    }),
    [IPC_CHANNELS.HOLIDAYS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: createHolidaySchema,
      handler: ({ input, conn, userId }) =>
        services.deadlinesService.createHoliday(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.HOLIDAYS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: z.object({ holidayId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.deadlinesService.deleteHoliday(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.holidayId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.HEARINGS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:read',
      schema: z
        .object({
          status: z.string().optional(),
          caseId: z.string().optional(),
          clientId: z.string().optional(),
        })
        .optional(),
      handler: ({ input, conn }) =>
        services.agendaService.listHearings(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.HEARINGS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: createHearingSchema,
      handler: ({ input, conn, userId }) =>
        services.agendaService.createHearing(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.HEARINGS_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: updateHearingSchema,
      handler: ({ input, conn, userId }) =>
        services.agendaService.updateHearing(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.HEARINGS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: z.object({ hearingId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.agendaService.deleteHearing(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.hearingId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.AGENDA_RANGE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:read',
      schema: agendaRangeSchema,
      handler: ({ input, conn }) =>
        services.agendaService.listRange(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.AGENDA_EVENT_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: createCalendarEventSchema,
      handler: ({ input, conn, userId }) =>
        services.agendaService.createEvent(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        ),
    }),
    [IPC_CHANNELS.AGENDA_EVENT_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: z.object({ eventId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.agendaService.deleteEvent(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.eventId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.NOTIFICATIONS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: z.object({ unreadOnly: z.boolean().optional() }).optional(),
      handler: ({ input, conn, userId }) =>
        services.notificationService.listNotifications(
          requireConn(conn).sqlite,
          requireUserId(userId),
          Boolean(input?.unreadOnly),
        ),
    }),
    [IPC_CHANNELS.NOTIFICATIONS_BRIEFING]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: emptySchema,
      handler: ({ conn, userId }) =>
        services.notificationService.getDailyBriefing(
          requireConn(conn).sqlite,
          requireUserId(userId),
        ),
    }),
    [IPC_CHANNELS.NOTIFICATIONS_MARK_READ]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: z.object({ notificationId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.notificationService.markRead(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.notificationId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.NOTIFICATIONS_ACKNOWLEDGE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: z.object({ notificationId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        services.notificationService.acknowledge(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.notificationId,
        );
        return true;
      },
    }),
    [IPC_CHANNELS.NOTIFICATIONS_MARK_ALL_READ]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: emptySchema,
      handler: ({ conn, userId }) => {
        services.notificationService.markAllRead(requireConn(conn).sqlite, requireUserId(userId));
        return true;
      },
    }),
    [IPC_CHANNELS.NOTIFICATIONS_SNOOZE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: snoozeNotificationSchema,
      handler: ({ input, conn, userId }) =>
        services.notificationService.snoozeNotification(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.notificationId,
          input.minutes,
        ),
    }),
    [IPC_CHANNELS.NOTIFICATIONS_PREFS_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: emptySchema,
      handler: ({ conn }) => services.notificationService.getPreferences(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.NOTIFICATIONS_PREFS_SET]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: notificationPrefsSchema,
      handler: ({ input, conn, userId }) => {
        const saved = services.notificationService.savePreferences(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
        services.applyNotificationPrefs?.(saved);
        return saved;
      },
    }),
    [IPC_CHANNELS.NOTIFICATIONS_TEST_WINDOWS]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: emptySchema,
      handler: ({ conn, userId }) =>
        services.notificationService.createTestNotification(
          requireConn(conn).sqlite,
          requireUserId(userId),
          services.dispatchNativeToast,
        ),
    }),

    // === Fase 5: Backup Criptografado e Restauração ===
    [IPC_CHANNELS.SYSTEM_SELECT_BACKUP_FILE]: defineSecureHandler({
      requireAuth: false,
      schema: emptySchema,
      handler: async ({ session }) => {
        if (services.configStore.getConfig().initialized) {
          const user = session.getUser();
          if (!user) throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
          assertPermission(user.roleCode, 'backup:manage');
        }
        return services.selectBackupFile();
      },
    }),
    [IPC_CHANNELS.BACKUP_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'backup:manage',
      schema: emptySchema,
      handler: ({ conn }) => services.backupService.listBackups(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.BACKUP_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'backup:manage',
      schema: createBackupSchema,
      handler: ({ input, conn, userId }) => {
        const dek = services.session.getDekCopy();
        const status = services.authService.getStatus();
        if (!dek || !status.vaultRootPath) {
          throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        }
        try {
          const office = services.officeService.getOfficeSettings(requireConn(conn).sqlite);
          const envelope = services.configStore.getVaultEnvelope(status.vaultRootPath);
          if (!envelope) {
            throw new AppError('NOT_FOUND', 'Envelope criptográfico do cofre não encontrado.');
          }
          const targetDir = input.targetDir ?? office.backupRootPath;
          if (!targetDir) {
            throw new AppError('VALIDATION_ERROR', 'Diretório de backup não configurado.');
          }
          return services.backupService.createBackup(requireConn(conn).sqlite, dek, {
            vaultRootPath: status.vaultRootPath,
            targetDir,
            userId: requireUserId(userId),
            appVersion: status.appVersion,
            envelope,
            backupKind: input.backupKind,
          });
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.BACKUP_VALIDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'backup:manage',
      schema: validateBackupSchema,
      handler: ({ input }) => {
        const dek = input.credentialMode === 'session' ? services.session.getDekCopy() : null;
        try {
          return services.backupService.validateBackupDryRun({
            backupFilePath: input.backupFilePath,
            currentDek: dek,
            masterPassword: input.credentialMode === 'password' ? input.secret : undefined,
            recoveryKey: input.credentialMode === 'recovery_key' ? input.secret : undefined,
          });
        } finally {
          dek?.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.BACKUP_RESTORE]: defineSecureHandler({
      requireAuth: false,
      schema: restoreBackupSchema,
      handler: ({ input, conn, userId, session }) => {
        const config = services.configStore.getConfig();
        if (config.initialized) {
          const user = session.getUser();
          if (!user || !conn) throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
          assertPermission(user.roleCode, 'backup:manage');
        } else if (input.credentialMode === 'session' || !input.secret) {
          throw new AppError('UNAUTHORIZED', 'Informe a senha mestre ou o kit do backup.');
        }
        const target = assertSafeExportPath(input.targetVaultRootPath, config.vaultRootPath ? [config.vaultRootPath] : []);
        if (detectCloudSyncPath(target).isCloudSynced) {
          throw new AppError('VALIDATION_ERROR', 'Escolha uma pasta local fora de áreas sincronizadas.');
        }
        const dek = input.credentialMode === 'session' ? services.session.getDekCopy() : null;
        try {
          const res = services.backupService.restoreBackupToDirectory({
            backupFilePath: input.backupFilePath,
            targetVaultRootPath: target,
            currentDek: dek,
            masterPassword: input.credentialMode === 'password' ? input.secret : undefined,
            recoveryKey: input.credentialMode === 'recovery_key' ? input.secret : undefined,
            allowNonEmptyTarget: input.allowNonEmptyTarget,
            recoveryBackupRoot: config.initialized ? undefined : services.authService.getStatus().defaultBackupRootPath,
          });
          if (!config.initialized) {
            services.configStore.saveConfig({
              ...config,
              initialized: true,
              vaultRootPath: res.restoredPath,
              backupRootPath: services.authService.getStatus().defaultBackupRootPath,
              dpapiEnabled: false,
            });
            return res;
          }
          services.auditService.append(requireConn(conn).sqlite, {
            userId: requireUserId(userId),
            action: 'backup.restored_to_directory',
            entityType: 'backups',
            summary: {
              fileCount: res.fileCount,
              auditChainValid: res.auditChainValid,
              manifestSha256: res.manifestSha256,
            },
          });
          return res;
        } finally {
          dek?.fill(0);
        }
      },
    }),

    // =========================================================================
    // FASE 6 — Produtividade Jurídica, Busca Global FTS5, Comunicação e Importações
    // =========================================================================
    [IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL_URL]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: z.object({ url: z.string().min(5).max(4000) }),
      handler: async ({ input }) => {
        if (!services.openExternalUrl) {
          throw new AppError('INTERNAL_ERROR', 'Abertura externa indisponível neste contexto.');
        }
        return services.openExternalUrl(input.url);
      },
    }),
    [IPC_CHANNELS.SYSTEM_SELECT_PRODUCTIVITY_FILE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ kind: z.enum(['docx', 'trello', 'clients', 'audio']) }),
      handler: async ({ input }) => {
        if (!services.selectProductivityFile) return null;
        return services.selectProductivityFile(input.kind);
      },
    }),
    [IPC_CHANNELS.SYSTEM_SELECT_SAVE_FILE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ defaultName: z.string().min(1), ext: z.enum(['docx', 'pdf', 'csv', 'xlsx']) }),
      handler: async ({ input }) => {
        if (!services.selectSaveFile) return null;
        return services.selectSaveFile(input.defaultName, input.ext);
      },
    }),
    [IPC_CHANNELS.APPOINTMENTS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:read',
      schema: z
        .object({
          clientId: z.string().optional(),
          caseId: z.string().optional(),
          status: z.string().optional(),
          search: z.string().optional(),
        })
        .optional(),
      handler: ({ conn, input }) => {
        if (!services.appointmentsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de atendimentos indisponível.');
        }
        return services.appointmentsService.list(requireConn(conn).sqlite, input ?? {});
      },
    }),
    [IPC_CHANNELS.APPOINTMENTS_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:read',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ conn, input }) => {
        if (!services.appointmentsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de atendimentos indisponível.');
        }
        return services.appointmentsService.getById(requireConn(conn).sqlite, input.id);
      },
    }),
    [IPC_CHANNELS.APPOINTMENTS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: appointmentCreateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.appointmentsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de atendimentos indisponível.');
        }
        const sqlite = requireConn(conn).sqlite;
        const created = services.appointmentsService.create(sqlite, requireUserId(userId), input);
        services.searchService?.rebuildIndex(sqlite);
        return created;
      },
    }),
    [IPC_CHANNELS.APPOINTMENTS_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: appointmentUpdateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.appointmentsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de atendimentos indisponível.');
        }
        const sqlite = requireConn(conn).sqlite;
        const updated = services.appointmentsService.update(sqlite, requireUserId(userId), input);
        services.searchService?.rebuildIndex(sqlite);
        return updated;
      },
    }),
    [IPC_CHANNELS.APPOINTMENTS_ATTACH_AUDIO]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: appointmentAudioAttachSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.appointmentsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de atendimentos indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        }
        try {
          const sqlite = requireConn(conn).sqlite;
          const res = services.appointmentsService.attachOptInAudio(
            sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input,
          );
          services.searchService?.rebuildIndex(sqlite);
          return res;
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.TEMPLATES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z
        .object({
          kind: z.enum(['template', 'snippet']).optional(),
          category: z.string().optional(),
          search: z.string().optional(),
        })
        .optional(),
      handler: ({ conn, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        return services.templatesService.listTemplates(requireConn(conn).sqlite, input ?? {});
      },
    }),
    [IPC_CHANNELS.TEMPLATES_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ conn, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        return services.templatesService.getTemplate(requireConn(conn).sqlite, input.id);
      },
    }),
    [IPC_CHANNELS.TEMPLATES_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: documentTemplateCreateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        const sqlite = requireConn(conn).sqlite;
        const res = services.templatesService.createTemplate(sqlite, requireUserId(userId), input);
        services.searchService?.rebuildIndex(sqlite);
        return res;
      },
    }),
    [IPC_CHANNELS.TEMPLATES_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: documentTemplateUpdateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        const sqlite = requireConn(conn).sqlite;
        const res = services.templatesService.updateTemplate(sqlite, requireUserId(userId), input);
        services.searchService?.rebuildIndex(sqlite);
        return res;
      },
    }),
    [IPC_CHANNELS.TEMPLATES_IMPORT_DOCX]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: documentTemplateImportDocxSchema,
      handler: async ({ conn, userId, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        }
        try {
          const sqlite = requireConn(conn).sqlite;
          const res = await services.templatesService.importDocxTemplate(
            sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input,
          );
          services.searchService?.rebuildIndex(sqlite);
          return res;
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.TEMPLATES_PREVIEW_GEN]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({
        templateId: z.string().min(1),
        clientId: z.string().min(1).nullable().optional(),
        caseId: z.string().min(1).nullable().optional(),
        processId: z.string().min(1).nullable().optional(),
        customVariables: z.record(z.string(), z.string()).optional(),
      }),
      handler: ({ conn, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        return services.templatesService.previewGeneration(requireConn(conn).sqlite, input);
      },
    }),
    [IPC_CHANNELS.TEMPLATES_GENERATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: generateDocumentSchema,
      handler: async ({ conn, userId, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        }
        try {
          const sqlite = requireConn(conn).sqlite;
          const res = await services.templatesService.generateDocument(
            sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input,
          );
          services.searchService?.rebuildIndex(sqlite);
          return res;
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.TEMPLATES_CHECK_CONSISTENCY]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: checkConsistencyRequestSchema,
      handler: ({ conn, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        return services.templatesService.checkConsistency(requireConn(conn).sqlite, input);
      },
    }),
    [IPC_CHANNELS.TEMPLATES_LIST_GENERATED]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z
        .object({
          clientId: z.string().optional(),
          caseId: z.string().optional(),
        })
        .optional(),
      handler: ({ conn, input }) => {
        if (!services.templatesService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de modelos indisponível.');
        }
        return services.templatesService.listGeneratedDocuments(requireConn(conn).sqlite, input ?? {});
      },
    }),
    [IPC_CHANNELS.SEARCH_GLOBAL]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: globalSearchQuerySchema,
      handler: ({ conn, session, input }) => {
        if (!services.searchService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de busca indisponível.');
        }
        const roleCode = session.getUser()?.roleCode ?? 'viewer';
        return services.searchService.search(requireConn(conn).sqlite, roleCode, input);
      },
    }),
    [IPC_CHANNELS.SEARCH_REBUILD_INDEX]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.searchService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de busca indisponível.');
        }
        return services.searchService.rebuildIndex(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.COMMUNICATIONS_TEMPLATES]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:read',
      schema: emptySchema,
      handler: () => {
        if (!services.communicationsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de comunicação indisponível.');
        }
        return services.communicationsService.listTemplates();
      },
    }),
    [IPC_CHANNELS.COMMUNICATIONS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:read',
      schema: z
        .object({
          clientId: z.string().optional(),
          caseId: z.string().optional(),
        })
        .optional(),
      handler: ({ conn, input }) => {
        if (!services.communicationsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de comunicação indisponível.');
        }
        return services.communicationsService.list(requireConn(conn).sqlite, input ?? {});
      },
    }),
    [IPC_CHANNELS.COMMUNICATIONS_PREPARE]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: prepareCommunicationSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.communicationsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de comunicação indisponível.');
        }
        return services.communicationsService.prepare(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.COMMUNICATIONS_MARK_STATUS]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: markCommunicationStatusSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.communicationsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de comunicação indisponível.');
        }
        return services.communicationsService.markStatus(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.IMPORTERS_BATCHES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.importersService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de importações indisponível.');
        }
        return services.importersService.listImportBatches(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.IMPORTERS_TRELLO_PREVIEW]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: trelloPreviewSchema,
      handler: ({ conn, input }) => {
        if (!services.importersService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de importações indisponível.');
        }
        return services.importersService.previewTrello(requireConn(conn).sqlite, input);
      },
    }),
    [IPC_CHANNELS.IMPORTERS_TRELLO_APPLY]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: trelloImportSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.importersService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de importações indisponível.');
        }
        return services.importersService.importTrello(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.IMPORTERS_CLIENTS_PREVIEW]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: clientsImportSchema.pick({
        filePath: true,
        rawBase64: true,
        fileName: true,
        sourceFormat: true,
      }),
      handler: ({ input }) => {
        if (!services.importersService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de importações indisponível.');
        }
        return services.importersService.previewClients(input);
      },
    }),
    [IPC_CHANNELS.IMPORTERS_CLIENTS_APPLY]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: clientsImportSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.importersService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de importações indisponível.');
        }
        const sqlite = requireConn(conn).sqlite;
        const res = services.importersService.importClients(sqlite, requireUserId(userId), input);
        services.searchService?.rebuildIndex(sqlite);
        return res;
      },
    }),
    [IPC_CHANNELS.IMPORTERS_UNDO_BATCH]: defineSecureHandler({
      requireAuth: true,
      permission: 'kanban:write',
      schema: z.object({ batchId: z.string().min(1) }),
      handler: ({ conn, userId, input }) => {
        if (!services.importersService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de importações indisponível.');
        }
        const sqlite = requireConn(conn).sqlite;
        const res = services.importersService.undoImportBatch(
          sqlite,
          requireUserId(userId),
          input.batchId,
        );
        services.searchService?.rebuildIndex(sqlite);
        return res;
      },
    }),

    // =========================================================================
    // FASE 7 — Financeiro, Relatórios e Automações Locais
    // =========================================================================
    [IPC_CHANNELS.FINANCE_SUMMARY]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        return services.financeService.getSummary(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.FINANCE_CONTRACTS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:read',
      schema: z
        .object({
          clientId: z.string().optional(),
          ownershipType: z.string().optional(),
          status: z.string().optional(),
        })
        .optional(),
      handler: ({ conn, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        return services.financeService.listContracts(requireConn(conn).sqlite, input ?? {});
      },
    }),
    [IPC_CHANNELS.FINANCE_CONTRACTS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:write',
      schema: feeContractCreateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        return services.financeService.createContract(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.FINANCE_ENTRIES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:read',
      schema: z
        .object({
          clientId: z.string().optional(),
          ownershipType: z.string().optional(),
          entryKind: z.string().optional(),
          status: z.string().optional(),
        })
        .optional(),
      handler: ({ conn, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        return services.financeService.listEntries(requireConn(conn).sqlite, input ?? {});
      },
    }),
    [IPC_CHANNELS.FINANCE_ENTRIES_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:write',
      schema: financialEntryCreateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        return services.financeService.createEntry(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.FINANCE_ENTRIES_CANCEL]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:write',
      schema: z.object({ entryId: z.string().min(1) }),
      handler: ({ conn, userId, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        return services.financeService.cancelEntry(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.entryId,
        );
      },
    }),
    [IPC_CHANNELS.FINANCE_PAYMENTS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        return services.financeService.listPayments(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.FINANCE_PAYMENTS_RECORD]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:write',
      schema: recordPaymentSchema,
      handler: async ({ conn, userId, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        }
        try {
          const sqlite = requireConn(conn).sqlite;
          const uid = requireUserId(userId);
          const payment = await services.financeService.recordPayment(
            sqlite,
            vaultRoot,
            dek,
            uid,
            input,
          );
          services.searchService?.rebuildIndex(sqlite);
          services.automationsService?.dispatchEvent(sqlite, uid, {
            triggerEvent: 'payment.received',
            entityId: payment.id,
            payload: {
              clientName: payment.clientName ?? 'Cliente',
              ownershipType: payment.ownershipType,
              amountCents: payment.amountCents,
              amountBrl: formatCentsBrl(payment.amountCents),
              receiptNumber: payment.receiptNumber,
              title: payment.description,
            },
          });
          return payment;
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.FINANCE_EXPORT_LEDGER]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:read',
      schema: financeExportSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        assertSafeExportPath(input.targetPath, vaultRoot ? [vaultRoot] : []);
        return services.financeService.exportLedger(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.FINANCE_EXPORT_RECEIPT]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:read',
      schema: z.object({ paymentId: z.string().min(1), targetPath: z.string().min(1) }),
      handler: ({ conn, userId, input }) => {
        if (!services.financeService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço financeiro indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!vaultRoot) {
          throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        }
        assertSafeExportPath(input.targetPath, [vaultRoot]);
        const dek = services.session.getDekCopy();
        if (!dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        }
        try {
          return services.financeService.exportReceiptPdf(
            requireConn(conn).sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input.paymentId,
            input.targetPath,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.REPORTS_GENERATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: reportQuerySchema,
      handler: ({ conn, session, input }) => {
        if (!services.reportsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de relatórios indisponível.');
        }
        const roleCode = session.getUser()?.roleCode ?? 'viewer';
        return services.reportsService.generateReportData(
          requireConn(conn).sqlite,
          roleCode,
          input,
        );
      },
    }),
    [IPC_CHANNELS.REPORTS_EXPORT]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: reportExportSchema,
      handler: ({ conn, session, userId, input }) => {
        if (!services.reportsService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço de relatórios indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        assertSafeExportPath(input.targetPath, vaultRoot ? [vaultRoot] : []);
        const roleCode = session.getUser()?.roleCode ?? 'viewer';
        return services.reportsService.exportReport(
          requireConn(conn).sqlite,
          roleCode,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.AUTOMATIONS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.automationsService) {
          throw new AppError('INTERNAL_ERROR', 'Motor de automações indisponível.');
        }
        return services.automationsService.listRules(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.AUTOMATIONS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: automationCreateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.automationsService) {
          throw new AppError('INTERNAL_ERROR', 'Motor de automações indisponível.');
        }
        return services.automationsService.createRule(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.AUTOMATIONS_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: automationUpdateSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.automationsService) {
          throw new AppError('INTERNAL_ERROR', 'Motor de automações indisponível.');
        }
        return services.automationsService.updateRule(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.AUTOMATIONS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ conn, userId, input }) => {
        if (!services.automationsService) {
          throw new AppError('INTERNAL_ERROR', 'Motor de automações indisponível.');
        }
        return services.automationsService.deleteRule(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
        );
      },
    }),
    [IPC_CHANNELS.AUTOMATIONS_TEST]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: automationTestSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.automationsService) {
          throw new AppError('INTERNAL_ERROR', 'Motor de automações indisponível.');
        }
        return services.automationsService.testRule(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.AUTOMATIONS_RUNS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: z.object({ automationId: z.string().optional() }).optional(),
      handler: ({ conn, input }) => {
        if (!services.automationsService) {
          throw new AppError('INTERNAL_ERROR', 'Motor de automações indisponível.');
        }
        return services.automationsService.listRuns(
          requireConn(conn).sqlite,
          input?.automationId,
        );
      },
    }),

    // =========================================================================
    // FASE 8 — Inteligência Artificial Avançada (Opcional / Opt-in + Anti-Injeção)
    // =========================================================================
    [IPC_CHANNELS.AI_CONFIG_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.aiAssistantService) {
          throw new AppError('INTERNAL_ERROR', 'Assistente de IA indisponível.');
        }
        const dek = services.session.getDekCopy();
        try {
          return services.aiAssistantService.getConfig(requireConn(conn).sqlite, dek);
        } finally {
          dek?.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.AI_CONFIG_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: aiConfigSaveSchema,
      handler: ({ conn, userId, input }) => {
        if (!services.aiAssistantService) {
          throw new AppError('INTERNAL_ERROR', 'Assistente de IA indisponível.');
        }
        const dek = services.session.getDekCopy();
        if (!dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        }
        try {
          return services.aiAssistantService.saveConfig(
            requireConn(conn).sqlite,
            dek,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.AI_TEST_CONNECTION]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: aiTestConnectionSchema,
      handler: async ({ conn, userId, input }) => {
        if (!services.aiAssistantService) {
          throw new AppError('INTERNAL_ERROR', 'Assistente de IA indisponível.');
        }
        const dek = services.session.getDekCopy();
        if (!dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        }
        try {
          return await services.aiAssistantService.testConnection(
            requireConn(conn).sqlite,
            dek,
            requireUserId(userId),
            input.provider,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.AI_CASE_DOCUMENTS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ caseId: z.string().min(1) }),
      handler: ({ conn, input }) => {
        if (!services.aiAssistantService) {
          throw new AppError('INTERNAL_ERROR', 'Assistente de IA indisponível.');
        }
        return services.aiAssistantService.listAuthorizedCaseDocuments(
          requireConn(conn).sqlite,
          input.caseId,
        );
      },
    }),
    [IPC_CHANNELS.AI_RUN_ANALYSIS]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: aiRunAnalysisSchema,
      handler: async ({ conn, userId, input, session }) => {
        if (!services.aiAssistantService) {
          throw new AppError('INTERNAL_ERROR', 'Assistente de IA indisponível.');
        }
        const dek = services.session.getDekCopy();
        if (!dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        }
        try {
          const sqlite = requireConn(conn).sqlite;
          if (services.aiAssistantService.getConfig(sqlite).activeProvider !== 'ollama') {
            assertPermission(session.getUser()!.roleCode, 'ai:external');
          }
          return await services.aiAssistantService.runAnalysis(sqlite, dek, requireUserId(userId), input, session.getOperationSignal());
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.AI_HISTORY_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ caseId: z.string().optional() }).optional(),
      handler: ({ conn, input }) => {
        if (!services.aiAssistantService) {
          throw new AppError('INTERNAL_ERROR', 'Assistente de IA indisponível.');
        }
        return services.aiAssistantService.listHistory(requireConn(conn).sqlite, input?.caseId);
      },
    }),
    [IPC_CHANNELS.AI_ENV_STATUS]: defineSecureHandler({
      requireAuth: false,
      schema: aiRuntimeStatusQuerySchema,
      handler: async ({ input }) => {
        if (services.configStore.getConfig().initialized) {
          if (!services.session.isUnlocked()) {
            throw new AppError('UNAUTHORIZED', 'Autentique-se para inspecionar o ambiente de IA.');
          }
          const user = services.session.getUser();
          if (user) {
            assertPermission(user.roleCode, 'settings:read');
          }
        }
        const runtime = services.aiRuntimeService ?? new AiRuntimeService();
        return runtime.inspectEnvironment(input?.ollamaBaseUrl);
      },
    }),
    [IPC_CHANNELS.AI_INSTALL_OLLAMA]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: emptySchema,
      handler: async () => {
        const runtime = services.aiRuntimeService ?? new AiRuntimeService();
        return runtime.installOllama((evt) => services.emitAiProgress?.(evt));
      },
    }),
    [IPC_CHANNELS.AI_START_OLLAMA]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: aiRuntimeStatusQuerySchema,
      handler: async ({ input }) => {
        const runtime = services.aiRuntimeService ?? new AiRuntimeService();
        return runtime.startOllamaServer(input?.ollamaBaseUrl);
      },
    }),
    [IPC_CHANNELS.AI_PULL_MODEL]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: aiPullModelSchema,
      handler: async ({ input }) => {
        const runtime = services.aiRuntimeService ?? new AiRuntimeService();
        return runtime.pullModel(input.modelName, input.ollamaBaseUrl, (evt) =>
          services.emitAiProgress?.(evt),
        );
      },
    }),
    [IPC_CHANNELS.AI_DELETE_MODEL]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: aiDeleteModelSchema,
      handler: async ({ input }) => {
        const runtime = services.aiRuntimeService ?? new AiRuntimeService();
        return runtime.deleteModel(input.modelName, input.ollamaBaseUrl);
      },
    }),
    [IPC_CHANNELS.DATAJUD_CONFIG_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:read',
      schema: emptySchema,
      handler: ({ conn, session }) => {
        const svc =
          services.datajudService ??
          new DatajudService(services.processesService, services.auditService);
        const dek = session.getDekCopy();
        try {
          return svc.getConfig(requireConn(conn).sqlite, dek);
        } finally {
          dek?.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DATAJUD_CONFIG_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:write',
      schema: datajudConfigUpdateSchema,
      handler: ({ conn, session, userId, input }) => {
        const svc =
          services.datajudService ??
          new DatajudService(services.processesService, services.auditService);
        const dek = session.getDekCopy();
        try {
          return svc.saveConfig(requireConn(conn).sqlite, requireUserId(userId), input, dek);
        } finally {
          dek?.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DATAJUD_SYNC_PROCESS]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: datajudSyncProcessSchema,
      handler: async ({ conn, session, userId, input }) => {
        const svc =
          services.datajudService ??
          new DatajudService(services.processesService, services.auditService);
        const dek = session.getDekCopy();
        try {
          return await svc.syncProcess(requireConn(conn).sqlite, requireUserId(userId), input, dek);
        } finally {
          dek?.fill(0);
        }
      },
    }),
    // === Monitoramento do CNJ: intimações pela OAB (DJEN) e checagem diária ===
    [IPC_CHANNELS.CNJ_MONITOR_CONFIG_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:read',
      schema: emptySchema,
      handler: ({ conn }) => cnjMonitor().getConfig(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.CNJ_MONITOR_CONFIG_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: cnjMonitorConfigUpdateSchema,
      handler: ({ conn, userId, input }) =>
        cnjMonitor().updateConfig(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.CNJ_MONITOR_RUN]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: emptySchema,
      handler: async ({ conn, session, userId }) => {
        const dek = session.getDekCopy();
        try {
          return await cnjMonitor().runCheck(requireConn(conn).sqlite, requireUserId(userId), dek, { mode: 'manual' });
        } finally {
          dek?.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.DJEN_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:read',
      schema: djenListSchema,
      handler: ({ conn, input }) => cnjMonitor().list(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.DJEN_COUNT_NEW]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:read',
      schema: emptySchema,
      handler: ({ conn }) => cnjMonitor().countNew(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.DJEN_LINK]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: djenLinkSchema,
      handler: ({ conn, userId, input }) =>
        cnjMonitor().link(requireConn(conn).sqlite, requireUserId(userId), input.id, input.processId),
    }),
    [IPC_CHANNELS.DJEN_SET_STATUS]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: djenStatusSchema,
      handler: ({ conn, userId, input }) =>
        cnjMonitor().setStatus(requireConn(conn).sqlite, requireUserId(userId), input.id, input.status),
    }),
    [IPC_CHANNELS.DJEN_MARK_ACTION]: defineSecureHandler({
      requireAuth: true,
      permission: 'processes:write',
      schema: djenMarkActionSchema,
      handler: ({ conn, userId, input }) =>
        cnjMonitor().markAction(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    // === Calculadoras jurídicas ===
    [IPC_CHANNELS.CALCULATIONS_COMPUTE]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:read',
      schema: calculationRequestSchema,
      handler: ({ conn, input }) => calculators().compute(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.CALCULATIONS_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:write',
      schema: calculationSaveSchema,
      handler: ({ conn, userId, input }) => calculators().save(requireConn(conn).sqlite, requireUserId(userId), input),
    }),
    [IPC_CHANNELS.CALCULATIONS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:read',
      schema: calculationListSchema,
      handler: ({ conn, input }) => calculators().list(requireConn(conn).sqlite, input ?? { kind: 'all' }),
    }),
    [IPC_CHANNELS.CALCULATIONS_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:read',
      schema: z.object({ id: z.string().min(1).max(80) }),
      handler: ({ conn, input }) => calculators().get(requireConn(conn).sqlite, input.id),
    }),
    [IPC_CHANNELS.CALCULATIONS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:write',
      schema: z.object({ id: z.string().min(1).max(80) }),
      handler: ({ conn, userId, input }) => {
        calculators().softDelete(requireConn(conn).sqlite, requireUserId(userId), input.id);
        return { deleted: true };
      },
    }),
    [IPC_CHANNELS.CALCULATIONS_RESTORE]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:write',
      schema: z.object({ id: z.string().min(1).max(80) }),
      handler: ({ conn, userId, input }) => calculators().restore(requireConn(conn).sqlite, requireUserId(userId), input.id),
    }),
    [IPC_CHANNELS.CALCULATIONS_EXPORT]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:read',
      schema: calculationExportSchema,
      handler: async ({ conn, session, userId, input }) => {
        const sqlite = requireConn(conn).sqlite;
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        assertSafeExportPath(input.targetPath, vaultRoot ? [vaultRoot] : []);
        if (input.format !== 'pdf') {
          return calculators().exportFile(sqlite, requireUserId(userId), input, null);
        }
        const studio = services.documentStudioService;
        if (!studio || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        const dek = session.getDekCopy();
        if (!dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return await calculators().exportFile(sqlite, requireUserId(userId), input, (pdfInput) =>
            studio.renderAstToPdf(sqlite, vaultRoot, dek, pdfInput),
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.CALCULATIONS_INDICES_STATUS]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:read',
      schema: emptySchema,
      handler: ({ conn }) => calculators().indexStatus(requireConn(conn).sqlite),
    }),
    [IPC_CHANNELS.CALCULATIONS_INDICES_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'calculations:write',
      schema: economicIndexUpdateSchema,
      handler: ({ conn, userId }) => calculators().updateIndices(requireConn(conn).sqlite, requireUserId(userId)),
    }),
    [IPC_CHANNELS.INTIMATION_PARSE_TEXT]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: parseIntimationTextSchema,
      handler: ({ conn, userId, input }) => {
        const svc =
          services.intimationReaderService ??
          new IntimationReaderService(services.auditService);
        return svc.parseTextAndMatch(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.rawText,
        );
      },
    }),
    [IPC_CHANNELS.INTIMATION_PARSE_FILE]: defineSecureHandler({
      requireAuth: true,
      permission: 'deadlines:write',
      schema: parseIntimationFileSchema,
      handler: async ({ conn, userId, input }) => {
        const svc =
          services.intimationReaderService ??
          new IntimationReaderService(services.auditService);
        return svc.parseFileAndMatch(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.filePath,
        );
      },
    }),
    [IPC_CHANNELS.PROCESSES_GENERATE_CLIENT_REPORT]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: clientReportGenerateSchema,
      handler: async ({ input, conn, session, userId }) => {
        const dek = session.getDekCopy();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        if (!dek || !vaultRoot) throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        try {
          const svc =
            services.clientReportService ??
            new ClientReportService(
              services.processesService,
              services.officeService,
              new VaultService(),
              services.communicationsService ?? new CommunicationsService(services.auditService),
              services.auditService,
            );
          return await svc.generateClientReport(
            requireConn(conn).sqlite,
            dek,
            vaultRoot,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.CLIENTS_LOOKUP_CEP]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: cepLookupInputSchema,
      handler: async ({ input, conn, userId }) => {
        const svc = services.brLookupService ?? new BrLookupService(services.auditService);
        return svc.lookupCep(requireConn(conn).sqlite, requireUserId(userId), input.cep);
      },
    }),
    [IPC_CHANNELS.CLIENTS_LOOKUP_CNPJ]: defineSecureHandler({
      requireAuth: true,
      permission: 'clients:write',
      schema: cnpjLookupInputSchema,
      handler: async ({ input, conn, userId }) => {
        const svc = services.brLookupService ?? new BrLookupService(services.auditService);
        return svc.lookupCnpj(requireConn(conn).sqlite, requireUserId(userId), input.cnpj);
      },
    }),
    [IPC_CHANNELS.CASES_TIMELINE]: defineSecureHandler({
      requireAuth: true,
      permission: 'cases:read',
      schema: z.object({ caseId: z.string().min(1) }),
      handler: ({ input, conn }) =>
        services.casesService.getUnifiedTimeline(requireConn(conn).sqlite, input.caseId),
    }),
    [IPC_CHANNELS.TIME_ENTRIES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:read',
      schema: z
        .object({
          caseId: z.string().optional(),
          clientId: z.string().optional(),
        })
        .optional(),
      handler: ({ input, conn }) => {
        const svc = services.timeTrackingService ?? new TimeTrackingService(services.auditService);
        return svc.list(requireConn(conn).sqlite, input ?? {});
      },
    }),
    [IPC_CHANNELS.TIME_ENTRIES_START]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: timeEntryStartSchema,
      handler: ({ input, conn, userId }) => {
        const svc = services.timeTrackingService ?? new TimeTrackingService(services.auditService);
        return svc.startTimer(requireConn(conn).sqlite, requireUserId(userId), input);
      },
    }),
    [IPC_CHANNELS.TIME_ENTRIES_STOP]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: timeEntryStopSchema,
      handler: ({ input, conn, userId }) => {
        const svc = services.timeTrackingService ?? new TimeTrackingService(services.auditService);
        return svc.stopTimer(requireConn(conn).sqlite, requireUserId(userId), input);
      },
    }),
    [IPC_CHANNELS.TIME_ENTRIES_LOG_MANUAL]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: timeEntryManualSchema,
      handler: ({ input, conn, userId }) => {
        const svc = services.timeTrackingService ?? new TimeTrackingService(services.auditService);
        return svc.logManual(requireConn(conn).sqlite, requireUserId(userId), input);
      },
    }),
    [IPC_CHANNELS.TIME_ENTRIES_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'tasks:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        const svc = services.timeTrackingService ?? new TimeTrackingService(services.auditService);
        svc.deleteEntry(requireConn(conn).sqlite, requireUserId(userId), input.id);
        return true;
      },
    }),
    [IPC_CHANNELS.TIME_ENTRIES_BILL_TO_FINANCE]: defineSecureHandler({
      requireAuth: true,
      permission: 'finance:write',
      schema: timeEntryBillSchema,
      handler: ({ input, conn, userId }) => {
        const svc = services.timeTrackingService ?? new TimeTrackingService(services.auditService);
        return svc.billToFinance(requireConn(conn).sqlite, requireUserId(userId), input);
      },
    }),
    [IPC_CHANNELS.BACKUP_SCHEDULE_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'backup:manage',
      schema: emptySchema,
      handler: ({ conn }) => {
        const status = services.authService.getStatus();
        const fallbackDir = status.backupRootPath ?? status.defaultBackupRootPath;
        return services.backupService.getScheduleConfig(requireConn(conn).sqlite, fallbackDir);
      },
    }),
    [IPC_CHANNELS.BACKUP_SCHEDULE_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'backup:manage',
      schema: backupScheduleConfigSchema,
      handler: ({ input, conn, userId }) => {
        const status = services.authService.getStatus();
        const fallbackDir = status.backupRootPath ?? status.defaultBackupRootPath;
        return services.backupService.saveScheduleConfig(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
          fallbackDir,
        );
      },
    }),
    [IPC_CHANNELS.BACKUP_SCHEDULE_RUN_NOW]: defineSecureHandler({
      requireAuth: true,
      permission: 'backup:manage',
      schema: emptySchema,
      handler: ({ conn, userId }) => {
        const cfg = services.configStore.getConfig();
        const status = services.authService.getStatus();
        const dek = services.session.getDekCopy();
        if (!cfg.vaultRootPath || !dek) {
          throw new AppError('UNAUTHORIZED', 'Cofre bloqueado.');
        }
        try {
          const envelope = services.configStore.getVaultEnvelope(cfg.vaultRootPath);
          if (!envelope) {
            throw new AppError('SECURITY_ERROR', 'Envelope do cofre não encontrado.');
          }
          const result = services.backupService.runScheduledBackup(
            requireConn(conn).sqlite,
            dek,
            {
              vaultRootPath: cfg.vaultRootPath,
              defaultBackupRootPath: status.backupRootPath ?? status.defaultBackupRootPath,
              userId: requireUserId(userId),
              appVersion: status.appVersion,
              envelope,
              force: true,
            },
          );
          if (result.error) {
            services.dispatchNativeToast?.({
              id: `backup-fail-${Date.now()}`,
              reminderId: null,
              title: 'Falha no Backup Automático',
              body: result.error,
              severity: 'urgent',
              deliveryChannel: 'windows_toast',
              deliveredAt: new Date().toISOString(),
              readAt: null,
              acknowledgedAt: null,
              recoveredAfterRestart: false,
            });
          }
          return result;
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.SYSTEM_CHECK_UPDATES]: defineSecureHandler({
      requireAuth: true,
      permission: 'settings:read',
      schema: emptySchema,
      handler: async () => {
        const svc = services.updateCheckService ?? new UpdateCheckService();
        const status = services.authService.getStatus();
        return svc.checkLatestRelease(status.appVersion);
      },
    }),
    [IPC_CHANNELS.USERS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'security:manage',
      schema: emptySchema,
      handler: () => services.authService.listTeamUsers(),
    }),
    [IPC_CHANNELS.USERS_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'security:manage',
      schema: teamUserCreateSchema,
      handler: ({ input }) => services.authService.createTeamUser(input),
    }),
    [IPC_CHANNELS.USERS_UPDATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'security:manage',
      schema: teamUserUpdateSchema,
      handler: ({ input }) => services.authService.updateTeamUser(input),
    }),
    [IPC_CHANNELS.USERS_RESET_PASSWORD]: defineSecureHandler({
      requireAuth: true,
      permission: 'security:manage',
      schema: teamUserResetPasswordSchema,
      handler: ({ input }) => {
        services.authService.resetTeamUserPassword(input);
        return true;
      },
    }),

    // === v1.4.0-rc.1: Estúdio de Documentos e Identidade Visual ===
    [IPC_CHANNELS.SYSTEM_SELECT_STUDIO_FILE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ kind: z.enum(['image_svg', 'letterhead', 'template']) }),
      handler: async ({ input }) => {
        if (!services.selectStudioFile) return null;
        return services.selectStudioFile(input.kind);
      },
    }),
    [IPC_CHANNELS.STUDIO_IDENTITIES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.listVisualIdentities(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.STUDIO_IDENTITIES_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
      schema: visualIdentitySaveSchema,
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.saveVisualIdentity(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_IDENTITIES_SET_DEFAULT]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.setDefaultVisualIdentity(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_IDENTITIES_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.deleteVisualIdentity(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_ASSETS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: z
        .object({
          assetKind: z.string().optional(),
          search: z.string().optional(),
          includeArchived: z.boolean().optional(),
        })
        .optional(),
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.listStudioAssets(
          requireConn(conn).sqlite,
          input ?? {},
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_ASSETS_IMPORT]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
      schema: studioAssetImportSchema,
      handler: async ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return await services.documentStudioService.importStudioAsset(
            requireConn(conn).sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.STUDIO_ASSETS_DATA_URL]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:read',
      schema: z.object({ assetId: z.string().min(1) }),
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return services.documentStudioService.getStudioAssetDataUrl(
            requireConn(conn).sqlite,
            vaultRoot,
            dek,
            input.assetId,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.STUDIO_ASSETS_ARCHIVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'office:write',
      schema: z.object({ assetId: z.string().min(1), archived: z.boolean().optional() }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.archiveStudioAsset(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.assetId,
          input.archived ?? true,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_LETTERHEADS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.listLetterheads(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.STUDIO_LETTERHEADS_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: letterheadSaveSchema,
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.saveLetterhead(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_LETTERHEADS_DUPLICATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.duplicateLetterhead(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_LETTERHEADS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.deleteLetterhead(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_LETTERHEADS_IMPORT]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: letterheadImportSchema,
      handler: async ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return await services.documentStudioService.importCustomLetterhead(
            requireConn(conn).sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z
        .object({
          category: z.string().optional(),
          search: z.string().optional(),
          onlyFavorites: z.boolean().optional(),
          includeArchived: z.boolean().optional(),
          kind: z.enum(['template', 'snippet']).optional(),
        })
        .optional(),
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.listStudioTemplates(
          requireConn(conn).sqlite,
          input ?? {},
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_SAVE_VERSIONED]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: studioTemplateSaveSchema,
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.saveTemplateWithVersion(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_TOGGLE_FAVORITE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ id: z.string().min(1), favorite: z.boolean() }),
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.toggleTemplateFavorite(
          requireConn(conn).sqlite,
          input.id,
          input.favorite,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_SET_ARCHIVED]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ id: z.string().min(1), archived: z.boolean() }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.setTemplateArchived(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
          input.archived,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_DUPLICATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.duplicateTemplate(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_VERSIONS]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({ templateId: z.string().min(1) }),
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.listTemplateVersions(
          requireConn(conn).sqlite,
          input.templateId,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_RESTORE_VERSION]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ templateId: z.string().min(1), versionId: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.restoreTemplateVersion(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.templateId,
          input.versionId,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_TEMPLATES_IMPORT_PERSONAL]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({
        filePath: z.string().min(1),
        name: z.string().trim().min(2).max(200).optional(),
        category: z.enum([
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
        ]).default('peticao'),
      }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.importPersonalTemplate(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_DRAFTS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.listDrafts(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.STUDIO_DRAFTS_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: documentDraftSaveSchema,
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.saveDraft(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_DRAFTS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.deleteDraft(requireConn(conn).sqlite, input.id);
      },
    }),
    [IPC_CHANNELS.STUDIO_VARIABLES_RESOLVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: z.object({
        clientId: z.string().min(1).nullable().optional(),
        caseId: z.string().min(1).nullable().optional(),
        processId: z.string().min(1).nullable().optional(),
        visualIdentityId: z.string().min(1).nullable().optional(),
        customVariables: z.record(z.string(), z.string()).optional(),
      }),
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.buildStudioVariables(requireConn(conn).sqlite, input);
      },
    }),
    [IPC_CHANNELS.STUDIO_GENERATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: studioGenerateSchema,
      handler: async ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        if (input.exportToPath) assertSafeExportPath(input.exportToPath);
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return await services.documentStudioService.generateStudioDocument(
            requireConn(conn).sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.STUDIO_REVIEW_UPDATE_RECORD]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({
        token: z.string().trim().min(1).max(120),
        value: z.string().max(2000),
        clientId: z.string().min(1).nullable().optional(),
        processId: z.string().min(1).nullable().optional(),
      }),
      handler: ({ input, conn, userId, session }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        const user = session.getUser();
        if (!user) throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
        // Permissão do cadastro de destino é exigida além de documents:write.
        const def = getReviewFieldDef(input.token);
        assertPermission(user.roleCode, def.recordTarget?.entity === 'process' ? 'processes:write' : 'clients:write');
        return services.documentStudioService.applyReviewRecordUpdate(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.EXPLORER_STATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.getState(sqlite);
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_CREATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerCreateFolderSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.createFolder(sqlite, requireUserId(userId), input);
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_RENAME]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerRenameFolderSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        svc.renameFolder(sqlite, requireUserId(userId), input);
        return true;
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_MOVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerMoveFolderSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        svc.moveFolder(sqlite, requireUserId(userId), input);
        return true;
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_DUPLICATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerFolderIdSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.duplicateStructure(sqlite, requireUserId(userId), input.id);
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_ARCHIVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerSetArchivedSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        svc.setArchived(sqlite, requireUserId(userId), input);
        return true;
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_TRASH]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerFolderIdSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.trashFolder(sqlite, requireUserId(userId), input.id);
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_RESTORE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerFolderIdSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        svc.restoreFolder(sqlite, requireUserId(userId), input.id);
        return true;
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_PURGE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerFolderIdSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        svc.purgeFolder(sqlite, requireUserId(userId), input.id);
        return true;
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_FAVORITE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerFolderIdSchema,
      handler: ({ input, conn }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.toggleFolderFavorite(sqlite, input.id);
      },
    }),
    [IPC_CHANNELS.EXPLORER_DOC_FAVORITE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerDocumentIdSchema,
      handler: ({ input, conn }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.toggleDocumentFavorite(sqlite, input.documentId);
      },
    }),
    [IPC_CHANNELS.EXPLORER_DOCS_TRANSFER]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerTransferSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.transferDocuments(sqlite, requireUserId(userId), input);
      },
    }),
    [IPC_CHANNELS.EXPLORER_DOCS_REMOVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: explorerItemsSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.removeDocuments(sqlite, requireUserId(userId), { folderId: input.folderId, documentIds: input.documentIds });
      },
    }),
    [IPC_CHANNELS.EXPLORER_SUGGEST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: explorerDocumentIdSchema,
      handler: ({ input, conn }) => {
        const svc = requireExplorer();
        const sqlite = requireConn(conn).sqlite;
        return svc.suggestFolders(sqlite, input.documentId);
      },
    }),
    [IPC_CHANNELS.EXPLORER_CONTENT_SEARCH]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: explorerContentSearchSchema,
      handler: ({ input, conn }) => requireExplorer().searchContent(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.EXPLORER_THUMBS_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: explorerThumbnailGetSchema,
      handler: ({ input, conn }) =>
        requireExplorer().getThumbnails(requireConn(conn).sqlite, input.documentIds, input.width),
    }),
    [IPC_CHANNELS.EXPLORER_THUMB_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: explorerThumbnailSaveSchema,
      handler: ({ input, conn }) => requireExplorer().saveThumbnail(requireConn(conn).sqlite, input),
    }),
    [IPC_CHANNELS.REVIEW_MEMORY_GET]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: reviewMemoryGetSchema,
      handler: ({ input, conn }) => reviewMemory.get(requireConn(conn).sqlite, input.clientId, input.processId),
    }),
    [IPC_CHANNELS.REVIEW_MEMORY_REMEMBER]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: reviewMemoryRememberSchema,
      handler: ({ input, conn }) => reviewMemory.remember(requireConn(conn).sqlite, input.clientId, input.processId, input.values),
    }),
    [IPC_CHANNELS.EXPLORER_DOC_EXPORT]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: explorerExportDocumentSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return svc.exportDocument(requireConn(conn).sqlite, dek, vaultRoot, requireUserId(userId), input);
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.EXPLORER_FOLDER_EXPORT]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: explorerExportFolderSchema,
      handler: ({ input, conn, userId }) => {
        const svc = requireExplorer();
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return svc.exportFolder(requireConn(conn).sqlite, dek, vaultRoot, requireUserId(userId), input);
        } finally {
          dek.fill(0);
        }
      },
    }),
    [IPC_CHANNELS.STUDIO_KITS_LIST]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: emptySchema,
      handler: ({ conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.listDocumentKits(requireConn(conn).sqlite);
      },
    }),
    [IPC_CHANNELS.STUDIO_KITS_SAVE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: documentKitSaveSchema,
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.saveDocumentKit(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_KITS_DELETE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: z.object({ id: z.string().min(1) }),
      handler: ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.deleteDocumentKit(
          requireConn(conn).sqlite,
          requireUserId(userId),
          input.id,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_BATCH_PREVIEW]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:read',
      schema: studioBatchPreviewSchema,
      handler: ({ input, conn }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        return services.documentStudioService.previewBatchGeneration(
          requireConn(conn).sqlite,
          input,
        );
      },
    }),
    [IPC_CHANNELS.STUDIO_BATCH_GENERATE]: defineSecureHandler({
      requireAuth: true,
      permission: 'documents:write',
      schema: studioBatchGenerateSchema,
      handler: async ({ input, conn, userId }) => {
        if (!services.documentStudioService) {
          throw new AppError('INTERNAL_ERROR', 'Serviço do Estúdio indisponível.');
        }
        if (input.exportMergedPath) assertSafeExportPath(input.exportMergedPath);
        if (input.exportDirPath) assertSafeExportPath(input.exportDirPath);
        const vaultRoot = services.authService.getStatus().vaultRootPath;
        const dek = services.session.getDekCopy();
        if (!vaultRoot || !dek) throw new AppError('UNAUTHORIZED', 'Cofre documental bloqueado.');
        try {
          return await services.documentStudioService.generateBatchDocuments(
            requireConn(conn).sqlite,
            vaultRoot,
            dek,
            requireUserId(userId),
            input,
          );
        } finally {
          dek.fill(0);
        }
      },
    }),
  };
}

export function registerAllIpcHandlers(
  services: MainIpcServices,
  getMainWindow: () => BrowserWindow | null,
  isTrustedRendererUrl: (url: string) => boolean,
): void {
  const registry = createHandlersRegistry(services);

  for (const [channel, definition] of Object.entries(registry)) {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, async (event: IpcMainInvokeEvent, rawInput: unknown) => {
      const win = getMainWindow();
      if (
        !win ||
        win.isDestroyed() ||
        event.sender.id !== win.webContents.id ||
        event.senderFrame !== win.webContents.mainFrame ||
        !event.senderFrame ||
        !isTrustedRendererUrl(event.senderFrame.url)
      ) {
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
