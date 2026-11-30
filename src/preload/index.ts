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
} as const;

export type JurisFlowApi = typeof api;

contextBridge.exposeInMainWorld('jurisflow', api);
