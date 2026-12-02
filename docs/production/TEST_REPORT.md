# TEST_REPORT.md — Relatório Consolidado de Testes e QA (`v1.2.0`)

Todos os resultados abaixo correspondem a execuções reais realizadas **após a última modificação de código e empacotamento da versão `v1.2.0`**.

## 1. Resumo Executivo de Execução

| Tipo de Verificação | Comando | Resultado | Cobertura / Evidência |
| :--- | :--- | :--- | :--- |
| TypeScript (`strict` + `noUncheckedIndexedAccess`) | `npm run typecheck` | Exit `0` | Main, Preload, Core, Database, Security e Renderer (0 erros) |
| Análise Estática & Regras React | `npm run lint` | Exit `0` | ESLint em todo o repositório (0 erros, 0 warnings) |
| Suíte Unitária & Integração SQLCipher | `npm run test` | Exit `0` (**9,56s**) | **38/38 arquivos aprovados, 87/87 testes aprovados** |
| E2E Electron Real (Playwright) | `npm run test:e2e` | Exit `0` (**6,1s**) | `electron-mvp-persistence.spec.ts` (**1/1 aprovado** em `5,7s`) |
| Auditoria de Dependências (Produção) | `npm audit --omit=dev` | Exit `0` | **0 vulnerabilidades conhecidas** (24 deps diretas prod) |
| Build Produção (`electron-vite`) | `npm run build` | Exit `0` (`0,83s`–`1,39s`) | `main`, `preload` e `renderer` com meta CSP validada |
| Empacotamento Windows (`electron-builder`) | `npm run dist:win` | Exit `0` | `JurisFlow-Setup-1.2.0-x64.exe` e `win-unpacked/JurisFlow.exe` |

## 2. Destaques de Cobertura da Versão `v1.2.0`

- **Novo bloco `tests/integration/security-hardening-and-stress.test.ts`:**
  1. Bloqueio por força bruta (`loginWithPassword` e `recoverWithOfflineKey`), isolamento DPAPI multiusuário, redação de caminhos quando bloqueado e troca de senha por usuário não-admin (`secretary`).
  2. Neutralização de CSV/XLSX formula injection (`=`, `+`, `-`, `@`, `\t`), preservação de negativos válidos (`-150.25`), bloqueio de caminhos UNC / extensões executáveis / pasta interna do cofre via `assertSafeExportPath`, sanitização de CNPJ e tokens em `audit_logs`/`DiagnosticLogger`, e cifragem `enc:v1:` de `customApiKey` do DataJud.
  3. Teste de estresse em SQLCipher real com **1.000 clientes, 1.000 casos, 1.000 tarefas e 1.000 prazos** (4.000+ registros ativos), validando latência, FTS5, `PRAGMA integrity_check` (`ok`), verificação da cadeia SHA-256 (`2.002` registros em `audit_logs`) e ciclo completo de backup/restauração.
- **Auditoria de Upgrade e Empacotamento (`upgrade-and-packaging-audit.test.ts`):**
  - Preservação de clientes e cofre ao migrar da base `0001..0005` até `0006..0010` com backup automático pré-migração.
  - Varredura estática proibindo qualquer resquício de `demoModeService`, `DEMO_LOAD` ou `demo_mode_manifest` em `src/`.
- **Política de Dados em Testes:** 100% dos nomes, CPFs/CNPJs e processos utilizados nos testes automatizados são inteiramente fictícios e sintéticos.
