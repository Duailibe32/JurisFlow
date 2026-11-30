import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import {
  formatCpfOrCnpj,
  isValidCpfOrCnpj,
  normalizeNameForSearch,
  onlyDigits,
} from '@core/validators';
import type {
  ClientCreateInput,
  ClientDetailDto,
  ClientSummaryDto,
  ClientUpdateInput,
  ConflictAlertDto,
} from '@shared/schemas/legal';
import type { AuditService } from '@services/auditService';

interface RawClientRow {
  id: string;
  internal_code: string;
  person_type: 'PF' | 'PJ';
  full_name: string;
  social_name: string;
  cpf_cnpj_normalized: string | null;
  rg: string;
  rg_issuer: string;
  birth_date: string | null;
  nationality: string;
  marital_status: string;
  profession: string;
  address_json: string;
  cep: string;
  legal_representative: string;
  lead_source: string;
  first_attendance_at: string | null;
  status: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export class ClientsService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public checkDuplicatesAndConflicts(
    sqlite: Database.Database,
    params: { fullName: string; cpfCnpj: string; excludeClientId?: string },
  ): ConflictAlertDto[] {
    const alerts: ConflictAlertDto[] = [];
    const cpfDigits = onlyDigits(params.cpfCnpj);
    const normName = normalizeNameForSearch(params.fullName);

    if (cpfDigits) {
      const existingCpf = sqlite
        .prepare(
          `SELECT id, full_name, internal_code
           FROM clients
           WHERE cpf_cnpj_normalized = ? AND deleted_at IS NULL`,
        )
        .get(cpfDigits) as { id: string; full_name: string; internal_code: string } | undefined;

      if (existingCpf && existingCpf.id !== params.excludeClientId) {
        alerts.push({
          type: 'exact_cpf',
          severity: 'danger',
          message: `CPF/CNPJ já cadastrado para ${existingCpf.full_name} (${existingCpf.internal_code}).`,
          relatedId: existingCpf.id,
          relatedLabel: existingCpf.full_name,
        });
      }

      const adverseByCpf = sqlite
        .prepare(
          `SELECT cp.id, cp.name, cp.role_in_case, lc.id AS case_id, lc.title AS case_title, c.full_name AS client_name
           FROM case_parties cp
           JOIN legal_cases lc ON lc.id = cp.case_id
           JOIN clients c ON c.id = lc.client_id
           WHERE cp.cpf_cnpj_normalized = ? AND lc.deleted_at IS NULL AND cp.role_in_case IN ('adverse', 'defendant')`,
        )
        .all(cpfDigits) as Array<{
        id: string;
        name: string;
        case_id: string;
        case_title: string;
        client_name: string;
      }>;

      for (const adv of adverseByCpf) {
        if (adv.client_name && params.excludeClientId) {
          // Mesmo se excluindo o próprio cliente, parte adversa com mesmo CPF é conflito crítico
        }
        alerts.push({
          type: 'adverse_party',
          severity: 'danger',
          message: `Possível conflito de interesses: CPF/CNPJ consta como parte adversa (${adv.name}) no caso "${adv.case_title}" do cliente ${adv.client_name}.`,
          relatedId: adv.case_id,
          relatedLabel: adv.case_title,
        });
      }
    }

    if (normName.length >= 4) {
      const allClients = sqlite
        .prepare(
          `SELECT id, internal_code, full_name, cpf_cnpj_normalized
           FROM clients
           WHERE deleted_at IS NULL`,
        )
        .all() as Array<{
        id: string;
        internal_code: string;
        full_name: string;
        cpf_cnpj_normalized: string | null;
      }>;

      for (const c of allClients) {
        if (c.id === params.excludeClientId) continue;
        const otherNorm = normalizeNameForSearch(c.full_name);
        if (otherNorm === normName && (!cpfDigits || c.cpf_cnpj_normalized !== cpfDigits)) {
          alerts.push({
            type: 'similar_name',
            severity: 'warning',
            message: `Nome idêntico ao cliente já cadastrado ${c.full_name} (${c.internal_code}). Verifique se não é duplicidade.`,
            relatedId: c.id,
            relatedLabel: c.full_name,
          });
        }
      }

      const parties = sqlite
        .prepare(
          `SELECT cp.id, cp.name, cp.role_in_case, lc.id AS case_id, lc.title AS case_title, c.full_name AS client_name
           FROM case_parties cp
           JOIN legal_cases lc ON lc.id = cp.case_id
           JOIN clients c ON c.id = lc.client_id
           WHERE lc.deleted_at IS NULL AND cp.role_in_case IN ('adverse', 'defendant')`,
        )
        .all() as Array<{
        id: string;
        name: string;
        case_id: string;
        case_title: string;
        client_name: string;
      }>;

      for (const p of parties) {
        if (normalizeNameForSearch(p.name) === normName) {
          alerts.push({
            type: 'adverse_party',
            severity: 'warning',
            message: `Atenção (conflito potencial): "${p.name}" aparece como parte adversa no caso "${p.case_title}" (cliente ${p.client_name}).`,
            relatedId: p.case_id,
            relatedLabel: p.case_title,
          });
        }
      }
    }

    return alerts;
  }

  public list(
    sqlite: Database.Database,
    query: { search: string; status: string; legalAreaId?: string },
  ): ClientSummaryDto[] {
    const rows = sqlite
      .prepare(
        `SELECT * FROM clients
         WHERE deleted_at IS NULL
         ORDER BY full_name COLLATE NOCASE ASC`,
      )
      .all() as RawClientRow[];

    const searchNorm = normalizeNameForSearch(query.search);
    const searchDigits = onlyDigits(query.search);

    const contactsRows = sqlite
      .prepare(
        `SELECT client_id, contact_type, value, is_primary
         FROM client_contacts
         ORDER BY is_primary DESC, created_at ASC`,
      )
      .all() as Array<{
      client_id: string;
      contact_type: string;
      value: string;
      is_primary: number;
    }>;

    const caseAreaRows = sqlite
      .prepare(
        `SELECT lc.client_id, la.id AS area_id, la.name AS area_name, la.color_hex
         FROM legal_cases lc
         JOIN legal_areas la ON la.id = lc.legal_area_id
         WHERE lc.deleted_at IS NULL`,
      )
      .all() as Array<{
      client_id: string;
      area_id: string;
      area_name: string;
      color_hex: string;
    }>;

    const contactsByClient = new Map<string, typeof contactsRows>();
    for (const c of contactsRows) {
      const list = contactsByClient.get(c.client_id) ?? [];
      list.push(c);
      contactsByClient.set(c.client_id, list);
    }

    const casesByClient = new Map<
      string,
      { count: number; areas: Map<string, { id: string; name: string; colorHex: string }> }
    >();
    for (const row of caseAreaRows) {
      const entry = casesByClient.get(row.client_id) ?? {
        count: 0,
        areas: new Map(),
      };
      entry.count += 1;
      entry.areas.set(row.area_id, {
        id: row.area_id,
        name: row.area_name,
        colorHex: row.color_hex,
      });
      casesByClient.set(row.client_id, entry);
    }

    const results: ClientSummaryDto[] = [];
    for (const r of rows) {
      if (query.status !== 'all' && r.status !== query.status) continue;

      const cContacts = contactsByClient.get(r.id) ?? [];
      const caseInfo = casesByClient.get(r.id);
      const areasList = caseInfo ? Array.from(caseInfo.areas.values()) : [];

      if (query.legalAreaId && !areasList.some((a) => a.id === query.legalAreaId)) {
        continue;
      }

      if (searchNorm || searchDigits) {
        const nameHit = searchNorm
          ? normalizeNameForSearch(r.full_name).includes(searchNorm) ||
            normalizeNameForSearch(r.social_name).includes(searchNorm) ||
            r.internal_code.toLowerCase().includes(searchNorm)
          : false;
        const cpfHit =
          searchDigits.length >= 2 && r.cpf_cnpj_normalized
            ? r.cpf_cnpj_normalized.includes(searchDigits)
            : false;
        const contactHit = cContacts.some(
          (ct) =>
            normalizeNameForSearch(ct.value).includes(searchNorm) ||
            (searchDigits.length >= 2 && onlyDigits(ct.value).includes(searchDigits)),
        );
        if (!nameHit && !cpfHit && !contactHit) continue;
      }

      const phone =
        cContacts.find((c) => c.contact_type === 'whatsapp' || c.contact_type === 'phone')
          ?.value ?? '';
      const email = cContacts.find((c) => c.contact_type === 'email')?.value ?? '';

      results.push({
        id: r.id,
        internalCode: r.internal_code,
        personType: r.person_type,
        fullName: r.full_name,
        socialName: r.social_name,
        cpfCnpjFormatted: r.cpf_cnpj_normalized
          ? formatCpfOrCnpj(r.cpf_cnpj_normalized)
          : '',
        primaryPhone: phone,
        primaryEmail: email,
        status: r.status,
        casesCount: caseInfo?.count ?? 0,
        areas: areasList,
        createdAt: r.created_at,
      });
    }

    return results;
  }

  public getById(sqlite: Database.Database, id: string): ClientDetailDto {
    const r = sqlite
      .prepare('SELECT * FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(id) as RawClientRow | undefined;

    if (!r) {
      throw new AppError('NOT_FOUND', 'Cliente não encontrado.');
    }

    const contacts = sqlite
      .prepare(
        `SELECT id, contact_type, value, label, is_primary
         FROM client_contacts
         WHERE client_id = ?
         ORDER BY is_primary DESC, created_at ASC`,
      )
      .all(id) as Array<{
      id: string;
      contact_type: 'phone' | 'whatsapp' | 'email' | 'other';
      value: string;
      label: string;
      is_primary: number;
    }>;

    const caseAreaRows = sqlite
      .prepare(
        `SELECT la.id AS area_id, la.name AS area_name, la.color_hex
         FROM legal_cases lc
         JOIN legal_areas la ON la.id = lc.legal_area_id
         WHERE lc.client_id = ? AND lc.deleted_at IS NULL`,
      )
      .all(id) as Array<{ area_id: string; area_name: string; color_hex: string }>;

    const areaMap = new Map<string, { id: string; name: string; colorHex: string }>();
    for (const a of caseAreaRows) {
      areaMap.set(a.area_id, { id: a.area_id, name: a.area_name, colorHex: a.color_hex });
    }

    let parsedAddress: string;
    try {
      const parsed: unknown = JSON.parse(r.address_json);
      parsedAddress = typeof parsed === 'string' ? parsed : '';
    } catch {
      parsedAddress = r.address_json;
    }

    const conflicts = this.checkDuplicatesAndConflicts(sqlite, {
      fullName: r.full_name,
      cpfCnpj: r.cpf_cnpj_normalized ?? '',
      excludeClientId: r.id,
    });

    const phone =
      contacts.find((c) => c.contact_type === 'whatsapp' || c.contact_type === 'phone')
        ?.value ?? '';
    const email = contacts.find((c) => c.contact_type === 'email')?.value ?? '';

    return {
      id: r.id,
      internalCode: r.internal_code,
      personType: r.person_type,
      fullName: r.full_name,
      socialName: r.social_name,
      cpfCnpjNormalized: r.cpf_cnpj_normalized,
      cpfCnpjFormatted: r.cpf_cnpj_normalized ? formatCpfOrCnpj(r.cpf_cnpj_normalized) : '',
      primaryPhone: phone,
      primaryEmail: email,
      rg: r.rg,
      rgIssuer: r.rg_issuer,
      birthDate: r.birth_date,
      nationality: r.nationality,
      maritalStatus: r.marital_status,
      profession: r.profession,
      address: parsedAddress,
      cep: r.cep,
      legalRepresentative: r.legal_representative,
      leadSource: r.lead_source,
      firstAttendanceAt: r.first_attendance_at,
      status: r.status,
      notes: r.notes,
      casesCount: caseAreaRows.length,
      areas: Array.from(areaMap.values()),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      contacts: contacts.map((c) => ({
        id: c.id,
        contactType: c.contact_type,
        value: c.value,
        label: c.label,
        isPrimary: c.is_primary === 1,
      })),
      conflicts,
    };
  }

  public create(
    sqlite: Database.Database,
    userId: string,
    input: ClientCreateInput,
  ): ClientDetailDto {
    const cpfDigits = onlyDigits(input.cpfCnpj);
    if (cpfDigits) {
      if (!isValidCpfOrCnpj(cpfDigits)) {
        throw new AppError(
          'VALIDATION_ERROR',
          'CPF ou CNPJ inválido. Confira os dígitos informados.',
        );
      }
      const existing = sqlite
        .prepare(
          'SELECT id, full_name FROM clients WHERE cpf_cnpj_normalized = ? AND deleted_at IS NULL',
        )
        .get(cpfDigits) as { id: string; full_name: string } | undefined;
      if (existing) {
        throw new AppError(
          'CONFLICT',
          `Já existe um cliente cadastrado com este CPF/CNPJ: ${existing.full_name}.`,
        );
      }
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = sqlite.transaction(() => {
      const codePrefixRow = sqlite
        .prepare('SELECT client_code_format FROM office_settings WHERE id = ?')
        .get('default-office') as { client_code_format: string } | undefined;
      const format = codePrefixRow?.client_code_format ?? 'CLI-0001';
      const prefix = format.replace(/\d+$/, '') || 'CLI-';
      const padLen = Math.max(4, format.match(/\d+$/)?.[0]?.length ?? 4);

      const countRow = sqlite.prepare('SELECT COUNT(*) AS total FROM clients').get() as {
        total: number;
      };
      let seq = countRow.total + 1;
      let internalCode = `${prefix}${String(seq).padStart(padLen, '0')}`;
      while (
        sqlite.prepare('SELECT id FROM clients WHERE internal_code = ?').get(internalCode)
      ) {
        seq += 1;
        internalCode = `${prefix}${String(seq).padStart(padLen, '0')}`;
      }

      sqlite
        .prepare(
          `INSERT INTO clients (
            id, internal_code, person_type, full_name, social_name, cpf_cnpj_normalized,
            rg, rg_issuer, birth_date, nationality, marital_status, profession,
            address_json, cep, legal_representative, lead_source, first_attendance_at,
            status, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          internalCode,
          input.personType,
          input.fullName,
          input.socialName,
          cpfDigits || null,
          input.rg,
          input.rgIssuer,
          input.birthDate,
          input.nationality,
          input.maritalStatus,
          input.profession,
          JSON.stringify(input.address),
          input.cep,
          input.legalRepresentative,
          input.leadSource,
          input.firstAttendanceAt ?? now.slice(0, 10),
          input.status,
          input.notes,
          now,
          now,
        );

      const insertContact = sqlite.prepare(
        `INSERT INTO client_contacts (id, client_id, contact_type, value, label, is_primary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const ct of input.contacts) {
        insertContact.run(
          crypto.randomUUID(),
          id,
          ct.contactType,
          ct.value,
          ct.label,
          ct.isPrimary ? 1 : 0,
          now,
        );
      }

      this.audit.append(sqlite, {
        userId,
        action: 'client.created',
        entityType: 'clients',
        entityId: id,
        summary: { internalCode, personType: input.personType },
      });
    });

    tx();
    return this.getById(sqlite, id);
  }

  public update(
    sqlite: Database.Database,
    userId: string,
    input: ClientUpdateInput,
  ): ClientDetailDto {
    const current = sqlite
      .prepare('SELECT id FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(input.id) as { id: string } | undefined;
    if (!current) {
      throw new AppError('NOT_FOUND', 'Cliente não encontrado.');
    }

    const cpfDigits = onlyDigits(input.cpfCnpj);
    if (cpfDigits) {
      if (!isValidCpfOrCnpj(cpfDigits)) {
        throw new AppError('VALIDATION_ERROR', 'CPF ou CNPJ inválido.');
      }
      const dup = sqlite
        .prepare(
          'SELECT id, full_name FROM clients WHERE cpf_cnpj_normalized = ? AND id != ? AND deleted_at IS NULL',
        )
        .get(cpfDigits, input.id) as { id: string; full_name: string } | undefined;
      if (dup) {
        throw new AppError(
          'CONFLICT',
          `CPF/CNPJ já pertence a outro cliente (${dup.full_name}).`,
        );
      }
    }

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE clients
           SET person_type = ?, full_name = ?, social_name = ?, cpf_cnpj_normalized = ?,
               rg = ?, rg_issuer = ?, birth_date = ?, nationality = ?, marital_status = ?,
               profession = ?, address_json = ?, cep = ?, legal_representative = ?,
               lead_source = ?, first_attendance_at = ?, status = ?, notes = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.personType,
          input.fullName,
          input.socialName,
          cpfDigits || null,
          input.rg,
          input.rgIssuer,
          input.birthDate,
          input.nationality,
          input.maritalStatus,
          input.profession,
          JSON.stringify(input.address),
          input.cep,
          input.legalRepresentative,
          input.leadSource,
          input.firstAttendanceAt,
          input.status,
          input.notes,
          now,
          input.id,
        );

      sqlite.prepare('DELETE FROM client_contacts WHERE client_id = ?').run(input.id);
      const insertContact = sqlite.prepare(
        `INSERT INTO client_contacts (id, client_id, contact_type, value, label, is_primary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const ct of input.contacts) {
        insertContact.run(
          crypto.randomUUID(),
          input.id,
          ct.contactType,
          ct.value,
          ct.label,
          ct.isPrimary ? 1 : 0,
          now,
        );
      }

      this.audit.append(sqlite, {
        userId,
        action: 'client.updated',
        entityType: 'clients',
        entityId: input.id,
        summary: { status: input.status },
      });
    });

    tx();
    return this.getById(sqlite, input.id);
  }

  public archive(sqlite: Database.Database, userId: string, id: string): void {
    const existing = sqlite
      .prepare('SELECT id FROM clients WHERE id = ? AND deleted_at IS NULL')
      .get(id) as { id: string } | undefined;
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Cliente não encontrado.');
    }

    const now = new Date().toISOString();
    sqlite
      .prepare("UPDATE clients SET status = 'archived', updated_at = ? WHERE id = ?")
      .run(now, id);

    this.audit.append(sqlite, {
      userId,
      action: 'client.archived',
      entityType: 'clients',
      entityId: id,
      summary: { status: 'archived' },
    });
  }
}
