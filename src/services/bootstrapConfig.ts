import fs from 'node:fs';
import path from 'node:path';
import type { RoleCode, ThemeMode } from '@shared/schemas/auth';
import type { WrappedKeyEnvelope } from '@security/crypto';

export interface LoginGuardState {
  consecutiveFailures: number;
  lockedUntilIso: string | null;
  lastFailedAt: string | null;
}

export interface BootstrapConfig {
  version: 1;
  initialized: boolean;
  vaultRootPath: string | null;
  backupRootPath: string | null;
  theme: ThemeMode;
  inactivityMinutes: number;
  dpapiEnabled: boolean;
  loginGuard?: LoginGuardState;
}

export interface VaultEnvelopeUserEntry {
  userId: string;
  username: string;
  fullName: string;
  oabDisplay: string;
  roleCode: RoleCode;
  passwordSalt: string;
  passwordHash: string;
  wrappedDek: WrappedKeyEnvelope;
  isActive: boolean;
}

export interface VaultEnvelopeFile {
  version: 1;
  userId: string;
  username: string;
  fullName: string;
  oabDisplay: string;
  roleCode: RoleCode;
  passwordSalt: string;
  passwordHash: string;
  wrappedDek: WrappedKeyEnvelope;
  recoveryWrappedDek: WrappedKeyEnvelope;
  dpapiWrappedDekBase64: string | null;
  updatedAt: string;
  additionalUsers?: VaultEnvelopeUserEntry[];
}

export interface VaultEnvelopeJournal {
  version: 1;
  operation: string;
  startedAt: string;
  nextEnvelope: VaultEnvelopeFile;
}

export function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function readJsonSafe<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

export class BootstrapConfigStore {
  private readonly configFilePath: string;

  public constructor(configDir: string) {
    this.configFilePath = path.join(configDir, 'bootstrap.json');
  }

  public getConfig(): BootstrapConfig {
    const existing = readJsonSafe<BootstrapConfig>(this.configFilePath);
    if (existing) {
      return existing;
    }
    return {
      version: 1,
      initialized: false,
      vaultRootPath: null,
      backupRootPath: null,
      theme: 'system',
      inactivityMinutes: 15,
      dpapiEnabled: false,
    };
  }

  public saveConfig(next: BootstrapConfig): void {
    atomicWriteJson(this.configFilePath, next);
  }

  public getVaultEnvelopePath(vaultRootPath: string): string {
    return path.join(vaultRootPath, 'vault-envelope.json');
  }

  public getVaultEnvelope(vaultRootPath: string): VaultEnvelopeFile | null {
    return readJsonSafe<VaultEnvelopeFile>(this.getVaultEnvelopePath(vaultRootPath));
  }

  public saveVaultEnvelope(vaultRootPath: string, envelope: VaultEnvelopeFile): void {
    atomicWriteJson(this.getVaultEnvelopePath(vaultRootPath), envelope);
  }

  public getVaultEnvelopeJournalPath(vaultRootPath: string): string {
    return path.join(vaultRootPath, 'vault-envelope.journal.json');
  }

  public getVaultEnvelopeJournal(vaultRootPath: string): VaultEnvelopeJournal | null {
    return readJsonSafe<VaultEnvelopeJournal>(this.getVaultEnvelopeJournalPath(vaultRootPath));
  }

  public saveVaultEnvelopeJournal(vaultRootPath: string, journal: VaultEnvelopeJournal): void {
    atomicWriteJson(this.getVaultEnvelopeJournalPath(vaultRootPath), journal);
  }

  public clearVaultEnvelopeJournal(vaultRootPath: string): void {
    const journalPath = this.getVaultEnvelopeJournalPath(vaultRootPath);
    if (fs.existsSync(journalPath)) {
      fs.unlinkSync(journalPath);
    }
  }
}
