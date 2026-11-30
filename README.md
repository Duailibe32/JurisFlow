# JurisFlow — Intelligent Legal Workspace

> **Seu escritório. Seus processos. Tudo sob controle.**

Aplicação desktop profissional para **Windows 10 e Windows 11 (64 bits)** voltada à gestão jurídica de escritórios brasileiros, combinando organização visual de fluxos (estilo Kanban), triagem inteligente de documentos com OCR local, manipulação de PDFs, controle de prazos processuais multi-regime, agenda, notificações nativas, segurança criptográfica e backup validado.

---

## Status Atual do Projeto

- **Fase Atual:** Fase 4 — Agenda, Prazos e Notificações (concluída)
- **Versão Atual:** `0.4.0-phase4`
- **Próximo Marco:** Aprovação para iniciar a **Fase 5 — Segurança Operacional & Validação MVP**

> [!IMPORTANT]
> A **Fase 4 (Agenda, Prazos e Notificações)** está concluída e validada (`typecheck`, `lint`, `vitest` com 27/27 testes passando, `electron-vite build` e `npm audit --omit=dev`). Já estão operacionais: Motor de Cálculo de Prazos Multi-Regime (`cpc_dias_uteis`, `penal_dias_corridos`, `clt_dias_uteis`, `administrativo_corridos`, `horas`, `data_fixa`, `personalizado`) com memória dia a dia e confirmação humana obrigatória, Calendário Nacional + Recesso Art. 220 CPC, Audiências, Agenda Unificada (5 visualizações), Notificações Nativas Windows, Bandeja do Sistema (`Tray`), adiamento e recuperação pós-reinício. O Backup/Restauração completa e o Cenário Integrado E2E serão validados na **Fase 5**.

---

## Princípios Inegociáveis

1. **Windows Desktop Real & Local-First:** funciona offline para todas as funções essenciais, sem dependência de assinatura mensal ou nuvem obrigatória.
2. **Privacidade e Segurança desde a Concepção:** zero envio automático de documentos para serviços externos; criptografia local; preservação integral dos arquivos originais; proibição de sobrescrita silenciosa.
3. **Rigor Jurídico e Controle Humano:** sem criação de dados fictícios de clientes em produção, sem invenção de jurisprudência, sem protocolo automático de petições e com confirmação humana obrigatória em associações documentais ambíguas e cálculos de prazos.
4. **Interface 100% em Português Brasileiro:** terminologia jurídica nacional (OAB, CPF/CNPJ, CNJ, CPC, CLT, CPP, Processo Administrativo).
5. **Transparência Funcional:** nenhum recurso simulado será apresentado como concluído; todo botão exposto na interface final executa comportamento real.

---

## Stack Tecnológica Consolidada

| Camada | Tecnologia Principal | Observação Técnica |
| :--- | :--- | :--- |
| Desktop Runtime | Electron (Windows x64) | `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false` |
| Build & Bundler | `electron-vite` + Vite | HMR e build isolados para Main, Preload e Renderer |
| Frontend UI | React + TypeScript (`strict: true`) | Tailwind CSS, shadcn/ui (Radix), Lucide Icons, `@fontsource/inter` |
| Estado & Formulários | Zustand + TanStack Query + React Hook Form + Zod | Validação estrita compartilhada |
| Interações & Kanban | `@dnd-kit/*` | Drag-and-drop acessível por teclado e mouse |
| Banco de Dados | SQLite + Drizzle ORM | `better-sqlite3-multiple-ciphers` (SQLCipher + FTS5); plano B documentado |
| Processamento PDF | `pdfjs-dist` + `pdf-lib` + `@pdf-lib/fontkit` | Visualização local, união, divisão, numeração, índice e tarjas definitivas |
| OCR Local | `tesseract.js` em `UtilityProcess` | Modelo `por.traineddata` embarcado offline |
| Documentos & Planilhas | `mammoth`, `docxtemplater`, `pizzip`, `exceljs` | Extração e geração DOCX + exportação XLSX/CSV |
| Empacotamento & Backup | Electron Builder (NSIS x64), `archiver`, `yauzl` | Instalador Windows com preservação de dados; ZIP seguro |
| Qualidade & Testes | Vitest, Playwright, ESLint 9, Prettier | Testes unitários, integração SQLite real e E2E Electron |
| IA (Fase 8 — Opcional) | Camada agnóstica (Ollama, Gemini, OpenAI, Claude) | 100% opt-in e desabilitável |

---

## Estrutura Prevista do Repositório

```text
JurisFlow/
├── src/
│   ├── main/          # Processo principal Electron, IPC, Tray, Notificações, Janelas
│   ├── preload/       # contextBridge tipado e whitelisted
│   ├── renderer/      # Interface React (módulos, componentes, design system)
│   ├── shared/        # Contratos IPC, schemas Zod, tipos e utilitários puros
│   ├── core/          # Regras de domínio jurídico (prazos, conflitos, triagem)
│   ├── modules/       # Casos de uso por módulo de negócio
│   ├── database/      # Drizzle schema, migrations, conexões e repositórios
│   ├── services/      # Serviços de aplicação (PDF, cofre, backup, exportação)
│   ├── security/      # Criptografia, scrypt, DPAPI, RBAC, auditoria encadeada
│   ├── workers/       # UtilityProcess workers (OCR, PDF pesado, hash, backup)
│   ├── integrations/  # Adaptadores opcionais futuros (IA, calendários, tribunais)
│   └── automations/   # Motor de gatilhos, condições e ações (Fase 7)
├── tests/             # Testes unitários, integração e E2E (dados 100% sintéticos)
├── resources/         # Ícones, tessdata (por.traineddata), modelos iniciais
└── docs/              # Materiais complementares e diagramas
```

---

## Índice da Memória Persistente do Projeto

| Documento | Finalidade |
| :--- | :--- |
| [AGENTS.md](./AGENTS.md) | Papéis da equipe multidisciplinar, regras de execução e protocolo de memória |
| [PROJECT_CONTEXT.md](./PROJECT_CONTEXT.md) | Origem do projeto, dores reais do usuário, referências conceituais e ambiente local |
| [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) | Especificação funcional completa, MVP v1.0, critérios de aceitação e cenário integrado |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Arquitetura de processos Electron, IPC, workers, cofre documental e subsistemas |
| [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) | Modelagem relacional completa (50+ tabelas), FKs, índices, FTS5 e migrations |
| [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) | Identidade visual, tokens de tema claro/escuro, navegação e acessibilidade |
| [ROADMAP.md](./ROADMAP.md) | Fases 0 a 9, dependências, entregas e definição de pronto |
| [TASKS.md](./TASKS.md) | Backlog detalhado em tarefas pequenas e verificáveis |
| [DECISIONS.md](./DECISIONS.md) | Registro de Decisões Arquiteturais (ADR-001 a ADR-012) |
| [SECURITY.md](./SECURITY.md) | Modelo de ameaças, criptografia, hardening Electron, RBAC e auditoria |
| [PRIVACY.md](./PRIVACY.md) | Diretrizes LGPD/ANPD, minimização, retenção e controle de saída de dados |
| [TEST_PLAN.md](./TEST_PLAN.md) | Estratégia de testes, matriz dos 28 testes obrigatórios e cenário Antônio & Vanessa |
| [TEST_RESULTS.md](./TEST_RESULTS.md) | Registro factual dos comandos e testes executados por fase |
| [KNOWN_ISSUES.md](./KNOWN_ISSUES.md) | Limitações conhecidas, riscos técnicos e mitigadores |
| [INSTALLATION.md](./INSTALLATION.md) | Especificação de empacotamento Windows (NSIS), diretórios e assinatura futura |
| [USER_GUIDE.md](./USER_GUIDE.md) | Manual inicial do advogado em português brasileiro |
| [CHANGELOG.md](./CHANGELOG.md) | Histórico de alterações por fase e versão |
