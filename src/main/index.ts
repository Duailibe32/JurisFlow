import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  nativeTheme,
  safeStorage,
  session as electronSession,
  shell,
} from 'electron';
import { IPC_CHANNELS } from '@shared/schemas/ipc';
import { AppError } from '@shared/errors';
import { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { OfficeService } from '@services/officeService';
import { VaultService } from '@services/vaultService';
import { PdfService } from '@services/pdfService';
import { WatchedFolderService } from '@services/watchedFolderService';
import { ClientsService } from '@modules/clientsService';
import { CasesService } from '@modules/casesService';
import { ProcessesService } from '@modules/processesService';
import { KanbanService } from '@modules/kanbanService';
import { TasksService } from '@modules/tasksService';
import { DashboardService } from '@modules/dashboardService';
import { ChecklistsService } from '@modules/checklistsService';
import { TriageService } from '@modules/triageService';
import { DocumentsService } from '@modules/documentsService';
import { DeadlinesService } from '@modules/deadlinesService';
import { AgendaService } from '@modules/agendaService';
import { NotificationService } from '@services/notificationService';
import { BackupService } from '@services/backupService';
import { AppointmentsService } from '@modules/appointmentsService';
import { TemplatesService } from '@modules/templatesService';
import { SearchService } from '@modules/searchService';
import { CommunicationsService } from '@modules/communicationsService';
import { ImportersService } from '@modules/importersService';
import { FinanceService } from '@modules/financeService';
import { ReportsService } from '@modules/reportsService';
import { AutomationsService } from '@modules/automationsService';
import { AiAssistantService } from '@modules/aiAssistantService';
import { TrayManager } from './trayManager';
import { registerAllIpcHandlers } from './ipc/handlers';

if (!app.isPackaged && process.env['JURISFLOW_TEST_USER_DATA_DIR']) {
  app.setPath('userData', process.env['JURISFLOW_TEST_USER_DATA_DIR']);
}

let mainWindow: BrowserWindow | null = null;
let activeDbConnection: DatabaseConnection | null = null;

const sessionManager = new SessionManager();
const auditService = new AuditService();

function getDefaultDataRoot(): string {
  if (!app.isPackaged && process.env['JURISFLOW_TEST_USER_DATA_DIR']) {
    return path.join(process.env['JURISFLOW_TEST_USER_DATA_DIR'], 'JurisFlowData');
  }
  const localAppData = process.env.LOCALAPPDATA || app.getPath('userData');
  return path.join(localAppData, 'JurisFlowData');
}

function createServices() {
  const configDir = app.getPath('userData');
  const configStore = new BootstrapConfigStore(configDir);
  const defaultVaultRootPath = getDefaultDataRoot();
  const defaultBackupRootPath = path.join(defaultVaultRootPath, 'Backups');

  const dpapiProvider = {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (buf: Buffer) => safeStorage.encryptString(buf.toString('base64')).toString('base64'),
    decrypt: (cipherBase64: string) => {
      const plainBase64 = safeStorage.decryptString(Buffer.from(cipherBase64, 'base64'));
      return Buffer.from(plainBase64, 'base64');
    },
  };

  const authService = new AuthService({
    configStore,
    session: sessionManager,
    audit: auditService,
    dpapi: dpapiProvider,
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
  const vaultService = new VaultService();
  const pdfService = new PdfService();
  const checklistsService = new ChecklistsService(auditService);
  const triageService = new TriageService(vaultService, checklistsService, auditService);
  const documentsService = new DocumentsService(vaultService, pdfService, auditService);
  const watchedFolderService = new WatchedFolderService();
  const deadlinesService = new DeadlinesService(auditService);
  const agendaService = new AgendaService(auditService);
  const notificationService = new NotificationService(auditService);
  const backupService = new BackupService(auditService);
  const appointmentsService = new AppointmentsService(vaultService, auditService);
  const templatesService = new TemplatesService(vaultService, auditService);
  const searchService = new SearchService();
  const communicationsService = new CommunicationsService(auditService);
  const importersService = new ImportersService(clientsService, auditService);
  const financeService = new FinanceService(vaultService, auditService);
  const reportsService = new ReportsService(financeService, auditService);
  const automationsService = new AutomationsService(auditService);
  const aiAssistantService = new AiAssistantService(auditService, dpapiProvider);

  let reminderTicker: NodeJS.Timeout | null = null;
  const trayManager = new TrayManager({
    getWindow: () => mainWindow,
    onOpenModule: (moduleId) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.NAVIGATION_EVENT_OPEN_MODULE, moduleId);
      }
    },
    onLockVault: () => {
      if (reminderTicker) {
        clearInterval(reminderTicker);
        reminderTicker = null;
      }
      watchedFolderService.stop();
      const status = authService.lock('manual');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.AUTH_EVENT_LOCKED, status);
      }
    },
  });

  sessionManager.setAutoLockHandler(() => {
    if (reminderTicker) {
      clearInterval(reminderTicker);
      reminderTicker = null;
    }
    watchedFolderService.stop();
    const status = authService.lock('inactivity');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.AUTH_EVENT_LOCKED, status);
    }
  });

  const dispatchNativeToast = (notif: {
    title: string;
    body: string;
    severity: 'info' | 'warning' | 'urgent';
  }) => {
    trayManager.showNativeToast({
      title: notif.title,
      body: notif.body,
      severity: notif.severity,
      targetModule: notif.title.includes('Audiência') ? 'hearings' : 'deadlines',
    });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.NOTIFICATIONS_EVENT_NEW, notif);
    }
  };

  const syncNotificationsCycle = (isStartupRecovery: boolean) => {
    const conn = activeDbConnection;
    const user = sessionManager.getUser();
    if (!conn || !user) return;
    deadlinesService.refreshOverdueStatuses(conn.sqlite);
    const prefs = notificationService.getPreferences(conn.sqlite);
    trayManager.setMinimizeToTray(prefs.minimizeToTray);
    notificationService.processDueReminders(conn.sqlite, user.id, {
      isStartupRecovery,
      dispatchNativeToast,
    });
    trayManager.updateBriefing(notificationService.getDailyBriefing(conn.sqlite, user.id));
  };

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
    checklistsService,
    triageService,
    documentsService,
    watchedFolderService,
    deadlinesService,
    agendaService,
    notificationService,
    backupService,
    appointmentsService,
    templatesService,
    searchService,
    communicationsService,
    importersService,
    financeService,
    reportsService,
    automationsService,
    aiAssistantService,
    trayManager,
    dispatchNativeToast,
    onSessionUnlocked: () => {
      if (activeDbConnection) {
        searchService.rebuildIndex(activeDbConnection.sqlite);
      }
      syncNotificationsCycle(true);
      if (reminderTicker) clearInterval(reminderTicker);
      reminderTicker = setInterval(() => {
        syncNotificationsCycle(false);
      }, 60_000);
    },
    onSessionLocked: () => {
      if (reminderTicker) {
        clearInterval(reminderTicker);
        reminderTicker = null;
      }
    },
    applyNotificationPrefs: (prefs: { minimizeToTray: boolean; launchAtStartup: boolean }) => {
      trayManager.setMinimizeToTray(prefs.minimizeToTray);
      if (app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: prefs.launchAtStartup });
      }
    },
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
      checklistsService,
      triageService,
      documentsService,
      watchedFolderService,
      deadlinesService,
      agendaService,
      notificationService,
      backupService,
      appointmentsService,
      templatesService,
      searchService,
      communicationsService,
      importersService,
      financeService,
      reportsService,
      automationsService,
      aiAssistantService,
      trayManager,
      dispatchNativeToast,
      onSessionUnlocked,
      onSessionLocked,
      applyNotificationPrefs,
    } = createServices();
    nativeTheme.themeSource = configStore.getConfig().theme;
    const disableTray = !app.isPackaged && process.env['JURISFLOW_DISABLE_TRAY'] === '1';
    if (!disableTray) {
      trayManager.init();
    }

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
        triageService,
        documentsService,
        checklistsService,
        deadlinesService,
        agendaService,
        notificationService,
        backupService,
        appointmentsService,
        templatesService,
        searchService,
        communicationsService,
        importersService,
        financeService,
        reportsService,
        automationsService,
        aiAssistantService,
        configStore,
        onSessionUnlocked,
        onSessionLocked,
        applyNotificationPrefs,
        dispatchNativeToast,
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
        selectImportFiles: async () => {
          const opts: Electron.OpenDialogOptions = {
            properties: ['openFile', 'multiSelections'],
            title: 'Selecionar documentos para triagem',
            filters: [
              {
                name: 'Documentos suportados',
                extensions: ['pdf', 'jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'docx', 'txt'],
              },
            ],
          };
          const result = mainWindow
            ? await dialog.showOpenDialog(mainWindow, opts)
            : await dialog.showOpenDialog(opts);
          return result.canceled ? [] : result.filePaths;
        },
        selectBackupFile: async () => {
          const opts: Electron.OpenDialogOptions = {
            properties: ['openFile'],
            title: 'Selecionar arquivo de backup JurisFlow',
            filters: [{ name: 'Backup Criptografado JurisFlow (*.jfbackup)', extensions: ['jfbackup'] }],
          };
          const result = mainWindow
            ? await dialog.showOpenDialog(mainWindow, opts)
            : await dialog.showOpenDialog(opts);
          return result.canceled ? null : (result.filePaths[0] ?? null);
        },
        selectProductivityFile: async (kind: 'docx' | 'trello' | 'clients' | 'audio') => {
          const filtersByKind: Record<
            'docx' | 'trello' | 'clients' | 'audio',
            Electron.FileFilter[]
          > = {
            docx: [{ name: 'Modelos Word (*.docx)', extensions: ['docx'] }],
            trello: [{ name: 'Exportação Trello (*.json, *.csv)', extensions: ['json', 'csv'] }],
            clients: [{ name: 'Planilhas de Clientes (*.csv, *.xlsx)', extensions: ['csv', 'xlsx'] }],
            audio: [{ name: 'Áudios (*.wav, *.mp3, *.m4a, *.ogg, *.webm)', extensions: ['wav', 'mp3', 'm4a', 'ogg', 'webm'] }],
          };
          const opts: Electron.OpenDialogOptions = {
            properties: ['openFile'],
            title: 'Selecionar arquivo',
            filters: filtersByKind[kind],
          };
          const result = mainWindow
            ? await dialog.showOpenDialog(mainWindow, opts)
            : await dialog.showOpenDialog(opts);
          return result.canceled ? null : (result.filePaths[0] ?? null);
        },
        selectSaveFile: async (
          defaultName: string,
          ext: 'docx' | 'pdf' | 'csv' | 'xlsx',
        ) => {
          const opts: Electron.SaveDialogOptions = {
            defaultPath: `${defaultName}.${ext}`,
            title: `Exportar arquivo ${ext.toUpperCase()}`,
            filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
          };
          const result = mainWindow
            ? await dialog.showSaveDialog(mainWindow, opts)
            : await dialog.showSaveDialog(opts);
          return result.canceled ? null : (result.filePath ?? null);
        },
        openExternalUrl: async (rawUrl: string) => {
          if (!/^https:\/\/wa\.me\//i.test(rawUrl) && !/^mailto:/i.test(rawUrl)) {
            throw new AppError(
              'FORBIDDEN',
              'Abertura externa permitida apenas para URLs assistidas (wa.me ou mailto).',
            );
          }
          await shell.openExternal(rawUrl);
          return true;
        },
        openFolderInExplorer: async (folderPath: string) => {
          const resolved = path.resolve(folderPath);
          if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
            throw new AppError('NOT_FOUND', 'Pasta não encontrada para abertura no Explorador.');
          }
          const errMsg = await shell.openPath(resolved);
          if (errMsg) {
            throw new AppError('INTERNAL_ERROR', `Não foi possível abrir a pasta: ${errMsg}`);
          }
        },
        getWatchedFolder: () => watchedFolderService.getWatchedPath(),
        setWatchedFolder: (folderPath: string | null) => {
          if (!folderPath) {
            watchedFolderService.stop();
            return null;
          }
          const resolved = path.resolve(folderPath);
          watchedFolderService.start(resolved, async (paths) => {
            const conn = activeDbConnection;
            const user = sessionManager.getUser();
            const dek = sessionManager.getDekCopy();
            const vaultRoot = authService.getStatus().vaultRootPath;
            if (!conn || !user || !dek || !vaultRoot) return;
            try {
              await triageService.importPaths(conn.sqlite, dek, vaultRoot, user.id, {
                paths,
                sourceType: 'watched_folder',
              });
            } finally {
              dek.fill(0);
            }
          });
          return resolved;
        },
        applyNativeTheme: (theme) => {
          nativeTheme.themeSource = theme;
        },
      },
      () => mainWindow,
    );

    mainWindow = createMainWindow();
    mainWindow.on('close', (event) => {
      if (!disableTray && !trayManager.isQuitting() && trayManager.shouldMinimizeToTray()) {
        event.preventDefault();
        mainWindow?.hide();
      }
    });

    app.on('before-quit', () => {
      trayManager.markQuitting();
      onSessionLocked();
      trayManager.destroy();
    });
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
