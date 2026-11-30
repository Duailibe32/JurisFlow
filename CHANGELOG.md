# CHANGELOG.md — Histórico de Alterações do JurisFlow

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

---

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
