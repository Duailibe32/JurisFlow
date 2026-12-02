import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import { hasPermission, type PermissionCode } from '@security/rbac';
import type { RoleCode } from '@shared/schemas/auth';
import type { GlobalSearchHitDto } from '@shared/schemas/productivity';

type SearchEntityType = GlobalSearchHitDto['entityType'];

const ENTITY_PERMISSION: Record<SearchEntityType, PermissionCode> = {
  client: 'clients:read',
  case: 'cases:read',
  process: 'processes:read',
  document: 'documents:read',
  deadline: 'deadlines:read',
  appointment: 'clients:read',
  template: 'documents:read',
};

const ENTITY_ROUTE: Record<SearchEntityType, string> = {
  client: '/clients',
  case: '/cases',
  process: '/processes',
  document: '/documents',
  deadline: '/deadlines',
  appointment: '/appointments',
  template: '/petitions',
};

export function sanitizeFtsQuery(rawQuery: string): string | null {
  const tokens = rawQuery
    .normalize('NFKC')
    .replace(/["'*(){}[\]:^\\/-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}\p{N}_]/gu, ''))
    .filter((t) => t.length > 0)
    .slice(0, 12);

  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

export class SearchService {
  /**
   * Reconstrói o índice FTS5 (`global_search_fts`) com dados correntes do escritório, incluindo OCR.
   */
  public rebuildIndex(sqlite: Database.Database): number {
    let indexed = 0;

    const tx = sqlite.transaction(() => {
      sqlite.exec('DELETE FROM global_search_fts');

      const insert = sqlite.prepare(`
        INSERT INTO global_search_fts (entity_type, entity_id, title, subtitle, body_text)
        VALUES (?, ?, ?, ?, ?)
      `);

      const clients = sqlite
        .prepare(
          `SELECT id, internal_code, full_name, social_name, cpf_cnpj_normalized, profession, notes
           FROM clients WHERE deleted_at IS NULL`,
        )
        .all() as Array<{
        id: string;
        internal_code: string;
        full_name: string;
        social_name: string;
        cpf_cnpj_normalized: string | null;
        profession: string;
        notes: string;
      }>;
      for (const c of clients) {
        insert.run(
          'client',
          c.id,
          c.full_name,
          `Cliente ${c.internal_code}${c.cpf_cnpj_normalized ? ` · ${c.cpf_cnpj_normalized}` : ''}`,
          `${c.social_name} ${c.profession} ${c.notes}`,
        );
        indexed += 1;
      }

      const cases = sqlite
        .prepare(
          `SELECT lc.id, lc.case_code, lc.title, lc.demand_type, lc.facts_summary, c.full_name AS client_name
           FROM legal_cases lc
           LEFT JOIN clients c ON c.id = lc.client_id
           WHERE lc.deleted_at IS NULL`,
        )
        .all() as Array<{
        id: string;
        case_code: string;
        title: string;
        demand_type: string;
        facts_summary: string;
        client_name: string | null;
      }>;
      for (const lc of cases) {
        insert.run(
          'case',
          lc.id,
          lc.title,
          `Caso ${lc.case_code}${lc.client_name ? ` · ${lc.client_name}` : ''}`,
          `${lc.demand_type} ${lc.facts_summary}`,
        );
        indexed += 1;
      }

      const processes = sqlite
        .prepare(
          `SELECT id, cnj_number, admin_number, court_or_organ, vara_or_unit, subject, parties_summary
           FROM processes WHERE deleted_at IS NULL`,
        )
        .all() as Array<{
        id: string;
        cnj_number: string;
        admin_number: string;
        court_or_organ: string;
        vara_or_unit: string;
        subject: string;
        parties_summary: string;
      }>;
      for (const p of processes) {
        const numberLabel = p.cnj_number || p.admin_number || 'Sem número';
        insert.run(
          'process',
          p.id,
          numberLabel,
          `${p.court_or_organ} ${p.vara_or_unit}`.trim(),
          `${p.subject} ${p.parties_summary}`,
        );
        indexed += 1;
      }

      const docs = sqlite
        .prepare(
          `SELECT d.id, d.original_filename,
                  COALESCE(dl.standardized_name, d.original_filename) AS display_name,
                  COALESCE(dc.confirmed_doc_type, dc.suggested_doc_type, '') AS doc_type,
                  c.full_name AS client_name,
                  COALESCE((SELECT o.full_text FROM ocr_results o WHERE o.document_id = d.id ORDER BY o.created_at DESC LIMIT 1), '') AS ocr_text
           FROM documents d
           LEFT JOIN document_links dl ON dl.document_id = d.id AND dl.is_primary = 1 AND dl.deleted_at IS NULL
           LEFT JOIN document_classifications dc ON dc.document_id = d.id
           LEFT JOIN clients c ON c.id = dl.client_id
           WHERE d.deleted_at IS NULL`,
        )
        .all() as Array<{
        id: string;
        original_filename: string;
        display_name: string;
        doc_type: string;
        client_name: string | null;
        ocr_text: string;
      }>;
      for (const d of docs) {
        insert.run(
          'document',
          d.id,
          d.display_name,
          `Documento ${d.doc_type}${d.client_name ? ` · ${d.client_name}` : ''}`,
          `${d.original_filename} ${d.ocr_text.slice(0, 20000)}`,
        );
        indexed += 1;
      }

      const deadlines = sqlite
        .prepare(
          `SELECT id, title, counting_regime, calculated_due_at, notes
           FROM deadlines WHERE deleted_at IS NULL`,
        )
        .all() as Array<{
        id: string;
        title: string;
        counting_regime: string;
        calculated_due_at: string;
        notes: string;
      }>;
      for (const dl of deadlines) {
        insert.run(
          'deadline',
          dl.id,
          dl.title,
          `Prazo (${dl.counting_regime}) · Vencimento ${dl.calculated_due_at}`,
          dl.notes,
        );
        indexed += 1;
      }

      const appointments = sqlite
        .prepare(
          `SELECT a.id, a.title, a.prospect_name, a.summary, a.facts_text, a.audio_transcript, c.full_name AS client_name
           FROM appointments a
           LEFT JOIN clients c ON c.id = a.client_id`,
        )
        .all() as Array<{
        id: string;
        title: string;
        prospect_name: string;
        summary: string;
        facts_text: string;
        audio_transcript: string;
        client_name: string | null;
      }>;
      for (const ap of appointments) {
        insert.run(
          'appointment',
          ap.id,
          ap.title,
          `Atendimento · ${ap.client_name ?? ap.prospect_name}`,
          `${ap.summary} ${ap.facts_text} ${ap.audio_transcript}`,
        );
        indexed += 1;
      }

      const templates = sqlite
        .prepare(
          `SELECT id, name, category, description, body_template
           FROM document_templates WHERE is_active = 1`,
        )
        .all() as Array<{
        id: string;
        name: string;
        category: string;
        description: string;
        body_template: string;
      }>;
      for (const tpl of templates) {
        insert.run(
          'template',
          tpl.id,
          tpl.name,
          `Modelo (${tpl.category})`,
          `${tpl.description} ${tpl.body_template.slice(0, 4000)}`,
        );
        indexed += 1;
      }
    });

    tx();
    return indexed;
  }

  /**
   * Busca global FTS5 sem acentos, aplicando estritamente RBAC pelo perfil do usuário logado.
   */
  public search(
    sqlite: Database.Database,
    roleCode: RoleCode,
    input: { query: string; limit?: number; entityTypes?: SearchEntityType[] },
  ): GlobalSearchHitDto[] {
    const ftsQuery = sanitizeFtsQuery(input.query);
    if (!ftsQuery) {
      return [];
    }

    const allowedTypes = (Object.keys(ENTITY_PERMISSION) as SearchEntityType[]).filter((type) => {
      if (input.entityTypes && input.entityTypes.length > 0 && !input.entityTypes.includes(type)) {
        return false;
      }
      return hasPermission(roleCode, ENTITY_PERMISSION[type]);
    });

    if (allowedTypes.length === 0) {
      return [];
    }

    const placeholders = allowedTypes.map(() => '?').join(', ');
    const limit = input.limit ?? 25;

    let rows: Array<{
      entity_type: SearchEntityType;
      entity_id: string;
      title: string;
      subtitle: string;
      snippet: string;
      rank: number;
    }> = [];
    try {
      rows = sqlite
        .prepare(
          `SELECT entity_type, entity_id, title, subtitle,
                  snippet(global_search_fts, 4, '[', ']', '...', 18) AS snippet,
                  bm25(global_search_fts, 2.5, 1.5, 1.0) AS rank
           FROM global_search_fts
           WHERE global_search_fts MATCH ?
             AND entity_type IN (${placeholders})
           ORDER BY rank ASC
           LIMIT ?`,
        )
        .all(ftsQuery, ...allowedTypes, limit) as typeof rows;
    } catch {
      throw new AppError('INTERNAL_ERROR', 'A pesquisa está indisponível. Tente novamente.');
    }

    return rows.map((r) => ({
      entityType: r.entity_type,
      entityId: r.entity_id,
      title: r.title,
      subtitle: r.subtitle,
      snippet: r.snippet || r.subtitle,
      routeTarget: ENTITY_ROUTE[r.entity_type] ?? '/',
      rank: r.rank,
    }));
  }
}
