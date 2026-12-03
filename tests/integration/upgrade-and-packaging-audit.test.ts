import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openEncryptedDatabase } from '@database/connection';
import { PHASE1_MIGRATIONS, runDatabaseMigrations } from '@database/migrations';
import { runDatabaseSeeds } from '@database/seed';
import { NAVIGATION_MODULES } from '@shared/navigation';
import { AuditService } from '@services/auditService';
import { ClientsService } from '@modules/clientsService';
import { VaultService } from '@services/vaultService';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // fallback silencioso no Windows
      }
    }
  }
});

function walkCodeFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkCodeFiles(full));
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Fase 9 — Preservação de Dados em Upgrade (Teste #27) e Auditoria Independente', () => {
  it('preserva clientes, arquivos do cofre e cria backup pré-migração ao atualizar banco v0.5 (0001..0005) para v1.0 (0001..0008)', () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-upgrade-'));
    tempDirs.push(baseDir);

    const dbPath = path.join(baseDir, 'db', 'jurisflow.db');
    const vaultRoot = path.join(baseDir, 'data');
    const dek = Buffer.alloc(32, 0x42);
    const audit = new AuditService();
    const clientsService = new ClientsService(audit);
    const vaultService = new VaultService();

    // 1. Simular instalação antiga na Fase 5 (apenas migrations 0001..0005)
    const oldMigrations = PHASE1_MIGRATIONS.filter((m) => Number(m.version) <= 5);
    let conn = openEncryptedDatabase(dbPath, dek);
    try {
      const firstRun = runDatabaseMigrations(conn.sqlite, dbPath, oldMigrations);
      expect(firstRun.appliedVersions).toEqual(['0001', '0002', '0003', '0004', '0005']);

      runDatabaseSeeds(conn.sqlite, ['previdenciario']);

      const userId = 'usr-upgrade-admin';
      const roleRow = conn.sqlite
        .prepare("SELECT id FROM roles WHERE code = 'admin'")
        .get() as { id: string };
      conn.sqlite
        .prepare(
          `INSERT INTO users (
            id, role_id, username, full_name, oab_number, oab_uf, email,
            password_hash, password_salt, wrapped_dek, recovery_wrapped_dek,
            is_active, created_at, updated_at
          ) VALUES (?, ?, 'admin', 'Admin Upgrade', '11111', 'MA', '', 'h', 's', 'w', 'r', 1, '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')`,
        )
        .run(userId, roleRow.id);

      clientsService.create(conn.sqlite, userId, {
        personType: 'PF',
        fullName: 'Antônio Duailibe',
        socialName: '',
        cpfCnpj: '11144477735',
        rg: '',
        rgIssuer: '',
        birthDate: null,
        nationality: 'Brasileira',
        maritalStatus: '',
        profession: '',
        address: '',
        cep: '',
        legalRepresentative: '',
        leadSource: 'Upgrade',
        firstAttendanceAt: null,
        status: 'active',
        notes: 'Preservar após update',
        contacts: [],
      });

      // Gravar arquivo original cifrado no cofre
      vaultService.storeOriginal(
        vaultRoot,
        dek,
        Buffer.from('Documento original protegido no upgrade'),
        'doc-upgrade-1',
        'ab1234567890',
      );
    } finally {
      conn.close();
    }

    // 2. Simular atualização para v1.0.0 aplicando migrations pendentes (0006, 0007, 0008)
    conn = openEncryptedDatabase(dbPath, dek);
    try {
      const upgradeRun = runDatabaseMigrations(conn.sqlite, dbPath, PHASE1_MIGRATIONS);
      expect(upgradeRun.appliedVersions).toEqual(['0006', '0007', '0008', '0009', '0010', '0011', '0012', '0013', '0014', '0015', '0016']);
      expect(upgradeRun.preMigrationBackupPath).toBeTruthy();
      expect(fs.existsSync(upgradeRun.preMigrationBackupPath!)).toBe(true);

      // Re-executar seed idempotente (14 modelos + 3 automações locais)
      runDatabaseSeeds(conn.sqlite, ['previdenciario']);

      const preservedClient = conn.sqlite
        .prepare("SELECT full_name, notes FROM clients WHERE full_name = 'Antônio Duailibe'")
        .get() as { full_name: string; notes: string } | undefined;
      expect(preservedClient?.notes).toBe('Preservar após update');

      // Cofre intacto e decifrável após upgrade
      const decryptedDoc = vaultService.readDecrypted(
        vaultRoot,
        dek,
        'vault/originals/ab/doc-upgrade-1.enc',
      );
      expect(decryptedDoc.toString('utf8')).toBe('Documento original protegido no upgrade');

      // Tabelas das Fases 6, 7 e 8 presentes
      const docTplCount = (
        conn.sqlite.prepare('SELECT COUNT(*) AS total FROM document_templates').get() as {
          total: number;
        }
      ).total;
      const autoCount = (
        conn.sqlite.prepare('SELECT COUNT(*) AS total FROM automations').get() as { total: number }
      ).total;
      expect(docTplCount).toBeGreaterThanOrEqual(56);
      expect(autoCount).toBeGreaterThanOrEqual(3);
      const lhCount = (
        conn.sqlite.prepare('SELECT COUNT(*) AS total FROM letterhead_templates').get() as { total: number }
      ).total;
      const kitCount = (
        conn.sqlite.prepare('SELECT COUNT(*) AS total FROM document_kits').get() as { total: number }
      ).total;
      expect(lhCount).toBeGreaterThanOrEqual(12);
      expect(kitCount).toBeGreaterThanOrEqual(3);

      const aiTable = conn.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ai_requests'")
        .get() as { name: string } | undefined;
      expect(aiTable?.name).toBe('ai_requests');
      const timeTable = conn.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='time_entries'")
        .get() as { name: string } | undefined;
      expect(timeTable?.name).toBe('time_entries');
      expect(audit.verifyChain(conn.sqlite).valid).toBe(true);
    } finally {
      conn.close();
    }
  });

  it('audita configurações de segurança Electron, ausência de primitivas XSS/eval, 24 módulos prontos e empacotamento NSIS', () => {
    // 1. 100% dos 24 módulos da navegação marcados como prontos
    expect(NAVIGATION_MODULES).toHaveLength(25);
    expect(NAVIGATION_MODULES.every((m) => m.isReady)).toBe(true);

    // 2. Hardening Electron no Main Process
    const mainSrc = fs.readFileSync(path.resolve('src/main/index.ts'), 'utf8');
    expect(mainSrc).toContain('contextIsolation: true');
    expect(mainSrc).toContain('nodeIntegration: false');
    expect(mainSrc).toContain('sandbox: true');
    expect(mainSrc).toContain('webSecurity: true');
    expect(mainSrc).toContain('allowRunningInsecureContent: false');

    // 3. Varredura estática contra eval / new Function / dangerouslySetInnerHTML e ausência de Modo Demonstração
    const srcFiles = walkCodeFiles(path.resolve('src'));
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `${file} não deve usar eval(`).not.toMatch(/\beval\s*\(/);
      expect(content, `${file} não deve usar new Function`).not.toMatch(/\bnew\s+Function\s*\(/);
      expect(content, `${file} não deve usar dangerouslySetInnerHTML`).not.toContain(
        'dangerouslySetInnerHTML',
      );
      expect(content, `${file} não deve conter Modo Demonstração em produção`).not.toContain(
        'demoModeService',
      );
      expect(content, `${file} não deve expor DEMO_LOAD em produção`).not.toContain('DEMO_LOAD');
      expect(content, `${file} não deve conter demo_mode_manifest em produção`).not.toContain(
        'demo_mode_manifest',
      );
    }

    // 4. Configuração electron-builder.yml preservando dados na desinstalação + ícone ICO válido
    const builderYml = fs.readFileSync(path.resolve('electron-builder.yml'), 'utf8');
    expect(builderYml).toContain('deleteAppDataOnUninstall: false');
    expect(builderYml).toContain('oneClick: false');
    expect(builderYml).toContain('perMachine: false');
    expect(builderYml).toContain('better-sqlite3-multiple-ciphers');
    expect(builderYml).toContain('out/personal/main/ocr.worker.js');

    const icoPath = path.resolve('resources/icons/jurisflow.ico');
    expect(fs.existsSync(icoPath)).toBe(true);
    const icoHeader = fs.readFileSync(icoPath).subarray(0, 4);
    expect(icoHeader.equals(Buffer.from([0x00, 0x00, 0x01, 0x00]))).toBe(true);
  });
});
