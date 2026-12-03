# TASKS.md — Plano de Implementação Detalhado e Verificável

## Calculadoras jurídicas (pedido do usuário, 02/12/2026)

- [x] Índices oficiais do BCB/SGS embutidos e versionados (`bcb-sgs-2026-12-02`: IPCA, IPCA-E, INPC, IGP-M, SELIC, TR, poupança, salário mínimo) e atualização pela internet só com consentimento explícito (`legal-calculators.test.ts`).
- [x] Calculadora financeira: atualização por índice, juros, multa, honorários, art. 523 do CPC, Price e SAC (`calculatorsFinancial.test.ts`, casos conferidos à mão).
- [x] Calculadora trabalhista: verbas rescisórias por modalidade, FGTS + multa, horas extras com DSR e reflexos, correção ADC 58 / TST 2024 (`calculatorsLabor.test.ts`).
- [x] Calculadora previdenciária: tempo de contribuição com concomitância e especial, regras da EC 103/2019, RMI e atrasados com correção (`calculatorsSocialSecurity.test.ts`).
- [x] Salvar com vínculo a cliente/caso/processo, lixeira com desfazer, exportação PDF timbrado/XLSX/CSV, migração `0015`, RBAC e auditoria (`legal-calculators.test.ts`).
- [x] Tela "Calculadoras" com abas, memória de cálculo e aviso de conferência obrigatória (E2E `electron-calculators.spec.ts`).
- [x] Diário de Justiça Eletrônico Nacional (Comunica) como segunda fonte do CNJ, em paralelo ao DataJud (`djen-fallback.test.ts`, `datajud-sync.test.ts`; processo real do TJPI informado pelo usuário conferido na API: 1 intimação encontrada enquanto o DataJud respondia 429/sem registro).
- [x] Visualizador de PDF: sumário por marcadores, abertura rápida de autos grandes, Ctrl + roda, preferência de zoom, miniaturas giradas e rotação de imagens (`pdfOutline.test.ts`, E2E do Explorador).
- [x] Versão `1.6.0-beta` para teste por advogado parceiro.
- [x] Monitoramento de intimações pela OAB no DJEN, com consentimento, auditoria, ligação automática ao processo e ações de prazo, audiência e arquivo (`cnj-monitor.test.ts`, E2E `electron-intimations.spec.ts`).
- [x] Checagem automática diária: OAB mais até 10 processos ativos no DataJud por dia, notificação do Windows e migração `0016`.
- [x] Audiência sugerida a partir da intimação, com data, hora, tipo, modalidade e link (`hearingExtractor.test.ts`). Conferida com a intimação real do TJPI: audiência UNA presencial.
- [ ] Próximos: descontos de INSS/IRRF na rescisão, tábua do IBGE embutida, feriados estaduais/municipais, regras anteriores à EC 103 (direito adquirido).

Cada tarefa abaixo possui escopo pequeno e critério objetivo de verificação.

## Correções pós-1.5.0 (pedido do usuário, 02/12/2026)

- [x] Excluir processo com confirmação, auditoria e desfazer (`processes-delete.test.ts`, `electron-process-delete.spec.ts`).
- [x] DataJud: novas tentativas para 429/5xx/timeout, mensagens em português, mescla de graus (`datajudClient.test.ts`).
- [x] Timbrado do Word com imagens posicionadas; margens medidas em PDF/imagem; timbrado atrás do texto; saída Word com timbrado (`letterhead-import-export.test.ts`, `letterheadImport.test.ts`, bateria com os timbrados reais fora do repositório).
- [x] Caixas de seleção e "selecionar todos" em Documentos (E2E do Explorador).
- [ ] Pendentes de confirmação do usuário: aprovação em lote mais rápida na Triagem, agrupamento da Triagem por área jurídica, atualização do Claude (modelos atuais) e versão 1.5.1 com instalador.

## JurisFlow 1.5.0 — Document Studio + Explorador (branch `feature/document-studio`)

- [x] Diagnosticar e corrigir a causa raiz do modal de revisão que fechava/perdia foco (E2E `electron-review-modal.spec.ts`, dados do CPF/CNJ conferidos no PDF gerado).
- [x] Redesenhar a revisão pré-geração (categorias, máscaras, validação, obrigatórios/opcionais, formatos, destino, nome previsto, prévia).
- [x] Gravação opcional no cadastro com RBAC, validação, isolamento e auditoria (`document-explorer.test.ts`).
- [x] Corrigir a distorção do visualizador PDF e entregar visualizador profissional (proporção medida no E2E: paisagem 882×624 ≈ 1,414).
- [x] Explorador de Documentos com pastas virtuais (`0013`), Lixeira, favoritos, exportação segura, importação recursiva e Ferramentas PDF recolhíveis.
- [x] Corrigir os 4 testes herdados do Studio e o itálico indevido em variáveis com sublinhado.
- [x] E2E `electron-document-studio.spec.ts` e `electron-document-explorer.spec.ts`.
- [x] Versão 1.5.0, instalador, SHA-256, auditoria do asar e smoke test nativo (ver `TEST_RESULTS.md`).
- [x] Melhorias incorporadas a pedido do usuário: busca pelo conteúdo (FTS5, migração `0014`), miniaturas persistidas, sugestão de pasta por hábito, memória de campos (sem CPF/CNPJ/RG/datas), desfazer em vários níveis, mensagem duplicada corrigida, versão no rodapé corrigida, novo padrão visual e comparação automática de telas (`explorer-content-and-memory.test.ts`, `electron-visual-regression.spec.ts`).
- [x] Memória de campos isolada por cliente + processo (correção pré-congelamento) e verificação de backup/restauração da `0014`, RBAC, bloqueio de sessão e criptografia.
- [x] Após a aprovação do usuário: merge na `main`, tag `v1.5.0`, push sem force e GitHub Release privada com instalador e `SHA256SUMS.txt`.

## Operação de release definitiva — Fase 00

- [x] Registrar o estado inicial do Git, as referências e a edição local do README.
- [x] Isolar o trabalho em `codex/definitive-release` e verificar o ponto de recuperação por SHA-256 e `git bundle verify`.
- [x] Registrar o fonte ignorado e os artefatos preservados no [tracker da auditoria](docs/definitive-release/MASTER_AUDIT_TRACKER.md).
- [x] Comparar a tag e os quatro commits e classificar as alegações dos relatórios. [Evidência da Fase 01](docs/definitive-release/PREVIOUS_AUDIT_VERIFICATION.md)
- [ ] Após aprovação da Fase 01, inventariar implementação, superfícies e funcionalidades na Fase 02.

---

## FASE 0 — Planejamento (Concluída)
- [x] `F0-01` Inspecionar ambiente local (Windows 11 x64, Node v26.12.1, npm 11.20.0, Git, VS 2022 Build Tools).
- [x] `F0-02` Consolidar decisões arquiteturais e bibliotecas justificadas (`DECISIONS.md`).
- [x] `F0-03` Especificar arquitetura de processos, IPC e trabalhadores (`ARCHITECTURE.md`).
- [x] `F0-04` Modelar banco relacional completo com 50+ tabelas (`DATABASE_SCHEMA.md`).
- [x] `F0-05` Definir identidade visual, tokens de tema e atalhos (`DESIGN_SYSTEM.md`).
- [x] `F0-06` Redigir plano de segurança, LGPD, testes, instalação e guia (`SECURITY.md`, `PRIVACY.md`, `TEST_PLAN.md`, `INSTALLATION.md`, `USER_GUIDE.md`).
- [x] `F0-07` Criar todos os 18 arquivos de memória persistente e `.gitignore`.

---

## FASE 1 — Fundação (Concluída em 30/11/2026)
- [x] `F1-01` Inicializar projeto `electron-vite` + React 19 + TypeScript 5.9 strict (`strict: true`, `noUncheckedIndexedAccess: true`), ESLint 10, Prettier e estrutura `src/*`. *Evidência: `npm run typecheck` e `npm run lint` com 0 erros; `npm run build` gerando `out/`.*
- [x] `F1-02` Configurar Tailwind CSS v4, componentes base estilo shadcn/ui, Lucide Icons, `@fontsource/inter` offline e tokens de tema (Claro, Escuro, Automático Windows). *Evidência: assets `inter-*.woff2` empacotados em `out/renderer/assets/`.*
- [x] `F1-03` Configurar SQLite criptografado (`better-sqlite3-multiple-ciphers` recompilado para Electron 45) + Drizzle ORM + schema inicial + runner de migrations com backup pré-migração. *Evidência: `tests/integration/database-and-auth.test.ts` (2/2 passaram).*
- [x] `F1-04` Implementar camada de segurança inicial (`scrypt`, DEK/KEK `AES-256-GCM`, `safeStorage` DPAPI opcional, Kit de Recuperação Offline, `PathGuard`, `RBAC`). *Evidência: `tests/unit/crypto.test.ts`, `pathGuard.test.ts` e `rbac.test.ts` (8/8 passaram).*
- [x] `F1-05` Configurar BrowserWindow com `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, CSP rígida e roteador IPC tipado com validação Zod + sessão + RBAC. *Evidência: `tests/integration/ipc-security.test.ts` passou.*
- [x] `F1-06` Implementar login/desbloqueio local, recuperação via Kit Offline, bloqueio manual (`Ctrl+L`) e bloqueio automático por inatividade limpando DEK da memória. *Evidência: `AuthService` + `SessionManager` testados em integração.*
- [x] `F1-07` Construir Shell Principal da UI: Sidebar recolhível em 5 grupos/24 módulos, Topbar com Breadcrumbs, Paleta `Ctrl+K`, Abas, Barra de Status real, Configurações completas e visualizações honestas para módulos futuros. *Evidência: `AppShell.tsx`, `SettingsPage.tsx`, `FoundationHome.tsx`.*
- [x] `F1-08` Construir Assistente de Configuração Inicial (Onboarding em 3 etapas): advogado/OAB, escritório, logotipo, áreas iniciais, diretórios seguros (alerta contra OneDrive), senha mestre e Kit de Recuperação. *Evidência: `OnboardingWizard.tsx` + fluxo testado de ponta a ponta no backend.*
- [x] `F1-09` Implementar `audit_logs` encadeado (`prev_hash` -> `entry_hash`) com sanitização de PII e verificação de integridade. *Evidência: teste de detecção de adulteração em `database-and-auth.test.ts`.*

---

## FASE 2 — Gestão Jurídica Básica (Concluída em 30/11/2026)
- [x] `F2-01` CRUD de `legal_areas` com seed das 10 áreas brasileiras padrão (Previdenciário, Consumidor, Família, Cível, Trabalhista, Criminal, Administrativo, Tributário, Empresarial, Militar). *Evidência: `src/database/seed.ts` + `SettingsPage.tsx`.*
- [x] `F2-02` Módulo Clientes (`clients`, `client_contacts`): máscaras brasileiras, validação matemática de CPF/CNPJ, detecção de duplicidade e busca de conflito de interesses. *Evidência: `src/core/validators.ts`, `src/modules/clientsService.ts`, `ClientsPage.tsx`.*
- [x] `F2-03` Página individual do Cliente com abas (Visão geral, Dados pessoais, Casos, Processos, Pendências, Histórico e abas das Fases 3–7 sinalizadas). *Evidência: `ClientDetailView.tsx`.*
- [x] `F2-04` Módulo Casos Jurídicos (`legal_cases`, `case_parties`) desacoplado de Clientes e Processos com criação automática opcional de cartão Kanban. *Evidência: `casesService.ts`, `CasesPage.tsx`.*
- [x] `F2-05` Módulo Processos Judiciais e Administrativos (`processes`, `process_movements`) com validação de formato CNJ e registro manual de protocolo e movimentações. *Evidência: `processesService.ts`, `ProcessesPage.tsx`.*
- [x] `F2-06` Módulo Quadros Kanban estilo Trello (`boards`, `board_columns`, `cards`, `labels`, `card_comments`) com `@dnd-kit`, 17 colunas jurídicas padrão e alternância Kanban / Tabela / Lista / Calendário. *Evidência: `kanbanService.ts`, `KanbanPage.tsx`, `CardDetailModal.tsx`.*
- [x] `F2-07` Módulo Tarefas (`tasks`, `task_checklists`) e integração com cartões/casos. *Evidência: `tasksService.ts`, `TasksPage.tsx`.*
- [x] `F2-08` Dashboard Executivo (widgets configuráveis com dados reais do SQLite) e página **Meu Dia**. *Evidência: `dashboardService.ts`, `DashboardPage.tsx`, `MyDayPage.tsx`.*
- [x] `F2-09` Testes unitários e de integração da Fase 2 com dados sintéticos (Antônio Duailibe & Vanessa Lima). *Evidência: `brazilianValidators.test.ts` (3/3) e `legal-management.test.ts` (1/1) passando.*

---

## FASE 3 — Documentos Inteligentes (MVP — Prioridade Máxima)
- [x] `F3-01` Cofre Imutável (`VaultService`) com armazenamento por UUID/SHA-256 cifrado, preservação de originais e Lixeira recuperável. *(Evidência: `src/services/vaultService.ts`, `src/renderer/src/features/vault/VaultPage.tsx`, `documents-triage-pdf.test.ts`)*
- [x] `F3-02` Central de Importação (drag-and-drop Windows, múltiplos arquivos, pastas e pasta monitorada opcional) com máquina de estados recuperável. *(Evidência: `src/renderer/src/features/inbox/InboxPage.tsx`, `src/services/watchedFolderService.ts`, `TriageService.recoverInterruptedBatches`)*
- [x] `F3-03` Worker OCR (`UtilityProcess` + `tesseract.js` + `por.traineddata`) e extração de texto para PDF pesquisável, DOCX (`mammoth`) e TXT. *(Evidência: `src/workers/ocr.worker.ts`, `src/services/ocrService.ts`, `src/services/ocrRunner.ts`, `@tesseract.js-data/por`)*
- [x] `F3-04` Motor de Classificação e Extração (`core/triage`): 30 tipos documentais, detecção de múltiplos titulares/CPFs, confiança e proteção contra auto-vínculo arriscado. *(Evidência: `src/core/triage/documentTypes.ts`, `src/core/triage/classifier.ts`, `triageClassifier.test.ts`)*
- [x] `F3-05` Fila Visual de Revisão Humana (`review_queue`): pré-visualização lado a lado, origem das extrações, duplicatas, aprovação em lote e reprocessamento. *(Evidência: `src/modules/triageService.ts`, `src/renderer/src/features/triage/TriagePage.tsx`, `PdfViewer.tsx`)*
- [x] `F3-06` Organização Automática (`Área -> Cliente -> Caso -> 01..10`), padronização de nomes e Exportador para pastas reais do Windows (`Abrir no Explorador`). *(Evidência: `src/modules/documentsService.ts`, `DocumentsPage.tsx`, `ClientDetailView.tsx`, `IPC SYSTEM_OPEN_FOLDER`)*
- [x] `F3-07` Checklists Inteligentes editáveis (19 modelos iniciais), atualização automática pós-aprovação, `%` de completude e gerador de mensagem de documentos faltantes. *(Evidência: `src/database/seed.ts`, `src/modules/checklistsService.ts`, `documents-triage-pdf.test.ts`)*
- [x] `F3-08` Central de Manipulação de PDF (`pdfjs-dist` + `pdf-lib`): visualizar, unir, dividir, extrair, reordenar, girar, imagens->PDF, comprimir, numerar, capa, índice, marcadores, PDF pesquisável, verificação de assinatura digital e tarja definitiva verificada. *(Evidência: `src/services/pdfService.ts`, `PdfViewer.tsx`, `documents-triage-pdf.test.ts`)*
- [x] `F3-09` Montador de Dossiês drag-and-drop (presets + divisão por tamanho máximo em MB + pacote ZIP seguro). *(Evidência: `PdfService.buildDossier`, `PdfService.createZipPackage` via `yazl`, `DocumentsPage.tsx`)*
- [x] `F3-10` Testes completos da Fase 3 (incluindo documentos corrompidos, múltiplos titulares, assinados e recuperação de lote interrompido). *(Evidência: `tests/unit/triageClassifier.test.ts` + `tests/integration/documents-triage-pdf.test.ts`, 9/9 arquivos e 21/21 testes passando)*

---

## FASE 4 — Agenda, Prazos e Notificações (MVP)
- [x] `F4-01` Motor puro de cálculo de prazos (`cpc_dias_uteis`, `penal_dias_corridos`, `clt_dias_uteis`, `administrativo_corridos`, `horas`, `data_fixa`, `personalizado`) + memória de cálculo dia a dia. *(Evidência: `src/core/deadlines/calculator.ts`, `tests/unit/deadlineCalculator.test.ts`)*
- [x] `F4-02` Gestão de Calendários Forenses (`court_calendars`, `holidays`) com feriados nacionais base, estaduais/municipais/forenses editáveis, recessos e suspensões. *(Evidência: `src/database/seed.ts` 2025-2027 + Recesso Art. 220 CPC, `DeadlinesService`, `DeadlinesPage.tsx`)*
- [x] `F4-03` Central de Prazos com confirmação humana obrigatória, flag `preliminar` quando calendário não verificado e vínculo com comprovante de cumprimento. *(Evidência: `src/modules/deadlinesService.ts`, `DeadlinesPage.tsx`, `agenda-deadlines-notifications.test.ts`)*
- [x] `F4-04` Módulo Agenda (mensal, semanal, diária, lista, linha do tempo) e Audiências. *(Evidência: `src/modules/agendaService.ts`, `AgendaPage.tsx`, `HearingsPage.tsx`)*
- [x] `F4-05` Sistema de Notificações Nativas Windows, Bandeja do Sistema (`Tray`), inicialização opcional com Windows, alertas persistentes, adiamento e recuperação pós-reinício. *(Evidência: `src/services/notificationService.ts`, `src/main/trayManager.ts`, `src/main/index.ts`, `AppShell.tsx`, `SettingsPage.tsx`)*
- [x] `F4-06` Testes de prazos (finais de semana, virada de ano, feriados, recesso forense, suspensões) e notificações. *(Evidência: `tests/unit/deadlineCalculator.test.ts` + `tests/integration/agenda-deadlines-notifications.test.ts`, 11/11 arquivos e 27/27 testes passando)*

---

## FASE 5 — Segurança Operacional e Validação MVP
- [x] `F5-01` Serviço de Backup criptografado completo (SQLite consistente via `.backup`/checkpoint + cofre + configs + manifesto SHA-256). *(Evidência: `src/services/backupService.ts`, migration `0005`, `BackupPage.tsx`)*
- [x] `F5-02` Assistente de Restauração com validação prévia (dry-run), proteção contra corrupção e recuperação via Kit Offline. *(Evidência: `BackupService.validateBackupDryRun`, `BackupService.restoreBackupToDirectory`, `BackupPage.tsx`, `mvp-integrated-scenario.test.ts`)*
- [x] `F5-03` Reforço RBAC em todos os handlers IPC + verificação de integridade do `audit_logs` + verificação de vulnerabilidades (`npm audit`). *(Evidência: `tests/integration/rbac-and-audit-hardening.test.ts`, `npm audit --omit=dev` com 0 vulnerabilidades)*
- [x] `F5-04` Execução completa do Cenário Integrado E2E (Antônio Duailibe & Vanessa Lima — Seção 42). *(Evidência: `tests/integration/mvp-integrated-scenario.test.ts` + Playwright Electron E2E `tests/e2e/electron-mvp-persistence.spec.ts`)*

---

## FASE 6 — Produtividade Jurídica (Pós-MVP)
- [x] `F6-01` Módulo Atendimento ao Cliente + gravação/transcrição de áudio estritamente opt-in com registro de consentimento. *(Evidência: `AppointmentsService`, `AppointmentsPage.tsx`, sincronização automática com `calendar_events` e `VaultService`)*
- [x] `F6-02` Gerador de Documentos Jurídicos (14 modelos iniciais editáveis + importação DOCX com `docxtemplater` + sinalização de campos faltantes + exportação DOCX/PDF). *(Evidência: `seed.ts` `tpl-sys-01..14`, `src/core/templates/engine.ts`, `TemplatesService`, `PetitionsPage.tsx`)*
- [x] `F6-03` Biblioteca de Petições com trechos reutilizáveis, versionamento e verificador de consistência. *(Evidência: 4 snippets `snip-sys-01..04`, `checkDocumentConsistency`, `generated_documents` + `document_versions`)*
- [x] `F6-04` Busca Global `Ctrl+K` com `global_search_fts` (FTS5) respeitando bloqueio do cofre e permissões. *(Evidência: migration `0006` `global_search_fts` `unicode61 remove_diacritics 2`, `SearchService` com filtro RBAC, `AppShell.tsx`)*
- [x] `F6-05` Módulo Comunicação (modelos preenchidos, abertura preparada WhatsApp sem automação clandestina, registro no histórico). *(Evidência: `CommunicationsService`, `CommunicationPage.tsx`, URLs `https://wa.me/...` e `mailto:` validadas via `SYSTEM_OPEN_EXTERNAL_URL`)*
- [x] `F6-06` Assistente de Importação JSON/CSV do Trello (prévia, deduplicação, undo) e importação de clientes CSV/XLSX (`xlsxLite` sobre `pizzip`). *(Evidência: `trelloParser.ts`, `xlsxLite.ts`, `ImportersService`, `ImportsSettingsPanel.tsx`, `legal-productivity-fts-importers.test.ts`)*

---

## FASE 7 — Financeiro e Automações (Pós-MVP)
- [x] `F7-01` Módulo Financeiro em centavos inteiros (`fee_contracts`, `installments`, `payments`, `financial_entries`) com separação `office` vs `client_funds`. *(Evidência: migration `0007`, `src/core/finance/calculations.ts`, `FinanceService`, `FinancePage.tsx`)*
- [x] `F7-02` Recibos, Fluxo de Caixa, Contas a Receber, Rentabilidade por área e exportação CSV/XLSX (`xlsxLite`). *(Evidência: `FinanceService.recordPayment` gerando Recibo PDF cifrado no Cofre, `FinanceService.getSummary`, `exportLedger`, `DashboardPage.tsx`)*
- [x] `F7-03` Relatórios gerenciais exportáveis em PDF, CSV e XLSX com filtros por período/área/cliente/status. *(Evidência: `ReportsService`, `ReportsPage.tsx`, `finance-reports-automations.test.ts`)*
- [x] `F7-04` Motor de Automações (`automations`, `automation_runs`) com idempotência, logs e modo de teste (sem disparar ações externas automáticas). *(Evidência: `src/core/automations/engine.ts`, `AutomationsService`, `seed.ts` `auto-sys-01..03`, `AutomationsPage.tsx`)*

---

## FASE 8 — Inteligência Artificial Avançada (Pós-MVP)
- [x] `F8-01` Camada agnóstica de IA (`OllamaAdapter`, `GeminiAdapter`, `OpenAiAdapter`, `AnthropicAdapter`) com chaves em `safeStorage` e desabilitação total garantida. *(Evidência: `src/integrations/ai/adapters.ts`, `AiAssistantService` com `dpapi` + AES-256-GCM, migration `0008` `integrations`)*
- [x] `F8-02` Recuperação local (RAG) sobre documentos autorizados do caso com citação explícita de arquivo e página. *(Evidência: `src/core/ai/rag.ts`, isolamento por `document_links`, `AiAssistantPage.tsx`)*
- [x] `F8-03` Fluxos assistidos (resumos, cronologias, contradições, roteiros de audiência, revisão de peças) distinguindo fatos, alegações e inferências. *(Evidência: `buildLegalSystemPrompt`, `ai_requests`, `AiAssistantService.runAnalysis`)*
- [x] `F8-04` Proteção contra Prompt Injection e bateria de testes adversariais com documentos maliciosos sintéticos. *(Evidência: `src/core/ai/promptInjection.ts`, `phase8AiSecurity.test.ts`, `ai-rag-and-injection-defense.test.ts`)*

---

## FASE 9 — Auditoria Final e Entrega
- [x] `F9-01` Auditoria independente de arquitetura, código, permissões e LGPD. *(Evidência: `upgrade-and-packaging-audit.test.ts`, `rbac-and-audit-hardening.test.ts`, 0 eval/XSS, 24 módulos `isReady: true`, `npm audit --omit=dev` 0 vulnerabilidades)*
- [x] `F9-02` Bateria completa dos testes finais + otimização de desempenho. *(Evidência: `manualChunks` no `electron.vite.config.ts` reduzindo entrypoint para `232.09 kB`; 20/20 arquivos / 44/44 testes Vitest + Playwright E2E aprovados)*
- [x] `F9-03` Geração e validação do Instalador Windows NSIS x64 (`Electron Builder`), atualização preservando dados e desinstalação segura. *(Evidência: `electron-builder.yml`, `resources/icons/jurisflow.ico`, `release/JurisFlow-Setup-1.0.0-x64.exe` gerado com `deleteAppDataOnUninstall: false`, Teste #27 upgrade v0.5 -> v1.0.0)*
- [x] `F9-04` Finalização do `USER_GUIDE.md` e `INSTALLATION.md` com procedimentos validados. *(Evidência: [USER_GUIDE.md](./USER_GUIDE.md) e [INSTALLATION.md](./INSTALLATION.md) atualizados para `v1.0.0`)*
