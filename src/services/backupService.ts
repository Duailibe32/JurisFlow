import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { openEncryptedDatabase } from '@database/connection';
import {
  decryptBuffer,
  encryptBuffer,
  normalizeRecoveryKey,
  sha256Hex,
  unwrapDekWithSecret,
} from '@security/crypto';
import { assertPathInsideRoot } from '@security/pathGuard';
import {
  backupScheduleConfigSchema,
  type BackupDryRunResultDto,
  type BackupRecordDto,
  type BackupRestoreResultDto,
  type BackupScheduleConfigDto,
  type BackupScheduleConfigInput,
  type BackupRotationResultDto,
} from '@shared/schemas/backup';
import type { AuditService } from './auditService';
import { atomicWriteJson, type VaultEnvelopeFile } from './bootstrapConfig';

const MAGIC = Buffer.from('JFBK0001', 'ascii');
const MAGIC_V2 = Buffer.from('JFBK0002', 'ascii');
const MAX_BACKUP_FILE_BYTES = 1024 * 1024 * 1024; // 1 GB container cap
const MAX_GUNZIP_BYTES = 512 * 1024 * 1024; // 512 MB proteção anti gzip-bomb
export const BACKUP_SCHEDULE_SETTINGS_KEY = 'backup_schedule_config';
const AUTO_BACKUP_PREFIX = 'jurisflow-auto-';

function scheduledPrefix(envelope: VaultEnvelopeFile): string {
  return AUTO_BACKUP_PREFIX + sha256Hex(envelope.userId).slice(0, 20) + '-';
}

export function pruneScheduledBackups(targetDir: string, keepLastN: number, prefix = AUTO_BACKUP_PREFIX): string[] {
  if (!fs.existsSync(targetDir)) {
    return [];
  }
  const safeKeep = Math.max(1, Math.min(30, Math.floor(keepLastN)));
  const candidates = fs
    .readdirSync(targetDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.startsWith(prefix) &&
        entry.name.endsWith('.jfbackup'),
    )
    .map((entry) => {
      const fullPath = path.join(targetDir, entry.name);
      const stat = fs.statSync(fullPath);
      return {
        fullPath,
        name: entry.name,
        mtimeMs: stat.mtimeMs,
      };
    })
    .sort((a, b) => {
      if (b.mtimeMs !== a.mtimeMs) return b.mtimeMs - a.mtimeMs;
      return b.name.localeCompare(a.name);
    });

  const toDelete = candidates.slice(safeKeep);
  const removed: string[] = [];
  for (const item of toDelete) {
    try {
      fs.unlinkSync(item.fullPath);
      removed.push(item.fullPath);
    } catch {
      // Ignora arquivo bloqueado externamente durante rotação
    }
  }
  return removed;
}

export function isScheduledBackupDue(
  config: Pick<BackupScheduleConfigDto, 'enabled' | 'frequency' | 'targetDir' | 'lastRunAt' | 'lastStatus'>,
  now: Date = new Date(),
): boolean {
  if (!config.enabled || !config.targetDir.trim()) {
    return false;
  }
  if (!config.lastRunAt) {
    return true;
  }
  const lastMs = Date.parse(config.lastRunAt);
  if (Number.isNaN(lastMs)) {
    return true;
  }
  const elapsedMs = now.getTime() - lastMs;
  if (config.lastStatus === 'failed') {
    // Cooldown mínimo de 15 minutos após falha para evitar spam de alertas na bandeja
    return elapsedMs >= 15 * 60 * 1000;
  }
  const intervalMs =
    config.frequency === 'weekly' ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  return elapsedMs >= intervalMs;
}

interface BackupOuterHeader {
  formatVersion: 1 | 2;
  appVersion: string;
  createdAt: string;
  backupKind: string;
  schemaVersion: string;
  fileCount: number;
  totalPlainBytes: number;
  manifestSha256: string;
  envelope: Pick<VaultEnvelopeFile, 'wrappedDek' | 'recoveryWrappedDek'>;
}

interface BackupPayloadManifestEntry {
  relPath: string;
  byteSize: number;
  sha256: string;
}

interface BackupPayload {
  manifest: {
    createdAt: string;
    appVersion: string;
    schemaVersion: string;
    entries: BackupPayloadManifestEntry[];
  };
  filesBase64: Record<string, string>;
  envelope?: VaultEnvelopeFile;
  headerSha256?: string;
}

function collectFilesRel(rootDir: string, subDirRel: string): Array<{ relPath: string; absPath: string }> {
  const startDir = path.join(rootDir, subDirRel);
  if (!fs.existsSync(startDir)) return [];

  const collected: Array<{ relPath: string; absPath: string }> = [];
  const visit = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        visit(full);
      } else if (entry.isFile()) {
        const rel = path.relative(rootDir, full).replace(/\\/g, '/');
        collected.push({ relPath: rel, absPath: full });
      }
    }
  };
  visit(startDir);
  return collected;
}

function isSafeRelativeArchivePath(relPath: string): boolean {
  if (!relPath || relPath.startsWith('/') || relPath.startsWith('\\')) return false;
  if (/^[A-Za-z]:/.test(relPath)) return false;
  const parts = relPath.split(/[\\/]/);
  return parts.every((p) => p !== '' && p !== '.' && p !== '..');
}

function verifyVaultDocuments(sqlite: Database.Database, dek: Buffer, read: (relativePath: string) => Buffer): void {
  const references: Array<{ relpath: string; sha256: string }> = [];
  if (sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'documents'").get()) {
    references.push(...sqlite.prepare('SELECT vault_original_relpath AS relpath, sha256 FROM documents')
      .all() as typeof references);
  }
  if (sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'document_versions'").get()) {
    references.push(...sqlite.prepare('SELECT vault_relpath AS relpath, sha256 FROM document_versions')
      .all() as typeof references);
  }
  if (sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'studio_assets'").get()) {
    references.push(...sqlite.prepare('SELECT vault_relpath AS relpath, sha256 FROM studio_assets')
      .all() as typeof references);
  }
  const verified = new Map<string, string>();
  for (const record of references) {
    const relative = record.relpath.replace(/\\/g, '/');
    let hash = verified.get(relative);
    if (!hash) {
      const bytes = decryptBuffer(read(relative), dek);
      try {
        hash = sha256Hex(bytes);
        verified.set(relative, hash);
      } finally {
        bytes.fill(0);
      }
    }
    if (hash !== record.sha256) {
      throw new AppError('SECURITY_ERROR', 'O acervo não corresponde aos hashes do banco.');
    }
  }
}

function parseContainer(backupFilePath: string): {
  header: BackupOuterHeader;
  encryptedPayload: Buffer;
} {
  if (!fs.existsSync(backupFilePath)) {
    throw new AppError('NOT_FOUND', 'Arquivo de backup não encontrado.');
  }
  const stat = fs.statSync(backupFilePath);
  if (!stat.isFile()) {
    throw new AppError('VALIDATION_ERROR', 'O caminho selecionado não é um arquivo de backup válido.');
  }
  if (stat.size <= 0 || stat.size > MAX_BACKUP_FILE_BYTES) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo de backup vazio ou excede o limite de 1 GB.');
  }
  const raw = fs.readFileSync(backupFilePath);
  if (raw.length < MAGIC.length + 4) {
    throw new AppError('VALIDATION_ERROR', 'Arquivo de backup inválido ou truncado.');
  }
  const magic = raw.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC) && !magic.equals(MAGIC_V2)) {
    throw new AppError('VALIDATION_ERROR', 'Formato de backup não reconhecido.');
  }
  const headerLen = raw.readUInt32BE(MAGIC.length);
  const headerStart = MAGIC.length + 4;
  const headerEnd = headerStart + headerLen;
  if (headerLen === 0 || headerEnd > raw.length) {
    throw new AppError('VALIDATION_ERROR', 'Cabeçalho do backup corrompido.');
  }

  let header: BackupOuterHeader;
  try {
    header = JSON.parse(raw.subarray(headerStart, headerEnd).toString('utf8')) as BackupOuterHeader;
    if (header.formatVersion !== (magic.equals(MAGIC_V2) ? 2 : 1)) throw new Error('Versão incompatível.');
  } catch {
    throw new AppError('VALIDATION_ERROR', 'Metadados do backup ilegíveis.');
  }

  return {
    header,
    encryptedPayload: raw.subarray(headerEnd),
  };
}

export class BackupService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public listBackups(sqlite: Database.Database): BackupRecordDto[] {
    const rows = sqlite
      .prepare(
        `SELECT id, backup_kind, file_path, byte_size, manifest_sha256,
                is_encrypted, integrity_verified_at, status, error_message, created_at
         FROM backups
         ORDER BY created_at DESC
         LIMIT 50`,
      )
      .all() as Array<{
      id: string;
      backup_kind: string;
      file_path: string;
      byte_size: number;
      manifest_sha256: string;
      is_encrypted: number;
      integrity_verified_at: string | null;
      status: string;
      error_message: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      backupKind: r.backup_kind,
      filePath: r.file_path,
      byteSize: r.byte_size,
      manifestSha256: r.manifest_sha256,
      isEncrypted: r.is_encrypted === 1,
      integrityVerifiedAt: r.integrity_verified_at,
      status: r.status,
      errorMessage: r.error_message,
      createdAt: r.created_at,
    }));
  }

  public createBackup(
    sqlite: Database.Database,
    dek: Buffer,
    params: {
      vaultRootPath: string;
      targetDir: string;
      userId: string;
      appVersion: string;
      envelope: VaultEnvelopeFile;
      backupKind?: 'manual' | 'scheduled' | 'pre_migration' | 'pre_import';
    },
  ): BackupRecordDto {
    const kind = params.backupKind ?? 'manual';
    const createdAt = new Date().toISOString();

    // Garante snapshot consistente do banco SQLCipher antes de copiar
    const checkpoint = sqlite.pragma('wal_checkpoint(TRUNCATE)') as Array<{ busy: number }>;
    if (checkpoint[0]?.busy !== 0) {
      throw new AppError('CONFLICT', 'Não foi possível concluir o checkpoint para o backup.');
    }

    const dbPath = path.join(params.vaultRootPath, 'db', 'jurisflow.db');
    if (!fs.existsSync(dbPath)) {
      throw new AppError('NOT_FOUND', 'Banco de dados do cofre não encontrado para backup.');
    }

    const candidates: Array<{ relPath: string; absPath: string }> = [
      { relPath: 'db/jurisflow.db', absPath: dbPath },
      ...collectFilesRel(params.vaultRootPath, 'vault'),
      ...collectFilesRel(params.vaultRootPath, 'branding'),
    ];

    const entries: BackupPayloadManifestEntry[] = [];
    const filesBase64: Record<string, string> = {};
    let totalPlainBytes = 0;

    for (const item of candidates) {
      assertPathInsideRoot(params.vaultRootPath, item.absPath);
      const buf = fs.readFileSync(item.absPath);
      totalPlainBytes += buf.length;
      if (totalPlainBytes > Math.floor(MAX_GUNZIP_BYTES * 0.74)) {
        throw new AppError('VALIDATION_ERROR', 'O cofre excede a capacidade deste formato de backup.');
      }
      entries.push({
        relPath: item.relPath,
        byteSize: buf.length,
        sha256: sha256Hex(buf),
      });
      filesBase64[item.relPath] = buf.toString('base64');
    }

    verifyVaultDocuments(sqlite, dek, (relative) => {
      const encoded = filesBase64[relative];
      if (!encoded) throw new AppError('SECURITY_ERROR', 'O backup não contém todos os arquivos do cofre.');
      return Buffer.from(encoded, 'base64');
    });

    const schemaRow = sqlite
      .prepare('SELECT version FROM _jurisflow_migrations ORDER BY version DESC LIMIT 1')
      .get() as { version: string } | undefined;
    const schemaVersion = schemaRow?.version ?? '0000';

    const manifestObj = {
      createdAt,
      appVersion: params.appVersion,
      schemaVersion,
      entries,
    };
    const manifestSha256 = sha256Hex(JSON.stringify(manifestObj));

    const payload: BackupPayload = {
      manifest: manifestObj,
      filesBase64,
    };

    // Jamais exportar blob DPAPI específico do perfil do Windows de origem
    const exportEnvelope: VaultEnvelopeFile = {
      ...params.envelope,
      dpapiWrappedDekBase64: null,
    };

    const outerHeader: BackupOuterHeader = {
      formatVersion: 2,
      appVersion: params.appVersion,
      createdAt,
      backupKind: kind,
      schemaVersion,
      fileCount: entries.length,
      totalPlainBytes,
      manifestSha256,
      envelope: {
        wrappedDek: exportEnvelope.wrappedDek,
        recoveryWrappedDek: exportEnvelope.recoveryWrappedDek,
      },
    };

    const headerBuf = Buffer.from(JSON.stringify(outerHeader), 'utf8');
    payload.envelope = exportEnvelope;
    payload.headerSha256 = sha256Hex(headerBuf);
    const plainPayload = Buffer.from(JSON.stringify(payload), 'utf8');
    if (plainPayload.length > MAX_GUNZIP_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'O backup excede o limite de restauração.');
    }
    const encryptedPayload = encryptBuffer(zlib.gzipSync(plainPayload, { level: 6 }), dek);
    plainPayload.fill(0);
    const headerLenBuf = Buffer.allocUnsafe(4);
    headerLenBuf.writeUInt32BE(headerBuf.length, 0);

    const finalBuffer = Buffer.concat([MAGIC_V2, headerLenBuf, headerBuf, encryptedPayload]);

    fs.mkdirSync(params.targetDir, { recursive: true });
    const stamp = createdAt.replace(/[:.]/g, '-');
    const prefix = kind === 'scheduled' ? scheduledPrefix(params.envelope) : 'jurisflow-backup-';
    let destPath = path.join(params.targetDir, `${prefix}${stamp}.jfbackup`);
    if (fs.existsSync(destPath)) {
      destPath = path.join(
        params.targetDir,
        `${prefix}${stamp}-${crypto.randomUUID().slice(0, 6)}.jfbackup`,
      );
    }
    if (finalBuffer.length > MAX_BACKUP_FILE_BYTES) {
      throw new AppError('VALIDATION_ERROR', 'O backup excede o limite de restauração.');
    }
    const tmpPath = destPath + '.' + crypto.randomUUID() + '.tmp';
    try {
      fs.writeFileSync(tmpPath, finalBuffer, { flag: 'wx' });
      const checked = this.validateBackupDryRun({ backupFilePath: tmpPath, currentDek: dek });
      if (!checked.valid) throw new AppError('SECURITY_ERROR', 'A cópia de backup falhou na releitura.');
      fs.linkSync(tmpPath, destPath);
    } finally {
      fs.rmSync(tmpPath, { force: true });
    }

    const id = crypto.randomUUID();
    const recordTx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO backups (
            id, backup_kind, file_path, byte_size, manifest_sha256, is_encrypted,
            integrity_verified_at, status, error_message, created_at
          ) VALUES (?, ?, ?, ?, ?, 1, ?, 'completed', '', ?)`,
        )
        .run(id, kind, destPath, finalBuffer.length, manifestSha256, createdAt, createdAt);

      this.audit.append(sqlite, {
        userId: params.userId,
        action: 'backup.created',
        entityType: 'backups',
        entityId: id,
        summary: {
          backupKind: kind,
          fileName: path.basename(destPath),
          fileCount: entries.length,
          byteSize: finalBuffer.length,
          manifestSha256,
        },
      });
    });
    recordTx();

    return {
      id,
      backupKind: kind,
      filePath: destPath,
      byteSize: finalBuffer.length,
      manifestSha256,
      isEncrypted: true,
      integrityVerifiedAt: createdAt,
      status: 'completed',
      errorMessage: '',
      createdAt,
    };
  }

  private parseAndVerifyPayload(params: {
    backupFilePath: string;
    currentDek?: Buffer | null;
    masterPassword?: string;
    recoveryKey?: string;
  }): {
    header: BackupOuterHeader;
    payload: BackupPayload;
    dek: Buffer;
    shouldZeroDek: boolean;
    hasDatabase: boolean;
    vaultFilesCount: number;
    errors: string[];
    warnings: string[];
  } {
    const errors: string[] = [];
    const warnings: string[] = [];
    let resolvedDek: Buffer;
    let shouldZeroDek = false;

    const { header, encryptedPayload } = parseContainer(params.backupFilePath);

    if (params.currentDek && params.currentDek.length === 32) {
      resolvedDek = params.currentDek;
    } else if (params.masterPassword) {
      resolvedDek = unwrapDekWithSecret(header.envelope.wrappedDek, params.masterPassword);
      shouldZeroDek = true;
    } else if (params.recoveryKey) {
      resolvedDek = unwrapDekWithSecret(
        header.envelope.recoveryWrappedDek,
        normalizeRecoveryKey(params.recoveryKey),
      );
      shouldZeroDek = true;
    } else {
      throw new AppError(
        'UNAUTHORIZED',
        'Informe a senha mestre, a chave de recuperação ou mantenha a sessão aberta.',
      );
    }

    try {
      const compressed = decryptBuffer(encryptedPayload, resolvedDek);
      const decompressed = zlib.gunzipSync(compressed, { maxOutputLength: MAX_GUNZIP_BYTES });
      const payload = JSON.parse(decompressed.toString('utf8')) as BackupPayload;

      if (header.formatVersion === 2 && (!payload.envelope ||
          payload.headerSha256 !== sha256Hex(JSON.stringify(header)))) {
        throw new AppError('SECURITY_ERROR', 'A autenticação do cabeçalho de backup falhou.');
      }

      const recomputedManifestSha = sha256Hex(JSON.stringify(payload.manifest));
      if (recomputedManifestSha !== header.manifestSha256) {
        errors.push('Divergência no hash SHA-256 do manifesto.');
      }

      let hasDatabase = false;
      let vaultFilesCount = 0;

      for (const entry of payload.manifest.entries) {
        if (!isSafeRelativeArchivePath(entry.relPath)) {
          errors.push(`Caminho inseguro detectado no manifesto (Zip-Slip): ${entry.relPath}`);
          continue;
        }
        const b64 = payload.filesBase64[entry.relPath];
        if (!b64) {
          errors.push(`Conteúdo ausente no backup para: ${entry.relPath}`);
          continue;
        }
        const fileBuf = Buffer.from(b64, 'base64');
        if (sha256Hex(fileBuf) !== entry.sha256) {
          errors.push(`Hash SHA-256 inválido para o arquivo: ${entry.relPath}`);
        }
        if (entry.relPath === 'db/jurisflow.db') hasDatabase = true;
        if (entry.relPath.startsWith('vault/')) vaultFilesCount += 1;
      }

      if (!hasDatabase) {
        errors.push('O backup não contém o banco de dados db/jurisflow.db.');
      }

      if (vaultFilesCount === 0) {
        warnings.push('Backup não contém arquivos cifrados no cofre documental.');
      }

      return {
        header,
        payload,
        dek: resolvedDek,
        shouldZeroDek,
        hasDatabase,
        vaultFilesCount,
        errors,
        warnings,
      };
    } catch (err) {
      if (shouldZeroDek && resolvedDek) {
        resolvedDek.fill(0);
      }
      throw err;
    }
  }

  public validateBackupDryRun(params: {
    backupFilePath: string;
    currentDek?: Buffer | null;
    masterPassword?: string;
    recoveryKey?: string;
  }): BackupDryRunResultDto {
    let dekToZero: Buffer | null = null;
    try {
      const parsed = this.parseAndVerifyPayload(params);
      if (parsed.shouldZeroDek) {
        dekToZero = parsed.dek;
      }
      return {
        valid: parsed.errors.length === 0,
        backupFilePath: params.backupFilePath,
        createdAt: parsed.header.createdAt,
        appVersion: parsed.header.appVersion,
        schemaVersion: parsed.header.schemaVersion,
        backupKind: parsed.header.backupKind,
        fileCount: parsed.payload.manifest.entries.length,
        vaultFilesCount: parsed.vaultFilesCount,
        hasDatabase: parsed.hasDatabase,
        totalPlainBytes: parsed.header.totalPlainBytes,
        manifestSha256: parsed.header.manifestSha256,
        errors: parsed.errors,
        warnings: parsed.warnings,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao validar arquivo de backup.';
      return {
        valid: false,
        backupFilePath: params.backupFilePath,
        createdAt: '',
        appVersion: '',
        schemaVersion: '',
        backupKind: '',
        fileCount: 0,
        vaultFilesCount: 0,
        hasDatabase: false,
        totalPlainBytes: 0,
        manifestSha256: '',
        errors: [msg],
        warnings: [],
      };
    } finally {
      if (dekToZero) {
        dekToZero.fill(0);
      }
    }
  }

  public restoreBackupToDirectory(params: {
    backupFilePath: string;
    targetVaultRootPath: string;
    currentDek?: Buffer | null;
    masterPassword?: string;
    recoveryKey?: string;
    allowNonEmptyTarget?: boolean;
    recoveryBackupRoot?: string;
  }): BackupRestoreResultDto {
    const verified = this.parseAndVerifyPayload(params);
    const { header, payload, dek, shouldZeroDek, errors } = verified;

    let staging: string | null = null;
    try {
      if (errors.length > 0) {
        throw new AppError(
          'VALIDATION_ERROR',
          `Validação prévia do backup falhou: ${errors.join(' | ')}`,
        );
      }

      const targetRoot = path.resolve(params.targetVaultRootPath);
      if (fs.existsSync(targetRoot)) {
        if (!fs.lstatSync(targetRoot).isDirectory() || fs.readdirSync(targetRoot).length > 0) {
          throw new AppError(
            'CONFLICT',
            'A pasta de destino não está vazia. Selecione uma pasta limpa para restaurar sem risco de sobrescrita.',
          );
        }
      }
      fs.mkdirSync(path.dirname(targetRoot), { recursive: true });
      const restoreRoot = fs.mkdtempSync(path.join(path.dirname(targetRoot), '.jurisflow-restore-'));
      staging = restoreRoot;

      for (const entry of payload.manifest.entries) {
        if (!isSafeRelativeArchivePath(entry.relPath)) {
          throw new AppError('SECURITY_ERROR', `Caminho bloqueado na restauração: ${entry.relPath}`);
        }
        const destAbs = assertPathInsideRoot(restoreRoot, entry.relPath);
        fs.mkdirSync(path.dirname(destAbs), { recursive: true });
        fs.writeFileSync(destAbs, Buffer.from(payload.filesBase64[entry.relPath]!, 'base64'), { flag: 'wx' });
      }

      atomicWriteJson(path.join(restoreRoot, 'vault-envelope.json'), {
        ...(payload.envelope ?? header.envelope),
        dpapiWrappedDekBase64: null,
      });

      // Testa abertura SQLCipher e integridade da cadeia de auditoria no destino restaurado
      const restoredDbPath = path.join(restoreRoot, 'db', 'jurisflow.db');
      const restoredConn = openEncryptedDatabase(restoredDbPath, dek);
      let auditChainValid = false;
      let auditCheckedCount = 0;
      try {
        const verifyRes = this.audit.verifyChain(restoredConn.sqlite);
        auditChainValid = verifyRes.valid;
        auditCheckedCount = verifyRes.checkedCount;
        if (!auditChainValid || restoredConn.sqlite.pragma('integrity_check', { simple: true }) !== 'ok') {
          throw new AppError('SECURITY_ERROR', 'A integridade do banco ou da cadeia de auditoria falhou.');
        }
        verifyVaultDocuments(restoredConn.sqlite, dek, (relative) =>
          fs.readFileSync(assertPathInsideRoot(restoreRoot, relative)),
        );
        if (params.recoveryBackupRoot) {
          const localBackupRoot = path.resolve(params.recoveryBackupRoot);
          restoredConn.sqlite.transaction(() => {
            restoredConn.sqlite.prepare(
              "UPDATE office_settings SET vault_root_path = ?, backup_root_path = ? WHERE id = 'default-office'",
            ).run(targetRoot, localBackupRoot);
            const schedule = this.getScheduleConfig(restoredConn.sqlite, localBackupRoot);
            restoredConn.sqlite.prepare(
              "UPDATE app_settings SET value_json = ? WHERE key = ?",
            ).run(JSON.stringify({ ...schedule, enabled: false, targetDir: localBackupRoot, lastBackupPath: '' }),
              BACKUP_SCHEDULE_SETTINGS_KEY);
          })();
        }
      } finally {
        restoredConn.close();
      }

      if (fs.existsSync(targetRoot)) fs.rmdirSync(targetRoot);
      fs.renameSync(restoreRoot, targetRoot);
      staging = null;
      return {
        restoredPath: targetRoot,
        fileCount: payload.manifest.entries.length,
        auditChainValid,
        auditCheckedCount,
        manifestSha256: header.manifestSha256,
      };
    } finally {
      if (staging) fs.rmSync(staging, { recursive: true, force: true });
      if (shouldZeroDek) {
        dek.fill(0);
      }
    }
  }

  public getScheduleConfig(
    sqlite: Database.Database,
    defaultBackupRootPath: string,
  ): BackupScheduleConfigDto {
    const row = sqlite
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get(BACKUP_SCHEDULE_SETTINGS_KEY) as { value_json: string } | undefined;

    const fallback: BackupScheduleConfigDto = {
      enabled: false,
      frequency: 'daily',
      targetDir: defaultBackupRootPath,
      keepLastN: 7,
      lastRunAt: null,
      lastStatus: 'never',
      lastError: '',
      lastBackupPath: null,
    };

    if (!row) {
      return fallback;
    }

    try {
      const parsed = JSON.parse(row.value_json) as Partial<BackupScheduleConfigDto>;
      return {
        enabled: Boolean(parsed.enabled),
        frequency: parsed.frequency === 'weekly' ? 'weekly' : 'daily',
        targetDir:
          typeof parsed.targetDir === 'string' && parsed.targetDir.trim().length > 0
            ? parsed.targetDir
            : defaultBackupRootPath,
        keepLastN:
          typeof parsed.keepLastN === 'number' && parsed.keepLastN >= 1 && parsed.keepLastN <= 30
            ? Math.floor(parsed.keepLastN)
            : 7,
        lastRunAt: typeof parsed.lastRunAt === 'string' ? parsed.lastRunAt : null,
        lastStatus:
          parsed.lastStatus === 'success' || parsed.lastStatus === 'failed'
            ? parsed.lastStatus
            : 'never',
        lastError: typeof parsed.lastError === 'string' ? parsed.lastError : '',
        lastBackupPath: typeof parsed.lastBackupPath === 'string' ? parsed.lastBackupPath : null,
      };
    } catch {
      return fallback;
    }
  }

  public saveScheduleConfig(
    sqlite: Database.Database,
    userId: string,
    rawInput: BackupScheduleConfigInput,
    defaultBackupRootPath: string,
  ): BackupScheduleConfigDto {
    const parsed = backupScheduleConfigSchema.parse(rawInput);
    const current = this.getScheduleConfig(sqlite, defaultBackupRootPath);
    const resolvedDir = parsed.targetDir.trim() || defaultBackupRootPath;
    const next: BackupScheduleConfigDto = {
      enabled: parsed.enabled,
      frequency: parsed.frequency,
      targetDir: resolvedDir,
      keepLastN: parsed.keepLastN,
      lastRunAt: current.lastRunAt,
      lastStatus: current.lastStatus,
      lastError: current.lastError,
      lastBackupPath: current.lastBackupPath,
    };

    const now = new Date().toISOString();
    sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
           VALUES (?, ?, 0, ?, ?)`,
        )
        .run(BACKUP_SCHEDULE_SETTINGS_KEY, JSON.stringify(next), userId, now);

      this.audit.append(sqlite, {
        userId,
        action: 'backup.schedule_updated',
        entityType: 'app_settings',
        entityId: BACKUP_SCHEDULE_SETTINGS_KEY,
        summary: {
          enabled: next.enabled,
          frequency: next.frequency,
          targetFolder: path.basename(next.targetDir) || 'backups',
          keepLastN: next.keepLastN,
        },
      });
    })();

    return next;
  }

  public runScheduledBackup(
    sqlite: Database.Database,
    dek: Buffer,
    params: {
      vaultRootPath: string;
      defaultBackupRootPath: string;
      userId: string;
      appVersion: string;
      envelope: VaultEnvelopeFile;
      force?: boolean;
      now?: Date;
    },
  ): BackupRotationResultDto {
    const config = this.getScheduleConfig(sqlite, params.defaultBackupRootPath);
    const now = params.now ?? new Date();
    const nowIso = now.toISOString();

    if (!params.force && !isScheduledBackupDue(config, now)) {
      return {
        executed: false,
        backup: null,
        prunedFiles: [],
        skippedReason: config.enabled ? 'not_due' : 'disabled',
      };
    }

    const targetDir = config.targetDir.trim() || params.defaultBackupRootPath;

    try {
      const backup = this.createBackup(sqlite, dek, {
        vaultRootPath: params.vaultRootPath,
        targetDir,
        userId: params.userId,
        appVersion: params.appVersion,
        envelope: params.envelope,
        backupKind: 'scheduled',
      });

      const prunedFiles = pruneScheduledBackups(targetDir, config.keepLastN, scheduledPrefix(params.envelope));

      const updated: BackupScheduleConfigDto = {
        ...config,
        targetDir,
        lastRunAt: nowIso,
        lastStatus: 'success',
        lastError: '',
        lastBackupPath: backup.filePath,
      };

      sqlite.transaction(() => {
        sqlite
          .prepare(
            `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
             VALUES (?, ?, 0, ?, ?)`,
          )
          .run(BACKUP_SCHEDULE_SETTINGS_KEY, JSON.stringify(updated), params.userId, nowIso);

        if (prunedFiles.length > 0) {
          this.audit.append(sqlite, {
            userId: params.userId,
            action: 'backup.scheduled_rotated',
            entityType: 'backups',
            entityId: backup.id,
            summary: {
              keptLastN: config.keepLastN,
              removedCount: prunedFiles.length,
            },
          });
        }
      })();

      return {
        executed: true,
        backup,
        prunedFiles,
      };
    } catch (err) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : 'Falha ao gravar backup automático na pasta configurada.';

      const failedConfig: BackupScheduleConfigDto = {
        ...config,
        targetDir,
        lastRunAt: nowIso,
        lastStatus: 'failed',
        lastError: errorMsg,
      };

      sqlite.transaction(() => {
        sqlite
          .prepare(
            `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
             VALUES (?, ?, 0, ?, ?)`,
          )
          .run(BACKUP_SCHEDULE_SETTINGS_KEY, JSON.stringify(failedConfig), params.userId, nowIso);

        this.audit.append(sqlite, {
          userId: params.userId,
          action: 'backup.scheduled_failed',
          entityType: 'backups',
          entityId: BACKUP_SCHEDULE_SETTINGS_KEY,
          summary: {
            targetFolder: path.basename(targetDir) || 'backups',
            error: errorMsg,
          },
        });
      })();

      return {
        executed: false,
        backup: null,
        prunedFiles: [],
        error: errorMsg,
      };
    }
  }
}
