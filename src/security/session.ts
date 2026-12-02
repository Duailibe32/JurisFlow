import type { RoleCode } from '@shared/schemas/auth';

export interface ActiveSessionUser {
  id: string;
  username: string;
  fullName: string;
  oabDisplay: string;
  roleCode: RoleCode;
}

export class SessionManager {
  private user: ActiveSessionUser | null = null;
  private dek: Buffer | null = null;
  private operations = new AbortController();
  private inactivityMinutes = 15;
  private timer: NodeJS.Timeout | null = null;
  private onAutoLock?: () => void;

  public setAutoLockHandler(handler: () => void): void {
    this.onAutoLock = handler;
  }

  public startSession(user: ActiveSessionUser, dek: Buffer, inactivityMinutes: number): void {
    this.operations.abort();
    this.operations = new AbortController();
    this.clearKeyMaterial();
    this.user = user;
    this.dek = Buffer.from(dek);
    this.inactivityMinutes = Math.max(1, Math.min(240, inactivityMinutes));
    this.resetInactivityTimer();
  }

  public updateInactivityMinutes(minutes: number): void {
    this.inactivityMinutes = Math.max(1, Math.min(240, minutes));
    if (this.isUnlocked()) {
      this.resetInactivityTimer();
    }
  }

  public isUnlocked(): boolean {
    return this.user !== null && this.dek !== null;
  }

  public getUser(): ActiveSessionUser | null {
    return this.user;
  }

  public getDekCopy(): Buffer | null {
    return this.dek ? Buffer.from(this.dek) : null;
  }

  public withDek<T>(fn: (dek: Buffer) => T): T {
    if (!this.dek) {
      throw new Error('Sessão bloqueada: DEK indisponível.');
    }
    const copy = Buffer.from(this.dek);
    try {
      return fn(copy);
    } finally {
      copy.fill(0);
    }
  }

  public getOperationSignal(): AbortSignal {
    return this.operations.signal;
  }

  public touch(): void {
    if (this.isUnlocked()) {
      this.resetInactivityTimer();
    }
  }

  public lock(): void {
    this.operations.abort();
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.clearKeyMaterial();
    this.user = null;
  }

  private clearKeyMaterial(): void {
    if (this.dek) {
      this.dek.fill(0);
      this.dek = null;
    }
  }

  private resetInactivityTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    const timeoutMs = this.inactivityMinutes * 60 * 1000;
    this.timer = setTimeout(() => {
      this.lock();
      this.onAutoLock?.();
    }, timeoutMs);
    this.timer.unref?.();
  }
}
