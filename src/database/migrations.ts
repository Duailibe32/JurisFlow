import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3-multiple-ciphers';

export interface MigrationDefinition {
  version: string;
  name: string;
  sql: string;
}

export const PHASE1_MIGRATIONS: readonly MigrationDefinition[] = [
  {
    version: '0001',
    name: 'phase1_foundation',
    sql: `
      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY NOT NULL,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id TEXT PRIMARY KEY NOT NULL,
        code TEXT NOT NULL UNIQUE,
        module TEXT NOT NULL,
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        PRIMARY KEY (role_id, permission_id)
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY NOT NULL,
        role_id TEXT NOT NULL REFERENCES roles(id),
        username TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        oab_number TEXT,
        oab_uf TEXT,
        email TEXT,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        wrapped_dek TEXT NOT NULL,
        recovery_wrapped_dek TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        last_login_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);

      CREATE TABLE IF NOT EXISTS office_settings (
        id TEXT PRIMARY KEY NOT NULL,
        lawyer_name TEXT NOT NULL,
        oab_number TEXT NOT NULL,
        oab_uf TEXT NOT NULL,
        office_name TEXT NOT NULL,
        cpf_cnpj TEXT NOT NULL DEFAULT '',
        address_json TEXT NOT NULL DEFAULT '""',
        phone TEXT NOT NULL DEFAULT '',
        whatsapp TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        logo_path TEXT,
        signature_path TEXT,
        doc_header_text TEXT NOT NULL DEFAULT '',
        doc_footer_text TEXT NOT NULL DEFAULT '',
        timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
        client_code_format TEXT NOT NULL DEFAULT 'CLI-0001',
        vault_root_path TEXT NOT NULL,
        backup_root_path TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY NOT NULL,
        value_json TEXT NOT NULL,
        is_sensitive INTEGER NOT NULL DEFAULT 0,
        updated_by TEXT REFERENCES users(id),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS legal_areas (
        id TEXT PRIMARY KEY NOT NULL,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        folder_slug TEXT NOT NULL,
        color_hex TEXT NOT NULL DEFAULT '#263D57',
        icon TEXT NOT NULL DEFAULT 'Scale',
        is_active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT REFERENCES users(id),
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        summary_json TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL,
        occurred_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_logs_occurred_at ON audit_logs(occurred_at);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
    `,
  },
];

export interface MigrationRunResult {
  appliedVersions: string[];
  preMigrationBackupPath: string | null;
}

export function runDatabaseMigrations(
  sqlite: Database.Database,
  dbFilePath: string,
  migrations: readonly MigrationDefinition[] = PHASE1_MIGRATIONS,
): MigrationRunResult {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _jurisflow_migrations (
      version TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = sqlite
    .prepare('SELECT version FROM _jurisflow_migrations')
    .all() as Array<{ version: string }>;
  const appliedSet = new Set(appliedRows.map((r) => r.version));

  const pending = migrations.filter((m) => !appliedSet.has(m.version));
  if (pending.length === 0) {
    return { appliedVersions: [], preMigrationBackupPath: null };
  }

  let preMigrationBackupPath: string | null = null;
  // Se já existiam migrations aplicadas antes (upgrade de versão), cria backup pré-migração
  if (appliedSet.size > 0 && fs.existsSync(dbFilePath)) {
    const backupDir = path.join(path.dirname(dbFilePath), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    preMigrationBackupPath = path.join(backupDir, `pre-migration-${stamp}.db`);
    sqlite.pragma('wal_checkpoint(FULL)');
    fs.copyFileSync(dbFilePath, preMigrationBackupPath);
  }

  const appliedVersions: string[] = [];
  const applyAll = sqlite.transaction(() => {
    for (const migration of pending) {
      sqlite.exec(migration.sql);
      sqlite
        .prepare(
          'INSERT INTO _jurisflow_migrations (version, name, applied_at) VALUES (?, ?, ?)',
        )
        .run(migration.version, migration.name, new Date().toISOString());
      appliedVersions.push(migration.version);
    }
  });

  applyAll();

  return { appliedVersions, preMigrationBackupPath };
}
