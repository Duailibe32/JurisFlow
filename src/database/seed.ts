import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { ROLE_DEFINITIONS, SYSTEM_PERMISSIONS } from '@security/rbac';
import type { RoleCode } from '@shared/schemas/auth';
import { SYSTEM_LETTERHEAD_PRESETS } from '@shared/templates/letterheadModel';
import {
  STUDIO_NATIVE_TEMPLATES,
  SYSTEM_DOCUMENT_KITS,
} from './seeds/studioTemplatesSeed';

export const DEFAULT_LEGAL_AREAS = [
  {
    code: 'previdenciario',
    name: 'Direito Previdenciário',
    folderSlug: 'Direito Previdenciário',
    colorHex: '#168B76',
    icon: 'Landmark',
    sortOrder: 1,
  },
  {
    code: 'consumidor',
    name: 'Direito do Consumidor',
    folderSlug: 'Direito do Consumidor',
    colorHex: '#2563EB',
    icon: 'ShoppingBag',
    sortOrder: 2,
  },
  {
    code: 'familia',
    name: 'Direito de Família',
    folderSlug: 'Direito de Família',
    colorHex: '#D97706',
    icon: 'Users',
    sortOrder: 3,
  },
  {
    code: 'civel',
    name: 'Direito Civil',
    folderSlug: 'Direito Civil',
    colorHex: '#263D57',
    icon: 'Scale',
    sortOrder: 4,
  },
  {
    code: 'trabalhista',
    name: 'Direito Trabalhista',
    folderSlug: 'Direito Trabalhista',
    colorHex: '#0F766E',
    icon: 'Briefcase',
    sortOrder: 5,
  },
  {
    code: 'criminal',
    name: 'Direito Criminal',
    folderSlug: 'Direito Criminal',
    colorHex: '#991B1B',
    icon: 'ShieldAlert',
    sortOrder: 6,
  },
  {
    code: 'administrativo',
    name: 'Direito Administrativo',
    folderSlug: 'Direito Administrativo',
    colorHex: '#4F46E5',
    icon: 'Building2',
    sortOrder: 7,
  },
  {
    code: 'tributario',
    name: 'Direito Tributário',
    folderSlug: 'Direito Tributário',
    colorHex: '#7C3AED',
    icon: 'Receipt',
    sortOrder: 8,
  },
  {
    code: 'empresarial',
    name: 'Direito Empresarial',
    folderSlug: 'Direito Empresarial',
    colorHex: '#14263D',
    icon: 'Building',
    sortOrder: 9,
  },
  {
    code: 'militar',
    name: 'Direito Militar',
    folderSlug: 'Direito Militar',
    colorHex: '#4B5563',
    icon: 'Shield',
    sortOrder: 10,
  },
] as const;

export const DEFAULT_KANBAN_STAGES = [
  { stageKey: 'new_attendance', name: 'Novo atendimento', colorHex: '#2563EB' },
  { stageKey: 'initial_analysis', name: 'Análise inicial', colorHex: '#4F46E5' },
  { stageKey: 'awaiting_docs', name: 'Aguardando documentação', colorHex: '#D97706' },
  { stageKey: 'docs_complete', name: 'Documentação completa', colorHex: '#168B76' },
  { stageKey: 'legal_analysis', name: 'Análise jurídica', colorHex: '#263D57' },
  { stageKey: 'petition_drafting', name: 'Elaboração da petição', colorHex: '#7C3AED' },
  { stageKey: 'review', name: 'Revisão', colorHex: '#9333EA' },
  { stageKey: 'ready_for_filing', name: 'Pronto para protocolo', colorHex: '#0D9488' },
  { stageKey: 'filed', name: 'Protocolado', colorHex: '#14263D' },
  { stageKey: 'awaiting_movement', name: 'Aguardando movimentação', colorHex: '#4B5563' },
  { stageKey: 'deadline_fulfillment', name: 'Cumprimento de prazo', colorHex: '#B91C1C' },
  { stageKey: 'hearing', name: 'Audiência', colorHex: '#B45309' },
  { stageKey: 'judgment', name: 'Sentença', colorHex: '#0F766E' },
  { stageKey: 'appeal', name: 'Recurso', colorHex: '#991B1B' },
  { stageKey: 'judgment_enforcement', name: 'Cumprimento de sentença', colorHex: '#1D4ED8' },
  { stageKey: 'finished', name: 'Finalizado', colorHex: '#168B76' },
  { stageKey: 'archived', name: 'Arquivado', colorHex: '#6B7280' },
] as const;

export const DEFAULT_KANBAN_LABELS = [
  { name: 'Urgente', colorHex: '#B91C1C' },
  { name: 'Idoso / Prioridade', colorHex: '#B45309' },
  { name: 'Aguardando Cliente', colorHex: '#D97706' },
  { name: 'Pronto para Protocolo', colorHex: '#168B76' },
  { name: 'INSS / Previdenciário', colorHex: '#0F766E' },
  { name: 'Consumidor', colorHex: '#2563EB' },
] as const;

export function runDatabaseSeeds(
  sqlite: Database.Database,
  activeAreaCodes?: readonly string[],
): void {
  const now = new Date().toISOString();

  const seedTx = sqlite.transaction(() => {
    const insertRole = sqlite.prepare(`
      INSERT OR IGNORE INTO roles (id, code, name, description, is_system, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
    `);
    const selectRole = sqlite.prepare('SELECT id FROM roles WHERE code = ?');

    const insertPerm = sqlite.prepare(`
      INSERT OR IGNORE INTO permissions (id, code, module, description)
      VALUES (?, ?, ?, ?)
    `);
    const selectPerm = sqlite.prepare('SELECT id FROM permissions WHERE code = ?');

    const insertRolePerm = sqlite.prepare(`
      INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
      VALUES (?, ?)
    `);

    for (const perm of SYSTEM_PERMISSIONS) {
      insertPerm.run(crypto.randomUUID(), perm.code, perm.module, perm.description);
    }

    for (const [roleCode, def] of Object.entries(ROLE_DEFINITIONS) as Array<
      [RoleCode, (typeof ROLE_DEFINITIONS)[RoleCode]]
    >) {
      insertRole.run(crypto.randomUUID(), roleCode, def.name, def.description, now);
      const roleRow = selectRole.get(roleCode) as { id: string } | undefined;
      if (!roleRow) continue;

      for (const permCode of def.permissions) {
        const permRow = selectPerm.get(permCode) as { id: string } | undefined;
        if (permRow) {
          insertRolePerm.run(roleRow.id, permRow.id);
        }
      }
    }

    const insertArea = sqlite.prepare(`
      INSERT OR IGNORE INTO legal_areas (id, code, name, folder_slug, color_hex, icon, is_active, sort_order, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const area of DEFAULT_LEGAL_AREAS) {
      const isActive = activeAreaCodes ? (activeAreaCodes.includes(area.code) ? 1 : 0) : 1;
      insertArea.run(
        crypto.randomUUID(),
        area.code,
        area.name,
        area.folderSlug,
        area.colorHex,
        area.icon,
        isActive,
        area.sortOrder,
        now,
      );
    }

    // Quadro Kanban padrão da Fase 2 (somente se a tabela já existir e não houver quadro padrão)
    const boardsTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='boards'")
      .get() as { name: string } | undefined;

    if (boardsTable) {
      const existingBoard = sqlite
        .prepare('SELECT id FROM boards WHERE is_default = 1 AND deleted_at IS NULL LIMIT 1')
        .get() as { id: string } | undefined;

      if (!existingBoard) {
        const boardId = crypto.randomUUID();
        sqlite
          .prepare(
            `INSERT INTO boards (id, legal_area_id, name, description, is_default, created_at, updated_at)
             VALUES (?, NULL, ?, ?, 1, ?, ?)`,
          )
          .run(
            boardId,
            'Fluxo Jurídico Principal',
            'Quadro padrão do escritório cobrindo todas as 17 etapas jurídicas.',
            now,
            now,
          );

        const insertCol = sqlite.prepare(`
          INSERT INTO board_columns (id, board_id, name, stage_key, position, color_hex, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        DEFAULT_KANBAN_STAGES.forEach((stage, index) => {
          insertCol.run(
            crypto.randomUUID(),
            boardId,
            stage.name,
            stage.stageKey,
            index,
            stage.colorHex,
            now,
          );
        });

        const insertLabel = sqlite.prepare(`
          INSERT INTO labels (id, board_id, name, color_hex, created_at)
          VALUES (?, ?, ?, ?, ?)
        `);
        for (const lbl of DEFAULT_KANBAN_LABELS) {
          insertLabel.run(crypto.randomUUID(), boardId, lbl.name, lbl.colorHex, now);
        }
      }
    }

    // Seed dos 19 Modelos Editáveis de Checklist (Fase 3)
    const checklistTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='checklist_templates'")
      .get() as { name: string } | undefined;

    if (checklistTable) {
      const existingTemplates = sqlite
        .prepare('SELECT COUNT(*) AS total FROM checklist_templates')
        .get() as { total: number };

      if (existingTemplates.total === 0) {
        const areaRows = sqlite.prepare('SELECT id, code FROM legal_areas').all() as Array<{
          id: string;
          code: string;
        }>;
        const areaMap = new Map(areaRows.map((a) => [a.code, a.id]));
        const fallbackAreaId = areaRows[0]?.id;

        if (fallbackAreaId) {
          const insertTpl = sqlite.prepare(`
            INSERT INTO checklist_templates (id, legal_area_id, demand_type, name, description, is_system, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)
          `);
          const insertTplItem = sqlite.prepare(`
            INSERT INTO checklist_items (id, template_id, item_kind, doc_type_code, title, requirement_level, sort_order)
            VALUES (?, ?, 'document', ?, ?, ?, ?)
          `);

          for (const tpl of DEFAULT_CHECKLIST_TEMPLATES) {
            const areaId = areaMap.get(tpl.areaCode) ?? fallbackAreaId;
            const tplId = crypto.randomUUID();
            insertTpl.run(
              tplId,
              areaId,
              tpl.demandType,
              tpl.name,
              tpl.description,
              now,
              now,
            );
            tpl.items.forEach((item, idx) => {
              insertTplItem.run(
                crypto.randomUUID(),
                tplId,
                item.docTypeCode,
                item.title,
                item.requirementLevel,
                idx,
              );
            });
          }
        }
      }
    }

    // 7. Calendário nacional base, feriados estatutários (2025-2027) e recesso CPC Art. 220 (idempotente)
    const calCheck = sqlite
      .prepare('SELECT id FROM court_calendars WHERE id = ?')
      .get('cal-br-nacional-base') as { id: string } | undefined;

    if (!calCheck) {
      sqlite
        .prepare(
          `INSERT OR IGNORE INTO court_calendars (
            id, court_code, name, uf, year, source_name, source_url, version_tag, is_verified, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        )
        .run(
          'cal-br-nacional-base',
          'BR-NACIONAL',
          'Calendário Nacional Base (Feriados Federais + Recesso Art. 220 CPC)',
          'BR',
          2026,
          'Leis Federais 662/1949, 6.802/1980, 14.759/2023 e CPC Art. 220',
          '',
          '2026.1',
          now,
        );

      const insertHoliday = sqlite.prepare(`
        INSERT OR IGNORE INTO holidays (
          id, court_calendar_id, holiday_date, scope, uf, city, name, suspends_deadline, source_reference, created_at
        ) VALUES (?, ?, ?, ?, 'BR', '', ?, 1, ?, ?)
      `);

      for (const year of [2025, 2026, 2027]) {
        const fixedNational: Array<[string, string, string]> = [
          [`${year}-01-01`, 'Confraternização Universal', 'Lei 662/1949'],
          [`${year}-04-21`, 'Tiradentes', 'Lei 662/1949'],
          [`${year}-05-01`, 'Dia Mundial do Trabalho', 'Lei 662/1949'],
          [`${year}-09-07`, 'Independência do Brasil', 'Lei 662/1949'],
          [`${year}-10-12`, 'Nossa Senhora Aparecida', 'Lei 6.802/1980'],
          [`${year}-11-02`, 'Finados', 'Lei 10.607/2002'],
          [`${year}-11-15`, 'Proclamação da República', 'Lei 662/1949'],
          [`${year}-11-20`, 'Dia Nacional de Zumbi e da Consciência Negra', 'Lei 14.759/2023'],
          [`${year}-12-25`, 'Natal', 'Lei 662/1949'],
        ];
        for (const [dateStr, name, ref] of fixedNational) {
          insertHoliday.run(
            `hol-br-${dateStr}`,
            'cal-br-nacional-base',
            dateStr,
            'national',
            name,
            ref,
            now,
          );
        }
      }

      const movableHolidays: Array<[string, string, string, string]> = [
        ['2025-04-18', 'Sexta-Feira Santa (Paixão de Cristo)', 'national', 'Lei 9.093/1995'],
        ['2025-06-19', 'Corpus Christi (Ponto/Feriado Forense)', 'forensic', 'Calendário Forense'],
        ['2026-04-03', 'Sexta-Feira Santa (Paixão de Cristo)', 'national', 'Lei 9.093/1995'],
        ['2026-06-04', 'Corpus Christi (Ponto/Feriado Forense)', 'forensic', 'Calendário Forense'],
        ['2027-03-26', 'Sexta-Feira Santa (Paixão de Cristo)', 'national', 'Lei 9.093/1995'],
        ['2027-05-27', 'Corpus Christi (Ponto/Feriado Forense)', 'forensic', 'Calendário Forense'],
      ];
      for (const [dateStr, name, scope, ref] of movableHolidays) {
        insertHoliday.run(
          `hol-br-${dateStr}`,
          'cal-br-nacional-base',
          dateStr,
          scope,
          name,
          ref,
          now,
        );
      }

      // Recesso Forense Anual (Art. 220 CPC: 20 de dezembro a 20 de janeiro)
      for (const startYear of [2025, 2026]) {
        for (let day = 20; day <= 31; day += 1) {
          const d = `${startYear}-12-${String(day).padStart(2, '0')}`;
          insertHoliday.run(
            `recess-cpc-${d}`,
            'cal-br-nacional-base',
            d,
            'recess',
            'Recesso Forense (Art. 220 do CPC)',
            'CPC Art. 220',
            now,
          );
        }
        const nextYear = startYear + 1;
        for (let day = 1; day <= 20; day += 1) {
          const d = `${nextYear}-01-${String(day).padStart(2, '0')}`;
          insertHoliday.run(
            `recess-cpc-${d}`,
            'cal-br-nacional-base',
            d,
            'recess',
            'Recesso Forense (Art. 220 do CPC)',
            'CPC Art. 220',
            now,
          );
        }
      }
    }

    // 8. Modelos de documentos e blocos reutilizáveis (Fase 6 — idempotente)
    const docTplTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='document_templates'")
      .get() as { name: string } | undefined;

    if (docTplTable) {
      const insertDocTpl = sqlite.prepare(`
        INSERT OR IGNORE INTO document_templates (
          id, name, category, kind, legal_area_code, description, body_template,
          source_format, source_vault_path, source_sha256, variables_json,
          is_system, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'text', NULL, NULL, ?, 1, 1, ?, ?)
      `);
      for (const tpl of DEFAULT_DOCUMENT_TEMPLATES) {
        const vars = extractSeedVariables(tpl.bodyTemplate);
        insertDocTpl.run(
          tpl.id,
          tpl.name,
          tpl.category,
          tpl.kind,
          tpl.legalAreaCode,
          tpl.description,
          tpl.bodyTemplate,
          JSON.stringify(vars),
          now,
          now,
        );
      }

      const tplCols = sqlite.pragma('table_info(document_templates)') as Array<{ name: string }>;
      const hasStudioColumns = tplCols.some((c) => c.name === 'purpose');
      if (hasStudioColumns) {
        const insertStudioTpl = sqlite.prepare(`
          INSERT OR IGNORE INTO document_templates (
            id, name, category, kind, legal_area_code, description, purpose, body_template,
            source_format, source_vault_path, source_sha256, variables_json,
            is_system, is_active, is_favorite, is_archived, version_number, created_at, updated_at
          ) VALUES (?, ?, ?, 'template', ?, ?, ?, ?, 'text', NULL, NULL, ?, 1, 1, 0, 0, 1, ?, ?)
        `);
        for (const tpl of STUDIO_NATIVE_TEMPLATES) {
          const vars = extractSeedVariables(tpl.bodyTemplate);
          insertStudioTpl.run(
            tpl.id,
            tpl.name,
            tpl.category,
            tpl.legalAreaCode,
            tpl.description,
            tpl.purpose,
            tpl.bodyTemplate,
            JSON.stringify(vars),
            now,
            now,
          );
        }
      }
    }

    // 8b. Papéis Timbrados Editáveis (12 presets) e Kits Documentais Nativos (v1.4.0-rc.1 — idempotente)
    const lhTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='letterhead_templates'")
      .get() as { name: string } | undefined;

    if (lhTable) {
      const insertLh = sqlite.prepare(`
        INSERT OR IGNORE INTO letterhead_templates (
          id, name, style_key, description, is_system, is_default, default_for_category,
          page_size, margins_json, header_first_page_only, different_continuation_header,
          show_page_numbers, background_asset_id, background_opacity, background_fit,
          source_asset_id, source_format, elements_json, continuation_elements_json,
          footer_elements_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, ?, NULL, 'A4', ?, ?, ?, ?, NULL, 1.0, 'cover', NULL, 'canvas', ?, ?, ?, ?, ?)
      `);
      for (const preset of SYSTEM_LETTERHEAD_PRESETS) {
        insertLh.run(
          preset.id,
          preset.name,
          preset.styleKey,
          preset.description,
          preset.isDefault ? 1 : 0,
          JSON.stringify(preset.margins),
          preset.headerFirstPageOnly ? 1 : 0,
          preset.differentContinuationHeader ? 1 : 0,
          preset.showPageNumbers ? 1 : 0,
          JSON.stringify(preset.elements),
          JSON.stringify(preset.continuationElements),
          JSON.stringify(preset.footerElements),
          now,
          now,
        );
      }
    }

    const kitsTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='document_kits'")
      .get() as { name: string } | undefined;

    if (kitsTable) {
      const insertKit = sqlite.prepare(`
        INSERT OR IGNORE INTO document_kits (
          id, name, description, category, template_ids_json, default_letterhead_id,
          default_visual_identity_id, is_system, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'lh-sys-minimalista', NULL, 1, 1, ?, ?)
      `);
      for (const kit of SYSTEM_DOCUMENT_KITS) {
        insertKit.run(
          kit.id,
          kit.name,
          kit.description,
          kit.category,
          JSON.stringify(kit.templateIds),
          now,
          now,
        );
      }
    }

    // 9. Regras iniciais de Automações Locais (Fase 7 — desabilitadas e em test_mode por segurança)
    const autoTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='automations'")
      .get() as { name: string } | undefined;

    if (autoTable) {
      const insertAuto = sqlite.prepare(`
        INSERT OR IGNORE INTO automations (
          id, name, description, trigger_event, conditions_json, actions_json,
          is_enabled, test_mode, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)
      `);
      for (const rule of DEFAULT_AUTOMATION_RULES) {
        insertAuto.run(
          rule.id,
          rule.name,
          rule.description,
          rule.triggerEvent,
          JSON.stringify(rule.conditions),
          JSON.stringify(rule.actions),
          now,
          now,
        );
      }
    }
  });

  seedTx();
}

function extractSeedVariables(body: string): string[] {
  const found = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
  let m: RegExpExecArray | null = re.exec(body);
  while (m) {
    if (m[1]) found.add(m[1]);
    m = re.exec(body);
  }
  return Array.from(found);
}

const BASE_PERSONAL_DOCS: Array<{
  docTypeCode: string;
  title: string;
  requirementLevel: 'suggested' | 'conditional' | 'mandatory_by_user';
}> = [
  { docTypeCode: 'rg', title: 'Documento de Identidade (RG)', requirementLevel: 'suggested' },
  { docTypeCode: 'cpf', title: 'Cadastro de Pessoa Física (CPF)', requirementLevel: 'suggested' },
  {
    docTypeCode: 'comprovante_residencia',
    title: 'Comprovante de Residência Atualizado',
    requirementLevel: 'suggested',
  },
  { docTypeCode: 'procuracao', title: 'Procuração Assinada', requirementLevel: 'suggested' },
  {
    docTypeCode: 'declaracao_hipossuficiencia',
    title: 'Declaração de Hipossuficiência',
    requirementLevel: 'conditional',
  },
  {
    docTypeCode: 'contrato_honorarios',
    title: 'Contrato de Honorários',
    requirementLevel: 'suggested',
  },
];

const DEFAULT_CHECKLIST_TEMPLATES = [
  {
    areaCode: 'previdenciario',
    demandType: 'aposentadoria_rural',
    name: 'Aposentadoria Rural',
    description: 'Checklist sugerido e editável para requerimento de aposentadoria rural.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'cnis', title: 'Extrato CNIS Completo', requirementLevel: 'suggested' },
      {
        docTypeCode: 'documentos_rurais',
        title: 'Documentos Rurais / Autodeclaração / CAF / ITR / Sindicato',
        requirementLevel: 'suggested',
      },
      {
        docTypeCode: 'certidao_casamento',
        title: 'Certidão de Casamento ou Nascimento',
        requirementLevel: 'conditional',
      },
    ],
  },
  {
    areaCode: 'previdenciario',
    demandType: 'aposentadoria_urbana',
    name: 'Aposentadoria Urbana',
    description: 'Checklist editável para aposentadoria por idade ou tempo de contribuição urbana.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'cnis', title: 'Extrato CNIS', requirementLevel: 'suggested' },
      { docTypeCode: 'ctps', title: 'Carteira de Trabalho (CTPS)', requirementLevel: 'suggested' },
      { docTypeCode: 'processo_administrativo', title: 'Cópia do Processo Administrativo INSS', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'previdenciario',
    demandType: 'beneficio_incapacidade',
    name: 'Benefícios por Incapacidade',
    description: 'Auxílio por incapacidade temporária ou aposentadoria por incapacidade permanente.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'cnis', title: 'Extrato CNIS', requirementLevel: 'suggested' },
      { docTypeCode: 'laudo_medico', title: 'Laudos Médicos com CID e Data de Início', requirementLevel: 'suggested' },
      { docTypeCode: 'atestado_medico', title: 'Atestados Médicos Recentes', requirementLevel: 'suggested' },
      { docTypeCode: 'receita_medica', title: 'Receitas e Exames Médicos', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'previdenciario',
    demandType: 'bpc_loas',
    name: 'BPC / LOAS',
    description: 'Benefício de Prestação Continuada (Idoso ou Pessoa com Deficiência).',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'cnis', title: 'CNIS do Grupo Familiar', requirementLevel: 'suggested' },
      { docTypeCode: 'laudo_medico', title: 'Laudo Médico (quando PcD)', requirementLevel: 'conditional' },
      { docTypeCode: 'processo_administrativo', title: 'Comprovante CadÚnico / Processo INSS', requirementLevel: 'suggested' },
    ],
  },
  {
    areaCode: 'previdenciario',
    demandType: 'pensao_morte',
    name: 'Pensão por Morte',
    description: 'Checklist editável para dependentes em pensão por morte.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'certidao_obito', title: 'Certidão de Óbito do Segurado', requirementLevel: 'suggested' },
      { docTypeCode: 'certidao_casamento', title: 'Certidão de Casamento ou Provas de União Estável', requirementLevel: 'suggested' },
      { docTypeCode: 'cnis', title: 'CNIS do Segurado Falecido', requirementLevel: 'suggested' },
    ],
  },
  {
    areaCode: 'previdenciario',
    demandType: 'salario_maternidade',
    name: 'Salário-Maternidade',
    description: 'Requerimento administrativo ou judicial de salário-maternidade.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'certidao_nascimento', title: 'Certidão de Nascimento da Criança', requirementLevel: 'suggested' },
      { docTypeCode: 'cnis', title: 'Extrato CNIS / Comprovantes de Contribuição', requirementLevel: 'suggested' },
      { docTypeCode: 'documentos_rurais', title: 'Documentos Rurais (se segurada especial)', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'previdenciario',
    demandType: 'revisao_beneficio',
    name: 'Revisão de Benefício',
    description: 'Revisão de RMI, tempo especial ou inclusão de vínculos.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'cnis', title: 'CNIS e Carta de Concessão', requirementLevel: 'suggested' },
      { docTypeCode: 'processo_administrativo', title: 'Processo Administrativo Integral (PA)', requirementLevel: 'suggested' },
    ],
  },
  {
    areaCode: 'consumidor',
    demandType: 'direito_consumidor_geral',
    name: 'Direito do Consumidor (Geral)',
    description: 'Ações consumeristas por falha na prestação de serviços ou vício do produto.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'contrato_geral', title: 'Contrato ou Termo de Adesão', requirementLevel: 'suggested' },
      { docTypeCode: 'prints_provas', title: 'Protocolos de Atendimento, Prints e E-mails', requirementLevel: 'suggested' },
    ],
  },
  {
    areaCode: 'consumidor',
    demandType: 'cobranca_indevida',
    name: 'Cobrança Indevida',
    description: 'Repetição de indébito, cancelamento de cobrança e reparação de danos.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'contrato_geral', title: 'Contrato / Fatura Contestada', requirementLevel: 'suggested' },
      { docTypeCode: 'extrato_bancario', title: 'Comprovantes de Pagamento / Extrato Bancário', requirementLevel: 'suggested' },
      { docTypeCode: 'prints_provas', title: 'Registros de Reclamação / PROCON', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'consumidor',
    demandType: 'negativacao_indevida',
    name: 'Negativação Indevida',
    description: 'Baixa em cadastros de restrição (SPC/Serasa) e indenização.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'prints_provas', title: 'Consulta SPC/Serasa com Data da Inclusão', requirementLevel: 'suggested' },
      { docTypeCode: 'extrato_bancario', title: 'Comprovante de Quitação ou Inexistência de Débito', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'civel',
    demandType: 'indenizacao',
    name: 'Ação de Indenização',
    description: 'Danos materiais, morais ou lucros cessantes.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'prints_provas', title: 'Provas do Fato e do Dano (Fotos, Orçamentos, Prints)', requirementLevel: 'suggested' },
      { docTypeCode: 'boletim_ocorrencia', title: 'Boletim de Ocorrência (quando aplicável)', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'familia',
    demandType: 'divorcio',
    name: 'Divórcio',
    description: 'Divórcio consensual ou litigioso.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'certidao_casamento', title: 'Certidão de Casamento Atualizada', requirementLevel: 'suggested' },
      { docTypeCode: 'certidao_nascimento', title: 'Certidão de Nascimento dos Filhos (se houver)', requirementLevel: 'conditional' },
      { docTypeCode: 'contrato_geral', title: 'Relação/Documentos de Bens a Partilhar', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'familia',
    demandType: 'guarda',
    name: 'Guarda e Convivência',
    description: 'Regulamentação ou modificação de guarda e visitas.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'certidao_nascimento', title: 'Certidão de Nascimento do Menor', requirementLevel: 'suggested' },
      { docTypeCode: 'prints_provas', title: 'Comprovantes Escolares, Médicos e Provas de Convívio', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'familia',
    demandType: 'pensao_alimenticia',
    name: 'Pensão Alimentícia',
    description: 'Fixação, revisão, exoneração ou execução de alimentos.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'certidao_nascimento', title: 'Certidão de Nascimento do Alimentando', requirementLevel: 'suggested' },
      { docTypeCode: 'contracheque', title: 'Comprovantes de Renda / Despesas do Menor', requirementLevel: 'suggested' },
      { docTypeCode: 'sentenca', title: 'Sentença/Acordo Anterior (se revisão/execução)', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'familia',
    demandType: 'inventario',
    name: 'Inventário e Partilha',
    description: 'Inventário judicial ou extrajudicial.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'certidao_obito', title: 'Certidão de Óbito do Autor da Herança', requirementLevel: 'suggested' },
      { docTypeCode: 'certidao_casamento', title: 'Certidões de Casamento/Nascimento dos Herdeiros', requirementLevel: 'suggested' },
      { docTypeCode: 'extrato_bancario', title: 'Documentos de Imóveis, Veículos e Saldos', requirementLevel: 'suggested' },
    ],
  },
  {
    areaCode: 'trabalhista',
    demandType: 'reclamacao_trabalhista',
    name: 'Reclamação Trabalhista',
    description: 'Verbas rescisórias, vínculo, horas extras ou insalubridade.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'ctps', title: 'Carteira de Trabalho (Física ou Digital)', requirementLevel: 'suggested' },
      { docTypeCode: 'contracheque', title: 'Contracheques / Holerites e TRCT', requirementLevel: 'suggested' },
      { docTypeCode: 'extrato_fgts', title: 'Extrato Analítico do FGTS', requirementLevel: 'suggested' },
      { docTypeCode: 'prints_provas', title: 'Mensagens, Cartões de Ponto e Testemunhas', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'criminal',
    demandType: 'defesa_criminal',
    name: 'Defesa Criminal',
    description: 'Inquérito policial, audiência de custódia ou ação penal.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'boletim_ocorrencia', title: 'Boletim de Ocorrência / Auto de Prisão', requirementLevel: 'suggested' },
      { docTypeCode: 'intimacao', title: 'Mandado / Citação / Intimação', requirementLevel: 'conditional' },
      { docTypeCode: 'decisao', title: 'Cópia Integral dos Autos / Decisões', requirementLevel: 'suggested' },
    ],
  },
  {
    areaCode: 'administrativo',
    demandType: 'processo_administrativo',
    name: 'Processo Administrativo',
    description: 'Defesas, sindicâncias e requerimentos em órgãos públicos.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'processo_administrativo', title: 'Cópia do Processo Administrativo / Notificação', requirementLevel: 'suggested' },
      { docTypeCode: 'prints_provas', title: 'Provas Documentais e Pareceres', requirementLevel: 'conditional' },
    ],
  },
  {
    areaCode: 'militar',
    demandType: 'direito_militar',
    name: 'Direito Militar',
    description: 'Reforma, pensão militar, promoção ou sindicância disciplinar.',
    items: [
      ...BASE_PERSONAL_DOCS,
      { docTypeCode: 'contracheque', title: 'Contracheques / Ficha Financeira Militar', requirementLevel: 'suggested' },
      { docTypeCode: 'laudo_medico', title: 'Ata de Inspeção de Saúde / Laudos', requirementLevel: 'conditional' },
      { docTypeCode: 'processo_administrativo', title: 'Boletim Interno / Folha de Alterações', requirementLevel: 'suggested' },
    ],
  },
];

const DEFAULT_DOCUMENT_TEMPLATES: Array<{
  id: string;
  name: string;
  category: 'procuracao' | 'declaracao' | 'contrato' | 'peticao' | 'requerimento' | 'notificar' | 'snippet';
  kind: 'template' | 'snippet';
  legalAreaCode: string;
  description: string;
  bodyTemplate: string;
}> = [
  {
    id: 'tpl-sys-01',
    name: 'Procuração Ad Judicia et Extra (Geral)',
    category: 'procuracao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Mandato judicial e extrajudicial amplo com poderes da cláusula ad judicia.',
    bodyTemplate: `PROCURAÇÃO AD JUDICIA ET EXTRA

OUTORGANTE: {{client_name}}, {{client_nationality}}, {{client_marital_status}}, {{client_profession}}, portador(a) do RG nº {{client_rg}} e inscrito(a) no CPF/CNPJ sob o nº {{client_cpf_cnpj}}, residente e domiciliado(a) em {{client_address}}, telefone {{client_phone}}, e-mail {{client_email}}.

OUTORGADO(A): {{lawyer_name}}, advogado(a) inscrito(a) na OAB/{{oab_uf}} sob o nº {{oab_number}}, integrante de {{office_name}}, com endereço profissional em {{office_address}}, telefone {{office_phone}}, e-mail {{office_email}}.

PODERES: Pelo presente instrumento particular de mandato, o(a) Outorgante confere ao(à) Outorgado(a) os poderes da cláusula "ad judicia et extra", para o foro em geral, em qualquer juízo, instância ou tribunal, especialmente para atuar no interesse de {{case_title}} ({{legal_area_name}}) em face de {{opposing_party}}, podendo propor ações, apresentar defesas, recursos, requerer medidas urgentes, acompanhar processos administrativos e judiciais, transigir, desistir, firmar compromissos, receber e dar quitação, substabelecer com ou sem reserva de poderes.

{{city}}, {{today_extenso}}.

_____________________________________________
{{client_name}}
CPF/CNPJ: {{client_cpf_cnpj}}`,
  },
  {
    id: 'tpl-sys-02',
    name: 'Procuração Específica Previdenciária (INSS e Judicial)',
    category: 'procuracao',
    kind: 'template',
    legalAreaCode: 'previdenciario',
    description: 'Mandato com poderes específicos para requerimentos no Meu INSS e ações previdenciárias.',
    bodyTemplate: `PROCURAÇÃO PREVIDENCIÁRIA (INSS E JUDICIAL)

OUTORGANTE: {{client_name}}, {{client_nationality}}, {{client_marital_status}}, {{client_profession}}, RG nº {{client_rg}}, CPF nº {{client_cpf_cnpj}}, residente em {{client_address}}.

OUTORGADO(A): {{lawyer_name}}, OAB/{{oab_uf}} nº {{oab_number}}, {{office_name}}, {{office_address}}.

PODERES ESPECÍFICOS: Representar o(a) Outorgante perante o Instituto Nacional do Seguro Social (INSS), Meu INSS, Conselhos de Recursos da Previdência Social (CRPS) e Juizados/Varas Federais, para fins de requerimento, revisão, restabelecimento ou concessão de benefício previdenciário/assistencial referente a {{case_title}}, podendo obter senhas, extratos CNIS, processos administrativos, juntar documentos, desistir de pedidos administrativos, interpor recursos e receber valores por RPV/Precatório mediante alvará específico.

{{city}}, {{today_extenso}}.

_____________________________________________
{{client_name}}`,
  },
  {
    id: 'tpl-sys-03',
    name: 'Declaração de Hipossuficiência (Justiça Gratuita)',
    category: 'declaracao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Declaração nos termos do art. 98 e 99 do CPC para pedido de gratuidade da justiça.',
    bodyTemplate: `DECLARAÇÃO DE HIPOSSUFICIÊNCIA ECONÔMICA

Eu, {{client_name}}, {{client_nationality}}, {{client_marital_status}}, {{client_profession}}, portador(a) do RG nº {{client_rg}} e inscrito(a) no CPF sob o nº {{client_cpf_cnpj}}, residente e domiciliado(a) em {{client_address}}, DECLARO, sob as penas da lei e nos termos do art. 5º, LXXIV, da Constituição Federal e dos arts. 98 e 99 do Código de Processo Civil, não possuir condições financeiras de arcar com as custas processuais, despesas e honorários de sucumbência sem prejuízo do meu próprio sustento e de minha família, razão pela qual requeiro os benefícios da Justiça Gratuita na demanda {{case_title}}.

Declaro ainda estar ciente das sanções civis e penais previstas em caso de falsidade.

{{city}}, {{today_extenso}}.

_____________________________________________
{{client_name}}
CPF: {{client_cpf_cnpj}}`,
  },
  {
    id: 'tpl-sys-04',
    name: 'Declaração de Residência',
    category: 'declaracao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Declaração de domicílio conforme Lei nº 7.115/1983 quando não há conta em nome próprio.',
    bodyTemplate: `DECLARAÇÃO DE RESIDÊNCIA

Eu, {{client_name}}, inscrito(a) no CPF sob o nº {{client_cpf_cnpj}} e portador(a) do RG nº {{client_rg}}, DECLARO para os devidos fins de direito e sob as penas da Lei nº 7.115/1983 que resido e sou domiciliado(a) no endereço {{client_address}}.

Por ser expressão da verdade, firmo a presente declaração para instrução do atendimento/processo {{case_title}}.

{{city}}, {{today_extenso}}.

_____________________________________________
{{client_name}}`,
  },
  {
    id: 'tpl-sys-05',
    name: 'Contrato de Honorários Advocatícios (Padrão)',
    category: 'contrato',
    kind: 'template',
    legalAreaCode: '',
    description: 'Contrato bilateral de prestação de serviços advocatícios e cobrança de honorários.',
    bodyTemplate: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS

CONTRATANTE: {{client_name}}, CPF/CNPJ nº {{client_cpf_cnpj}}, RG nº {{client_rg}}, residente/sediado(a) em {{client_address}}, e-mail {{client_email}}, telefone {{client_phone}}.

CONTRATADO(A): {{office_name}}, representado por {{lawyer_name}}, OAB/{{oab_uf}} nº {{oab_number}}, com sede em {{office_address}}.

1. OBJETO: Prestação de serviços advocatícios para atuação em {{case_title}} ({{legal_area_name}}), em face de {{opposing_party}}, processo nº {{process_number}}.
2. HONORÁRIOS: Pelos serviços prestados, o(a) Contratante pagará ao(à) Contratado(a): {{fee_agreement}}. Os honorários sucumbenciais pertencem exclusivamente ao(à) advogado(a), nos termos do art. 23 da Lei nº 8.906/1994.
3. DEVERES: O(A) Contratante compromete-se a fornecer documentos idôneos e manter seu telefone/endereço atualizados. O(A) Contratado(a) exercerá a atividade como obrigação de meio, sem promessa de resultado.
4. FORO: Fica eleito o foro da comarca de {{city}}.

{{city}}, {{today_extenso}}.

_____________________________          _____________________________
{{client_name}}                          {{lawyer_name}} — OAB/{{oab_uf}} {{oab_number}}`,
  },
  {
    id: 'tpl-sys-06',
    name: 'Contrato de Honorários Ad Exito / Previdenciário',
    category: 'contrato',
    kind: 'template',
    legalAreaCode: 'previdenciario',
    description: 'Contrato de honorários vinculados ao êxito ou parcelas vencidas em benefícios/ações.',
    bodyTemplate: `CONTRATO DE HONORÁRIOS ADVOCATÍCIOS AD EXITUM

CONTRATANTE: {{client_name}}, CPF nº {{client_cpf_cnpj}}, residente em {{client_address}}.
CONTRATADO(A): {{lawyer_name}}, OAB/{{oab_uf}} nº {{oab_number}} ({{office_name}}), endereço {{office_address}}.

CLÁUSULA 1ª — OBJETO: Atuação administrativa e/ou judicial visando {{case_title}} ({{legal_area_name}}).
CLÁUSULA 2ª — REMUNERAÇÃO: Em caso de êxito, serão devidos honorários conforme ajustado: {{fee_agreement}}, observados os limites éticos da Tabela da OAB/{{oab_uf}}.
CLÁUSULA 3ª — DESPESAS: Custas, perícias particulares e traslados correm por conta do(a) Contratante, salvo deferimento de gratuidade da justiça.
CLÁUSULA 4ª — REVOGAÇÃO: A revogação imotivada do mandato não afasta os honorários proporcionais pelo trabalho já realizado.

{{city}}, {{today_extenso}}.

_____________________________          _____________________________
{{client_name}}                          {{lawyer_name}} — OAB/{{oab_uf}} {{oab_number}}`,
  },
  {
    id: 'tpl-sys-07',
    name: 'Petição Inicial Cível / Consumidor (Estruturada)',
    category: 'peticao',
    kind: 'template',
    legalAreaCode: 'consumidor',
    description: 'Estrutura completa conforme art. 319 do CPC com fatos, direito e pedidos.',
    bodyTemplate: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{court_unit}} — {{court}}

{{client_name}}, {{client_nationality}}, {{client_marital_status}}, {{client_profession}}, RG nº {{client_rg}}, CPF/CNPJ nº {{client_cpf_cnpj}}, residente e domiciliado(a) em {{client_address}}, e-mail {{client_email}}, vem, respeitosamente, à presença de Vossa Excelência, por seu(sua) advogado(a) subscrito(a), propor a presente

AÇÃO {{case_title}}

em face de {{opposing_party}}, pelos fatos e fundamentos jurídicos a seguir expostos:

I — DA GRATUIDADE DA JUSTIÇA
Nos termos do art. 98 do CPC e da declaração anexa, requer o deferimento dos benefícios da justiça gratuita.

II — DOS FATOS
{{facts_summary}}

III — DO DIREITO
Aplicam-se ao caso as disposições constitucionais, do Código Civil, do Código de Defesa do Consumidor (Lei nº 8.078/1990) e do Código de Processo Civil pertinentes à espécie, impondo-se a tutela jurisdicional pleiteada.

IV — DOS PEDIDOS
Diante do exposto, requer a Vossa Excelência:
a) A concessão da gratuidade de justiça;
b) A citação da parte Ré para, querendo, responder no prazo legal;
c) A procedência dos pedidos relacionados a {{case_title}}, com condenação nas verbas aplicáveis e honorários sucumbenciais;
d) A produção de todas as provas em direito admitidas.

Dá-se à causa o valor de {{claim_value}}.

{{city}}, {{today_extenso}}.

{{lawyer_name}}
OAB/{{oab_uf}} nº {{oab_number}}`,
  },
  {
    id: 'tpl-sys-08',
    name: 'Requerimento Administrativo Previdenciário (INSS)',
    category: 'requerimento',
    kind: 'template',
    legalAreaCode: 'previdenciario',
    description: 'Requerimento administrativo fundamentado para protocolo no INSS.',
    bodyTemplate: `AO INSTITUTO NACIONAL DO SEGURO SOCIAL — INSS

REQUERENTE: {{client_name}}, CPF nº {{client_cpf_cnpj}}, RG nº {{client_rg}}, residente em {{client_address}}, telefone {{client_phone}}.
PROCURADOR(A): {{lawyer_name}}, OAB/{{oab_uf}} nº {{oab_number}}.

ASSUNTO: Requerimento Administrativo — {{case_title}}

O(A) Requerente, por intermédio de seu(sua) procurador(a) constituído(a), vem requerer a apreciação e concessão/revisão do benefício pleiteado, conforme documentação anexa:

1. SÍNTESE FÁTICA: {{facts_summary}}
2. PEDIDO: Requer a autuação, análise integral dos documentos médicos, trabalhistas e contributivos anexados, com expedição de carta de exigência caso necessário e prolação de decisão fundamentada.

{{city}}, {{today_extenso}}.

{{lawyer_name}}
OAB/{{oab_uf}} nº {{oab_number}}`,
  },
  {
    id: 'tpl-sys-09',
    name: 'Notificação Extrajudicial',
    category: 'notificar',
    kind: 'template',
    legalAreaCode: '',
    description: 'Notificação formal para constituição em mora, entrega de documentos ou resolução amigável.',
    bodyTemplate: `NOTIFICAÇÃO EXTRAJUDICIAL

NOTIFICANTE: {{client_name}}, CPF/CNPJ nº {{client_cpf_cnpj}}, residente/sediado(a) em {{client_address}}.
NOTIFICADO(A): {{opposing_party}}.

Pela presente NOTIFICAÇÃO EXTRAJUDICIAL, o(a) Notificante, representado(a) por {{lawyer_name}} (OAB/{{oab_uf}} nº {{oab_number}}), comunica e requer o quanto segue relativamente a {{case_title}}:

{{facts_summary}}

Fica Vossa Senhoria/Empresa formalmente notificada para adotar as providências cabíveis no prazo de 10 (dez) dias corridos contados do recebimento desta, sob pena de adoção das medidas judiciais e administrativas pertinentes.

{{city}}, {{today_extenso}}.

{{lawyer_name}}
OAB/{{oab_uf}} nº {{oab_number}}`,
  },
  {
    id: 'tpl-sys-10',
    name: 'Petição de Juntada de Documentos e Procuração',
    category: 'peticao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Petição intermediária simples para juntada de instrumento de mandato e anexos.',
    bodyTemplate: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{court_unit}} — {{court}}

Processo nº {{process_number}}

{{client_name}}, já devidamente qualificado(a) nos autos do processo em epígrafe ({{case_title}}), movido em face de/por {{opposing_party}}, vem, respeitosamente, à presença de Vossa Excelência, por seu(sua) advogado(a) que esta subscreve, requerer a JUNTADA dos documentos anexos, bem como da procuração/substabelecimento, solicitando que todas as futuras intimações sejam publicadas exclusivamente em nome de {{lawyer_name}}, OAB/{{oab_uf}} nº {{oab_number}}, sob pena de nulidade (art. 272, § 5º, do CPC).

Termos em que,
Pede deferimento.

{{city}}, {{today_extenso}}.

{{lawyer_name}}
OAB/{{oab_uf}} nº {{oab_number}}`,
  },
  {
    id: 'tpl-sys-11',
    name: 'Requerimento de Desarquivamento e Carga/Vista',
    category: 'peticao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Pedido de desarquivamento ou vista de autos físicos/digitais.',
    bodyTemplate: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{court_unit}} — {{court}}

Processo nº {{process_number}}

{{client_name}}, por seu(sua) advogado(a) infrafirmado(a), vem requerer o DESARQUIVAMENTO e posterior vista dos autos do processo em epígrafe ({{case_title}}), nos termos do art. 7º, incisos XIII e XV, da Lei nº 8.906/1994, para análise e adoção das providências cabíveis.

{{city}}, {{today_extenso}}.

{{lawyer_name}}
OAB/{{oab_uf}} nº {{oab_number}}`,
  },
  {
    id: 'tpl-sys-12',
    name: 'Petição de Pedido de Justiça Gratuita Incidental',
    category: 'peticao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Requerimento específico de concessão ou reconsideração de gratuidade judiciária.',
    bodyTemplate: `EXCELENTÍSSIMO(A) SENHOR(A) DOUTOR(A) JUIZ(A) DE DIREITO DA {{court_unit}} — {{court}}

Processo nº {{process_number}}

{{client_name}}, qualificado(a) nos autos da ação {{case_title}}, vem requerer o deferimento dos benefícios da GRATUIDADE DA JUSTIÇA, com fundamento nos arts. 98 e 99 do CPC e no art. 5º, LXXIV, da Constituição Federal, conforme declaração de hipossuficiência e comprovantes de renda/despesas anexos.

{{city}}, {{today_extenso}}.

{{lawyer_name}}
OAB/{{oab_uf}} nº {{oab_number}}`,
  },
  {
    id: 'tpl-sys-13',
    name: 'Termo de Ciência, Recebimento de Documentos e Consentimento LGPD',
    category: 'declaracao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Termo de ciência sobre guarda documental, sigilo e tratamento de dados (LGPD).',
    bodyTemplate: `TERMO DE RECEBIMENTO DE DOCUMENTOS E CIÊNCIA (LGPD)

Eu, {{client_name}}, CPF/CNPJ nº {{client_cpf_cnpj}}, confirmo que entreguei ao escritório {{office_name}} (sob responsabilidade de {{lawyer_name}}, OAB/{{oab_uf}} nº {{oab_number}}) cópias/arquivos digitais dos documentos referentes a {{case_title}} ({{legal_area_name}}), autorizando seu tratamento estritamente para fins de análise jurídica, representação administrativa e/ou judicial, nos termos da Lei nº 13.709/2018 (LGPD).

Declaro ciência de que os documentos originais permanecem preservados e que qualquer uso de ferramenta externa depende de autorização expressa.

{{city}}, {{today_extenso}}.

_____________________________________________
{{client_name}}`,
  },
  {
    id: 'tpl-sys-14',
    name: 'Checklist de Audiência e Roteiro para Cliente',
    category: 'declaracao',
    kind: 'template',
    legalAreaCode: '',
    description: 'Informativo objetivo para entrega ao cliente antes de audiência presencial ou virtual.',
    bodyTemplate: `ORIENTAÇÕES PARA AUDIÊNCIA — {{case_title}}

Cliente: {{client_name}}
Processo nº: {{process_number}}
Órgão/Juízo: {{court_unit}} — {{court}}
Advogado(a) responsável: {{lawyer_name}} (OAB/{{oab_uf}} {{oab_number}})

1. DOCUMENTOS OBRIGATÓRIOS: Comparecer com documento oficial original com foto (RG ou CNH).
2. PONTUALIDADE: Chegar com pelo menos 30 minutos de antecedência (ou testar câmera, microfone e link 20 minutos antes se telepresencial).
3. POSTURA E TESTEMUNHAS: Responder de forma clara e objetiva apenas ao que for perguntado pelo(a) Juiz(a) ou advogados. Conferir previamente com {{office_name}} o rol de testemunhas.
4. CONTATO DO ESCRITÓRIO: {{office_phone}} | {{office_email}}.

Emitido em {{today_date}}.`,
  },
  // 4 blocos reutilizáveis (snippets)
  {
    id: 'snip-sys-01',
    name: 'Bloco: Justiça Gratuita (Art. 98 CPC)',
    category: 'snippet',
    kind: 'snippet',
    legalAreaCode: '',
    description: 'Tópico padrão para inclusão de pedido de gratuidade em petições iniciais.',
    bodyTemplate: `DA GRATUIDADE DA JUSTIÇA: O(A) Requerente {{client_name}} não dispõe de recursos suficientes para arcar com custas processuais sem comprometimento do sustento próprio e familiar, conforme declaração anexa, fazendo jus à gratuidade prevista no art. 98 do CPC e art. 5º, LXXIV, da CF/88.`,
  },
  {
    id: 'snip-sys-02',
    name: 'Bloco: Prioridade de Tramitação (Idoso / Doença Grave)',
    category: 'snippet',
    kind: 'snippet',
    legalAreaCode: '',
    description: 'Requerimento de tramitação prioritária nos termos do art. 1.048 do CPC.',
    bodyTemplate: `DA PRIORIDADE DE TRAMITAÇÃO: Requer a concessão de tramitação prioritária ao feito de interesse de {{client_name}}, nos termos do art. 1.048, I, do CPC e do Estatuto da Pessoa Idosa / legislação aplicável, conforme documentação comprobatória anexa.`,
  },
  {
    id: 'snip-sys-03',
    name: 'Bloco: Intimação Exclusiva em Nome do Advogado',
    category: 'snippet',
    kind: 'snippet',
    legalAreaCode: '',
    description: 'Cláusula de direcionamento de publicações conforme art. 272, § 5º, do CPC.',
    bodyTemplate: `DAS INTIMAÇÕES: Requer que todas as publicações e intimações relativas ao processo {{process_number}} sejam efetuadas exclusivamente em nome de {{lawyer_name}}, inscrito(a) na OAB/{{oab_uf}} sob o nº {{oab_number}}, sob pena de nulidade (art. 272, § 5º, do CPC).`,
  },
  {
    id: 'snip-sys-04',
    name: 'Bloco: Inversão do Ônus da Prova (Art. 6º, VIII, CDC)',
    category: 'snippet',
    kind: 'snippet',
    legalAreaCode: 'consumidor',
    description: 'Cláusula padrão de hipossuficiência técnica/informacional nas relações de consumo.',
    bodyTemplate: `DA INVERSÃO DO ÔNUS DA PROVA: Caracterizada a relação de consumo entre {{client_name}} e {{opposing_party}}, presentes a verossimilhança das alegações e a hipossuficiência técnica do consumidor, requer a inversão do ônus da prova na forma do art. 6º, inciso VIII, do CDC.`,
  },
];

const DEFAULT_AUTOMATION_RULES: Array<{
  id: string;
  name: string;
  description: string;
  triggerEvent: string;
  conditions: Array<{ field: string; operator: string; value: string | number }>;
  actions: Array<{ type: string; title: string; body: string; priority?: string }>;
}> = [
  {
    id: 'auto-sys-01',
    name: 'Checklist inicial para casos previdenciários',
    description:
      'Ao criar um caso na área Previdenciária, gera tarefa interna para conferência de CNIS e documentos básicos.',
    triggerEvent: 'case.created',
    conditions: [{ field: 'legalAreaCode', operator: 'eq', value: 'previdenciario' }],
    actions: [
      {
        type: 'create_task',
        title: 'Conferir CNIS e documentos básicos — {{title}}',
        body: 'Automação local acionada ao criar o caso {{title}} ({{clientName}}).',
        priority: 'high',
      },
    ],
  },
  {
    id: 'auto-sys-02',
    name: 'Alerta interno de conferência de prazo cadastrado',
    description:
      'Ao cadastrar novo prazo processual, registra notificação local lembrando conferência humana pelo advogado.',
    triggerEvent: 'deadline.created',
    conditions: [],
    actions: [
      {
        type: 'create_notification',
        title: 'Conferir cálculo preliminar: {{title}}',
        body: 'Prazo cadastrado em {{clientName}} aguarda confirmação humana do advogado.',
        priority: 'warning',
      },
    ],
  },
  {
    id: 'auto-sys-03',
    name: 'Tarefa de arquivamento de recibo após pagamento',
    description:
      'Ao registrar pagamento, cria tarefa local de conferência/arquivamento contábil do recibo.',
    triggerEvent: 'payment.received',
    conditions: [],
    actions: [
      {
        type: 'create_task',
        title: 'Arquivar recibo {{receiptNumber}} ({{amountBrl}})',
        body: 'Pagamento registrado para {{clientName}}. Conferir prestação de contas e recibo PDF.',
        priority: 'medium',
      },
    ],
  },
];
