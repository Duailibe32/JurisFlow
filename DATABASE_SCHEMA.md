# DATABASE_SCHEMA.md — Modelagem de Dados do JurisFlow

## 1. Diretrizes de Modelagem e Integridade

- **Engine:** SQLite 3 via `better-sqlite3-multiple-ciphers` (criptografia em repouso SQLCipher + extensão FTS5 nativa). *(Plano B registrado em `DECISIONS.md` / `ADR-002` caso haja bloqueio ABI.)*
- **ORM e Migrations:** Drizzle ORM (`src/database/schema/`) com migrations SQL versionadas e backup automático obrigatório antes da aplicação de migrations em banco existente.
- **Pragmas obrigatórios na abertura da conexão:**
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA synchronous = NORMAL;` (ou `FULL` em operações de backup/restauração)
  - `PRAGMA temp_store = MEMORY;`
- **Convenções de Colunas:**
  - Chaves primárias: `id TEXT PRIMARY KEY` (UUIDv7 em string canônica).
  - Datas e horários: `TEXT` em ISO-8601 UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`), exceto datas civis puras (`YYYY-MM-DD`).
  - Valores monetários: `INTEGER` em **centavos** (nunca `REAL`/`FLOAT`).
  - Exclusão lógica: `deleted_at TEXT NULL` para preservação na lixeira recuperável e cumprimento de obrigações de retenção.

---

## 2. Visão Geral dos Relacionamentos Centrais

```mermaid
erDiagram
    OFFICE_SETTINGS ||--o{ USERS : "configura"
    ROLES ||--o{ USERS : "atribui"
    ROLES ||--o{ ROLE_PERMISSIONS : "possui"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "compoe"

    CLIENTS ||--o{ CLIENT_CONTACTS : "possui"
    CLIENTS ||--o{ LEGAL_CASES : "titular"
    LEGAL_AREAS ||--o{ LEGAL_CASES : "classifica"
    LEGAL_CASES ||--o{ CASE_PARTIES : "envolve"
    LEGAL_CASES ||--o{ PROCESSES : "origina"
    PROCESSES ||--o{ PROCESS_MOVEMENTS : "registra"

    BOARDS ||--o{ BOARD_COLUMNS : "contem"
    BOARD_COLUMNS ||--o{ CARDS : "organiza"
    LEGAL_CASES ||--o{ CARDS : "reflete"
    CARDS ||--o{ TASKS : "desdobra"
    TASKS ||--o{ TASK_CHECKLISTS : "detalha"

    IMPORT_BATCHES ||--o{ DOCUMENTS : "recebe"
    DOCUMENTS ||--o{ DOCUMENT_VERSIONS : "versiona"
    DOCUMENTS ||--o{ OCR_RESULTS : "extrai"
    DOCUMENTS ||--o{ DOCUMENT_CLASSIFICATIONS : "classifica"
    DOCUMENTS ||--o{ REVIEW_QUEUE : "revisa"
    DOCUMENTS ||--o{ DOCUMENT_LINKS : "vincula"

    LEGAL_CASES ||--o{ CASE_CHECKLISTS : "acompanha"
    CHECKLIST_TEMPLATES ||--o{ CHECKLIST_ITEMS : "define"
    PROCESSES ||--o{ DEADLINES : "gera"
    COURT_CALENDARS ||--o{ HOLIDAYS : "contem"
    DEADLINES ||--o{ DEADLINE_CALCULATIONS : "fundamenta"
    DEADLINES ||--o{ REMINDERS : "agenda"
    REMINDERS ||--o{ NOTIFICATIONS : "dispara"

    LEGAL_CASES ||--o{ FEE_CONTRACTS : "contrata"
    FEE_CONTRACTS ||--o{ INSTALLMENTS : "parcela"
    INSTALLMENTS ||--o{ PAYMENTS : "quita"
    LEGAL_CASES ||--o{ FINANCIAL_ENTRIES : "movimenta"
```

---

## 3. Catálogo Completo das 50 Entidades Obrigatórias (Seção 34) + Auxiliares

### Grupo A — Identidade, Acesso e Configurações
1. **`roles`**: `id`, `code` (`admin`, `lawyer`, `intern`, `secretary`, `finance`, `viewer`), `name`, `description`, `is_system`, `created_at`.
2. **`permissions`**: `id`, `code` (ex.: `clients:read`, `documents:approve`, `vault:export`, `finance:write`), `module`, `description`.
3. **`role_permissions`** *(auxiliar M:N)*: `role_id` (FK -> `roles`), `permission_id` (FK -> `permissions`), PK composta `(role_id, permission_id)`.
4. **`users`**: `id`, `role_id` (FK -> `roles`), `username`, `full_name`, `oab_number`, `oab_uf`, `email`, `password_hash` (scrypt), `password_salt`, `wrapped_dek`, `recovery_wrapped_dek`, `is_active`, `last_login_at`, `created_at`, `updated_at`, `deleted_at`.
5. **`office_settings`**: `id`, `lawyer_name`, `oab_number`, `oab_uf`, `office_name`, `cpf_cnpj`, `address_json`, `phone`, `whatsapp`, `email`, `logo_path`, `signature_path`, `doc_header_text`, `doc_footer_text`, `timezone`, `client_code_format`, `vault_root_path`, `backup_root_path`, `updated_at`.
6. **`app_settings`**: `key` (PK), `value_json`, `is_sensitive` (cifrado quando true), `updated_by` (FK -> `users`), `updated_at`.

### Grupo B — Clientes, Áreas, Casos e Processos
7. **`legal_areas`**: `id`, `code` (ex.: `previdenciario`, `consumidor`), `name`, `folder_slug`, `color_hex`, `icon`, `is_active`, `sort_order`, `created_at`.
8. **`clients`**: `id`, `internal_code` (UNIQUE, ex.: `CLI-0001`), `person_type` (`PF`|`PJ`), `full_name`, `social_name`, `cpf_cnpj_normalized` (UNIQUE nullable), `rg`, `rg_issuer`, `birth_date`, `nationality`, `marital_status`, `profession`, `address_json`, `cep`, `legal_representative`, `lead_source`, `first_attendance_at`, `status` (`active`|`inactive`|`archived`), `notes`, `created_at`, `updated_at`, `deleted_at`.
9. **`client_contacts`**: `id`, `client_id` (FK -> `clients`), `contact_type` (`phone`|`whatsapp`|`email`|`other`), `value`, `label`, `is_primary`, `created_at`.
10. **`legal_cases`**: `id`, `case_code` (UNIQUE, ex.: `CAS-0001`), `client_id` (FK -> `clients`), `legal_area_id` (FK -> `legal_areas`), `responsible_user_id` (FK -> `users`), `title`, `demand_type`, `facts_summary`, `client_goal`, `preliminary_basis`, `existing_evidence`, `missing_evidence`, `strategy`, `risks`, `estimated_value_cents`, `stage`, `priority` (`low`|`medium`|`high`|`urgent`), `next_action`, `status`, `created_at`, `updated_at`, `deleted_at`.
11. **`case_parties`**: `id`, `case_id` (FK -> `legal_cases`), `role_in_case` (`author`|`defendant`|`adverse`|`witness`|`representative`|`third_party`), `name`, `cpf_cnpj_normalized`, `notes`, `created_at`. *(Usada na detecção de conflito de interesses.)*
12. **`processes`**: `id`, `case_id` (FK -> `legal_cases`), `process_kind` (`judicial`|`administrative`), `cnj_number` (INDEX), `admin_number`, `court_or_organ`, `comarca`, `vara_or_unit`, `instance`, `legal_class`, `subject`, `parties_summary`, `lawyers_summary`, `cause_value_cents`, `filed_at` (data de protocolo), `last_movement_at`, `status`, `next_action`, `official_url`, `created_at`, `updated_at`, `deleted_at`.
13. **`process_movements`**: `id`, `process_id` (FK -> `processes`), `movement_date`, `title`, `description`, `source` (`manual`|`imported`), `requires_deadline`, `created_by` (FK -> `users`), `created_at`.

### Grupo C — Quadros Kanban, Cartões e Tarefas
14. **`boards`**: `id`, `legal_area_id` (FK nullable -> `legal_areas`), `name`, `description`, `is_default`, `created_at`, `updated_at`, `deleted_at`.
15. **`board_columns`**: `id`, `board_id` (FK -> `boards`), `name`, `stage_key`, `position`, `wip_limit`, `color_hex`, `created_at`.
16. **`cards`**: `id`, `board_id` (FK -> `boards`), `column_id` (FK -> `board_columns`), `client_id` (FK nullable -> `clients`), `case_id` (FK nullable -> `legal_cases`), `process_id` (FK nullable -> `processes`), `legal_area_id` (FK nullable -> `legal_areas`), `responsible_user_id` (FK nullable -> `users`), `title`, `description`, `priority`, `position`, `start_date`, `due_date`, `involved_value_cents`, `next_action`, `stage_entered_at`, `is_archived`, `created_at`, `updated_at`, `deleted_at`.
17. **`labels`**: `id`, `board_id` (FK nullable -> `boards`), `name`, `color_hex`, `created_at`.
18. **`card_labels`** *(auxiliar M:N)*: `card_id` (FK -> `cards`), `label_id` (FK -> `labels`), PK `(card_id, label_id)`.
19. **`card_comments`** *(auxiliar)*: `id`, `card_id` (FK -> `cards`), `user_id` (FK -> `users`), `content`, `created_at`, `updated_at`.
20. **`tasks`**: `id`, `client_id` (FK nullable -> `clients`), `case_id` (FK nullable -> `legal_cases`), `process_id` (FK nullable -> `processes`), `card_id` (FK nullable -> `cards`), `assigned_user_id` (FK nullable -> `users`), `title`, `description`, `priority`, `status` (`todo`|`doing`|`waiting`|`done`|`canceled`), `due_at`, `completed_at`, `created_at`, `updated_at`, `deleted_at`.
21. **`task_checklists`**: `id`, `task_id` (FK -> `tasks`), `card_id` (FK nullable -> `cards`), `title`, `is_done`, `position`, `completed_at`.

### Grupo D — Documentos, OCR, Triagem e Checklists Jurídicos
22. **`import_batches`**: `id`, `source_type` (`drag_drop`|`folder_import`|`watched_folder`), `total_files`, `processed_files`, `pending_review_files`, `failed_files`, `status` (`running`|`completed`|`partial`|`interrupted`), `started_by` (FK -> `users`), `started_at`, `finished_at`.
23. **`documents`**: `id`, `import_batch_id` (FK nullable -> `import_batches`), `original_filename`, `mime_type`, `extension`, `byte_size`, `sha256` (INDEX), `vault_original_relpath`, `is_encrypted`, `has_digital_signature`, `has_searchable_text`, `page_count`, `status` (`received`|`ocr_pending`|`awaiting_review`|`approved`|`rejected`|`failed`|`trashed`), `created_at`, `updated_at`, `deleted_at`.
24. **`document_versions`**: `id`, `document_id` (FK -> `documents`), `version_number`, `version_kind` (`original`|`searchable_pdf`|`redacted`|`merged_dossier`|`standardized_copy`), `vault_relpath`, `sha256`, `byte_size`, `preserves_signature`, `notes`, `created_by` (FK -> `users`), `created_at`.
25. **`ocr_results`**: `id`, `document_id` (FK -> `documents`), `engine` (`pdf_text`|`tesseract_por`|`docx_mammoth`|`plain_txt`), `language`, `full_text`, `pages_json`, `avg_confidence`, `processing_ms`, `created_at`.
26. **`document_classifications`**: `id`, `document_id` (FK -> `documents`), `suggested_doc_type`, `confirmed_doc_type`, `confidence`, `extracted_entities_json` (CPFs, nomes, datas, evidências por página), `candidate_holders_json`, `is_ambiguous`, `ambiguity_reason`, `created_at`.
27. **`review_queue`**: `id`, `document_id` (FK UNIQUE -> `documents`), `import_batch_id` (FK nullable -> `import_batches`), `suggested_client_id` (FK nullable -> `clients`), `suggested_case_id` (FK nullable -> `legal_cases`), `suggested_area_id` (FK nullable -> `legal_areas`), `suggested_subfolder_code`, `suggested_filename`, `duplicate_of_document_id` (FK nullable -> `documents`), `warnings_json`, `review_status` (`pending`|`approved`|`rejected`|`reprocessing`), `reviewed_by` (FK nullable -> `users`), `reviewed_at`, `created_at`.
28. **`document_links`**: `id`, `document_id` (FK -> `documents`), `client_id` (FK nullable -> `clients`), `case_id` (FK nullable -> `legal_cases`), `process_id` (FK nullable -> `processes`), `legal_area_id` (FK nullable -> `legal_areas`), `subfolder_code` (`01`..`10`), `standardized_name`, `is_primary`, `linked_by` (FK -> `users`), `created_at`, `deleted_at`.
29. **`checklist_templates`**: `id`, `legal_area_id` (FK -> `legal_areas`), `demand_type`, `name`, `description`, `is_system`, `is_active`, `created_at`, `updated_at`.
30. **`checklist_items`**: `id`, `template_id` (FK -> `checklist_templates`), `item_kind` (`document`|`task`|`field`), `doc_type_code`, `title`, `requirement_level` (`suggested`|`conditional`|`mandatory_by_user`), `sort_order`.
31. **`case_checklists`**: `id`, `case_id` (FK -> `legal_cases`), `template_id` (FK nullable -> `checklist_templates`), `completion_percent`, `updated_at`.
32. **`case_checklist_items`** *(auxiliar)*: `id`, `case_checklist_id` (FK -> `case_checklists`), `checklist_item_id` (FK nullable -> `checklist_items`), `title`, `doc_type_code`, `requirement_level`, `status` (`missing`|`provided`|`not_applicable`), `linked_document_id` (FK nullable -> `documents`), `updated_at`.

### Grupo E — Agenda, Prazos, Audiências e Notificações
33. **`court_calendars`**: `id`, `court_code`, `name`, `uf`, `year`, `source_name`, `source_url`, `version_tag`, `is_verified`, `created_at`.
34. **`holidays`**: `id`, `court_calendar_id` (FK nullable -> `court_calendars`), `holiday_date` (`YYYY-MM-DD`, INDEX), `scope` (`national`|`state`|`municipal`|`forensic`|`recess`|`suspension`), `uf`, `city`, `name`, `suspends_deadline`, `source_reference`, `created_at`.
35. **`deadlines`**: `id`, `process_id` (FK nullable -> `processes`), `case_id` (FK nullable -> `legal_cases`), `client_id` (FK nullable -> `clients`), `title`, `deadline_type`, `initial_event_date`, `info_source`, `publication_date`, `service_date`, `counting_regime` (`cpc_dias_uteis`|`penal_dias_corridos`|`clt_dias_uteis`|`administrativo_corridos`|`horas`|`data_fixa`|`personalizado`), `amount`, `unit` (`days`|`hours`), `court_calendar_id` (FK nullable -> `court_calendars`), `calculated_due_at`, `confirmed_due_at`, `is_preliminary`, `confirmed_by_user_id` (FK nullable -> `users`), `confirmed_at`, `priority`, `responsible_user_id` (FK -> `users`), `status` (`pending_confirmation`|`active`|`completed`|`overdue`|`canceled`), `fulfillment_document_id` (FK nullable -> `documents`), `created_at`, `updated_at`, `deleted_at`.
36. **`deadline_calculations`**: `id`, `deadline_id` (FK -> `deadlines`), `version`, `input_snapshot_json`, `day_by_day_log_json`, `warnings_json`, `is_preliminary`, `created_at`.
37. **`appointments`**: `id`, `client_id` (FK nullable -> `clients`), `case_id` (FK nullable -> `legal_cases`), `responsible_user_id` (FK -> `users`), `attendance_date`, `attendance_type`, `client_report`, `relevant_facts`, `involved_people`, `presented_documents`, `questions`, `guidance_given`, `preliminary_strategy`, `pendencies`, `next_attendance_at`, `notes`, `audio_consent_recorded`, `audio_document_id` (FK nullable -> `documents`), `created_at`, `updated_at`, `deleted_at`.
38. **`hearings`**: `id`, `process_id` (FK -> `processes`), `case_id` (FK -> `legal_cases`), `hearing_type` (`conciliation`|`instruction`|`initial`|`pericia`|`other`), `scheduled_at`, `location_or_link`, `modality` (`presencial`|`virtual`|`hibrida`), `script_notes`, `status`, `created_at`, `updated_at`, `deleted_at`.
39. **`calendar_events`**: `id`, `event_kind` (`deadline`|`hearing`|`appointment`|`meeting`|`task`|`personal`), `title`, `description`, `start_at`, `end_at`, `all_day`, `client_id` (FK nullable), `case_id` (FK nullable), `process_id` (FK nullable), `deadline_id` (FK nullable), `hearing_id` (FK nullable), `created_at`, `updated_at`, `deleted_at`.
40. **`reminders`**: `id`, `target_type` (`deadline`|`hearing`|`calendar_event`|`task`), `target_id`, `offset_rule` (`30d`|`15d`|`7d`|`5d`|`3d`|`2d`|`1d`|`same_day`|`custom`), `scheduled_for` (INDEX), `snoozed_until`, `is_active`, `created_at`.
41. **`notifications`**: `id`, `reminder_id` (FK nullable -> `reminders`), `user_id` (FK -> `users`), `title`, `body`, `severity` (`info`|`warning`|`urgent`), `delivery_channel` (`in_app`|`windows_toast`), `delivered_at`, `read_at`, `acknowledged_at`, `recovered_after_restart`, `created_at`.

### Grupo F — Modelos, Petições, Financeiro, Comunicação, Automações, IA e Auditoria
42. **`document_templates`**: `id`, `category` (`office_doc`|`petition`|`snippet`), `legal_area_id` (FK nullable -> `legal_areas`), `action_type`, `court_name`, `name`, `format` (`docx`|`rich_text`), `template_vault_path`, `content_json`, `variables_json`, `tags_json`, `is_favorite`, `is_system`, `version`, `updated_at`, `deleted_at`.
43. **`generated_documents`**: `id`, `template_id` (FK nullable -> `document_templates`), `client_id` (FK nullable -> `clients`), `case_id` (FK nullable -> `legal_cases`), `process_id` (FK nullable -> `processes`), `document_id` (FK nullable -> `documents`), `title`, `resolved_variables_json`, `missing_fields_json`, `consistency_warnings_json`, `version`, `created_by` (FK -> `users`), `created_at`.
44. **`fee_contracts`**: `id`, `client_id` (FK -> `clients`), `case_id` (FK nullable -> `legal_cases`), `fee_type` (`contractual`|`sucumbencia`|`success`|`consultation`), `ownership_type` (`office`|`client_funds`), `total_amount_cents`, `installments_count`, `status`, `notes`, `created_at`, `updated_at`, `deleted_at`.
45. **`installments`**: `id`, `fee_contract_id` (FK -> `fee_contracts`), `installment_number`, `due_date`, `amount_cents`, `paid_cents`, `status` (`pending`|`partial`|`paid`|`overdue`|`canceled`), `updated_at`.
46. **`payments`**: `id`, `installment_id` (FK nullable -> `installments`), `financial_entry_id` (FK nullable -> `financial_entries`), `paid_at`, `amount_cents`, `payment_method`, `receipt_document_id` (FK nullable -> `documents`), `notes`, `created_by` (FK -> `users`), `created_at`.
47. **`financial_entries`**: `id`, `client_id` (FK nullable -> `clients`), `case_id` (FK nullable -> `legal_cases`), `entry_kind` (`income`|`expense`|`reimbursement`|`court_cost`), `ownership_type` (`office`|`client_funds`), `category`, `description`, `amount_cents`, `due_date`, `settled_at`, `status`, `created_at`, `updated_at`, `deleted_at`.
48. **`communications`**: `id`, `client_id` (FK -> `clients`), `case_id` (FK nullable -> `legal_cases`), `channel` (`whatsapp_prepared`|`email_prepared`|`phone`|`in_person`), `template_name`, `message_body`, `sent_confirmed_by_user`, `occurred_at`, `created_by` (FK -> `users`).
49. **`automations`**: `id`, `name`, `description`, `trigger_event`, `conditions_json`, `actions_json`, `is_enabled`, `test_mode`, `created_at`, `updated_at`.
50. **`automation_runs`**: `id`, `automation_id` (FK -> `automations`), `idempotency_key` (UNIQUE), `trigger_payload_json`, `status` (`success`|`failed`|`skipped`|`dry_run`), `error_message`, `executed_at`.
51. **`ai_requests`**: `id`, `provider` (`ollama`|`gemini`|`openai`|`anthropic`), `model_name`, `case_id` (FK nullable -> `legal_cases`), `user_id` (FK -> `users`), `prompt_purpose`, `referenced_document_ids_json`, `external_consent_confirmed`, `status`, `created_at`.
52. **`audit_logs`**: `id`, `user_id` (FK nullable -> `users`), `action`, `entity_type`, `entity_id`, `summary_json` (sanitizado sem PII excessiva), `prev_hash`, `entry_hash`, `occurred_at` (INDEX).
53. **`backups`**: `id`, `backup_kind` (`manual`|`scheduled`|`pre_migration`|`pre_import`), `file_path`, `byte_size`, `manifest_sha256`, `is_encrypted`, `integrity_verified_at`, `status` (`completed`|`failed`|`restored`), `error_message`, `created_at`.
54. **`integrations`**: `id`, `provider_code`, `category` (`ai`|`calendar`|`court`|`trello_import`|`email`), `is_enabled`, `config_encrypted_json`, `last_sync_at`, `status`, `updated_at`.

### Índice de Pesquisa Global
55. **`global_search_fts`** *(Virtual Table FTS5)*: indexa `entity_type`, `entity_id`, `title`, `subtitle`, `body_text` (incluindo texto OCR aprovado, números CNJ, nomes de clientes e anotações) utilizando tokenizador `unicode61 remove_diacritics 2` para pesquisa instantânea acento-insensível (`Antônio` = `Antonio`) via `Ctrl+K`.

---

## 4. Estratégia de Retenção e Exclusão

- Exclusões comuns movem o registro/documento para a **Lixeira** (`deleted_at` preenchido), preservando integridade de casos e documentos originais.
- Eliminação definitiva exige confirmação explícita em duas etapas, verificação de ausência de vínculo processual crítico ou retenção legal configurada, e gravação permanente no `audit_logs`.
