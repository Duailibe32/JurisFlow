import crypto from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import { ROLE_DEFINITIONS, SYSTEM_PERMISSIONS } from '@security/rbac';
import type { RoleCode } from '@shared/schemas/auth';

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
  });

  seedTx();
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
