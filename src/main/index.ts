import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  safeStorage,
  session as electronSession,
} from 'electron';
import { IPC_CHANNELS } from '@shared/schemas/ipc';
import { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { OfficeService } from '@services/officeService';
import { ClientsService } from '@modules/clientsService';
import { CasesService } from '@modules/casesService';
import { ProcessesService } from '@modules/processesService';
import { KanbanService } from '@modules/kanbanService';
import { TasksService } from '@modules/tasksService';
import { DashboardService } from '@modules/dashboardService';
import { registerAllIpcHandlers } from './ipc/handlers';

let mainWindow: BrowserWindow | null = null;
let activeDbConnection: DatabaseConnection | null = null;

const sessionManager = new SessionManager();
const auditService = new AuditService();

function getDefaultDataRoot(): string {
  const localAppData = process.env.LOCALAPPDATA || app.getPath('userData');
  return path.join(localAppData, 'JurisFlowData');
}

function createServices() {
  const configDir = app.getPath('userData');
  const configStore = new BootstrapConfigStore(configDir);
  const defaultVaultRootPath = getDefaultDataRoot();
  const defaultBackupRootPath = path.join(defaultVaultRootPath, 'Backups');

  const authService = new AuthService({
    configStore,
    session: sessionManager,
    audit: auditService,
    dpapi: {
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (buf: Buffer) => safeStorage.encryptString(buf.toString('base64')).toString('base64'),
      decrypt: (cipherBase64: string) => {
        const plainBase64 = safeStorage.decryptString(Buffer.from(cipherBase64, 'base64'));
        return Buffer.from(plainBase64, 'base64');
      },
    },
    defaultVaultRootPath,
    defaultBackupRootPath,
    appVersion: app.getVersion(),
    getConnection: () => activeDbConnection,
    setConnection: (conn) => {
      activeDbConnection = conn;
    },
  });

  const officeService = new OfficeService(configStore, auditService);
  const clientsService = new ClientsService(auditService);
  const casesService = new CasesService(auditService);
  const processesService = new ProcessesService(auditService);
  const kanbanService = new KanbanService(auditService);
  const tasksService = new TasksService(auditService);
  const dashboardService = new DashboardService(tasksService, kanbanService);

  sessionManager.setAutoLockHandler(() => {
    const status = authService.lock('inactivity');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.AUTH_EVENT_LOCKED, status);
    }
  });

  return {
    configStore,
    authService,
    officeService,
    clientsService,
    casesService,
    processesService,
    kanbanService,
    tasksService,
    dashboardService,
  };
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    title: 'JurisFlow — Intelligent Legal Workspace',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0E1726' : '#F5F6F8',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // Bloqueio rígido contra navegação externa ou abertura de popups dentro do Electron
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
    const isAllowedDev = devServerUrl ? targetUrl.startsWith(devServerUrl) : false;
    const isAllowedFile = targetUrl.startsWith('file://');
    if (!isAllowedDev && !isAllowedFile) {
      event.preventDefault();
    }
  });

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

function applySecurityPolicies(): void {
  electronSession.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  electronSession.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isDev = Boolean(process.env['ELECTRON_RENDERER_URL']);
    const csp = isDev
      ? "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://localhost:* http://localhost:*; object-src 'none'; base-uri 'none';"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none';";

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(() => {
    applySecurityPolicies();
    const {
      configStore,
      authService,
      officeService,
      clientsService,
      casesService,
      processesService,
      kanbanService,
      tasksService,
      dashboardService,
    } = createServices();
    nativeTheme.themeSource = configStore.getConfig().theme;

    registerAllIpcHandlers(
      {
        session: sessionManager,
        getConnection: () => activeDbConnection,
        authService,
        officeService,
        auditService,
        clientsService,
        casesService,
        processesService,
        kanbanService,
        tasksService,
        dashboardService,
        selectDirectory: async (defaultPath?: string) => {
          const opts: Electron.OpenDialogOptions = {
            properties: ['openDirectory', 'createDirectory'],
            defaultPath,
            title: 'Selecionar pasta',
          };
          const result = mainWindow
            ? await dialog.showOpenDialog(mainWindow, opts)
            : await dialog.showOpenDialog(opts);
          return result.canceled ? null : (result.filePaths[0] ?? null);
        },
        selectImageFile: async () => {
          const opts: Electron.OpenDialogOptions = {
            properties: ['openFile'],
            title: 'Selecionar logotipo',
            filters: [{ name: 'Imagens (PNG, JPG, WEBP)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
          };
          const result = mainWindow
            ? await dialog.showOpenDialog(mainWindow, opts)
            : await dialog.showOpenDialog(opts);
          return result.canceled ? null : (result.filePaths[0] ?? null);
        },
        applyNativeTheme: (theme) => {
          nativeTheme.themeSource = theme;
        },
      },
      () => mainWindow,
    );

    mainWindow = createMainWindow();
  });

  app.on('before-quit', () => {
    sessionManager.lock();
    if (activeDbConnection) {
      activeDbConnection.close();
      activeDbConnection = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
