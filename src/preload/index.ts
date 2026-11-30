import { contextBridge, ipcRenderer } from 'electron';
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
} from '@shared/schemas/ipc';
import type {
  ChangePasswordInput,
  OnboardingInput,
  RecoverPasswordInput,
  SecuritySettingsUpdate,
  ThemeMode,
} from '@shared/schemas/auth';
import type { OfficeSettingsUpdate } from '@shared/schemas/office';
import type {
  CaseCreateInput,
  CaseUpdateInput,
  ClientCreateInput,
  ClientDetailDto,
  ClientSummaryDto,
  ClientUpdateInput,
  ConflictAlertDto,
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

const api = {
  system: {
    getStatus: (): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_STATUS),
    selectDirectory: (defaultPath?: string): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_DIRECTORY, { defaultPath }),
    selectImageFile: (): Promise<IpcResponse<string | null>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SELECT_IMAGE),
    checkCloudPath: (path: string): Promise<IpcResponse<CloudPathCheckDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_CHECK_CLOUD_PATH, { path }),
    setTheme: (theme: ThemeMode): Promise<IpcResponse<ThemeMode>> =>
      ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_SET_THEME, { theme }),
  },
  auth: {
    generateRecoveryKey: (): Promise<IpcResponse<string>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_GENERATE_RECOVERY_KEY),
    completeOnboarding: (input: OnboardingInput): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_COMPLETE_ONBOARDING, input),
    login: (password: string): Promise<IpcResponse<SystemStatusDto>> =>
      ipcRenderer.invoke(IPC_CHANNELS.AUTH_LOGIN, { password }),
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
} as const;

export type JurisFlowApi = typeof api;

contextBridge.exposeInMainWorld('jurisflow', api);
