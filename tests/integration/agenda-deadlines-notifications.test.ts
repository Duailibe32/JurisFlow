import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@database/connection';
import { AgendaService } from '@modules/agendaService';
import { CasesService } from '@modules/casesService';
import { ClientsService } from '@modules/clientsService';
import { DashboardService } from '@modules/dashboardService';
import { DeadlinesService } from '@modules/deadlinesService';
import { KanbanService } from '@modules/kanbanService';
import { ProcessesService } from '@modules/processesService';
import { TasksService } from '@modules/tasksService';
import { generateRecoveryKey } from '@security/crypto';
import { SessionManager } from '@security/session';
import { AuditService } from '@services/auditService';
import { AuthService } from '@services/authService';
import { BootstrapConfigStore } from '@services/bootstrapConfig';
import { NotificationService } from '@services/notificationService';
import { OfficeService } from '@services/officeService';
import type { NotificationItemDto } from '@shared/schemas/deadlines';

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

describe('Integração Fase 4: Agenda, Prazos Multi-Regime, Audiências e Notificações Windows', () => {
  it('executa ciclo completo com calendários, confirmação humana obrigatória, audiências, recuperação pós-reinício e persistência', () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jurisflow-phase4-'));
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
      appVersion: '0.4.0-test',
      getConnection: () => conn,
      setConnection: (c) => {
        conn = c;
      },
    });
    cleanups.push(() => authService.lock());

    const masterPassword = 'SenhaFase4#2026';
    authService.completeOnboarding({
      lawyerName: 'Dr. Teste Fase 4',
      oabNumber: '98765',
      oabUf: 'MA',
      officeName: 'Escritório Sintético Fase 4',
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
      masterPassword,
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
    const kanbanService = new KanbanService(audit);
    const tasksService = new TasksService(audit);
    const dashboardService = new DashboardService(tasksService, kanbanService);
    const deadlinesService = new DeadlinesService(audit);
    const agendaService = new AgendaService(audit);
    const notificationService = new NotificationService(audit);

    const userId = session.getUser()!.id;
    const sqlite = conn!.sqlite;
    const areas = officeService.listLegalAreas(sqlite);
    const prevId = areas.find((a) => a.code === 'previdenciario')!.id;
    const consId = areas.find((a) => a.code === 'consumidor')!.id;

    // 1. Verificar calendário nacional base e recesso/feriados semeados
    const baseCalendars = deadlinesService.listCalendars(sqlite);
    expect(baseCalendars.some((c) => c.id === 'cal-br-nacional-base' && !c.isVerified)).toBe(true);
    const baseHolidays = deadlinesService.listHolidays(sqlite, 'cal-br-nacional-base');
    expect(baseHolidays.some((h) => h.holidayDate === '2026-12-25' && h.scope === 'national')).toBe(
      true,
    );
    expect(baseHolidays.some((h) => h.holidayDate === '2027-01-15' && h.scope === 'recess')).toBe(
      true,
    );

    // 2. Criar clientes e processo sintéticos (Antônio Duailibe e Vanessa Lima)
    const antonio = clientsService.create(sqlite, userId, {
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
      leadSource: '',
      firstAttendanceAt: null,
      status: 'active',
      notes: '',
      contacts: [],
    });

    const vanessa = clientsService.create(sqlite, userId, {
      personType: 'PF',
      fullName: 'Vanessa Lima',
      socialName: '',
      cpfCnpj: '529.982.247-25',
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

    const casoAntonio = casesService.create(sqlite, userId, {
      clientId: antonio.id,
      legalAreaId: prevId,
      title: 'Aposentadoria por idade',
      demandType: 'Previdenciário',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 2500000,
      stage: 'filed',
      priority: 'high',
      nextAction: 'Acompanhar prazo',
      parties: [],
      createKanbanCard: false,
    });

    const casoVanessa = casesService.create(sqlite, userId, {
      clientId: vanessa.id,
      legalAreaId: consId,
      title: 'Cobrança indevida',
      demandType: 'Consumidor',
      factsSummary: '',
      clientGoal: '',
      preliminaryBasis: '',
      existingEvidence: '',
      missingEvidence: '',
      strategy: '',
      risks: '',
      estimatedValueCents: 600000,
      stage: 'filed',
      priority: 'medium',
      nextAction: 'Audiência e contestação',
      parties: [],
      createKanbanCard: false,
    });

    const procVanessa = processesService.create(sqlite, userId, {
      caseId: casoVanessa.caseItem.id,
      processKind: 'judicial',
      cnjNumber: '0000001-23.2026.8.10.0001',
      adminNumber: '',
      courtOrOrgan: 'TJMA',
      comarca: 'São Luís',
      varaOrUnit: '1º Juizado Especial',
      instance: '1º Grau',
      legalClass: 'Procedimento do Juizado Especial Cível',
      subject: 'Repetição de indébito',
      partiesSummary: '',
      lawyersSummary: '',
      causeValueCents: 600000,
      filedAt: '2026-11-30',
      status: 'active',
      nextAction: 'Réplica',
      officialUrl: '',
    });

    // 3. Cadastrar calendário homologado + feriado estadual e criar prazo preliminar vs confirmado
    const calTjma = deadlinesService.createCalendar(sqlite, userId, {
      courtCode: 'TJMA',
      name: 'Calendário TJMA Homologado 2026',
      uf: 'MA',
      year: 2026,
      sourceName: 'Portaria TJMA Sintética',
      sourceUrl: '',
      versionTag: '2026.1',
      isVerified: true,
    });
    deadlinesService.createHoliday(sqlite, userId, {
      courtCalendarId: calTjma.id,
      holidayDate: '2026-07-28',
      scope: 'state',
      uf: 'MA',
      city: '',
      name: 'Adesão do Maranhão à Independência',
      suspendsDeadline: true,
      sourceReference: 'Lei Estadual MA',
    });

    const todayIso = new Date().toISOString().slice(0, 10);

    // Prazo usando calendário base NÃO verificado -> deve nascer pending_confirmation e isPreliminary = true
    const dlPrelim = deadlinesService.createDeadline(sqlite, userId, {
      title: 'Manifestação sobre cálculo INSS',
      deadlineType: 'Manifestação',
      processId: null,
      caseId: casoAntonio.caseItem.id,
      clientId: antonio.id,
      initialEventDate: '2026-12-17',
      infoSource: 'Portal Meu INSS',
      publicationDate: null,
      serviceDate: null,
      countingRegime: 'cpc_dias_uteis',
      amount: 5,
      unit: 'days',
      courtCalendarId: 'cal-br-nacional-base',
      priority: 'high',
      notes: '',
    });
    expect(dlPrelim.status).toBe('pending_confirmation');
    expect(dlPrelim.isPreliminary).toBe(true);
    expect(dlPrelim.calculatedDueAt).toBe('2027-01-26');
    expect(dlPrelim.dayByDayLog.some((d) => d.status === 'skipped_recess')).toBe(true);

    // Confirmar prazo manualmente -> remove preliminar e passa para active
    const dlConfirmed = deadlinesService.confirmDeadline(sqlite, userId, {
      deadlineId: dlPrelim.id,
      confirmedDueAt: '2027-01-26',
      notes: 'Confirmado após conferência do DJE',
    });
    expect(dlConfirmed.status).toBe('active');
    expect(dlConfirmed.isPreliminary).toBe(false);
    expect(dlConfirmed.confirmedDueAt).toBe('2027-01-26');

    // Prazo para hoje usando calendário TJMA homologado
    const dlToday = deadlinesService.createDeadline(sqlite, userId, {
      title: 'Protocolar Réplica — Vanessa Lima',
      deadlineType: 'Réplica',
      processId: procVanessa.id,
      caseId: casoVanessa.caseItem.id,
      clientId: vanessa.id,
      initialEventDate: todayIso,
      infoSource: 'DJE TJMA',
      publicationDate: todayIso,
      serviceDate: null,
      countingRegime: 'data_fixa',
      amount: 1,
      unit: 'days',
      courtCalendarId: calTjma.id,
      priority: 'urgent',
      notes: '',
    });
    expect(dlToday.isPreliminary).toBe(false);
    expect(dlToday.status).toBe('pending_confirmation');
    deadlinesService.confirmDeadline(sqlite, userId, {
      deadlineId: dlToday.id,
      confirmedDueAt: todayIso,
    });

    // 4. Criar audiência e evento livre e validar agenda unificada
    const hearing = agendaService.createHearing(sqlite, userId, {
      processId: procVanessa.id,
      caseId: casoVanessa.caseItem.id,
      clientId: vanessa.id,
      title: 'Audiência de Conciliação — Vanessa',
      hearingType: 'conciliation',
      scheduledAt: `${todayIso}T14:30`,
      locationOrLink: 'https://tjma.jus.br/sala-sintetica',
      modality: 'virtual',
      scriptNotes: 'Propor restituição em dobro.',
    });
    expect(hearing.status).toBe('scheduled');

    agendaService.createEvent(sqlite, userId, {
      eventKind: 'appointment',
      title: 'Atendimento Antônio Duailibe',
      description: 'Entrega de CNIS',
      startAt: `${todayIso}T10:00`,
      endAt: null,
      allDay: false,
      clientId: antonio.id,
      caseId: casoAntonio.caseItem.id,
      processId: null,
    });

    const agendaToday = agendaService.listRange(sqlite, {
      startDate: todayIso,
      endDate: todayIso,
    });
    expect(agendaToday.some((a) => a.eventKind === 'deadline' && a.deadlineId === dlToday.id)).toBe(
      true,
    );
    expect(agendaToday.some((a) => a.eventKind === 'hearing' && a.hearingId === hearing.id)).toBe(
      true,
    );
    expect(agendaToday.some((a) => a.eventKind === 'appointment')).toBe(true);

    // 5. Simular recuperação pós-reinício e disparo nativo Windows (mock callback)
    const pastIso = new Date(Date.now() - 2 * 3600_000).toISOString();
    sqlite
      .prepare("UPDATE reminders SET scheduled_for = ? WHERE target_type = 'deadline' AND target_id = ?")
      .run(pastIso, dlToday.id);

    const dispatchedToasts: NotificationItemDto[] = [];
    const fired = notificationService.processDueReminders(sqlite, userId, {
      isStartupRecovery: true,
      dispatchNativeToast: (n) => dispatchedToasts.push(n),
    });
    expect(fired.length).toBeGreaterThanOrEqual(1);
    expect(fired[0]!.recoveredAfterRestart).toBe(true);
    expect(dispatchedToasts.length).toBe(fired.length);

    // 6. Adiar (snooze) notificação e validar reenvio após janela expirada
    const notifId = fired[0]!.id;
    notificationService.snoozeNotification(sqlite, userId, notifId, 15, new Date());
    const reTriggered = notificationService.processDueReminders(sqlite, userId, {
      now: new Date(Date.now() + 20 * 60_000),
      isStartupRecovery: false,
    });
    expect(reTriggered.length).toBeGreaterThanOrEqual(1);

    notificationService.acknowledge(sqlite, userId, reTriggered[0]!.id);

    // 7. Verificar KPIs reais no Dashboard e Meu Dia
    const dash = dashboardService.getDashboardSummary(sqlite);
    expect(dash.deadlinesToday).toBeGreaterThanOrEqual(1);
    expect(dash.upcomingHearings).toBeGreaterThanOrEqual(1);

    const myDay = dashboardService.getMyDaySummary(sqlite);
    expect(myDay.todayDeadlines.some((d) => d.id === dlToday.id)).toBe(true);
    expect(myDay.todayHearings.some((h) => h.id === hearing.id)).toBe(true);

    // 8. Marcar prazo como cumprido e validar persistência pós-bloqueio
    const completed = deadlinesService.completeDeadline(sqlite, userId, {
      deadlineId: dlToday.id,
      fulfillmentDocumentId: null,
      notes: 'Protocolo realizado',
    });
    expect(completed.status).toBe('completed');

    authService.lock();
    authService.loginWithPassword(masterPassword);
    const reopenedSqlite = conn!.sqlite;
    expect(audit.verifyChain(reopenedSqlite).valid).toBe(true);
    const persisted = deadlinesService.listDeadlines(reopenedSqlite);
    expect(persisted.some((d) => d.id === dlPrelim.id && d.status === 'active')).toBe(true);
    expect(persisted.some((d) => d.id === dlToday.id && d.status === 'completed')).toBe(true);

    authService.lock();
  });
});
