import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { normalizeNameForSearch, onlyDigits } from '@core/validators';
import type {
  CaseCreateInput,
  CasePartyDto,
  CaseTimelineEventDto,
  CaseTimelineEventKind,
  CaseUnifiedTimelineDto,
  CaseUpdateInput,
  ConflictAlertDto,
  LegalCaseDto,
} from '@shared/schemas/legal';
import type { AuditService } from '@services/auditService';

interface RawCaseRow {
  id: string;
  case_code: string;
  client_id: string;
  client_name: string;
  legal_area_id: string;
  legal_area_name: string;
  legal_area_color: string;
  title: string;
  demand_type: string;
  facts_summary: string;
  client_goal: string;
  preliminary_basis: string;
  existing_evidence: string;
  missing_evidence: string;
  strategy: string;
  risks: string;
  estimated_value_cents: number;
  stage: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  next_action: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export class CasesService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public list(
    sqlite: Database.Database,
    filters: { search: string; clientId?: string; legalAreaId?: string; status: string },
  ): LegalCaseDto[] {
    const rows = sqlite
      .prepare(
        `SELECT lc.*, c.full_name AS client_name, la.name AS legal_area_name, la.color_hex AS legal_area_color
         FROM legal_cases lc
         JOIN clients c ON c.id = lc.client_id
         JOIN legal_areas la ON la.id = lc.legal_area_id
         WHERE lc.deleted_at IS NULL
         ORDER BY lc.updated_at DESC`,
      )
      .all() as RawCaseRow[];

    const searchNorm = normalizeNameForSearch(filters.search);
    const partiesByCase = this.loadPartiesMap(sqlite);
    const procCountMap = this.loadProcessCounts(sqlite);

    const results: LegalCaseDto[] = [];
    for (const r of rows) {
      if (filters.clientId && r.client_id !== filters.clientId) continue;
      if (filters.legalAreaId && r.legal_area_id !== filters.legalAreaId) continue;
      if (filters.status !== 'all' && r.status !== filters.status) continue;
      if (searchNorm) {
        const hit =
          normalizeNameForSearch(r.title).includes(searchNorm) ||
          normalizeNameForSearch(r.client_name).includes(searchNorm) ||
          normalizeNameForSearch(r.demand_type).includes(searchNorm) ||
          r.case_code.toLowerCase().includes(searchNorm);
        if (!hit) continue;
      }

      results.push(this.mapRow(r, partiesByCase.get(r.id) ?? [], procCountMap.get(r.id) ?? 0));
    }

    return results;
  }

  public getById(sqlite: Database.Database, id: string): LegalCaseDto {
    const r = sqlite
      .prepare(
        `SELECT lc.*, c.full_name AS client_name, la.name AS legal_area_name, la.color_hex AS legal_area_color
         FROM legal_cases lc
         JOIN clients c ON c.id = lc.client_id
         JOIN legal_areas la ON la.id = lc.legal_area_id
         WHERE lc.id = ? AND lc.deleted_at IS NULL`,
      )
      .get(id) as RawCaseRow | undefined;

    if (!r) {
      throw new AppError('NOT_FOUND', 'Caso jurídico não encontrado.');
    }

    const parties = sqlite
      .prepare(
        'SELECT id, role_in_case, name, cpf_cnpj_normalized, notes FROM case_parties WHERE case_id = ? ORDER BY created_at ASC',
      )
      .all(id) as Array<{
      id: string;
      role_in_case: string;
      name: string;
      cpf_cnpj_normalized: string | null;
      notes: string;
    }>;

    const procCount = sqlite
      .prepare(
        'SELECT COUNT(*) AS total FROM processes WHERE case_id = ? AND deleted_at IS NULL',
      )
      .get(id) as { total: number };

    return this.mapRow(
      r,
      parties.map((p) => ({
        id: p.id,
        roleInCase: p.role_in_case,
        name: p.name,
        cpfCnpjNormalized: p.cpf_cnpj_normalized,
        notes: p.notes,
      })),
      procCount.total,
    );
  }

  public create(
    sqlite: Database.Database,
    userId: string,
    input: CaseCreateInput,
  ): { caseItem: LegalCaseDto; conflicts: ConflictAlertDto[] } {
    const clientExists = sqlite
      .prepare('SELECT id, full_name FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(input.clientId) as { id: string; full_name: string } | undefined;
    if (!clientExists) {
      throw new AppError('NOT_FOUND', 'Cliente selecionado não encontrado.');
    }

    const areaExists = sqlite
      .prepare('SELECT id FROM legal_areas WHERE id = ?')
      .get(input.legalAreaId) as { id: string } | undefined;
    if (!areaExists) {
      throw new AppError('NOT_FOUND', 'Área jurídica selecionada não encontrada.');
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      const countRow = sqlite.prepare('SELECT COUNT(*) AS total FROM legal_cases').get() as {
        total: number;
      };
      let seq = countRow.total + 1;
      let caseCode = `CAS-${String(seq).padStart(4, '0')}`;
      while (sqlite.prepare('SELECT id FROM legal_cases WHERE case_code = ?').get(caseCode)) {
        seq += 1;
        caseCode = `CAS-${String(seq).padStart(4, '0')}`;
      }

      sqlite
        .prepare(
          `INSERT INTO legal_cases (
            id, case_code, client_id, legal_area_id, responsible_user_id, title, demand_type,
            facts_summary, client_goal, preliminary_basis, existing_evidence, missing_evidence,
            strategy, risks, estimated_value_cents, stage, priority, next_action, status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        )
        .run(
          id,
          caseCode,
          input.clientId,
          input.legalAreaId,
          userId,
          input.title,
          input.demandType,
          input.factsSummary,
          input.clientGoal,
          input.preliminaryBasis,
          input.existingEvidence,
          input.missingEvidence,
          input.strategy,
          input.risks,
          input.estimatedValueCents,
          input.stage,
          input.priority,
          input.nextAction,
          now,
          now,
        );

      const insertParty = sqlite.prepare(
        `INSERT INTO case_parties (id, case_id, role_in_case, name, cpf_cnpj_normalized, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const p of input.parties) {
        const cpf = onlyDigits(p.cpfCnpj);
        insertParty.run(
          crypto.randomUUID(),
          id,
          p.roleInCase,
          p.name,
          cpf || null,
          p.notes,
          now,
        );
      }

      if (input.createKanbanCard) {
        const board =
          (input.boardId
            ? (sqlite
                .prepare('SELECT id FROM boards WHERE id = ? AND deleted_at IS NULL')
                .get(input.boardId) as { id: string } | undefined)
            : undefined) ??
          (sqlite
            .prepare(
              'SELECT id FROM boards WHERE legal_area_id = ? AND deleted_at IS NULL LIMIT 1',
            )
            .get(input.legalAreaId) as { id: string } | undefined) ??
          (sqlite
            .prepare('SELECT id FROM boards WHERE is_default = 1 AND deleted_at IS NULL LIMIT 1')
            .get() as { id: string } | undefined);

        if (board) {
          const targetCol =
            (sqlite
              .prepare(
                'SELECT id FROM board_columns WHERE board_id = ? AND stage_key = ? LIMIT 1',
              )
              .get(board.id, input.stage) as { id: string } | undefined) ??
            (sqlite
              .prepare(
                'SELECT id FROM board_columns WHERE board_id = ? ORDER BY position ASC LIMIT 1',
              )
              .get(board.id) as { id: string } | undefined);

          if (targetCol) {
            const maxPos = sqlite
              .prepare(
                'SELECT COALESCE(MAX(position), -1) AS max_pos FROM cards WHERE column_id = ? AND deleted_at IS NULL',
              )
              .get(targetCol.id) as { max_pos: number };

            sqlite
              .prepare(
                `INSERT INTO cards (
                  id, board_id, column_id, client_id, case_id, legal_area_id, responsible_user_id,
                  title, description, priority, position, involved_value_cents, next_action,
                  stage_entered_at, is_archived, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
              )
              .run(
                crypto.randomUUID(),
                board.id,
                targetCol.id,
                input.clientId,
                id,
                input.legalAreaId,
                userId,
                `${input.title} — ${clientExists.full_name}`,
                input.factsSummary,
                input.priority,
                maxPos.max_pos + 1,
                input.estimatedValueCents,
                input.nextAction,
                now,
                now,
                now,
              );
          }
        }
      }

      this.audit.append(sqlite, {
        userId,
        action: 'case.created',
        entityType: 'legal_cases',
        entityId: id,
        summary: { caseCode, clientId: input.clientId, legalAreaId: input.legalAreaId },
      });
    });

    tx();
    const caseItem = this.getById(sqlite, id);
    const conflicts = this.detectPartyConflicts(sqlite, id);
    return { caseItem, conflicts };
  }

  public update(
    sqlite: Database.Database,
    userId: string,
    input: CaseUpdateInput,
  ): { caseItem: LegalCaseDto; conflicts: ConflictAlertDto[] } {
    const current = sqlite
      .prepare('SELECT id FROM legal_cases WHERE id = ? AND deleted_at IS NULL')
      .get(input.id) as { id: string } | undefined;
    if (!current) {
      throw new AppError('NOT_FOUND', 'Caso jurídico não encontrado.');
    }

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE legal_cases
           SET client_id = ?, legal_area_id = ?, title = ?, demand_type = ?, facts_summary = ?,
               client_goal = ?, preliminary_basis = ?, existing_evidence = ?, missing_evidence = ?,
               strategy = ?, risks = ?, estimated_value_cents = ?, stage = ?, priority = ?,
               next_action = ?, status = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.clientId,
          input.legalAreaId,
          input.title,
          input.demandType,
          input.factsSummary,
          input.clientGoal,
          input.preliminaryBasis,
          input.existingEvidence,
          input.missingEvidence,
          input.strategy,
          input.risks,
          input.estimatedValueCents,
          input.stage,
          input.priority,
          input.nextAction,
          input.status,
          now,
          input.id,
        );

      sqlite.prepare('DELETE FROM case_parties WHERE case_id = ?').run(input.id);
      const insertParty = sqlite.prepare(
        `INSERT INTO case_parties (id, case_id, role_in_case, name, cpf_cnpj_normalized, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const p of input.parties) {
        const cpf = onlyDigits(p.cpfCnpj);
        insertParty.run(
          crypto.randomUUID(),
          input.id,
          p.roleInCase,
          p.name,
          cpf || null,
          p.notes,
          now,
        );
      }

      this.audit.append(sqlite, {
        userId,
        action: 'case.updated',
        entityType: 'legal_cases',
        entityId: input.id,
        summary: { status: input.status, stage: input.stage },
      });
    });

    tx();
    return {
      caseItem: this.getById(sqlite, input.id),
      conflicts: this.detectPartyConflicts(sqlite, input.id),
    };
  }

  public detectPartyConflicts(sqlite: Database.Database, caseId: string): ConflictAlertDto[] {
    const parties = sqlite
      .prepare(
        `SELECT id, role_in_case, name, cpf_cnpj_normalized
         FROM case_parties
         WHERE case_id = ? AND role_in_case IN ('adverse', 'defendant')`,
      )
      .all(caseId) as Array<{
      id: string;
      role_in_case: string;
      name: string;
      cpf_cnpj_normalized: string | null;
    }>;

    if (parties.length === 0) return [];

    const clients = sqlite
      .prepare('SELECT id, internal_code, full_name, cpf_cnpj_normalized FROM clients WHERE deleted_at IS NULL')
      .all() as Array<{
      id: string;
      internal_code: string;
      full_name: string;
      cpf_cnpj_normalized: string | null;
    }>;

    const alerts: ConflictAlertDto[] = [];
    for (const party of parties) {
      const partyNorm = normalizeNameForSearch(party.name);
      for (const client of clients) {
        const cpfMatch =
          party.cpf_cnpj_normalized &&
          client.cpf_cnpj_normalized &&
          party.cpf_cnpj_normalized === client.cpf_cnpj_normalized;
        const nameMatch = normalizeNameForSearch(client.full_name) === partyNorm;

        if (cpfMatch || nameMatch) {
          alerts.push({
            type: 'adverse_party',
            severity: cpfMatch ? 'danger' : 'warning',
            message: `Conflito detectado: a parte adversa "${party.name}" coincide com o cliente cadastrado ${client.full_name} (${client.internal_code}).`,
            relatedId: client.id,
            relatedLabel: client.full_name,
          });
        }
      }
    }

    return alerts;
  }

  private loadPartiesMap(sqlite: Database.Database): Map<string, CasePartyDto[]> {
    const rows = sqlite
      .prepare('SELECT id, case_id, role_in_case, name, cpf_cnpj_normalized, notes FROM case_parties')
      .all() as Array<{
      id: string;
      case_id: string;
      role_in_case: string;
      name: string;
      cpf_cnpj_normalized: string | null;
      notes: string;
    }>;

    const map = new Map<string, CasePartyDto[]>();
    for (const p of rows) {
      const list = map.get(p.case_id) ?? [];
      list.push({
        id: p.id,
        roleInCase: p.role_in_case,
        name: p.name,
        cpfCnpjNormalized: p.cpf_cnpj_normalized,
        notes: p.notes,
      });
      map.set(p.case_id, list);
    }
    return map;
  }

  private loadProcessCounts(sqlite: Database.Database): Map<string, number> {
    const rows = sqlite
      .prepare(
        'SELECT case_id, COUNT(*) AS total FROM processes WHERE deleted_at IS NULL GROUP BY case_id',
      )
      .all() as Array<{ case_id: string; total: number }>;
    return new Map(rows.map((r) => [r.case_id, r.total]));
  }

  private mapRow(
    r: RawCaseRow,
    parties: CasePartyDto[],
    processesCount: number,
  ): LegalCaseDto {
    return {
      id: r.id,
      caseCode: r.case_code,
      clientId: r.client_id,
      clientName: r.client_name,
      legalAreaId: r.legal_area_id,
      legalAreaName: r.legal_area_name,
      legalAreaColor: r.legal_area_color,
      title: r.title,
      demandType: r.demand_type,
      factsSummary: r.facts_summary,
      clientGoal: r.client_goal,
      preliminaryBasis: r.preliminary_basis,
      existingEvidence: r.existing_evidence,
      missingEvidence: r.missing_evidence,
      strategy: r.strategy,
      risks: r.risks,
      estimatedValueCents: r.estimated_value_cents,
      stage: r.stage,
      priority: r.priority,
      nextAction: r.next_action,
      status: r.status,
      processesCount,
      parties,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public getUnifiedTimeline(sqlite: Database.Database, caseId: string): CaseUnifiedTimelineDto {
    const caseItem = this.getById(sqlite, caseId);
    const events: CaseTimelineEventDto[] = [];

    const appointments = sqlite
      .prepare(
        `SELECT id, attendance_at, title, channel, summary, status
         FROM appointments
         WHERE case_id = ?`,
      )
      .all(caseId) as Array<{
      id: string;
      attendance_at: string;
      title: string;
      channel: string;
      summary: string;
      status: string;
    }>;
    for (const a of appointments) {
      events.push({
        id: `apt-${a.id}`,
        kind: 'appointment',
        occurredAt: a.attendance_at,
        title: `${a.title || 'Atendimento'} (${a.channel})`,
        subtitle: a.summary || 'Atendimento jurídico registrado',
        statusLabel: a.status,
        badgeTone: 'accent',
      });
    }

    const documents = sqlite
      .prepare(
        `SELECT d.id, dl.standardized_name, dl.subfolder_code, d.byte_size, d.created_at, d.status
         FROM document_links dl
         JOIN documents d ON d.id = dl.document_id
         WHERE dl.case_id = ? AND dl.deleted_at IS NULL AND d.deleted_at IS NULL`,
      )
      .all(caseId) as Array<{
      id: string;
      standardized_name: string;
      subfolder_code: string;
      byte_size: number;
      created_at: string;
      status: string;
    }>;
    for (const doc of documents) {
      events.push({
        id: `doc-${doc.id}`,
        kind: 'document',
        occurredAt: doc.created_at,
        title: doc.standardized_name,
        subtitle: `Subpasta ${doc.subfolder_code} • ${Math.max(1, Math.round(doc.byte_size / 1024))} KB no Cofre`,
        statusLabel: doc.status,
        badgeTone: 'neutral',
      });
    }

    const movements = sqlite
      .prepare(
        `SELECT pm.id, pm.movement_date, pm.title, pm.description, pm.source, p.cnj_number, p.admin_number
         FROM process_movements pm
         JOIN processes p ON p.id = pm.process_id
         WHERE p.case_id = ? AND p.deleted_at IS NULL`,
      )
      .all(caseId) as Array<{
      id: string;
      movement_date: string;
      title: string;
      description: string;
      source: string;
      cnj_number: string;
      admin_number: string;
    }>;
    for (const m of movements) {
      events.push({
        id: `mov-${m.id}`,
        kind: 'movement',
        occurredAt: m.movement_date,
        title: m.title,
        subtitle: `${m.cnj_number || m.admin_number || 'Processo'}${m.description ? ` — ${m.description}` : ''}`,
        statusLabel: m.source === 'datajud' ? 'DataJud CNJ' : m.source === 'djen' ? 'Diário de Justiça Eletrônico' : 'Movimentação',
        badgeTone: 'accent',
      });
    }

    const deadlines = sqlite
      .prepare(
        `SELECT id, title, counting_regime, COALESCE(confirmed_due_at, calculated_due_at) AS due_at, status, is_preliminary
         FROM deadlines
         WHERE case_id = ? AND deleted_at IS NULL`,
      )
      .all(caseId) as Array<{
      id: string;
      title: string;
      counting_regime: string;
      due_at: string;
      status: string;
      is_preliminary: number;
    }>;
    for (const d of deadlines) {
      events.push({
        id: `dl-${d.id}`,
        kind: 'deadline',
        occurredAt: d.due_at,
        title: `Prazo: ${d.title}`,
        subtitle: `Regime ${d.counting_regime}${d.is_preliminary === 1 ? ' (Preliminar)' : ' (Confirmado)'}`,
        statusLabel: d.status,
        badgeTone: d.status === 'completed' ? 'success' : d.status === 'overdue' ? 'danger' : 'warning',
      });
    }

    const hearings = sqlite
      .prepare(
        `SELECT id, title, hearing_type, scheduled_at, location_or_link, modality, status
         FROM hearings
         WHERE case_id = ? AND deleted_at IS NULL`,
      )
      .all(caseId) as Array<{
      id: string;
      title: string;
      hearing_type: string;
      scheduled_at: string;
      location_or_link: string;
      modality: string;
      status: string;
    }>;
    for (const h of hearings) {
      events.push({
        id: `hr-${h.id}`,
        kind: 'hearing',
        occurredAt: h.scheduled_at,
        title: `Audiência: ${h.title}`,
        subtitle: `${h.modality}${h.location_or_link ? ` — ${h.location_or_link}` : ''}`,
        statusLabel: h.status,
        badgeTone: 'accent',
      });
    }

    const financeEntries = sqlite
      .prepare(
        `SELECT id, entry_kind, ownership_type, description, amount_cents, due_date, status
         FROM financial_entries
         WHERE case_id = ? AND deleted_at IS NULL`,
      )
      .all(caseId) as Array<{
      id: string;
      entry_kind: string;
      ownership_type: string;
      description: string;
      amount_cents: number;
      due_date: string;
      status: string;
    }>;
    for (const f of financeEntries) {
      const brl = (f.amount_cents / 100).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });
      events.push({
        id: `fin-${f.id}`,
        kind: 'finance',
        occurredAt: f.due_date,
        title: `${f.description || 'Lançamento financeiro'} (${brl})`,
        subtitle: `${f.entry_kind} • ${f.ownership_type === 'client_funds' ? 'Terceiros' : 'Escritório'}`,
        statusLabel: f.status,
        badgeTone: f.status === 'paid' || f.status === 'received' ? 'success' : 'neutral',
      });
    }

    const comms = sqlite
      .prepare(
        `SELECT id, channel, subject, message_body, status, COALESCE(sent_at, created_at) AS comm_at
         FROM communications
         WHERE case_id = ?`,
      )
      .all(caseId) as Array<{
      id: string;
      channel: string;
      subject: string;
      message_body: string;
      status: string;
      comm_at: string;
    }>;
    for (const cm of comms) {
      events.push({
        id: `com-${cm.id}`,
        kind: 'communication',
        occurredAt: cm.comm_at,
        title: `Comunicação (${cm.channel.toUpperCase()}): ${cm.subject || 'Mensagem'}`,
        subtitle: cm.message_body.slice(0, 140),
        statusLabel: cm.status,
        badgeTone: cm.status === 'enviado_confirmado' ? 'success' : 'neutral',
      });
    }

    const hasTimeTable = Boolean(
      sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='time_entries'")
        .get(),
    );
    if (hasTimeTable) {
      const timeRows = sqlite
        .prepare(
          `SELECT id, description, duration_seconds, status, started_at
           FROM time_entries
           WHERE case_id = ?`,
        )
        .all(caseId) as Array<{
        id: string;
        description: string;
        duration_seconds: number;
        status: string;
        started_at: string;
      }>;
      for (const t of timeRows) {
        const mins = Math.max(1, Math.round(t.duration_seconds / 60));
        events.push({
          id: `tm-${t.id}`,
          kind: 'time_entry',
          occurredAt: t.started_at,
          title: `Horas trabalhadas (${mins} min)`,
          subtitle: t.description || 'Apontamento de horas no caso',
          statusLabel: t.status,
          badgeTone: t.status === 'billed' ? 'success' : 'neutral',
        });
      }
    }

    events.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

    const counts: Record<CaseTimelineEventKind, number> = {
      appointment: 0,
      document: 0,
      movement: 0,
      deadline: 0,
      hearing: 0,
      finance: 0,
      communication: 0,
      time_entry: 0,
    };
    for (const ev of events) {
      counts[ev.kind] += 1;
    }

    return {
      caseItem,
      counts,
      totalEvents: events.length,
      events,
    };
  }
}
