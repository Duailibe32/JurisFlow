import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import type { DemoModeStatusDto } from '@shared/schemas/ipc';
import type { AuditService } from '@services/auditService';

export const DEMO_MANIFEST_KEY = 'demo_mode_manifest';

interface DemoManifest {
  loadedAt: string;
  clientIds: string[];
  caseIds: string[];
  processIds: string[];
  movementIds: string[];
  deadlineIds: string[];
  hearingIds: string[];
  calendarEventIds: string[];
  taskIds: string[];
  appointmentIds: string[];
  feeContractIds: string[];
  financialEntryIds: string[];
  communicationIds: string[];
}

function makeValidCnj(
  seq7: string,
  year4: string,
  justice1: string,
  tribunal2: string,
  organ4: string,
): string {
  const baseNum = BigInt(`${seq7}${year4}${justice1}${tribunal2}${organ4}00`);
  const dd = (98n - (baseNum % 97n)).toString().padStart(2, '0');
  return `${seq7}-${dd}.${year4}.${justice1}.${tribunal2}.${organ4}`;
}

function addDaysIso(daysFromNow: number): string {
  const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return d.toISOString();
}

function toSummaryCounts(manifest: DemoManifest | null): DemoModeStatusDto['counts'] {
  if (!manifest) {
    return {
      clients: 0,
      cases: 0,
      processes: 0,
      deadlines: 0,
      hearings: 0,
      tasks: 0,
      appointments: 0,
      financialEntries: 0,
      communications: 0,
    };
  }
  return {
    clients: manifest.clientIds.length,
    cases: manifest.caseIds.length,
    processes: manifest.processIds.length,
    deadlines: manifest.deadlineIds.length,
    hearings: manifest.hearingIds.length,
    tasks: manifest.taskIds.length,
    appointments: manifest.appointmentIds.length,
    financialEntries: manifest.financialEntryIds.length,
    communications: manifest.communicationIds.length,
  };
}

export class DemoModeService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  private readManifest(sqlite: Database.Database): DemoManifest | null {
    const row = sqlite
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get(DEMO_MANIFEST_KEY) as { value_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.value_json) as DemoManifest;
    } catch {
      return null;
    }
  }

  public getStatus(sqlite: Database.Database): DemoModeStatusDto {
    const manifest = this.readManifest(sqlite);
    return {
      active: manifest !== null,
      loadedAt: manifest?.loadedAt ?? null,
      counts: toSummaryCounts(manifest),
    };
  }

  public loadSyntheticDemo(sqlite: Database.Database, userId: string): DemoModeStatusDto {
    if (this.readManifest(sqlite)) {
      throw new AppError(
        'CONFLICT',
        'O Modo Demonstração já está ativo. Limpe os dados demonstrativos antes de carregar novamente.',
      );
    }

    const areas = sqlite
      .prepare('SELECT id, code FROM legal_areas ORDER BY is_active DESC, sort_order ASC')
      .all() as Array<{ id: string; code: string }>;

    if (areas.length === 0) {
      throw new AppError('NOT_FOUND', 'Nenhuma área jurídica encontrada na base.');
    }

    const findAreaId = (preferredCode: string): string =>
      areas.find((a) => a.code === preferredCode)?.id ?? areas[0]!.id;

    const now = new Date().toISOString();
    const tag = crypto.randomUUID().slice(0, 6).toUpperCase();

    const client1Id = crypto.randomUUID();
    const client2Id = crypto.randomUUID();
    const client3Id = crypto.randomUUID();

    const case1Id = crypto.randomUUID();
    const case2Id = crypto.randomUUID();
    const case3Id = crypto.randomUUID();

    const proc1Id = crypto.randomUUID();
    const proc2Id = crypto.randomUUID();

    const mov1Id = crypto.randomUUID();
    const mov2Id = crypto.randomUUID();
    const mov3Id = crypto.randomUUID();
    const mov4Id = crypto.randomUUID();

    const deadline1Id = crypto.randomUUID();
    const deadline2Id = crypto.randomUUID();

    const hearing1Id = crypto.randomUUID();
    const calEvent1Id = crypto.randomUUID();

    const task1Id = crypto.randomUUID();
    const task2Id = crypto.randomUUID();
    const task3Id = crypto.randomUUID();

    const appt1Id = crypto.randomUUID();
    const appt2Id = crypto.randomUUID();

    const contract1Id = crypto.randomUUID();
    const finEntry1Id = crypto.randomUUID();
    const finEntry2Id = crypto.randomUUID();
    const comm1Id = crypto.randomUUID();

    const cnj1 = makeValidCnj('5012480', '2025', '4', '01', '3700');
    const cnj2 = makeValidCnj('0804521', '2025', '8', '10', '0001');

    const manifest: DemoManifest = {
      loadedAt: now,
      clientIds: [client1Id, client2Id, client3Id],
      caseIds: [case1Id, case2Id, case3Id],
      processIds: [proc1Id, proc2Id],
      movementIds: [mov1Id, mov2Id, mov3Id, mov4Id],
      deadlineIds: [deadline1Id, deadline2Id],
      hearingIds: [hearing1Id],
      calendarEventIds: [calEvent1Id],
      taskIds: [task1Id, task2Id, task3Id],
      appointmentIds: [appt1Id, appt2Id],
      feeContractIds: [contract1Id],
      financialEntryIds: [finEntry1Id, finEntry2Id],
      communicationIds: [comm1Id],
    };

    const insertTx = sqlite.transaction(() => {
      const insertClient = sqlite.prepare(
        `INSERT INTO clients (
          id, internal_code, person_type, full_name, social_name, cpf_cnpj_normalized,
          rg, rg_issuer, birth_date, nationality, marital_status, profession,
          address_json, cep, legal_representative, lead_source, first_attendance_at,
          status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, 'Brasileira', ?, ?, ?, ?, ?, 'Indicação [DEMO]', ?, 'active', ?, ?, ?)`,
      );

      insertClient.run(
        client1Id,
        `DEMO-${tag}-01`,
        'PF',
        'Ana Clara Mendonça [DEMO]',
        '52998224725',
        '11223344-5',
        'SSP/SP',
        '1979-04-12',
        'Casada',
        'Auxiliar de Enfermagem',
        JSON.stringify({ street: 'Rua das Paineiras, 145', city: 'São Luís', uf: 'MA' }),
        '65015-000',
        '',
        addDaysIso(-14),
        'Cadastro sintético demonstrativo para apresentação.',
        now,
        now,
      );

      insertClient.run(
        client2Id,
        `DEMO-${tag}-02`,
        'PF',
        'Carlos Eduardo Bezerra [DEMO]',
        '12345678909',
        '55667788-9',
        'SSP/MA',
        '1987-09-23',
        'Solteiro',
        'Técnico em Eletrotécnica',
        JSON.stringify({ street: 'Av. dos Holandeses, 920', city: 'São Luís', uf: 'MA' }),
        '65071-380',
        '',
        addDaysIso(-8),
        'Cadastro sintético demonstrativo para apresentação.',
        now,
        now,
      );

      insertClient.run(
        client3Id,
        `DEMO-${tag}-03`,
        'PJ',
        'Construtora Horizonte Sul Ltda [DEMO]',
        '11222333000181',
        '',
        '',
        null,
        '',
        'Construção Civil',
        JSON.stringify({ street: 'Rua do Comércio, 410, Sala 04', city: 'Imperatriz', uf: 'MA' }),
        '65900-100',
        'Roberto Alencar (Sócio Administrador)',
        addDaysIso(-22),
        'Pessoa jurídica sintética para demonstração consultiva e contenciosa.',
        now,
        now,
      );

      const insertContact = sqlite.prepare(
        `INSERT INTO client_contacts (id, client_id, contact_type, value, label, is_primary, created_at)
         VALUES (?, ?, ?, ?, 'Principal', 1, ?)`,
      );
      insertContact.run(crypto.randomUUID(), client1Id, 'whatsapp', '(98) 99100-0001', now);
      insertContact.run(crypto.randomUUID(), client2Id, 'email', 'carlos.demo@exemplo.invalid', now);
      insertContact.run(crypto.randomUUID(), client3Id, 'whatsapp', '(99) 99200-0003', now);

      const insertCase = sqlite.prepare(
        `INSERT INTO legal_cases (
          id, case_code, client_id, legal_area_id, responsible_user_id, title,
          demand_type, facts_summary, client_goal, strategy, estimated_value_cents,
          stage, priority, next_action, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
      );

      insertCase.run(
        case1Id,
        `CASE-${tag}-01`,
        client1Id,
        findAreaId('previdenciario'),
        userId,
        '[DEMO] Auxílio por Incapacidade Temporária — Revisão Médica',
        'Benefício por Incapacidade',
        'Segurada com 11 anos de contribuição e laudos ortopédicos recentes indeferida na perícia administrativa do INSS.',
        'Restabelecimento do benefício previdenciário com pagamento de atrasados desde a DER.',
        'Ajuizamento no Juizado Especial Federal com pedido de perícia médica especializada.',
        4850000,
        'in_court',
        'high',
        'Conferir quesitos médicos e aguardar intimação para perícia',
        now,
        now,
      );

      insertCase.run(
        case2Id,
        `CASE-${tag}-02`,
        client2Id,
        findAreaId('trabalhista'),
        userId,
        '[DEMO] Reclamação Trabalhista — Adicional de Periculosidade e Horas Extras',
        'Verbas Trabalhistas',
        'Atuação em subestação energizada sem recebimento integral de adicional de 30% e jornadas além da 8ª hora.',
        'Reconhecimento do adicional de periculosidade, reflexos em FGTS/férias e horas extras.',
        'Audiência de instrução marcada; organizar testemunhas e contracheques.',
        7200000,
        'in_court',
        'urgent',
        'Preparar rol de testemunhas e memoriais prévios',
        now,
        now,
      );

      insertCase.run(
        case3Id,
        `CASE-${tag}-03`,
        client3Id,
        findAreaId('civel'),
        userId,
        '[DEMO] Revisão de Contrato de Fornecimento Industrial',
        'Consultoria Contratual',
        'Análise preventiva de cláusulas de multa compensatória e reequilíbrio econômico-financeiro.',
        'Blindagem contratual antes da assinatura do aditivo anual.',
        'Revisar minuta comparando versão anterior e emitir parecer.',
        1500000,
        'analysis',
        'medium',
        'Concluir revisão da cláusula 7ª e enviar ao diretor',
        now,
        now,
      );

      const insertProcess = sqlite.prepare(
        `INSERT INTO processes (
          id, case_id, process_kind, cnj_number, court_or_organ, comarca, vara_or_unit,
          instance, legal_class, subject, parties_summary, cause_value_cents,
          filed_at, last_movement_at, status, next_action, created_at, updated_at
        ) VALUES (?, ?, 'judicial', ?, ?, ?, ?, '1º Grau', ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      );

      insertProcess.run(
        proc1Id,
        case1Id,
        cnj1,
        'TRF1 — JEF',
        'São Luís/MA',
        '2ª Vara do Juizado Especial Federal',
        'Procedimento do Juizado Especial Cível',
        'Auxílio por Incapacidade Temporária (Art. 59 Lei 8.213/91)',
        'Ana Clara Mendonça [DEMO] x INSS',
        4850000,
        addDaysIso(-45),
        addDaysIso(-1),
        'Peticionar quesitos complementares da perícia médica',
        now,
        now,
      );

      insertProcess.run(
        proc2Id,
        case2Id,
        cnj2,
        'TRT16 / TJMA',
        'São Luís/MA',
        '4ª Vara do Trabalho',
        'Ação Trabalhista — Rito Ordinário',
        'Adicional de Periculosidade e Horas Extras',
        'Carlos Eduardo Bezerra [DEMO] x Energia Delta S/A [DEMO]',
        7200000,
        addDaysIso(-60),
        addDaysIso(-2),
        'Comparecer à audiência designada e apresentar memoriais',
        now,
        now,
      );

      const insertMov = sqlite.prepare(
        `INSERT INTO process_movements (
          id, process_id, movement_date, title, description, source, requires_deadline, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      insertMov.run(
        mov1Id,
        proc1Id,
        addDaysIso(-15),
        'Distribuição e Autuação Eletrônica [DEMO]',
        'Petição inicial protocolada com documentação médica completa e deferimento de justiça gratuita.',
        'datajud',
        0,
        userId,
        now,
      );
      insertMov.run(
        mov2Id,
        proc1Id,
        addDaysIso(-1),
        'Intimação para Apresentação de Quesitos Médicos [DEMO]',
        'Fica a parte autora intimada para, no prazo de 15 dias úteis, indicar assistente técnico e quesitos.',
        'datajud',
        1,
        userId,
        now,
      );
      insertMov.run(
        mov3Id,
        proc2Id,
        addDaysIso(-20),
        'Contestação Juntada pela Reclamada [DEMO]',
        'Empresa apresentou defesa contestando o laudo de periculosidade.',
        'manual',
        0,
        userId,
        now,
      );
      insertMov.run(
        mov4Id,
        proc2Id,
        addDaysIso(-2),
        'Designada Audiência de Instrução [DEMO]',
        'Audiência híbrida agendada para oitiva das partes e duas testemunhas.',
        'manual',
        0,
        userId,
        now,
      );

      const insertDeadline = sqlite.prepare(
        `INSERT INTO deadlines (
          id, process_id, case_id, client_id, title, deadline_type, initial_event_date,
          info_source, counting_regime, amount, unit, calculated_due_at, confirmed_due_at,
          is_preliminary, confirmed_by_user_id, confirmed_at, priority, responsible_user_id,
          status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'processual', ?, 'Intimação [DEMO]', ?, ?, 'days', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      insertDeadline.run(
        deadline1Id,
        proc1Id,
        case1Id,
        client1Id,
        '[DEMO] Quesitos de Perícia Médica Federal (15 dias úteis)',
        now.slice(0, 10),
        'cpc_dias_uteis',
        15,
        addDaysIso(19).slice(0, 10),
        null,
        1,
        null,
        null,
        'high',
        userId,
        'pending_confirmation',
        'Prazo preliminar demonstrativo aguardando confirmação humana.',
        now,
        now,
      );

      insertDeadline.run(
        deadline2Id,
        proc2Id,
        case2Id,
        client2Id,
        '[DEMO] Impugnação à Contestação Trabalhista',
        addDaysIso(-5).slice(0, 10),
        'clt_dias_uteis',
        10,
        addDaysIso(4).slice(0, 10),
        addDaysIso(4).slice(0, 10),
        0,
        userId,
        now,
        'urgent',
        userId,
        'confirmed',
        'Prazo demonstrativo já confirmado pelo advogado responsável.',
        now,
        now,
      );

      sqlite
        .prepare(
          `INSERT INTO hearings (
            id, process_id, case_id, client_id, title, hearing_type, scheduled_at,
            location_or_link, modality, script_notes, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'instruction', ?, 'Sala Virtual TRT16 (link demonstrativo)', 'virtual', ?, 'scheduled', ?, ?)`,
        )
        .run(
          hearing1Id,
          proc2Id,
          case2Id,
          client2Id,
          '[DEMO] Audiência de Instrução — Caso Bezerra',
          addDaysIso(7),
          'Confirmar presença do cliente com 48h de antecedência.',
          now,
          now,
        );

      sqlite
        .prepare(
          `INSERT INTO calendar_events (
            id, event_kind, title, description, start_at, all_day, client_id, case_id,
            process_id, hearing_id, created_at, updated_at
          ) VALUES (?, 'hearing', ?, 'Evento sintético do Modo Demonstração', ?, 0, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          calEvent1Id,
          '[DEMO] Audiência de Instrução — Caso Bezerra',
          addDaysIso(7),
          client2Id,
          case2Id,
          proc2Id,
          hearing1Id,
          now,
          now,
        );

      const insertTask = sqlite.prepare(
        `INSERT INTO tasks (
          id, client_id, case_id, process_id, assigned_user_id, title, description,
          priority, status, due_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      insertTask.run(
        task1Id,
        client1Id,
        case1Id,
        proc1Id,
        userId,
        '[DEMO] Protocolar quesitos médicos no PJe',
        'Incluir laudos atualizados de ressonância magnética.',
        'high',
        'doing',
        addDaysIso(5),
        now,
        now,
      );
      insertTask.run(
        task2Id,
        client2Id,
        case2Id,
        proc2Id,
        userId,
        '[DEMO] Alinhar testemunhas para audiência',
        'Validar disponibilidade para videoconferência.',
        'urgent',
        'todo',
        addDaysIso(3),
        now,
        now,
      );
      insertTask.run(
        task3Id,
        client3Id,
        case3Id,
        null,
        userId,
        '[DEMO] Emitir parecer sobre cláusula de multa contratual',
        'Comparar minuta revisada com versão original.',
        'medium',
        'todo',
        addDaysIso(6),
        now,
        now,
      );

      const insertAppt = sqlite.prepare(
        `INSERT INTO appointments (
          id, client_id, case_id, legal_area_id, title, channel, attendance_at,
          summary, facts_text, client_goal, status, created_by_user_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'realizado', ?, ?, ?)`,
      );
      insertAppt.run(
        appt1Id,
        client1Id,
        case1Id,
        findAreaId('previdenciario'),
        '[DEMO] Atendimento Inicial Previdenciário',
        'presencial',
        addDaysIso(-14),
        'Entrega de CNIS, carta de indeferimento do INSS e receituários recentes.',
        'Relato de agravamento lombar após 11 anos de atividade hospitalar.',
        'Obter concessão judicial do auxílio e tutela de urgência.',
        userId,
        now,
        now,
      );
      insertAppt.run(
        appt2Id,
        client3Id,
        case3Id,
        findAreaId('civel'),
        '[DEMO] Reunião de Alinhamento Contratual',
        'video',
        addDaysIso(-4),
        'Discussão sobre reajuste anual e limite de multa por atraso de insumos.',
        'Fornecedor propôs aditivo com elevação unilateral de penalidade.',
        'Preservar equilíbrio contratual sem ruptura de fornecimento.',
        userId,
        now,
        now,
      );

      sqlite
        .prepare(
          `INSERT INTO fee_contracts (
            id, client_id, case_id, title, fee_type, ownership_type, total_amount_cents,
            installments_count, first_due_date, status, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'contractual', 'office', 450000, 2, ?, 'active', 'Contrato sintético demonstrativo', ?, ?)`,
        )
        .run(
          contract1Id,
          client3Id,
          case3Id,
          '[DEMO] Honorários Consultivos — Revisão Contratual',
          now.slice(0, 10),
          now,
          now,
        );

      const insertFin = sqlite.prepare(
        `INSERT INTO financial_entries (
          id, client_id, case_id, entry_kind, ownership_type, category, description,
          amount_cents, due_date, settled_at, status, created_at, updated_at
        ) VALUES (?, ?, ?, 'income', 'office', 'Honorários', ?, ?, ?, ?, ?, ?, ?)`,
      );
      insertFin.run(
        finEntry1Id,
        client3Id,
        case3Id,
        '[DEMO] Parcela 1/2 — Consultoria Contratual Horizonte Sul',
        225000,
        addDaysIso(-2).slice(0, 10),
        now,
        'paid',
        now,
        now,
      );
      insertFin.run(
        finEntry2Id,
        client2Id,
        case2Id,
        '[DEMO] Parcela inicial — Ação Trabalhista Bezerra',
        180000,
        addDaysIso(10).slice(0, 10),
        null,
        'pending',
        now,
        now,
      );

      sqlite
        .prepare(
          `INSERT INTO communications (
            id, client_id, case_id, channel, template_code, recipient, subject,
            message_body, external_url, status, created_by_user_id, created_at, updated_at
          ) VALUES (?, ?, ?, 'whatsapp', 'progress_update', '(98) 99100-0001', ?, ?, '', 'rascunho', ?, ?, ?)`,
        )
        .run(
          comm1Id,
          client1Id,
          case1Id,
          'Atualização do seu processo previdenciário [DEMO]',
          'Olá Ana Clara, o Juiz abriu prazo para apresentarmos os quesitos da sua perícia médica. Nossa equipe já está preparando tudo.',
          userId,
          now,
          now,
        );

      sqlite
        .prepare(
          `INSERT OR REPLACE INTO app_settings (key, value_json, is_sensitive, updated_by, updated_at)
           VALUES (?, ?, 0, ?, ?)`,
        )
        .run(DEMO_MANIFEST_KEY, JSON.stringify(manifest), userId, now);
    });

    insertTx();

    this.audit.append(sqlite, {
      userId,
      action: 'demo_mode.loaded',
      entityType: 'app_settings',
      entityId: DEMO_MANIFEST_KEY,
      summary: toSummaryCounts(manifest),
    });

    return this.getStatus(sqlite);
  }

  public clearSyntheticDemo(sqlite: Database.Database, userId: string): DemoModeStatusDto {
    const manifest = this.readManifest(sqlite);
    if (!manifest) {
      return this.getStatus(sqlite);
    }

    const deleteByIds = (table: string, ids: string[]) => {
      if (ids.length === 0) return;
      const placeholders = ids.map(() => '?').join(', ');
      sqlite.prepare(`DELETE FROM ${table} WHERE id IN (${placeholders})`).run(...ids);
    };

    const clearTx = sqlite.transaction(() => {
      deleteByIds('communications', manifest.communicationIds);
      deleteByIds('appointments', manifest.appointmentIds);
      deleteByIds('financial_entries', manifest.financialEntryIds);
      deleteByIds('fee_contracts', manifest.feeContractIds);
      deleteByIds('tasks', manifest.taskIds);
      deleteByIds('calendar_events', manifest.calendarEventIds);
      deleteByIds('hearings', manifest.hearingIds);
      deleteByIds('deadlines', manifest.deadlineIds);
      deleteByIds('process_movements', manifest.movementIds);
      deleteByIds('processes', manifest.processIds);
      deleteByIds('legal_cases', manifest.caseIds);
      deleteByIds('clients', manifest.clientIds);
      sqlite.prepare('DELETE FROM app_settings WHERE key = ?').run(DEMO_MANIFEST_KEY);
    });

    clearTx();

    this.audit.append(sqlite, {
      userId,
      action: 'demo_mode.cleared',
      entityType: 'app_settings',
      entityId: DEMO_MANIFEST_KEY,
      summary: { clearedAt: new Date().toISOString() },
    });

    return this.getStatus(sqlite);
  }
}
