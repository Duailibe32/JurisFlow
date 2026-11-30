import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { normalizeNameForSearch, onlyDigits } from '@core/validators';
import type {
  CaseCreateInput,
  CasePartyDto,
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
}
