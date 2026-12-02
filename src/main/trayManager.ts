import { app, Menu, Notification, Tray, nativeImage, type BrowserWindow } from 'electron';
import type { ModuleId } from '@shared/navigation';
import type { DailyBriefingDto } from '@shared/schemas/deadlines';

function createProgrammaticTrayIcon(): Electron.NativeImage {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);

  // Cores em formato BGRA para nativeImage.createFromBitmap no Windows
  // Azul-marinho #14263D -> B=0x3D, G=0x26, R=0x14, A=0xFF
  // Dourado #D6B47A      -> B=0x7A, G=0xB4, R=0xD6, A=0xFF
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const isBorder = x === 0 || y === 0 || x === size - 1 || y === size - 1;
      const isMonogram =
        (x >= 5 && x <= 10 && (y === 4 || y === 11)) ||
        (x >= 9 && x <= 10 && y >= 4 && y <= 11) ||
        (x === 5 && y >= 9 && y <= 11);

      if (isMonogram) {
        buf[idx] = 0x7a;
        buf[idx + 1] = 0xb4;
        buf[idx + 2] = 0xd6;
        buf[idx + 3] = 0xff;
      } else if (isBorder) {
        buf[idx] = 0x57;
        buf[idx + 1] = 0x3d;
        buf[idx + 2] = 0x26;
        buf[idx + 3] = 0xff;
      } else {
        buf[idx] = 0x3d;
        buf[idx + 1] = 0x26;
        buf[idx + 2] = 0x14;
        buf[idx + 3] = 0xff;
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

export class TrayManager {
  private tray: Tray | null = null;
  private quitting = false;
  private minimizeToTray = true;
  private getWindow: () => BrowserWindow | null;
  private onOpenModule: (moduleId: ModuleId) => void;
  private onLockVault: () => void;

  public constructor(opts: {
    getWindow: () => BrowserWindow | null;
    onOpenModule: (moduleId: ModuleId) => void;
    onLockVault: () => void;
  }) {
    this.getWindow = opts.getWindow;
    this.onOpenModule = opts.onOpenModule;
    this.onLockVault = opts.onLockVault;
  }

  public init(): void {
    if (this.tray) return;
    const icon = createProgrammaticTrayIcon();
    this.tray = new Tray(icon);
    this.tray.setToolTip('JurisFlow — Intelligent Legal Workspace');
    this.tray.on('double-click', () => {
      this.restoreWindow();
    });
    this.refreshMenu();
  }

  public isQuitting(): boolean {
    return this.quitting;
  }

  public markQuitting(): void {
    this.quitting = true;
  }

  public shouldMinimizeToTray(): boolean {
    return this.minimizeToTray;
  }

  public setMinimizeToTray(value: boolean): void {
    this.minimizeToTray = value;
  }

  public restoreWindow(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  public updateBriefing(briefing: DailyBriefingDto): void {
    if (!this.tray) return;
    this.tray.setToolTip(
      `JurisFlow • Prazos hoje: ${briefing.dueTodayDeadlines} | Vencidos: ${briefing.overdueDeadlines} | Pendentes: ${briefing.pendingConfirmationDeadlines} | Audiências hoje: ${briefing.todayHearings}`,
    );
    this.refreshMenu(briefing);
  }

  public clearBriefing(): void {
    if (!this.tray) return;
    this.tray.setToolTip('JurisFlow — Cofre Bloqueado');
    this.refreshMenu(undefined);
  }

  public showNativeToast(opts: {
    title: string;
    body: string;
    severity?: 'info' | 'warning' | 'urgent';
    targetModule?: ModuleId;
  }): boolean {
    if (!Notification.isSupported()) return false;
    const notif = new Notification({
      title: opts.title,
      body: opts.body,
      urgency: opts.severity === 'urgent' ? 'critical' : 'normal',
      timeoutType: opts.severity === 'urgent' ? 'never' : 'default',
    });
    notif.on('click', () => {
      this.restoreWindow();
      if (opts.targetModule) {
        this.onOpenModule(opts.targetModule);
      }
    });
    notif.show();
    return true;
  }

  public destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }

  private refreshMenu(briefing?: DailyBriefingDto): void {
    if (!this.tray) return;
    const summaryLabel = briefing
      ? `Hoje: ${briefing.dueTodayDeadlines} prazo(s) • ${briefing.todayHearings} audiência(s)`
      : 'JurisFlow — Cofre Local';

    const menu = Menu.buildFromTemplate([
      { label: summaryLabel, enabled: false },
      { type: 'separator' },
      {
        label: 'Abrir JurisFlow',
        click: () => this.restoreWindow(),
      },
      {
        label: 'Central de Prazos',
        click: () => {
          this.restoreWindow();
          this.onOpenModule('deadlines');
        },
      },
      {
        label: 'Agenda de Hoje',
        click: () => {
          this.restoreWindow();
          this.onOpenModule('agenda');
        },
      },
      {
        label: 'Audiências',
        click: () => {
          this.restoreWindow();
          this.onOpenModule('hearings');
        },
      },
      { type: 'separator' },
      {
        label: 'Bloquear Cofre',
        click: () => this.onLockVault(),
      },
      {
        label: 'Sair do JurisFlow',
        click: () => {
          this.quitting = true;
          app.quit();
        },
      },
    ]);
    this.tray.setContextMenu(menu);
  }
}
