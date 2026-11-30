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
