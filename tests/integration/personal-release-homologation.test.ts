import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { PDFDocument, rgb } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { DatabaseConnection } from '@database/connection';
import { createHandlersRegistry } from '@main/ipc/handlers';
import { executeSecureHandler } from '@main/ipc/router';
import { AgendaService } from '@modules/agendaService';
import { AiAssistantService } from '@modules/aiAssistantService';
import { CasesService } from '@modules/casesService';
import { ChecklistsService } from '@modules/checklistsService';
import { ClientsService } from '@modules/clientsService';
import { DashboardService } from '@modules/dashboardService';
import { DatajudService } from '@modules/datajudService';
import { DeadlinesService } from '@modules/deadlinesService';
import { DocumentsService } from '@modules/documentsService';
import { FinanceService } from '@modules/financeService';
import { KanbanService } from '@modules/kanbanService';
import { ProcessesService } from '@modules/processesService';
import { SearchService } from '@modules/searchService';
import { TasksService } from '@modules/tasksService';
import { TemplatesService } from '@modules/templatesService';
import { TriageService } from '@modules/triageService';
import {
  encryptBuffer,
  generateRecoveryKey,
  sha256Hex,
} from '@security/crypto';
import { hasPermission } from '@security/rbac';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BackupService } from '@services/backupService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { NotificationService } from '@services/notificationService';
import { OfficeService } from '@services/officeService';
import { PdfService } from '@services/pdfService';
import { VaultService } from '@services/vaultService';
import type { RoleCode } from '@shared/schemas/auth';
import { IPC_CHANNELS } from '@shared/schemas/ipc';
import type { DashboardSummaryDto, MyDaySummaryDto } from '@shared/schemas/kanban';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // tolera handle em fechamento no Windows
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // tolera lock residual no Windows
      }
    }
  }
});

function createIsolatedEnv(prefix: string, dpapiAvailable = false) {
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
      isAvailable: () => dpapiAvailable,
      encrypt: (buf: Buffer) => {
        const cipher = Buffer.from(buf).toString('base64');
        dpapiStore.set('dpapi', cipher);
        return cipher;
      },
      decrypt: (cipher: string) => Buffer.from(cipher, 'base64'),
    },
    defaultVaultRootPath: vaultRoot,
    defaultBackupRootPath: backupRoot,
    appVersion: '1.3.0-homolog',
    getConnection: () => conn,
    setConnection: (c) => {
      conn = c;
    },
  });

  cleanups.push(() => authService.lock());

  const masterPassword = 'Homolog#Master2026!';
  const recoveryKey = generateRecoveryKey();
  authService.completeOnboarding({
    lawyerName: 'Dr. Marcos Homologação',
    oabNumber: '22334',
    oabUf: 'MA',
    officeName: 'Homologação Pessoal Advocacia',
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
    enableDpapiQuickUnlock: false,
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
    vaultRoot,
    backupRoot,
    masterPassword,
    recoveryKey,
    getConn: () => conn!,
  };
}

async function createSyntheticPdfBuffer(text: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText(text, { x: 60, y: 760, size: 12, color: rgb(0.1, 0.1, 0.1) });
  return Buffer.from(await doc.save());
}

async function createSyntheticDocxBuffer(text: string): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [new Paragraph({ children: [new TextRun({ text })] })],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

describe('Homologação Final Uso Pessoal (v1.3.0) — Fluxos Jurídicos, Segurança, N09 e Recuperação', () => {
  it('Documentos (N01, N03, N05, N07, N08, REV-04, REV-05, A08): homônimos separados, bloqueio cruzado, template SHA-256, ZIP e recuperação', async () => {
    const env = createIsolatedEnv('jf-homolog-docs-');
    const sqlite = env.getConn().sqlite;
    const dek = env.session.getDekCopy()!;
    const userId = env.session.getUser()!.id;

    try {
      const office = new OfficeService(env.configStore, env.audit);
      const clients = new ClientsService(env.audit);
      const cases = new CasesService(env.audit);
      const vault = new VaultService();
      const pdf = new PdfService();
      const checklists = new ChecklistsService(env.audit);
      const docs = new DocumentsService(vault, pdf, env.audit);
      const triage = new TriageService(vault, checklists, env.audit);
      const templates = new TemplatesService(vault, env.audit);

      const area = office.listLegalAreas(sqlite)[0]!;

      // 1. Dois clientes homônimos ("João Silva") com casos distintos
      const joao1 = clients.create(sqlite, userId, {
        personType: 'PF',
        fullName: 'João Silva',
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
        leadSource: '',
        firstAttendanceAt: null,
        status: 'active',
        notes: 'Homônimo 1',
        contacts: [],
      });
      const joao2 = clients.create(sqlite, userId, {
        personType: 'PF',
        fullName: 'João Silva',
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
        leadSource: '',
        firstAttendanceAt: null,
        status: 'active',
        notes: 'Homônimo 2',
        contacts: [],
      });

      const case1 = cases.create(sqlite, userId, {
        clientId: joao1.id,
        legalAreaId: area.id,
        title: 'Ação Homônimo 1',
        demandType: 'Cível',
        factsSummary: '',
        clientGoal: '',
        preliminaryBasis: '',
        existingEvidence: '',
        missingEvidence: '',
        strategy: '',
        risks: '',
        estimatedValueCents: 100_000,
        stage: 'new_attendance',
        priority: 'medium',
        nextAction: '',
        parties: [],
        createKanbanCard: false,
      }).caseItem;

      const case2 = cases.create(sqlite, userId, {
        clientId: joao2.id,
        legalAreaId: area.id,
        title: 'Ação Homônimo 2',
        demandType: 'Cível',
        factsSummary: '',
        clientGoal: '',
        preliminaryBasis: '',
        existingEvidence: '',
        missingEvidence: '',
        strategy: '',
        risks: '',
        estimatedValueCents: 200_000,
        stage: 'new_attendance',
        priority: 'medium',
        nextAction: '',
        parties: [],
        createKanbanCard: false,
      }).caseItem;

      // Importação de PDFs sintéticos para ambos os homônimos
      const srcDir = path.join(env.baseDir, 'imports');
      fs.mkdirSync(srcDir, { recursive: true });
      const pdf1Path = path.join(srcDir, 'procuracao_joao1.pdf');
      const pdf2Path = path.join(srcDir, 'comprovante_joao2.pdf');
      const pdf1Bytes = await createSyntheticPdfBuffer('Procuracao Joao Silva 01 CPF sigiloso 111.444.777-35');
      const pdf2Bytes = await createSyntheticPdfBuffer('Comprovante de Residencia Joao Silva 02');
      fs.writeFileSync(pdf1Path, pdf1Bytes);
      fs.writeFileSync(pdf2Path, pdf2Bytes);

      const batch1 = await triage.importPaths(sqlite, dek, env.vaultRoot, userId, {
        paths: [pdf1Path],
        sourceType: 'drag_drop',
      });
      const batch2 = await triage.importPaths(sqlite, dek, env.vaultRoot, userId, {
        paths: [pdf2Path],
        sourceType: 'drag_drop',
      });
      expect(batch1.processedFiles).toBe(1);
      expect(batch2.processedFiles).toBe(1);

      const queue = triage.listReviewQueue(sqlite, 'pending');
      const rq1 = queue.find((q) => q.originalFilename === 'procuracao_joao1.pdf')!;
      const rq2 = queue.find((q) => q.originalFilename === 'comprovante_joao2.pdf')!;

      // N01: Bloqueia associação de documento do cliente 1 em caso do cliente 2
      expect(() =>
        triage.approveReviewItem(sqlite, userId, {
          reviewId: rq1.reviewId,
          docTypeCode: 'procuracao',
          clientId: joao1.id,
          caseId: case2.id,
          legalAreaId: area.id,
          subfolderCode: '02',
          standardizedName: '01_Procuracao_J1.pdf',
          processId: null,
        }),
      ).toThrow(/cliente/i);

      triage.approveReviewItem(sqlite, userId, {
        reviewId: rq1.reviewId,
        docTypeCode: 'procuracao',
        clientId: joao1.id,
        caseId: case1.id,
        legalAreaId: area.id,
        subfolderCode: '02',
        standardizedName: '01_Procuracao_J1.pdf',
        processId: null,
      });
      triage.approveReviewItem(sqlite, userId, {
        reviewId: rq2.reviewId,
        docTypeCode: 'comprovante_residencia',
        clientId: joao2.id,
        caseId: case2.id,
        legalAreaId: area.id,
        subfolderCode: '01',
        standardizedName: '01_Comprovante_J2.pdf',
        processId: null,
      });

      // REV-04: Reaprovar em lote itens já aprovados não duplica efeitos
      const batchAgain = triage.batchApproveLowRisk(sqlite, userId, [rq1.reviewId, rq2.reviewId]);
      expect(batchAgain.approvedCount).toBe(0);

      // N03: Exportação de pastas separa os homônimos pelo identificador do cliente
      const exportDir = path.join(env.baseDir, 'export-homonimos');
      const expRes = docs.exportFolderStructure(sqlite, dek, env.vaultRoot, userId, {
        targetDir: exportDir,
      });
      expect(expRes.files.length).toBe(2);
      expect(expRes.files.some((p) => p.includes(joao1.id))).toBe(true);
      expect(expRes.files.some((p) => p.includes(joao2.id))).toBe(true);

      // Originais permanecem preservados nos locais importados
      expect(fs.readFileSync(pdf1Path).equals(pdf1Bytes)).toBe(true);
      expect(fs.readFileSync(pdf2Path).equals(pdf2Bytes)).toBe(true);

      // N01: Dossiê rejeita mistura entre documentos de clientes distintos
      await expect(
        docs.buildDossier(sqlite, dek, env.vaultRoot, userId, {
          documentIds: [rq1.documentId, rq2.documentId],
          title: 'Dossie_Incompativel',
          preset: 'merged_pdf',
          clientId: joao1.id,
          caseId: case1.id,
          includeCover: false,
          includeIndex: false,
          includePageNumbers: false,
          maxVolumeSizeMb: null,
          saveToCaseVault: false,
          exportTargetDir: null,
        }),
      ).rejects.toThrow(/cliente|caso/i);

      // N07: Tarja de sigilo exige página válida e gera versão rasterizada verificada
      await expect(
        docs.applyVerifiedRedaction(sqlite, dek, env.vaultRoot, userId, {
          documentId: rq1.documentId,
          redactions: [{ page: 5, xRatio: 0.1, yRatio: 0.1, widthRatio: 0.2, heightRatio: 0.1 }],
          outputName: 'Tarja_Invalida',
        }),
      ).rejects.toThrow();

      const redacted = await docs.applyVerifiedRedaction(sqlite, dek, env.vaultRoot, userId, {
        documentId: rq1.documentId,
        redactions: [{ page: 1, xRatio: 0.05, yRatio: 0.05, widthRatio: 0.8, heightRatio: 0.12 }],
        outputName: 'Procuracao_Tarjada',
      });
      expect(redacted.newDocumentId).toBeTruthy();

      // REV-05 / N08: Dossiê + falha dirigida ao gravar ZIP não emite falso evento zip_exported
      const fakeFileAsDir = path.join(env.baseDir, 'not-a-dir');
      fs.writeFileSync(fakeFileAsDir, 'occupied');
      await expect(
        docs.buildDossier(sqlite, dek, env.vaultRoot, userId, {
          documentIds: [rq1.documentId],
          title: 'Dossie_Zip_Fail',
          preset: 'zip_package',
          clientId: joao1.id,
          caseId: case1.id,
          includeCover: false,
          includeIndex: false,
          includePageNumbers: false,
          maxVolumeSizeMb: null,
          saveToCaseVault: true,
          exportTargetDir: fakeFileAsDir,
        }),
      ).rejects.toThrow();
      const zipAuditCount = (
        sqlite
          .prepare("SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'pdf.dossier_zip_exported'")
          .get() as { total: number }
      ).total;
      expect(zipAuditCount).toBe(0);

      // N05: Modelo DOCX no cofre valida hash SHA-256 na leitura
      const docxPath = path.join(srcDir, 'modelo_homolog.docx');
      fs.writeFileSync(docxPath, await createSyntheticDocxBuffer('Prezado(a) {{cliente.nome}}'));
      const tpl = await templates.importDocxTemplate(sqlite, env.vaultRoot, dek, userId, {
        filePath: docxPath,
        name: 'Modelo Homologação SHA',
        category: 'peticao',
        legalAreaCode: area.code,
      });
      const rawTplRow = sqlite
        .prepare('SELECT source_vault_path FROM document_templates WHERE id = ?')
        .get(tpl.id) as { source_vault_path: string };
      const absTplEnc = path.join(env.vaultRoot, rawTplRow.source_vault_path);
      const tamperedEnc = encryptBuffer(await createSyntheticDocxBuffer('CONTEUDO ADULTERADO'), dek);
      fs.writeFileSync(absTplEnc, tamperedEnc);
      await expect(
        templates.generateDocument(sqlite, env.vaultRoot, dek, userId, {
          templateId: tpl.id,
          clientId: joao1.id,
          caseId: case1.id,
          outputFormat: 'docx',
        }),
      ).rejects.toThrow(/não corresponde|cofre|adulter/i);

      // A08: Lote de importação em andamento é marcado como interrupted ao recuperar após reinício
      sqlite
        .prepare(
          `INSERT INTO import_batches (id, source_type, total_files, processed_files, pending_review_files, failed_files, status, started_by, started_at)
           VALUES ('batch-interrompido', 'drag_drop', 3, 1, 0, 0, 'running', ?, ?)`,
        )
        .run(userId, new Date().toISOString());
      expect(triage.recoverInterruptedBatches(sqlite)).toBe(1);
      const recRow = sqlite
        .prepare("SELECT status FROM import_batches WHERE id = 'batch-interrompido'")
        .get() as { status: string };
      expect(recRow.status).toBe('interrupted');
    } finally {
      dek.fill(0);
    }
  });

  it('Prazos e Notificações (A01, A02, A03, A04, A12, NOT-01, REV-06): cálculo, jurisdição, reabertura explícita e recuperação', () => {
    const env = createIsolatedEnv('jf-homolog-deadlines-');
    const sqlite = env.getConn().sqlite;
    const adminUserId = env.session.getUser()!.id;

    const office = new OfficeService(env.configStore, env.audit);
    const clients = new ClientsService(env.audit);
    const cases = new CasesService(env.audit);
    const deadlines = new DeadlinesService(env.audit);
    const notifications = new NotificationService(env.audit);
    const kanban = new KanbanService(env.audit);
    const tasks = new TasksService(env.audit);
    const dashboard = new DashboardService(tasks, kanban);

    const area = office.listLegalAreas(sqlite)[0]!;
    const client = clients.create(sqlite, adminUserId, {
      personType: 'PF',
      fullName: 'Maria Prazos Sintética',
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
      leadSource: '',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [],
    });
    const legalCase = cases.create(sqlite, adminUserId, {
      clientId: client.id,
      legalAreaId: area.id,
      title: 'Caso Controle de Prazos',
      demandType: 'Cível',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 100_000,
      stage: 'filed',
      priority: 'high',
      nextAction: '',
      parties: [],
      createKanbanCard: true,
    }).caseItem;

    // A12: Feriado estadual cadastrado em outro calendário NÃO deve afetar o calendário nacional
    const otherCal = deadlines.createCalendar(sqlite, adminUserId, {
      courtCode: 'TJXX-LOCAL',
      name: 'Calendário Local Isolado',
      uf: 'XX',
      year: 2026,
      sourceName: 'Sintético',
      sourceUrl: '',
      versionTag: '2026.1',
      isVerified: true,
    });
    deadlines.createHoliday(sqlite, adminUserId, {
      courtCalendarId: otherCal.id,
      holidayDate: '2026-12-08',
      scope: 'state',
      uf: 'XX',
      city: '',
      name: 'Feriado Exclusivo XX',
      suspendsDeadline: true,
      sourceReference: 'Lei XX',
    });

    const dl = deadlines.createDeadline(sqlite, adminUserId, {
      title: 'Contestar Demanda',
      deadlineType: 'Contestação',
      processId: null,
      caseId: legalCase.id,
      clientId: client.id,
      initialEventDate: '2026-12-07',
      initialEventTime: '14:00',
      infoSource: 'DJEN',
      publicationDate: '2026-12-07',
      serviceDate: null,
      countingRegime: 'cpc_dias_uteis',
      amount: 1,
      unit: 'days',
      courtCalendarId: 'cal-br-nacional-base',
      priority: 'urgent',
      notes: '',
    });
    expect(dl.isPreliminary).toBe(true);
    expect(dl.calculatedDueAt).toBe('2026-12-08');

    // A01 + A03: Confirmação com hora civil efetiva
    const confirmed = deadlines.confirmDeadline(sqlite, adminUserId, {
      deadlineId: dl.id,
      confirmedDueAt: '2026-12-08T15:00',
      notes: 'Confirmado para 15h',
    });
    expect(confirmed.status).toBe('active');
    expect(confirmed.isPreliminary).toBe(false);

    // A03: Prazo concluído não pode ser reconfirmado diretamente, mas pode ser reaberto explicitamente com auditoria
    const completed = deadlines.completeDeadline(sqlite, adminUserId, {
      deadlineId: dl.id,
      fulfillmentDocumentId: null,
      notes: 'Protocolado inicialmente',
    });
    expect(completed.status).toBe('completed');
    expect(() =>
      deadlines.confirmDeadline(sqlite, adminUserId, {
        deadlineId: dl.id,
        confirmedDueAt: '2026-12-09',
      }),
    ).toThrow(/concluído|cancelado/i);

    const reopened = deadlines.reopenDeadline(sqlite, adminUserId, {
      deadlineId: dl.id,
      reason: 'Protocolo recusado por erro de anexo, reabrindo prazo para retificação.',
    });
    expect(reopened.status).toBe('pending_confirmation');
    expect(reopened.isPreliminary).toBe(true);

    const reconfirmedFuture = deadlines.confirmDeadline(sqlite, adminUserId, {
      deadlineId: dl.id,
      confirmedDueAt: '2026-12-03T10:00',
    });
    expect(reconfirmedFuture.status).toBe('active');
    expect(reconfirmedFuture.isPreliminary).toBe(false);

    // NOT-01: Se toast Windows falhar ou estiver indisponível, registro persiste como in_app e recoveredAfterRestart=true
    const generatedFail = notifications.processDueReminders(sqlite, adminUserId, {
      now: new Date('2026-12-03T16:00:00Z'),
      isStartupRecovery: true,
      dispatchNativeToast: () => {
        throw new Error('Toast Windows indisponível');
      },
    });
    expect(generatedFail.length).toBeGreaterThanOrEqual(1);
    const persistedNotifs = notifications.listNotifications(sqlite, adminUserId, true);
    expect(persistedNotifs.length).toBeGreaterThanOrEqual(1);
    expect(persistedNotifs[0]!.recoveredAfterRestart).toBe(true);
    expect(persistedNotifs[0]!.deliveryChannel).toBe('in_app');

    // A04: Outro usuário da equipe NÃO recebe lembrete de prazo pertencente ao admin
    const sec = env.authService.createTeamUser({
      username: 'sec.prazos',
      fullName: 'Secretária Prazos',
      roleCode: 'secretary',
      oabDisplay: '',
      email: '',
      password: 'SecPrazos#2026!',
    });
    const secAlerts = notifications.processDueReminders(sqlite, sec.id, {
      now: new Date('2026-12-03T16:00:00Z'),
    });
    expect(secAlerts.length).toBe(0);

    // REV-06: Meu Dia retorna metadados de cartões Kanban sem zerar contadores
    sqlite
      .prepare("UPDATE cards SET due_date = '2026-12-03' WHERE case_id = ?")
      .run(legalCase.id);
    const myDay = dashboard.getMyDaySummary(sqlite, adminUserId);
    expect(myDay.upcomingCards.length).toBeGreaterThanOrEqual(1);
    expect(myDay.upcomingCards[0]?.dueDate).toBe('2026-12-03');
  });

  it('Financeiro (REV-03, A05, A06, A07): parcelamento, parcial, quitação, cancelamento, idempotência e Dashboard', async () => {
    const env = createIsolatedEnv('jf-homolog-fin-');
    const sqlite = env.getConn().sqlite;
    const dek = env.session.getDekCopy()!;
    const userId = env.session.getUser()!.id;

    try {
      const office = new OfficeService(env.configStore, env.audit);
      const clients = new ClientsService(env.audit);
      const finance = new FinanceService(new VaultService(), env.audit);
      const dashboard = new DashboardService(new TasksService(env.audit), new KanbanService(env.audit));

      expect(office.listLegalAreas(sqlite).length).toBeGreaterThan(0);
      const client = clients.create(sqlite, userId, {
        personType: 'PF',
        fullName: 'Carlos Financeiro Sintético',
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
        leadSource: '',
        firstAttendanceAt: null,
        status: 'active',
        notes: '',
        contacts: [],
      });

      const contract = finance.createContract(sqlite, userId, {
        clientId: client.id,
        title: 'Contrato Honorários Homologação',
        feeType: 'contractual',
        ownershipType: 'office',
        totalAmountCents: 200_000,
        installmentsCount: 2,
        firstDueDate: '2026-12-10',
      });
      const inst1 = contract.installments[0]!;

      // Pagamento parcial (40.000) + replay idempotente com mesmo requestId (REV-03)
      const p1 = await finance.recordPayment(sqlite, env.vaultRoot, dek, userId, {
        requestId: 'req-parcial-1',
        installmentId: inst1.id,
        amountCents: 40_000,
        paidAt: '2026-12-02',
        paymentMethod: 'pix',
      });
      const p1Replay = await finance.recordPayment(sqlite, env.vaultRoot, dek, userId, {
        requestId: 'req-parcial-1',
        installmentId: inst1.id,
        amountCents: 40_000,
        paidAt: '2026-12-02',
        paymentMethod: 'pix',
      });
      expect(p1Replay.receiptNumber).toBe(p1.receiptNumber);

      // Concorrência / excesso acima do saldo restante da parcela é bloqueado (REV-03)
      await expect(
        finance.recordPayment(sqlite, env.vaultRoot, dek, userId, {
          requestId: 'req-excesso',
          installmentId: inst1.id,
          amountCents: 70_000,
          paidAt: '2026-12-02',
          paymentMethod: 'pix',
        }),
      ).rejects.toThrow();

      await finance.recordPayment(sqlite, env.vaultRoot, dek, userId, {
        requestId: 'req-quita-1',
        installmentId: inst1.id,
        amountCents: 60_000,
        paidAt: '2026-12-02',
        paymentMethod: 'transferencia',
      });

      // A07: Lançamento em aberto pode ser cancelado; lançamento quitado é recusado
      const openEntry = finance.createEntry(sqlite, userId, {
        clientId: client.id,
        entryKind: 'income',
        ownershipType: 'office',
        description: 'Honorário Avulso Aberto',
        amountCents: 50_000,
        dueDate: '2026-12-20',
      });
      expect(finance.cancelEntry(sqlite, userId, openEntry.id)).toBe(true);

      const paidEntry = finance.createEntry(sqlite, userId, {
        clientId: client.id,
        entryKind: 'income',
        ownershipType: 'office',
        description: 'Honorário Avulso Liquidado',
        amountCents: 30_000,
        dueDate: '2026-12-02',
      });
      await finance.recordPayment(sqlite, env.vaultRoot, dek, userId, {
        financialEntryId: paidEntry.id,
        amountCents: 30_000,
        paidAt: '2026-12-02',
        paymentMethod: 'dinheiro',
      });
      expect(() => finance.cancelEntry(sqlite, userId, paidEntry.id)).toThrow(/aberto/i);

      // A06: Conciliação exata entre FinanceSummary e DashboardSummary
      const finSummary = finance.getSummary(sqlite);
      const dashSummary = dashboard.getDashboardSummary(sqlite, userId);
      expect(dashSummary.feesReceivableCents).toBe(finSummary.office.receivableCents);
      expect(dashSummary.feesReceivedMonthCents).toBe(finSummary.office.receivedMonthCents);
      expect(dashSummary.officeExpensesMonthCents).toBe(finSummary.office.expensesMonthCents);
      expect(dashSummary.clientFundsBalanceCents).toBe(finSummary.clientFunds.balanceCents);
    } finally {
      dek.fill(0);
    }
  });

  it('N09, REV-01 (6 perfis), N11, SEC-06, N04, A09, A10 e REV-07: reconciliação envelope, RBAC 6 perfis, sessão e DataJud', async () => {
    const env = createIsolatedEnv('jf-homolog-sec-');
    const sqlite = env.getConn().sqlite;
    const dek = env.session.getDekCopy()!;
    const userId = env.session.getUser()!.id;

    try {
      // 0) REV-01: Matriz de filtragem de Dashboard e Meu Dia nos 6 perfis RBAC
      const vault = new VaultService();
      const pdf = new PdfService();
      const tasksService = new TasksService(env.audit);
      const kanbanService = new KanbanService(env.audit);
      const clients = new ClientsService(env.audit);
      const office = new OfficeService(env.configStore, env.audit);
      const registry = createHandlersRegistry({
        session: env.session,
        getConnection: () => env.getConn(),
        authService: env.authService,
        officeService: office,
        auditService: env.audit,
        clientsService: clients,
        casesService: new CasesService(env.audit),
        processesService: new ProcessesService(env.audit),
        kanbanService,
        tasksService,
        dashboardService: new DashboardService(tasksService, kanbanService),
        triageService: new TriageService(vault, new ChecklistsService(env.audit), env.audit),
        documentsService: new DocumentsService(vault, pdf, env.audit),
        checklistsService: new ChecklistsService(env.audit),
        deadlinesService: new DeadlinesService(env.audit),
        agendaService: new AgendaService(env.audit),
        notificationService: new NotificationService(env.audit),
        backupService: new BackupService(env.audit),
        configStore: env.configStore,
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

      const cli = clients.create(sqlite, userId, {
        personType: 'PF',
        fullName: 'Cliente Matriz RBAC',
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
        leadSource: '',
        firstAttendanceAt: null,
        status: 'active',
        notes: '',
        contacts: [],
      });
      new FinanceService(vault, env.audit).createEntry(sqlite, userId, {
        clientId: cli.id,
        entryKind: 'income',
        ownershipType: 'office',
        description: 'Honorário Visibilidade RBAC',
        amountCents: 90_000,
        dueDate: '2026-12-20',
      });

      const roles: RoleCode[] = ['admin', 'lawyer', 'intern', 'secretary', 'finance', 'viewer'];
      for (const role of roles) {
        env.authService.lock();
        if (role !== 'admin') {
          env.authService.loginWithPassword(env.masterPassword);
          env.authService.createTeamUser({
            username: `usr.${role}`,
            fullName: `Usuário ${role}`,
            roleCode: role,
            oabDisplay: '',
            email: '',
            password: 'Perfil#2026!',
          });
          env.authService.lock();
          env.authService.loginWithPassword('Perfil#2026!', `usr.${role}`);
        } else {
          env.authService.loginWithPassword(env.masterPassword);
        }

        const dashRes = await executeSecureHandler<z.ZodTypeAny, DashboardSummaryDto>(
          { session: env.session, getConnection: () => env.getConn() },
          registry[IPC_CHANNELS.DASHBOARD_SUMMARY],
          {},
        );
        expect(dashRes.ok).toBe(true);
        if (dashRes.ok) {
          expect(dashRes.data.feesReceivableCents).toBe(
            hasPermission(role, 'finance:read') ? 90_000 : 0,
          );
          if (hasPermission(role, 'audit:read')) {
            expect(dashRes.data.recentActivities.length).toBeGreaterThan(0);
          } else {
            expect(dashRes.data.recentActivities.length).toBe(0);
          }
        }

        const myDayRes = await executeSecureHandler<z.ZodTypeAny, MyDaySummaryDto>(
          { session: env.session, getConnection: () => env.getConn() },
          registry[IPC_CHANNELS.MY_DAY_SUMMARY],
          {},
        );
        expect(myDayRes.ok).toBe(true);
      }

      // Volta ao admin titular para testar N09, N11, IA e DataJud
      env.authService.lock();
      env.authService.loginWithPassword(env.masterPassword);

      // A) N09 Caso 1: Queda simulada APÓS commit SQLite e ANTES da troca do vault-envelope.json
      const oldEnvelope = env.configStore.getVaultEnvelope(env.vaultRoot)!;
      env.authService.changePassword({
        currentPassword: env.masterPassword,
        newPassword: 'SenhaPosQueda#2026!',
      });
      const committedNewEnvelope = env.configStore.getVaultEnvelope(env.vaultRoot)!;
      env.configStore.saveVaultEnvelope(env.vaultRoot, oldEnvelope);
      env.configStore.saveVaultEnvelopeJournal(env.vaultRoot, {
        version: 1,
        operation: 'auth.password_changed',
        startedAt: committedNewEnvelope.updatedAt,
        nextEnvelope: committedNewEnvelope,
      });
      env.authService.lock();

      expect(() => env.authService.loginWithPassword(env.masterPassword)).toThrow();
      const loginReconciled = env.authService.loginWithPassword('SenhaPosQueda#2026!');
      expect(loginReconciled.unlocked).toBe(true);
      expect(env.configStore.getVaultEnvelopeJournal(env.vaultRoot)).toBeNull();
      expect(env.configStore.getVaultEnvelope(env.vaultRoot)?.passwordHash).toBe(
        committedNewEnvelope.passwordHash,
      );
      const reconciledCount = (
        env
          .getConn()
          .sqlite.prepare("SELECT COUNT(*) AS total FROM audit_logs WHERE action = 'auth.envelope_reconciled'")
          .get() as { total: number }
      ).total;
      expect(reconciledCount).toBe(1);

      // B) N09 Caso 2: Queda simulada ANTES do commit SQLite (journal órfão)
      env.configStore.saveVaultEnvelopeJournal(env.vaultRoot, {
        version: 1,
        operation: 'auth.password_changed',
        startedAt: '2026-12-02T99:00:00Z',
        nextEnvelope: {
          ...committedNewEnvelope,
          passwordHash: 'hash-inexistente-nao-comitado',
          updatedAt: '2026-12-02T99:00:00Z',
        },
      });
      env.authService.lock();
      const cleanLogin = env.authService.loginWithPassword('SenhaPosQueda#2026!');
      expect(cleanLogin.unlocked).toBe(true);
      expect(env.configStore.getVaultEnvelopeJournal(env.vaultRoot)).toBeNull();

      // C) N11: Sessão bloqueada durante execução assíncrona invalida resposta IPC privada
      const routerRes = await executeSecureHandler(
        { session: env.session, getConnection: () => env.getConn() },
        {
          requireAuth: true,
          permission: 'office:read',
          schema: z.object({}),
          handler: async () => {
            env.authService.lock();
            return { secret: 'nao-deve-vazar' };
          },
        },
        {},
      );
      expect(routerRes.ok).toBe(false);

      env.authService.loginWithPassword('SenhaPosQueda#2026!');
      const liveSqlite = env.getConn().sqlite;
      const liveDek = env.session.getDekCopy()!;
      try {
        // D) N04: Nuvem externa envia apenas a solicitação explícita sem anexar conteúdo do caso
        let capturedBody = '';
        const ai = new AiAssistantService(
          env.audit,
          { isAvailable: () => false, encrypt: () => '', decrypt: () => Buffer.alloc(0) },
          async (_url, init) => {
            capturedBody = String(init?.body ?? '');
            return new Response(
              JSON.stringify({
                candidates: [{ content: { parts: [{ text: 'Análise jurídica sintética concluída.' }] } }],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            );
          },
        );
        const area = office.listLegalAreas(liveSqlite)[0]!;
        const cCase = new CasesService(env.audit).create(liveSqlite, userId, {
          clientId: cli.id,
          legalAreaId: area.id,
          title: 'Caso Sigilo IA',
          demandType: 'Cível',
          factsSummary: 'SEGREDOS_CONFIDENCIAIS_DO_CASO',
          clientGoal: '',
          preliminaryBasis: '',
          existingEvidence: '',
          missingEvidence: '',
          strategy: '',
          risks: '',
          estimatedValueCents: 100_000,
          stage: 'new_attendance',
          priority: 'medium',
          nextAction: '',
          parties: [],
          createKanbanCard: false,
        }).caseItem;

        ai.saveConfig(liveSqlite, liveDek, userId, {
          enabled: true,
          activeProvider: 'gemini',
          modelName: 'gemini-2.5-flash',
          ollamaBaseUrl: 'http://127.0.0.1:11434',
          allowExternalCloud: true,
          apiKeyUpdates: { gemini: 'AIzaSyTestFakeKeyHomolog123456' },
        });
        await ai.runAnalysis(liveSqlite, liveDek, userId, {
          caseId: cCase.id,
          purpose: 'case_summary',
          userPrompt: 'Elabore perguntas genéricas de triagem cível.',
          authorizedDocumentIds: [],
          externalConsentConfirmed: true,
        });
        expect(capturedBody).not.toContain('SEGREDOS_CONFIDENCIAIS_DO_CASO');

        // E) SEC-06 / A09 / A10 DataJud
        const processes = new ProcessesService(env.audit);
        const datajud = new DatajudService(processes, env.audit, async () =>
          new Response(
            JSON.stringify({
              hits: {
                hits: [
                  {
                    _source: {
                      tribunal: 'TJMA',
                      movimentos: [
                        { codigo: 1, nome: 'Movimento sem data valida', dataHora: '' },
                        { codigo: 2, nome: 'Publicacao de Despacho', dataHora: '2026-12-01T10:00:00Z' },
                      ],
                    },
                  },
                ],
              },
            }),
            { status: 200 },
          ),
        );
        expect(() => datajud.saveConfig(liveSqlite, userId, { enabled: true, customApiKey: 'chave' })).toThrow();
        const proc = processes.create(liveSqlite, userId, {
          caseId: cCase.id,
          processKind: 'judicial',
          cnjNumber: '0000123-45.2026.8.10.0001',
          adminNumber: '',
          courtOrOrgan: 'TJMA Manual',
          comarca: 'São Luís',
          varaOrUnit: '',
          instance: '1º Grau',
          legalClass: '',
          subject: '',
          partiesSummary: '',
          lawyersSummary: '',
          causeValueCents: 100_000,
          filedAt: null,
          status: 'active',
          nextAction: '',
          officialUrl: '',
        });
        const sync = await datajud.syncProcess(liveSqlite, userId, {
          processId: proc.id,
          consentConfirmed: true,
        });
        expect(sync.importedCount).toBe(1);
        expect(sync.process.courtOrOrgan).toBe('TJMA Manual');

        // F) REV-07: Falha no FTS lança erro explícito em vez de retornar [] silenciosamente
        const search = new SearchService();
        liveSqlite.exec('DROP TABLE global_search_fts');
        expect(() => search.search(liveSqlite, 'admin', { query: 'qualquer' })).toThrow(
          /pesquisa|indisponível/i,
        );
      } finally {
        liveDek.fill(0);
      }
    } finally {
      dek.fill(0);
    }
  });

  it('Backup e Recuperação Definitiva (REV-02, N06, SEC-08b, A11): restauração v2 por senha/kit, fixture v1, corrupção e isolamento entre cofres', async () => {
    const env1 = createIsolatedEnv('jf-homolog-bkp1-');
    const sqlite1 = env1.getConn().sqlite;
    const dek1 = env1.session.getDekCopy()!;
    const userId1 = env1.session.getUser()!.id;

    try {
      const office = new OfficeService(env1.configStore, env1.audit);
      const clients = new ClientsService(env1.audit);
      const cases = new CasesService(env1.audit);
      const vault = new VaultService();
      const docs = new DocumentsService(vault, new PdfService(), env1.audit);
      const triage = new TriageService(vault, new ChecklistsService(env1.audit), env1.audit);
      const deadlines = new DeadlinesService(env1.audit);
      const finance = new FinanceService(vault, env1.audit);
      const backupService = new BackupService(env1.audit);

      const area = office.listLegalAreas(sqlite1)[0]!;
      const cli = clients.create(sqlite1, userId1, {
        personType: 'PF',
        fullName: 'Titular Recuperação Integral',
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
        leadSource: '',
        firstAttendanceAt: null,
        status: 'active',
        notes: '',
        contacts: [],
      });
      const cs = cases.create(sqlite1, userId1, {
        clientId: cli.id,
        legalAreaId: area.id,
        title: 'Caso Restauração Definitiva',
        demandType: 'Cível',
        factsSummary: '',
        clientGoal: '',
        preliminaryBasis: '',
        existingEvidence: '',
        missingEvidence: '',
        strategy: '',
        risks: '',
        estimatedValueCents: 120_000,
        stage: 'filed',
        priority: 'high',
        nextAction: '',
        parties: [],
        createKanbanCard: false,
      }).caseItem;

      const docSrc = path.join(env1.baseDir, 'doc_backup_test.pdf');
      const origPdfBytes = await createSyntheticPdfBuffer('Documento Integral Para Backup Definitivo');
      fs.writeFileSync(docSrc, origPdfBytes);
      await triage.importPaths(sqlite1, dek1, env1.vaultRoot, userId1, {
        paths: [docSrc],
        sourceType: 'drag_drop',
      });
      const pendingDoc = triage.listReviewQueue(sqlite1, 'pending')[0]!;
      triage.approveReviewItem(sqlite1, userId1, {
        reviewId: pendingDoc.reviewId,
        docTypeCode: 'peticao',
        clientId: cli.id,
        caseId: cs.id,
        legalAreaId: area.id,
        subfolderCode: '03',
        standardizedName: '01_Peticao_Backup.pdf',
        processId: null,
      });

      deadlines.createDeadline(sqlite1, userId1, {
        title: 'Prazo Restaurado',
        deadlineType: 'Manifestação',
        processId: null,
        caseId: cs.id,
        clientId: cli.id,
        initialEventDate: '2026-12-02',
        infoSource: 'DJEN',
        publicationDate: '2026-12-02',
        serviceDate: null,
        countingRegime: 'cpc_dias_uteis',
        amount: 5,
        unit: 'days',
        courtCalendarId: 'cal-br-nacional-base',
        priority: 'high',
        notes: '',
      });

      finance.createEntry(sqlite1, userId1, {
        clientId: cli.id,
        caseId: cs.id,
        entryKind: 'income',
        ownershipType: 'office',
        description: 'Honorário Restaurado',
        amountCents: 80_000,
        dueDate: '2026-12-15',
      });

      // Gera backup completo v2 + cópia verificável
      const envelope1 = env1.configStore.getVaultEnvelope(env1.vaultRoot)!;
      const bkp = backupService.createBackup(sqlite1, dek1, {
        vaultRootPath: env1.vaultRoot,
        targetDir: env1.backupRoot,
        userId: userId1,
        appVersion: '1.3.0',
        envelope: envelope1,
        backupKind: 'manual',
      });
      expect(bkp.byteSize).toBeGreaterThan(0);
      expect(bkp.status).toBe('completed');

      // Restaura em ambiente independente por SENHA e por KIT OFFLINE
      const restoreByPwdDir = path.join(env1.baseDir, 'restore-by-pwd');
      const resPwd = backupService.restoreBackupToDirectory({
        backupFilePath: bkp.filePath,
        targetVaultRootPath: restoreByPwdDir,
        masterPassword: env1.masterPassword,
      });
      expect(resPwd.auditChainValid).toBe(true);

      const restoreByKitDir = path.join(env1.baseDir, 'restore-by-kit');
      const resKit = backupService.restoreBackupToDirectory({
        backupFilePath: bkp.filePath,
        targetVaultRootPath: restoreByKitDir,
        recoveryKey: env1.recoveryKey,
      });
      expect(resKit.auditChainValid).toBe(true);

      // Reabre banco restaurado com instância limpa de AuthService e confere integridade e hashes
      const envRestoredCfg = new BootstrapConfigStore(path.join(env1.baseDir, 'restored-cfg'));
      const restoredBackups = path.join(env1.baseDir, 'restored-backups');
      envRestoredCfg.saveConfig({
        version: 1,
        initialized: true,
        vaultRootPath: restoreByKitDir,
        backupRootPath: restoredBackups,
        theme: 'system',
        inactivityMinutes: 15,
        dpapiEnabled: false,
      });
      let restoredConn: DatabaseConnection | null = null;
      const restoredSession = new SessionManager();
      const restoredAuth = new AuthService({
        configStore: envRestoredCfg,
        session: restoredSession,
        audit: new AuditService(),
        dpapi: { isAvailable: () => false, encrypt: () => '', decrypt: () => Buffer.alloc(0) },
        defaultVaultRootPath: restoreByKitDir,
        defaultBackupRootPath: restoredBackups,
        appVersion: '1.3.0',
        getConnection: () => restoredConn,
        setConnection: (c) => {
          restoredConn = c;
        },
      });
      cleanups.push(() => restoredAuth.lock());
      const loginRestored = restoredAuth.loginWithPassword(env1.masterPassword);
      expect(loginRestored.unlocked).toBe(true);

      const rSqlite = restoredConn!.sqlite;
      const rIntegrity = rSqlite.pragma('integrity_check') as Array<{ integrity_check: string }>;
      expect(rIntegrity[0]?.integrity_check).toBe('ok');
      const rDek = restoredSession.getDekCopy()!;
      try {
        const preview = await docs.getPreview(rSqlite, rDek, restoreByKitDir, pendingDoc.documentId);
        expect(sha256Hex(Buffer.from(preview.base64Data, 'base64'))).toBe(sha256Hex(origPdfBytes));
      } finally {
        rDek.fill(0);
      }

      // N06: Fixture v1 legado continua sendo aceita e restaurada
      const v1Path = path.join(env1.baseDir, 'legacy-v1.jfbackup');
      const v1DbBuf = fs.readFileSync(path.join(restoreByPwdDir, 'db', 'jurisflow.db'));
      const v1Entries = [
        { relPath: 'db/jurisflow.db', byteSize: v1DbBuf.length, sha256: sha256Hex(v1DbBuf) },
      ];
      const v1FilesB64: Record<string, string> = { 'db/jurisflow.db': v1DbBuf.toString('base64') };
      let v1TotalBytes = v1DbBuf.length;
      const docRels = rSqlite
        .prepare('SELECT vault_original_relpath AS rel FROM documents')
        .all() as Array<{ rel: string }>;
      for (const dr of docRels) {
        const rel = dr.rel.replace(/\\/g, '/');
        const b = fs.readFileSync(path.join(restoreByPwdDir, rel));
        v1Entries.push({ relPath: rel, byteSize: b.length, sha256: sha256Hex(b) });
        v1FilesB64[rel] = b.toString('base64');
        v1TotalBytes += b.length;
      }
      const v1Manifest = {
        createdAt: '2026-12-01T10:00:00Z',
        appVersion: '1.2.0',
        schemaVersion: '0011',
        entries: v1Entries,
      };
      const v1Payload = Buffer.from(
        JSON.stringify({ manifest: v1Manifest, filesBase64: v1FilesB64 }),
        'utf8',
      );
      const v1Header = Buffer.from(
        JSON.stringify({
          formatVersion: 1,
          appVersion: '1.2.0',
          createdAt: '2026-12-01T10:00:00Z',
          backupKind: 'manual',
          schemaVersion: '0011',
          fileCount: v1Entries.length,
          totalPlainBytes: v1TotalBytes,
          manifestSha256: sha256Hex(JSON.stringify(v1Manifest)),
          envelope: { ...envelope1, dpapiWrappedDekBase64: null },
        }),
        'utf8',
      );
      const v1Len = Buffer.alloc(4);
      v1Len.writeUInt32BE(v1Header.length, 0);
      const v1Enc = encryptBuffer(zlib.gzipSync(v1Payload), dek1);
      fs.writeFileSync(v1Path, Buffer.concat([Buffer.from('JFBK0001', 'ascii'), v1Len, v1Header, v1Enc]));
      const v1RestoreDir = path.join(env1.baseDir, 'restore-v1');
      expect(
        backupService.restoreBackupToDirectory({
          backupFilePath: v1Path,
          targetVaultRootPath: v1RestoreDir,
          masterPassword: env1.masterPassword,
        }).auditChainValid,
      ).toBe(true);

      // REV-02: Restauração corrompida falha SEM sobrescrever diretório existente com dados anteriores
      const corruptPath = path.join(env1.baseDir, 'corrupt.jfbackup');
      const validRaw = fs.readFileSync(bkp.filePath);
      validRaw[validRaw.length - 5] = validRaw[validRaw.length - 5]! ^ 0xff;
      fs.writeFileSync(corruptPath, validRaw);
      const protectedMarker = path.join(restoreByPwdDir, 'sentinel.txt');
      fs.writeFileSync(protectedMarker, 'preservado');
      expect(() =>
        backupService.restoreBackupToDirectory({
          backupFilePath: corruptPath,
          targetVaultRootPath: restoreByPwdDir,
          masterPassword: env1.masterPassword,
        }),
      ).toThrow();
      expect(fs.readFileSync(protectedMarker, 'utf8')).toBe('preservado');

      // A11: Dois cofres distintos compartilhando a mesma pasta de backup agendado não removem cópias um do outro
      const sharedBackupDir = path.join(env1.baseDir, 'shared-scheduled');
      fs.mkdirSync(sharedBackupDir, { recursive: true });
      const env2 = createIsolatedEnv('jf-homolog-bkp2-');
      const dek2 = env2.session.getDekCopy()!;
      try {
        backupService.saveScheduleConfig(
          sqlite1,
          userId1,
          { enabled: true, frequency: 'daily', targetDir: sharedBackupDir, keepLastN: 1 },
          sharedBackupDir,
        );
        backupService.saveScheduleConfig(
          env2.getConn().sqlite,
          env2.session.getUser()!.id,
          { enabled: true, frequency: 'daily', targetDir: sharedBackupDir, keepLastN: 1 },
          sharedBackupDir,
        );

        backupService.runScheduledBackup(sqlite1, dek1, {
          vaultRootPath: env1.vaultRoot,
          defaultBackupRootPath: sharedBackupDir,
          userId: userId1,
          appVersion: '1.3.0',
          envelope: envelope1,
          force: true,
        });
        backupService.runScheduledBackup(env2.getConn().sqlite, dek2, {
          vaultRootPath: env2.vaultRoot,
          defaultBackupRootPath: sharedBackupDir,
          userId: env2.session.getUser()!.id,
          appVersion: '1.3.0',
          envelope: env2.configStore.getVaultEnvelope(env2.vaultRoot)!,
          force: true,
        });

        const filesInShared = fs.readdirSync(sharedBackupDir).filter((n) => n.endsWith('.jfbackup'));
        expect(filesInShared.length).toBe(2);
      } finally {
        dek2.fill(0);
      }
    } finally {
      dek1.fill(0);
    }
  }, 45_000);
});
