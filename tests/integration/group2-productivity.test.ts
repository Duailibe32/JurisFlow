import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import { AgendaService } from '@modules/agendaService';
import { AppointmentsService } from '@modules/appointmentsService';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { CommunicationsService } from '@modules/communicationsService';
import { DeadlinesService } from '@modules/deadlinesService';
import { FinanceService } from '@modules/financeService';
import { ProcessesService } from '@modules/processesService';
import { TemplatesService } from '@modules/templatesService';
import { TimeTrackingService } from '@modules/timeTrackingService';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { OfficeService } from '@services/officeService';
import { extractPdfTextPages } from '@services/ocrService';
import { VaultService } from '@services/vaultService';

const tempDirs: string[] = [];
const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    try {
      cleanups.pop()?.();
    } catch {
      // ignora erro no Windows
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

describe('Integração Grupo 2: Editor Rico, Prontuário Unificado do Caso e Time Tracking', () => {
  it('gera petição rica com timbre e recuo 4cm, agrega prontuário completo e converte horas em cobrança financeira', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-group2-'));
    tempDirs.push(baseDir);

    const vaultRootPath = path.join(baseDir, 'data');
    const exportDocx = path.join(baseDir, 'peticao-rica.docx');
    const exportPdf = path.join(baseDir, 'peticao-rica.pdf');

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
      officeName: 'Nogueira & Associados Sintético',
      cpfCnpj: '',
      phone: '(98) 3200-0000',
      whatsapp: '98999990000',
      email: 'contato@nogueira.test',
      address: 'Av. Colares Moreira, 100 - São Luís/MA',
      docHeaderText: 'NOGUEIRA & ASSOCIADOS — ADVOCACIA',
      docFooterText: 'Av. Colares Moreira, 100 • São Luís/MA',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath,
      backupRootPath: path.join(baseDir, 'backups'),
      allowCloudSyncOverride: false,
      activeAreaCodes: ['civel', 'previdenciario'],
      masterPassword: 'SenhaGrupo2!2026',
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
    const vaultService = new VaultService();
    const templatesService = new TemplatesService(vaultService, audit);
    const appointmentsService = new AppointmentsService(vaultService, audit);
    const deadlinesService = new DeadlinesService(audit);
    const agendaService = new AgendaService(audit);
    const communicationsService = new CommunicationsService(audit);
    const financeService = new FinanceService(vaultService, audit);
    const timeTrackingService = new TimeTrackingService(audit);

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;
    const dek = session.getDekCopy()!;
    cleanups.push(() => dek.fill(0));

    const civelId = officeService.listLegalAreas(sqlite).find((a) => a.code === 'civel')!.id;

    const client = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Antônio Duailibe',
      socialName: '',
      cpfCnpj: '111.444.777-35',
      rg: '987654',
      rgIssuer: 'SSP/MA',
      birthDate: null,
      nationality: 'Brasileira',
      maritalStatus: 'Casado',
      profession: 'Aposentado',
      address: 'Rua Sintética, 10',
      cep: '65000-000',
      legalRepresentative: '',
      leadSource: 'Indicação',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [{ contactType: 'whatsapp', value: '(98) 98888-7766', label: 'WhatsApp', isPrimary: true }],
    });

    const { caseItem } = casesService.create(sqlite, userId, {
      clientId: client.id,
      legalAreaId: civelId,
      title: 'Ação Declaratória c/c Indenização',
      demandType: 'Consumidor / Cível',
      factsSummary: 'Cobrança indevida sintética.',
      clientGoal: 'Declaração de inexigibilidade.',
      preliminaryBasis: 'CDC',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 1500000,
      stage: 'active',
      priority: 'high',
      nextAction: 'Protocolar petição inicial',
      parties: [{ roleInCase: 'defendant', name: 'Banco Sintético S/A', cpfCnpj: '', notes: '' }],
      createKanbanCard: false,
    });

    const proc = processesService.create(sqlite, userId, {
      caseId: caseItem.id,
      processKind: 'judicial',
      cnjNumber: '0801234-56.2026.8.10.0001',
      adminNumber: '',
      courtOrOrgan: 'TJMA',
      comarca: 'São Luís',
      varaOrUnit: '1ª Vara Cível',
      instance: '1º Grau',
      legalClass: 'Procedimento Comum',
      subject: 'Indenização',
      partiesSummary: 'Antônio Duailibe x Banco Sintético',
      lawyersSummary: 'Dra. Carla Nogueira',
      causeValueCents: 1500000,
      filedAt: '2026-10-01',
      status: 'active',
      nextAction: 'Aguardar audiência',
      officialUrl: '',
    });

    // 1. Testar Editor Rico (DOCX + PDF com timbre, negrito, citação 4cm e variáveis {{cliente.nome}})
    const tpl = templatesService.createTemplate(sqlite, userId, {
      name: 'Petição Rica Teste',
      category: 'peticao',
      kind: 'template',
      bodyTemplate: [
        '# EXCELENTÍSSIMO DOUTOR JUIZ DE DIREITO',
        '',
        '**{{cliente.nome}}**, CPF {{cliente.cpf_cnpj}}, no processo **{{processo.cnj}}**:',
        '> Conforme entendimento pacífico, a cobrança indevida gera dever de reparar.',
        '1. Procedência integral do pedido em face de {{caso.parte_contraria}}.',
      ].join('\n'),
    });

    const genDocx = await templatesService.generateDocument(sqlite, vaultRootPath, dek, userId, {
      templateId: tpl.id,
      clientId: client.id,
      caseId: caseItem.id,
      processId: proc.id,
      outputFormat: 'docx',
      exportToPath: exportDocx,
      includeLetterhead: true,
    });
    expect(fs.existsSync(genDocx.exportedPath!)).toBe(true);
    expect(genDocx.renderedPreview).toContain('Antônio Duailibe');
    expect(genDocx.renderedPreview).toContain('0801234-56.2026.8.10.0001');
    expect(genDocx.renderedPreview).toContain('Banco Sintético S/A');

    const genPdf = await templatesService.generateDocument(sqlite, vaultRootPath, dek, userId, {
      templateId: tpl.id,
      clientId: client.id,
      caseId: caseItem.id,
      processId: proc.id,
      outputFormat: 'pdf',
      exportToPath: exportPdf,
      includeLetterhead: true,
    });
    expect(fs.existsSync(genPdf.exportedPath!)).toBe(true);
    const pdfBuf = fs.readFileSync(genPdf.exportedPath!);
    const pdfLoaded = await PDFDocument.load(pdfBuf);
    expect(pdfLoaded.getPageCount()).toBe(1);
    const extracted = await extractPdfTextPages(pdfBuf);
    const pdfText = extracted.pages.map((p) => p.text).join(' ');
    expect(pdfText).toContain('NOGUEIRA & ASSOCIADOS');
    expect(pdfText).toContain('Antônio Duailibe');

    // 2. Time Tracking: iniciar -> parar -> lançar manual -> converter em cobrança no Financeiro
    const started = timeTrackingService.startTimer(sqlite, userId, {
      caseId: caseItem.id,
      description: 'Análise de documentos e estratégia',
      hourlyRateCents: 30_000, // R$ 300,00/h
      billable: true,
    });
    expect(started.status).toBe('running');
    const stopped = timeTrackingService.stopTimer(sqlite, userId, { id: started.id });
    expect(stopped.status).toBe('stopped');

    const manual = timeTrackingService.logManual(sqlite, userId, {
      caseId: caseItem.id,
      description: 'Parecer jurídico consultivo',
      durationMinutes: 120, // 2h -> R$ 600,00
      hourlyRateCents: 30_000,
      billable: true,
    });
    expect(manual.estimatedAmountCents).toBe(60_000);

    const billed = timeTrackingService.billToFinance(sqlite, userId, {
      timeEntryIds: [manual.id],
      dueDate: '2026-12-20',
    });
    expect(billed.billedCount).toBe(1);
    expect(billed.totalAmountCents).toBe(60_000);

    const financeEntries = financeService.listEntries(sqlite);
    expect(financeEntries.some((e) => e.id === billed.financialEntryId && e.amountCents === 60_000)).toBe(true);

    // 3. Popular demais entidades e verificar Prontuário Unificado do Caso
    appointmentsService.create(sqlite, userId, {
      clientId: client.id,
      caseId: caseItem.id,
      title: 'Coleta Inicial de Provas',
      channel: 'presencial',
      attendanceAt: '2026-11-10T10:00',
      summary: 'Atendimento inicial de coleta de documentos',
      status: 'realizado',
    });
    processesService.addMovement(sqlite, userId, {
      processId: proc.id,
      movementDate: '2026-11-15',
      title: 'Distribuído por sorteio',
      description: 'Petição inicial recebida.',
      requiresDeadline: false,
    });
    deadlinesService.createDeadline(sqlite, userId, {
      title: 'Apresentar rol de testemunhas',
      deadlineType: 'CPC',
      caseId: caseItem.id,
      clientId: client.id,
      processId: proc.id,
      initialEventDate: '2026-11-20',
      publicationDate: null,
      serviceDate: null,
      infoSource: 'Teste',
      countingRegime: 'cpc_dias_uteis',
      amount: 15,
      unit: 'days',
      courtCalendarId: 'cal-br-nacional-base',
      priority: 'medium',
      notes: '',
    });
    agendaService.createHearing(sqlite, userId, {
      processId: proc.id,
      caseId: caseItem.id,
      clientId: client.id,
      title: 'Audiência de Conciliação',
      hearingType: 'conciliation',
      scheduledAt: '2026-12-18T14:00:00',
      locationOrLink: 'Sala Virtual',
      modality: 'virtual',
      scriptNotes: '',
    });
    communicationsService.prepare(sqlite, userId, {
      clientId: client.id,
      caseId: caseItem.id,
      channel: 'whatsapp',
      messageBody: 'Olá Antônio, petição protocolada.',
    });

    const timeline = casesService.getUnifiedTimeline(sqlite, caseItem.id);
    expect(timeline.counts.document).toBeGreaterThanOrEqual(2);
    expect(timeline.counts.appointment).toBe(1);
    expect(timeline.counts.movement).toBe(1);
    expect(timeline.counts.deadline).toBe(1);
    expect(timeline.counts.hearing).toBe(1);
    expect(timeline.counts.finance).toBe(1);
    expect(timeline.counts.communication).toBe(1);
    expect(timeline.counts.time_entry).toBe(2);
    expect(timeline.totalEvents).toBeGreaterThanOrEqual(10);

    expect(audit.verifyChain(sqlite).valid).toBe(true);
  }, 30_000);
});
