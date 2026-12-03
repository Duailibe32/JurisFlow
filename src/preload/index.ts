import type {
  CnjMonitorConfigDto,
  CnjMonitorConfigUpdateInput,
  CnjMonitorRunResultDto,
  DjenCommunicationDto,
} from '@shared/schemas/cnjMonitor';
import type {
  ExplorerFolderDto,
  ExplorerFolderSuggestionDto,
  ExplorerContentHitDto,
  ExplorerStateDto,
  ExplorerTransferResultDto,
} from '@shared/schemas/explorer';
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import {
  IPC_CHANNELS,
  type AppSettingsDto,
  type AuditLogDto,
  type AuditVerifyDto,
  type CloudPathCheckDto,
  type IpcResponse,
  type LegalAreaDto,
  type OfficeSettingsDto,
  type SystemStatusDto,
  type UpdateCheckResultDto,
} from '@shared/schemas/ipc';
import type {
  ChangePasswordInput,
  OnboardingInput,
  RecoverPasswordInput,
  SecuritySettingsUpdate,
  TeamUserCreateInput,
  TeamUserDto,
  TeamUserResetPasswordInput,
  TeamUserUpdateInput,
  ThemeMode,
} from '@shared/schemas/auth';
import type { TemplateCategory } from '@shared/schemas/productivity';
import type {
  DocumentDraftDto,
  DocumentKitDto,
  DocumentTemplateVersionDto,
  LetterheadTemplateDto,
  StudioAssetDto,
  StudioAssetKind,
  StudioBatchGenerateResultDto,
  StudioBatchPreviewDto,
  VisualIdentityDto,
} from '@shared/schemas/studio';
import type { StudioDocumentAst, StudioPageConfig } from '@shared/templates/studioDocument';
import type {
  CalculationRequestInput,
  CalculationSaveInput,
  EconomicIndexStatusDto,
  LegalCalculationDto,
  LegalCalculationSummaryDto,
} from '@shared/schemas/calculators';
import type { CalculationResult } from '@core/calculators/types';
import type { LetterheadElement } from '@shared/templates/letterheadModel';
import type { OfficeSettingsUpdate } from '@shared/schemas/office';
import type {
  CaseCreateInput,
  CaseUnifiedTimelineDto,
  CaseUpdateInput,
  CepLookupResultDto,
  ClientCreateInput,
  ClientDetailDto,
  ClientReportGenerateInput,
  ClientReportResultDto,
  ClientSummaryDto,
  ClientUpdateInput,
  CnpjLookupResultDto,
  ConflictAlertDto,
  DatajudConfigDto,
  DatajudConfigUpdateInput,
  DatajudSyncProcessInput,
  DatajudSyncResultDto,
  LegalCaseDto,
  ProcessCreateInput,
  ProcessDto,
} from '@shared/schemas/legal';
import type {
  BoardColumnDto,
  BoardDataDto,
  BoardSummaryDto,
  CardDetailDto,
  CardDto,
  DashboardSummaryDto,
  LabelDto,
  MyDaySummaryDto,
  TaskDto,
} from '@shared/schemas/kanban';
import type {
  CaseChecklistDto,
  ChecklistTemplateDto,
  DocumentItemDto,
  DocumentPreviewDto,
  DocumentVersionDto,
  DossierResultDto,
  FolderExportResultDto,
  ImportBatchSummaryDto,
  PdfOptimizeInput,
  PdfOptimizeResultDto,
  RedactionResultDto,
  ReviewDetailDto,
  ReviewQueueItemDto,
} from '@shared/schemas/documents';
import type {
  AgendaItemDto,
  CourtCalendarDto,
  DailyBriefingDto,
  DeadlineDetailDto,
  DeadlineListItemDto,
  HearingDto,
  HolidayDto,
  IntimationParseResultDto,
  NotificationItemDto,
  NotificationPreferencesDto,
} from '@shared/schemas/deadlines';
import type {
  BackupDryRunResultDto,
  BackupRecordDto,
  BackupRestoreResultDto,
  BackupRotationResultDto,
  BackupScheduleConfigDto,
  BackupScheduleConfigInput,
} from '@shared/schemas/backup';
import type {
  AppointmentRecordDto,
  ClientsImportPreviewDto,
  CommunicationRecordDto,
  CommunicationTemplateDto,
  ConsistencyWarningDto,
  DocumentTemplateDto,
  GeneratedDocumentDto,
  GlobalSearchHitDto,
  ImportBatchSummaryDto as ProductivityImportBatchDto,
  TrelloPreviewDto,
} from '@shared/schemas/productivity';
import type {
  AutomationRuleDto,
  AutomationRunDto,
  FeeContractDto,
  FinanceSummaryDto,
  FinancialEntryDto,
  PaymentDto,
  ReportDataDto,
  TimeEntryDto,
  TimeTrackingSummaryDto,
} from '@shared/schemas/finance';
import type {
  AiAuthorizedDocumentDto,
  AiConfigDto,
  AiProgressEventDto,
  AiRequestRecordDto,
  AiRuntimeStatusDto,
} from '@shared/schemas/ai';
import type { DeadlineCalculationResult } from '@core/deadlines/calculator';

const api = {
  system: {
    getStatus: (): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_STATUS),
    selectDirectory: (defaultPath?: string): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY, { defaultPath }),
    selectImageFile: (): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_IMAGE),
    selectImportFiles: (): Promise<IpcResponse<string[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_IMPORT_FILES),
    selectBackupFile: (): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_BACKUP_FILE),
    openFolder: (folderPath: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_OPEN_FOLDER, { folderPath }),
    openExportedDocument: (filePath: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_OPEN_EXPORTED_DOCUMENT, { filePath }),
    getFilePaths: (files: ArrayLike<File>): string[] =>
      Array.from(files)
        .map((f) => webUtils.getPathForFile(f))
        .filter((p) => Boolean(p)),
    checkCloudPath: (path: string): Promise<IpcResponse<CloudPathCheckDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_CHECK_CLOUD_PATH, { path }),
    setTheme: (theme: ThemeMode): Promise<IpcResponse<ThemeMode>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SET_THEME, { theme }),
    openExternalUrl: (url: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL_URL, { url }),
    selectProductivityFile: (
      kind: 'docx' | 'trello' | 'clients' | 'audio',
    ): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_PRODUCTIVITY_FILE, { kind }),
    selectSaveFile: (
      defaultName: string,
      ext: 'docx' | 'pdf' | 'csv' | 'xlsx',
    ): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_SAVE_FILE, { defaultName, ext }),
    checkUpdates: (): Promise<IpcResponse<UpdateCheckResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_CHECK_UPDATES),
  },
  auth: {
    generateRecoveryKey: (): Promise<IpcResponse<string>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_GENERATE_RECOVERY_KEY),
    completeOnboarding: (input: OnboardingInput): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_COMPLETE_ONBOARDING, input),
    login: (password: string, username?: string): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_LOGIN, { password, username }),
    unlockDpapi: (): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_UNLOCK_DPAPI),
    recover: (input: RecoverPasswordInput): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_RECOVER, input),
    changePassword: (input: ChangePasswordInput): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_CHANGE_PASSWORD, input),
    lock: (): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_LOCK),
    heartbeat: (): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_HEARTBEAT),
    onLocked: (listener: (status: SystemStatusDto) => void): (() => void) => {
      const wrapped = (_event: Electron.IpcRendererEvent, status: SystemStatusDto) => {
        listener(status);
      };
      ipcRenderer.on(IPC_CHANNELS.AUTH_EVENT_LOCKED, wrapped);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.AUTH_EVENT_LOCKED, wrapped);
      };
    },
  },
  office: {
    get: (): Promise<IpcResponse<OfficeSettingsDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.OFFICE_GET),
    update: (input: OfficeSettingsUpdate): Promise<IpcResponse<OfficeSettingsDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.OFFICE_UPDATE, input),
    uploadLogo: (filePath: string): Promise<IpcResponse<OfficeSettingsDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.OFFICE_UPLOAD_LOGO, { filePath }),
  },
  areas: {
    list: (): Promise<IpcResponse<LegalAreaDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AREAS_LIST),
    toggle: (id: string, isActive: boolean): Promise<IpcResponse<LegalAreaDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AREAS_TOGGLE, { id, isActive }),
    create: (name: string, colorHex: string): Promise<IpcResponse<LegalAreaDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AREAS_CREATE, { name, colorHex }),
  },
  settings: {
    get: (): Promise<IpcResponse<AppSettingsDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
    updateSecurity: (input: SecuritySettingsUpdate): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE_SECURITY, input),
  },
  audit: {
    list: (limit = 50, offset = 0): Promise<IpcResponse<AuditLogDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIT_LIST, { limit, offset }),
    verify: (): Promise<IpcResponse<AuditVerifyDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUDIT_VERIFY),
  },
  clients: {
    list: (query?: {
      search?: string;
      status?: 'all' | 'active' | 'inactive' | 'archived';
      legalAreaId?: string;
    }): Promise<IpcResponse<ClientSummaryDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_LIST, query),
    get: (id: string): Promise<IpcResponse<ClientDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_GET, { id }),
    create: (input: ClientCreateInput): Promise<IpcResponse<ClientDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_CREATE, input),
    update: (input: ClientUpdateInput): Promise<IpcResponse<ClientDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_UPDATE, input),
    archive: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_ARCHIVE, { id }),
    checkConflicts: (input: {
      fullName: string;
      cpfCnpj: string;
      excludeClientId?: string;
    }): Promise<IpcResponse<ConflictAlertDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_CHECK_CONFLICTS, input),
    lookupCep: (cep: string): Promise<IpcResponse<CepLookupResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_LOOKUP_CEP, { cep }),
    lookupCnpj: (cnpj: string): Promise<IpcResponse<CnpjLookupResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CLIENTS_LOOKUP_CNPJ, { cnpj }),
  },
  cases: {
    list: (query?: {
      search?: string;
      clientId?: string;
      legalAreaId?: string;
      status?: string;
    }): Promise<IpcResponse<LegalCaseDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CASES_LIST, query),
    get: (id: string): Promise<IpcResponse<LegalCaseDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CASES_GET, { id }),
    create: (
      input: CaseCreateInput,
    ): Promise<IpcResponse<{ caseItem: LegalCaseDto; conflicts: ConflictAlertDto[] }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CASES_CREATE, input),
    update: (
      input: CaseUpdateInput,
    ): Promise<IpcResponse<{ caseItem: LegalCaseDto; conflicts: ConflictAlertDto[] }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CASES_UPDATE, input),
    checkConflicts: (caseId: string): Promise<IpcResponse<ConflictAlertDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CASES_CHECK_CONFLICTS, { caseId }),
    getTimeline: (caseId: string): Promise<IpcResponse<CaseUnifiedTimelineDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CASES_TIMELINE, { caseId }),
  },
  processes: {
    list: (query?: {
      processKind?: 'all' | 'judicial' | 'administrative';
      search?: string;
      caseId?: string;
      clientId?: string;
      status?: string;
    }): Promise<IpcResponse<ProcessDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_LIST, query),
    get: (id: string): Promise<IpcResponse<ProcessDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_GET, { id }),
    deleteImpact: (
      id: string,
    ): Promise<
      IpcResponse<{ pendingDeadlines: number; upcomingHearings: number; linkedDocuments: number; movements: number }>
    > => ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_DELETE_IMPACT, { id }),
    delete: (id: string): Promise<IpcResponse<{ deleted: boolean }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_DELETE, { id }),
    restore: (id: string): Promise<IpcResponse<ProcessDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_RESTORE, { id }),
    create: (input: ProcessCreateInput): Promise<IpcResponse<ProcessDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_CREATE, input),
    update: (input: ProcessCreateInput & { id: string }): Promise<IpcResponse<ProcessDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_UPDATE, input),
    registerFiling: (input: {
      processId: string;
      filedAt: string;
      protocolNumber?: string;
      notes?: string;
    }): Promise<IpcResponse<ProcessDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_REGISTER_FILING, input),
    addMovement: (input: {
      processId: string;
      movementDate: string;
      title: string;
      description?: string;
      requiresDeadline?: boolean;
    }): Promise<IpcResponse<ProcessDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_ADD_MOVEMENT, input),
    generateClientReport: (
      input: ClientReportGenerateInput,
    ): Promise<IpcResponse<ClientReportResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.PROCESSES_GENERATE_CLIENT_REPORT, input),
  },
  datajud: {
    getConfig: (): Promise<IpcResponse<DatajudConfigDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DATAJUD_CONFIG_GET),
    saveConfig: (input: DatajudConfigUpdateInput): Promise<IpcResponse<DatajudConfigDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DATAJUD_CONFIG_SAVE, input),
    syncProcess: (input: DatajudSyncProcessInput): Promise<IpcResponse<DatajudSyncResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DATAJUD_SYNC_PROCESS, input),
  },
  cnjMonitor: {
    getConfig: (): Promise<IpcResponse<CnjMonitorConfigDto>> => ipcRenderer.invoke(IPC_CHANNELS.CNJ_MONITOR_CONFIG_GET),
    saveConfig: (input: CnjMonitorConfigUpdateInput): Promise<IpcResponse<CnjMonitorConfigDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CNJ_MONITOR_CONFIG_SAVE, input),
    runNow: (): Promise<IpcResponse<CnjMonitorRunResultDto>> => ipcRenderer.invoke(IPC_CHANNELS.CNJ_MONITOR_RUN),
    onDailyResult: (cb: (result: CnjMonitorRunResultDto) => void): (() => void) => {
      const listener = (_evt: Electron.IpcRendererEvent, result: CnjMonitorRunResultDto) => cb(result);
      ipcRenderer.on(IPC_CHANNELS.CNJ_MONITOR_EVENT_DONE, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.CNJ_MONITOR_EVENT_DONE, listener);
    },
  },
  djen: {
    list: (filters?: {
      status?: 'open' | 'new' | 'read' | 'dismissed' | 'all';
      search?: string;
      limit?: number;
    }): Promise<IpcResponse<DjenCommunicationDto[]>> => ipcRenderer.invoke(IPC_CHANNELS.DJEN_LIST, filters ?? {}),
    countNew: (): Promise<IpcResponse<number>> => ipcRenderer.invoke(IPC_CHANNELS.DJEN_COUNT_NEW),
    link: (id: string, processId: string | null): Promise<IpcResponse<DjenCommunicationDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DJEN_LINK, { id, processId }),
    setStatus: (id: string, status: 'new' | 'read' | 'dismissed'): Promise<IpcResponse<DjenCommunicationDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DJEN_SET_STATUS, { id, status }),
    markAction: (input: { id: string; deadlineId?: string; hearingId?: string }): Promise<IpcResponse<DjenCommunicationDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DJEN_MARK_ACTION, input),
  },
  calculations: {
    compute: (input: CalculationRequestInput): Promise<IpcResponse<CalculationResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_COMPUTE, input),
    save: (input: CalculationSaveInput): Promise<IpcResponse<LegalCalculationDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_SAVE, input),
    list: (filters?: {
      kind?: 'all' | 'financial' | 'labor' | 'social_security';
      clientId?: string;
      caseId?: string;
      processId?: string;
      search?: string;
    }): Promise<IpcResponse<LegalCalculationSummaryDto[]>> => ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_LIST, filters),
    get: (id: string): Promise<IpcResponse<LegalCalculationDto>> => ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_GET, { id }),
    delete: (id: string): Promise<IpcResponse<{ deleted: boolean }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_DELETE, { id }),
    restore: (id: string): Promise<IpcResponse<LegalCalculationDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_RESTORE, { id }),
    export: (input: {
      id: string;
      format: 'pdf' | 'csv' | 'xlsx';
      targetPath: string;
      letterheadId?: string | null;
    }): Promise<IpcResponse<string>> => ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_EXPORT, input),
    indicesStatus: (): Promise<IpcResponse<EconomicIndexStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_INDICES_STATUS),
    updateIndices: (consent: true): Promise<IpcResponse<EconomicIndexStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALCULATIONS_INDICES_UPDATE, { consent }),
  },
  kanban: {
    listBoards: (): Promise<IpcResponse<BoardSummaryDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_BOARDS_LIST),
    createBoard: (input: {
      name: string;
      description?: string;
      legalAreaId: string | null;
      useDefaultStages?: boolean;
    }): Promise<IpcResponse<BoardSummaryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_BOARDS_CREATE, input),
    getBoard: (boardId: string, includeArchived = false): Promise<IpcResponse<BoardDataDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_BOARD_GET, { boardId, includeArchived }),
    createColumn: (input: {
      boardId: string;
      name: string;
      colorHex?: string;
    }): Promise<IpcResponse<BoardColumnDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_COLUMNS_CREATE, input),
    createCard: (input: {
      boardId: string;
      columnId: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      legalAreaId?: string | null;
      title: string;
      description?: string;
      priority?: 'low' | 'medium' | 'high' | 'urgent';
      startDate?: string | null;
      dueDate?: string | null;
      involvedValueCents?: number;
      nextAction?: string;
    }): Promise<IpcResponse<CardDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_CREATE, input),
    getCard: (cardId: string): Promise<IpcResponse<CardDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_GET, { cardId }),
    updateCard: (input: {
      id: string;
      columnId: string;
      clientId: string | null;
      caseId: string | null;
      processId: string | null;
      legalAreaId: string | null;
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      startDate: string | null;
      dueDate: string | null;
      involvedValueCents: number;
      nextAction: string;
      isArchived: boolean;
    }): Promise<IpcResponse<CardDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_UPDATE, input),
    moveCard: (input: {
      cardId: string;
      targetColumnId: string;
      targetPosition: number;
    }): Promise<IpcResponse<CardDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_MOVE, input),
    duplicateCard: (cardId: string): Promise<IpcResponse<CardDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_DUPLICATE, { cardId }),
    createLabel: (input: {
      boardId: string;
      name: string;
      colorHex: string;
    }): Promise<IpcResponse<LabelDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_LABELS_CREATE, input),
    toggleCardLabel: (cardId: string, labelId: string): Promise<IpcResponse<CardDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_TOGGLE_LABEL, { cardId, labelId }),
    addComment: (cardId: string, content: string): Promise<IpcResponse<CardDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_ADD_COMMENT, { cardId, content }),
    addChecklist: (cardId: string, title: string): Promise<IpcResponse<CardDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CARDS_ADD_CHECKLIST, { cardId, title }),
    toggleChecklistItem: (itemId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.KANBAN_CHECKLIST_TOGGLE, { itemId }),
  },
  tasks: {
    list: (query?: {
      status?: string;
      clientId?: string;
      caseId?: string;
      search?: string;
    }): Promise<IpcResponse<TaskDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_LIST, query),
    create: (input: {
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      cardId?: string | null;
      title: string;
      description?: string;
      priority?: 'low' | 'medium' | 'high' | 'urgent';
      status?: 'todo' | 'doing' | 'waiting' | 'done' | 'canceled';
      dueAt?: string | null;
    }): Promise<IpcResponse<TaskDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_CREATE, input),
    updateStatus: (
      id: string,
      status: 'todo' | 'doing' | 'waiting' | 'done' | 'canceled',
    ): Promise<IpcResponse<TaskDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_UPDATE_STATUS, { id, status }),
    addChecklist: (taskId: string, title: string): Promise<IpcResponse<TaskDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_ADD_CHECKLIST, { taskId, title }),
    delete: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TASKS_DELETE, { id }),
  },
  dashboard: {
    getSummary: (): Promise<IpcResponse<DashboardSummaryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DASHBOARD_SUMMARY),
    saveWidgets: (prefs: {
      hiddenWidgets: string[];
      widgetOrder: string[];
    }): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DASHBOARD_SAVE_WIDGETS, prefs),
    getMyDay: (): Promise<IpcResponse<MyDaySummaryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.MY_DAY_SUMMARY),
  },
  triage: {
    importPaths: (input: {
      paths: string[];
      sourceType?: 'drag_drop' | 'folder_import' | 'watched_folder';
    }): Promise<IpcResponse<ImportBatchSummaryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_IMPORT_PATHS, input),
    listQueue: (
      status: 'pending' | 'all' | 'approved' | 'rejected' = 'pending',
    ): Promise<IpcResponse<ReviewQueueItemDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_QUEUE_LIST, { status }),
    getDetail: (reviewId: string): Promise<IpcResponse<ReviewDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_QUEUE_DETAIL, { reviewId }),
    approve: (input: {
      reviewId: string;
      docTypeCode: string;
      clientId: string;
      caseId: string | null;
      legalAreaId: string;
      subfolderCode: string;
      standardizedName: string;
      processId?: string | null;
    }): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_APPROVE, input),
    batchApprove: (
      reviewIds: string[],
    ): Promise<IpcResponse<{ approvedCount: number; skippedIds: string[] }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_BATCH_APPROVE, { reviewIds }),
    reject: (reviewId: string, reason?: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_REJECT, { reviewId, reason }),
    reprocess: (reviewId: string): Promise<IpcResponse<ReviewDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_REPROCESS, { reviewId }),
    getWatchedFolder: (): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_WATCHED_GET),
    setWatchedFolder: (folderPath: string | null): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TRIAGE_WATCHED_SET, { folderPath }),
  },
  documents: {
    list: (filters?: {
      clientId?: string;
      caseId?: string;
      legalAreaId?: string;
      includeTrashed?: boolean;
      search?: string;
    }): Promise<IpcResponse<DocumentItemDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_LIST, filters),
    preview: (documentId: string): Promise<IpcResponse<DocumentPreviewDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_PREVIEW, { documentId }),
    versions: (documentId: string): Promise<IpcResponse<DocumentVersionDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_VERSIONS, { documentId }),
    rename: (documentId: string, newName: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_RENAME, { documentId, newName }),
    trash: (documentId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_TRASH, { documentId }),
    restore: (documentId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_RESTORE, { documentId }),
    exportFolders: (input: {
      targetDir: string;
      clientId?: string;
      caseId?: string;
    }): Promise<IpcResponse<FolderExportResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_EXPORT_FOLDERS, input),
    buildDossier: (input: {
      documentIds: string[];
      title: string;
      preset?:
        | 'complete'
        | 'personal'
        | 'previdenciario'
        | 'evidence'
        | 'filing'
        | 'volumes'
        | 'zip_package';
      clientId?: string | null;
      caseId?: string | null;
      includeCover?: boolean;
      includeIndex?: boolean;
      includePageNumbers?: boolean;
      maxVolumeSizeMb?: number | null;
      saveToCaseVault?: boolean;
      exportTargetDir?: string | null;
    }): Promise<IpcResponse<DossierResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_BUILD_DOSSIER, input),
    extractOrRotatePdf: (input: {
      documentId: string;
      pages: number[];
      rotationDegrees?: number;
      outputName: string;
      saveToVault?: boolean;
    }): Promise<IpcResponse<{ newDocumentId: string; preservesSignature: boolean }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_PDF_EXTRACT_ROTATE, input),
    redactPdf: (input: {
      documentId: string;
      redactions: Array<{
        page: number;
        xRatio: number;
        yRatio: number;
        widthRatio: number;
        heightRatio: number;
      }>;
      outputName: string;
    }): Promise<IpcResponse<RedactionResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_PDF_REDACT, input),
    optimizePdf: (input: PdfOptimizeInput): Promise<IpcResponse<PdfOptimizeResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DOCUMENTS_PDF_OPTIMIZE, input),
  },
  checklists: {
    listTemplates: (): Promise<IpcResponse<ChecklistTemplateDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CHECKLISTS_TEMPLATES_LIST),
    getCaseChecklist: (caseId: string): Promise<IpcResponse<CaseChecklistDto | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CHECKLISTS_CASE_GET, { caseId }),
    applyToCase: (caseId: string, templateId: string): Promise<IpcResponse<CaseChecklistDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CHECKLISTS_CASE_APPLY, { caseId, templateId }),
    toggleItem: (
      itemId: string,
      status: 'missing' | 'provided' | 'not_applicable',
      linkedDocumentId?: string | null,
    ): Promise<IpcResponse<CaseChecklistDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CHECKLISTS_CASE_TOGGLE_ITEM, {
        itemId,
        status,
        linkedDocumentId,
      }),
    addCustomItem: (input: {
      caseChecklistId: string;
      title: string;
      docTypeCode?: string;
      requirementLevel?: 'suggested' | 'conditional' | 'mandatory_by_user';
    }): Promise<IpcResponse<CaseChecklistDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CHECKLISTS_CASE_ADD_ITEM, input),
  },
  deadlines: {
    previewCalculation: (input: {
      initialEventDate: string;
      initialEventTime?: string;
      countingRegime:
        | 'cpc_dias_uteis'
        | 'penal_dias_corridos'
        | 'clt_dias_uteis'
        | 'administrativo_corridos'
        | 'horas'
        | 'data_fixa'
        | 'personalizado';
      amount: number;
      unit: 'days' | 'hours';
      courtCalendarId: string | null;
      includeStartDay?: boolean;
      countBusinessDays?: boolean;
      suspendDuringRecess?: boolean;
      extendToNextBusinessDay?: boolean;
    }): Promise<IpcResponse<DeadlineCalculationResult>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_PREVIEW, input),
    list: (filters?: {
      status?: string;
      clientId?: string;
      caseId?: string;
    }): Promise<IpcResponse<DeadlineListItemDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_LIST, filters),
    get: (deadlineId: string): Promise<IpcResponse<DeadlineDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_GET, { deadlineId }),
    create: (input: {
      title: string;
      deadlineType?: string;
      processId?: string | null;
      caseId?: string | null;
      clientId?: string | null;
      initialEventDate: string;
      initialEventTime?: string;
      infoSource?: string;
      publicationDate?: string | null;
      serviceDate?: string | null;
      countingRegime:
        | 'cpc_dias_uteis'
        | 'penal_dias_corridos'
        | 'clt_dias_uteis'
        | 'administrativo_corridos'
        | 'horas'
        | 'data_fixa'
        | 'personalizado';
      amount: number;
      unit?: 'days' | 'hours';
      courtCalendarId?: string | null;
      priority?: 'low' | 'medium' | 'high' | 'urgent';
      notes?: string;
      includeStartDay?: boolean;
      countBusinessDays?: boolean;
      suspendDuringRecess?: boolean;
      extendToNextBusinessDay?: boolean;
    }): Promise<IpcResponse<DeadlineDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_CREATE, input),
    confirm: (input: {
      deadlineId: string;
      confirmedDueAt: string;
      notes?: string;
    }): Promise<IpcResponse<DeadlineDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_CONFIRM, input),
    complete: (input: {
      deadlineId: string;
      fulfillmentDocumentId?: string | null;
      notes?: string;
    }): Promise<IpcResponse<DeadlineDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_COMPLETE, input),
    reopen: (input: { deadlineId: string; reason: string }): Promise<IpcResponse<DeadlineDetailDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_REOPEN, input),
    delete: (deadlineId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.DEADLINES_DELETE, { deadlineId }),
    listCalendars: (): Promise<IpcResponse<CourtCalendarDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALENDARS_LIST),
    createCalendar: (input: {
      courtCode: string;
      name: string;
      uf?: string;
      year: number;
      sourceName?: string;
      sourceUrl?: string;
      versionTag?: string;
      isVerified?: boolean;
    }): Promise<IpcResponse<CourtCalendarDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALENDARS_CREATE, input),
    setCalendarVerified: (calendarId: string, isVerified: boolean): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.CALENDARS_SET_VERIFIED, { calendarId, isVerified }),
    listHolidays: (courtCalendarId?: string): Promise<IpcResponse<HolidayDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.HOLIDAYS_LIST, { courtCalendarId }),
    createHoliday: (input: {
      courtCalendarId?: string | null;
      holidayDate: string;
      scope: 'national' | 'state' | 'municipal' | 'forensic' | 'recess' | 'suspension';
      uf?: string;
      city?: string;
      name: string;
      suspendsDeadline?: boolean;
      sourceReference?: string;
    }): Promise<IpcResponse<HolidayDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.HOLIDAYS_CREATE, input),
    deleteHoliday: (holidayId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.HOLIDAYS_DELETE, { holidayId }),
    parseIntimationText: (rawText: string): Promise<IpcResponse<IntimationParseResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.INTIMATION_PARSE_TEXT, { rawText }),
    parseIntimationFile: (filePath: string): Promise<IpcResponse<IntimationParseResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.INTIMATION_PARSE_FILE, { filePath }),
  },
  hearings: {
    list: (filters?: {
      status?: string;
      caseId?: string;
      clientId?: string;
    }): Promise<IpcResponse<HearingDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.HEARINGS_LIST, filters),
    create: (input: {
      processId?: string | null;
      caseId?: string | null;
      clientId?: string | null;
      title: string;
      hearingType?: 'conciliation' | 'instruction' | 'initial' | 'pericia' | 'other';
      scheduledAt: string;
      locationOrLink?: string;
      modality?: 'presencial' | 'virtual' | 'hibrida';
      scriptNotes?: string;
    }): Promise<IpcResponse<HearingDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.HEARINGS_CREATE, input),
    update: (input: {
      id: string;
      title?: string;
      hearingType?: 'conciliation' | 'instruction' | 'initial' | 'pericia' | 'other';
      scheduledAt?: string;
      locationOrLink?: string;
      modality?: 'presencial' | 'virtual' | 'hibrida';
      scriptNotes?: string;
      status?: 'scheduled' | 'completed' | 'postponed' | 'canceled';
    }): Promise<IpcResponse<HearingDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.HEARINGS_UPDATE, input),
    delete: (hearingId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.HEARINGS_DELETE, { hearingId }),
  },
  agenda: {
    listRange: (input: {
      startDate: string;
      endDate: string;
      eventKinds?: string[];
    }): Promise<IpcResponse<AgendaItemDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AGENDA_RANGE, input),
    createEvent: (input: {
      eventKind?: 'appointment' | 'meeting' | 'task' | 'personal';
      title: string;
      description?: string;
      startAt: string;
      endAt?: string | null;
      allDay?: boolean;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
    }): Promise<IpcResponse<AgendaItemDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AGENDA_EVENT_CREATE, input),
    deleteEvent: (eventId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AGENDA_EVENT_DELETE, { eventId }),
  },
  notifications: {
    list: (unreadOnly?: boolean): Promise<IpcResponse<NotificationItemDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_LIST, { unreadOnly }),
    getBriefing: (): Promise<IpcResponse<DailyBriefingDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_BRIEFING),
    markRead: (notificationId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_MARK_READ, { notificationId }),
    acknowledge: (notificationId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_ACKNOWLEDGE, { notificationId }),
    markAllRead: (): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_MARK_ALL_READ),
    snooze: (notificationId: string, minutes: number): Promise<IpcResponse<string>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_SNOOZE, { notificationId, minutes }),
    getPreferences: (): Promise<IpcResponse<NotificationPreferencesDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_PREFS_GET),
    savePreferences: (
      prefs: NotificationPreferencesDto,
    ): Promise<IpcResponse<NotificationPreferencesDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_PREFS_SET, prefs),
    testWindowsToast: (): Promise<IpcResponse<NotificationItemDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.NOTIFICATIONS_TEST_WINDOWS),
    onNew: (cb: (notif: NotificationItemDto) => void): (() => void) => {
      const listener = (_evt: Electron.IpcRendererEvent, notif: NotificationItemDto) => cb(notif);
      ipcRenderer.on(IPC_CHANNELS.NOTIFICATIONS_EVENT_NEW, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.NOTIFICATIONS_EVENT_NEW, listener);
    },
    onOpenModule: (cb: (moduleId: string) => void): (() => void) => {
      const listener = (_evt: Electron.IpcRendererEvent, moduleId: string) => cb(moduleId);
      ipcRenderer.on(IPC_CHANNELS.NAVIGATION_EVENT_OPEN_MODULE, listener);
      return () => ipcRenderer.removeListener(IPC_CHANNELS.NAVIGATION_EVENT_OPEN_MODULE, listener);
    },
  },
  backup: {
    list: (): Promise<IpcResponse<BackupRecordDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_LIST),
    create: (input?: {
      targetDir?: string;
      backupKind?: 'manual' | 'scheduled' | 'pre_migration' | 'pre_import';
    }): Promise<IpcResponse<BackupRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_CREATE, input ?? {}),
    validate: (input: {
      backupFilePath: string;
      credentialMode?: 'session' | 'password' | 'recovery_key';
      secret?: string;
    }): Promise<IpcResponse<BackupDryRunResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_VALIDATE, input),
    restore: (input: {
      backupFilePath: string;
      targetVaultRootPath: string;
      credentialMode?: 'session' | 'password' | 'recovery_key';
      secret?: string;
      allowNonEmptyTarget?: boolean;
    }): Promise<IpcResponse<BackupRestoreResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE, input),
    getSchedule: (): Promise<IpcResponse<BackupScheduleConfigDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_SCHEDULE_GET),
    saveSchedule: (
      input: BackupScheduleConfigInput,
    ): Promise<IpcResponse<BackupScheduleConfigDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_SCHEDULE_SAVE, input),
    runScheduledNow: (): Promise<IpcResponse<BackupRotationResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.BACKUP_SCHEDULE_RUN_NOW),
  },
  appointments: {
    list: (filters?: {
      clientId?: string;
      caseId?: string;
      status?: string;
      search?: string;
    }): Promise<IpcResponse<AppointmentRecordDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.APPOINTMENTS_LIST, filters ?? {}),
    get: (id: string): Promise<IpcResponse<AppointmentRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.APPOINTMENTS_GET, { id }),
    create: (input: {
      clientId?: string | null;
      caseId?: string | null;
      legalAreaId?: string | null;
      title: string;
      prospectName?: string;
      prospectPhone?: string;
      channel?: 'presencial' | 'video' | 'telefone' | 'whatsapp';
      attendanceAt: string;
      summary?: string;
      factsText?: string;
      clientGoal?: string;
      pendingDocuments?: string[];
      nextSteps?: string;
      nextAttendanceAt?: string | null;
      status?: 'agendado' | 'em_andamento' | 'realizado' | 'convertido' | 'cancelado';
    }): Promise<IpcResponse<AppointmentRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.APPOINTMENTS_CREATE, input),
    update: (input: {
      id: string;
      clientId?: string | null;
      caseId?: string | null;
      legalAreaId?: string | null;
      title?: string;
      prospectName?: string;
      prospectPhone?: string;
      channel?: 'presencial' | 'video' | 'telefone' | 'whatsapp';
      attendanceAt?: string;
      summary?: string;
      factsText?: string;
      clientGoal?: string;
      pendingDocuments?: string[];
      nextSteps?: string;
      nextAttendanceAt?: string | null;
      status?: 'agendado' | 'em_andamento' | 'realizado' | 'convertido' | 'cancelado';
    }): Promise<IpcResponse<AppointmentRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.APPOINTMENTS_UPDATE, input),
    attachAudio: (input: {
      appointmentId: string;
      filePath?: string;
      audioBase64?: string;
      originalName?: string;
      consentConfirmed: true;
      consentText: string;
      transcript?: string;
    }): Promise<IpcResponse<AppointmentRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.APPOINTMENTS_ATTACH_AUDIO, input),
  },
  templates: {
    list: (filters?: {
      kind?: 'template' | 'snippet';
      category?: string;
      search?: string;
    }): Promise<IpcResponse<DocumentTemplateDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_LIST, filters ?? {}),
    get: (id: string): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_GET, { id }),
    create: (input: {
      name: string;
      category: DocumentTemplateDto['category'];
      kind?: 'template' | 'snippet';
      legalAreaCode?: string;
      description?: string;
      bodyTemplate: string;
    }): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_CREATE, input),
    update: (input: {
      id: string;
      name?: string;
      category?: DocumentTemplateDto['category'];
      legalAreaCode?: string;
      description?: string;
      bodyTemplate?: string;
      isActive?: boolean;
    }): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_UPDATE, input),
    importDocx: (input: {
      filePath: string;
      name?: string;
      category?: DocumentTemplateDto['category'];
      legalAreaCode?: string;
      description?: string;
    }): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_IMPORT_DOCX, input),
    previewGeneration: (input: {
      templateId: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      customVariables?: Record<string, string>;
    }): Promise<
      IpcResponse<{
        renderedText: string;
        missingFields: string[];
        warnings: ConsistencyWarningDto[];
        resolvedVariables: Record<string, string>;
      }>
    > => ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_PREVIEW_GEN, input),
    generate: (input: {
      templateId: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      title?: string;
      outputFormat: 'docx' | 'pdf';
      customVariables?: Record<string, string>;
      overrideBodyText?: string;
      exportToPath?: string;
      includeLetterhead?: boolean;
    }): Promise<IpcResponse<GeneratedDocumentDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_GENERATE, input),
    checkConsistency: (input: {
      bodyText: string;
      missingFields?: string[];
      clientId?: string | null;
      processId?: string | null;
    }): Promise<IpcResponse<ConsistencyWarningDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_CHECK_CONSISTENCY, input),
    listGenerated: (filters?: {
      clientId?: string;
      caseId?: string;
    }): Promise<IpcResponse<GeneratedDocumentDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_LIST_GENERATED, filters ?? {}),
  },
  search: {
    global: (input: {
      query: string;
      limit?: number;
      entityTypes?: Array<GlobalSearchHitDto['entityType']>;
    }): Promise<IpcResponse<GlobalSearchHitDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SEARCH_GLOBAL, input),
    rebuildIndex: (): Promise<IpcResponse<number>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SEARCH_REBUILD_INDEX),
  },
  communications: {
    listTemplates: (): Promise<IpcResponse<CommunicationTemplateDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.COMMUNICATIONS_TEMPLATES),
    list: (filters?: {
      clientId?: string;
      caseId?: string;
    }): Promise<IpcResponse<CommunicationRecordDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.COMMUNICATIONS_LIST, filters ?? {}),
    prepare: (input: {
      clientId: string;
      caseId?: string | null;
      channel?: 'whatsapp' | 'email' | 'telefone' | 'presencial';
      templateCode?: string;
      recipient?: string;
      subject?: string;
      messageBody: string;
    }): Promise<IpcResponse<CommunicationRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.COMMUNICATIONS_PREPARE, input),
    markStatus: (input: {
      id: string;
      status: 'rascunho' | 'aberto' | 'enviado_confirmado';
    }): Promise<IpcResponse<CommunicationRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.COMMUNICATIONS_MARK_STATUS, input),
  },
  importers: {
    listBatches: (): Promise<IpcResponse<ProductivityImportBatchDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.IMPORTERS_BATCHES_LIST),
    previewTrello: (input: {
      filePath?: string;
      rawContent?: string;
      fileName?: string;
      sourceFormat?: 'trello_json' | 'trello_csv';
    }): Promise<IpcResponse<TrelloPreviewDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.IMPORTERS_TRELLO_PREVIEW, input),
    importTrello: (input: {
      filePath?: string;
      rawContent?: string;
      fileName?: string;
      sourceFormat?: 'trello_json' | 'trello_csv';
      targetBoardId?: string | null;
      boardName?: string;
    }): Promise<IpcResponse<ProductivityImportBatchDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.IMPORTERS_TRELLO_APPLY, input),
    previewClients: (input: {
      filePath?: string;
      rawBase64?: string;
      fileName?: string;
      sourceFormat?: 'csv' | 'xlsx';
    }): Promise<IpcResponse<ClientsImportPreviewDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.IMPORTERS_CLIENTS_PREVIEW, input),
    importClients: (input: {
      filePath?: string;
      rawBase64?: string;
      fileName?: string;
      sourceFormat?: 'csv' | 'xlsx';
      columnMap?: Record<string, string>;
    }): Promise<IpcResponse<ProductivityImportBatchDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.IMPORTERS_CLIENTS_APPLY, input),
    undoBatch: (batchId: string): Promise<IpcResponse<ProductivityImportBatchDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.IMPORTERS_UNDO_BATCH, { batchId }),
  },
  finance: {
    getSummary: (): Promise<IpcResponse<FinanceSummaryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_SUMMARY),
    listContracts: (filters?: {
      clientId?: string;
      ownershipType?: string;
      status?: string;
    }): Promise<IpcResponse<FeeContractDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_CONTRACTS_LIST, filters ?? {}),
    createContract: (input: {
      clientId: string;
      caseId?: string | null;
      title: string;
      feeType?: FeeContractDto['feeType'];
      ownershipType?: FeeContractDto['ownershipType'];
      totalAmountCents: number;
      installmentsCount?: number;
      firstDueDate: string;
      notes?: string;
    }): Promise<IpcResponse<FeeContractDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_CONTRACTS_CREATE, input),
    listEntries: (filters?: {
      clientId?: string;
      ownershipType?: string;
      entryKind?: string;
      status?: string;
    }): Promise<IpcResponse<FinancialEntryDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_ENTRIES_LIST, filters ?? {}),
    createEntry: (input: {
      clientId?: string | null;
      caseId?: string | null;
      entryKind: FinancialEntryDto['entryKind'];
      ownershipType?: FinancialEntryDto['ownershipType'];
      category?: string;
      description: string;
      amountCents: number;
      dueDate: string;
      settledImmediately?: boolean;
    }): Promise<IpcResponse<FinancialEntryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_ENTRIES_CREATE, input),
    cancelEntry: (entryId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_ENTRIES_CANCEL, { entryId }),
    listPayments: (): Promise<IpcResponse<PaymentDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_PAYMENTS_LIST),
    recordPayment: (input: {
      requestId?: string;
      installmentId?: string;
      financialEntryId?: string;
      amountCents: number;
      paidAt?: string;
      paymentMethod?: PaymentDto['paymentMethod'];
      notes?: string;
      exportReceiptPath?: string;
    }): Promise<IpcResponse<PaymentDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_PAYMENTS_RECORD, input),
    exportLedger: (input: {
      format: 'csv' | 'xlsx';
      targetPath: string;
      ownershipType?: 'all' | 'office' | 'client_funds';
    }): Promise<IpcResponse<string>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_EXPORT_LEDGER, input),
    exportReceipt: (input: {
      paymentId: string;
      targetPath: string;
    }): Promise<IpcResponse<string>> =>
      ipcRenderer.invoke(IPC_CHANNELS.FINANCE_EXPORT_RECEIPT, input),
  },
  reports: {
    generate: (input: {
      kind: ReportDataDto['kind'];
      dateFrom?: string;
      dateTo?: string;
      legalAreaId?: string;
      clientId?: string;
      status?: string;
    }): Promise<IpcResponse<ReportDataDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.REPORTS_GENERATE, input),
    export: (input: {
      kind: ReportDataDto['kind'];
      format: 'pdf' | 'csv' | 'xlsx';
      targetPath: string;
      dateFrom?: string;
      dateTo?: string;
      legalAreaId?: string;
      clientId?: string;
      status?: string;
    }): Promise<IpcResponse<string>> =>
      ipcRenderer.invoke(IPC_CHANNELS.REPORTS_EXPORT, input),
  },
  automations: {
    listRules: (): Promise<IpcResponse<AutomationRuleDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_LIST),
    createRule: (input: {
      name: string;
      description?: string;
      triggerEvent: AutomationRuleDto['triggerEvent'];
      conditions: AutomationRuleDto['conditions'];
      actions: AutomationRuleDto['actions'];
      isEnabled?: boolean;
      testMode?: boolean;
    }): Promise<IpcResponse<AutomationRuleDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_CREATE, input),
    updateRule: (input: {
      id: string;
      name?: string;
      description?: string;
      isEnabled?: boolean;
      testMode?: boolean;
      conditions?: AutomationRuleDto['conditions'];
      actions?: AutomationRuleDto['actions'];
    }): Promise<IpcResponse<AutomationRuleDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_UPDATE, input),
    deleteRule: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_DELETE, { id }),
    testRule: (input: {
      automationId: string;
      samplePayload: Record<string, string | number | boolean | null>;
    }): Promise<IpcResponse<AutomationRunDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_TEST, input),
    listRuns: (automationId?: string): Promise<IpcResponse<AutomationRunDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTOMATIONS_RUNS_LIST, { automationId }),
  },
  ai: {
    getConfig: (): Promise<IpcResponse<AiConfigDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_CONFIG_GET),
    saveConfig: (input: {
      enabled: boolean;
      activeProvider: AiConfigDto['activeProvider'];
      modelName: string;
      ollamaBaseUrl: string;
      allowExternalCloud: boolean;
      apiKeyUpdates?: Partial<Record<AiConfigDto['activeProvider'], string | null>>;
    }): Promise<IpcResponse<AiConfigDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_CONFIG_SAVE, input),
    testConnection: (
      provider: AiConfigDto['activeProvider'],
    ): Promise<IpcResponse<{ ok: boolean; modelUsed: string; preview: string }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_TEST_CONNECTION, { provider }),
    listCaseDocuments: (caseId: string): Promise<IpcResponse<AiAuthorizedDocumentDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_CASE_DOCUMENTS_LIST, { caseId }),
    runAnalysis: (input: {
      caseId: string;
      purpose: AiRequestRecordDto['promptPurpose'];
      userPrompt: string;
      authorizedDocumentIds: string[];
      externalConsentConfirmed: boolean;
    }): Promise<IpcResponse<AiRequestRecordDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_RUN_ANALYSIS, input),
    listHistory: (caseId?: string): Promise<IpcResponse<AiRequestRecordDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_HISTORY_LIST, { caseId }),
    getEnvironment: (ollamaBaseUrl?: string): Promise<IpcResponse<AiRuntimeStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_ENV_STATUS, ollamaBaseUrl ? { ollamaBaseUrl } : {}),
    installOllama: (): Promise<IpcResponse<{ started: boolean; message: string }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_INSTALL_OLLAMA),
    startOllama: (ollamaBaseUrl?: string): Promise<IpcResponse<AiRuntimeStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_START_OLLAMA, ollamaBaseUrl ? { ollamaBaseUrl } : {}),
    pullModel: (
      modelName: string,
      ollamaBaseUrl?: string,
    ): Promise<IpcResponse<{ modelName: string; completed: boolean }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_PULL_MODEL, { modelName, ollamaBaseUrl }),
    deleteModel: (modelName: string, ollamaBaseUrl?: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_DELETE_MODEL, { modelName, ollamaBaseUrl }),
    onProgress: (listener: (event: AiProgressEventDto) => void): (() => void) => {
      const wrapped = (_event: Electron.IpcRendererEvent, data: AiProgressEventDto) => {
        listener(data);
      };
      ipcRenderer.on(IPC_CHANNELS.AI_EVENT_PROGRESS, wrapped);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.AI_EVENT_PROGRESS, wrapped);
      };
    },
  },
  timeTracking: {
    list: (filters?: { caseId?: string; clientId?: string }): Promise<IpcResponse<TimeTrackingSummaryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TIME_ENTRIES_LIST, filters ?? {}),
    start: (input: {
      clientId?: string | null;
      caseId?: string | null;
      taskId?: string | null;
      description?: string;
      hourlyRateCents?: number;
      billable?: boolean;
    }): Promise<IpcResponse<TimeEntryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TIME_ENTRIES_START, input),
    stop: (input: { id: string; description?: string }): Promise<IpcResponse<TimeEntryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TIME_ENTRIES_STOP, input),
    logManual: (input: {
      clientId?: string | null;
      caseId?: string | null;
      taskId?: string | null;
      description: string;
      durationMinutes: number;
      hourlyRateCents?: number;
      billable?: boolean;
      workDate?: string;
    }): Promise<IpcResponse<TimeEntryDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TIME_ENTRIES_LOG_MANUAL, input),
    delete: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.TIME_ENTRIES_DELETE, { id }),
    billToFinance: (input: {
      timeEntryIds: string[];
      dueDate: string;
      description?: string;
      hourlyRateCentsOverride?: number;
    }): Promise<
      IpcResponse<{ financialEntryId: string; totalAmountCents: number; billedCount: number }>
    > => ipcRenderer.invoke(IPC_CHANNELS.TIME_ENTRIES_BILL_TO_FINANCE, input),
  },
  users: {
    list: (): Promise<IpcResponse<TeamUserDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.USERS_LIST),
    create: (input: TeamUserCreateInput): Promise<IpcResponse<TeamUserDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.USERS_CREATE, input),
    update: (input: TeamUserUpdateInput): Promise<IpcResponse<TeamUserDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.USERS_UPDATE, input),
    resetPassword: (input: TeamUserResetPasswordInput): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.USERS_RESET_PASSWORD, input),
  },
  explorer: {
    getState: (): Promise<IpcResponse<ExplorerStateDto>> => ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_STATE),
    createFolder: (input: {
      name: string;
      parentId?: string | null;
      clientId?: string | null;
      caseId?: string | null;
    }): Promise<IpcResponse<ExplorerFolderDto>> => ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_CREATE, input),
    renameFolder: (id: string, name: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_RENAME, { id, name }),
    moveFolder: (id: string, newParentId: string | null): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_MOVE, { id, newParentId }),
    duplicateFolder: (id: string): Promise<IpcResponse<ExplorerFolderDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_DUPLICATE, { id }),
    setFolderArchived: (id: string, archived: boolean): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_ARCHIVE, { id, archived }),
    trashFolder: (id: string): Promise<IpcResponse<number>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_TRASH, { id }),
    restoreFolder: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_RESTORE, { id }),
    purgeFolder: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_PURGE, { id }),
    toggleFolderFavorite: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_FAVORITE, { id }),
    toggleDocumentFavorite: (documentId: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_DOC_FAVORITE, { documentId }),
    transferDocuments: (input: {
      fromFolderId: string | null;
      toFolderId: string;
      documentIds: string[];
      mode: 'copy' | 'move';
    }): Promise<IpcResponse<ExplorerTransferResultDto>> => ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_DOCS_TRANSFER, input),
    removeDocuments: (folderId: string, documentIds: string[]): Promise<IpcResponse<number>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_DOCS_REMOVE, { folderId, documentIds }),
    searchContent: (query: string, limit?: number): Promise<IpcResponse<ExplorerContentHitDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_CONTENT_SEARCH, { query, limit }),
    getThumbnails: (documentIds: string[], width: number): Promise<IpcResponse<Record<string, string>>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_THUMBS_GET, { documentIds, width }),
    saveThumbnail: (documentId: string, width: number, dataUrl: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_THUMB_SAVE, { documentId, width, dataUrl }),
    getReviewMemory: (clientId: string | null, processId: string | null): Promise<IpcResponse<Record<string, string>>> =>
      ipcRenderer.invoke(IPC_CHANNELS.REVIEW_MEMORY_GET, { clientId, processId }),
    rememberReviewValues: (
      clientId: string | null,
      processId: string | null,
      values: Record<string, string>,
    ): Promise<IpcResponse<number>> =>
      ipcRenderer.invoke(IPC_CHANNELS.REVIEW_MEMORY_REMEMBER, { clientId, processId, values }),
    suggestFolders: (documentId: string): Promise<IpcResponse<ExplorerFolderSuggestionDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_SUGGEST, { documentId }),
    exportFolder: (folderId: string, targetDir: string): Promise<IpcResponse<{ rootPath: string; exportedCount: number }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_FOLDER_EXPORT, { folderId, targetDir }),
    exportDocument: (documentId: string, targetDir: string): Promise<IpcResponse<{ path: string }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.EXPLORER_DOC_EXPORT, { documentId, targetDir }),
  },
  studio: {
    selectStudioFile: (kind: 'image_svg' | 'letterhead' | 'template'): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_STUDIO_FILE, { kind }),
    listIdentities: (): Promise<IpcResponse<VisualIdentityDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_IDENTITIES_LIST),
    saveIdentity: (input: Partial<VisualIdentityDto> & { name: string }): Promise<IpcResponse<VisualIdentityDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_IDENTITIES_SAVE, input),
    setDefaultIdentity: (id: string): Promise<IpcResponse<VisualIdentityDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_IDENTITIES_SET_DEFAULT, { id }),
    deleteIdentity: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_IDENTITIES_DELETE, { id }),
    listAssets: (filters?: {
      assetKind?: string;
      search?: string;
      includeArchived?: boolean;
    }): Promise<IpcResponse<StudioAssetDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_ASSETS_LIST, filters ?? {}),
    importAsset: (input: {
      filePath: string;
      assetKind: StudioAssetKind;
      name?: string;
      tags?: string[];
      replaceAssetId?: string;
    }): Promise<IpcResponse<StudioAssetDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_ASSETS_IMPORT, input),
    getAssetDataUrl: (assetId: string): Promise<IpcResponse<{ dataUrl: string; mimeType: string }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_ASSETS_DATA_URL, { assetId }),
    archiveAsset: (assetId: string, archived = true): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_ASSETS_ARCHIVE, { assetId, archived }),
    listLetterheads: (): Promise<IpcResponse<LetterheadTemplateDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_LETTERHEADS_LIST),
    saveLetterhead: (input: {
      id?: string;
      name: string;
      styleKey?: string;
      description?: string;
      isDefault?: boolean;
      defaultForCategory?: TemplateCategory | null;
      margins?: { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
      headerFirstPageOnly?: boolean;
      differentContinuationHeader?: boolean;
      showPageNumbers?: boolean;
      backgroundAssetId?: string | null;
      backgroundOpacity?: number;
      backgroundFit?: 'cover' | 'contain' | 'header_only';
      elements: LetterheadElement[];
      continuationElements?: LetterheadElement[];
      footerElements?: LetterheadElement[];
    }): Promise<IpcResponse<LetterheadTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_LETTERHEADS_SAVE, input),
    duplicateLetterhead: (id: string): Promise<IpcResponse<LetterheadTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_LETTERHEADS_DUPLICATE, { id }),
    deleteLetterhead: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_LETTERHEADS_DELETE, { id }),
    importLetterhead: (input: {
      filePath: string;
      name?: string;
      backgroundOpacity?: number;
      backgroundFit?: 'cover' | 'contain' | 'header_only';
      margins?: { topMm: number; rightMm: number; bottomMm: number; leftMm: number };
    }): Promise<IpcResponse<LetterheadTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_LETTERHEADS_IMPORT, input),
    listTemplates: (filters?: {
      category?: string;
      search?: string;
      onlyFavorites?: boolean;
      includeArchived?: boolean;
      kind?: 'template' | 'snippet';
    }): Promise<IpcResponse<DocumentTemplateDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_LIST, filters ?? {}),
    saveTemplateVersioned: (input: {
      id?: string;
      name: string;
      category: TemplateCategory;
      kind?: 'template' | 'snippet';
      legalAreaCode?: string;
      description?: string;
      purpose?: string;
      bodyTemplate: string;
      richContentJson?: string | null;
      pageConfigJson?: string | null;
      defaultLetterheadId?: string | null;
      changeNote?: string;
    }): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_SAVE_VERSIONED, input),
    toggleTemplateFavorite: (id: string, favorite: boolean): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_TOGGLE_FAVORITE, { id, favorite }),
    setTemplateArchived: (id: string, archived: boolean): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_SET_ARCHIVED, { id, archived }),
    duplicateTemplate: (id: string): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_DUPLICATE, { id }),
    listTemplateVersions: (templateId: string): Promise<IpcResponse<DocumentTemplateVersionDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_VERSIONS, { templateId }),
    restoreTemplateVersion: (templateId: string, versionId: string): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_RESTORE_VERSION, { templateId, versionId }),
    importPersonalTemplate: (input: {
      filePath: string;
      name?: string;
      category: TemplateCategory;
    }): Promise<IpcResponse<DocumentTemplateDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_TEMPLATES_IMPORT_PERSONAL, input),
    listDrafts: (): Promise<IpcResponse<DocumentDraftDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_DRAFTS_LIST),
    saveDraft: (input: {
      id?: string;
      templateId?: string | null;
      title: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      letterheadId?: string | null;
      bodyText?: string;
      richContentJson?: string | null;
      pageConfigJson?: string | null;
      customVariables?: Record<string, string>;
      signatureAuthorized?: boolean;
    }): Promise<IpcResponse<DocumentDraftDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_DRAFTS_SAVE, input),
    deleteDraft: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_DRAFTS_DELETE, { id }),
    resolveVariables: (input: {
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      customVariables?: Record<string, string>;
    }): Promise<IpcResponse<{ variables: Record<string, string>; visualIdentity: VisualIdentityDto | null }>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_VARIABLES_RESOLVE, input),
    generateDocument: (input: {
      templateId?: string | null;
      title: string;
      clientId?: string | null;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      letterheadId?: string | null;
      outputFormat: 'docx' | 'pdf' | 'pdf_print';
      ast?: StudioDocumentAst;
      overrideBodyText?: string;
      pageConfig?: StudioPageConfig;
      customVariables?: Record<string, string>;
      authorizeVisualSignature?: boolean;
      allowMissingFields?: boolean;
      exportToPath?: string;
    }): Promise<IpcResponse<GeneratedDocumentDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_GENERATE, input),
    updateRecordFromReview: (input: {
      token: string;
      value: string;
      clientId?: string | null;
      processId?: string | null;
    }): Promise<
      IpcResponse<{ entity: 'client' | 'process'; entityId: string; column: string; previousWasEmpty: boolean }>
    > => ipcRenderer.invoke(IPC_CHANNELS.STUDIO_REVIEW_UPDATE_RECORD, input),
    listKits: (): Promise<IpcResponse<DocumentKitDto[]>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_KITS_LIST),
    saveKit: (input: {
      id?: string;
      name: string;
      description?: string;
      category?: string;
      templateIds: string[];
      defaultLetterheadId?: string | null;
      defaultVisualIdentityId?: string | null;
    }): Promise<IpcResponse<DocumentKitDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_KITS_SAVE, input),
    deleteKit: (id: string): Promise<IpcResponse<boolean>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_KITS_DELETE, { id }),
    previewBatch: (input: {
      kitId?: string | null;
      templateIds?: string[];
      clientId: string;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      customVariables?: Record<string, string>;
    }): Promise<IpcResponse<StudioBatchPreviewDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_BATCH_PREVIEW, input),
    generateBatch: (input: {
      kitId?: string | null;
      templateIds: string[];
      clientId: string;
      caseId?: string | null;
      processId?: string | null;
      visualIdentityId?: string | null;
      letterheadId?: string | null;
      outputFormat?: 'docx' | 'pdf' | 'pdf_print';
      mergeIntoSinglePdf?: boolean;
      mergedTitle?: string;
      customVariables?: Record<string, string>;
      authorizeVisualSignature?: boolean;
      allowMissingFields?: boolean;
      exportMergedPath?: string;
      exportDirPath?: string;
    }): Promise<IpcResponse<StudioBatchGenerateResultDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.STUDIO_BATCH_GENERATE, input),
  },
} as const;

export type JurisFlowApi = typeof api;

contextBridge.exposeInMainWorld('jurisflow', api);
