import type { AvailableLoginUserDto, RoleCode, ThemeMode } from './auth';
import type { SerializedAppError } from '../errors';

export type IpcResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: SerializedAppError };

export interface SystemStatusDto {
  initialized: boolean;
  unlocked: boolean;
  dpapiEnabled: boolean;
  dpapiAvailable: boolean;
  theme: ThemeMode;
  inactivityMinutes: number;
  defaultVaultRootPath: string;
  defaultBackupRootPath: string;
  vaultRootPath: string | null;
  backupRootPath: string | null;
  appVersion: string;
  currentUser: {
    id: string;
    fullName: string;
    roleCode: RoleCode;
    oabDisplay: string;
  } | null;
  availableUsers?: AvailableLoginUserDto[];
}

export interface UpdateCheckResultDto {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  publishedAt: string | null;
  assetUrls: Array<{
    name: string;
    downloadUrl: string;
    sizeBytes: number;
  }>;
  requiresPreUpdateBackup: true;
  checkedAt: string;
}

export interface CloudPathCheckDto {
  isCloudSynced: boolean;
  provider?: string;
  warning?: string;
}

export interface OfficeSettingsDto {
  id: string;
  lawyerName: string;
  oabNumber: string;
  oabUf: string;
  officeName: string;
  cpfCnpj: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  logoPath: string | null;
  docHeaderText: string;
  docFooterText: string;
  timezone: string;
  clientCodeFormat: string;
  vaultRootPath: string;
  backupRootPath: string;
  updatedAt: string;
}

export interface LegalAreaDto {
  id: string;
  code: string;
  name: string;
  folderSlug: string;
  colorHex: string;
  isActive: boolean;
  sortOrder: number;
}

export interface AuditLogDto {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summaryJson: string;
  prevHash: string;
  entryHash: string;
  occurredAt: string;
}

export interface AuditVerifyDto {
  valid: boolean;
  checkedCount: number;
  brokenAtId?: string;
}

export interface AppSettingsDto {
  theme: ThemeMode;
  inactivityMinutes: number;
  dpapiEnabled: boolean;
  aiEnabled: boolean;
  notificationsDefaultOffsets: string[];
}

export const IPC_CHANNELS = {
  SYSTEM_STATUS: 'system:status',
  SYSTEM_SELECT_DIRECTORY: 'system:selectDirectory',
  SYSTEM_SELECT_IMAGE: 'system:selectImageFile',
  SYSTEM_CHECK_CLOUD_PATH: 'system:checkCloudPath',
  SYSTEM_SET_THEME: 'system:setTheme',
  AUTH_GENERATE_RECOVERY_KEY: 'auth:generateRecoveryKey',
  AUTH_COMPLETE_ONBOARDING: 'auth:completeOnboarding',
  AUTH_LOGIN: 'auth:login',
  AUTH_UNLOCK_DPAPI: 'auth:unlockDpapi',
  AUTH_RECOVER: 'auth:recover',
  AUTH_CHANGE_PASSWORD: 'auth:changePassword',
  AUTH_LOCK: 'auth:lock',
  AUTH_HEARTBEAT: 'auth:heartbeat',
  AUTH_EVENT_LOCKED: 'auth:event:locked',
  OFFICE_GET: 'office:get',
  OFFICE_UPDATE: 'office:update',
  OFFICE_UPLOAD_LOGO: 'office:uploadLogo',
  AREAS_LIST: 'areas:list',
  AREAS_TOGGLE: 'areas:toggle',
  AREAS_CREATE: 'areas:create',
  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE_PREFERENCES: 'settings:updatePreferences',
  SETTINGS_UPDATE_SECURITY: 'settings:updateSecurity',
  AUDIT_LIST: 'audit:list',
  AUDIT_VERIFY: 'audit:verify',
  // Fase 2 — Gestão Jurídica Básica
  CLIENTS_LIST: 'clients:list',
  CLIENTS_GET: 'clients:get',
  CLIENTS_CREATE: 'clients:create',
  CLIENTS_UPDATE: 'clients:update',
  CLIENTS_ARCHIVE: 'clients:archive',
  CLIENTS_CHECK_CONFLICTS: 'clients:checkConflicts',
  CASES_LIST: 'cases:list',
  CASES_GET: 'cases:get',
  CASES_CREATE: 'cases:create',
  CASES_UPDATE: 'cases:update',
  CASES_CHECK_CONFLICTS: 'cases:checkConflicts',
  PROCESSES_LIST: 'processes:list',
  PROCESSES_GET: 'processes:get',
  PROCESSES_CREATE: 'processes:create',
  PROCESSES_UPDATE: 'processes:update',
  PROCESSES_REGISTER_FILING: 'processes:registerFiling',
  PROCESSES_ADD_MOVEMENT: 'processes:addMovement',
  PROCESSES_DELETE_IMPACT: 'processes:deleteImpact',
  PROCESSES_DELETE: 'processes:delete',
  PROCESSES_RESTORE: 'processes:restore',
  KANBAN_BOARDS_LIST: 'kanban:boards:list',
  KANBAN_BOARDS_CREATE: 'kanban:boards:create',
  KANBAN_BOARD_GET: 'kanban:board:get',
  KANBAN_COLUMNS_CREATE: 'kanban:columns:create',
  KANBAN_CARDS_CREATE: 'kanban:cards:create',
  KANBAN_CARDS_GET: 'kanban:cards:get',
  KANBAN_CARDS_UPDATE: 'kanban:cards:update',
  KANBAN_CARDS_MOVE: 'kanban:cards:move',
  KANBAN_CARDS_DUPLICATE: 'kanban:cards:duplicate',
  KANBAN_LABELS_CREATE: 'kanban:labels:create',
  KANBAN_CARDS_TOGGLE_LABEL: 'kanban:cards:toggleLabel',
  KANBAN_CARDS_ADD_COMMENT: 'kanban:cards:addComment',
  KANBAN_CARDS_ADD_CHECKLIST: 'kanban:cards:addChecklist',
  KANBAN_CHECKLIST_TOGGLE: 'kanban:checklist:toggle',
  TASKS_LIST: 'tasks:list',
  TASKS_CREATE: 'tasks:create',
  TASKS_UPDATE_STATUS: 'tasks:updateStatus',
  TASKS_ADD_CHECKLIST: 'tasks:addChecklist',
  TASKS_DELETE: 'tasks:delete',
  DASHBOARD_SUMMARY: 'dashboard:summary',
  DASHBOARD_SAVE_WIDGETS: 'dashboard:saveWidgets',
  MY_DAY_SUMMARY: 'myDay:summary',
  // Fase 3 — Documentos Inteligentes, Triagem, OCR e PDF
  SYSTEM_SELECT_IMPORT_FILES: 'system:selectImportFiles',
  SYSTEM_OPEN_FOLDER: 'system:openFolder',
  SYSTEM_OPEN_EXPORTED_DOCUMENT: 'system:openExportedDocument',
  TRIAGE_IMPORT_PATHS: 'triage:importPaths',
  TRIAGE_QUEUE_LIST: 'triage:queue:list',
  TRIAGE_QUEUE_DETAIL: 'triage:queue:detail',
  TRIAGE_APPROVE: 'triage:approve',
  TRIAGE_BATCH_APPROVE: 'triage:batchApprove',
  TRIAGE_REJECT: 'triage:reject',
  TRIAGE_REPROCESS: 'triage:reprocess',
  TRIAGE_WATCHED_GET: 'triage:watched:get',
  TRIAGE_WATCHED_SET: 'triage:watched:set',
  DOCUMENTS_LIST: 'documents:list',
  DOCUMENTS_PREVIEW: 'documents:preview',
  DOCUMENTS_VERSIONS: 'documents:versions',
  DOCUMENTS_RENAME: 'documents:rename',
  DOCUMENTS_TRASH: 'documents:trash',
  DOCUMENTS_RESTORE: 'documents:restore',
  DOCUMENTS_EXPORT_FOLDERS: 'documents:exportFolders',
  DOCUMENTS_BUILD_DOSSIER: 'documents:buildDossier',
  DOCUMENTS_PDF_EXTRACT_ROTATE: 'documents:pdfExtractRotate',
  DOCUMENTS_PDF_REDACT: 'documents:pdfRedact',
  CHECKLISTS_TEMPLATES_LIST: 'checklists:templates:list',
  CHECKLISTS_CASE_GET: 'checklists:case:get',
  CHECKLISTS_CASE_APPLY: 'checklists:case:apply',
  CHECKLISTS_CASE_TOGGLE_ITEM: 'checklists:case:toggleItem',
  CHECKLISTS_CASE_ADD_ITEM: 'checklists:case:addItem',
  // Fase 4 — Agenda, Prazos, Audiências e Notificações Windows
  DEADLINES_PREVIEW: 'deadlines:preview',
  DEADLINES_LIST: 'deadlines:list',
  DEADLINES_GET: 'deadlines:get',
  DEADLINES_CREATE: 'deadlines:create',
  DEADLINES_CONFIRM: 'deadlines:confirm',
  DEADLINES_COMPLETE: 'deadlines:complete',
  DEADLINES_REOPEN: 'deadlines:reopen',
  DEADLINES_DELETE: 'deadlines:delete',
  CALENDARS_LIST: 'calendars:list',
  CALENDARS_CREATE: 'calendars:create',
  CALENDARS_SET_VERIFIED: 'calendars:setVerified',
  HOLIDAYS_LIST: 'holidays:list',
  HOLIDAYS_CREATE: 'holidays:create',
  HOLIDAYS_DELETE: 'holidays:delete',
  HEARINGS_LIST: 'hearings:list',
  HEARINGS_CREATE: 'hearings:create',
  HEARINGS_UPDATE: 'hearings:update',
  HEARINGS_DELETE: 'hearings:delete',
  AGENDA_RANGE: 'agenda:range',
  AGENDA_EVENT_CREATE: 'agenda:event:create',
  AGENDA_EVENT_DELETE: 'agenda:event:delete',
  NOTIFICATIONS_LIST: 'notifications:list',
  NOTIFICATIONS_BRIEFING: 'notifications:briefing',
  NOTIFICATIONS_MARK_READ: 'notifications:markRead',
  NOTIFICATIONS_ACKNOWLEDGE: 'notifications:acknowledge',
  NOTIFICATIONS_MARK_ALL_READ: 'notifications:markAllRead',
  NOTIFICATIONS_SNOOZE: 'notifications:snooze',
  NOTIFICATIONS_PREFS_GET: 'notifications:prefs:get',
  NOTIFICATIONS_PREFS_SET: 'notifications:prefs:set',
  NOTIFICATIONS_TEST_WINDOWS: 'notifications:testWindows',
  NOTIFICATIONS_EVENT_NEW: 'notifications:event:new',
  NAVIGATION_EVENT_OPEN_MODULE: 'navigation:event:openModule',
  // Fase 5 — Backup Criptografado e Restauração
  SYSTEM_SELECT_BACKUP_FILE: 'system:selectBackupFile',
  BACKUP_LIST: 'backup:list',
  BACKUP_CREATE: 'backup:create',
  BACKUP_VALIDATE: 'backup:validate',
  BACKUP_RESTORE: 'backup:restore',
  // Fase 6 — Produtividade Jurídica, FTS5, Comunicação e Importadores
  SYSTEM_OPEN_EXTERNAL_URL: 'system:openExternalUrl',
  SYSTEM_SELECT_PRODUCTIVITY_FILE: 'system:selectProductivityFile',
  SYSTEM_SELECT_SAVE_FILE: 'system:selectSaveFile',
  APPOINTMENTS_LIST: 'appointments:list',
  APPOINTMENTS_GET: 'appointments:get',
  APPOINTMENTS_CREATE: 'appointments:create',
  APPOINTMENTS_UPDATE: 'appointments:update',
  APPOINTMENTS_ATTACH_AUDIO: 'appointments:attachAudio',
  TEMPLATES_LIST: 'templates:list',
  TEMPLATES_GET: 'templates:get',
  TEMPLATES_CREATE: 'templates:create',
  TEMPLATES_UPDATE: 'templates:update',
  TEMPLATES_IMPORT_DOCX: 'templates:importDocx',
  TEMPLATES_PREVIEW_GEN: 'templates:previewGeneration',
  TEMPLATES_GENERATE: 'templates:generate',
  TEMPLATES_CHECK_CONSISTENCY: 'templates:checkConsistency',
  TEMPLATES_LIST_GENERATED: 'templates:listGenerated',
  SEARCH_GLOBAL: 'search:global',
  SEARCH_REBUILD_INDEX: 'search:rebuildIndex',
  COMMUNICATIONS_TEMPLATES: 'communications:templates',
  COMMUNICATIONS_LIST: 'communications:list',
  COMMUNICATIONS_PREPARE: 'communications:prepare',
  COMMUNICATIONS_MARK_STATUS: 'communications:markStatus',
  IMPORTERS_BATCHES_LIST: 'importers:batches:list',
  IMPORTERS_TRELLO_PREVIEW: 'importers:trello:preview',
  IMPORTERS_TRELLO_APPLY: 'importers:trello:apply',
  IMPORTERS_CLIENTS_PREVIEW: 'importers:clients:preview',
  IMPORTERS_CLIENTS_APPLY: 'importers:clients:apply',
  IMPORTERS_UNDO_BATCH: 'importers:undoBatch',
  // Fase 7 — Financeiro, Relatórios e Automações Locais
  FINANCE_SUMMARY: 'finance:summary',
  FINANCE_CONTRACTS_LIST: 'finance:contracts:list',
  FINANCE_CONTRACTS_CREATE: 'finance:contracts:create',
  FINANCE_ENTRIES_LIST: 'finance:entries:list',
  FINANCE_ENTRIES_CREATE: 'finance:entries:create',
  FINANCE_ENTRIES_CANCEL: 'finance:entries:cancel',
  FINANCE_PAYMENTS_LIST: 'finance:payments:list',
  FINANCE_PAYMENTS_RECORD: 'finance:payments:record',
  FINANCE_EXPORT_LEDGER: 'finance:exportLedger',
  FINANCE_EXPORT_RECEIPT: 'finance:exportReceipt',
  REPORTS_GENERATE: 'reports:generate',
  REPORTS_EXPORT: 'reports:export',
  AUTOMATIONS_LIST: 'automations:list',
  AUTOMATIONS_CREATE: 'automations:create',
  AUTOMATIONS_UPDATE: 'automations:update',
  AUTOMATIONS_DELETE: 'automations:delete',
  AUTOMATIONS_TEST: 'automations:test',
  AUTOMATIONS_RUNS_LIST: 'automations:runs:list',
  // Fase 8 — Inteligência Artificial Avançada (Opcional / Opt-in)
  AI_CONFIG_GET: 'ai:config:get',
  AI_CONFIG_SAVE: 'ai:config:save',
  AI_TEST_CONNECTION: 'ai:testConnection',
  AI_CASE_DOCUMENTS_LIST: 'ai:caseDocuments:list',
  AI_RUN_ANALYSIS: 'ai:runAnalysis',
  AI_HISTORY_LIST: 'ai:history:list',
  // v1.1.0 — Central de Dependências e Modelos Locais (Ollama)
  AI_ENV_STATUS: 'ai:env:status',
  AI_INSTALL_OLLAMA: 'ai:env:installOllama',
  AI_START_OLLAMA: 'ai:env:startOllama',
  AI_PULL_MODEL: 'ai:env:pullModel',
  AI_DELETE_MODEL: 'ai:env:deleteModel',
  AI_EVENT_PROGRESS: 'ai:event:progress',
  // v1.2.0 — Consulta Oficial ao DataJud (CNJ — Opt-in), Leitor de Intimações e Otimizador de PDF
  DATAJUD_CONFIG_GET: 'datajud:config:get',
  DATAJUD_CONFIG_SAVE: 'datajud:config:save',
  DATAJUD_SYNC_PROCESS: 'datajud:syncProcess',
  CALCULATIONS_COMPUTE: 'calculations:compute',
  CALCULATIONS_SAVE: 'calculations:save',
  CALCULATIONS_LIST: 'calculations:list',
  CALCULATIONS_GET: 'calculations:get',
  CALCULATIONS_DELETE: 'calculations:delete',
  CALCULATIONS_RESTORE: 'calculations:restore',
  CALCULATIONS_EXPORT: 'calculations:export',
  CALCULATIONS_INDICES_STATUS: 'calculations:indicesStatus',
  CALCULATIONS_INDICES_UPDATE: 'calculations:indicesUpdate',
  CNJ_MONITOR_CONFIG_GET: 'cnjMonitor:config:get',
  CNJ_MONITOR_CONFIG_SAVE: 'cnjMonitor:config:save',
  CNJ_MONITOR_RUN: 'cnjMonitor:run',
  DJEN_LIST: 'djen:list',
  DJEN_COUNT_NEW: 'djen:countNew',
  DJEN_LINK: 'djen:link',
  DJEN_SET_STATUS: 'djen:setStatus',
  DJEN_MARK_ACTION: 'djen:markAction',
  CNJ_MONITOR_EVENT_DONE: 'cnjMonitor:event:done',
  INTIMATION_PARSE_TEXT: 'intimation:parseText',
  INTIMATION_PARSE_FILE: 'intimation:parseFile',
  DOCUMENTS_PDF_OPTIMIZE: 'documents:pdfOptimize',
  PROCESSES_GENERATE_CLIENT_REPORT: 'processes:generateClientReport',
  CLIENTS_LOOKUP_CEP: 'clients:lookupCep',
  CLIENTS_LOOKUP_CNPJ: 'clients:lookupCnpj',
  CASES_TIMELINE: 'cases:timeline',
  TIME_ENTRIES_LIST: 'time:entries:list',
  TIME_ENTRIES_START: 'time:entries:start',
  TIME_ENTRIES_STOP: 'time:entries:stop',
  TIME_ENTRIES_LOG_MANUAL: 'time:entries:logManual',
  TIME_ENTRIES_DELETE: 'time:entries:delete',
  TIME_ENTRIES_BILL_TO_FINANCE: 'time:entries:billToFinance',
  // v1.2.0 — Grupo 4: Backup Agendado, Atualizações GitHub e Usuários RBAC
  BACKUP_SCHEDULE_GET: 'backup:schedule:get',
  BACKUP_SCHEDULE_SAVE: 'backup:schedule:save',
  BACKUP_SCHEDULE_RUN_NOW: 'backup:schedule:runNow',
  SYSTEM_CHECK_UPDATES: 'system:checkUpdates',
  USERS_LIST: 'users:list',
  USERS_CREATE: 'users:create',
  USERS_UPDATE: 'users:update',
  USERS_RESET_PASSWORD: 'users:resetPassword',
  // v1.4.0-rc.1 — Estúdio de Documentos e Identidade Visual
  SYSTEM_SELECT_STUDIO_FILE: 'system:selectStudioFile',
  STUDIO_IDENTITIES_LIST: 'studio:identities:list',
  STUDIO_IDENTITIES_SAVE: 'studio:identities:save',
  STUDIO_IDENTITIES_SET_DEFAULT: 'studio:identities:setDefault',
  STUDIO_IDENTITIES_DELETE: 'studio:identities:delete',
  STUDIO_ASSETS_LIST: 'studio:assets:list',
  STUDIO_ASSETS_IMPORT: 'studio:assets:import',
  STUDIO_ASSETS_DATA_URL: 'studio:assets:dataUrl',
  STUDIO_ASSETS_ARCHIVE: 'studio:assets:archive',
  STUDIO_LETTERHEADS_LIST: 'studio:letterheads:list',
  STUDIO_LETTERHEADS_SAVE: 'studio:letterheads:save',
  STUDIO_LETTERHEADS_DUPLICATE: 'studio:letterheads:duplicate',
  STUDIO_LETTERHEADS_DELETE: 'studio:letterheads:delete',
  STUDIO_LETTERHEADS_IMPORT: 'studio:letterheads:import',
  STUDIO_TEMPLATES_LIST: 'studio:templates:list',
  STUDIO_TEMPLATES_SAVE_VERSIONED: 'studio:templates:saveVersioned',
  STUDIO_TEMPLATES_TOGGLE_FAVORITE: 'studio:templates:toggleFavorite',
  STUDIO_TEMPLATES_SET_ARCHIVED: 'studio:templates:setArchived',
  STUDIO_TEMPLATES_DUPLICATE: 'studio:templates:duplicate',
  STUDIO_TEMPLATES_VERSIONS: 'studio:templates:versions',
  STUDIO_TEMPLATES_RESTORE_VERSION: 'studio:templates:restoreVersion',
  STUDIO_TEMPLATES_IMPORT_PERSONAL: 'studio:templates:importPersonal',
  STUDIO_DRAFTS_LIST: 'studio:drafts:list',
  STUDIO_DRAFTS_SAVE: 'studio:drafts:save',
  STUDIO_DRAFTS_DELETE: 'studio:drafts:delete',
  STUDIO_VARIABLES_RESOLVE: 'studio:variables:resolve',
  STUDIO_GENERATE: 'studio:generate',
  STUDIO_REVIEW_UPDATE_RECORD: 'studio:review:updateRecord',
  EXPLORER_STATE: 'explorer:state',
  EXPLORER_FOLDER_CREATE: 'explorer:folder:create',
  EXPLORER_FOLDER_RENAME: 'explorer:folder:rename',
  EXPLORER_FOLDER_MOVE: 'explorer:folder:move',
  EXPLORER_FOLDER_DUPLICATE: 'explorer:folder:duplicate',
  EXPLORER_FOLDER_ARCHIVE: 'explorer:folder:archive',
  EXPLORER_FOLDER_TRASH: 'explorer:folder:trash',
  EXPLORER_FOLDER_RESTORE: 'explorer:folder:restore',
  EXPLORER_FOLDER_PURGE: 'explorer:folder:purge',
  EXPLORER_FOLDER_FAVORITE: 'explorer:folder:favorite',
  EXPLORER_FOLDER_EXPORT: 'explorer:folder:export',
  EXPLORER_DOC_FAVORITE: 'explorer:doc:favorite',
  EXPLORER_DOCS_TRANSFER: 'explorer:docs:transfer',
  EXPLORER_DOCS_REMOVE: 'explorer:docs:remove',
  EXPLORER_SUGGEST: 'explorer:suggest',
  EXPLORER_DOC_EXPORT: 'explorer:doc:export',
  EXPLORER_CONTENT_SEARCH: 'explorer:content:search',
  EXPLORER_THUMBS_GET: 'explorer:thumbs:get',
  EXPLORER_THUMB_SAVE: 'explorer:thumb:save',
  REVIEW_MEMORY_GET: 'review:memory:get',
  REVIEW_MEMORY_REMEMBER: 'review:memory:remember',
  STUDIO_KITS_LIST: 'studio:kits:list',
  STUDIO_KITS_SAVE: 'studio:kits:save',
  STUDIO_KITS_DELETE: 'studio:kits:delete',
  STUDIO_BATCH_PREVIEW: 'studio:batch:preview',
  STUDIO_BATCH_GENERATE: 'studio:batch:generate',
} as const;
