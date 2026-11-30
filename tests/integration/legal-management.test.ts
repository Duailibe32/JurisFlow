import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import type { DatabaseConnection } from '@database/connection';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { OfficeService } from '@services/officeService';
import { ClientsService } from '@modules/clientsService';
import { CasesService } from '@modules/casesService';
import { ProcessesService } from '@modules/processesService';
import { KanbanService } from '@modules/kanbanService';
import { TasksService } from '@modules/tasksService';
import { DashboardService } from '@modules/dashboardService';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Integração Fase 2: Clientes, Casos, Processos, Kanban, Tarefas e Dashboard', () => {
  it('persiste fluxo jurídico completo com Antônio Duailibe, Vanessa Lima, conflitos e Kanban após reabrir', () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-phase2-'));
    tempDirs.push(baseDir);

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
      defaultVaultRootPath: path.join(baseDir, 'data'),
      defaultBackupRootPath: path.join(baseDir, 'backups'),
      appVersion: '0.2.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });

    const officeService = new OfficeService(configStore, audit);
    const clientsService = new ClientsService(audit);
    const casesService = new CasesService(audit);
    const processesService = new ProcessesService(audit);
    const kanbanService = new KanbanService(audit);
    const tasksService = new TasksService(audit);
    const dashboardService = new DashboardService(tasksService, kanbanService);

    authService.completeOnboarding({
      lawyerName: 'Dr. Teste Fase 2',
      oabNumber: '12345',
      oabUf: 'MA',
      officeName: 'Escritório Sintético',
      cpfCnpj: '',
      phone: '',
      whatsapp: '',
      email: '',
      address: '',
      docHeaderText: '',
      docFooterText: '',
      timezone: 'America/Sao_Paulo',
      clientCodeFormat: 'CLI-0001',
      vaultRootPath: path.join(baseDir, 'data'),
      backupRootPath: path.join(baseDir, 'backups'),
      allowCloudSyncOverride: false,
      activeAreaCodes: ['previdenciario', 'consumidor', 'civel'],
      masterPassword: 'SenhaFase2#2026',
      enableDpapiQuickUnlock: false,
      recoveryKey: generateRecoveryKey(),
      recoveryKeyConfirmed: true,
      theme: 'system',
      inactivityMinutes: 15,
    });

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;
    const areas = officeService.listLegalAreas(sqlite);
    const prevId = areas.find((a) => a.code === 'previdenciario')!.id;
    const consId = areas.find((a) => a.code === 'consumidor')!.id;

    // 1. Cadastrar clientes sintéticos Antônio Duailibe e Vanessa Lima
    const antonio = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Antônio Duailibe',
      socialName: '',
      cpfCnpj: '111.444.777-35',
      rg: '123456',
      rgIssuer: 'SSP/MA',
      birthDate: '1958-05-10',
      nationality: 'Brasileira',
      maritalStatus: 'Casado',
      profession: 'Lavrador',
      address: 'Rua Fictícia, 10',
      cep: '65000-000',
      legalRepresentative: '',
      leadSource: 'Indicação',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [
        { contactType: 'whatsapp', value: '(98) 99999-0001', label: 'Principal', isPrimary: true },
      ],
    });
    expect(antonio.internalCode).toBe('CLI-0001');

    // Bloqueio de CPF duplicado
    expect(() =>
      clientsService.create(sqlite, userId, {
        personType: 'PF',
        fullName: 'Outro Nome',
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
        leadSource: '',
        firstAttendanceAt: null,
        status: 'active',
        notes: '',
        contacts: [],
      }),
    ).toThrow();

    const vanessa = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Vanessa Lima',
      socialName: '',
      cpfCnpj: '529.982.247-25',
      rg: '987654',
      rgIssuer: 'SSP/MA',
      birthDate: '1990-08-20',
      nationality: 'Brasileira',
      maritalStatus: 'Solteira',
      profession: 'Comerciante',
      address: 'Av. Exemplo, 200',
      cep: '65010-000',
      legalRepresentative: '',
      leadSource: 'Consulta',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [],
    });
    expect(vanessa.internalCode).toBe('CLI-0002');

    // 2. Criar casos em Previdenciário e Consumidor (incluindo parte adversa para testar conflito)
    const casoAntonio = casesService.create(sqlite, userId, {
      clientId: antonio.id,
      legalAreaId: prevId,
      title: 'Aposentadoria por Idade',
      demandType: 'Aposentadoria Rural',
      factsSummary: 'Requerimento administrativo e judicial.',
      clientGoal: 'Concessão do benefício.',
      preliminaryBasis: 'Art. 48 Lei 8.213/91',
      existingEvidence: 'RG, CPF',
      missingEvidence: 'CNIS',
      strategy: 'Protocolar no INSS primeiro',
      risks: 'Baixo',
      estimatedValueCents: 3500000,
      stage: 'new_attendance',
      priority: 'high',
      nextAction: 'Conferir documentos',
      parties: [{ roleInCase: 'adverse', name: 'INSS', cpfCnpj: '', notes: '' }],
      createKanbanCard: true,
    });
    expect(casoAntonio.caseItem.caseCode).toBe('CAS-0001');

    const casoVanessa = casesService.create(sqlite, userId, {
      clientId: vanessa.id,
      legalAreaId: consId,
      title: 'Cobrança indevida',
      demandType: 'Repetição de indébito',
      factsSummary: 'Cobrança mensal não contratada.',
      clientGoal: 'Cancelamento e restituição.',
      preliminaryBasis: 'CDC Art. 42',
      existingEvidence: 'Faturas',
      missingEvidence: '',
      strategy: 'Juizado Especial',
      risks: 'Baixo',
      estimatedValueCents: 800000,
      stage: 'new_attendance',
      priority: 'medium',
      nextAction: 'Redigir inicial',
      parties: [
        // Simula conflito potencial colocando Antônio como parte adversa
        { roleInCase: 'adverse', name: 'Antônio Duailibe', cpfCnpj: '111.444.777-35', notes: '' },
      ],
      createKanbanCard: true,
    });
    expect(casoVanessa.conflicts.length).toBeGreaterThan(0);

    // 3. Processos (1 administrativo + 1 judicial com protocolo e movimentação)
    const procAdmin = processesService.create(sqlite, userId, {
      caseId: casoAntonio.caseItem.id,
      processKind: 'administrative',
      cnjNumber: '',
      adminNumber: 'NB 42/100.200.300-1',
      courtOrOrgan: 'INSS',
      comarca: 'São Luís',
      varaOrUnit: 'APS Centro',
      instance: 'Administrativo',
      legalClass: 'Requerimento Administrativo',
      subject: 'Aposentadoria',
      partiesSummary: '',
      lawyersSummary: '',
      causeValueCents: 3500000,
      filedAt: null,
      status: 'awaiting_filing',
      nextAction: 'Protocolar no Meu INSS',
      officialUrl: '',
    });

    const procJud = processesService.create(sqlite, userId, {
      caseId: casoVanessa.caseItem.id,
      processKind: 'judicial',
      cnjNumber: '00008323520184013700',
      adminNumber: '',
      courtOrOrgan: 'TJMA',
      comarca: 'São Luís',
      varaOrUnit: '1º Juizado Cível',
      instance: '1º Grau',
      legalClass: 'Procedimento do Juizado Especial',
      subject: 'Cobrança indevida',
      partiesSummary: '',
      lawyersSummary: '',
      causeValueCents: 800000,
      filedAt: null,
      status: 'awaiting_filing',
      nextAction: 'Protocolar petição inicial',
      officialUrl: '',
    });

    const procAfterFiling = processesService.registerFiling(sqlite, userId, {
      processId: procJud.id,
      filedAt: '2026-11-30',
      protocolNumber: 'PROT-2026-991',
      notes: 'Protocolo inicial realizado',
    });
    expect(procAfterFiling.status).toBe('active');
    expect(procAfterFiling.movements.length).toBe(1);

    processesService.addMovement(sqlite, userId, {
      processId: procAdmin.id,
      movementDate: '2026-11-30',
      title: 'Exigência cumprida',
      description: 'Anexado CNIS',
      requiresDeadline: false,
    });

    // 4. Kanban: verificar 17 colunas padrão, mover cartão, etiquetas, checklist e comentário
    const boards = kanbanService.listBoards(sqlite);
    expect(boards.length).toBe(1);
    const boardData = kanbanService.getBoardData(sqlite, boards[0]!.id);
    expect(boardData.columns.length).toBe(17);
    expect(boardData.cards.length).toBe(2);

    const targetColumn = boardData.columns.find((c) => c.stageKey === 'filed')!;
    const cardToMove = boardData.cards[0]!;
    kanbanService.moveCard(sqlite, userId, {
      cardId: cardToMove.id,
      targetColumnId: targetColumn.id,
      targetPosition: 0,
    });
    kanbanService.toggleCardLabel(sqlite, cardToMove.id, boardData.labels[0]!.id);
    kanbanService.addCardChecklistItem(sqlite, cardToMove.id, 'Conferir procuração assinada');
    kanbanService.addComment(sqlite, userId, {
      cardId: cardToMove.id,
      content: 'Cartão movido após conferência.',
    });

    // 5. Tarefas, Dashboard e Meu Dia
    const task = tasksService.create(sqlite, userId, {
      clientId: antonio.id,
      caseId: casoAntonio.caseItem.id,
      processId: procAdmin.id,
      cardId: cardToMove.id,
      title: 'Solicitar comprovante de residência atualizado',
      description: '',
      priority: 'high',
      status: 'todo',
      dueAt: new Date().toISOString().slice(0, 10),
    });

    const dash = dashboardService.getDashboardSummary(sqlite);
    expect(dash.activeClients).toBe(2);
    expect(dash.activeCases).toBe(2);
    expect(dash.judicialProcesses).toBe(1);
    expect(dash.adminProcesses).toBe(1);
    expect(dash.awaitingFilingProcesses).toBe(1);
    expect(dash.pendingTasks).toBe(1);

    const myDay = dashboardService.getMyDaySummary(sqlite);
    expect(myDay.todayTasks.length).toBe(1);
    expect(myDay.awaitingFilingProcesses.length).toBe(1);

    tasksService.updateStatus(sqlite, userId, task.id, 'done');

    // 6. Fechar, reabrir e confirmar persistência + auditoria íntegra
    authService.lock('manual');
    const reopened = authService.loginWithPassword('SenhaFase2#2026');
    expect(reopened.unlocked).toBe(true);

    const reopenedSqlite = conn!.sqlite;
    expect(clientsService.list(reopenedSqlite, { search: 'Duailibe', status: 'all' }).length).toBe(1);
    const reopenedBoard = kanbanService.getBoardData(reopenedSqlite, boards[0]!.id);
    const movedCard = reopenedBoard.cards.find((c) => c.id === cardToMove.id)!;
    expect(movedCard.columnId).toBe(targetColumn.id);
    expect(movedCard.labels.length).toBe(1);
    expect(movedCard.checklistTotal).toBe(1);
    expect(movedCard.commentsCount).toBe(1);
    expect(audit.verifyChain(reopenedSqlite).valid).toBe(true);

    authService.lock('manual');
  });
});
