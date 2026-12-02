# CHANGELOG.md — Histórico de Alterações do JurisFlow

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

---

## [Unreleased] - v1.2.0-dev

### Adicionado — Melhoria 3: Compactador e Otimizador de PDF para Protocolo (PJe / e-Proc / Meu INSS)
- Motor real de otimização e divisão em [pdfService.ts](./src/services/pdfService.ts) (`optimizePdfForFiling`) usando `pdf-lib` + `sharp` + `zlib`: reempacotamento estrutural com *object streams*, recompressão adaptativa em múltiplos estágios de imagens `DCTDecode`/`FlateDecode` embutidas (com opção de tons de cinza e preservação de máscaras alfa), além de divisão automática em volumes (`Parte 01`, `Parte 02`, ...) quando excede o teto do tribunal (`PJe 1,5 MB`, `e-Proc 3 MB`, `Meu INSS / TRF 5 MB` ou limite personalizado).
- Serviço [documentsService.ts](./src/modules/documentsService.ts) (`optimizePdfForFiling`) preservando bit a bit o arquivo original criptografado no cofre, emitindo aviso explícito caso haja assinatura digital original, vinculando derivados ao mesmo cliente/caso/subpasta, registrando `version_kind = 'optimized_filing'` e `pdf.optimized_for_filing` em `audit_logs`, com exportação opcional atômica para pasta do Windows.
- Schemas, canal IPC com RBAC `documents:write` e Preload em [documents.ts](./src/shared/schemas/documents.ts), [ipc.ts](./src/shared/schemas/ipc.ts), [handlers.ts](./src/main/ipc/handlers.ts) e [preload/index.ts](./src/preload/index.ts); também ampliado `maxVolumeSizeMb` mínimo de dossiês para `0,5 MB`.
- Interface integrada em [DocumentsPage.tsx](./src/renderer/src/features/documents/DocumentsPage.tsx) na aba **Repositório & Visualizador PDF** com botões rápidos para PJe/e-Proc/Meu INSS, exibição de tamanho de cada PDF na lista lateral e comparativo antes/depois por volume.
- Novos testes com PDFs sintéticos gerados via `pdf-lib` + `sharp`: [pdfOptimize.test.ts](./tests/unit/pdfOptimize.test.ts) (4 testes unitários) e [documents-pdf-optimize.test.ts](./tests/integration/documents-pdf-optimize.test.ts) (integração SQLCipher real + cofre cifrado + exportação + `audit.verifyChain`).

### Adicionado — Melhoria 2: Leitor Offline de Intimações / Recortes (DJEN, PJe, e-Proc)
- Parser jurídico puro em [intimationParser.ts](./src/core/deadlines/intimationParser.ts) identificando numeração CNJ (formatada ou 20 dígitos), sistema de origem (`DJEN`, `PJe`, `e-Proc`, `e-SAJ`, `PROJUDI`, `DJe`), datas brasileiras/por extenso (disponibilização, publicação com avanço automático do próximo dia útil pelo Art. 224 § 2º CPC e ciência), prazo mencionado (incluindo numerais por extenso e horas), regime sugerido (`CPC`, `CLT`, `Penal`, `Administrativo`, `Horas`) e ato processual.
- Serviço [intimationReaderService.ts](./src/modules/intimationReaderService.ts) reconciliando automaticamente o CNJ com o Processo/Caso/Cliente local e extraindo texto de arquivos PDF, DOCX, TXT ou imagens via `runOcrExtraction` sem alterar o original.
- Canais IPC/RBAC ([ipc.ts](./src/shared/schemas/ipc.ts), [handlers.ts](./src/main/ipc/handlers.ts), [preload/index.ts](./src/preload/index.ts)) e nova aba **Leitor de Intimações** em [DeadlinesPage.tsx](./src/renderer/src/features/deadlines/DeadlinesPage.tsx) com colagem de texto, drag-and-drop de arquivo e botão **Preencher Calculadora & Abrir Novo Prazo** mantendo confirmação humana obrigatória.
- Novos testes offline e em SQLCipher real: [intimationParser.test.ts](./tests/unit/intimationParser.test.ts) (3 testes) e [intimation-reader.test.ts](./tests/integration/intimation-reader.test.ts).

### Adicionado — Melhoria 1: Consulta Oficial ao DataJud (API Pública CNJ — Opt-in)
- Cliente oficial em [client.ts](./src/integrations/datajud/client.ts) usando `fetch` nativo para mapear numerações CNJ de 20 dígitos (Resolução CNJ 65/2008: TJ 27 UFs, TRF 1–6, TRT 1–24, TST, TSE, TREs, STJ, STM e TJMs) para os respectivos endpoints `api_publica_*` do DataJud e classificar movimentações que sugerem abertura de prazo.
- Serviço [datajudService.ts](./src/modules/datajudService.ts) 100% opt-in (`enabled: false` por padrão), com deduplicação idempotente de `process_movements`, enriquecimento não destrutivo apenas de campos vazios do processo, tratamento amigável para segredo de justiça e registro na cadeia `audit_logs`.
- Canais IPC/RBAC ([ipc.ts](./src/shared/schemas/ipc.ts), [handlers.ts](./src/main/ipc/handlers.ts), [preload/index.ts](./src/preload/index.ts)) e fluxo completo na UI ([ProcessesPage.tsx](./src/renderer/src/features/processes/ProcessesPage.tsx), [AppShell.tsx](./src/renderer/src/features/shell/AppShell.tsx)) com diálogo de consentimento LGPD, badges `DataJud CNJ` / `Sugestão de Prazo` e modal **Abrir Prazo a partir da Movimentação** (pré-preenchido com regime sugerido e exigindo confirmação humana na Central de Prazos).
- Novos testes automatizados offline/sintéticos via `fetch` mockado: [datajudClient.test.ts](./tests/unit/datajudClient.test.ts) (3 testes unitários) e [datajud-sync.test.ts](./tests/integration/datajud-sync.test.ts) (integração SQLCipher real).

## [1.1.0] - 2026-12-01

### Adicionado e Melhorado (Design Executivo, Dependências de IA e Instalador com Componentes Opcionais)
- **Experiência Desktop Windows 11 & Inicialização:** integração com `titleBarOverlay` sincronizado ao tema claro/escuro e Splash Screen dedicada (`createSplashWindow`, isolada em execuções E2E/teste) em [index.ts](./src/main/index.ts), exibindo corretamente a versão da aplicação (`1.1.0`) no rodapé.
- **Central de Dependências de IA (100% Opt-in):** serviço [aiRuntimeService.ts](./src/services/aiRuntimeService.ts), schemas/canais em [ai.ts](./src/shared/schemas/ai.ts), [ipc.ts](./src/shared/schemas/ipc.ts), [handlers.ts](./src/main/ipc/handlers.ts) (com RBAC `settings:write`) e [preload/index.ts](./src/preload/index.ts) + nova aba **"Dependências & Modelos"** e presets de modelos em [AiAssistantPage.tsx](./src/renderer/src/features/ai/AiAssistantPage.tsx) (diagnóstico de RAM/Ollama, instalação 1-clique via Winget, inicialização de servidor local, download com progresso `%` via stream NDJSON e catálogo PT-BR).
- **Redesign Visual Completo & Polimento PT-BR:** novos tokens em [globals.css](./src/renderer/src/styles/globals.css), [Card.tsx](./src/renderer/src/components/ui/Card.tsx) e [Button.tsx](./src/renderer/src/components/ui/Button.tsx); tela de bloqueio **Split-Screen** em [LockScreen.tsx](./src/renderer/src/features/auth/LockScreen.tsx); [OnboardingWizard.tsx](./src/renderer/src/features/onboarding/OnboardingWizard.tsx) com barra de progresso e diagnóstico opcional de IA; [AppShell.tsx](./src/renderer/src/features/shell/AppShell.tsx) com barra superior compatível com `titleBarOverlay` e badges numéricos ao vivo; **2 gráficos SVG offline** em [DashboardPage.tsx](./src/renderer/src/features/dashboard/DashboardPage.tsx); remoção de crases literais em [FinancePage.tsx](./src/renderer/src/features/finance/FinancePage.tsx) e tradução completa de prioridades/regimes em [KanbanPage.tsx](./src/renderer/src/features/kanban/KanbanPage.tsx) e [DeadlinesPage.tsx](./src/renderer/src/features/deadlines/DeadlinesPage.tsx).
- **Instalador Windows NSIS `v1.1.0` com Página de Componentes Opcionais:** seleção opcional (`nsDialogs` em [installer.nsh](./resources/installer/installer.nsh)) para instalar `Ollama.Ollama` via Winget ou configurar inicialização automática do JurisFlow com o Windows, mantendo `deleteAppDataOnUninstall: false`.
- **Testes e Documentação:** novo teste unitário [aiRuntimeService.test.ts](./tests/unit/aiRuntimeService.test.ts) (3 testes), 7 capturas reais + hero banner atualizados em `docs/images/`, [ADR-021](./DECISIONS.md) e [README.md](./README.md) atualizado.

## [1.0.0] - 2026-12-01

### Adicionado e Consolidado (Fase 9 — Auditoria Final, Otimização e Instalador Windows NSIS)
- Empacotamento Windows x64 completo via `electron-builder` ([electron-builder.yml](./electron-builder.yml), versão `1.0.0` em [package.json](./package.json)) com geração do instalador **NSIS** estilizado em Português do Brasil `release/JurisFlow-Setup-1.0.0-x64.exe` (`oneClick: false`, `perMachine: false`, `deleteAppDataOnUninstall: false`, `language: "1046"`).
- Identidade visual e scripts de mídia para instalador e documentação: [generate-branding.mjs](./scripts/generate-branding.mjs) (`sidebar.bmp`, `uninstaller-sidebar.bmp`, `header.bmp`, `docs/images/hero-banner.png`), [LICENSE-PTBR.txt](./resources/installer/LICENSE-PTBR.txt), [installer.nsh](./resources/installer/installer.nsh) e [capture-readme-screenshots.mjs](./scripts/capture-readme-screenshots.mjs) (`docs/images/01-dashboard.png` a `06-ai-assistant.png`).
- Novo [README.md](./README.md) executivo com banner, badges, galeria visual de capturas reais e diagrama arquitetural Mermaid.
- Geração programática do ícone multi-resolução Windows [jurisflow.ico](./resources/icons/jurisflow.ico) via [generate-icon.mjs](./scripts/generate-icon.mjs).
- Resolução segura de caminhos desempacotados (`app.asar.unpacked`) para `ocr.worker.js`, `@tesseract.js-data/por` e `pdf.worker.mjs` em [ocrRunner.ts](./src/services/ocrRunner.ts) e [ocrService.ts](./src/services/ocrService.ts).
- Otimização de bundle Renderer com `manualChunks` (`vendor-react`, `vendor-dnd`, `vendor-icons`) em [electron.vite.config.ts](./electron.vite.config.ts), reduzindo o chunk principal `index-*.js` para `232.09 kB`.
- Suíte de auditoria independente e preservação de dados em upgrade v0.5 -> v1.0.0 em [upgrade-and-packaging-audit.test.ts](./tests/integration/upgrade-and-packaging-audit.test.ts).
- Manuais operacionais completos para `v1.0.0` em [USER_GUIDE.md](./USER_GUIDE.md) e [INSTALLATION.md](./INSTALLATION.md).

## [0.8.0-phase8] - 2026-12-01

### Adicionado (Fase 8 — Inteligência Artificial Avançada Opcional / Opt-in)
- Migration `0008_phase8_optional_ai_and_integrations` e schema Drizzle para `integrations` e `ai_requests`.
- Camada agnóstica sem dependências externas ([adapters.ts](./src/integrations/ai/adapters.ts)) para **Ollama (somente localhost anti-SSRF)**, **Google Gemini**, **OpenAI** e **Anthropic Claude**, usando `fetch` nativo e armazenamento de chaves com dupla proteção DPAPI (`safeStorage`) + AES-256-GCM em [aiAssistantService.ts](./src/modules/aiAssistantService.ts).
- Defesa contra **Prompt Injection** e RAG local citado ([promptInjection.ts](./src/core/ai/promptInjection.ts), [rag.ts](./src/core/ai/rag.ts)): isolamento por `<DOCUMENTO_NAO_CONFIAVEL>`, neutralização de delimitadores/tokens, detecção de ataques, verificação estrita de documentos vinculados ao caso e duplo consentimento explícito para envio à nuvem.
- Interface completa em [AiAssistantPage.tsx](./src/renderer/src/features/ai/AiAssistantPage.tsx) integrada em [AppShell.tsx](./src/renderer/src/features/shell/AppShell.tsx) e canais IPC validados com RBAC.
- Novos testes reais: bateria adversarial unitária [phase8AiSecurity.test.ts](./tests/unit/phase8AiSecurity.test.ts) (3 testes) e integração completa com mocks de rede [ai-rag-and-injection-defense.test.ts](./tests/integration/ai-rag-and-injection-defense.test.ts).

## [0.7.0-phase7] - 2026-12-01

### Adicionado (Fase 7 — Financeiro, Relatórios e Automações Locais)
- Migration `0007_phase7_finance_and_automations`, schema Drizzle para 6 tabelas (`fee_contracts`, `installments`, `financial_entries`, `payments`, `automations`, `automation_runs`) e seed idempotente de **3 regras locais iniciais** (`auto-sys-01..03`) desabilitadas e em `test_mode = 1` por padrão.
- Motor puro de cálculos em centavos ([calculations.ts](./src/core/finance/calculations.ts)) com distribuição exata de parcelas sem erro de ponto flutuante e exportação CSV UTF-8 BOM PT-BR (`;`).
- Serviço e UI do **Financeiro** ([financeService.ts](./src/modules/financeService.ts), [FinancePage.tsx](./src/renderer/src/features/finance/FinancePage.tsx) e indicadores no [DashboardPage.tsx](./src/renderer/src/features/dashboard/DashboardPage.tsx)) com separação contábil estrita `office` vs `client_funds`, quitação gerando **Recibo PDF** cifrado no Cofre (`pdf-lib` + `@pdf-lib/fontkit`), rentabilidade por área e exportação do Livro-Caixa em CSV/XLSX (`xlsxLite`).
- Serviço e UI de **Relatórios Gerenciais** ([reportsService.ts](./src/modules/reportsService.ts) e [ReportsPage.tsx](./src/renderer/src/features/reports/ReportsPage.tsx)) para Casos por Área, Prazos e Cumprimento, Financeiro (protegido por `finance:read`) e Produtividade, exportáveis em PDF, CSV e XLSX.
- Motor e UI de **Automações Locais** ([engine.ts](./src/core/automations/engine.ts), [automationsService.ts](./src/modules/automationsService.ts) e [AutomationsPage.tsx](./src/renderer/src/features/automations/AutomationsPage.tsx)) restrito a ações internas seguras (`create_task`, `create_notification`, `add_card_comment`, `log_audit`), chave SHA-256 de **idempotência** e execução simulada *dry-run*.
- Novos testes automatizados reais: [phase7Core.test.ts](./tests/unit/phase7Core.test.ts) (3 testes unitários) e [finance-reports-automations.test.ts](./tests/integration/finance-reports-automations.test.ts).

## [0.6.0-phase6] - 2026-11-30

### Adicionado (Fase 6 — Produtividade Jurídica)
- Migration `0006_phase6_legal_productivity_and_fts5`, schema Drizzle e seed idempotente de **14 modelos jurídicos editáveis** (`tpl-sys-01`..`tpl-sys-14`) + **4 blocos reutilizáveis** (`snip-sys-01`..`snip-sys-04`) + tabela virtual FTS5 `global_search_fts` (`unicode61 remove_diacritics 2`).
- Módulo **Atendimentos** ([appointmentsService.ts](./src/modules/appointmentsService.ts) e [AppointmentsPage.tsx](./src/renderer/src/features/appointments/AppointmentsPage.tsx)) com ficha estruturada, retorno sincronizado em `calendar_events` e anexo/transcrição de áudio **estritamente opt-in** mediante registro de consentimento expresso cifrado no cofre.
- Motor de **Modelos, Gerador DOCX/PDF e Verificador de Consistência** ([engine.ts](./src/core/templates/engine.ts), [templatesService.ts](./src/modules/templatesService.ts) e [PetitionsPage.tsx](./src/renderer/src/features/petitions/PetitionsPage.tsx)) com importação `.docx` (`docxtemplater` + `pizzip` + `mammoth`), exportação `.docx` (`docx`/`docxtemplater`) e `.pdf` UTF-8 pt-BR (`pdf-lib` + `@pdf-lib/fontkit`), sem inventar campos ausentes (`[CAMPO FALTANTE: ...]`).
- **Busca Global FTS5 (`Ctrl+K`)** ([searchService.ts](./src/modules/searchService.ts) e [AppShell.tsx](./src/renderer/src/features/shell/AppShell.tsx)) indexando clientes, casos, processos, documentos + texto OCR, prazos, atendimentos e modelos sem diferenciação de acentos, respeitando estritamente o RBAC por perfil.
- **Comunicação Assistida** ([communicationsService.ts](./src/modules/communicationsService.ts) e [CommunicationPage.tsx](./src/renderer/src/features/communication/CommunicationPage.tsx)) com mensagens prontas, cópia rápida, abertura externa restrita a `https://wa.me/` ou `mailto:` sem automação clandestina e confirmação manual no histórico.
- **Importadores Trello & Clientes** ([trelloParser.ts](./src/core/importers/trelloParser.ts), [xlsxLite.ts](./src/core/spreadsheets/xlsxLite.ts), [importersService.ts](./src/modules/importersService.ts) e [ImportsSettingsPanel.tsx](./src/renderer/src/features/settings/ImportsSettingsPanel.tsx)) com pré-visualização, deduplicação, mapeamento de colunas CSV/XLSX OOXML e **Desfazer (Undo)** transacional.
- Novos testes automatizados reais: [phase6Core.test.ts](./tests/unit/phase6Core.test.ts) (4 testes unitários) e [legal-productivity-fts-importers.test.ts](./tests/integration/legal-productivity-fts-importers.test.ts).

## [0.5.0-phase5] - 2026-11-30

### Adicionado (Fase 5 — Segurança Operacional & Validação MVP)
- Migration `0005_phase5_backups_and_security` e schema Drizzle para a tabela `backups`.
- Serviço de backup autenticado e criptografado ([backupService.ts](./src/services/backupService.ts)) gerando arquivos `.jfbackup` (`JFBK0001`) com `wal_checkpoint(TRUNCATE)` sobre o SQLCipher (`db/jurisflow.db`), inclusão integral de `vault/` e `branding/`, manifesto SHA-256 por arquivo, compressão gzip + `AES-256-GCM` com remoção de blobs DPAPI específicos da máquina de origem.
- Validação prévia *dry-run* (`validateBackupDryRun`) com suporte à Sessão Atual, Senha Mestre ou **Kit de Recuperação Offline**, checagem contra *Zip-Slip* e restauração em diretório limpo (`restoreBackupToDirectory`) validando reabertura SQLCipher e cadeia `audit_logs`.
- Interface desktop completa em [BackupPage.tsx](./src/renderer/src/features/backup/BackupPage.tsx), carregamento lazy no [AppShell.tsx](./src/renderer/src/features/shell/AppShell.tsx), exibição do último backup no [DashboardPage.tsx](./src/renderer/src/features/dashboard/DashboardPage.tsx) e canais IPC validados com RBAC `backup:manage`.
- Suíte de testes de segurança operacional, Cenário Integrado da Seção 42 e **Playwright Electron E2E**: [rbac-and-audit-hardening.test.ts](tests/integration/rbac-and-audit-hardening.test.ts), [mvp-integrated-scenario.test.ts](tests/integration/mvp-integrated-scenario.test.ts) e [electron-mvp-persistence.spec.ts](tests/e2e/electron-mvp-persistence.spec.ts) (`playwright.config.ts`).

## [0.4.0-phase4] - 2026-11-30

### Adicionado (Fase 4 — Agenda, Prazos e Notificações)
- Migration `0004_phase4_agenda_deadlines_notifications` e schema Drizzle para 8 tabelas (`court_calendars`, `holidays`, `deadlines`, `deadline_calculations`, `hearings`, `calendar_events`, `reminders`, `notifications`) + seed idempotente do calendário nacional base (`cal-br-nacional-base`) com feriados estatutários 2025–2027 e Recesso Forense CPC Art. 220 (`20/12` a `20/01`).
- Motor puro de contagem processual ([calculator.ts](./src/core/deadlines/calculator.ts)) cobrindo os 7 regimes (`cpc_dias_uteis`, `penal_dias_corridos`, `clt_dias_uteis`, `administrativo_corridos`, `horas`, `data_fixa`, `personalizado`) com aritmética UTC sem desvio de fuso, memória passo a passo, marcação automática como **Preliminar** quando o calendário não está homologado e prorrogação legal quando cabível.
- Serviços transacionais e auditados: `DeadlinesService` (cálculo, criação obrigatoriamente `pending_confirmation`, confirmação humana pelo advogado, cumprimento com documento vinculado, atualização de vencidos e gestão de calendários/feriados), `AgendaService` (Audiências + Eventos unificados com tarefas) e `NotificationService` (régua `30d..same_day`, recuperação pós-reinício, leitura/ciência/adiamento e resumo diário).
- Integração nativa Windows no Main Process via [trayManager.ts](./src/main/trayManager.ts) (`Tray` programático, menu de contexto, minimização para bandeja, *toast* Windows via `Notification` com roteamento de clique, inicialização opcional via `app.setLoginItemSettings` em build empacotado e ticker periódico de lembretes).
- Interfaces desktop com *code-splitting*: [DeadlinesPage.tsx](./src/renderer/src/features/deadlines/DeadlinesPage.tsx), [AgendaPage.tsx](./src/renderer/src/features/agenda/AgendaPage.tsx) (Mensal, Semanal, Diária, Lista e Linha do Tempo), [HearingsPage.tsx](./src/renderer/src/features/hearings/HearingsPage.tsx), Central de Notificações no topo de [AppShell.tsx](./src/renderer/src/features/shell/AppShell.tsx), aba **Notificações & Bandeja** em [SettingsPage.tsx](./src/renderer/src/features/settings/SettingsPage.tsx) e indicadores reais em [DashboardPage.tsx](./src/renderer/src/features/dashboard/DashboardPage.tsx) e [MyDayPage.tsx](./src/renderer/src/features/myday/MyDayPage.tsx).
- Novos testes reais: `deadlineCalculator.test.ts` (5 testes unitários cobrindo 7 regimes e virada de ano/recesso) e `agenda-deadlines-notifications.test.ts` (fluxo completo Antônio Duailibe & Vanessa Lima com calendário homologado, confirmação humana, agenda, recuperação pós-reinício, snooze e persistência pós-bloqueio).

## [0.3.0-phase3] - 2026-11-30

### Adicionado (Fase 3 — Documentos Inteligentes)
- Migration `0003_phase3_documents_triage_checklists` e schema Drizzle para 11 tabelas (`import_batches`, `documents`, `document_versions`, `ocr_results`, `document_classifications`, `review_queue`, `document_links`, `checklist_templates`, `checklist_items`, `case_checklists`, `case_checklist_items`) + seed idempotente de **19 modelos iniciais de checklist** por área jurídica.
- Cofre Imutável cifrado por documento com `AES-256-GCM` ([vaultService.ts](./src/services/vaultService.ts)), validação por *magic bytes*, deduplicação SHA-256, detecção de assinatura digital (`/Sig` + `/ByteRange`) e Lixeira recuperável.
- Extração de texto offline (`pdfjs-dist`, `mammoth` para `.docx`, texto puro) e OCR em português brasileiro offline (`tesseract.js` + `@tesseract.js-data/por` + pré-processamento `sharp`) isolado em `UtilityProcess` ([ocr.worker.ts](./src/workers/ocr.worker.ts), [ocrService.ts](./src/services/ocrService.ts), [ocrRunner.ts](./src/services/ocrRunner.ts)).
- Motor puro de triagem e classificação ([documentTypes.ts](./src/core/triage/documentTypes.ts), [classifier.ts](./src/core/triage/classifier.ts)) com 30 tipos documentais, 10 subpastas (`01` a `10`), extração de CPF/CNPJ/CNJ/datas com página de origem, detecção obrigatória de múltiplos titulares e bloqueio de auto-vínculo arriscado.
- Módulos transacionais `TriageService`, `DocumentsService` e `ChecklistsService` + `WatchedFolderService`, com exportação para estrutura real de pastas no Windows, abertura no Explorador e sincronização automática de checklists.
- Motor de PDF e Dossiês ([pdfService.ts](./src/services/pdfService.ts)) com `@pdf-lib/fontkit`, capa, sumário paginado, numeração de páginas, divisão automática por limite em MB, exportação ZIP segura (`yazl`), extração/rotação preservando original, PDF pesquisável, alertas de invalidação de assinatura e **tarja definitiva verificada** (rasterização + checagem de zero texto residual via `pdfjs-dist`).
- Interfaces completas e *code-splitting* por `React.lazy` em [AppShell.tsx](./src/renderer/src/features/shell/AppShell.tsx): [InboxPage.tsx](./src/renderer/src/features/inbox/InboxPage.tsx), [TriagePage.tsx](./src/renderer/src/features/triage/TriagePage.tsx), [DocumentsPage.tsx](./src/renderer/src/features/documents/DocumentsPage.tsx), [VaultPage.tsx](./src/renderer/src/features/vault/VaultPage.tsx), [PdfViewer.tsx](./src/renderer/src/components/pdf/PdfViewer.tsx) e aba Documentos em [ClientDetailView.tsx](./src/renderer/src/features/clients/ClientDetailView.tsx).
- Novos testes reais: `triageClassifier.test.ts` (5 testes unitários) e `documents-triage-pdf.test.ts` (fluxo completo Antônio Duailibe & Vanessa Lima com OCR PNG offline, duplicata, corrompido, assinatura digital, exportação, dossiê + ZIP, tarja verificada e lote interrompido).

## [0.2.0-phase2] - 2026-11-30

### Adicionado (Fase 2 — Gestão Jurídica Básica)
- Validadores e formatadores brasileiros em [validators.ts](./src/core/validators.ts) (CPF, CNPJ, CEP, CNJ Resolução 65/2008, conversão segura de moeda `R$` em centavos inteiros).
- Migration `0002_phase2_legal_management` e schema Drizzle para 14 novas tabelas (`clients`, `client_contacts`, `legal_cases`, `case_parties`, `processes`, `process_movements`, `boards`, `board_columns`, `cards`, `labels`, `card_labels`, `card_comments`, `tasks`, `task_checklists`) e seed do quadro Kanban padrão com 17 etapas jurídicas e 6 etiquetas.
- Serviços de domínio transacionais com trilha de auditoria e RBAC: `ClientsService` (duplicidade e conflito de interesses), `CasesService`, `ProcessesService` (protocolo e movimentações manuais), `KanbanService` (movimentação, duplicação, arquivamento, checklists, comentários, etiquetas), `TasksService` e `DashboardService` (Dashboard + Meu Dia).
- Canais IPC validados e interfaces desktop completas: [DashboardPage.tsx](./src/renderer/src/features/dashboard/DashboardPage.tsx), [MyDayPage.tsx](./src/renderer/src/features/myday/MyDayPage.tsx), [ClientsPage.tsx](./src/renderer/src/features/clients/ClientsPage.tsx), [ClientDetailView.tsx](./src/renderer/src/features/clients/ClientDetailView.tsx), [CasesPage.tsx](./src/renderer/src/features/cases/CasesPage.tsx), [ProcessesPage.tsx](./src/renderer/src/features/processes/ProcessesPage.tsx), [KanbanPage.tsx](./src/renderer/src/features/kanban/KanbanPage.tsx), [CardDetailModal.tsx](./src/renderer/src/features/kanban/CardDetailModal.tsx) e [TasksPage.tsx](./src/renderer/src/features/tasks/TasksPage.tsx).
- Novos testes reais: `brazilianValidators.test.ts` (3 testes) e `legal-management.test.ts` (fluxo completo Antônio Duailibe & Vanessa Lima com reabertura do cofre).

## [0.1.0-phase1] - 2026-11-30

### Adicionado (Fase 1 — Fundação)
- Estrutura completa do projeto `electron-vite` + React 19 + TypeScript 5.9 (`strict: true`, `noUncheckedIndexedAccess: true`), ESLint 10 e Prettier.
- Banco SQLite criptografado em repouso via `better-sqlite3-multiple-ciphers` (SQLCipher) recompilado para Electron 45 + Drizzle ORM (`src/database/schema/index.ts`, `connection.ts`, `migrations.ts` com backup pré-migração, `seed.ts`).
- Segurança criptográfica e operacional em `src/security/`: derivação `scrypt`, DEK/KEK `AES-256-GCM`, envelope de cofre (`vault-envelope.json`), Kit de Recuperação Offline, suporte opcional a Windows DPAPI (`safeStorage`), `SessionManager` com limpeza de chave e bloqueio por inatividade, `PathGuard` com detector de pastas OneDrive/Dropbox/Drive, matriz `RBAC` e `audit_logs` encadeado SHA-256 com sanitização de PII.
- Main Process hardened (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, CSP rígida, bloqueio de navegação externa), `Preload` whitelisted (`window.jurisflow`) e roteador IPC validado por Zod + Sessão + RBAC (`src/main/ipc/`).
- Interface desktop em português brasileiro: `OnboardingWizard` em 3 etapas, `LockScreen` com recuperação offline, `AppShell` com Sidebar recolhível (5 grupos / 24 módulos), Topbar com Breadcrumbs e Paleta `Ctrl+K`, Abas internas, Barra de Status, temas Claro/Escuro/Automático offline (`@fontsource/inter`), `FoundationHome` e `SettingsPage` completa (Escritório + Logo, Aparência, Segurança, Áreas Jurídicas, Auditoria).
- Suíte Vitest executada via runtime Electron (`5` arquivos, `11/11` testes passando).

## [0.0.0-phase0] - 2026-11-30

### Adicionado (Fase 0 — Planejamento e Memória Persistente)
- Inspeção técnica do ambiente local Windows 11 Pro x64 (Node `v26.12.1`, npm `11.20.0`, Git `2.56.1`, Python `3.12`, VS 2022 Build Tools).
- Definição completa da arquitetura de processos Electron (`Main`, `Preload`, `Renderer`, `UtilityProcess Workers`), contrato IPC e cofre documental imutável em [ARCHITECTURE.md](./ARCHITECTURE.md).
- Modelagem relacional completa com todas as 50 entidades obrigatórias, tabelas auxiliares e tabela FTS5 em [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md).
- Especificação funcional completa, definição clara de MVP v1.0 vs Pós-MVP, 22 critérios de aceitação e Cenário Integrado (Antônio Duailibe & Vanessa Lima) em [PRODUCT_SPEC.md](./PRODUCT_SPEC.md).
- Identidade visual, tokens claro/escuro/automático e acessibilidade em [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).
- Plano de execução em fases e backlog granular verificável em [ROADMAP.md](./ROADMAP.md) e [TASKS.md](./TASKS.md).
- Registro de 12 Decisões Arquiteturais (`ADR-001` a `ADR-012`) em [DECISIONS.md](./DECISIONS.md).
- Diretrizes de segurança criptográfica, hardening Electron, LGPD/ANPD, plano de 28 testes obrigatórios, especificação do instalador Windows e manual inicial em [SECURITY.md](./SECURITY.md), [PRIVACY.md](./PRIVACY.md), [TEST_PLAN.md](./TEST_PLAN.md), [TEST_RESULTS.md](./TEST_RESULTS.md), [INSTALLATION.md](./INSTALLATION.md), [USER_GUIDE.md](./USER_GUIDE.md) e [KNOWN_ISSUES.md](./KNOWN_ISSUES.md).
- Configuração de governança em [AGENTS.md](./AGENTS.md), [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md), [README.md](./README.md) e `.gitignore`.
