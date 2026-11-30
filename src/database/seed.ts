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
  });

  seedTx();
}
