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
  {
    version: '0002',
    name: 'phase2_legal_management',
    sql: `
      CREATE TABLE IF NOT EXISTS clients (
        id TEXT PRIMARY KEY NOT NULL,
        internal_code TEXT NOT NULL UNIQUE,
        person_type TEXT NOT NULL DEFAULT 'PF',
        full_name TEXT NOT NULL,
        social_name TEXT NOT NULL DEFAULT '',
        cpf_cnpj_normalized TEXT,
        rg TEXT NOT NULL DEFAULT '',
        rg_issuer TEXT NOT NULL DEFAULT '',
        birth_date TEXT,
        nationality TEXT NOT NULL DEFAULT 'Brasileira',
        marital_status TEXT NOT NULL DEFAULT '',
        profession TEXT NOT NULL DEFAULT '',
        address_json TEXT NOT NULL DEFAULT '""',
        cep TEXT NOT NULL DEFAULT '',
        legal_representative TEXT NOT NULL DEFAULT '',
        lead_source TEXT NOT NULL DEFAULT '',
        first_attendance_at TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_clients_cpf_cnpj ON clients(cpf_cnpj_normalized);
      CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(full_name);

      CREATE TABLE IF NOT EXISTS client_contacts (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        contact_type TEXT NOT NULL,
        value TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT 'Principal',
        is_primary INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_client_contacts_client ON client_contacts(client_id);

      CREATE TABLE IF NOT EXISTS legal_cases (
        id TEXT PRIMARY KEY NOT NULL,
        case_code TEXT NOT NULL UNIQUE,
        client_id TEXT NOT NULL REFERENCES clients(id),
        legal_area_id TEXT NOT NULL REFERENCES legal_areas(id),
        responsible_user_id TEXT REFERENCES users(id),
        title TEXT NOT NULL,
        demand_type TEXT NOT NULL DEFAULT '',
        facts_summary TEXT NOT NULL DEFAULT '',
        client_goal TEXT NOT NULL DEFAULT '',
        preliminary_basis TEXT NOT NULL DEFAULT '',
        existing_evidence TEXT NOT NULL DEFAULT '',
        missing_evidence TEXT NOT NULL DEFAULT '',
        strategy TEXT NOT NULL DEFAULT '',
        risks TEXT NOT NULL DEFAULT '',
        estimated_value_cents INTEGER NOT NULL DEFAULT 0,
        stage TEXT NOT NULL DEFAULT 'new_attendance',
        priority TEXT NOT NULL DEFAULT 'medium',
        next_action TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_cases_client_area ON legal_cases(client_id, legal_area_id);
      CREATE INDEX IF NOT EXISTS idx_cases_status ON legal_cases(status);

      CREATE TABLE IF NOT EXISTS case_parties (
        id TEXT PRIMARY KEY NOT NULL,
        case_id TEXT NOT NULL REFERENCES legal_cases(id) ON DELETE CASCADE,
        role_in_case TEXT NOT NULL,
        name TEXT NOT NULL,
        cpf_cnpj_normalized TEXT,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_case_parties_case ON case_parties(case_id);
      CREATE INDEX IF NOT EXISTS idx_case_parties_cpf ON case_parties(cpf_cnpj_normalized);

      CREATE TABLE IF NOT EXISTS processes (
        id TEXT PRIMARY KEY NOT NULL,
        case_id TEXT NOT NULL REFERENCES legal_cases(id),
        process_kind TEXT NOT NULL DEFAULT 'judicial',
        cnj_number TEXT NOT NULL DEFAULT '',
        admin_number TEXT NOT NULL DEFAULT '',
        court_or_organ TEXT NOT NULL DEFAULT '',
        comarca TEXT NOT NULL DEFAULT '',
        vara_or_unit TEXT NOT NULL DEFAULT '',
        instance TEXT NOT NULL DEFAULT '1º Grau',
        legal_class TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        parties_summary TEXT NOT NULL DEFAULT '',
        lawyers_summary TEXT NOT NULL DEFAULT '',
        cause_value_cents INTEGER NOT NULL DEFAULT 0,
        filed_at TEXT,
        last_movement_at TEXT,
        status TEXT NOT NULL DEFAULT 'awaiting_filing',
        next_action TEXT NOT NULL DEFAULT '',
        official_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_processes_case ON processes(case_id);
      CREATE INDEX IF NOT EXISTS idx_processes_cnj ON processes(cnj_number);

      CREATE TABLE IF NOT EXISTS process_movements (
        id TEXT PRIMARY KEY NOT NULL,
        process_id TEXT NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
        movement_date TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'manual',
        requires_deadline INTEGER NOT NULL DEFAULT 0,
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_process_movements_process ON process_movements(process_id, movement_date);

      CREATE TABLE IF NOT EXISTS boards (
        id TEXT PRIMARY KEY NOT NULL,
        legal_area_id TEXT REFERENCES legal_areas(id),
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS board_columns (
        id TEXT PRIMARY KEY NOT NULL,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        stage_key TEXT NOT NULL,
        position INTEGER NOT NULL,
        wip_limit INTEGER,
        color_hex TEXT NOT NULL DEFAULT '#263D57',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_board_columns_board ON board_columns(board_id, position);

      CREATE TABLE IF NOT EXISTS cards (
        id TEXT PRIMARY KEY NOT NULL,
        board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
        column_id TEXT NOT NULL REFERENCES board_columns(id),
        client_id TEXT REFERENCES clients(id),
        case_id TEXT REFERENCES legal_cases(id),
        process_id TEXT REFERENCES processes(id),
        legal_area_id TEXT REFERENCES legal_areas(id),
        responsible_user_id TEXT REFERENCES users(id),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'medium',
        position INTEGER NOT NULL DEFAULT 0,
        start_date TEXT,
        due_date TEXT,
        involved_value_cents INTEGER NOT NULL DEFAULT 0,
        next_action TEXT NOT NULL DEFAULT '',
        stage_entered_at TEXT NOT NULL,
        is_archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_cards_board_col_pos ON cards(board_id, column_id, position);
      CREATE INDEX IF NOT EXISTS idx_cards_due_date ON cards(due_date);

      CREATE TABLE IF NOT EXISTS labels (
        id TEXT PRIMARY KEY NOT NULL,
        board_id TEXT REFERENCES boards(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        color_hex TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS card_labels (
        card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        label_id TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
        PRIMARY KEY (card_id, label_id)
      );

      CREATE TABLE IF NOT EXISTS card_comments (
        id TEXT PRIMARY KEY NOT NULL,
        card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
        user_id TEXT REFERENCES users(id),
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_card_comments_card ON card_comments(card_id);

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT REFERENCES clients(id),
        case_id TEXT REFERENCES legal_cases(id),
        process_id TEXT REFERENCES processes(id),
        card_id TEXT REFERENCES cards(id),
        assigned_user_id TEXT REFERENCES users(id),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'medium',
        status TEXT NOT NULL DEFAULT 'todo',
        due_at TEXT,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_at);
      CREATE INDEX IF NOT EXISTS idx_tasks_card ON tasks(card_id);

      CREATE TABLE IF NOT EXISTS task_checklists (
        id TEXT PRIMARY KEY NOT NULL,
        task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
        card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        is_done INTEGER NOT NULL DEFAULT 0,
        position INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_task_checklists_task ON task_checklists(task_id);
      CREATE INDEX IF NOT EXISTS idx_task_checklists_card ON task_checklists(card_id);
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
