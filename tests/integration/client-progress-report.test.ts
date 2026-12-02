import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import { AgendaService } from '@modules/agendaService';
import { CasesService } from '@modules/casesService';
import { ClientReportService } from '@modules/clientReportService';
import { ClientsService } from '@modules/clientsService';
import { CommunicationsService } from '@modules/communicationsService';
import { DocumentsService } from '@modules/documentsService';
import { ProcessesService } from '@modules/processesService';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { OfficeService } from '@services/officeService';
import { extractPdfTextPages } from '@services/ocrService';
import { PdfService } from '@services/pdfService';
import { VaultService } from '@services/vaultService';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // ignora erro de encerramento no Windows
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

describe('Integração: Relatório de Andamento para Cliente em 1 Clique (PDF em Linguagem Simples)', () => {
  it('gera PDF visual traduzido, salva no cofre criptografado, exporta e prepara rascunho no WhatsApp', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-client-report-'));
    tempDirs.push(baseDir);

    const vaultRootPath = path.join(baseDir, 'data');
    const exportPdfPath = path.join(baseDir, 'saida', 'Relatorio-Antonio-Duailibe.pdf');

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
      defaultBackupRootPath: path.join(baseDir, 'backups'),
      appVersion: '1.2.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    authService.completeOnboarding({
      lawyerName: 'Dra. Carla Nogueira',
      oabNumber: '88776',
      oabUf: 'MA',
      officeName: 'Escritório Sintético Nogueira',
      cpfCnpj: '',
      phone: '(98) 99999-0000',
      whatsapp: '98999990000',
      email: 'contato@sintetico.test',
      address: '',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath,
      backupRootPath: path.join(baseDir, 'backups'),
      allowCloudSyncOverride: false,
      activeAreaCodes: ['previdenciario', 'civel'],
      masterPassword: 'SenhaRelatorio!2026',
      enableDpapiQuickUnlock: false,
      recoveryKey: generateRecoveryKey(),
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const officeService = new OfficeService(configStore, audit);
    const clientsService = new ClientsService(audit);
    const casesService = new CasesService(audit);
    const processesService = new ProcessesService(audit);
    const agendaService = new AgendaService(audit);
    const vaultService = new VaultService();
    const pdfService = new PdfService();
    const documentsService = new DocumentsService(vaultService, pdfService, audit);
    const communicationsService = new CommunicationsService(audit);
    const clientReportService = new ClientReportService(
      processesService,
      officeService,
      vaultService,
      communicationsService,
      audit,
    );

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;
    const dek = session.getDekCopy()!;
    cleanups.push(() => dek.fill(0));

    const prevId = officeService.listLegalAreas(sqlite).find((a) => a.code === 'previdenciario')!.id;

    const client = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Antônio Duailibe',
      socialName: '',
      cpfCnpj: '111.444.777-35',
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
      notes: '',
      contacts: [
        { contactType: 'whatsapp', value: '(98) 98888-7766', label: 'Principal', isPrimary: true },
      ],
    });

    const { caseItem } = casesService.create(sqlite, userId, {
      clientId: client.id,
      legalAreaId: prevId,
      title: 'Aposentadoria por Tempo de Contribuição',
      demandType: 'Aposentadoria',
      factsSummary: 'Requerimento previdenciário sintético.',
      clientGoal: 'Concessão do benefício.',
      preliminaryBasis: 'Lei 8.213/91',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 4500000,
      stage: 'active',
      priority: 'high',
      nextAction: 'Aguardar decisão do juiz sobre os cálculos',
      parties: [],
      createKanbanCard: false,
    });

    const proc = processesService.create(sqlite, userId, {
      caseId: caseItem.id,
      processKind: 'judicial',
      cnjNumber: '0801234-56.2026.8.10.0001',
      adminNumber: '',
      courtOrOrgan: 'TJMA',
      comarca: 'São Luís',
      varaOrUnit: '2ª Vara Cível',
      instance: '1º Grau',
      legalClass: 'Procedimento Comum',
      subject: 'Aposentadoria',
      partiesSummary: 'Antônio Duailibe x INSS',
      lawyersSummary: 'Dra. Carla Nogueira',
      causeValueCents: 4500000,
      filedAt: '2026-08-10',
      status: 'active',
      nextAction: 'Aguardar decisão do juiz',
      officialUrl: '',
    });

    processesService.addMovement(sqlite, userId, {
      processId: proc.id,
      movementDate: '2026-08-10',
      title: 'Distribuído por sorteio',
      description: 'Autuação inicial do feito eletrônico.',
      requiresDeadline: false,
    });
    processesService.addMovement(sqlite, userId, {
      processId: proc.id,
      movementDate: '2026-10-15',
      title: 'Juntada de contestação',
      description: 'Peça protocolada pela parte ré.',
      requiresDeadline: false,
    });
    processesService.addMovement(sqlite, userId, {
      processId: proc.id,
      movementDate: '2026-11-28',
      title: 'Conclusos para sentença',
      description: 'Remetidos ao gabinete do magistrado.',
      requiresDeadline: false,
    });

    const futureDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    agendaService.createHearing(sqlite, userId, {
      processId: proc.id,
      caseId: caseItem.id,
      clientId: client.id,
      title: 'Audiência de Conciliação',
      hearingType: 'conciliation',
      scheduledAt: `${futureDate}T14:00:00`,
      locationOrLink: 'Sala Virtual TJMA',
      modality: 'virtual',
      scriptNotes: '',
    });

    const res = await clientReportService.generateClientReport(sqlite, dek, vaultRootPath, userId, {
      processId: proc.id,
      maxMovements: 10,
      includeUpcomingHearings: true,
      includeTechnicalReference: true,
      customNote: 'Fique tranquilo: não precisa ir ao fórum neste momento.',
      saveToVault: true,
      exportTargetPath: exportPdfPath,
      prepareCommunicationChannel: 'whatsapp',
    });

    expect(res.processId).toBe(proc.id);
    expect(res.clientId).toBe(client.id);
    expect(res.translatedMovementsCount).toBe(3);
    expect(res.upcomingHearingsCount).toBe(1);
    expect(res.documentId).toBeTruthy();
    expect(res.exportedPath).toBe(path.resolve(exportPdfPath));

    // 1. Validar PDF exportado no disco (estrutura + texto extraível em linguagem simples)
    expect(fs.existsSync(exportPdfPath)).toBe(true);
    const pdfBuf = fs.readFileSync(exportPdfPath);
    const loaded = await PDFDocument.load(pdfBuf);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1);

    const extracted = await extractPdfTextPages(pdfBuf);
    const allText = extracted.pages.map((p) => p.text).join(' ');
    expect(allText).toContain('Antônio Duailibe');
    expect(allText).toContain('Processo com o juiz para decisão final');
    expect(allText).toContain('Novos documentos enviados ao processo');
    expect(allText).toContain('Processo registrado oficialmente');

    // 2. Validar documento salvo criptografado no cofre com versão dedicada
    const versions = documentsService.listVersions(sqlite, res.documentId!);
    expect(versions).toHaveLength(1);
    expect(versions[0]!.versionKind).toBe('client_progress_report');

    // 3. Validar comunicação preparada em rascunho (zero envio silencioso)
    expect(res.communication).toBeTruthy();
    expect(res.communication!.status).toBe('rascunho');
    expect(res.communication!.channel).toBe('whatsapp');
    expect(res.communication!.externalUrl.startsWith('https://wa.me/5598988887766?text=')).toBe(
      true,
    );

    // 4. Validar cadeia de auditoria íntegra
    expect(audit.verifyChain(sqlite).valid).toBe(true);
    const auditRow = sqlite
      .prepare("SELECT action FROM audit_logs WHERE action = 'process.client_report_generated'")
      .get() as { action: string } | undefined;
    expect(auditRow).toBeDefined();
  }, 30_000);
});
