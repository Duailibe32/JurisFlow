import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import {
  onboardingInputSchema,
  type ChangePasswordInput,
  type OnboardingInput,
  type RecoverPasswordInput,
  type SecuritySettingsUpdate,
} from '@shared/schemas/auth';
import type { SystemStatusDto } from '@shared/schemas/ipc';
import {
  generateDek,
  hashPassword,
  normalizeRecoveryKey,
  unwrapDekWithSecret,
  verifyPassword,
  wrapDekWithSecret,
} from '@security/crypto';
import { detectCloudSyncPath } from '@security/pathGuard';
import type { SessionManager } from '@security/session';
import { openEncryptedDatabase, type DatabaseConnection } from '@database/connection';
import { runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import type { AuditService } from './auditService';
import type { BootstrapConfigStore, VaultEnvelopeFile } from './bootstrapConfig';

export interface DpapiProvider {
  isAvailable: () => boolean;
  encrypt: (data: Buffer) => string;
  decrypt: (base64Ciphertext: string) => Buffer;
}

export interface AuthContext {
  configStore: BootstrapConfigStore;
  session: SessionManager;
  audit: AuditService;
  dpapi: DpapiProvider;
  defaultVaultRootPath: string;
  defaultBackupRootPath: string;
  appVersion: string;
  getConnection: () => DatabaseConnection | null;
  setConnection: (conn: DatabaseConnection | null) => void;
}

export class AuthService {
  private readonly ctx: AuthContext;

  public constructor(ctx: AuthContext) {
    this.ctx = ctx;
  }

  public getStatus(): SystemStatusDto {
    const cfg = this.ctx.configStore.getConfig();
    const user = this.ctx.session.getUser();
    return {
      initialized: cfg.initialized,
      unlocked: this.ctx.session.isUnlocked() && this.ctx.getConnection() !== null,
      dpapiEnabled: cfg.dpapiEnabled,
      dpapiAvailable: this.ctx.dpapi.isAvailable(),
      theme: cfg.theme,
      inactivityMinutes: cfg.inactivityMinutes,
      defaultVaultRootPath: this.ctx.defaultVaultRootPath,
      defaultBackupRootPath: this.ctx.defaultBackupRootPath,
      vaultRootPath: cfg.vaultRootPath,
      backupRootPath: cfg.backupRootPath,
      appVersion: this.ctx.appVersion,
      currentUser: user
        ? {
            id: user.id,
            fullName: user.fullName,
            roleCode: user.roleCode,
            oabDisplay: user.oabDisplay,
          }
        : null,
    };
  }

  public completeOnboarding(rawInput: OnboardingInput): SystemStatusDto {
    const existingCfg = this.ctx.configStore.getConfig();
    if (existingCfg.initialized) {
      throw new AppError('CONFLICT', 'O escritório já foi configurado anteriormente.');
    }

    const input = onboardingInputSchema.parse(rawInput);

    const cloudVaultCheck = detectCloudSyncPath(input.vaultRootPath);
    if (cloudVaultCheck.isCloudSynced && !input.allowCloudSyncOverride) {
      throw new AppError(
        'VALIDATION_ERROR',
        cloudVaultCheck.warning ??
          'A pasta de dados selecionada está sincronizada em nuvem. Escolha uma pasta local fora do OneDrive/Dropbox/Drive.',
      );
    }

    const vaultRoot = path.resolve(input.vaultRootPath);
    const backupRoot = path.resolve(input.backupRootPath);
    const dbDir = path.join(vaultRoot, 'db');
    const dbFilePath = path.join(dbDir, 'jurisflow.db');

    fs.mkdirSync(dbDir, { recursive: true });
    fs.mkdirSync(path.join(vaultRoot, 'vault', 'originals'), { recursive: true });
    fs.mkdirSync(path.join(vaultRoot, 'vault', 'derived'), { recursive: true });
    fs.mkdirSync(path.join(vaultRoot, 'vault', 'assets'), { recursive: true });
    fs.mkdirSync(path.join(vaultRoot, 'logs'), { recursive: true });
    fs.mkdirSync(backupRoot, { recursive: true });

    const dek = generateDek();
    try {
      const { saltHex, hashHex } = hashPassword(input.masterPassword);
      const normalizedRecovery = normalizeRecoveryKey(input.recoveryKey);
      const wrappedDek = wrapDekWithSecret(dek, input.masterPassword);
      const recoveryWrappedDek = wrapDekWithSecret(dek, normalizedRecovery);

      let dpapiWrappedDekBase64: string | null = null;
      let dpapiEnabled = false;
      if (input.enableDpapiQuickUnlock && this.ctx.dpapi.isAvailable()) {
        dpapiWrappedDekBase64 = this.ctx.dpapi.encrypt(dek);
        dpapiEnabled = true;
      }

      const userId = crypto.randomUUID();
      const now = new Date().toISOString();
      const oabDisplay = `${input.oabNumber}/${input.oabUf}`;

      const conn = openEncryptedDatabase(dbFilePath, dek);
      try {
        runDatabaseMigrations(conn.sqlite, dbFilePath);
        runDatabaseSeeds(conn.sqlite, input.activeAreaCodes);

        const adminRole = conn.sqlite
          .prepare('SELECT id FROM roles WHERE code = ?')
          .get('admin') as { id: string } | undefined;

        if (!adminRole) {
          throw new AppError('INTERNAL_ERROR', 'Perfil administrador ausente após seed.');
        }

        const insertTx = conn.sqlite.transaction(() => {
          conn.sqlite
            .prepare(
              `INSERT INTO users (
                id, role_id, username, full_name, oab_number, oab_uf, email,
                password_hash, password_salt, wrapped_dek, recovery_wrapped_dek,
                is_active, last_login_at, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
            )
            .run(
              userId,
              adminRole.id,
              'titular',
              input.lawyerName,
              input.oabNumber,
              input.oabUf,
              input.email || null,
              hashHex,
              saltHex,
              JSON.stringify(wrappedDek),
              JSON.stringify(recoveryWrappedDek),
              now,
              now,
              now,
            );

          conn.sqlite
            .prepare(
              `INSERT INTO office_settings (
                id, lawyer_name, oab_number, oab_uf, office_name, cpf_cnpj, address_json,
                phone, whatsapp, email, doc_header_text, doc_footer_text, timezone,
                client_code_format, vault_root_path, backup_root_path, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              'default-office',
              input.lawyerName,
              input.oabNumber,
              input.oabUf,
              input.officeName,
              input.cpfCnpj,
              JSON.stringify(input.address),
              input.phone,
              input.whatsapp,
              input.email,
              input.docHeaderText,
              input.docFooterText,
              input.timezone,
              input.clientCodeFormat,
              vaultRoot,
              backupRoot,
              now,
            );

          const upsertAppSetting = conn.sqlite.prepare(
            `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
             VALUES (?, ?, 0, ?, ?)`,
          );
          upsertAppSetting.run('theme', JSON.stringify(input.theme), userId, now);
          upsertAppSetting.run(
            'inactivity_minutes',
            JSON.stringify(input.inactivityMinutes),
            userId,
            now,
          );
          upsertAppSetting.run('ai_enabled', JSON.stringify(false), userId, now);
          upsertAppSetting.run(
            'notifications_default_offsets',
            JSON.stringify(['30d', '15d', '7d', '5d', '3d', '2d', '1d', 'same_day']),
            userId,
            now,
          );
        });

        insertTx();

        this.ctx.audit.append(conn.sqlite, {
          userId,
          action: 'office.onboarded',
          entityType: 'office_settings',
          entityId: 'default-office',
          summary: {
            officeName: input.officeName,
            oab: oabDisplay,
            dpapiEnabled,
            activeAreaCount: input.activeAreaCodes.length,
          },
        });

        const envelope: VaultEnvelopeFile = {
          version: 1,
          userId,
          username: 'titular',
          fullName: input.lawyerName,
          oabDisplay,
          roleCode: 'admin',
          passwordSalt: saltHex,
          passwordHash: hashHex,
          wrappedDek,
          recoveryWrappedDek,
          dpapiWrappedDekBase64,
          updatedAt: now,
        };

        this.ctx.configStore.saveVaultEnvelope(vaultRoot, envelope);
        this.ctx.configStore.saveConfig({
          version: 1,
          initialized: true,
          vaultRootPath: vaultRoot,
          backupRootPath: backupRoot,
          theme: input.theme,
          inactivityMinutes: input.inactivityMinutes,
          dpapiEnabled,
        });

        this.ctx.setConnection(conn);
        this.ctx.session.startSession(
          {
            id: userId,
            username: 'titular',
            fullName: input.lawyerName,
            oabDisplay,
            roleCode: 'admin',
          },
          dek,
          input.inactivityMinutes,
        );

        return this.getStatus();
      } catch (err) {
        conn.close();
        throw err;
      }
    } finally {
      dek.fill(0);
    }
  }

  public loginWithPassword(password: string): SystemStatusDto {
    const cfg = this.ctx.configStore.getConfig();
    if (!cfg.initialized || !cfg.vaultRootPath) {
      throw new AppError('NOT_FOUND', 'O JurisFlow ainda não foi configurado.');
    }

    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError(
        'SECURITY_ERROR',
        'Envelope de segurança do cofre não encontrado na pasta configurada.',
      );
    }

    const valid = verifyPassword(password, envelope.passwordSalt, envelope.passwordHash);
    if (!valid) {
      throw new AppError('UNAUTHORIZED', 'Senha incorreta.');
    }

    const dek = unwrapDekWithSecret(envelope.wrappedDek, password);
    try {
      return this.openSessionWithDek(cfg.vaultRootPath, cfg.inactivityMinutes, envelope, dek, 'password');
    } finally {
      dek.fill(0);
    }
  }

  public unlockWithDpapi(): SystemStatusDto {
    const cfg = this.ctx.configStore.getConfig();
    if (!cfg.initialized || !cfg.vaultRootPath || !cfg.dpapiEnabled) {
      throw new AppError('FORBIDDEN', 'Desbloqueio rápido Windows não está habilitado.');
    }
    if (!this.ctx.dpapi.isAvailable()) {
      throw new AppError('SECURITY_ERROR', 'Proteção DPAPI do Windows indisponível neste ambiente.');
    }

    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope || !envelope.dpapiWrappedDekBase64) {
      throw new AppError('NOT_FOUND', 'Chave DPAPI local não encontrada.');
    }

    const dek = this.ctx.dpapi.decrypt(envelope.dpapiWrappedDekBase64);
    try {
      return this.openSessionWithDek(cfg.vaultRootPath, cfg.inactivityMinutes, envelope, dek, 'dpapi');
    } finally {
      dek.fill(0);
    }
  }

  public recoverWithOfflineKey(input: RecoverPasswordInput): SystemStatusDto {
    const cfg = this.ctx.configStore.getConfig();
    if (!cfg.initialized || !cfg.vaultRootPath) {
      throw new AppError('NOT_FOUND', 'O JurisFlow ainda não foi configurado.');
    }

    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError('SECURITY_ERROR', 'Envelope de segurança não encontrado.');
    }

    const normalizedKey = normalizeRecoveryKey(input.recoveryKey);
    const dek = unwrapDekWithSecret(envelope.recoveryWrappedDek, normalizedKey);
    try {
      const { saltHex, hashHex } = hashPassword(input.newPassword);
      const nextWrappedDek = wrapDekWithSecret(dek, input.newPassword);
      const now = new Date().toISOString();

      const dbFilePath = path.join(cfg.vaultRootPath, 'db', 'jurisflow.db');
      const conn = openEncryptedDatabase(dbFilePath, dek);
      try {
        runDatabaseMigrations(conn.sqlite, dbFilePath);

        conn.sqlite
          .prepare(
            `UPDATE users
             SET password_hash = ?, password_salt = ?, wrapped_dek = ?, updated_at = ?, last_login_at = ?
             WHERE id = ?`,
          )
          .run(hashHex, saltHex, JSON.stringify(nextWrappedDek), now, now, envelope.userId);

        const nextEnvelope: VaultEnvelopeFile = {
          ...envelope,
          passwordSalt: saltHex,
          passwordHash: hashHex,
          wrappedDek: nextWrappedDek,
          updatedAt: now,
        };
        this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, nextEnvelope);

        this.ctx.audit.append(conn.sqlite, {
          userId: envelope.userId,
          action: 'auth.recovered_with_offline_key',
          entityType: 'users',
          entityId: envelope.userId,
          summary: { method: 'offline_recovery_kit' },
        });

        this.ctx.getConnection()?.close();
        this.ctx.setConnection(conn);
        this.ctx.session.startSession(
          {
            id: envelope.userId,
            username: envelope.username,
            fullName: envelope.fullName,
            oabDisplay: envelope.oabDisplay,
            roleCode: envelope.roleCode,
          },
          dek,
          cfg.inactivityMinutes,
        );

        return this.getStatus();
      } catch (err) {
        conn.close();
        throw err;
      }
    } finally {
      dek.fill(0);
    }
  }

  public changePassword(input: ChangePasswordInput): void {
    const cfg = this.ctx.configStore.getConfig();
    const user = this.ctx.session.getUser();
    const conn = this.ctx.getConnection();
    if (!cfg.vaultRootPath || !user || !conn) {
      throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
    }

    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError('SECURITY_ERROR', 'Envelope não encontrado.');
    }

    const valid = verifyPassword(input.currentPassword, envelope.passwordSalt, envelope.passwordHash);
    if (!valid) {
      throw new AppError('UNAUTHORIZED', 'A senha atual informada está incorreta.');
    }

    const dek = this.ctx.session.getDekCopy();
    if (!dek) {
      throw new AppError('UNAUTHORIZED', 'Chave da sessão indisponível.');
    }

    try {
      const { saltHex, hashHex } = hashPassword(input.newPassword);
      const nextWrappedDek = wrapDekWithSecret(dek, input.newPassword);
      const now = new Date().toISOString();

      conn.sqlite
        .prepare(
          `UPDATE users
           SET password_hash = ?, password_salt = ?, wrapped_dek = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(hashHex, saltHex, JSON.stringify(nextWrappedDek), now, user.id);

      this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
        ...envelope,
        passwordSalt: saltHex,
        passwordHash: hashHex,
        wrappedDek: nextWrappedDek,
        updatedAt: now,
      });

      this.ctx.audit.append(conn.sqlite, {
        userId: user.id,
        action: 'auth.password_changed',
        entityType: 'users',
        entityId: user.id,
        summary: { changedByUser: true },
      });
    } finally {
      dek.fill(0);
    }
  }

  public updateSecuritySettings(input: SecuritySettingsUpdate): SystemStatusDto {
    const cfg = this.ctx.configStore.getConfig();
    const user = this.ctx.session.getUser();
    const conn = this.ctx.getConnection();
    if (!cfg.vaultRootPath || !user || !conn) {
      throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
    }

    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError('SECURITY_ERROR', 'Envelope não encontrado.');
    }

    let dpapiEnabled = false;
    let dpapiWrappedDekBase64: string | null = null;

    if (input.enableDpapiQuickUnlock) {
      if (!this.ctx.dpapi.isAvailable()) {
        throw new AppError(
          'SECURITY_ERROR',
          'Desbloqueio rápido via Windows DPAPI não está disponível neste dispositivo.',
        );
      }
      const dek = this.ctx.session.getDekCopy();
      if (!dek) {
        throw new AppError('UNAUTHORIZED', 'Sessão expirada.');
      }
      try {
        dpapiWrappedDekBase64 = this.ctx.dpapi.encrypt(dek);
        dpapiEnabled = true;
      } finally {
        dek.fill(0);
      }
    }

    const now = new Date().toISOString();
    conn.sqlite
      .prepare(
        `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
         VALUES ('inactivity_minutes', ?, 0, ?, ?)`,
      )
      .run(JSON.stringify(input.inactivityMinutes), user.id, now);

    this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
      ...envelope,
      dpapiWrappedDekBase64,
      updatedAt: now,
    });

    this.ctx.configStore.saveConfig({
      ...cfg,
      inactivityMinutes: input.inactivityMinutes,
      dpapiEnabled,
    });

    this.ctx.session.updateInactivityMinutes(input.inactivityMinutes);

    this.ctx.audit.append(conn.sqlite, {
      userId: user.id,
      action: 'security.settings_updated',
      entityType: 'app_settings',
      entityId: 'security',
      summary: {
        inactivityMinutes: input.inactivityMinutes,
        dpapiEnabled,
      },
    });

    return this.getStatus();
  }

  public lock(reason: 'manual' | 'inactivity' = 'manual'): SystemStatusDto {
    const conn = this.ctx.getConnection();
    const user = this.ctx.session.getUser();
    if (conn && user) {
      try {
        this.ctx.audit.append(conn.sqlite, {
          userId: user.id,
          action: reason === 'inactivity' ? 'auth.auto_locked' : 'auth.locked',
          entityType: 'session',
          entityId: user.id,
          summary: { reason },
        });
      } catch {
        // Falha de auditoria não deve impedir bloqueio imediato do cofre
      }
    }
    this.ctx.session.lock();
    if (conn) {
      conn.close();
      this.ctx.setConnection(null);
    }
    return this.getStatus();
  }

  private openSessionWithDek(
    vaultRootPath: string,
    inactivityMinutes: number,
    envelope: VaultEnvelopeFile,
    dek: Buffer,
    method: 'password' | 'dpapi',
  ): SystemStatusDto {
    const dbFilePath = path.join(vaultRootPath, 'db', 'jurisflow.db');
    const conn = openEncryptedDatabase(dbFilePath, dek);
    try {
      const migrationResult = runDatabaseMigrations(conn.sqlite, dbFilePath);
      if (migrationResult.appliedVersions.length > 0) {
        runDatabaseSeeds(conn.sqlite);
      }
      const now = new Date().toISOString();

      conn.sqlite
        .prepare('UPDATE users SET last_login_at = ? WHERE id = ?')
        .run(now, envelope.userId);

      this.ctx.audit.append(conn.sqlite, {
        userId: envelope.userId,
        action: 'auth.unlocked',
        entityType: 'session',
        entityId: envelope.userId,
        summary: {
          method,
          migrationsApplied: migrationResult.appliedVersions,
        },
      });

      this.ctx.getConnection()?.close();
      this.ctx.setConnection(conn);
      this.ctx.session.startSession(
        {
          id: envelope.userId,
          username: envelope.username,
          fullName: envelope.fullName,
          oabDisplay: envelope.oabDisplay,
          roleCode: envelope.roleCode,
        },
        dek,
        inactivityMinutes,
      );

      return this.getStatus();
    } catch (err) {
      conn.close();
      throw err;
    }
  }
}
