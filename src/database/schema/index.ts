import { integer, primaryKey, real, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';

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

// === FASE 3: Documentos Inteligentes, Triagem, OCR e Checklists ===

export const importBatches = sqliteTable('import_batches', {
  id: text('id').primaryKey(),
  sourceType: text('source_type').notNull().default('drag_drop'),
  totalFiles: integer('total_files').notNull().default(0),
  processedFiles: integer('processed_files').notNull().default(0),
  pendingReviewFiles: integer('pending_review_files').notNull().default(0),
  failedFiles: integer('failed_files').notNull().default(0),
  status: text('status').notNull().default('running'),
  startedBy: text('started_by').references(() => users.id),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
});

export const documents = sqliteTable(
  'documents',
  {
    id: text('id').primaryKey(),
    importBatchId: text('import_batch_id').references(() => importBatches.id),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    extension: text('extension').notNull(),
    byteSize: integer('byte_size').notNull(),
    sha256: text('sha256').notNull(),
    vaultOriginalRelpath: text('vault_original_relpath').notNull(),
    isEncrypted: integer('is_encrypted', { mode: 'boolean' }).notNull().default(true),
    hasDigitalSignature: integer('has_digital_signature', { mode: 'boolean' })
      .notNull()
      .default(false),
    hasSearchableText: integer('has_searchable_text', { mode: 'boolean' })
      .notNull()
      .default(false),
    pageCount: integer('page_count').notNull().default(1),
    status: text('status').notNull().default('received'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_documents_sha256').on(table.sha256),
    index('idx_documents_status').on(table.status),
  ],
);

export const documentVersions = sqliteTable(
  'document_versions',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull().default(1),
    versionKind: text('version_kind').notNull().default('original'),
    vaultRelpath: text('vault_relpath').notNull(),
    sha256: text('sha256').notNull(),
    byteSize: integer('byte_size').notNull(),
    preservesSignature: integer('preserves_signature', { mode: 'boolean' })
      .notNull()
      .default(true),
    notes: text('notes').notNull().default(''),
    createdBy: text('created_by').references(() => users.id),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_document_versions_doc').on(table.documentId)],
);

export const ocrResults = sqliteTable(
  'ocr_results',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    engine: text('engine').notNull(),
    language: text('language').notNull().default('por'),
    fullText: text('full_text').notNull().default(''),
    pagesJson: text('pages_json').notNull().default('[]'),
    avgConfidence: integer('avg_confidence').notNull().default(0),
    processingMs: integer('processing_ms').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_ocr_results_doc').on(table.documentId)],
);

export const documentClassifications = sqliteTable(
  'document_classifications',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    suggestedDocType: text('suggested_doc_type').notNull(),
    confirmedDocType: text('confirmed_doc_type'),
    confidence: integer('confidence').notNull().default(0),
    extractedEntitiesJson: text('extracted_entities_json').notNull().default('[]'),
    candidateHoldersJson: text('candidate_holders_json').notNull().default('[]'),
    isAmbiguous: integer('is_ambiguous', { mode: 'boolean' }).notNull().default(false),
    ambiguityReason: text('ambiguity_reason').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_doc_classifications_doc').on(table.documentId)],
);

export const reviewQueue = sqliteTable(
  'review_queue',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .unique()
      .references(() => documents.id, { onDelete: 'cascade' }),
    importBatchId: text('import_batch_id').references(() => importBatches.id),
    suggestedClientId: text('suggested_client_id').references(() => clients.id),
    suggestedCaseId: text('suggested_case_id').references(() => legalCases.id),
    suggestedAreaId: text('suggested_area_id').references(() => legalAreas.id),
    suggestedSubfolderCode: text('suggested_subfolder_code').notNull().default('05'),
    suggestedFilename: text('suggested_filename').notNull(),
    duplicateOfDocumentId: text('duplicate_of_document_id'),
    warningsJson: text('warnings_json').notNull().default('[]'),
    reviewStatus: text('review_status').notNull().default('pending'),
    reviewedBy: text('reviewed_by').references(() => users.id),
    reviewedAt: text('reviewed_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_review_queue_status').on(table.reviewStatus)],
);

export const documentLinks = sqliteTable(
  'document_links',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    clientId: text('client_id').references(() => clients.id),
    caseId: text('case_id').references(() => legalCases.id),
    processId: text('process_id').references(() => processes.id),
    legalAreaId: text('legal_area_id').references(() => legalAreas.id),
    subfolderCode: text('subfolder_code').notNull().default('05'),
    standardizedName: text('standardized_name').notNull(),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(true),
    linkedBy: text('linked_by').references(() => users.id),
    createdAt: text('created_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_document_links_client_case').on(table.clientId, table.caseId),
    index('idx_document_links_doc').on(table.documentId),
  ],
);

export const checklistTemplates = sqliteTable('checklist_templates', {
  id: text('id').primaryKey(),
  legalAreaId: text('legal_area_id')
    .notNull()
    .references(() => legalAreas.id),
  demandType: text('demand_type').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(true),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const checklistItems = sqliteTable(
  'checklist_items',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id')
      .notNull()
      .references(() => checklistTemplates.id, { onDelete: 'cascade' }),
    itemKind: text('item_kind').notNull().default('document'),
    docTypeCode: text('doc_type_code').notNull().default('desconhecido'),
    title: text('title').notNull(),
    requirementLevel: text('requirement_level').notNull().default('suggested'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('idx_checklist_items_tpl').on(table.templateId)],
);

export const caseChecklists = sqliteTable(
  'case_checklists',
  {
    id: text('id').primaryKey(),
    caseId: text('case_id')
      .notNull()
      .unique()
      .references(() => legalCases.id, { onDelete: 'cascade' }),
    templateId: text('template_id').references(() => checklistTemplates.id),
    completionPercent: integer('completion_percent').notNull().default(0),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_case_checklists_case').on(table.caseId)],
);

export const caseChecklistItems = sqliteTable(
  'case_checklist_items',
  {
    id: text('id').primaryKey(),
    caseChecklistId: text('case_checklist_id')
      .notNull()
      .references(() => caseChecklists.id, { onDelete: 'cascade' }),
    checklistItemId: text('checklist_item_id').references(() => checklistItems.id),
    title: text('title').notNull(),
    docTypeCode: text('doc_type_code').notNull().default('desconhecido'),
    requirementLevel: text('requirement_level').notNull().default('suggested'),
    status: text('status').notNull().default('missing'),
    linkedDocumentId: text('linked_document_id').references(() => documents.id),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_case_checklist_items_cc').on(table.caseChecklistId)],
);

// === FASE 4: Agenda, Prazos, Audiências e Notificações ===

export const courtCalendars = sqliteTable('court_calendars', {
  id: text('id').primaryKey(),
  courtCode: text('court_code').notNull(),
  name: text('name').notNull(),
  uf: text('uf').notNull().default('BR'),
  year: integer('year').notNull(),
  sourceName: text('source_name').notNull().default('Base Nacional'),
  sourceUrl: text('source_url').notNull().default(''),
  versionTag: text('version_tag').notNull().default('1.0'),
  isVerified: integer('is_verified', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const holidays = sqliteTable(
  'holidays',
  {
    id: text('id').primaryKey(),
    courtCalendarId: text('court_calendar_id').references(() => courtCalendars.id, {
      onDelete: 'cascade',
    }),
    holidayDate: text('holiday_date').notNull(), // YYYY-MM-DD
    scope: text('scope').notNull(), // national | state | municipal | forensic | recess | suspension
    uf: text('uf').notNull().default(''),
    city: text('city').notNull().default(''),
    name: text('name').notNull(),
    suspendsDeadline: integer('suspends_deadline', { mode: 'boolean' }).notNull().default(true),
    sourceReference: text('source_reference').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_holidays_date').on(table.holidayDate)],
);

export const deadlines = sqliteTable(
  'deadlines',
  {
    id: text('id').primaryKey(),
    processId: text('process_id').references(() => processes.id),
    caseId: text('case_id').references(() => legalCases.id),
    clientId: text('client_id').references(() => clients.id),
    title: text('title').notNull(),
    deadlineType: text('deadline_type').notNull().default('processual'),
    initialEventDate: text('initial_event_date').notNull(), // YYYY-MM-DD
    infoSource: text('info_source').notNull().default(''),
    publicationDate: text('publication_date'),
    serviceDate: text('service_date'),
    countingRegime: text('counting_regime').notNull(),
    amount: integer('amount').notNull().default(15),
    unit: text('unit').notNull().default('days'), // days | hours
    courtCalendarId: text('court_calendar_id').references(() => courtCalendars.id),
    calculatedDueAt: text('calculated_due_at').notNull(),
    confirmedDueAt: text('confirmed_due_at'),
    isPreliminary: integer('is_preliminary', { mode: 'boolean' }).notNull().default(true),
    confirmedByUserId: text('confirmed_by_user_id').references(() => users.id),
    confirmedAt: text('confirmed_at'),
    priority: text('priority').notNull().default('high'),
    responsibleUserId: text('responsible_user_id')
      .notNull()
      .references(() => users.id),
    status: text('status').notNull().default('pending_confirmation'), // pending_confirmation | active | completed | overdue | canceled
    fulfillmentDocumentId: text('fulfillment_document_id').references(() => documents.id),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_deadlines_status_due').on(table.status, table.calculatedDueAt)],
);

export const deadlineCalculations = sqliteTable(
  'deadline_calculations',
  {
    id: text('id').primaryKey(),
    deadlineId: text('deadline_id')
      .notNull()
      .references(() => deadlines.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    inputSnapshotJson: text('input_snapshot_json').notNull(),
    dayByDayLogJson: text('day_by_day_log_json').notNull(),
    warningsJson: text('warnings_json').notNull().default('[]'),
    isPreliminary: integer('is_preliminary', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_deadline_calcs_dl').on(table.deadlineId)],
);

export const hearings = sqliteTable(
  'hearings',
  {
    id: text('id').primaryKey(),
    processId: text('process_id').references(() => processes.id),
    caseId: text('case_id').references(() => legalCases.id),
    clientId: text('client_id').references(() => clients.id),
    title: text('title').notNull(),
    hearingType: text('hearing_type').notNull().default('conciliation'),
    scheduledAt: text('scheduled_at').notNull(),
    locationOrLink: text('location_or_link').notNull().default(''),
    modality: text('modality').notNull().default('virtual'),
    scriptNotes: text('script_notes').notNull().default(''),
    status: text('status').notNull().default('scheduled'), // scheduled | completed | postponed | canceled
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_hearings_scheduled').on(table.scheduledAt)],
);

export const calendarEvents = sqliteTable(
  'calendar_events',
  {
    id: text('id').primaryKey(),
    eventKind: text('event_kind').notNull(), // deadline | hearing | appointment | meeting | task | personal
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    startAt: text('start_at').notNull(),
    endAt: text('end_at'),
    allDay: integer('all_day', { mode: 'boolean' }).notNull().default(false),
    clientId: text('client_id').references(() => clients.id),
    caseId: text('case_id').references(() => legalCases.id),
    processId: text('process_id').references(() => processes.id),
    deadlineId: text('deadline_id').references(() => deadlines.id, { onDelete: 'cascade' }),
    hearingId: text('hearing_id').references(() => hearings.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [index('idx_calendar_events_start').on(table.startAt)],
);

export const reminders = sqliteTable(
  'reminders',
  {
    id: text('id').primaryKey(),
    targetType: text('target_type').notNull(), // deadline | hearing | calendar_event | task
    targetId: text('target_id').notNull(),
    offsetRule: text('offset_rule').notNull(), // 30d | 15d | 7d | 5d | 3d | 2d | 1d | same_day | custom
    scheduledFor: text('scheduled_for').notNull(),
    snoozedUntil: text('snoozed_until'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    lastTriggeredAt: text('last_triggered_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_reminders_scheduled').on(table.isActive, table.scheduledFor)],
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    reminderId: text('reminder_id').references(() => reminders.id, { onDelete: 'set null' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    body: text('body').notNull(),
    severity: text('severity').notNull().default('info'), // info | warning | urgent
    deliveryChannel: text('delivery_channel').notNull().default('windows_toast'),
    deliveredAt: text('delivered_at').notNull(),
    readAt: text('read_at'),
    acknowledgedAt: text('acknowledged_at'),
    recoveredAfterRestart: integer('recovered_after_restart', { mode: 'boolean' })
      .notNull()
      .default(false),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_notifications_user_read').on(table.userId, table.readAt)],
);

// === FASE 5: Backups Criptografados e Recuperação ===

export const backups = sqliteTable(
  'backups',
  {
    id: text('id').primaryKey(),
    backupKind: text('backup_kind').notNull().default('manual'), // manual | scheduled | pre_migration | pre_import
    filePath: text('file_path').notNull(),
    byteSize: integer('byte_size').notNull(),
    manifestSha256: text('manifest_sha256').notNull(),
    isEncrypted: integer('is_encrypted', { mode: 'boolean' }).notNull().default(true),
    integrityVerifiedAt: text('integrity_verified_at'),
    status: text('status').notNull().default('completed'), // completed | failed | restored
    errorMessage: text('error_message').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_backups_created').on(table.createdAt)],
);

// =============================================================================
// FASE 6: Produtividade Jurídica, Modelos, Busca Global, Comunicação e Importações
// =============================================================================

export const appointments = sqliteTable(
  'appointments',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    caseId: text('case_id').references(() => legalCases.id, { onDelete: 'set null' }),
    legalAreaId: text('legal_area_id').references(() => legalAreas.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    prospectName: text('prospect_name').notNull().default(''),
    prospectPhone: text('prospect_phone').notNull().default(''),
    channel: text('channel').notNull().default('presencial'), // presencial | video | telefone | whatsapp
    attendanceAt: text('attendance_at').notNull(),
    summary: text('summary').notNull().default(''),
    factsText: text('facts_text').notNull().default(''),
    clientGoal: text('client_goal').notNull().default(''),
    pendingDocumentsJson: text('pending_documents_json').notNull().default('[]'),
    nextSteps: text('next_steps').notNull().default(''),
    nextAttendanceAt: text('next_attendance_at'),
    calendarEventId: text('calendar_event_id').references(() => calendarEvents.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('realizado'), // agendado | em_andamento | realizado | convertido | cancelado
    audioConsentRecorded: integer('audio_consent_recorded', { mode: 'boolean' })
      .notNull()
      .default(false),
    audioConsentText: text('audio_consent_text').notNull().default(''),
    audioDocumentId: text('audio_document_id').references(() => documents.id, {
      onDelete: 'set null',
    }),
    audioTranscript: text('audio_transcript').notNull().default(''),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_appointments_client').on(table.clientId),
    index('idx_appointments_case').on(table.caseId),
    index('idx_appointments_date').on(table.attendanceAt),
  ],
);

export const documentTemplates = sqliteTable(
  'document_templates',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    category: text('category').notNull().default('procuracao'), // procuracao | declaracao | contrato | peticao | requerimento | notificar | snippet
    kind: text('kind').notNull().default('template'), // template | snippet
    legalAreaCode: text('legal_area_code').notNull().default(''),
    description: text('description').notNull().default(''),
    bodyTemplate: text('body_template').notNull().default(''),
    sourceFormat: text('source_format').notNull().default('text'), // text | docx
    sourceVaultPath: text('source_vault_path'),
    sourceSha256: text('source_sha256'),
    variablesJson: text('variables_json').notNull().default('[]'),
    isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    purpose: text('purpose').notNull().default(''),
    isFavorite: integer('is_favorite', { mode: 'boolean' }).notNull().default(false),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    versionNumber: integer('version_number').notNull().default(1),
    defaultLetterheadId: text('default_letterhead_id'),
    richContentJson: text('rich_content_json'),
    pageConfigJson: text('page_config_json'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_document_templates_category').on(table.category),
    index('idx_document_templates_kind').on(table.kind),
  ],
);

export const generatedDocuments = sqliteTable(
  'generated_documents',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id').references(() => documentTemplates.id, {
      onDelete: 'set null',
    }),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    caseId: text('case_id').references(() => legalCases.id, { onDelete: 'set null' }),
    processId: text('process_id').references(() => processes.id, { onDelete: 'set null' }),
    documentId: text('document_id').references(() => documents.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    outputFormat: text('output_format').notNull(), // docx | pdf
    missingFieldsJson: text('missing_fields_json').notNull().default('[]'),
    warningsJson: text('warnings_json').notNull().default('[]'),
    resolvedVariablesJson: text('resolved_variables_json').notNull().default('{}'),
    renderedPreview: text('rendered_preview').notNull().default(''),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_generated_documents_client').on(table.clientId),
    index('idx_generated_documents_case').on(table.caseId),
    index('idx_generated_documents_template').on(table.templateId),
  ],
);

export const communications = sqliteTable(
  'communications',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    caseId: text('case_id').references(() => legalCases.id, { onDelete: 'set null' }),
    channel: text('channel').notNull().default('whatsapp'), // whatsapp | email | telefone | presencial
    templateCode: text('template_code').notNull().default('custom'),
    recipient: text('recipient').notNull().default(''),
    subject: text('subject').notNull().default(''),
    messageBody: text('message_body').notNull(),
    externalUrl: text('external_url').notNull().default(''),
    status: text('status').notNull().default('rascunho'), // rascunho | aberto | enviado_confirmado
    sentAt: text('sent_at'),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_communications_client').on(table.clientId),
    index('idx_communications_status').on(table.status),
  ],
);

export const trelloImportBatches = sqliteTable(
  'trello_import_batches',
  {
    id: text('id').primaryKey(),
    sourceName: text('source_name').notNull(),
    sourceFormat: text('source_format').notNull(), // trello_json | trello_csv | clients_csv | clients_xlsx
    boardId: text('board_id').references(() => boards.id, { onDelete: 'set null' }),
    createdBoard: integer('created_board', { mode: 'boolean' }).notNull().default(false),
    createdColumnIdsJson: text('created_column_ids_json').notNull().default('[]'),
    createdCardIdsJson: text('created_card_ids_json').notNull().default('[]'),
    createdLabelIdsJson: text('created_label_ids_json').notNull().default('[]'),
    createdClientIdsJson: text('created_client_ids_json').notNull().default('[]'),
    importedCount: integer('imported_count').notNull().default(0),
    skippedCount: integer('skipped_count').notNull().default(0),
    status: text('status').notNull().default('applied'), // applied | undone
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: text('created_at').notNull(),
    undoneAt: text('undone_at'),
  },
  (table) => [index('idx_import_batches_status').on(table.status)],
);

// =============================================================================
// FASE 7: Financeiro (em centavos inteiros) e Automações Locais
// =============================================================================

export const feeContracts = sqliteTable(
  'fee_contracts',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'restrict' }),
    caseId: text('case_id').references(() => legalCases.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    feeType: text('fee_type').notNull().default('contractual'), // contractual | sucumbencia | success | consultation
    ownershipType: text('ownership_type').notNull().default('office'), // office | client_funds
    totalAmountCents: integer('total_amount_cents').notNull(),
    installmentsCount: integer('installments_count').notNull().default(1),
    firstDueDate: text('first_due_date').notNull(),
    status: text('status').notNull().default('active'), // active | completed | canceled
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_fee_contracts_client').on(table.clientId),
    index('idx_fee_contracts_case').on(table.caseId),
  ],
);

export const installments = sqliteTable(
  'installments',
  {
    id: text('id').primaryKey(),
    feeContractId: text('fee_contract_id')
      .notNull()
      .references(() => feeContracts.id, { onDelete: 'cascade' }),
    installmentNumber: integer('installment_number').notNull(),
    dueDate: text('due_date').notNull(),
    amountCents: integer('amount_cents').notNull(),
    paidCents: integer('paid_cents').notNull().default(0),
    status: text('status').notNull().default('pending'), // pending | partial | paid | overdue | canceled
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_installments_contract_due').on(table.feeContractId, table.dueDate)],
);

export const financialEntries = sqliteTable(
  'financial_entries',
  {
    id: text('id').primaryKey(),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    caseId: text('case_id').references(() => legalCases.id, { onDelete: 'set null' }),
    entryKind: text('entry_kind').notNull().default('income'), // income | expense | reimbursement | court_cost
    ownershipType: text('ownership_type').notNull().default('office'), // office | client_funds
    category: text('category').notNull().default('Geral'),
    description: text('description').notNull(),
    amountCents: integer('amount_cents').notNull(),
    dueDate: text('due_date').notNull(),
    settledAt: text('settled_at'),
    status: text('status').notNull().default('pending'), // pending | settled | overdue | canceled
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (table) => [
    index('idx_financial_entries_owner_status').on(table.ownershipType, table.status),
    index('idx_financial_entries_client').on(table.clientId),
  ],
);

export const payments = sqliteTable(
  'payments',
  {
    id: text('id').primaryKey(),
    installmentId: text('installment_id').references(() => installments.id, { onDelete: 'set null' }),
    financialEntryId: text('financial_entry_id').references(() => financialEntries.id, {
      onDelete: 'set null',
    }),
    paidAt: text('paid_at').notNull(),
    amountCents: integer('amount_cents').notNull(),
    paymentMethod: text('payment_method').notNull().default('pix'), // pix | boleto | transferencia | cartao | dinheiro | alvara
    receiptNumber: text('receipt_number').notNull(),
    receiptDocumentId: text('receipt_document_id').references(() => documents.id, {
      onDelete: 'set null',
    }),
    notes: text('notes').notNull().default(''),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_payments_paid_at').on(table.paidAt)],
);

export const automations = sqliteTable('automations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  triggerEvent: text('trigger_event').notNull(),
  conditionsJson: text('conditions_json').notNull().default('[]'),
  actionsJson: text('actions_json').notNull().default('[]'),
  isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(false),
  testMode: integer('test_mode', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const automationRuns = sqliteTable(
  'automation_runs',
  {
    id: text('id').primaryKey(),
    automationId: text('automation_id')
      .notNull()
      .references(() => automations.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    triggerPayloadJson: text('trigger_payload_json').notNull().default('{}'),
    executedActionsJson: text('executed_actions_json').notNull().default('[]'),
    status: text('status').notNull().default('dry_run'), // success | failed | skipped | dry_run
    errorMessage: text('error_message').notNull().default(''),
    executedAt: text('executed_at').notNull(),
  },
  (table) => [index('idx_automation_runs_auto_date').on(table.automationId, table.executedAt)],
);

// =============================================================================
// FASE 8: Inteligência Artificial Avançada (Opcional / Opt-in) & Integrações
// =============================================================================

export const integrations = sqliteTable('integrations', {
  id: text('id').primaryKey(),
  providerCode: text('provider_code').notNull().unique(),
  category: text('category').notNull().default('ai'),
  isEnabled: integer('is_enabled', { mode: 'boolean' }).notNull().default(false),
  configEncryptedJson: text('config_encrypted_json').notNull(),
  lastSyncAt: text('last_sync_at'),
  status: text('status').notNull().default('configured'),
  updatedAt: text('updated_at').notNull(),
});

export const aiRequests = sqliteTable(
  'ai_requests',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull(), // ollama | gemini | openai | anthropic
    modelName: text('model_name').notNull(),
    caseId: text('case_id').references(() => legalCases.id, { onDelete: 'set null' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    promptPurpose: text('prompt_purpose').notNull(),
    userPrompt: text('user_prompt').notNull().default(''),
    referencedDocumentIdsJson: text('referenced_document_ids_json').notNull().default('[]'),
    citationsJson: text('citations_json').notNull().default('[]'),
    injectionAlertsJson: text('injection_alerts_json').notNull().default('[]'),
    externalConsentConfirmed: integer('external_consent_confirmed', { mode: 'boolean' })
      .notNull()
      .default(false),
    responseText: text('response_text').notNull().default(''),
    status: text('status').notNull().default('completed'), // completed | blocked | error
    errorMessage: text('error_message').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_ai_requests_case').on(table.caseId),
    index('idx_ai_requests_created').on(table.createdAt),
  ],
);

// =============================================================================
// Controle de Horas Trabalhadas (v1.2.0 — Migration 0009)
// =============================================================================

export const timeEntries = sqliteTable(
  'time_entries',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    caseId: text('case_id').references(() => legalCases.id, { onDelete: 'set null' }),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    description: text('description').notNull().default(''),
    startedAt: text('started_at').notNull(),
    endedAt: text('ended_at'),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    hourlyRateCents: integer('hourly_rate_cents').notNull().default(0),
    billable: integer('billable', { mode: 'boolean' }).notNull().default(true),
    status: text('status').notNull().default('running'),
    billedEntryId: text('billed_entry_id').references(() => financialEntries.id, {
      onDelete: 'set null',
    }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_time_entries_case').on(table.caseId),
    index('idx_time_entries_status').on(table.status),
  ],
);

// =============================================================================
// Estúdio de Documentos e Identidade Visual (v1.4.0-rc.1 — Migration 0012)
// =============================================================================

export const studioAssets = sqliteTable(
  'studio_assets',
  {
    id: text('id').primaryKey(),
    assetKind: text('asset_kind').notNull(),
    name: text('name').notNull(),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    extension: text('extension').notNull(),
    byteSize: integer('byte_size').notNull(),
    sha256: text('sha256').notNull(),
    vaultRelpath: text('vault_relpath').notNull(),
    widthPx: integer('width_px'),
    heightPx: integer('height_px'),
    tagsJson: text('tags_json').notNull().default('[]'),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdBy: text('created_by'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_studio_assets_kind').on(table.assetKind)],
);

export const visualIdentities = sqliteTable('visual_identities', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  officeName: text('office_name').notNull().default(''),
  lawyerName: text('lawyer_name').notNull().default(''),
  oabDisplay: text('oab_display').notNull().default(''),
  cpfCnpj: text('cpf_cnpj').notNull().default(''),
  address: text('address').notNull().default(''),
  phone: text('phone').notNull().default(''),
  whatsapp: text('whatsapp').notNull().default(''),
  email: text('email').notNull().default(''),
  website: text('website').notNull().default(''),
  socialLinksJson: text('social_links_json').notNull().default('{}'),
  primaryColor: text('primary_color').notNull().default('#14263D'),
  secondaryColor: text('secondary_color').notNull().default('#D7B57A'),
  accentColor: text('accent_color').notNull().default('#1E3A5F'),
  textColor: text('text_color').notNull().default('#1E293B'),
  fontFamily: text('font_family').notNull().default('Calibri'),
  headerText: text('header_text').notNull().default(''),
  footerText: text('footer_text').notNull().default(''),
  institutionalNote: text('institutional_note').notNull().default(''),
  primaryLogoAssetId: text('primary_logo_asset_id'),
  secondaryLogoAssetId: text('secondary_logo_asset_id'),
  transparentLogoAssetId: text('transparent_logo_asset_id'),
  watermarkAssetId: text('watermark_asset_id'),
  signatureAssetId: text('signature_asset_id'),
  initialAssetId: text('initial_asset_id'),
  defaultLetterheadId: text('default_letterhead_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const letterheadTemplates = sqliteTable(
  'letterhead_templates',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    styleKey: text('style_key').notNull().default('custom'),
    description: text('description').notNull().default(''),
    isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    defaultForCategory: text('default_for_category'),
    pageSize: text('page_size').notNull().default('A4'),
    marginsJson: text('margins_json').notNull().default('{"topMm":28,"rightMm":22,"bottomMm":24,"leftMm":25}'),
    headerFirstPageOnly: integer('header_first_page_only', { mode: 'boolean' }).notNull().default(false),
    differentContinuationHeader: integer('different_continuation_header', { mode: 'boolean' }).notNull().default(false),
    showPageNumbers: integer('show_page_numbers', { mode: 'boolean' }).notNull().default(true),
    backgroundAssetId: text('background_asset_id'),
    backgroundOpacity: real('background_opacity').notNull().default(1.0),
    backgroundFit: text('background_fit').notNull().default('cover'),
    sourceAssetId: text('source_asset_id'),
    sourceFormat: text('source_format').notNull().default('canvas'),
    elementsJson: text('elements_json').notNull().default('[]'),
    continuationElementsJson: text('continuation_elements_json').notNull().default('[]'),
    footerElementsJson: text('footer_elements_json').notNull().default('[]'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_letterhead_cat').on(table.defaultForCategory)],
);

export const documentTemplateVersions = sqliteTable(
  'document_template_versions',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id')
      .notNull()
      .references(() => documentTemplates.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    bodyTemplate: text('body_template').notNull(),
    richContentJson: text('rich_content_json'),
    changeNote: text('change_note').notNull().default(''),
    createdBy: text('created_by'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_tpl_versions_tpl').on(table.templateId, table.versionNumber)],
);

export const documentDrafts = sqliteTable(
  'document_drafts',
  {
    id: text('id').primaryKey(),
    templateId: text('template_id'),
    title: text('title').notNull(),
    clientId: text('client_id'),
    caseId: text('case_id'),
    processId: text('process_id'),
    visualIdentityId: text('visual_identity_id'),
    letterheadId: text('letterhead_id'),
    bodyText: text('body_text').notNull().default(''),
    richContentJson: text('rich_content_json'),
    pageConfigJson: text('page_config_json'),
    customVariablesJson: text('custom_variables_json').notNull().default('{}'),
    signatureAuthorized: integer('signature_authorized', { mode: 'boolean' }).notNull().default(false),
    updatedBy: text('updated_by'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_drafts_updated').on(table.updatedAt)],
);

export const documentKits = sqliteTable('document_kits', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('atendimento'),
  templateIdsJson: text('template_ids_json').notNull().default('[]'),
  defaultLetterheadId: text('default_letterhead_id'),
  defaultVisualIdentityId: text('default_visual_identity_id'),
  isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
