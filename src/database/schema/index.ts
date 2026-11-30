import { integer, primaryKey, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';

export const roles = sqliteTable('roles', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const permissions = sqliteTable('permissions', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  module: text('module').notNull(),
  description: text('description').notNull(),
});

export const rolePermissions = sqliteTable(
  'role_permissions',
  {
    roleId: text('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: text('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })],
);

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    roleId: text('role_id')
      .notNull()
      .references(() => roles.id),
    username: text('username').notNull().unique(),
    fullName: text('full_name').notNull(),
    oabNumber: text('oab_number'),
    oabUf: text('oab_uf'),
    email: text('email'),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    wrappedDek: text('wrapped_dek').notNull(),
    recoveryWrappedDek: text('recovery_wrapped_dek').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    lastLoginAt: text('last_login_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_users_role_id').on(table.roleId)],
);

export const officeSettings = sqliteTable('office_settings', {
  id: text('id').primaryKey(),
  lawyerName: text('lawyer_name').notNull(),
  oabNumber: text('oab_number').notNull(),
  oabUf: text('oab_uf').notNull(),
  officeName: text('office_name').notNull(),
  cpfCnpj: text('cpf_cnpj').notNull().default(''),
  addressJson: text('address_json').notNull().default('""'),
  phone: text('phone').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  email: text('email').notNull().default(''),
  logoPath: text('logo_path'),
  signaturePath: text('signature_path'),
  docHeaderText: text('doc_header_text').notNull().default(''),
  docFooterText: text('doc_footer_text').notNull().default(''),
  timezone: text('timezone').notNull().default('America/Sao_Paulo'),
  clientCodeFormat: text('client_code_format').notNull().default('CLI-0001'),
  vaultRootPath: text('vault_root_path').notNull(),
  backupRootPath: text('backup_root_path').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  isSensitive: integer('is_sensitive', { mode: 'boolean' }).notNull().default(false),
  updatedBy: text('updated_by').references(() => users.id),
  updatedAt: text('updated_at').notNull(),
});

export const legalAreas = sqliteTable('legal_areas', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  folderSlug: text('folder_slug').notNull(),
  colorHex: text('color_hex').notNull().default('#263D57'),
  icon: text('icon').notNull().default('Scale'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    summaryJson: text('summary_json').notNull(),
    prevHash: text('prev_hash').notNull(),
    entryHash: text('entry_hash').notNull(),
    occurredAt: text('occurred_at').notNull(),
  },
  (table) => [
    index('idx_audit_logs_occurred_at').on(table.occurredAt),
    index('idx_audit_logs_entity').on(table.entityType, table.entityId),
  ],
);

// === FASE 2: Gestão Jurídica Básica ===

export const clients = sqliteTable(
  'clients',
  {
    id: text('id').primaryKey(),
    internalCode: text('internal_code').notNull().unique(),
    personType: text('person_type').notNull().default('PF'),
    fullName: text('full_name').notNull(),
    socialName: text('social_name').notNull().default(''),
    cpfCnpjNormalized: text('cpf_cnpj_normalized'),
    rg: text('rg').notNull().default(''),
    rgIssuer: text('rg_issuer').notNull().default(''),
    birthDate: text('birth_date'),
    nationality: text('nationality').notNull().default('Brasileira'),
    maritalStatus: text('marital_status').notNull().default(''),
    profession: text('profession').notNull().default(''),
    addressJson: text('address_json').notNull().default('""'),
    cep: text('cep').notNull().default(''),
    legalRepresentative: text('legal_representative').notNull().default(''),
    leadSource: text('lead_source').notNull().default(''),
    firstAttendanceAt: text('first_attendance_at'),
    status: text('status').notNull().default('active'),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_clients_cpf_cnpj').on(table.cpfCnpjNormalized),
    index('idx_clients_name').on(table.fullName),
  ],
);

export const clientContacts = sqliteTable(
  'client_contacts',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    contactType: text('contact_type').notNull(),
    value: text('value').notNull(),
    label: text('label').notNull().default('Principal'),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_client_contacts_client').on(table.clientId)],
);

export const legalCases = sqliteTable(
  'legal_cases',
  {
    id: text('id').primaryKey(),
    caseCode: text('case_code').notNull().unique(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id),
    legalAreaId: text('legal_area_id')
      .notNull()
      .references(() => legalAreas.id),
    responsibleUserId: text('responsible_user_id').references(() => users.id),
    title: text('title').notNull(),
    demandType: text('demand_type').notNull().default(''),
    factsSummary: text('facts_summary').notNull().default(''),
    clientGoal: text('client_goal').notNull().default(''),
    preliminaryBasis: text('preliminary_basis').notNull().default(''),
    existingEvidence: text('existing_evidence').notNull().default(''),
    missingEvidence: text('missing_evidence').notNull().default(''),
    strategy: text('strategy').notNull().default(''),
    risks: text('risks').notNull().default(''),
    estimatedValueCents: integer('estimated_value_cents').notNull().default(0),
    stage: text('stage').notNull().default('new_attendance'),
    priority: text('priority').notNull().default('medium'),
    nextAction: text('next_action').notNull().default(''),
    status: text('status').notNull().default('active'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_cases_client_area').on(table.clientId, table.legalAreaId),
    index('idx_cases_status').on(table.status),
  ],
);

export const caseParties = sqliteTable(
  'case_parties',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .references(() => legalCases.id, { onDelete: 'cascade' }),
    roleInCase: text('role_in_case').notNull(),
    name: text('name').notNull(),
    cpfCnpjNormalized: text('cpf_cnpj_normalized'),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_case_parties_case').on(table.caseId),
    index('idx_case_parties_cpf').on(table.cpfCnpjNormalized),
  ],
);

export const processes = sqliteTable(
  'processes',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .references(() => legalCases.id),
    processKind: text('process_kind').notNull().default('judicial'),
    cnjNumber: text('cnj_number').notNull().default(''),
    adminNumber: text('admin_number').notNull().default(''),
    courtOrOrgan: text('court_or_organ').notNull().default(''),
    comarca: text('comarca').notNull().default(''),
    varaOrUnit: text('vara_or_unit').notNull().default(''),
    instance: text('instance').notNull().default('1º Grau'),
    legalClass: text('legal_class').notNull().default(''),
    subject: text('subject').notNull().default(''),
    partiesSummary: text('parties_summary').notNull().default(''),
    lawyersSummary: text('lawyers_summary').notNull().default(''),
    causeValueCents: integer('cause_value_cents').notNull().default(0),
    filedAt: text('filed_at'),
    lastMovementAt: text('last_movement_at'),
    status: text('status').notNull().default('awaiting_filing'),
    nextAction: text('next_action').notNull().default(''),
    officialUrl: text('official_url').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_processes_case').on(table.caseId),
    index('idx_processes_cnj').on(table.cnjNumber),
  ],
);

export const processMovements = sqliteTable(
  'process_movements',
  {
    id: text('id').primaryKey(),
    processId: text('process_id')
      .notNull()
      .references(() => processes.id, { onDelete: 'cascade' }),
    movementDate: text('movement_date').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    source: text('source').notNull().default('manual'),
    requiresDeadline: integer('requires_deadline', { mode: 'boolean' }).notNull().default(false),
    createdBy: text('created_by').references(() => users.id),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_process_movements_process').on(table.processId, table.movementDate)],
);

export const boards = sqliteTable('boards', {
  id: text('id').primaryKey(),
  legalAreaId: text('legal_area_id').references(() => legalAreas.id),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  deletedAt: text('deleted_at'),
});

export const boardColumns = sqliteTable(
  'board_columns',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    stageKey: text('stage_key').notNull(),
    position: integer('position').notNull(),
    wipLimit: integer('wip_limit'),
    colorHex: text('color_hex').notNull().default('#263D57'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_board_columns_board').on(table.boardId, table.position)],
);

export const cards = sqliteTable(
  'cards',
  {
    id: text('id').primaryKey(),
    boardId: text('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    columnId: text('column_id')
      .notNull()
      .references(() => boardColumns.id),
    clientId: text('client_id').references(() => clients.id),
    caseId: text('case_id').references(() => legalCases.id),
    processId: text('process_id').references(() => processes.id),
    legalAreaId: text('legal_area_id').references(() => legalAreas.id),
    responsibleUserId: text('responsible_user_id').references(() => users.id),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    priority: text('priority').notNull().default('medium'),
    position: integer('position').notNull().default(0),
    startDate: text('start_date'),
    dueDate: text('due_date'),
    involvedValueCents: integer('involved_value_cents').notNull().default(0),
    nextAction: text('next_action').notNull().default(''),
    stageEnteredAt: text('stage_entered_at').notNull(),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_cards_board_col_pos').on(table.boardId, table.columnId, table.position),
    index('idx_cards_due_date').on(table.dueDate),
  ],
);

export const labels = sqliteTable('labels', {
  id: text('id').primaryKey(),
  boardId: text('board_id').references(() => boards.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  colorHex: text('color_hex').notNull(),
  createdAt: text('created_at').notNull(),
});

export const cardLabels = sqliteTable(
  'card_labels',
  {
    cardId: text('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    labelId: text('label_id')
      .notNull()
      .references(() => labels.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.cardId, table.labelId] })],
);

export const cardComments = sqliteTable(
  'card_comments',
  {
    id: text('id').primaryKey(),
    cardId: text('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    content: text('content').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_card_comments_card').on(table.cardId)],
);

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id').references(() => clients.id),
    caseId: text('case_id').references(() => legalCases.id),
    processId: text('process_id').references(() => processes.id),
    cardId: text('card_id').references(() => cards.id),
    assignedUserId: text('assigned_user_id').references(() => users.id),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    priority: text('priority').notNull().default('medium'),
    status: text('status').notNull().default('todo'),
    dueAt: text('due_at'),
    completedAt: text('completed_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_tasks_status_due').on(table.status, table.dueAt),
    index('idx_tasks_card').on(table.cardId),
  ],
);

export const taskChecklists = sqliteTable(
  'task_checklists',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    cardId: text('card_id').references(() => cards.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    isDone: integer('is_done', { mode: 'boolean' }).notNull().default(false),
    position: integer('position').notNull().default(0),
    completedAt: text('completed_at'),
  },
  (table) => [
    index('idx_task_checklists_task').on(table.taskId),
    index('idx_task_checklists_card').on(table.cardId),
  ],
);
