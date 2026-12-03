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
  {
    version: '0003',
    name: 'phase3_documents_triage_checklists',
    sql: `
      CREATE TABLE IF NOT EXISTS import_batches (
        id TEXT PRIMARY KEY NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'drag_drop',
        total_files INTEGER NOT NULL DEFAULT 0,
        processed_files INTEGER NOT NULL DEFAULT 0,
        pending_review_files INTEGER NOT NULL DEFAULT 0,
        failed_files INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'running',
        started_by TEXT REFERENCES users(id),
        started_at TEXT NOT NULL,
        finished_at TEXT
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY NOT NULL,
        import_batch_id TEXT REFERENCES import_batches(id),
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        extension TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        vault_original_relpath TEXT NOT NULL,
        is_encrypted INTEGER NOT NULL DEFAULT 1,
        has_digital_signature INTEGER NOT NULL DEFAULT 0,
        has_searchable_text INTEGER NOT NULL DEFAULT 0,
        page_count INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'received',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_documents_sha256 ON documents(sha256);
      CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);

      CREATE TABLE IF NOT EXISTS document_versions (
        id TEXT PRIMARY KEY NOT NULL,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL DEFAULT 1,
        version_kind TEXT NOT NULL DEFAULT 'original',
        vault_relpath TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        preserves_signature INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT '',
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_document_versions_doc ON document_versions(document_id);

      CREATE TABLE IF NOT EXISTS ocr_results (
        id TEXT PRIMARY KEY NOT NULL,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        engine TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'por',
        full_text TEXT NOT NULL DEFAULT '',
        pages_json TEXT NOT NULL DEFAULT '[]',
        avg_confidence INTEGER NOT NULL DEFAULT 0,
        processing_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ocr_results_doc ON ocr_results(document_id);

      CREATE TABLE IF NOT EXISTS document_classifications (
        id TEXT PRIMARY KEY NOT NULL,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        suggested_doc_type TEXT NOT NULL,
        confirmed_doc_type TEXT,
        confidence INTEGER NOT NULL DEFAULT 0,
        extracted_entities_json TEXT NOT NULL DEFAULT '[]',
        candidate_holders_json TEXT NOT NULL DEFAULT '[]',
        is_ambiguous INTEGER NOT NULL DEFAULT 0,
        ambiguity_reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_doc_classifications_doc ON document_classifications(document_id);

      CREATE TABLE IF NOT EXISTS review_queue (
        id TEXT PRIMARY KEY NOT NULL,
        document_id TEXT NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
        import_batch_id TEXT REFERENCES import_batches(id),
        suggested_client_id TEXT REFERENCES clients(id),
        suggested_case_id TEXT REFERENCES legal_cases(id),
        suggested_area_id TEXT REFERENCES legal_areas(id),
        suggested_subfolder_code TEXT NOT NULL DEFAULT '05',
        suggested_filename TEXT NOT NULL,
        duplicate_of_document_id TEXT,
        warnings_json TEXT NOT NULL DEFAULT '[]',
        review_status TEXT NOT NULL DEFAULT 'pending',
        reviewed_by TEXT REFERENCES users(id),
        reviewed_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_review_queue_status ON review_queue(review_status);

      CREATE TABLE IF NOT EXISTS document_links (
        id TEXT PRIMARY KEY NOT NULL,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        client_id TEXT REFERENCES clients(id),
        case_id TEXT REFERENCES legal_cases(id),
        process_id TEXT REFERENCES processes(id),
        legal_area_id TEXT REFERENCES legal_areas(id),
        subfolder_code TEXT NOT NULL DEFAULT '05',
        standardized_name TEXT NOT NULL,
        is_primary INTEGER NOT NULL DEFAULT 1,
        linked_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_document_links_client_case ON document_links(client_id, case_id);
      CREATE INDEX IF NOT EXISTS idx_document_links_doc ON document_links(document_id);

      CREATE TABLE IF NOT EXISTS checklist_templates (
        id TEXT PRIMARY KEY NOT NULL,
        legal_area_id TEXT NOT NULL REFERENCES legal_areas(id),
        demand_type TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_system INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS checklist_items (
        id TEXT PRIMARY KEY NOT NULL,
        template_id TEXT NOT NULL REFERENCES checklist_templates(id) ON DELETE CASCADE,
        item_kind TEXT NOT NULL DEFAULT 'document',
        doc_type_code TEXT NOT NULL DEFAULT 'desconhecido',
        title TEXT NOT NULL,
        requirement_level TEXT NOT NULL DEFAULT 'suggested',
        sort_order INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_checklist_items_tpl ON checklist_items(template_id);

      CREATE TABLE IF NOT EXISTS case_checklists (
        id TEXT PRIMARY KEY NOT NULL,
        case_id TEXT NOT NULL UNIQUE REFERENCES legal_cases(id) ON DELETE CASCADE,
        template_id TEXT REFERENCES checklist_templates(id),
        completion_percent INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_case_checklists_case ON case_checklists(case_id);

      CREATE TABLE IF NOT EXISTS case_checklist_items (
        id TEXT PRIMARY KEY NOT NULL,
        case_checklist_id TEXT NOT NULL REFERENCES case_checklists(id) ON DELETE CASCADE,
        checklist_item_id TEXT REFERENCES checklist_items(id),
        title TEXT NOT NULL,
        doc_type_code TEXT NOT NULL DEFAULT 'desconhecido',
        requirement_level TEXT NOT NULL DEFAULT 'suggested',
        status TEXT NOT NULL DEFAULT 'missing',
        linked_document_id TEXT REFERENCES documents(id),
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_case_checklist_items_cc ON case_checklist_items(case_checklist_id);
    `,
  },
  {
    version: '0004',
    name: 'phase4_agenda_deadlines_notifications',
    sql: `
      CREATE TABLE IF NOT EXISTS court_calendars (
        id TEXT PRIMARY KEY NOT NULL,
        court_code TEXT NOT NULL,
        name TEXT NOT NULL,
        uf TEXT NOT NULL DEFAULT 'BR',
        year INTEGER NOT NULL,
        source_name TEXT NOT NULL DEFAULT 'Base Nacional',
        source_url TEXT NOT NULL DEFAULT '',
        version_tag TEXT NOT NULL DEFAULT '1.0',
        is_verified INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS holidays (
        id TEXT PRIMARY KEY NOT NULL,
        court_calendar_id TEXT REFERENCES court_calendars(id) ON DELETE CASCADE,
        holiday_date TEXT NOT NULL,
        scope TEXT NOT NULL,
        uf TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        suspends_deadline INTEGER NOT NULL DEFAULT 1,
        source_reference TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays(holiday_date);

      CREATE TABLE IF NOT EXISTS deadlines (
        id TEXT PRIMARY KEY NOT NULL,
        process_id TEXT REFERENCES processes(id),
        case_id TEXT REFERENCES legal_cases(id),
        client_id TEXT REFERENCES clients(id),
        title TEXT NOT NULL,
        deadline_type TEXT NOT NULL DEFAULT 'processual',
        initial_event_date TEXT NOT NULL,
        info_source TEXT NOT NULL DEFAULT '',
        publication_date TEXT,
        service_date TEXT,
        counting_regime TEXT NOT NULL,
        amount INTEGER NOT NULL DEFAULT 15,
        unit TEXT NOT NULL DEFAULT 'days',
        court_calendar_id TEXT REFERENCES court_calendars(id),
        calculated_due_at TEXT NOT NULL,
        confirmed_due_at TEXT,
        is_preliminary INTEGER NOT NULL DEFAULT 1,
        confirmed_by_user_id TEXT REFERENCES users(id),
        confirmed_at TEXT,
        priority TEXT NOT NULL DEFAULT 'high',
        responsible_user_id TEXT NOT NULL REFERENCES users(id),
        status TEXT NOT NULL DEFAULT 'pending_confirmation',
        fulfillment_document_id TEXT REFERENCES documents(id),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_deadlines_status_due ON deadlines(status, calculated_due_at);

      CREATE TABLE IF NOT EXISTS deadline_calculations (
        id TEXT PRIMARY KEY NOT NULL,
        deadline_id TEXT NOT NULL REFERENCES deadlines(id) ON DELETE CASCADE,
        version INTEGER NOT NULL DEFAULT 1,
        input_snapshot_json TEXT NOT NULL,
        day_by_day_log_json TEXT NOT NULL,
        warnings_json TEXT NOT NULL DEFAULT '[]',
        is_preliminary INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_deadline_calcs_dl ON deadline_calculations(deadline_id);

      CREATE TABLE IF NOT EXISTS hearings (
        id TEXT PRIMARY KEY NOT NULL,
        process_id TEXT REFERENCES processes(id),
        case_id TEXT REFERENCES legal_cases(id),
        client_id TEXT REFERENCES clients(id),
        title TEXT NOT NULL,
        hearing_type TEXT NOT NULL DEFAULT 'conciliation',
        scheduled_at TEXT NOT NULL,
        location_or_link TEXT NOT NULL DEFAULT '',
        modality TEXT NOT NULL DEFAULT 'virtual',
        script_notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'scheduled',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_hearings_scheduled ON hearings(scheduled_at);

      CREATE TABLE IF NOT EXISTS calendar_events (
        id TEXT PRIMARY KEY NOT NULL,
        event_kind TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        start_at TEXT NOT NULL,
        end_at TEXT,
        all_day INTEGER NOT NULL DEFAULT 0,
        client_id TEXT REFERENCES clients(id),
        case_id TEXT REFERENCES legal_cases(id),
        process_id TEXT REFERENCES processes(id),
        deadline_id TEXT REFERENCES deadlines(id) ON DELETE CASCADE,
        hearing_id TEXT REFERENCES hearings(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_calendar_events_start ON calendar_events(start_at);

      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        offset_rule TEXT NOT NULL,
        scheduled_for TEXT NOT NULL,
        snoozed_until TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        last_triggered_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reminders_scheduled ON reminders(is_active, scheduled_for);

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY NOT NULL,
        reminder_id TEXT REFERENCES reminders(id) ON DELETE SET NULL,
        user_id TEXT NOT NULL REFERENCES users(id),
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'info',
        delivery_channel TEXT NOT NULL DEFAULT 'windows_toast',
        delivered_at TEXT NOT NULL,
        read_at TEXT,
        acknowledged_at TEXT,
        recovered_after_restart INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read_at);
    `,
  },
  {
    version: '0005',
    name: 'phase5_backups_and_security',
    sql: `
      CREATE TABLE IF NOT EXISTS backups (
        id TEXT PRIMARY KEY NOT NULL,
        backup_kind TEXT NOT NULL DEFAULT 'manual',
        file_path TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        manifest_sha256 TEXT NOT NULL,
        is_encrypted INTEGER NOT NULL DEFAULT 1,
        integrity_verified_at TEXT,
        status TEXT NOT NULL DEFAULT 'completed',
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_backups_created ON backups(created_at);
    `,
  },
  {
    version: '0006',
    name: 'phase6_legal_productivity_and_fts5',
    sql: `
      CREATE TABLE IF NOT EXISTS appointments (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        legal_area_id TEXT REFERENCES legal_areas(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        prospect_name TEXT NOT NULL DEFAULT '',
        prospect_phone TEXT NOT NULL DEFAULT '',
        channel TEXT NOT NULL DEFAULT 'presencial',
        attendance_at TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        facts_text TEXT NOT NULL DEFAULT '',
        client_goal TEXT NOT NULL DEFAULT '',
        pending_documents_json TEXT NOT NULL DEFAULT '[]',
        next_steps TEXT NOT NULL DEFAULT '',
        next_attendance_at TEXT,
        calendar_event_id TEXT REFERENCES calendar_events(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'realizado',
        audio_consent_recorded INTEGER NOT NULL DEFAULT 0,
        audio_consent_text TEXT NOT NULL DEFAULT '',
        audio_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
        audio_transcript TEXT NOT NULL DEFAULT '',
        created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_appointments_client ON appointments(client_id);
      CREATE INDEX IF NOT EXISTS idx_appointments_case ON appointments(case_id);
      CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(attendance_at);

      CREATE TABLE IF NOT EXISTS document_templates (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'procuracao',
        kind TEXT NOT NULL DEFAULT 'template',
        legal_area_code TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        body_template TEXT NOT NULL DEFAULT '',
        source_format TEXT NOT NULL DEFAULT 'text',
        source_vault_path TEXT,
        source_sha256 TEXT,
        variables_json TEXT NOT NULL DEFAULT '[]',
        is_system INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_document_templates_category ON document_templates(category);
      CREATE INDEX IF NOT EXISTS idx_document_templates_kind ON document_templates(kind);

      CREATE TABLE IF NOT EXISTS generated_documents (
        id TEXT PRIMARY KEY NOT NULL,
        template_id TEXT REFERENCES document_templates(id) ON DELETE SET NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        process_id TEXT REFERENCES processes(id) ON DELETE SET NULL,
        document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        output_format TEXT NOT NULL,
        missing_fields_json TEXT NOT NULL DEFAULT '[]',
        warnings_json TEXT NOT NULL DEFAULT '[]',
        resolved_variables_json TEXT NOT NULL DEFAULT '{}',
        rendered_preview TEXT NOT NULL DEFAULT '',
        created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_generated_documents_client ON generated_documents(client_id);
      CREATE INDEX IF NOT EXISTS idx_generated_documents_case ON generated_documents(case_id);
      CREATE INDEX IF NOT EXISTS idx_generated_documents_template ON generated_documents(template_id);

      CREATE TABLE IF NOT EXISTS communications (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        channel TEXT NOT NULL DEFAULT 'whatsapp',
        template_code TEXT NOT NULL DEFAULT 'custom',
        recipient TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT '',
        message_body TEXT NOT NULL,
        external_url TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'rascunho',
        sent_at TEXT,
        created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_communications_client ON communications(client_id);
      CREATE INDEX IF NOT EXISTS idx_communications_status ON communications(status);

      CREATE TABLE IF NOT EXISTS trello_import_batches (
        id TEXT PRIMARY KEY NOT NULL,
        source_name TEXT NOT NULL,
        source_format TEXT NOT NULL,
        board_id TEXT REFERENCES boards(id) ON DELETE SET NULL,
        created_board INTEGER NOT NULL DEFAULT 0,
        created_column_ids_json TEXT NOT NULL DEFAULT '[]',
        created_card_ids_json TEXT NOT NULL DEFAULT '[]',
        created_label_ids_json TEXT NOT NULL DEFAULT '[]',
        created_client_ids_json TEXT NOT NULL DEFAULT '[]',
        imported_count INTEGER NOT NULL DEFAULT 0,
        skipped_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'applied',
        created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL,
        undone_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_import_batches_status ON trello_import_batches(status);

      CREATE VIRTUAL TABLE IF NOT EXISTS global_search_fts USING fts5(
        entity_type UNINDEXED,
        entity_id UNINDEXED,
        title,
        subtitle,
        body_text,
        tokenize='unicode61 remove_diacritics 2'
      );
    `,
  },
  {
    version: '0007',
    name: 'phase7_finance_and_automations',
    sql: `
      CREATE TABLE IF NOT EXISTS fee_contracts (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        fee_type TEXT NOT NULL DEFAULT 'contractual',
        ownership_type TEXT NOT NULL DEFAULT 'office',
        total_amount_cents INTEGER NOT NULL,
        installments_count INTEGER NOT NULL DEFAULT 1,
        first_due_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_fee_contracts_client ON fee_contracts(client_id);
      CREATE INDEX IF NOT EXISTS idx_fee_contracts_case ON fee_contracts(case_id);

      CREATE TABLE IF NOT EXISTS installments (
        id TEXT PRIMARY KEY NOT NULL,
        fee_contract_id TEXT NOT NULL REFERENCES fee_contracts(id) ON DELETE CASCADE,
        installment_number INTEGER NOT NULL,
        due_date TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        paid_cents INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_installments_contract_due ON installments(fee_contract_id, due_date);

      CREATE TABLE IF NOT EXISTS financial_entries (
        id TEXT PRIMARY KEY NOT NULL,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        entry_kind TEXT NOT NULL DEFAULT 'income',
        ownership_type TEXT NOT NULL DEFAULT 'office',
        category TEXT NOT NULL DEFAULT 'Geral',
        description TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        due_date TEXT NOT NULL,
        settled_at TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_financial_entries_owner_status ON financial_entries(ownership_type, status);
      CREATE INDEX IF NOT EXISTS idx_financial_entries_client ON financial_entries(client_id);

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY NOT NULL,
        installment_id TEXT REFERENCES installments(id) ON DELETE SET NULL,
        financial_entry_id TEXT REFERENCES financial_entries(id) ON DELETE SET NULL,
        paid_at TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'pix',
        receipt_number TEXT NOT NULL,
        receipt_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at);

      CREATE TABLE IF NOT EXISTS automations (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        trigger_event TEXT NOT NULL,
        conditions_json TEXT NOT NULL DEFAULT '[]',
        actions_json TEXT NOT NULL DEFAULT '[]',
        is_enabled INTEGER NOT NULL DEFAULT 0,
        test_mode INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS automation_runs (
        id TEXT PRIMARY KEY NOT NULL,
        automation_id TEXT NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
        idempotency_key TEXT NOT NULL UNIQUE,
        trigger_payload_json TEXT NOT NULL DEFAULT '{}',
        executed_actions_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'dry_run',
        error_message TEXT NOT NULL DEFAULT '',
        executed_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_automation_runs_auto_date ON automation_runs(automation_id, executed_at);
    `,
  },
  {
    version: '0008',
    name: 'phase8_optional_ai_and_integrations',
    sql: `
      CREATE TABLE IF NOT EXISTS integrations (
        id TEXT PRIMARY KEY NOT NULL,
        provider_code TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL DEFAULT 'ai',
        is_enabled INTEGER NOT NULL DEFAULT 0,
        config_encrypted_json TEXT NOT NULL,
        last_sync_at TEXT,
        status TEXT NOT NULL DEFAULT 'configured',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_requests (
        id TEXT PRIMARY KEY NOT NULL,
        provider TEXT NOT NULL,
        model_name TEXT NOT NULL,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        prompt_purpose TEXT NOT NULL,
        user_prompt TEXT NOT NULL DEFAULT '',
        referenced_document_ids_json TEXT NOT NULL DEFAULT '[]',
        citations_json TEXT NOT NULL DEFAULT '[]',
        injection_alerts_json TEXT NOT NULL DEFAULT '[]',
        external_consent_confirmed INTEGER NOT NULL DEFAULT 0,
        response_text TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'completed',
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ai_requests_case ON ai_requests(case_id);
      CREATE INDEX IF NOT EXISTS idx_ai_requests_created ON ai_requests(created_at);
    `,
  },
  {
    version: '0009',
    name: 'v12_time_tracking',
    sql: `
      CREATE TABLE IF NOT EXISTS time_entries (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
        case_id TEXT REFERENCES legal_cases(id) ON DELETE SET NULL,
        task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
        description TEXT NOT NULL DEFAULT '',
        started_at TEXT NOT NULL,
        ended_at TEXT,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        hourly_rate_cents INTEGER NOT NULL DEFAULT 0,
        billable INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'running',
        billed_entry_id TEXT REFERENCES financial_entries(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_time_entries_case ON time_entries(case_id);
      CREATE INDEX IF NOT EXISTS idx_time_entries_status ON time_entries(status);
    `,
  },
  {
    version: '0010',
    name: 'v12_production_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_calendar_events_deadline ON calendar_events(deadline_id);
      CREATE INDEX IF NOT EXISTS idx_calendar_events_hearing ON calendar_events(hearing_id);
      CREATE INDEX IF NOT EXISTS idx_reminders_target ON reminders(target_type, target_id);
      CREATE INDEX IF NOT EXISTS idx_payments_entry ON payments(financial_entry_id);
      CREATE INDEX IF NOT EXISTS idx_payments_installment ON payments(installment_id);
      CREATE INDEX IF NOT EXISTS idx_deadlines_case ON deadlines(case_id);
      CREATE INDEX IF NOT EXISTS idx_deadlines_client ON deadlines(client_id);
      CREATE INDEX IF NOT EXISTS idx_hearings_case ON hearings(case_id);
      CREATE INDEX IF NOT EXISTS idx_hearings_process ON hearings(process_id);
      CREATE INDEX IF NOT EXISTS idx_financial_entries_case ON financial_entries(case_id);
      CREATE INDEX IF NOT EXISTS idx_communications_case ON communications(case_id);
      CREATE INDEX IF NOT EXISTS idx_document_links_case ON document_links(case_id);
      CREATE INDEX IF NOT EXISTS idx_cards_column ON cards(column_id);
      CREATE INDEX IF NOT EXISTS idx_holidays_calendar ON holidays(court_calendar_id);
      CREATE INDEX IF NOT EXISTS idx_time_entries_user_status ON time_entries(user_id, status);
      CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at);
    `,
  },
  {
    version: '0011',
    name: 'deadline_due_instant',
    sql: 'ALTER TABLE deadlines ADD COLUMN due_instant TEXT;',
  },
  {
    version: '0012',
    name: 'v14_document_studio',
    sql: `
      ALTER TABLE document_templates ADD COLUMN purpose TEXT NOT NULL DEFAULT '';
      ALTER TABLE document_templates ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE document_templates ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE document_templates ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE document_templates ADD COLUMN default_letterhead_id TEXT;
      ALTER TABLE document_templates ADD COLUMN rich_content_json TEXT;
      ALTER TABLE document_templates ADD COLUMN page_config_json TEXT;

      CREATE TABLE IF NOT EXISTS studio_assets (
        id TEXT PRIMARY KEY NOT NULL,
        asset_kind TEXT NOT NULL,
        name TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        extension TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        vault_relpath TEXT NOT NULL,
        width_px INTEGER,
        height_px INTEGER,
        tags_json TEXT NOT NULL DEFAULT '[]',
        is_archived INTEGER NOT NULL DEFAULT 0,
        created_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS visual_identities (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        office_name TEXT NOT NULL DEFAULT '',
        lawyer_name TEXT NOT NULL DEFAULT '',
        oab_display TEXT NOT NULL DEFAULT '',
        cpf_cnpj TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        whatsapp TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        social_links_json TEXT NOT NULL DEFAULT '{}',
        primary_color TEXT NOT NULL DEFAULT '#14263D',
        secondary_color TEXT NOT NULL DEFAULT '#D7B57A',
        accent_color TEXT NOT NULL DEFAULT '#1E3A5F',
        text_color TEXT NOT NULL DEFAULT '#1E293B',
        font_family TEXT NOT NULL DEFAULT 'Calibri',
        header_text TEXT NOT NULL DEFAULT '',
        footer_text TEXT NOT NULL DEFAULT '',
        institutional_note TEXT NOT NULL DEFAULT '',
        primary_logo_asset_id TEXT,
        secondary_logo_asset_id TEXT,
        transparent_logo_asset_id TEXT,
        watermark_asset_id TEXT,
        signature_asset_id TEXT,
        initial_asset_id TEXT,
        default_letterhead_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS letterhead_templates (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        style_key TEXT NOT NULL DEFAULT 'custom',
        description TEXT NOT NULL DEFAULT '',
        is_system INTEGER NOT NULL DEFAULT 0,
        is_default INTEGER NOT NULL DEFAULT 0,
        default_for_category TEXT,
        page_size TEXT NOT NULL DEFAULT 'A4',
        margins_json TEXT NOT NULL DEFAULT '{"topMm":28,"rightMm":22,"bottomMm":24,"leftMm":25}',
        header_first_page_only INTEGER NOT NULL DEFAULT 0,
        different_continuation_header INTEGER NOT NULL DEFAULT 0,
        show_page_numbers INTEGER NOT NULL DEFAULT 1,
        background_asset_id TEXT,
        background_opacity REAL NOT NULL DEFAULT 1.0,
        background_fit TEXT NOT NULL DEFAULT 'cover',
        source_asset_id TEXT,
        source_format TEXT NOT NULL DEFAULT 'canvas',
        elements_json TEXT NOT NULL DEFAULT '[]',
        continuation_elements_json TEXT NOT NULL DEFAULT '[]',
        footer_elements_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_template_versions (
        id TEXT PRIMARY KEY NOT NULL,
        template_id TEXT NOT NULL REFERENCES document_templates(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        body_template TEXT NOT NULL,
        rich_content_json TEXT,
        change_note TEXT NOT NULL DEFAULT '',
        created_by TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_drafts (
        id TEXT PRIMARY KEY NOT NULL,
        template_id TEXT,
        title TEXT NOT NULL,
        client_id TEXT,
        case_id TEXT,
        process_id TEXT,
        visual_identity_id TEXT,
        letterhead_id TEXT,
        body_text TEXT NOT NULL DEFAULT '',
        rich_content_json TEXT,
        page_config_json TEXT,
        custom_variables_json TEXT NOT NULL DEFAULT '{}',
        signature_authorized INTEGER NOT NULL DEFAULT 0,
        updated_by TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_kits (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'atendimento',
        template_ids_json TEXT NOT NULL DEFAULT '[]',
        default_letterhead_id TEXT,
        default_visual_identity_id TEXT,
        is_system INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_studio_assets_kind ON studio_assets(asset_kind);
      CREATE INDEX IF NOT EXISTS idx_letterhead_cat ON letterhead_templates(default_for_category);
      CREATE INDEX IF NOT EXISTS idx_tpl_versions_tpl ON document_template_versions(template_id, version_number);
      CREATE INDEX IF NOT EXISTS idx_drafts_updated ON document_drafts(updated_at);
    `,
  },
  {
    // 1.5.0 — Explorador de Documentos: pastas virtuais no banco cifrado (SQLCipher).
    // Aditiva: não altera nem move documentos existentes; itens são apenas referências.
    version: '0013',
    name: 'v15_document_explorer',
    sql: `
      CREATE TABLE IF NOT EXISTS explorer_folders (
        id TEXT PRIMARY KEY NOT NULL,
        parent_id TEXT REFERENCES explorer_folders(id),
        name TEXT NOT NULL,
        client_id TEXT REFERENCES clients(id),
        case_id TEXT REFERENCES legal_cases(id),
        is_favorite INTEGER NOT NULL DEFAULT 0,
        archived_at TEXT,
        deleted_at TEXT,
        created_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_explorer_folders_parent ON explorer_folders(parent_id);
      CREATE INDEX IF NOT EXISTS idx_explorer_folders_client ON explorer_folders(client_id);

      CREATE TABLE IF NOT EXISTS explorer_folder_items (
        folder_id TEXT NOT NULL REFERENCES explorer_folders(id),
        document_id TEXT NOT NULL REFERENCES documents(id),
        added_by TEXT,
        added_at TEXT NOT NULL,
        PRIMARY KEY (folder_id, document_id)
      );
      CREATE INDEX IF NOT EXISTS idx_explorer_items_doc ON explorer_folder_items(document_id);

      CREATE TABLE IF NOT EXISTS explorer_document_favorites (
        document_id TEXT PRIMARY KEY NOT NULL REFERENCES documents(id),
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: '0014',
    name: 'v15_content_search_thumbnails_field_memory',
    sql: `
      -- Busca pelo conteúdo: índice FTS5 do texto extraído (camada de texto/OCR) de cada documento,
      -- mantido automaticamente a cada novo resultado de extração.
      CREATE VIRTUAL TABLE IF NOT EXISTS document_content_fts USING fts5(
        document_id UNINDEXED,
        body,
        tokenize='unicode61 remove_diacritics 2'
      );
      CREATE TRIGGER IF NOT EXISTS trg_ocr_results_content_fts_ai AFTER INSERT ON ocr_results BEGIN
        DELETE FROM document_content_fts WHERE document_id = NEW.document_id;
        INSERT INTO document_content_fts (document_id, body) VALUES (NEW.document_id, NEW.full_text);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_ocr_results_content_fts_ad AFTER DELETE ON ocr_results BEGIN
        DELETE FROM document_content_fts WHERE document_id = OLD.document_id
          AND NOT EXISTS (SELECT 1 FROM ocr_results o WHERE o.document_id = OLD.document_id);
      END;
      DELETE FROM document_content_fts;
      INSERT INTO document_content_fts (document_id, body)
        SELECT o.document_id, o.full_text FROM ocr_results o
        WHERE o.rowid = (SELECT o2.rowid FROM ocr_results o2 WHERE o2.document_id = o.document_id
                         ORDER BY o2.created_at DESC, o2.rowid DESC LIMIT 1);

      -- Miniaturas persistidas no banco cifrado (invalidadas pelo SHA-256 do original).
      CREATE TABLE IF NOT EXISTS explorer_thumbnails (
        document_id TEXT PRIMARY KEY NOT NULL REFERENCES documents(id),
        sha256 TEXT NOT NULL,
        width INTEGER NOT NULL,
        data_url TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      -- Memória de campos do modal de revisão, isolada por escopo exato (cliente + processo; '' = sem vínculo).
      -- Valores ficam no banco cifrado e nunca são herdados entre clientes ou processos.
      CREATE TABLE IF NOT EXISTS review_field_memory (
        client_id TEXT NOT NULL DEFAULT '',
        process_id TEXT NOT NULL DEFAULT '',
        token TEXT NOT NULL,
        value TEXT NOT NULL,
        use_count INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (client_id, process_id, token)
      );
    `,
  },
  {
    version: '0015',
    name: 'v16_legal_calculators',
    sql: `
      -- Cálculos jurídicos salvos (trabalhista, financeiro, previdenciário) com entrada e memória de cálculo,
      -- vinculáveis a cliente, caso e processo. Exclusão lógica por deleted_at.
      CREATE TABLE IF NOT EXISTS legal_calculations (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('financial', 'labor', 'social_security')),
        title TEXT NOT NULL,
        input_json TEXT NOT NULL,
        result_json TEXT NOT NULL,
        total_cents INTEGER NOT NULL DEFAULT 0,
        base_date TEXT NOT NULL,
        indices_version TEXT NOT NULL,
        client_id TEXT REFERENCES clients(id),
        case_id TEXT REFERENCES legal_cases(id),
        process_id TEXT REFERENCES processes(id),
        notes TEXT NOT NULL DEFAULT '',
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_legal_calculations_client ON legal_calculations(client_id);
      CREATE INDEX IF NOT EXISTS idx_legal_calculations_case ON legal_calculations(case_id);
      CREATE INDEX IF NOT EXISTS idx_legal_calculations_process ON legal_calculations(process_id);
      CREATE INDEX IF NOT EXISTS idx_legal_calculations_updated ON legal_calculations(updated_at);

      -- Atualizações de índices econômicos baixadas pelo usuário (com consentimento explícito).
      -- A mais recente é combinada com a tabela embutida no aplicativo.
      CREATE TABLE IF NOT EXISTS economic_index_updates (
        id TEXT PRIMARY KEY NOT NULL,
        version TEXT NOT NULL,
        source TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: '0016',
    name: 'v17_cnj_monitoring',
    sql: `
      -- Intimações recebidas do Diário de Justiça Eletrônico Nacional (DJEN) pela OAB do escritório.
      -- external_id é o id da comunicação no CNJ (deduplicação). Vínculo ao processo é opcional.
      CREATE TABLE IF NOT EXISTS djen_communications (
        id TEXT PRIMARY KEY NOT NULL,
        external_id TEXT NOT NULL UNIQUE,
        cnj_digits TEXT NOT NULL DEFAULT '',
        cnj_masked TEXT NOT NULL DEFAULT '',
        tribunal TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT '',
        organ TEXT NOT NULL DEFAULT '',
        legal_class TEXT NOT NULL DEFAULT '',
        document_type TEXT NOT NULL DEFAULT '',
        published_at TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        link TEXT,
        matched_oab TEXT NOT NULL DEFAULT '',
        requires_deadline INTEGER NOT NULL DEFAULT 0,
        hearing_json TEXT,
        process_id TEXT REFERENCES processes(id),
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'dismissed')),
        deadline_id TEXT,
        hearing_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_djen_comm_status ON djen_communications(status, published_at);
      CREATE INDEX IF NOT EXISTS idx_djen_comm_cnj ON djen_communications(cnj_digits);
      CREATE INDEX IF NOT EXISTS idx_djen_comm_process ON djen_communications(process_id);

      -- Estado da checagem automática por processo (DataJud + DJEN), para revezar e repetir depois de falhas.
      CREATE TABLE IF NOT EXISTS process_sync_state (
        process_id TEXT PRIMARY KEY NOT NULL REFERENCES processes(id),
        last_attempt_at TEXT,
        last_success_at TEXT,
        last_error TEXT NOT NULL DEFAULT '',
        consecutive_failures INTEGER NOT NULL DEFAULT 0
      );
    `,
  },
];

export interface MigrationRunResult {
  appliedVersions: string[];
  preMigrationBackupPath: string | null;
}

export function hasPendingMigrations(
  sqlite: Database.Database,
  migrations: readonly MigrationDefinition[] = PHASE1_MIGRATIONS,
): { pending: MigrationDefinition[]; alreadyInitialized: boolean } {
  const tableExists = sqlite
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='_jurisflow_migrations'")
    .get();
  if (!tableExists) {
    return { pending: [...migrations], alreadyInitialized: false };
  }
  const appliedRows = sqlite
    .prepare('SELECT version FROM _jurisflow_migrations')
    .all() as Array<{ version: string }>;
  const appliedSet = new Set(appliedRows.map((r) => r.version));
  return {
    pending: migrations.filter((m) => !appliedSet.has(m.version)),
    alreadyInitialized: appliedSet.size > 0,
  };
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
    const checkpoint = sqlite.pragma('wal_checkpoint(FULL)') as Array<{ busy: number }>;
    if (checkpoint[0]?.busy !== 0) throw new Error('Backup pré-migração bloqueado por outro acesso ao banco.');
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
