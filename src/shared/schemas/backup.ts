import { z } from 'zod';

export const createBackupSchema = z.object({
  targetDir: z.string().min(1).optional(),
  backupKind: z.enum(['manual', 'scheduled', 'pre_migration', 'pre_import']).default('manual'),
});

export const validateBackupSchema = z.object({
  backupFilePath: z.string().min(1, 'Selecione o arquivo de backup (.jfbackup).'),
  credentialMode: z.enum(['session', 'password', 'recovery_key']).default('session'),
  secret: z.string().optional(),
});

export const restoreBackupSchema = z.object({
  backupFilePath: z.string().min(1, 'Selecione o arquivo de backup (.jfbackup).'),
  targetVaultRootPath: z.string().min(1, 'Selecione a pasta de destino limpa para restauração.'),
  credentialMode: z.enum(['session', 'password', 'recovery_key']).default('session'),
  secret: z.string().optional(),
  allowNonEmptyTarget: z.boolean().default(false),
});

export interface BackupRecordDto {
  id: string;
  backupKind: string;
  filePath: string;
  byteSize: number;
  manifestSha256: string;
  isEncrypted: boolean;
  integrityVerifiedAt: string | null;
  status: string;
  errorMessage: string;
  createdAt: string;
}

export interface BackupDryRunResultDto {
  valid: boolean;
  backupFilePath: string;
  createdAt: string;
  appVersion: string;
  schemaVersion: string;
  backupKind: string;
  fileCount: number;
  vaultFilesCount: number;
  hasDatabase: boolean;
  totalPlainBytes: number;
  manifestSha256: string;
  errors: string[];
  warnings: string[];
}

export interface BackupRestoreResultDto {
  restoredPath: string;
  fileCount: number;
  auditChainValid: boolean;
  auditCheckedCount: number;
  manifestSha256: string;
}
