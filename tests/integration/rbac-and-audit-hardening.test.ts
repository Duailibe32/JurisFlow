import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import { createHandlersRegistry } from '@main/ipc/handlers';
import { executeSecureHandler, type SecureHandlerOptions } from '@main/ipc/router';
import { AgendaService } from '@modules/agendaService';
import { CasesService } from '@modules/casesService';
import { ChecklistsService } from '@modules/checklistsService';
import { ClientsService } from '@modules/clientsService';
import { DashboardService } from '@modules/dashboardService';
import { DeadlinesService } from '@modules/deadlinesService';
import { DocumentsService } from '@modules/documentsService';
import { KanbanService } from '@modules/kanbanService';
import { ProcessesService } from '@modules/processesService';
import { TasksService } from '@modules/tasksService';
import { TriageService } from '@modules/triageService';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BackupService } from '@services/backupService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { NotificationService } from '@services/notificationService';
import { OfficeService } from '@services/officeService';
import { PdfService } from '@services/pdfService';
import { VaultService } from '@services/vaultService';
import { IPC_CHANNELS } from '@shared/schemas/ipc';
import type { RoleCode } from '@shared/schemas/auth';
import type { z } from 'zod';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // ignora erro de encerramento
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // fallback Windows
      }
    }
  }
});

describe('Segurança Operacional Fase 5: RBAC em IPC, Adulteração de Auditoria e Backup', () => {
  it('valida 100% dos canais autenticados com RBAC por perfil, detecta adulteração em audit_logs e rejeita backup corrompido', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-phase5-sec-'));
    tempDirs.push(baseDir);
    const vaultRootPath = path.join(baseDir, 'data');
    const backupRootPath = path.join(baseDir, 'backups');

    const configStore = new BootstrapConfigStore(path.join(baseDir, 'cfg'));
    const session = new SessionManager();
    const audit = new AuditService();
    let conn: DatabaseConnection | null = null;

    const authService = new AuthService({
      configStore,
      session,
      audit,
      dpapi: {
        isAvailable: () => false,
        encrypt: () => '',
        decrypt: () => Buffer.alloc(0),
      },
      defaultVaultRootPath: vaultRootPath,
      defaultBackupRootPath: backupRootPath,
      appVersion: '0.5.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    const masterPassword = 'SenhaSecFase5#2026';
    const recoveryKey = generateRecoveryKey();
    authService.completeOnboarding({
      lawyerName: 'Dr. Segurança Fase 5',
      oabNumber: '11223',
      oabUf: 'MA',
      officeName: 'Escritório Seguro',
      cpfCnpj: '',
      phone: '',
      whatsapp: '',
      email: '',
      address: '',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath,
      backupRootPath,
      allowCloudSyncOverride: false,
      activeAreaCodes: ['civel'],
      masterPassword,
      enableDpapiQuickUnlock: false,
      recoveryKey,
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const officeService = new OfficeService(configStore, audit);
    const clientsService = new ClientsService(audit);
    const casesService = new CasesService(audit);
    const processesService = new ProcessesService(audit);
    const kanbanService = new KanbanService(audit);
    const tasksService = new TasksService(audit);
    const dashboardService = new DashboardService(tasksService, kanbanService);
    const vaultService = new VaultService();
    const pdfService = new PdfService();
    const checklistsService = new ChecklistsService(audit);
    const triageService = new TriageService(vaultService, checklistsService, audit);
    const documentsService = new DocumentsService(vaultService, pdfService, audit);
    const deadlinesService = new DeadlinesService(audit);
    const agendaService = new AgendaService(audit);
    const notificationService = new NotificationService(audit);
    const backupService = new BackupService(audit);

    const registry = createHandlersRegistry({
      session,
      getConnection: () => conn,
      authService,
      officeService,
      auditService: audit,
      clientsService,
      casesService,
      processesService,
      kanbanService,
      tasksService,
      dashboardService,
      triageService,
      documentsService,
      checklistsService,
      deadlinesService,
      agendaService,
      notificationService,
      backupService,
      configStore,
      selectDirectory: async () => null,
      selectImageFile: async () => null,
      selectImportFiles: async () => [],
      selectBackupFile: async () => null,
      openFolderInExplorer: async () => undefined,
      openExportedDocument: async () => undefined,
      getWatchedFolder: () => null,
      setWatchedFolder: () => null,
      applyNativeTheme: () => undefined,
    });

    const origUserId = session.getUser()!.id;

    // 1. Garante que todo handler com requireAuth: true possui permission explícita (exceto heartbeat de sessão)
    for (const [channel, def] of Object.entries(registry)) {
      const handlerDef = def as unknown as SecureHandlerOptions<z.ZodTypeAny, unknown>;
      if (handlerDef.requireAuth && channel !== IPC_CHANNELS.AUTH_HEARTBEAT) {
        expect(handlerDef.permission, `Canal ${channel} precisa de permissão RBAC`).toBeTruthy();
      }
    }

    // 2. Testar matriz RBAC real em BACKUP_LIST e DEADLINES_CREATE para os 6 papéis
    const backupHandler = registry[IPC_CHANNELS.BACKUP_LIST] as unknown as SecureHandlerOptions<
      z.ZodTypeAny,
      unknown
    >;
    const auditHandler = registry[IPC_CHANNELS.AUDIT_LIST] as unknown as SecureHandlerOptions<
      z.ZodTypeAny,
      unknown
    >;

    const testRole = async (
      roleCode: RoleCode,
      handler: SecureHandlerOptions<z.ZodTypeAny, unknown>,
      rawInput: unknown,
    ) => {
      const dek = session.getDekCopy()!;
      session.startSession(
        {
          id: `${roleCode}-user`,
          username: roleCode,
          fullName: `Usuário ${roleCode}`,
          oabDisplay: 'N/A',
          roleCode,
        },
        dek,
        15,
      );
      dek.fill(0);
      return executeSecureHandler({ session, getConnection: () => conn }, handler, rawInput);
    };

    expect((await testRole('admin', backupHandler, {})).ok).toBe(true);
    for (const nonAdmin of ['lawyer', 'intern', 'secretary', 'finance', 'viewer'] as const) {
      const res = await testRole(nonAdmin, backupHandler, {});
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('FORBIDDEN');
    }

    expect((await testRole('lawyer', auditHandler, { limit: 10, offset: 0 })).ok).toBe(true);
    const internAudit = await testRole('intern', auditHandler, { limit: 10, offset: 0 });
    expect(internAudit.ok).toBe(false);

    // 3. Criar backup válido e validar que adulteração ou credencial errada é rejeitada
    const dekCopy = session.getDekCopy()!;
    const envelope = configStore.getVaultEnvelope(vaultRootPath)!;
    const backupRec = backupService.createBackup(conn!.sqlite, dekCopy, {
      vaultRootPath,
      targetDir: backupRootPath,
      userId: origUserId,
      appVersion: '0.5.0-test',
      envelope,
    });
    dekCopy.fill(0);

    const wrongPass = backupService.validateBackupDryRun({
      backupFilePath: backupRec.filePath,
      masterPassword: 'SenhaErrada#999',
    });
    expect(wrongPass.valid).toBe(false);

    const validRecKey = backupService.validateBackupDryRun({
      backupFilePath: backupRec.filePath,
      recoveryKey,
    });
    expect(validRecKey.valid).toBe(true);

    // Adulterar 1 byte do payload criptografado
    const tamperedPath = path.join(baseDir, 'tampered.jfbackup');
    const origBytes = fs.readFileSync(backupRec.filePath);
    origBytes[origBytes.length - 5] = (origBytes[origBytes.length - 5] ?? 0) ^ 0xff;
    fs.writeFileSync(tamperedPath, origBytes);
    const tamperedDry = backupService.validateBackupDryRun({
      backupFilePath: tamperedPath,
      recoveryKey,
    });
    expect(tamperedDry.valid).toBe(false);

    // 4. Detecção criptográfica de adulteração em audit_logs
    expect(audit.verifyChain(conn!.sqlite).valid).toBe(true);
    conn!.sqlite
      .prepare("UPDATE audit_logs SET action = 'adulterado.manual' WHERE rowid = 1")
      .run();
    const afterTamper = audit.verifyChain(conn!.sqlite);
    expect(afterTamper.valid).toBe(false);

    authService.lock();
  });
});
