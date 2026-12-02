import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '@shared/errors';
import {
  onboardingInputSchema,
  teamUserCreateSchema,
  teamUserResetPasswordSchema,
  teamUserUpdateSchema,
  type AvailableLoginUserDto,
  type ChangePasswordInput,
  type OnboardingInput,
  type RecoverPasswordInput,
  type RoleCode,
  type SecuritySettingsUpdate,
  type TeamUserCreateInput,
  type TeamUserDto,
  type TeamUserResetPasswordInput,
  type TeamUserUpdateInput,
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
import type {
  BootstrapConfigStore,
  VaultEnvelopeFile,
  VaultEnvelopeUserEntry,
} from './bootstrapConfig';

function splitOabDisplay(oabDisplay: string): { oabNumber: string | null; oabUf: string | null } {
  const trimmed = oabDisplay.trim();
  if (!trimmed) return { oabNumber: null, oabUf: null };
  const slashIdx = trimmed.indexOf('/');
  if (slashIdx > 0) {
    return {
      oabNumber: trimmed.slice(0, slashIdx).trim() || null,
      oabUf: trimmed.slice(slashIdx + 1).trim().toUpperCase() || null,
    };
  }
  return { oabNumber: trimmed, oabUf: null };
}

function formatOabDisplay(oabNumber: string | null, oabUf: string | null): string {
  const num = (oabNumber ?? '').trim();
  const uf = (oabUf ?? '').trim();
  if (num && uf) return `${num}/${uf}`;
  return num || uf;
}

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
    const unlocked = this.ctx.session.isUnlocked() && this.ctx.getConnection() !== null;
    const envelope =
      cfg.initialized && cfg.vaultRootPath
        ? this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath)
        : null;

    const availableUsers: AvailableLoginUserDto[] = envelope
      ? [
          {
            username: envelope.username,
            fullName: envelope.fullName,
            roleCode: envelope.roleCode,
          },
          ...(envelope.additionalUsers ?? [])
            .filter((u) => u.isActive)
            .map((u) => ({
              username: u.username,
              fullName: u.fullName,
              roleCode: u.roleCode,
            })),
        ]
      : [];

    // Minimização de dados pré-autenticação: oculta caminhos locais quando já inicializado e bloqueado
    const hidePathsUntilUnlock = cfg.initialized && !unlocked;

    return {
      initialized: cfg.initialized,
      unlocked,
      dpapiEnabled: cfg.dpapiEnabled,
      dpapiAvailable: this.ctx.dpapi.isAvailable(),
      theme: cfg.theme,
      inactivityMinutes: cfg.inactivityMinutes,
      defaultVaultRootPath: hidePathsUntilUnlock ? '' : this.ctx.defaultVaultRootPath,
      defaultBackupRootPath: hidePathsUntilUnlock ? '' : this.ctx.defaultBackupRootPath,
      vaultRootPath: hidePathsUntilUnlock ? null : cfg.vaultRootPath,
      backupRootPath: hidePathsUntilUnlock ? null : cfg.backupRootPath,
      appVersion: this.ctx.appVersion,
      currentUser: user
        ? {
            id: user.id,
            fullName: user.fullName,
            roleCode: user.roleCode,
            oabDisplay: user.oabDisplay,
          }
        : null,
      availableUsers,
    };
  }

  private assertNotBruteForceLocked(): void {
    const cfg = this.ctx.configStore.getConfig();
    const lockedUntil = cfg.loginGuard?.lockedUntilIso;
    if (!lockedUntil) return;
    const lockedMs = Date.parse(lockedUntil);
    const nowMs = Date.now();
    if (!Number.isNaN(lockedMs) && lockedMs > nowMs) {
      const remainingSec = Math.max(1, Math.ceil((lockedMs - nowMs) / 1000));
      throw new AppError(
        'FORBIDDEN',
        `Muitas tentativas inválidas de acesso. Aguarde ${remainingSec} segundo(s) antes de tentar novamente.`,
      );
    }
  }

  private recordFailedAuthAttempt(): void {
    const cfg = this.ctx.configStore.getConfig();
    const prevFailures = cfg.loginGuard?.consecutiveFailures ?? 0;
    const nextFailures = prevFailures + 1;
    let lockoutSeconds = 0;
    if (nextFailures >= 5) {
      lockoutSeconds = 300; // 5 minutos após 5 falhas consecutivas
    } else if (nextFailures >= 3) {
      lockoutSeconds = 15; // 15 segundos após 3-4 falhas consecutivas
    }
    const nowIso = new Date().toISOString();
    const lockedUntilIso =
      lockoutSeconds > 0 ? new Date(Date.now() + lockoutSeconds * 1000).toISOString() : null;
    this.ctx.configStore.saveConfig({
      ...cfg,
      loginGuard: {
        consecutiveFailures: nextFailures,
        lockedUntilIso,
        lastFailedAt: nowIso,
      },
    });
  }

  private resetAuthFailures(): void {
    const cfg = this.ctx.configStore.getConfig();
    if (cfg.loginGuard && (cfg.loginGuard.consecutiveFailures > 0 || cfg.loginGuard.lockedUntilIso)) {
      this.ctx.configStore.saveConfig({
        ...cfg,
        loginGuard: {
          consecutiveFailures: 0,
          lockedUntilIso: null,
          lastFailedAt: null,
        },
      });
    }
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

  public loginWithPassword(password: string, username?: string): SystemStatusDto {
    this.assertNotBruteForceLocked();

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

    const normalizedUsername = username?.trim().toLowerCase() ?? '';
    const isPrimary = !normalizedUsername || normalizedUsername === envelope.username.toLowerCase();

    if (isPrimary) {
      const valid = verifyPassword(password, envelope.passwordSalt, envelope.passwordHash);
      if (!valid) {
        this.recordFailedAuthAttempt();
        throw new AppError('UNAUTHORIZED', 'Senha incorreta.');
      }

      const dek = unwrapDekWithSecret(envelope.wrappedDek, password);
      try {
        this.resetAuthFailures();
        return this.openSessionWithDek(
          cfg.vaultRootPath,
          cfg.inactivityMinutes,
          {
            userId: envelope.userId,
            username: envelope.username,
            fullName: envelope.fullName,
            oabDisplay: envelope.oabDisplay,
            roleCode: envelope.roleCode,
          },
          dek,
          'password',
        );
      } finally {
        dek.fill(0);
      }
    }

    const matched = (envelope.additionalUsers ?? []).find(
      (u) => u.username.toLowerCase() === normalizedUsername,
    );
    if (!matched || !matched.isActive) {
      this.recordFailedAuthAttempt();
      throw new AppError('UNAUTHORIZED', 'Usuário não encontrado ou desativado.');
    }

    const valid = verifyPassword(password, matched.passwordSalt, matched.passwordHash);
    if (!valid) {
      this.recordFailedAuthAttempt();
      throw new AppError('UNAUTHORIZED', 'Senha incorreta.');
    }

    const dek = unwrapDekWithSecret(matched.wrappedDek, password);
    try {
      this.resetAuthFailures();
      return this.openSessionWithDek(
        cfg.vaultRootPath,
        cfg.inactivityMinutes,
        {
          userId: matched.userId,
          username: matched.username,
          fullName: matched.fullName,
          oabDisplay: matched.oabDisplay,
          roleCode: matched.roleCode,
        },
        dek,
        'password',
      );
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

    if ((envelope.additionalUsers ?? []).some((u) => u.isActive)) {
      throw new AppError(
        'FORBIDDEN',
        'Desbloqueio rápido exige um único usuário ativo.',
      );
    }

    const dek = this.ctx.dpapi.decrypt(envelope.dpapiWrappedDekBase64);
    try {
      this.resetAuthFailures();
      return this.openSessionWithDek(
        cfg.vaultRootPath,
        cfg.inactivityMinutes,
        {
          userId: envelope.userId,
          username: envelope.username,
          fullName: envelope.fullName,
          oabDisplay: envelope.oabDisplay,
          roleCode: envelope.roleCode,
        },
        dek,
        'dpapi',
      );
    } finally {
      dek.fill(0);
    }
  }

  public recoverWithOfflineKey(input: RecoverPasswordInput): SystemStatusDto {
    this.assertNotBruteForceLocked();

    const cfg = this.ctx.configStore.getConfig();
    if (!cfg.initialized || !cfg.vaultRootPath) {
      throw new AppError('NOT_FOUND', 'O JurisFlow ainda não foi configurado.');
    }

    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError('SECURITY_ERROR', 'Envelope de segurança não encontrado.');
    }

    const normalizedKey = normalizeRecoveryKey(input.recoveryKey);
    let dek: Buffer;
    try {
      dek = unwrapDekWithSecret(envelope.recoveryWrappedDek, normalizedKey);
    } catch (err) {
      this.recordFailedAuthAttempt();
      throw err;
    }
    try {
      this.resetAuthFailures();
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

    const isPrimary = user.id === envelope.userId;
    const additionalIndex = isPrimary
      ? -1
      : (envelope.additionalUsers ?? []).findIndex((u) => u.userId === user.id);

    const targetSalt = isPrimary
      ? envelope.passwordSalt
      : envelope.additionalUsers?.[additionalIndex]?.passwordSalt;
    const targetHash = isPrimary
      ? envelope.passwordHash
      : envelope.additionalUsers?.[additionalIndex]?.passwordHash;

    if (!targetSalt || !targetHash) {
      throw new AppError('SECURITY_ERROR', 'Credencial do usuário não localizada no envelope.');
    }

    const valid = verifyPassword(input.currentPassword, targetSalt, targetHash);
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

      if (isPrimary) {
        this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
          ...envelope,
          passwordSalt: saltHex,
          passwordHash: hashHex,
          wrappedDek: nextWrappedDek,
          updatedAt: now,
        });
      } else {
        const nextAdditional = [...(envelope.additionalUsers ?? [])];
        const prev = nextAdditional[additionalIndex]!;
        nextAdditional[additionalIndex] = {
          ...prev,
          passwordSalt: saltHex,
          passwordHash: hashHex,
          wrappedDek: nextWrappedDek,
        };
        this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
          ...envelope,
          additionalUsers: nextAdditional,
          updatedAt: now,
        });
      }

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
      if ((envelope.additionalUsers ?? []).some((entry) => entry.isActive)) {
        throw new AppError('FORBIDDEN', 'Desbloqueio rápido exige um único usuário ativo.');
      }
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

  public listTeamUsers(): TeamUserDto[] {
    const cfg = this.ctx.configStore.getConfig();
    const conn = this.ctx.getConnection();
    if (!cfg.vaultRootPath || !conn) {
      throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
    }
    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    const primaryUserId = envelope?.userId ?? '';

    const rows = conn.sqlite
      .prepare(
        `SELECT u.id, u.username, u.full_name, u.oab_number, u.oab_uf, u.email,
                u.is_active, u.last_login_at, u.created_at, r.code AS role_code
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.deleted_at IS NULL
         ORDER BY CASE WHEN u.id = ? THEN 0 ELSE 1 END, u.created_at ASC`,
      )
      .all(primaryUserId) as Array<{
      id: string;
      username: string;
      full_name: string;
      oab_number: string | null;
      oab_uf: string | null;
      email: string | null;
      is_active: number;
      last_login_at: string | null;
      created_at: string;
      role_code: RoleCode;
    }>;

    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      fullName: r.full_name,
      oabDisplay: formatOabDisplay(r.oab_number, r.oab_uf),
      email: r.email ?? '',
      roleCode: r.role_code,
      isActive: r.is_active === 1,
      isPrimaryAdmin: r.id === primaryUserId,
      lastLoginAt: r.last_login_at,
      createdAt: r.created_at,
    }));
  }

  public createTeamUser(rawInput: TeamUserCreateInput): TeamUserDto {
    const cfg = this.ctx.configStore.getConfig();
    const actor = this.ctx.session.getUser();
    const conn = this.ctx.getConnection();
    if (!cfg.vaultRootPath || !actor || !conn) {
      throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
    }

    const input = teamUserCreateSchema.parse(rawInput);
    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError('SECURITY_ERROR', 'Envelope do cofre não encontrado.');
    }

    const existing = conn.sqlite
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND deleted_at IS NULL')
      .get(input.username) as { id: string } | undefined;
    if (
      existing ||
      envelope.username.toLowerCase() === input.username ||
      (envelope.additionalUsers ?? []).some((u) => u.username.toLowerCase() === input.username)
    ) {
      throw new AppError('CONFLICT', `O usuário "${input.username}" já está cadastrado.`);
    }

    const roleRow = conn.sqlite
      .prepare('SELECT id FROM roles WHERE code = ?')
      .get(input.roleCode) as { id: string } | undefined;
    if (!roleRow) {
      throw new AppError('NOT_FOUND', `Perfil RBAC "${input.roleCode}" não encontrado.`);
    }

    const dek = this.ctx.session.getDekCopy();
    if (!dek) {
      throw new AppError('UNAUTHORIZED', 'Chave da sessão indisponível.');
    }

    try {
      const userId = crypto.randomUUID();
      const now = new Date().toISOString();
      const { saltHex, hashHex } = hashPassword(input.password);
      const wrappedDek = wrapDekWithSecret(dek, input.password);
      const { oabNumber, oabUf } = splitOabDisplay(input.oabDisplay);
      const newEntry: VaultEnvelopeUserEntry = {
        userId,
        username: input.username,
        fullName: input.fullName,
        oabDisplay: formatOabDisplay(oabNumber, oabUf),
        roleCode: input.roleCode,
        passwordSalt: saltHex,
        passwordHash: hashHex,
        wrappedDek,
        isActive: true,
      };

      const shouldDisableDpapi = cfg.dpapiEnabled || Boolean(envelope.dpapiWrappedDekBase64);
      const createUserTx = conn.sqlite.transaction(() => {
        conn.sqlite
          .prepare(
            `INSERT INTO users (
              id, role_id, username, full_name, oab_number, oab_uf, email,
              password_hash, password_salt, wrapped_dek, recovery_wrapped_dek,
              is_active, last_login_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
          )
          .run(
            userId,
            roleRow.id,
            input.username,
            input.fullName,
            oabNumber,
            oabUf,
            input.email || null,
            hashHex,
            saltHex,
            JSON.stringify(wrappedDek),
            JSON.stringify(envelope.recoveryWrappedDek),
            now,
            now,
          );

        this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath!, {
          ...envelope,
          dpapiWrappedDekBase64: shouldDisableDpapi ? null : envelope.dpapiWrappedDekBase64,
          additionalUsers: [...(envelope.additionalUsers ?? []), newEntry],
          updatedAt: now,
        });

        if (shouldDisableDpapi) {
          this.ctx.configStore.saveConfig({
            ...cfg,
            dpapiEnabled: false,
          });
        }

        this.ctx.audit.append(conn.sqlite, {
          userId: actor.id,
          action: 'users.created',
          entityType: 'users',
          entityId: userId,
          summary: {
            username: input.username,
            roleCode: input.roleCode,
            dpapiDisabledForMultiUser: shouldDisableDpapi,
          },
        });
      });

      createUserTx();

      return {
        id: userId,
        username: input.username,
        fullName: input.fullName,
        oabDisplay: newEntry.oabDisplay,
        email: input.email,
        roleCode: input.roleCode,
        isActive: true,
        isPrimaryAdmin: false,
        lastLoginAt: null,
        createdAt: now,
      };
    } finally {
      dek.fill(0);
    }
  }

  public updateTeamUser(rawInput: TeamUserUpdateInput): TeamUserDto {
    const cfg = this.ctx.configStore.getConfig();
    const actor = this.ctx.session.getUser();
    const conn = this.ctx.getConnection();
    if (!cfg.vaultRootPath || !actor || !conn) {
      throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
    }

    const input = teamUserUpdateSchema.parse(rawInput);
    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError('SECURITY_ERROR', 'Envelope do cofre não encontrado.');
    }

    const isPrimary = input.userId === envelope.userId;
    if (isPrimary && input.isActive === false) {
      throw new AppError('VALIDATION_ERROR', 'O administrador titular principal não pode ser desativado.');
    }
    if (isPrimary && input.roleCode && input.roleCode !== 'admin') {
      throw new AppError('VALIDATION_ERROR', 'O administrador titular principal deve manter o perfil Administrador.');
    }
    if (input.userId === actor.id && input.isActive === false) {
      throw new AppError('VALIDATION_ERROR', 'Você não pode desativar o próprio usuário autenticado.');
    }

    const currentRow = conn.sqlite
      .prepare(
        `SELECT u.id, u.role_id, u.username, u.full_name, u.oab_number, u.oab_uf, u.email,
                u.is_active, u.last_login_at, u.created_at, r.code AS role_code
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.id = ? AND u.deleted_at IS NULL`,
      )
      .get(input.userId) as
      | {
          id: string;
          role_id: string;
          username: string;
          full_name: string;
          oab_number: string | null;
          oab_uf: string | null;
          email: string | null;
          is_active: number;
          last_login_at: string | null;
          created_at: string;
          role_code: RoleCode;
        }
      | undefined;

    if (!currentRow) {
      throw new AppError('NOT_FOUND', 'Usuário não encontrado.');
    }

    const nextRoleCode = input.roleCode ?? currentRow.role_code;
    const roleRow = conn.sqlite
      .prepare('SELECT id FROM roles WHERE code = ?')
      .get(nextRoleCode) as { id: string } | undefined;
    if (!roleRow) {
      throw new AppError('NOT_FOUND', `Perfil RBAC "${nextRoleCode}" não encontrado.`);
    }

    const nextFullName = input.fullName ?? currentRow.full_name;
    const nextEmail = input.email !== undefined ? input.email : (currentRow.email ?? '');
    const nextIsActive = input.isActive !== undefined ? input.isActive : currentRow.is_active === 1;
    const nextOab =
      input.oabDisplay !== undefined
        ? splitOabDisplay(input.oabDisplay)
        : { oabNumber: currentRow.oab_number, oabUf: currentRow.oab_uf };
    const nextOabDisplay = formatOabDisplay(nextOab.oabNumber, nextOab.oabUf);
    const now = new Date().toISOString();

    conn.sqlite
      .prepare(
        `UPDATE users
         SET role_id = ?, full_name = ?, oab_number = ?, oab_uf = ?, email = ?, is_active = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        roleRow.id,
        nextFullName,
        nextOab.oabNumber,
        nextOab.oabUf,
        nextEmail || null,
        nextIsActive ? 1 : 0,
        now,
        input.userId,
      );

    if (isPrimary) {
      this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
        ...envelope,
        fullName: nextFullName,
        oabDisplay: nextOabDisplay,
        updatedAt: now,
      });
    } else {
      const nextAdditional = (envelope.additionalUsers ?? []).map((u) =>
        u.userId === input.userId
          ? {
              ...u,
              fullName: nextFullName,
              oabDisplay: nextOabDisplay,
              roleCode: nextRoleCode,
              isActive: nextIsActive,
            }
          : u,
      );
      this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
        ...envelope,
        additionalUsers: nextAdditional,
        updatedAt: now,
      });
    }

    this.ctx.audit.append(conn.sqlite, {
      userId: actor.id,
      action: 'users.updated',
      entityType: 'users',
      entityId: input.userId,
      summary: {
        username: currentRow.username,
        roleCode: nextRoleCode,
        isActive: nextIsActive,
      },
    });

    return {
      id: currentRow.id,
      username: currentRow.username,
      fullName: nextFullName,
      oabDisplay: nextOabDisplay,
      email: nextEmail,
      roleCode: nextRoleCode,
      isActive: nextIsActive,
      isPrimaryAdmin: isPrimary,
      lastLoginAt: currentRow.last_login_at,
      createdAt: currentRow.created_at,
    };
  }

  public resetTeamUserPassword(rawInput: TeamUserResetPasswordInput): void {
    const cfg = this.ctx.configStore.getConfig();
    const actor = this.ctx.session.getUser();
    const conn = this.ctx.getConnection();
    if (!cfg.vaultRootPath || !actor || !conn) {
      throw new AppError('UNAUTHORIZED', 'Sessão bloqueada.');
    }

    const input = teamUserResetPasswordSchema.parse(rawInput);
    const envelope = this.ctx.configStore.getVaultEnvelope(cfg.vaultRootPath);
    if (!envelope) {
      throw new AppError('SECURITY_ERROR', 'Envelope do cofre não encontrado.');
    }

    const dek = this.ctx.session.getDekCopy();
    if (!dek) {
      throw new AppError('UNAUTHORIZED', 'Chave da sessão indisponível.');
    }

    try {
      const target = conn.sqlite
        .prepare('SELECT id, username FROM users WHERE id = ? AND deleted_at IS NULL')
        .get(input.userId) as { id: string; username: string } | undefined;
      if (!target) {
        throw new AppError('NOT_FOUND', 'Usuário não encontrado.');
      }

      const { saltHex, hashHex } = hashPassword(input.newPassword);
      const nextWrappedDek = wrapDekWithSecret(dek, input.newPassword);
      const now = new Date().toISOString();

      conn.sqlite
        .prepare(
          `UPDATE users
           SET password_hash = ?, password_salt = ?, wrapped_dek = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(hashHex, saltHex, JSON.stringify(nextWrappedDek), now, input.userId);

      if (input.userId === envelope.userId) {
        this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
          ...envelope,
          passwordSalt: saltHex,
          passwordHash: hashHex,
          wrappedDek: nextWrappedDek,
          updatedAt: now,
        });
      } else {
        const nextAdditional = (envelope.additionalUsers ?? []).map((u) =>
          u.userId === input.userId
            ? {
                ...u,
                passwordSalt: saltHex,
                passwordHash: hashHex,
                wrappedDek: nextWrappedDek,
              }
            : u,
        );
        this.ctx.configStore.saveVaultEnvelope(cfg.vaultRootPath, {
          ...envelope,
          additionalUsers: nextAdditional,
          updatedAt: now,
        });
      }

      this.ctx.audit.append(conn.sqlite, {
        userId: actor.id,
        action: 'users.password_reset',
        entityType: 'users',
        entityId: input.userId,
        summary: { username: target.username },
      });
    } finally {
      dek.fill(0);
    }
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
    identity: {
      userId: string;
      username: string;
      fullName: string;
      oabDisplay: string;
      roleCode: RoleCode;
    },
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

      const dbUser = conn.sqlite
        .prepare(
          `SELECT u.id, u.username, u.full_name, u.oab_number, u.oab_uf, u.is_active, u.deleted_at,
                  r.code AS role_code
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE u.id = ?`,
        )
        .get(identity.userId) as
        | {
            id: string;
            username: string;
            full_name: string;
            oab_number: string | null;
            oab_uf: string | null;
            is_active: number;
            deleted_at: string | null;
            role_code: RoleCode;
          }
        | undefined;

      if (dbUser && (dbUser.is_active !== 1 || dbUser.deleted_at !== null)) {
        throw new AppError('UNAUTHORIZED', 'Esta conta de usuário foi desativada pelo administrador.');
      }

      const now = new Date().toISOString();

      conn.sqlite
        .prepare('UPDATE users SET last_login_at = ? WHERE id = ?')
        .run(now, identity.userId);

      this.ctx.audit.append(conn.sqlite, {
        userId: identity.userId,
        action: 'auth.unlocked',
        entityType: 'session',
        entityId: identity.userId,
        summary: {
          method,
          username: dbUser?.username ?? identity.username,
          migrationsApplied: migrationResult.appliedVersions,
        },
      });

      this.ctx.getConnection()?.close();
      this.ctx.setConnection(conn);
      this.ctx.session.startSession(
        {
          id: identity.userId,
          username: dbUser?.username ?? identity.username,
          fullName: dbUser?.full_name ?? identity.fullName,
          oabDisplay: dbUser
            ? formatOabDisplay(dbUser.oab_number, dbUser.oab_uf) || identity.oabDisplay
            : identity.oabDisplay,
          roleCode: dbUser?.role_code ?? identity.roleCode,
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
