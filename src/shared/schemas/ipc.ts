import type { RoleCode, ThemeMode } from './auth';
import type { SerializedAppError } from '../errors';

export type IpcResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: SerializedAppError };

export interface SystemStatusDto {
  initialized: boolean;
  unlocked: boolean;
  dpapiEnabled: boolean;
  dpapiAvailable: boolean;
  theme: ThemeMode;
  inactivityMinutes: number;
  defaultVaultRootPath: string;
  defaultBackupRootPath: string;
  vaultRootPath: string | null;
  backupRootPath: string | null;
  appVersion: string;
  currentUser: {
    id: string;
    fullName: string;
    roleCode: RoleCode;
    oabDisplay: string;
  } | null;
}

export interface CloudPathCheckDto {
  isCloudSynced: boolean;
  provider?: string;
  warning?: string;
}

export interface OfficeSettingsDto {
  id: string;
  lawyerName: string;
  oabNumber: string;
  oabUf: string;
  officeName: string;
  cpfCnpj: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  logoPath: string | null;
  docHeaderText: string;
  docFooterText: string;
  timezone: string;
  clientCodeFormat: string;
  vaultRootPath: string;
  backupRootPath: string;
  updatedAt: string;
}

export interface LegalAreaDto {
  id: string;
  code: string;
  name: string;
  folderSlug: string;
  colorHex: string;
  isActive: boolean;
  sortOrder: number;
}

export interface AuditLogDto {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summaryJson: string;
  prevHash: string;
  entryHash: string;
  occurredAt: string;
}

export interface AuditVerifyDto {
  valid: boolean;
  checkedCount: number;
  brokenAtId?: string;
}

export interface AppSettingsDto {
  theme: ThemeMode;
  inactivityMinutes: number;
  dpapiEnabled: boolean;
  aiEnabled: boolean;
  notificationsDefaultOffsets: string[];
}

export const IPC_CHANNELS = {
  SYSTEM_STATUS: 'system:status',
  SYSTEM_SELECT_DIRECTORY: 'system:selectDirectory',
  SYSTEM_SELECT_IMAGE: 'system:selectImageFile',
  SYSTEM_CHECK_CLOUD_PATH: 'system:checkCloudPath',
  SYSTEM_SET_THEME: 'system:setTheme',
  AUTH_GENERATE_RECOVERY_KEY: 'auth:generateRecoveryKey',
  AUTH_COMPLETE_ONBOARDING: 'auth:completeOnboarding',
  AUTH_LOGIN: 'auth:login',
  AUTH_UNLOCK_DPAPI: 'auth:unlockDpapi',
  AUTH_RECOVER: 'auth:recover',
  AUTH_CHANGE_PASSWORD: 'auth:changePassword',
  AUTH_LOCK: 'auth:lock',
  AUTH_HEARTBEAT: 'auth:heartbeat',
  AUTH_EVENT_LOCKED: 'auth:event:locked',
  OFFICE_GET: 'office:get',
  OFFICE_UPDATE: 'office:update',
  OFFICE_UPLOAD_LOGO: 'office:uploadLogo',
  AREAS_LIST: 'areas:list',
  AREAS_TOGGLE: 'areas:toggle',
  AREAS_CREATE: 'areas:create',
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE_PREFERENCES: 'settings:updatePreferences',
  SETTINGS_UPDATE_SECURITY: 'settings:updateSecurity',
  AUDIT_LIST: 'audit:list',
  AUDIT_VERIFY: 'audit:verify',
} as const;
