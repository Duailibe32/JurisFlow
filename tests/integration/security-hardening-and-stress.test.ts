import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCsvBuffer } from '@core/finance/calculations';
import { buildXlsxBuffer, parseXlsxRows } from '@core/spreadsheets/xlsxLite';
import type { DatabaseConnection } from '@database/connection';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { DashboardService } from '@modules/dashboardService';
import { DatajudService } from '@modules/datajudService';
import { DeadlinesService } from '@modules/deadlinesService';
import { KanbanService } from '@modules/kanbanService';
import { ProcessesService } from '@modules/processesService';
import { SearchService } from '@modules/searchService';
import { TasksService } from '@modules/tasksService';
import { sanitizeAuditSummary } from '@security/audit';
import { generateRecoveryKey } from '@security/crypto';
import { assertSafeExportPath } from '@security/pathGuard';
import { hasPermission } from '@security/rbac';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BackupService } from '@services/backupService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { DiagnosticLogger } from '@services/diagnosticLogger';
import { OfficeService } from '@services/officeService';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  vi.useRealTimers();
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // ignora erro ao encerrar handle no Windows
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // tolera handle residual no Windows
      }
    }
  }
});

function setupHardeningWorkspace(prefix: string) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(baseDir);

  const configDir = path.join(baseDir, 'cfg');
  const vaultRoot = path.join(baseDir, 'data');
  const backupRoot = path.join(baseDir, 'backups');
  const configStore = new BootstrapConfigStore(configDir);
  const session = new SessionManager();
  const audit = new AuditService();
  let conn: DatabaseConnection | null = null;

  const dpapiStore = new Map<string, string>();
  const authService = new AuthService({
    configStore,
    session,
    audit,
    dpapi: {
      isAvailable: () => true,
      encrypt: (buf: Buffer) => {
        const cipher = Buffer.from(buf).toString('base64');
        dpapiStore.set('dpapi', cipher);
        return cipher;
      },
      decrypt: (cipher: string) => Buffer.from(cipher, 'base64'),
    },
    defaultVaultRootPath: vaultRoot,
    defaultBackupRootPath: backupRoot,
    appVersion: '1.2.0-test',
    getConnection: () => conn,
    setConnection: (c) => {
      conn = c;
    },
  });

  cleanups.push(() => authService.lock());

  const recoveryKey = generateRecoveryKey();
  const masterPassword = 'Master#Hardening2026!';
  authService.completeOnboarding({
    lawyerName: 'Dra. Helena Sintética',
    oabNumber: '54321',
    oabUf: 'SP',
    officeName: 'Sintético Advocacia v1.2',
    cpfCnpj: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    docHeaderText: '',
    docFooterText: '',
    timezone: 'America/Sao_Paulo',
    clientCodeFormat: 'CLI-0001',
    vaultRootPath: vaultRoot,
    backupRootPath: backupRoot,
    allowCloudSyncOverride: false,
    activeAreaCodes: ['civel', 'previdenciario'],
    masterPassword,
    enableDpapiQuickUnlock: true,
    recoveryKey,
    recoveryKeyConfirmed: true,
    theme: 'system',
    inactivityMinutes: 15,
  });

  return {
    baseDir,
    configStore,
    session,
    audit,
    authService,
    masterPassword,
    recoveryKey,
    vaultRoot,
    backupRoot,
    getConn: () => conn!,
  };
}

describe('Final Release — Segurança Endurecida e Estresse com 1.000+ Registros', () => {
  it('aplica bloqueio por força bruta, protege DPAPI multiusuário, redige caminhos e permite troca de senha a não-admin', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));

    const env = setupHardeningWorkspace('jurisflow-sec-auth-');
    expect(hasPermission('secretary', 'settings:read')).toBe(true);

    // 1. Cria usuária secretária -> DPAPI deve ser desabilitado automaticamente
    const secretary = env.authService.createTeamUser({
      username: 'sec.maria',
      fullName: 'Maria Secretária Sintética',
      roleCode: 'secretary',
      oabDisplay: '',
      email: 'sec@exemplo.invalid',
      password: 'Secretaria#2026!',
    });
    expect(secretary.roleCode).toBe('secretary');
    expect(env.configStore.getConfig().dpapiEnabled).toBe(false);

    // 2. Ao bloquear, getStatus() deve redigir caminhos do sistema e DPAPI deve falhar
    env.authService.lock();
    const lockedStatus = env.authService.getStatus();
    expect(lockedStatus.initialized).toBe(true);
    expect(lockedStatus.unlocked).toBe(false);
    expect(lockedStatus.vaultRootPath).toBeNull();
    expect(lockedStatus.backupRootPath).toBeNull();
    expect(() => env.authService.unlockWithDpapi()).toThrow(/Desbloqueio rápido Windows|multiusuário/i);

    // 3. Força bruta em loginWithPassword (3 erros -> bloqueio 15s -> 5 erros -> bloqueio 300s)
    for (let i = 0; i < 3; i += 1) {
      expect(() => env.authService.loginWithPassword('SenhaErrada#1', 'admin')).toThrow();
    }
    expect(() => env.authService.loginWithPassword(env.masterPassword, 'admin')).toThrow(/bloquead|aguarde/i);

    vi.advanceTimersByTime(16_000);
    // Ainda bloqueia após mais duas falhas até atingir 5 erros
    expect(() => env.authService.loginWithPassword('SenhaErrada#4', 'admin')).toThrow();
    expect(() => env.authService.loginWithPassword('SenhaErrada#5', 'admin')).toThrow();
    expect(() => env.authService.loginWithPassword(env.masterPassword, 'admin')).toThrow(/bloquead|aguarde/i);

    vi.advanceTimersByTime(301_000);
    // Secretária faz login e troca a própria senha
    const secLogin = env.authService.loginWithPassword('Secretaria#2026!', 'sec.maria');
    expect(secLogin.unlocked).toBe(true);
    expect(secLogin.currentUser?.roleCode).toBe('secretary');

    env.authService.changePassword({
      currentPassword: 'Secretaria#2026!',
      newPassword: 'Secretaria#Nova2026!',
    });
    env.authService.lock();
    const secRelogin = env.authService.loginWithPassword('Secretaria#Nova2026!', 'sec.maria');
    expect(secRelogin.unlocked).toBe(true);
    env.authService.lock();

    // 4. Força bruta também em recoverWithOfflineKey
    for (let i = 0; i < 3; i += 1) {
      expect(() =>
        env.authService.recoverWithOfflineKey({
          recoveryKey: 'JF-0000-0000-0000-0000-0000',
          newPassword: 'NovaMaster#2026!',
        }),
      ).toThrow();
    }
    expect(() =>
      env.authService.recoverWithOfflineKey({
        recoveryKey: env.recoveryKey,
        newPassword: 'NovaMaster#2026!',
      }),
    ).toThrow(/bloquead|aguarde/i);

    vi.advanceTimersByTime(16_000);
    const recovered = env.authService.recoverWithOfflineKey({
      recoveryKey: env.recoveryKey,
      newPassword: 'NovaMaster#2026!',
    });
    expect(recovered.unlocked).toBe(true);
  });

  it('neutraliza CSV/XLSX formula injection, bloqueia caminhos inseguros e cifra segredos em repouso', () => {
    const env = setupHardeningWorkspace('jurisflow-sec-data-');
    const sqlite = env.getConn().sqlite;
    const dek = env.session.getDekCopy()!;
    const userId = env.session.getUser()!.id;

    try {
      // 1. Neutralização de fórmula em CSV e XLSX mantendo número negativo válido
      const csvText = buildCsvBuffer(
        ['Cliente', 'Saldo', 'Formula'],
        [
          ['=CMD|"/C calc"!A0', '-150.25', '+1+1'],
          ['@SUM(1,2)', '-2+3', '\t=IMPORTXML("x","y")'],
        ],
      ).toString('utf8');
      expect(csvText).toContain("'=CMD");
      expect(csvText).toContain("'+1+1");
      expect(csvText).toContain("'@SUM(1,2)");
      expect(csvText).toContain("'-2+3");
      expect(csvText).toContain("'\t=IMPORTXML");
      expect(csvText).toContain(';-150.25;');

      const xlsxBuf = buildXlsxBuffer('Relatorio', ['Coluna', 'Valor'], [['=HYPERLINK("http://x")', '-99.90']]);
      const parsed = parseXlsxRows(xlsxBuf);
      expect(parsed.rows[0]?.['Coluna']).toBe("'=HYPERLINK(\"http://x\")");
      expect(parsed.rows[0]?.['Valor']).toBe('-99.90');

      // 2. assertSafeExportPath contra UNC, diretório interno protegido e extensões executáveis
      expect(() =>
        assertSafeExportPath('\\\\servidor-remoto\\compartilhado\\dossie.pdf', [env.vaultRoot]),
      ).toThrow(/UNC/i);
      expect(() =>
        assertSafeExportPath(path.join(env.vaultRoot, 'sub', 'dossie.pdf'), [env.vaultRoot]),
      ).toThrow(/protegid/i);
      expect(() =>
        assertSafeExportPath(path.join(env.baseDir, 'export', 'script.ps1'), [env.vaultRoot]),
      ).toThrow(/extensão|executável/i);
      const okPath = assertSafeExportPath(path.join(env.baseDir, 'export', 'dossie.pdf'), [
        env.vaultRoot,
      ]);
      expect(okPath.endsWith('dossie.pdf')).toBe(true);

      // 3. Sanitização de CNPJ, Bearer/ApiKey na auditoria e no DiagnosticLogger
      const sanitized = JSON.parse(
        sanitizeAuditSummary({
          cnpj: '12.345.678/0001-95',
          header: 'Bearer abcdef1234567890',
          customApiKey: 'segredo-ultra-sigiloso',
          tokenAlt: 'ApiKey xyz-secret-999',
        }),
      ) as Record<string, string>;
      expect(sanitized['cnpj']).not.toContain('12.345.678/0001-95');
      expect(sanitized['header']).not.toContain('abcdef1234567890');
      expect(sanitized['customApiKey']).toBe('[REDACTED]');
      expect(sanitized['tokenAlt']).not.toContain('xyz-secret-999');

      const logDir = path.join(env.baseDir, 'logs');
      const logger = new DiagnosticLogger(logDir, '1.2.0');
      logger.info('teste.sanitizacao', {
        doc: '12.345.678/0001-95',
        auth: 'Bearer token_secreto_12345',
      });
      const logContent = fs.readFileSync(logger.getLogFilePath(), 'utf8');
      expect(logContent).not.toContain('12.345.678/0001-95');
      expect(logContent).not.toContain('token_secreto_12345');

      // 4. DataJud customApiKey cifrada com AES-256-GCM (enc:v1:) e is_sensitive = 1
      const datajud = new DatajudService(new ProcessesService(env.audit), env.audit);
      datajud.saveConfig(
        sqlite,
        userId,
        { enabled: true, customApiKey: 'cJKey_Exemplo_Sintetico_123' },
        dek,
      );
      const rawSetting = sqlite
        .prepare("SELECT value_json, is_sensitive FROM app_settings WHERE key = 'datajud_config'")
        .get() as { value_json: string; is_sensitive: number };
      expect(rawSetting.is_sensitive).toBe(1);
      expect(rawSetting.value_json).toContain('enc:v1:');
      expect(rawSetting.value_json).not.toContain('cJKey_Exemplo_Sintetico_123');
      const cfgDto = datajud.getConfig(sqlite, dek);
      expect(cfgDto.usingCustomKey).toBe(true);
      expect(cfgDto.apiKeyHint).toBeTruthy();
      expect(cfgDto.apiKeyHint).not.toContain('cJKey_Exemplo_Sintetico_123');
    } finally {
      dek.fill(0);
    }
  });

  it('suporta 1.000 clientes, 1.000 casos e 2.000 prazos/tarefas com baixa latência, FTS5 e backup restaurável', () => {
    const env = setupHardeningWorkspace('jurisflow-stress-');
    const sqlite = env.getConn().sqlite;
    const dek = env.session.getDekCopy()!;
    const userId = env.session.getUser()!.id;

    try {
      const officeService = new OfficeService(env.configStore, env.audit);
      const clientsService = new ClientsService(env.audit);
      const casesService = new CasesService(env.audit);
      const deadlinesService = new DeadlinesService(env.audit);
      const tasksService = new TasksService(env.audit);
      const kanbanService = new KanbanService(env.audit);
      const dashboardService = new DashboardService(tasksService, kanbanService);
      const searchService = new SearchService();
      const backupService = new BackupService(env.audit);

      const area = officeService.listLegalAreas(sqlite)[0]!;
      const tSeedStart = performance.now();

      const clientIds: string[] = [];
      const caseIds: string[] = [];
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);

      // Inserção transacional com serviços reais para stress realista (1.000 clientes, 1.000 casos, 1.000 tarefas, 1.000 prazos)
      sqlite.transaction(() => {
        for (let i = 1; i <= 1000; i += 1) {
          const client = clientsService.create(sqlite, userId, {
            personType: 'PF',
            fullName: `Cliente Sintetico ${String(i).padStart(4, '0')}`,
            socialName: '',
            cpfCnpj: '',
            rg: '',
            rgIssuer: '',
            birthDate: null,
            nationality: 'Brasileira',
            maritalStatus: '',
            profession: '',
            address: '',
            cep: '',
            legalRepresentative: '',
            leadSource: 'Sintetico',
            firstAttendanceAt: null,
            status: 'active',
            notes: '',
            contacts: [],
          });
          clientIds.push(client.id);

          const createdCase = casesService.create(sqlite, userId, {
            clientId: client.id,
            legalAreaId: area.id,
            title: `Caso Sintetico ${String(i).padStart(4, '0')}`,
            demandType: 'Cível',
            factsSummary: 'Demanda sintética para teste de carga e indexação.',
            clientGoal: '',
            preliminaryBasis: '',
            existingEvidence: '',
            missingEvidence: '',
            strategy: '',
            risks: '',
            estimatedValueCents: 100_000 + i * 100,
            stage: i % 2 === 0 ? 'filed' : 'new_attendance',
            priority: i % 5 === 0 ? 'high' : 'medium',
            nextAction: 'Revisar movimentação',
            parties: [],
            createKanbanCard: false,
          });
          caseIds.push(createdCase.caseItem.id);
        }

        const insertTask = sqlite.prepare(
          `INSERT INTO tasks (
            id, client_id, case_id, process_id, card_id, assigned_user_id,
            title, description, priority, status, due_at, completed_at, created_at, updated_at
          ) VALUES (?, ?, ?, NULL, NULL, ?, ?, '', ?, 'todo', ?, NULL, ?, ?)`,
        );
        const insertDeadline = sqlite.prepare(
          `INSERT INTO deadlines (
            id, process_id, case_id, client_id, title, deadline_type, initial_event_date,
            info_source, publication_date, service_date, counting_regime, amount, unit,
            court_calendar_id, calculated_due_at, confirmed_due_at, is_preliminary,
            confirmed_by_user_id, confirmed_at, priority, responsible_user_id,
            status, fulfillment_document_id, notes, created_at, updated_at
          ) VALUES (?, NULL, ?, ?, ?, 'Manifestação', ?, 'DJE Sintético', NULL, NULL,
            'cpc_dias_uteis', 5, 'days', 'cal-br-nacional-base',
            ?, ?, 0, ?, ?, 'medium', ?, 'active', NULL, '', ?, ?)`,
        );

        for (let i = 0; i < 1000; i += 1) {
          const cid = clientIds[i]!;
          const caseId = caseIds[i]!;
          insertTask.run(
            crypto.randomUUID(),
            cid,
            caseId,
            userId,
            `Tarefa Sintética ${i + 1}`,
            i % 4 === 0 ? 'high' : 'medium',
            todayIso,
            nowIso,
            nowIso,
          );
          insertDeadline.run(
            crypto.randomUUID(),
            caseId,
            cid,
            `Prazo Sintético ${i + 1}`,
            todayIso,
            todayIso,
            todayIso,
            userId,
            nowIso,
            userId,
            nowIso,
            nowIso,
          );
        }
      })();

      const seedMs = Math.round(performance.now() - tSeedStart);

      // 1. Latência Dashboard e Meu Dia com 4.000 registros ativos
      const tDash = performance.now();
      const dash = dashboardService.getDashboardSummary(sqlite, userId);
      const dashMs = Math.round(performance.now() - tDash);
      expect(dash.activeClients).toBe(1000);
      expect(dash.activeCases).toBe(1000);
      expect(dash.deadlinesToday).toBe(1000);

      const tMyDay = performance.now();
      const myDay = dashboardService.getMyDaySummary(sqlite, userId);
      const myDayMs = Math.round(performance.now() - tMyDay);
      expect(myDay.todayTasks.length).toBe(1000);
      expect(myDay.todayDeadlines.length).toBe(1000);

      // Confirmar um prazo via DeadlinesService real para garantir integridade da tabela
      const extraDl = deadlinesService.createDeadline(sqlite, userId, {
        title: 'Prazo Final Stress',
        deadlineType: 'Petição',
        processId: null,
        caseId: caseIds[0]!,
        clientId: clientIds[0]!,
        initialEventDate: '2026-12-02',
        infoSource: 'Teste',
        publicationDate: null,
        serviceDate: null,
        countingRegime: 'cpc_dias_uteis',
        amount: 5,
        unit: 'days',
        courtCalendarId: 'cal-br-nacional-base',
        priority: 'high',
        notes: '',
      });
      expect(extraDl.id).toBeTruthy();

      // 2. Reindexação e busca FTS5 com 1.000+ itens
      const tIndex = performance.now();
      const totalIndexed = searchService.rebuildIndex(sqlite);
      const indexMs = Math.round(performance.now() - tIndex);
      expect(totalIndexed).toBeGreaterThanOrEqual(2000);

      const tSearch = performance.now();
      const searchHits = searchService.search(sqlite, 'admin', { query: 'Sintetico 0500' });
      const searchMs = Math.round(performance.now() - tSearch);
      expect(searchHits.length).toBeGreaterThan(0);

      // 3. Integridade do SQLCipher e trilha audit_logs
      const integrity = sqlite.pragma('integrity_check') as Array<{ integrity_check: string }>;
      expect(integrity[0]?.integrity_check).toBe('ok');
      const chain = env.audit.verifyChain(sqlite);
      expect(chain.valid).toBe(true);
      expect(chain.checkedCount).toBeGreaterThanOrEqual(2000);

      // 4. Backup + Restauração completa do banco com 4.000+ registros
      const envelope = env.configStore.getVaultEnvelope(env.vaultRoot)!;
      const tBackup = performance.now();
      const backup = backupService.createBackup(sqlite, dek, {
        vaultRootPath: env.vaultRoot,
        targetDir: env.backupRoot,
        userId,
        appVersion: '1.2.0',
        envelope,
        backupKind: 'manual',
      });
      const backupMs = Math.round(performance.now() - tBackup);

      const restoreDir = path.join(env.baseDir, 'restored-stress');
      const tRestore = performance.now();
      const restored = backupService.restoreBackupToDirectory({
        backupFilePath: backup.filePath,
        targetVaultRootPath: restoreDir,
        masterPassword: env.masterPassword,
      });
      const restoreMs = Math.round(performance.now() - tRestore);
      expect(restored.auditChainValid).toBe(true);
      expect(restored.fileCount).toBeGreaterThanOrEqual(1);

      console.info(
        `[STRESS BENCHMARK] seed=${seedMs}ms | dashboard=${dashMs}ms | myDay=${myDayMs}ms | ftsIndex=${indexMs}ms | ftsSearch=${searchMs}ms | backup=${backupMs}ms | restore=${restoreMs}ms | totalAudit=${chain.checkedCount}`,
      );

      expect(dashMs).toBeLessThan(2000);
      expect(myDayMs).toBeLessThan(2000);
      expect(searchMs).toBeLessThan(1000);
    } finally {
      dek.fill(0);
    }
  }, 45_000);
});
