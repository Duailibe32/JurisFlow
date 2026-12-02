import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { openEncryptedDatabase, type DatabaseConnection } from '@database/connection';
import { runDatabaseMigrations } from '@database/migrations';
import { legalAreas } from '@database/schema';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { OfficeService } from '@services/officeService';

const tempDirs: string[] = [];

function makeTempEnv() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-test-'));
  tempDirs.push(baseDir);

  const configDir = path.join(baseDir, 'config');
  const vaultRoot = path.join(baseDir, 'data');
  const backupRoot = path.join(baseDir, 'backups');

  const configStore = new BootstrapConfigStore(configDir);
  const session = new SessionManager();
  const audit = new AuditService();
  let activeConn: DatabaseConnection | null = null;

  const dpapiMockStorage = new Map<string, string>();

  const authService = new AuthService({
    configStore,
    session,
    audit,
    dpapi: {
      isAvailable: () => true,
      encrypt: (buf: Buffer) => {
        const token = Buffer.from(buf).toString('base64');
        dpapiMockStorage.set('dpapi', token);
        return token;
      },
      decrypt: (cipher: string) => Buffer.from(cipher, 'base64'),
    },
    defaultVaultRootPath: vaultRoot,
    defaultBackupRootPath: backupRoot,
    appVersion: '0.1.0-test',
    getConnection: () => activeConn,
    setConnection: (conn) => {
      activeConn = conn;
    },
  });

  const officeService = new OfficeService(configStore, audit);

  return {
    baseDir,
    vaultRoot,
    backupRoot,
    session,
    audit,
    authService,
    officeService,
    getConn: () => activeConn,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Integração: Banco Criptografado, Onboarding, Auth e Auditoria', () => {
  it('executa onboarding, persiste dados após fechar/reabrir e valida SQLCipher contra chave errada', () => {
    const env = makeTempEnv();
    const recoveryKey = generateRecoveryKey();

    const status = env.authService.completeOnboarding({
      lawyerName: 'Dr. Marcos Sintético',
      oabNumber: '99887',
      oabUf: 'MA',
      officeName: 'Escritório Modelo Sintético',
      cpfCnpj: '',
      phone: '(98) 3200-0000',
      whatsapp: '(98) 99100-0000',
      email: 'contato@sintetico.test',
      address: 'Av. Teste, 100',
      docHeaderText: 'Cabeçalho Teste',
      docFooterText: 'Rodapé Teste',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath: env.vaultRoot,
      backupRootPath: env.backupRoot,
      allowCloudSyncOverride: false,
      activeAreaCodes: ['previdenciario', 'consumidor'],
      masterPassword: 'SenhaMestre#2026',
      enableDpapiQuickUnlock: true,
      recoveryKey,
      recoveryKeyConfirmed: true,
      theme: 'dark',
      inactivityMinutes: 10,
    });

    expect(status.initialized).toBe(true);
    expect(status.unlocked).toBe(true);

    const conn = env.getConn()!;
    const drizzleAreas = conn.db.select().from(legalAreas).all();
    expect(drizzleAreas.length).toBeGreaterThanOrEqual(10);

    const areas = env.officeService.listLegalAreas(conn.sqlite);
    const activeAreas = areas.filter((a) => a.isActive).map((a) => a.code);
    expect(activeAreas).toEqual(['previdenciario', 'consumidor']);

    // Verificar que o arquivo SQLite em disco realmente está criptografado (não contém cabeçalho plaintext)
    const dbPath = path.join(env.vaultRoot, 'db', 'jurisflow.db');
    const rawHeader = fs.readFileSync(dbPath).subarray(0, 16).toString('utf8');
    expect(rawHeader).not.toContain('SQLite format 3');

    // Tentar abrir com DEK incorreta deve falhar
    expect(conn.sqlite.pragma('cipher', { simple: true })).toBe('sqlcipher');
    const wrongDek = Buffer.alloc(32, 0xaa);
    expect(() => openEncryptedDatabase(dbPath, wrongDek)).toThrow();

    // Bloquear e reabrir com senha correta
    const lockedStatus = env.authService.lock('manual');
    expect(lockedStatus.unlocked).toBe(false);
    expect(env.getConn()).toBeNull();

    // Login com senha errada falha
    expect(() => env.authService.loginWithPassword('SenhaErrada')).toThrow();

    // Login com senha correta reabre e preserva dados
    const reopened = env.authService.loginWithPassword('SenhaMestre#2026');
    expect(reopened.unlocked).toBe(true);
    const office = env.officeService.getOfficeSettings(env.getConn()!.sqlite);
    expect(office.officeName).toBe('Escritório Modelo Sintético');

    // Recuperação via Kit Offline redefine senha com sucesso
    env.authService.lock('manual');
    const recovered = env.authService.recoverWithOfflineKey({
      recoveryKey,
      newPassword: 'NovaSenhaRecuperada#2026',
    });
    expect(recovered.unlocked).toBe(true);

    env.authService.lock('manual');
    expect(() => env.authService.loginWithPassword('SenhaMestre#2026')).toThrow();
    expect(env.authService.loginWithPassword('NovaSenhaRecuperada#2026').unlocked).toBe(true);

    // Verificar cadeia de auditoria e detectar adulteração
    const activeSqlite = env.getConn()!.sqlite;
    const verification = env.audit.verifyChain(activeSqlite);
    expect(verification.valid).toBe(true);
    expect(verification.checkedCount).toBeGreaterThanOrEqual(4);

    // Simular adulteração de registro no audit_logs
    activeSqlite.prepare('UPDATE audit_logs SET action = ? WHERE rowid = 1').run('tampered.action');
    const tamperedVerification = env.audit.verifyChain(activeSqlite);
    expect(tamperedVerification.valid).toBe(false);

    env.authService.lock('manual');
  });

  it('cria backup pré-migração ao aplicar nova migration em banco existente', () => {
    const env = makeTempEnv();
    const recoveryKey = generateRecoveryKey();

    env.authService.completeOnboarding({
      lawyerName: 'Dra. Helena Teste',
      oabNumber: '11223',
      oabUf: 'SP',
      officeName: 'Advocacia Teste',
      cpfCnpj: '',
      phone: '',
      whatsapp: '',
      email: '',
      address: '',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath: env.vaultRoot,
      backupRootPath: env.backupRoot,
      allowCloudSyncOverride: false,
      activeAreaCodes: ['civel'],
      masterPassword: 'SenhaSegura#2026',
      enableDpapiQuickUnlock: false,
      recoveryKey,
      recoveryKeyConfirmed: true,
      theme: 'light',
      inactivityMinutes: 15,
    });

    const conn = env.getConn()!;
    const dbPath = path.join(env.vaultRoot, 'db', 'jurisflow.db');

    const migrationResult = runDatabaseMigrations(conn.sqlite, dbPath, [
      {
        version: '9999',
        name: 'test_extra_table',
        sql: 'CREATE TABLE IF NOT EXISTS _test_extra (id TEXT PRIMARY KEY);',
      },
    ]);

    expect(migrationResult.appliedVersions).toEqual(['9999']);
    expect(migrationResult.preMigrationBackupPath).not.toBeNull();
    expect(fs.existsSync(migrationResult.preMigrationBackupPath!)).toBe(true);

    env.authService.lock('manual');
  });
});
