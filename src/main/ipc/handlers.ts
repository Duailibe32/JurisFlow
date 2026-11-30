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
import { generateRecoveryKey } from '@security/crypto';
import { detectCloudSyncPath } from '@security/pathGuard';
import type { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';
import type { AuthService } from '@services/authService';
import type { OfficeService } from '@services/officeService';
import type { AuditService } from '@services/auditService';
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
