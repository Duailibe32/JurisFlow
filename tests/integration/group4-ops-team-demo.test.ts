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
import { DemoModeService } from '@modules/demoModeService';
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

describe('Grupo 4 — Integração: Backup Agendado/Rotação, Modo Demonstração e Gestão de Usuários RBAC', () => {
  it('executa backup agendado com rotação N=2, carrega/limpa Modo Demo preservando cliente real e autentica membro RBAC', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-group4-'));
    tempDirs.push(baseDir);
    const vaultRootPath = path.join(baseDir, 'data');
    const backupRootPath = path.join(baseDir, 'backups');
    const scheduledDir = path.join(baseDir, 'scheduled-hd');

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
      appVersion: '1.1.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    const masterPassword = 'SenhaTitular#Grupo4';
    const recoveryKey = generateRecoveryKey();
    authService.completeOnboarding({
      lawyerName: 'Dr. Titular Grupo 4',
      oabNumber: '44556',
      oabUf: 'MA',
      officeName: 'Escritório Grupo 4',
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
      activeAreaCodes: ['civel', 'previdenciario', 'trabalhista'],
      masterPassword,
      enableDpapiQuickUnlock: false,
      recoveryKey,
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const clientsService = new ClientsService(audit);
    const backupService = new BackupService(audit);
    const demoModeService = new DemoModeService(audit);

    const adminId = session.getUser()!.id;

    // 1. Backup Agendado com Rotação (keepLastN = 2 em 3 execuções)
    const savedSched = backupService.saveScheduleConfig(
      conn!.sqlite,
      adminId,
      {
        enabled: true,
        frequency: 'daily',
        targetDir: scheduledDir,
        keepLastN: 2,
      },
      backupRootPath,
    );
    expect(savedSched.keepLastN).toBe(2);

    const dekCopy = session.getDekCopy()!;
    const envelope = configStore.getVaultEnvelope(vaultRootPath)!;
    for (let i = 0; i < 3; i += 1) {
      const res = backupService.runScheduledBackup(conn!.sqlite, dekCopy, {
        vaultRootPath,
        defaultBackupRootPath: backupRootPath,
        userId: adminId,
        appVersion: '1.1.0-test',
        envelope,
        force: true,
      });
      expect(res.executed).toBe(true);
      expect(res.backup).toBeTruthy();
    }
    dekCopy.fill(0);

    const remainingAuto = fs
      .readdirSync(scheduledDir)
      .filter((f) => f.startsWith('jurisflow-auto-') && f.endsWith('.jfbackup'));
    expect(remainingAuto).toHaveLength(2);
    const dryRun = backupService.validateBackupDryRun({
      backupFilePath: path.join(scheduledDir, remainingAuto[0]!),
      recoveryKey,
    });
    expect(dryRun.valid).toBe(true);

    // 2. Modo Demonstração Sintético (1 Clique) — preserva dados reais existentes
    const realClient = clientsService.create(conn!.sqlite, adminId, {
      personType: 'PF',
      fullName: 'Cliente Real Preservado',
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
      leadSource: 'Indicação',
      firstAttendanceAt: null,
      status: 'active',
      notes: 'Dado real antes do demo',
      contacts: [],
    });

    const loadedDemo = demoModeService.loadSyntheticDemo(conn!.sqlite, adminId);
    expect(loadedDemo.active).toBe(true);
    expect(loadedDemo.counts.clients).toBe(3);
    expect(loadedDemo.counts.cases).toBe(3);
    expect(loadedDemo.counts.processes).toBe(2);

    const afterLoadClients = clientsService.list(conn!.sqlite, { search: '', status: 'all' });
    expect(afterLoadClients).toHaveLength(4);

    const clearedDemo = demoModeService.clearSyntheticDemo(conn!.sqlite, adminId);
    expect(clearedDemo.active).toBe(false);

    const afterClearClients = clientsService.list(conn!.sqlite, { search: '', status: 'all' });
    expect(afterClearClients).toHaveLength(1);
    expect(afterClearClients[0]!.id).toBe(realClient.id);
    expect(afterClearClients[0]!.fullName).toBe('Cliente Real Preservado');

    // 3. Gestão Visual de Usuários RBAC + Multi-login no mesmo cofre SQLCipher
    const secretaryPass = 'Secretaria#2026!';
    const createdSecretary = authService.createTeamUser({
      username: 'secretaria.maria',
      fullName: 'Maria Secretária',
      oabDisplay: '',
      email: 'maria@escritorio.exemplo.invalid',
      roleCode: 'secretary',
      password: secretaryPass,
    });
    expect(createdSecretary.roleCode).toBe('secretary');
    expect(authService.getStatus().availableUsers).toHaveLength(2);

    // Bloqueia e autentica como Secretária
    authService.lock('manual');
    const secStatus = authService.loginWithPassword(secretaryPass, 'secretaria.maria');
    expect(secStatus.unlocked).toBe(true);
    expect(secStatus.currentUser?.roleCode).toBe('secretary');
    expect(secStatus.currentUser?.fullName).toBe('Maria Secretária');

    const officeService = new OfficeService(configStore, audit);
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
      demoModeService,
      configStore,
      selectDirectory: async () => null,
      selectImageFile: async () => null,
      selectImportFiles: async () => [],
      selectBackupFile: async () => null,
      openFolderInExplorer: async () => undefined,
      getWatchedFolder: () => null,
      setWatchedFolder: () => null,
      applyNativeTheme: () => undefined,
    });

    const usersListHandler = registry[IPC_CHANNELS.USERS_LIST] as unknown as SecureHandlerOptions<
      z.ZodTypeAny,
      unknown
    >;
    const clientsListHandler = registry[
      IPC_CHANNELS.CLIENTS_LIST
    ] as unknown as SecureHandlerOptions<z.ZodTypeAny, unknown>;

    // Secretária NÃO tem 'security:manage', mas TEM 'clients:read'
    const forbiddenRes = await executeSecureHandler(
      { session, getConnection: () => conn },
      usersListHandler,
      {},
    );
    expect(forbiddenRes.ok).toBe(false);
    if (!forbiddenRes.ok) {
      expect(forbiddenRes.error.code).toBe('FORBIDDEN');
    }

    const allowedRes = await executeSecureHandler(
      { session, getConnection: () => conn },
      clientsListHandler,
      {},
    );
    expect(allowedRes.ok).toBe(true);

    // Admin reassume e redefine senha + verifica integridade da cadeia de auditoria
    authService.lock('manual');
    const adminStatus = authService.loginWithPassword(masterPassword, 'titular');
    expect(adminStatus.currentUser?.roleCode).toBe('admin');

    authService.resetTeamUserPassword({
      userId: createdSecretary.id,
      newPassword: 'NovaSenhaSec#2026!',
    });

    authService.lock('manual');
    const reAuthSec = authService.loginWithPassword('NovaSenhaSec#2026!', 'secretaria.maria');
    expect(reAuthSec.unlocked).toBe(true);

    expect(audit.verifyChain(conn!.sqlite).valid).toBe(true);
  });
});
