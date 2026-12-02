import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { AppError } from '@shared/errors';
import type { CaseChecklistDto, ChecklistTemplateDto } from '@shared/schemas/documents';
import type { AuditService } from '@services/auditService';

export class ChecklistsService {
  private readonly audit: AuditService;

  public constructor(audit: AuditService) {
    this.audit = audit;
  }

  public listTemplates(sqlite: Database.Database): ChecklistTemplateDto[] {
    const tpls = sqlite
      .prepare(
        `SELECT ct.id, ct.legal_area_id, la.name AS legal_area_name, ct.demand_type, ct.name, ct.description
         FROM checklist_templates ct
         JOIN legal_areas la ON la.id = ct.legal_area_id
         WHERE ct.is_active = 1
         ORDER BY la.sort_order ASC, ct.name ASC`,
      )
      .all() as Array<{
      id: string;
      legal_area_id: string;
      legal_area_name: string;
      demand_type: string;
      name: string;
      description: string;
    }>;

    const itemRows = sqlite
      .prepare(
        `SELECT id, template_id, doc_type_code, title, requirement_level, sort_order
         FROM checklist_items
         ORDER BY sort_order ASC`,
      )
      .all() as Array<{
      id: string;
      template_id: string;
      doc_type_code: string;
      title: string;
      requirement_level: string;
      sort_order: number;
    }>;

    const itemsByTpl = new Map<string, ChecklistTemplateDto['items']>();
    for (const item of itemRows) {
      const list = itemsByTpl.get(item.template_id) ?? [];
      list.push({
        id: item.id,
        docTypeCode: item.doc_type_code,
        title: item.title,
        requirementLevel: item.requirement_level,
        sortOrder: item.sort_order,
      });
      itemsByTpl.set(item.template_id, list);
    }

    return tpls.map((t) => ({
      id: t.id,
      legalAreaId: t.legal_area_id,
      legalAreaName: t.legal_area_name,
      demandType: t.demand_type,
      name: t.name,
      description: t.description,
      items: itemsByTpl.get(t.id) ?? [],
    }));
  }

  public applyTemplateToCase(
    sqlite: Database.Database,
    userId: string,
    caseId: string,
    templateId: string,
  ): CaseChecklistDto {
    const caseRow = sqlite
      .prepare('SELECT id FROM legal_cases WHERE id = ? AND deleted_at IS NULL')
      .get(caseId) as { id: string } | undefined;
    if (!caseRow) throw new AppError('NOT_FOUND', 'Caso jurídico não encontrado.');

    const tpl = sqlite
      .prepare('SELECT id, name FROM checklist_templates WHERE id = ?')
      .get(templateId) as { id: string; name: string } | undefined;
    if (!tpl) throw new AppError('NOT_FOUND', 'Modelo de checklist não encontrado.');

    const tplItems = sqlite
      .prepare(
        `SELECT id, title, doc_type_code, requirement_level
         FROM checklist_items
         WHERE template_id = ?
         ORDER BY sort_order ASC`,
      )
      .all(templateId) as Array<{
      id: string;
      title: string;
      doc_type_code: string;
      requirement_level: string;
    }>;

    // Verificar documentos já aprovados e vinculados a este caso
    const existingDocs = sqlite
      .prepare(
        `SELECT dl.document_id, dc.confirmed_doc_type, dc.suggested_doc_type
         FROM document_links dl
         JOIN documents d ON d.id = dl.document_id
         LEFT JOIN document_classifications dc ON dc.document_id = d.id
         WHERE dl.case_id = ? AND dl.deleted_at IS NULL AND d.deleted_at IS NULL`,
      )
      .all(caseId) as Array<{
      document_id: string;
      confirmed_doc_type: string | null;
      suggested_doc_type: string | null;
    }>;

    const now = new Date().toISOString();
    const tx = sqlite.transaction(() => {
      const existingCc = sqlite
        .prepare('SELECT id FROM case_checklists WHERE case_id = ?')
        .get(caseId) as { id: string } | undefined;

      const ccId = existingCc?.id ?? crypto.randomUUID();
      if (existingCc) {
        sqlite
          .prepare('UPDATE case_checklists SET template_id = ?, updated_at = ? WHERE id = ?')
          .run(templateId, now, ccId);
        sqlite.prepare('DELETE FROM case_checklist_items WHERE case_checklist_id = ?').run(ccId);
      } else {
        sqlite
          .prepare(
            `INSERT INTO case_checklists (id, case_id, template_id, completion_percent, updated_at)
             VALUES (?, ?, ?, 0, ?)`,
          )
          .run(ccId, caseId, templateId, now);
      }

      const insItem = sqlite.prepare(
        `INSERT INTO case_checklist_items (
          id, case_checklist_id, checklist_item_id, title, doc_type_code,
          requirement_level, status, linked_document_id, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const item of tplItems) {
        const matchedDoc = existingDocs.find(
          (d) => (d.confirmed_doc_type ?? d.suggested_doc_type) === item.doc_type_code,
        );
        insItem.run(
          crypto.randomUUID(),
          ccId,
          item.id,
          item.title,
          item.doc_type_code,
          item.requirement_level,
          matchedDoc ? 'provided' : 'missing',
          matchedDoc?.document_id ?? null,
          now,
        );
      }

      this.recalculatePercent(sqlite, ccId);

      this.audit.append(sqlite, {
        userId,
        action: 'checklist.applied',
        entityType: 'case_checklists',
        entityId: ccId,
        summary: { caseId, templateName: tpl.name },
      });
    });

    tx();
    const loaded = this.getCaseChecklist(sqlite, caseId);
    if (!loaded) throw new AppError('INTERNAL_ERROR', 'Falha ao carregar checklist.');
    return loaded;
  }

  public syncWithApprovedDocument(
    sqlite: Database.Database,
    caseId: string,
    docTypeCode: string,
    documentId: string,
  ): void {
    const cc = sqlite
      .prepare('SELECT id FROM case_checklists WHERE case_id = ?')
      .get(caseId) as { id: string } | undefined;
    if (!cc) return;

    const now = new Date().toISOString();
    sqlite
      .prepare(
        `UPDATE case_checklist_items
         SET status = 'provided', linked_document_id = ?, updated_at = ?
         WHERE case_checklist_id = ? AND doc_type_code = ? AND status = 'missing'`,
      )
      .run(documentId, now, cc.id, docTypeCode);

    this.recalculatePercent(sqlite, cc.id);
  }

  public toggleItemStatus(
    sqlite: Database.Database,
    itemId: string,
    status: 'missing' | 'provided' | 'not_applicable',
    linkedDocumentId?: string | null,
  ): CaseChecklistDto {
    const row = sqlite
      .prepare(
        `SELECT cci.case_checklist_id, cc.case_id
         FROM case_checklist_items cci
         JOIN case_checklists cc ON cc.id = cci.case_checklist_id
         WHERE cci.id = ?`,
      )
      .get(itemId) as { case_checklist_id: string; case_id: string } | undefined;

    if (!row) throw new AppError('NOT_FOUND', 'Item de checklist não encontrado.');

    const now = new Date().toISOString();
    const txToggle = sqlite.transaction(() => {
      sqlite
        .prepare(
          `UPDATE case_checklist_items
           SET status = ?, linked_document_id = COALESCE(?, linked_document_id), updated_at = ?
           WHERE id = ?`,
        )
        .run(status, linkedDocumentId ?? null, now, itemId);

      this.recalculatePercent(sqlite, row.case_checklist_id);
    });
    txToggle();
    const updated = this.getCaseChecklist(sqlite, row.case_id);
    if (!updated) throw new AppError('NOT_FOUND', 'Checklist não encontrado.');
    return updated;
  }

  public addCustomItem(
    sqlite: Database.Database,
    input: {
      caseChecklistId: string;
      title: string;
      docTypeCode: string;
      requirementLevel: 'suggested' | 'conditional' | 'mandatory_by_user';
    },
  ): CaseChecklistDto {
    const cc = sqlite
      .prepare('SELECT id, case_id FROM case_checklists WHERE id = ?')
      .get(input.caseChecklistId) as { id: string; case_id: string } | undefined;
    if (!cc) throw new AppError('NOT_FOUND', 'Checklist do caso não encontrado.');

    const now = new Date().toISOString();
    const txAdd = sqlite.transaction(() => {
      sqlite
        .prepare(
          `INSERT INTO case_checklist_items (
            id, case_checklist_id, checklist_item_id, title, doc_type_code,
            requirement_level, status, linked_document_id, updated_at
          ) VALUES (?, ?, NULL, ?, ?, ?, 'missing', NULL, ?)`,
        )
        .run(crypto.randomUUID(), cc.id, input.title, input.docTypeCode, input.requirementLevel, now);

      this.recalculatePercent(sqlite, cc.id);
    });
    txAdd();
    const updated = this.getCaseChecklist(sqlite, cc.case_id);
    if (!updated) throw new AppError('NOT_FOUND', 'Checklist não encontrado.');
    return updated;
  }

  public getCaseChecklist(sqlite: Database.Database, caseId: string): CaseChecklistDto | null {
    const cc = sqlite
      .prepare(
        `SELECT cc.id, cc.case_id, cc.template_id, ct.name AS template_name, cc.completion_percent
         FROM case_checklists cc
         LEFT JOIN checklist_templates ct ON ct.id = cc.template_id
         WHERE cc.case_id = ?`,
      )
      .get(caseId) as
      | {
          id: string;
          case_id: string;
          template_id: string | null;
          template_name: string | null;
          completion_percent: number;
        }
      | undefined;

    if (!cc) return null;

    const items = sqlite
      .prepare(
        `SELECT id, title, doc_type_code, requirement_level, status, linked_document_id
         FROM case_checklist_items
         WHERE case_checklist_id = ?
         ORDER BY rowid ASC`,
      )
      .all(cc.id) as Array<{
      id: string;
      title: string;
      doc_type_code: string;
      requirement_level: 'suggested' | 'conditional' | 'mandatory_by_user';
      status: 'missing' | 'provided' | 'not_applicable';
      linked_document_id: string | null;
    }>;

    const clientRow = sqlite
      .prepare(
        `SELECT c.full_name
         FROM legal_cases lc
         JOIN clients c ON c.id = lc.client_id
         WHERE lc.id = ?`,
      )
      .get(caseId) as { full_name: string } | undefined;

    const missingItems = items.filter((i) => i.status === 'missing');
    const missingMessage =
      missingItems.length === 0
        ? 'Documentação completa para este checklist.'
        : [
            `Olá${clientRow?.full_name ? `, ${clientRow.full_name}` : ''}! Para darmos continuidade ao seu atendimento, precisamos apenas dos seguintes documentos faltantes:`,
            '',
            ...missingItems.map((m, idx) => `${idx + 1}. ${m.title}`),
            '',
            'Você pode enviar por aqui em foto nítida ou PDF. Agradecemos a atenção!',
          ].join('\n');

    return {
      id: cc.id,
      caseId: cc.case_id,
      templateId: cc.template_id,
      templateName: cc.template_name,
      completionPercent: cc.completion_percent,
      items: items.map((i) => ({
        id: i.id,
        title: i.title,
        docTypeCode: i.doc_type_code,
        requirementLevel: i.requirement_level,
        status: i.status,
        linkedDocumentId: i.linked_document_id,
      })),
      missingMessage,
    };
  }

  private recalculatePercent(sqlite: Database.Database, caseChecklistId: string): void {
    const items = sqlite
      .prepare(
        'SELECT status FROM case_checklist_items WHERE case_checklist_id = ?',
      )
      .all(caseChecklistId) as Array<{ status: string }>;

    const applicable = items.filter((i) => i.status !== 'not_applicable');
    const provided = applicable.filter((i) => i.status === 'provided').length;
    const pct = applicable.length === 0 ? 100 : Math.round((provided / applicable.length) * 100);

    sqlite
      .prepare('UPDATE case_checklists SET completion_percent = ?, updated_at = ? WHERE id = ?')
      .run(pct, new Date().toISOString(), caseChecklistId);
  }
}
