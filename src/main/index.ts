import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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
import { hasPermission } from '@security/rbac';
import { AuthService } from '@services/authService';
import { OfficeService } from '@services/officeService';
import { VaultService } from '@services/vaultService';
import { PdfService } from '@services/pdfService';
import { WatchedFolderService } from '@services/watchedFolderService';
import { ClientsService } from '@modules/clientsService';
import { BrLookupService } from '@modules/brLookupService';
import { CasesService } from '@modules/casesService';
import { ProcessesService } from '@modules/processesService';
import { KanbanService } from '@modules/kanbanService';
import { TasksService } from '@modules/tasksService';
import { DashboardService } from '@modules/dashboardService';
import { ChecklistsService } from '@modules/checklistsService';
import { TriageService } from '@modules/triageService';
import { DocumentsService } from '@modules/documentsService';
import { ExplorerService } from '@modules/explorerService';
import { DeadlinesService } from '@modules/deadlinesService';
import { AgendaService } from '@modules/agendaService';
import { NotificationService } from '@services/notificationService';
import { BackupService } from '@services/backupService';
import { UpdateCheckService } from '@services/updateCheckService';
import { AppointmentsService } from '@modules/appointmentsService';
import { TemplatesService } from '@modules/templatesService';
import { DocumentStudioService } from '@modules/documentStudioService';
import { SearchService } from '@modules/searchService';
import { CommunicationsService } from '@modules/communicationsService';
import { ImportersService } from '@modules/importersService';
import { FinanceService } from '@modules/financeService';
import { TimeTrackingService } from '@modules/timeTrackingService';
import { ReportsService } from '@modules/reportsService';
import { ClientReportService } from '@modules/clientReportService';
import { AutomationsService } from '@modules/automationsService';
import { AiAssistantService } from '@modules/aiAssistantService';
import { AiRuntimeService } from '@services/aiRuntimeService';
import { DatajudService } from '@modules/datajudService';
import { CalculatorsService } from '@modules/calculatorsService';
import { CnjMonitorService } from '@modules/cnjMonitorService';
import { IntimationReaderService } from '@modules/intimationReaderService';
import { TrayManager } from './trayManager';
import { registerAllIpcHandlers } from './ipc/handlers';
import { DiagnosticLogger } from '@services/diagnosticLogger';

if (!app.isPackaged && process.env['JURISFLOW_TEST_USER_DATA_DIR']) {
  app.setPath('userData', process.env['JURISFLOW_TEST_USER_DATA_DIR']);
}

let mainWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let activeDbConnection: DatabaseConnection | null = null;

const sessionManager = new SessionManager();
const auditService = new AuditService();
const resolvedAppVersion = (() => {
  try {
    if (app.isPackaged) return app.getVersion() || __JURISFLOW_VERSION__;
    return typeof __JURISFLOW_VERSION__ === 'string' ? __JURISFLOW_VERSION__ : app.getVersion();
  } catch {
    return '1.2.0';
  }
})();
const diagnosticLogger = new DiagnosticLogger(
  path.join(app.getPath('userData'), 'logs'),
  resolvedAppVersion,
);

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
    appVersion: resolvedAppVersion,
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
  const documentStudioService = new DocumentStudioService(vaultService, auditService, templatesService);
  const explorerService = new ExplorerService(vaultService, auditService);
  const searchService = new SearchService();
  const communicationsService = new CommunicationsService(auditService);
  const importersService = new ImportersService(clientsService, auditService);
  const financeService = new FinanceService(vaultService, auditService);
  const reportsService = new ReportsService(financeService, auditService);
  const automationsService = new AutomationsService(auditService);
  const aiAssistantService = new AiAssistantService(auditService, dpapiProvider);
  const aiRuntimeService = new AiRuntimeService();
  const datajudService = new DatajudService(processesService, auditService);
  const calculatorsService = new CalculatorsService(auditService);
  const cnjMonitorService = new CnjMonitorService(auditService, datajudService);
  const intimationReaderService = new IntimationReaderService(auditService);
  const clientReportService = new ClientReportService(
    processesService,
    officeService,
    vaultService,
    communicationsService,
    auditService,
  );
  const brLookupService = new BrLookupService(auditService);
  const timeTrackingService = new TimeTrackingService(auditService);
  const updateCheckService = new UpdateCheckService();

  let reminderTicker: NodeJS.Timeout | null = null;
  let cnjMonitorRunning = false;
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
      trayManager.clearBriefing();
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
    trayManager.clearBriefing();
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
    const targetModule = notif.title.includes('Backup')
      ? 'backup'
      : notif.title.includes('Intima')
        ? 'inbox'
        : notif.title.includes('Audiência')
        ? 'hearings'
        : 'deadlines';
    const requested = trayManager.showNativeToast({
      title: 'JurisFlow',
      body: 'Você tem um novo aviso. Abra o aplicativo para consultar.',
      severity: notif.severity,
      targetModule,
    });
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.NOTIFICATIONS_EVENT_NEW, notif);
    }
    return requested;
  };

  const syncNotificationsCycle = (isStartupRecovery: boolean) => {
    const conn = activeDbConnection;
    const user = sessionManager.getUser();
    if (!conn || !user) return;
    deadlinesService.refreshOverdueStatuses(conn.sqlite);
    const prefs = notificationService.getPreferences(conn.sqlite);
    trayManager.setMinimizeToTray(prefs.minimizeToTray);
    if (hasPermission(user.roleCode, 'deadlines:read')) {
      notificationService.processDueReminders(conn.sqlite, user.id, {
        isStartupRecovery,
        dispatchNativeToast,
      });
    }

    const cfg = configStore.getConfig();
    const dek = sessionManager.getDekCopy();
    if (cfg.vaultRootPath && dek) {
      try {
        const envelope = configStore.getVaultEnvelope(cfg.vaultRootPath);
        if (envelope) {
          const backupResult = backupService.runScheduledBackup(conn.sqlite, dek, {
            vaultRootPath: cfg.vaultRootPath,
            defaultBackupRootPath,
            userId: user.id,
            appVersion: authService.getStatus().appVersion,
            envelope,
          });
          if (backupResult.error) {
            dispatchNativeToast({
              title: 'Falha no Backup Automático',
              body: backupResult.error,
              severity: 'urgent',
            });
          }
        }
      } finally {
        dek.fill(0);
      }
    }

    // Checagem diária do CNJ (intimações pela OAB + andamentos dos processos ativos), só com opt-in.
    if (!cnjMonitorRunning && hasPermission(user.roleCode, 'processes:write')) {
      let due: boolean;
      try {
        due = cnjMonitorService.isDailyDue(conn.sqlite);
      } catch {
        due = false;
      }
      if (due) {
        cnjMonitorRunning = true;
        const monitorDek = sessionManager.getDekCopy();
        void cnjMonitorService
          .runCheck(conn.sqlite, user.id, monitorDek, { mode: 'daily' })
          .then((r) => {
            diagnosticLogger.info('cnj_monitor.daily', {
              newCount: r.newCount,
              processesSynced: r.processesSynced,
              processesFailed: r.processesFailed,
            });
            if (r.newCount > 0) {
              dispatchNativeToast({
                title: 'Intimações novas no Diário de Justiça Eletrônico',
                body: `${r.newCount} intimação(ões) nova(s). Abra a Caixa de entrada para conferir.`,
                severity: 'warning',
              });
            }
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send(IPC_CHANNELS.CNJ_MONITOR_EVENT_DONE, r);
            }
          })
          .catch((err: unknown) => {
            diagnosticLogger.warn('cnj_monitor.daily_failed', { message: err instanceof Error ? err.message : 'erro' });
          })
          .finally(() => {
            monitorDek?.fill(0);
            cnjMonitorRunning = false;
          });
      }
    }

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
    documentStudioService,
    explorerService,
    searchService,
    communicationsService,
    importersService,
    financeService,
    reportsService,
    automationsService,
    aiAssistantService,
    aiRuntimeService,
    datajudService,
    calculatorsService,
    cnjMonitorService,
    intimationReaderService,
    clientReportService,
    brLookupService,
    timeTrackingService,
    updateCheckService,
    trayManager,
    dispatchNativeToast,
    onSessionUnlocked: () => {
      const vaultRoot = configStore.getConfig().vaultRootPath;
      if (vaultRoot) {
        diagnosticLogger.setLogDir(path.join(vaultRoot, 'logs'));
      }
      diagnosticLogger.info('session.unlocked', { userId: sessionManager.getUser()?.id ?? null });
      if (activeDbConnection) {
        triageService.recoverInterruptedBatches(activeDbConnection.sqlite);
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
      watchedFolderService.stop();
      trayManager.clearBriefing();
    },
    applyNotificationPrefs: (prefs: { minimizeToTray: boolean; launchAtStartup: boolean }) => {
      trayManager.setMinimizeToTray(prefs.minimizeToTray);
      if (app.isPackaged) {
        app.setLoginItemSettings({ openAtLogin: prefs.launchAtStartup });
      }
    },
  };
}

function getTitleBarOverlayOptions(): Electron.TitleBarOverlay {
  const dark = nativeTheme.shouldUseDarkColors;
  return {
    color: dark ? '#0D1726' : '#FFFFFF',
    symbolColor: dark ? '#E2E8F0' : '#14263D',
    height: 44,
  };
}

function syncTitleBarOverlay(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed() || process.platform !== 'win32') return;
  try {
    win.setTitleBarOverlay(getTitleBarOverlayOptions());
  } catch {
    // fallback silencioso caso a janela não use overlay
  }
}

function createSplashWindow(): BrowserWindow {
  const splash = new BrowserWindow({
    width: 440,
    height: 280,
    resizable: false,
    frame: false,
    center: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#0B1320',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      devTools: false,
    },
  });

  splash.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  splash.webContents.on('will-navigate', (e) => e.preventDefault());
  splash.webContents.on('will-attach-webview', (e) => e.preventDefault());

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center;
    font-family: 'Segoe UI', system-ui, sans-serif; color: #FFFFFF;
    background: radial-gradient(circle at top right, #1B3352 0%, #0E1726 55%, #09101C 100%);
    border: 1px solid rgba(214,180,122,0.35); overflow: hidden; user-select: none;
  }
  .crest {
    width: 68px; height: 68px; border-radius: 18px; display: flex; align-items: center; justify-content: center;
    background: #102035; border: 1.5px solid #D6B47A; box-shadow: 0 12px 30px rgba(0,0,0,0.45);
    margin-bottom: 16px;
  }
  h1 { font-size: 22px; font-weight: 700; letter-spacing: 0.4px; }
  p { font-size: 12px; color: #D6B47A; margin-top: 4px; font-weight: 500; }
  .track {
    width: 220px; height: 4px; border-radius: 999px; background: rgba(255,255,255,0.12);
    margin-top: 24px; overflow: hidden;
  }
  .bar {
    width: 45%; height: 100%; border-radius: 999px;
    background: linear-gradient(90deg, #C89F5D, #F2DBA9);
    animation: slide 1.15s ease-in-out infinite;
  }
  @keyframes slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(240%); } }
  .foot { font-size: 10px; color: #94A3B8; margin-top: 12px; }
</style>
</head>
<body>
  <div class="crest">
    <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#D6B47A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 3v18"/><path d="M5 7h14"/><path d="m5 7-2 7h4Z"/><path d="m19 7-2 7h4Z"/><path d="M8 21h8"/>
    </svg>
  </div>
  <h1>JurisFlow</h1>
  <p>Intelligent Legal Workspace • v${resolvedAppVersion}</p>
  <div class="track"><div class="bar"></div></div>
  <div class="foot">Inicializando cofre criptográfico local...</div>
</body>
</html>`;

  splash.once('ready-to-show', () => splash.show());
  void splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  return splash;
}

const rendererHtmlPath = path.join(__dirname, '../renderer/index.html');
const rendererFileUrl = pathToFileURL(rendererHtmlPath).href;
const devRendererUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;

function isTrustedRendererUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (devRendererUrl) return url.origin === new URL(devRendererUrl).origin;
    url.hash = '';
    return url.href === rendererFileUrl;
  } catch {
    return false;
  }
}

function createMainWindow(): BrowserWindow {

  const win = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    title: 'JurisFlow — Intelligent Legal Workspace',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0B1220' : '#F4F6FA',
    autoHideMenuBar: true,
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: getTitleBarOverlayOptions(),
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  });

  win.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    win.show();
  });

  // Bloqueio rígido contra navegação externa, webviews ou abertura de popups dentro do Electron
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isTrustedRendererUrl(targetUrl)) {
      diagnosticLogger.warn('electron.navigation_blocked');
      event.preventDefault();
    }
  });
  win.webContents.on('will-redirect', (event, targetUrl) => {
    if (!isTrustedRendererUrl(targetUrl)) event.preventDefault();
  });
  win.webContents.on('unresponsive', () => {
    diagnosticLogger.warn('renderer.unresponsive', {});
  });

  if (devRendererUrl) {
    void win.loadURL(devRendererUrl);
  } else {
    void win.loadFile(rendererHtmlPath);
  }

  return win;
}

function applySecurityPolicies(): void {
  electronSession.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  electronSession.defaultSession.setPermissionCheckHandler(() => false);

  electronSession.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const isDev = Boolean(devRendererUrl);
    const csp = isDev
      ? "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://localhost:* http://localhost:*; object-src 'none'; base-uri 'none';"
      : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self';";

    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

process.on('uncaughtException', (err) => {
  diagnosticLogger.fatal('process.uncaughtException', {
    name: err instanceof TypeError ? 'TypeError' : 'Error',
  });
  sessionManager.lock();
});

process.on('unhandledRejection', (reason) => {
  diagnosticLogger.error('process.unhandledRejection', { kind: reason instanceof Error ? 'error' : 'other' });
});

app.on('render-process-gone', (_event, _webContents, details) => {
  diagnosticLogger.error('electron.render_process_gone', {
    reason: details.reason,
    exitCode: details.exitCode,
  });
  sessionManager.lock();
});

app.on('child-process-gone', (_event, details) => {
  diagnosticLogger.error('electron.child_process_gone', {
    type: details.type,
    reason: details.reason,
    exitCode: details.exitCode,
  });
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  let mainTrayRef: TrayManager | null = null;
  app.on('second-instance', () => {
    if (mainTrayRef) {
      mainTrayRef.restoreWindow();
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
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
      documentStudioService,
    explorerService,
      searchService,
      communicationsService,
      importersService,
      financeService,
      reportsService,
      automationsService,
      aiAssistantService,
      aiRuntimeService,
      datajudService,
      calculatorsService,
      cnjMonitorService,
      intimationReaderService,
      clientReportService,
      brLookupService,
      timeTrackingService,
      updateCheckService,
      trayManager,
      dispatchNativeToast,
      onSessionUnlocked,
      onSessionLocked,
      applyNotificationPrefs,
    } = createServices();
    mainTrayRef = trayManager;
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
        documentStudioService,
    explorerService,
        searchService,
        communicationsService,
        importersService,
        financeService,
        reportsService,
        automationsService,
        aiAssistantService,
        aiRuntimeService,
        datajudService,
        calculatorsService,
        cnjMonitorService,
        intimationReaderService,
        clientReportService,
        brLookupService,
        timeTrackingService,
        updateCheckService,
        emitAiProgress: (evt) => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send(IPC_CHANNELS.AI_EVENT_PROGRESS, evt);
          }
        },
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
        selectStudioFile: async (kind: 'image_svg' | 'letterhead' | 'template') => {
          const filtersByKind: Record<'image_svg' | 'letterhead' | 'template', Electron.FileFilter[]> = {
            image_svg: [{ name: 'Imagens e SVG (*.png, *.jpg, *.jpeg, *.svg)', extensions: ['png', 'jpg', 'jpeg', 'svg'] }],
            letterhead: [{ name: 'Papel Timbrado (*.pdf, *.docx, *.png, *.jpg, *.svg)', extensions: ['pdf', 'docx', 'png', 'jpg', 'jpeg', 'svg'] }],
            template: [{ name: 'Modelos (*.docx, *.txt, *.md)', extensions: ['docx', 'txt', 'md'] }],
          };
          const opts: Electron.OpenDialogOptions = {
            properties: ['openFile'],
            title: 'Selecionar arquivo para o Estúdio',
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
          if ([...rawUrl].some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)) {
            throw new AppError('SECURITY_ERROR', 'URL contém caracteres de controle inválidos.');
          }
          let parsed: URL;
          try {
            parsed = new URL(rawUrl.trim());
          } catch {
            throw new AppError('VALIDATION_ERROR', 'URL externa inválida.');
          }

          const host = parsed.hostname.toLowerCase();
          const allowed =
            (parsed.protocol === 'https:' && host === 'wa.me') ||
            (parsed.protocol === 'https:' &&
              host === 'ollama.com' &&
              (parsed.pathname === '/download' || parsed.pathname.startsWith('/download/'))) ||
            (parsed.protocol === 'https:' &&
              host === 'github.com' &&
              parsed.pathname.startsWith('/Duailibe32/JurisFlow/releases')) ||
            // Documentos de comunicações do DJEN: só páginas https do Judiciário, abertas por clique do usuário.
            (parsed.protocol === 'https:' && host.endsWith('.jus.br') && !parsed.username && !parsed.password) ||
            (parsed.protocol === 'mailto:' && parsed.pathname.includes('@'));

          if (!allowed) {
            throw new AppError(
              'FORBIDDEN',
              'Abertura externa permitida apenas para URLs oficiais autorizadas (WhatsApp, e-mail, Ollama, páginas do Judiciário .jus.br ou releases do JurisFlow no GitHub).',
            );
          }
          await shell.openExternal(parsed.toString());
          return true;
        },
        openFolderInExplorer: async (folderPath: string) => {
          const trimmed = folderPath.trim();
          if (!trimmed || trimmed.includes('\0') || /^[\\/]{2}/.test(trimmed)) {
            throw new AppError('SECURITY_ERROR', 'Caminho de pasta inválido ou caminho de rede UNC bloqueado.');
          }
          if (/\.{[0-9a-f-]+}$/i.test(trimmed)) {
            throw new AppError('SECURITY_ERROR', 'Sufixo de identificador de shell Windows não permitido.');
          }
          const resolved = path.resolve(trimmed);
          if (!fs.existsSync(resolved)) {
            throw new AppError('NOT_FOUND', 'Pasta não encontrada para abertura no Explorador.');
          }
          const lstat = fs.lstatSync(resolved);
          if (lstat.isSymbolicLink() || !lstat.isDirectory()) {
            throw new AppError('SECURITY_ERROR', 'Somente diretórios locais reais podem ser abertos.');
          }
          const realDir = fs.realpathSync(resolved);
          if (/^[\\/]{2}/.test(realDir)) {
            throw new AppError('SECURITY_ERROR', 'Destino real de rede UNC não é permitido.');
          }
          const errMsg = await shell.openPath(realDir);
          if (errMsg) {
            throw new AppError('INTERNAL_ERROR', `Não foi possível abrir a pasta: ${errMsg}`);
          }
        },
        openExportedDocument: async (filePath: string) => {
          const trimmed = filePath.trim();
          if (!trimmed || trimmed.includes('\0') || /^[\\/]{2}/.test(trimmed)) {
            throw new AppError('SECURITY_ERROR', 'Caminho inválido ou caminho de rede UNC bloqueado.');
          }
          const resolved = path.resolve(trimmed);
          if (!/\.(pdf|docx)$/i.test(resolved)) {
            throw new AppError('SECURITY_ERROR', 'Somente documentos PDF ou DOCX exportados podem ser abertos.');
          }
          if (!fs.existsSync(resolved)) throw new AppError('NOT_FOUND', 'Arquivo exportado não encontrado.');
          const lstat = fs.lstatSync(resolved);
          if (lstat.isSymbolicLink() || !lstat.isFile()) {
            throw new AppError('SECURITY_ERROR', 'Somente arquivos locais reais podem ser abertos.');
          }
          const real = fs.realpathSync(resolved);
          const vaultRoot = authService.getStatus().vaultRootPath;
          if (vaultRoot) {
            const rel = path.relative(fs.realpathSync(vaultRoot), real);
            if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
              throw new AppError('SECURITY_ERROR', 'Arquivos internos do cofre não podem ser abertos externamente.');
            }
          }
          const errMsg = await shell.openPath(real);
          if (errMsg) throw new AppError('INTERNAL_ERROR', `Não foi possível abrir o documento: ${errMsg}`);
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
            const vaultRoot = authService.getStatus().vaultRootPath;
            if (!conn || !user || !vaultRoot) return;
            const dek = sessionManager.getDekCopy();
            if (!dek) return;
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
          syncTitleBarOverlay(mainWindow);
        },
      },
      () => mainWindow,
      isTrustedRendererUrl,
    );

    const isTestRun =
      !app.isPackaged &&
      (Boolean(process.env['JURISFLOW_TEST_USER_DATA_DIR']) ||
        process.env['JURISFLOW_DISABLE_TRAY'] === '1');
    if (!isTestRun) {
      splashWindow = createSplashWindow();
    }

    nativeTheme.on('updated', () => {
      syncTitleBarOverlay(mainWindow);
    });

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
      authService.lock('manual');
      trayManager.destroy();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
