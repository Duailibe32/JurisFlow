# TEST_RESULTS.md — Registro Factual de Verificações e Testes

## Monitoramento de intimações, checagem diária e audiência sugerida (`main`, 1.6.0-beta, 02/12/2026)

| Verificação | Comando / Alvo | Resultado observado |
| :--- | :--- | :--- |
| TypeScript | `npm run typecheck` | Exit code `0`. |
| ESLint | `npm run lint` | Exit code `0`, depois de remover um import não usado no teste novo. |
| Unitários + Integração | `npm test` | **53/53 arquivos**, **159/159 testes** aprovados. Depois disso, um teste foi acrescentado ao extrator: `hearingExtractor.test.ts` **7/7**. |
| Build | `npm run build` | Exit code `0`. |
| E2E Electron | `npm run test:e2e` | **8/8 aprovados** (51,5 s), incluindo o novo `electron-intimations.spec.ts`. |
| Dependências de produção | `npm audit --omit=dev` | **0 vulnerabilities** (nenhum pacote novo). |
| Empacotamento Windows NSIS x64 | `npm run dist:win` (03/12/2026, commit `f1beb56`) | Exit code `0` (182 s). `release/v1.6.0-beta/JurisFlow-Setup-1.6.0-beta-x64.exe` (`195.333.325` bytes), SHA-256 `C617B9CA57BD397C11B44C2BA67C3E9C31782869A8AF32C2C0088671D0CE07DC`; `JurisFlow.exe` versão `1.6.0.0`, SHA-256 `F6E28052…39653ED4`. Sem assinatura Authenticode. O passo `branding:generate` regerou `header.bmp`, `sidebar.bmp` e `hero-banner.png` com diferenças mínimas de pixels; as versões empacotadas foram commitadas. Não foi instalado em máquina limpa. |
| Extrator com intimação real — processo do TJPI informado pelo usuário | `queryDjenByCnj` + `extractHearingFromText` | Extraiu audiência UNA em 23/11/2026, às 12:00, presencial, marcada como já passada. Na 1ª versão, a modalidade saiu "híbrida" porque o texto oferece a opção semipresencial "caso haja interesse"; a regra foi corrigida e coberta por um teste sintético. Nada do texto real foi gravado. |

### Observações honestamente registradas
- Na primeira execução, o E2E falhou porque o `Badge` descartava o `data-testid`. O componente foi corrigido.
- A consulta por OAB foi testada com `fetch` simulado, porque a OAB real do usuário não foi informada. O E2E não liga o monitoramento, para não acessar a internet.
- A checagem diária automática foi testada no serviço, com relógio controlado. A espera real de 24 h no app aberto não foi observada.


Execução sequencial sobre o código final (após calculadoras, DJEN e visualizador):

| Verificação | Comando / Alvo | Resultado observado |
| :--- | :--- | :--- |
| TypeScript | `npm run typecheck` | Exit code `0`. |
| ESLint | `npm run lint` | Exit code `0`. |
| Unitários + Integração | `npm test` | **51/51 arquivos**, **151/151 testes** aprovados. |
| Build | `npm run build` | Exit code `0`. |
| E2E Electron | `npm run test:e2e` | **7/7 aprovados** (50,1 s), incluindo `electron-calculators.spec.ts` e o zoom com Ctrl + roda no Explorador. |
| Dependências de produção | `npm audit --omit=dev` | **0 vulnerabilities** (nenhum pacote novo). |
| Conferência dos índices embutidos | Acumulados anuais comparados com os divulgados | IPCA 2023 4,62%; INPC 2023 3,71%; IGP-M 2023 −3,18%; INPC 2024 4,77%; INPC 2025 3,90%; reajuste pro rata 2025 conferido com a Portaria (4,77 / 4,17 / 3,34 / 3,14). |
| DataJud real — processo do TJPI informado pelo usuário | Cliente do app (`queryDatajudByCnj`) e `curl` com a chave pública | Cliente do app: 3 tentativas sem resposta em 20 s cada. `curl`: HTTP **429** em 5 de 6 tentativas e TJMA também com 429; a 6ª teve HTTP 200 após **51 s**, com **0 registros**. Dígito verificador conferido (70). Só o número CNJ foi enviado, a pedido do usuário. |
| DJEN real — mesmo processo | `queryDjenByCnj` (cliente novo do app) | HTTP 200 em ~1–4,6 s: **1 intimação** (TJPI, 09/10/2026, juizado especial cível), sugestão de prazo marcada e link `.jus.br` aceito. Nenhum dado real foi gravado no repositório nem nos testes. |

### Observações honestamente registradas
- Na primeira execução, o E2E falhou: a confirmação "Cálculo salvo" sumia porque o painel era recriado. Foi corrigido e o E2E passou em seguida.
- A atualização real dos índices pela internet foi testada com `fetch` simulado. O E2E abre e cancela o diálogo, sem acessar a rede.
- A exportação para arquivo pelo diálogo nativo do Windows não é exercida no E2E. PDF, XLSX e CSV são cobertos pelo teste de integração.
- Na primeira execução da suíte do DJEN, um teste falhou por erro de digitação no próprio arquivo de teste (quebra de linha literal). Corrigido.
- O sumário do visualizador foi testado com um documento simulado. O E2E não usa PDF com marcadores, porque o gerador sintético não cria marcadores.
- Não foram executados nesta versão: instalador e instalação em máquina limpa.

## Correções pós-1.5.0 — exclusão de processo, DataJud, timbrado do Word e seleção múltipla (`main`, não publicado, 02/12/2026)

| Verificação | Comando / Alvo | Resultado observado |
| :--- | :--- | :--- |
| TypeScript | `npm run typecheck` | Exit code `0`. |
| ESLint | `npm run lint` | Exit code `0`. |
| Unitários + Integração | `npm test` | **45/45 arquivos**, **118/118 testes** aprovados. |
| Build | `npm run build` | Exit code `0`. |
| E2E Electron | `npm run test:e2e` | **6/6 aprovados** (1,2 min), incluindo o novo `electron-process-delete.spec.ts` e as caixas de seleção no Explorador. |
| Dependências de produção | `npm audit --omit=dev` | **0 vulnerabilities** (nenhum pacote novo). |
| DataJud real (antes da correção) | `POST api_publica_trf1/_search` com processo de exemplo público e `match_all` no TJPI | HTTP **429** `es_rejected_execution_exception` após 19 s / 13,8 s: sobrecarga no servidor do CNJ, não erro de chave (401/403 não ocorreu). Nenhum número de cliente real foi enviado. |
| Bateria com os timbrados reais do usuário (fora do repositório; arquivos lidos de Downloads, saídas só no scratchpad da sessão) | Importar `.docx` e `.pdf`, gerar PDF e Word com texto sintético de 5 páginas, abrir os `.docx` no Microsoft Word (conversão para PDF) e inspecionar as páginas como imagem | **DOCX:** 3 imagens reconhecidas (cabeçalho 210,7×38,9 mm, marca d'água 79,6×75,5 mm centralizada, rodapé 209,7×12,9 mm), margem superior 45 mm; PDF e Word com o timbrado atrás do texto em todas as páginas e texto dentro das margens. **PDF:** margens medidas 45 mm (topo) e 19 mm (base); PDF correto; Word gerado com o aviso `LETTERHEAD_PDF_IN_WORD`. SHA-256 dos dois originais idênticos antes e depois. |

### Observações honestamente registradas
- A bateria com os timbrados reais não foi adicionada à suíte (dados reais não entram no repositório); a suíte cobre o mesmo fluxo com DOCX e PDF sintéticos.
- Não executados: instalador novo, instalação em máquina limpa e consulta DataJud real após a correção (o CNJ estava respondendo 429; a lógica de novas tentativas foi verificada com respostas simuladas).

## Versão `1.5.0` final congelada — instalador para conferência (`feature/document-studio`, commit `9d2b377`, 02/12/2026)

Execução sequencial sobre o código final (após a correção do isolamento da memória por cliente + processo):

| Verificação | Comando / Alvo | Resultado observado |
| :--- | :--- | :--- |
| TypeScript (`strict`, `noUncheckedIndexedAccess`) | `npm run typecheck` | Exit code `0`. |
| ESLint (TS + React 19 hooks) | `npm run lint` | Exit code `0`. |
| Unitários + Integração (Vitest) | `npm test` | **42/42 arquivos**, **109/109 testes** aprovados (inclui `explorer-content-and-memory.test.ts`: busca no conteúdo, miniaturas, sugestão por hábito e memória isolada por cliente + processo). |
| Build de Produção | `npm run build` | Exit code `0` (Main, Preload, Renderer). |
| E2E Electron (Playwright) | `npm run test:e2e` | **5/5 aprovados** em 35,3 s (Explorador, Studio, persistência MVP, modal de revisão e comparação automática de telas claro/escuro). |
| Verificação dirigida da `0014` (teste temporário, executado e removido para manter a suíte em 109) | onboarding real → importação de PDF sintético → busca, miniatura, pasta, memória → `.jfbackup` → restauração | `0014` aplicada; após a restauração: busca no conteúdo encontra o documento, miniatura idêntica, memória só no mesmo cliente + processo, item de pasta preservado, gatilhos FTS presentes, `integrity_check = ok`, cadeia de auditoria válida. Arquivo da verificação preservado fora do repositório (scratchpad da sessão). |
| Criptografia (mesma verificação) | bytes de `jurisflow.db`/`-wal`/`-shm` e do `.jfbackup` | Nenhum marcador sintético (texto, memória, PNG) em claro; cabeçalho não é `SQLite format 3`; chave errada não abre o banco. |
| RBAC e sessão (mesma verificação, opções idênticas às de `handlers.ts`) | `executeSecureHandler` | Perfil Financeiro: `FORBIDDEN` em busca, miniaturas e memória; Visualizador: busca permitida, memória `FORBIDDEN`; sessão bloqueada: `UNAUTHORIZED` nos 5 canais novos; miniatura não imagem: `VALIDATION_ERROR`. |
| Auditoria de dependências de produção | `npm audit --omit=dev` | **0 vulnerabilities** (nenhum pacote npm novo). |
| Processos bloqueando arquivos | `Get-Process` | Nenhum processo do JurisFlow em execução antes do empacotamento e após o smoke test. |
| Empacotamento Windows NSIS x64 | `npm run dist:win` | Exit code `0` (150 s), árvore de trabalho limpa; `release/v1.5.0/JurisFlow-Setup-1.5.0-x64.exe` (`195.261.848` bytes), SHA-256 `2b7505e79e586fbbf5ebed442100d48b2e46727a74777c613812f3bd32229dbd`; `.blockmap` `002bb795…3ede632`; `JurisFlow.exe` `0fcaa297…b2e66`. `SHA256SUMS.txt` regenerado e conferido de forma independente com `Get-FileHash`. Sem assinatura Authenticode. |
| Correspondência instalador × código | `app.asar` × `out/` do build do commit `9d2b377` | **42/42** arquivos JS/CSS/HTML idênticos (SHA-256); o `main` empacotado contém a migração `0014` e a chave `(client_id, process_id, token)`. |
| Inspeção `app.asar` | `@electron/asar` (`listPackage`) | `12.714` entradas, **0 suspeitas** (`.db`, `.jfbackup`, `.env`, `src/`, `tests/`, segredos). |
| Smoke test nativo no binário empacotado | `JurisFlow.exe` com `ELECTRON_RUN_AS_NODE=1` (Node `24.22.3`) | Exit `0`. SQLCipher: cabeçalho cifrado `true`, chave errada rejeitada `true`, ida e volta `"sintetico"`; `sharp` SVG → PNG `40×20` (`144` bytes). |
| Instaladores anteriores intactos | SHA-256 recalculado | `1.3.0` = `3d1c0323…9973374` e `1.4.0-rc.1` = `ca409742…10b390a2a3ace` (idênticos aos registrados). |

### Observações honestamente registradas
- Antes do congelamento, a memória de campos oferecia valores do escopo geral a clientes e compartilhava valores entre processos do mesmo cliente. Corrigido (escopo exato cliente + processo); a `0014` ainda não havia sido aplicada em nenhum banco real, então a alteração não exige migração adicional.
- Nenhum teste foi desativado ou afrouxado. Não executados: instalação/atualização em máquina limpa e conferência visual humana (pendentes com o usuário). Nada foi publicado: sem merge na `main`, tag, push ou Release.

## Candidato `1.4.0-rc.1` — Estúdio de Documentos e Identidade Visual (`feature/document-studio`, 02/12/2026)

| Verificação | Comando / Alvo | Resultado observado |
| :--- | :--- | :--- |
| TypeScript (`strict: true`, `noUncheckedIndexedAccess`) | `npm run typecheck` | Exit code `0` (`tsconfig.node.json` + `tsconfig.web.json`). |
| ESLint (TS + React 19 hooks) | `npm run lint` | Exit code `0` (`0` erros, `0` warnings). |
| Suíte Unitária e de Integração (Vitest) | `npm run test` (`node scripts/run-vitest.mjs run`) | **40/40 arquivos aprovados**, **97/97 testes aprovados** (93 anteriores + 4 novos em `document-studio.test.ts`; upgrade `0006..0012` verificado). |
| Build de Produção | `npm run build` | `electron-vite build` concluído com exit code `0` (Main, Preload, Renderer). |
| Teste E2E Electron | `npm run test:e2e` | **1/1 aprovado** (`electron-mvp-persistence.spec.ts`, `6.8s`). |
| Auditoria de Dependências de Produção | `npm audit --omit=dev` | **0 vulnerabilities** (nenhum pacote npm novo adicionado). |
| Empacotamento Windows NSIS x64 | `npm run dist:win` | Exit code `0`; `release/v1.4.0-rc.1/JurisFlow-Setup-1.4.0-rc.1-x64.exe` (`195.209.178` bytes), SHA-256 `ca409742421db7e769392d64a380af833d35a4993fc9fc8943d10b390a2a3ace`. |
| Inspeção `app.asar` | `@electron/asar` (`listPackage`) | `12.711` entradas, `0` arquivos suspeitos (`.db`, `.jfbackup`, `.env`, `src/`, `tests/`, `demoMode`). |
| Smoke Test Nativo no Binário Empacotado | `JurisFlow.exe` (`ELECTRON_RUN_AS_NODE=1`) | SQLCipher (`wrongKeyRejected: true`, `rightKeyOk: true`) e `sharp` SVG → PNG (`337` bytes, `pngMagicOk: true`). |
| Preservação `v1.3.0` | `release/v1.3.0/JurisFlow-Setup-1.3.0-x64.exe` | Preservado sem alterações (`195.139.199` bytes). |

> **Pendências para promoção de `1.4.0-rc.1` a estável:** homologação visual humana do Estúdio de Documentos e teste de instalação/atualização em máquina Windows limpa.

---

## Operação de release definitiva — Fase 01 (02/12/2026)

| Verificação | Resultado atual |
| --- | --- |
| `npm run typecheck` e `npm run lint` | Código de saída 0 em ambos. |
| `npm run build -- --outDir <diretório temporário>` | Código de saída 0 para Main, Preload e Renderer. O build usou o fonte ignorado presente no workspace. |
| Tipagem do renderer em snapshot de `ecfbfc8` por `git archive` | Código de saída 1. `TS2307` no import de `VaultPage` e `TS2322` no uso do componente em `AppShell.tsx`. |
| Vitest nas suítes `deadlineCalculator`, `plainLanguageTranslator` e `triageClassifier` | 3 arquivos e 13 testes aprovados. Aviso de compatibilidade futura no carregamento da configuração Vite. |
| `npm run test:e2e -- --list` | 1 teste em 1 arquivo. Listagem sem executar o cenário. |
| Inspeção local de ASAR e PE | 12.709 entradas, CSP no HTML, marcadores demo pesquisados ausentes e diretório de certificados vazio nos dois executáveis. |

Suíte completa, execução E2E, auditoria de dependências e teste de instalação seguem pendentes. [Detalhes da verificação](docs/definitive-release/PREVIOUS_AUDIT_VERIFICATION.md)

## Operação de release definitiva — Fase 00 (02/12/2026)

| Verificação executada | Resultado observado |
| --- | --- |
| `git status`, `git diff --stat`, `git diff --cached --stat`, `git ls-files` e `git rev-parse` | Linha de base `ecfbfc8`, índice inicialmente vazio, README modificado, tag e commits presentes. |
| `git check-ignore -v` e `git ls-files` no diretório do cofre do renderer | `.gitignore:27` exclui o diretório e `VaultPage.tsx` está fora do Git. |
| Criação da branch de auditoria | A escrita padrão em `.git` foi bloqueada. A execução autorizada criou e ativou a branch no commit inicial e conservou a modificação do README. |
| `git bundle verify` e SHA-256 das cópias | Bundle com histórico completo das referências selecionadas. Cópias idênticas aos arquivos originais pelo SHA-256. |

Testes automatizados do aplicativo, build e instalação ainda não foram executados nesta operação. [Manifesto e evidências](docs/definitive-release/MASTER_AUDIT_TRACKER.md)

> **Política de Honestidade:** Este arquivo registra exclusivamente comandos, saídas e resultados realmente executados e observados no ambiente. Nenhum teste não executado pode ser marcado como aprovado.

---

## Fase 0 — Planejamento (30/11/2026)

### Status de Testes Automatizados de Código
- **Status:** Não aplicável ainda — **nenhum código-fonte de aplicação (`src/`) ou suíte Vitest/Playwright foi criado na Fase 0**, pois esta fase é exclusivamente de planejamento e arquitetura.

### Verificações de Ambiente e Integridade Documental Executadas

| Data | Comando / Verificação | Resultado Real Observado |
| :--- | :--- | :--- |
| 30/11/2026 | Inspeção de ferramentas (`node -v`, `npm -v`, `git --version`, `python`, `tesseract`) | Node `v26.12.1`, npm `11.20.0`, Git `2.56.1.windows.1`, Python `3.12` presentes; `pnpm`, `yarn` e `tesseract` CLI ausentes. |
| 30/11/2026 | Inspeção do SO e compilador C++ (`Win32_OperatingSystem`, `vswhere.exe`) | Windows 11 Pro 64 bits (`10.0.26300`) e `Ferramentas de Build do Visual Studio 2022` detectados. |
| 30/11/2026 | Verificação final dos 18 documentos obrigatórios + `.gitignore` | `TotalMissing: 0` — todos os 19 arquivos presentes e não vazios (`README.md` 6.869 bytes, `PRODUCT_SPEC.md` 14.282 bytes, `ARCHITECTURE.md` 11.674 bytes, `DATABASE_SCHEMA.md` 18.704 bytes, demais entre 1.646 e 10.453 bytes). |
| 30/11/2026 | Inicialização do controle de versão local (`git init -b main`) | Repositório Git local inicializado na branch `main` (sem remote configurado). |

---

## Fase 1 — Fundação (30/11/2026)

| Comando Executado | Resultado Real Observado |
| :--- | :--- |
| `npm run rebuild:native` | `✔ Rebuild Complete` — `better-sqlite3-multiple-ciphers` compilado com sucesso para ABI do Electron 45 via VS 2022 Build Tools. |
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`, `strict: true`, `noUncheckedIndexedAccess: true`). |
| `npm run lint` | Exit code `0` (ESLint 10 + `typescript-eslint` + `react-hooks`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **5/5 arquivos passaram, 11/11 testes passaram** (`pathGuard.test.ts` 3, `rbac.test.ts` 2, `crypto.test.ts` 3, `ipc-security.test.ts` 1, `database-and-auth.test.ts` 2). |
| `npm run build` (`electron-vite build`) | Exit code `0` — `out/main/index.js` (`77.59 kB`), `out/preload/index.cjs` (`3.60 kB`), `out/renderer/index.html` + CSS/JS e fontes `@fontsource/inter`. |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção. |
| `npm audit` (completo incl. dev) | Exit code `1` — `4` vulnerabilidades moderadas restritas a devDependency (`drizzle-kit` -> `@esbuild-kit/*` -> `esbuild <=0.24.2`). |

### Observações Honestamente Registradas
- Testes E2E visuais com janela Electron (`Playwright`) ainda não foram iniciados nesta fase (programados a partir da Fase 2/5 em `TEST_PLAN.md`); os fluxos de Onboarding, Auth, Drizzle/SQLCipher, Auditoria e Segurança IPC foram validados via testes reais de integração sobre diretórios temporários em `os.tmpdir()`.

---

## Fase 2 — Gestão Jurídica Básica (30/11/2026)

| Comando Executado | Resultado Real Observado |
| :--- | :--- |
| `npm install @dnd-kit/core@^6.3.1 @dnd-kit/sortable@^10.0.0 @dnd-kit/utilities@^3.2.2` | Exit code `0` — bibliotecas drag-and-drop instaladas com compatibilidade React 19. |
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **7/7 arquivos passaram, 15/15 testes passaram** (`pathGuard.test.ts` 3, `rbac.test.ts` 2, `brazilianValidators.test.ts` 3, `crypto.test.ts` 3, `ipc-security.test.ts` 1, `legal-management.test.ts` 1, `database-and-auth.test.ts` 2). |
| `npm run build` (`electron-vite build`) | Exit code `0` — `out/main/index.js` (`196.66 kB`), `out/preload/index.cjs` (`9.05 kB`), `out/renderer/assets/index-*.js` (`1.187,94 kB`). |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção. |

### Observações Honestamente Registradas
- Testes visuais E2E via Playwright abrindo a janela Electron permanecem programados para validação consolidada no Cenário Integrado da Fase 5 (e instalação na Fase 9); nesta fase todos os fluxos de dados, conflitos de interesses, protocolo, Kanban e persistência pós-fechamento foram testados via Vitest integrado contra SQLCipher real em `os.tmpdir()`.

---

## Fase 3 — Documentos Inteligentes (30/11/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **9/9 arquivos passaram, 21/21 testes passaram** (`pathGuard.test.ts` 3, `brazilianValidators.test.ts` 3, `rbac.test.ts` 2, `triageClassifier.test.ts` 5, `crypto.test.ts` 3, `ipc-security.test.ts` 1, `legal-management.test.ts` 1, `database-and-auth.test.ts` 2, `documents-triage-pdf.test.ts` 1 — incluindo OCR PNG pt-BR offline real via `@tesseract.js-data/por`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `337.65 kB`, `out/main/ocr.worker.js` `0.62 kB`), Preload (`out/preload/index.cjs` `13.19 kB`), Renderer com *code-splitting* (`index-*.js` `872.63 kB`, `PdfViewer-*.js` `814.73 kB`, `KanbanPage-*.js` `139.66 kB`, `DocumentsPage-*.js` `38.21 kB`, `TriagePage-*.js` `24.53 kB`, `pdf.worker.min-*.mjs` `1.271,91 kB`). |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção (após adoção de `yazl`). |

### Observações Honestamente Registradas
- O pipeline completo de Fase 3 (importação, falha por magic bytes corrompidos, deduplicação SHA-256, OCR offline `tesseract_por` em PNG, bloqueio de múltiplos CPFs/titulares, revisão humana, atualização automática do checklist previdenciário, exportação de pastas Windows, dossiês com aviso de assinatura digital, pacote ZIP, tarja definitiva verificada e recuperação de lote interrompido) foi validado em teste de integração contra SQLCipher e sistema de arquivos temporário (`os.tmpdir()`).
- A abertura visual interativa via Playwright Electron continua prevista para o Cenário Integrado da Fase 5/9.

---

## Fase 4 — Agenda, Prazos e Notificações (30/11/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **11/11 arquivos passaram, 27/27 testes passaram** (`deadlineCalculator.test.ts` 5 testes cobrindo os 7 regimes + recesso 20/12 a 20/01; `agenda-deadlines-notifications.test.ts` 1 teste integrado completo + todas as suítes das Fases 1–3). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `430.29 kB`, `out/main/ocr.worker.js` `0.62 kB`), Preload (`out/preload/index.cjs` `18.04 kB`), Renderer com *code-splitting* (`DeadlinesPage` `39.83 kB`, `AgendaPage` `20.91 kB`, `HearingsPage` `15.02 kB`, `DashboardPage` `20.71 kB`, `MyDayPage` `15.38 kB`, `SettingsPage` `36.58 kB`, `index` `910.69 kB`). |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção. |

### Observações Honestamente Registradas
- A lógica de disparo, recuperação pós-reinício (`recoveredAfterRestart`), adiamento (*snooze*) e callback de *toast* nativo foi verificada em teste de integração real contra SQLCipher; a interação visual com `Tray` e balões do sistema operacional Windows 11 será exercitada manualmente e no Cenário E2E da Fase 5/9.

---

## Fase 5 — Segurança Operacional & Validação MVP (30/11/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **13/13 arquivos passaram, 29/29 testes passaram** (`8.60s`), incluindo `rbac-and-audit-hardening.test.ts` (auditoria RBAC dos 6 perfis em todos os canais IPC + adulteração `audit_logs` + adulteração `.jfbackup`) e `mvp-integrated-scenario.test.ts` (fluxo completo Antônio Duailibe & Vanessa Lima da Seção 42 + backup + restauração limpa via Kit Offline). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `449.69 kB`, `out/main/ocr.worker.js` `0.62 kB`), Preload (`out/preload/index.cjs` `18.67 kB`), Renderer com `BackupPage` (`17.73 kB`) em chunk separado e `index` (`911.09 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`6.0s` / `6.9s` total) lançando `out/main/index.js` real com `contextIsolation: true`/`nodeIntegration: false`, onboarding completo, cadastro de Antônio Duailibe, criação de backup criptografado, fechamento completo do app, reabertura via `LockScreen` e persistência validada. |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção. |

### Observações Honestamente Registradas
- Todos os requisitos críticos do **MVP v1.0** (Fases 1 a 5) encontram-se cobertos por testes reais automatizados sem dados reais de clientes. O empacotamento instalador Windows NSIS x64 e os testes de preservação em atualização/desinstalação permanecem programados para a **Fase 9**.

---

## Fase 6 — Produtividade Jurídica (30/11/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm install docxtemplater pizzip docx` | Exit code `0` (`added 7 packages`, zero vulnerabilidades em produção). |
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **15/15 arquivos passaram, 34/34 testes passaram** (`5.61s`), incluindo `phase6Core.test.ts` (4 testes), `legal-productivity-fts-importers.test.ts` (fluxo completo: 14 modelos + 4 blocos, atendimento + áudio opt-in, `.docx`/`.pdf` + consistência, FTS5 sem acentos sobre OCR + RBAC, WhatsApp preparado, Trello deduplicação + Undo e Clientes CSV/XLSX + Undo) e `rbac-and-audit-hardening.test.ts` cobrindo todos os novos canais IPC. |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `588.86 kB`, `out/main/ocr.worker.js` `0.62 kB`), Preload (`out/preload/index.cjs` `23.02 kB`), Renderer com *code-splitting* (`AppointmentsPage` `26.47 kB`, `PetitionsPage` `28.51 kB`, `CommunicationPage` `15.72 kB`, `SettingsPage` `49.00 kB`, `index` `914.30 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`6.2s` / `6.9s` total). |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção (`found 0 vulnerabilities`). |

### Observações Honestamente Registradas
- Os fluxos visuais específicos de Atendimentos, Petições, Comunicação, Busca `Ctrl+K` e Importadores foram validados em integração completa sobre SQLCipher + cofre temporário (`os.tmpdir()`), enquanto a regressão Electron E2E completa continua passando com abertura real do `out/main/index.js`; testes visuais dedicados em E2E para cada nova tela e empacotamento NSIS permanecem elegíveis na bateria final da Fase 9.

---

## Fase 7 — Financeiro e Automações (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **17/17 arquivos passaram, 38/38 testes passaram** (`12.88s`), incluindo `phase7Core.test.ts` (3 testes), `finance-reports-automations.test.ts` (fluxo completo: contrato parcelado `office` vs `client_funds`, despesa, recibo PDF cifrado `%PDF-`, livro-caixa CSV/XLSX via `xlsxLite`, 4 relatórios + RBAC + PDF, dry-run e idempotência de automações locais) e `rbac-and-audit-hardening.test.ts` validando todos os canais Fase 7. |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `675.41 kB`, `out/main/ocr.worker.js` `0.62 kB`), Preload (`out/preload/index.cjs` `25.62 kB`), Renderer com *code-splitting* (`FinancePage` `41.62 kB`, `ReportsPage` `9.35 kB`, `AutomationsPage` `16.23 kB`, `DashboardPage` `25.81 kB`, `index` `915.38 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`8.2s` / `8.6s` total). |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção (`found 0 vulnerabilities`). |

### Observações Honestamente Registradas
- Toda a lógica financeira, recibos PDF, relatórios e idempotência de automações foi validada em integração real contra SQLCipher e Cofre temporário (`os.tmpdir()`); a regressão Playwright Electron E2E validou abertura real, onboarding, banco e persistência do build atualizado.

---

## Fase 8 — Inteligência Artificial Avançada (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **19/19 arquivos passaram, 42/42 testes passaram** (`12.58s`), incluindo `phase8AiSecurity.test.ts` (3 testes adversariais anti-injeção, RAG com citação de página e bloqueio SSRF) e `ai-rag-and-injection-defense.test.ts` (garantia de desabilitação total, bloqueio de nuvem sem duplo consentimento, isolamento entre casos, cifragem de chaves e adaptadores Ollama/Gemini/OpenAI/Anthropic via mock `fetch`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `712.50 kB`, `out/main/ocr.worker.js` `0.62 kB`), Preload (`out/preload/index.cjs`), Renderer com `AiAssistantPage` (`24.49 kB`) em chunk separado. |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`7.1s` / `7.5s` total). |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção (`found 0 vulnerabilities`). |

### Observações Honestamente Registradas
- Chamadas HTTP aos 4 provedores (Ollama, Gemini, OpenAI e Anthropic) na suíte automatizada foram exercitadas via `mockFetch` determinístico (sem acesso externo à internet ou envio de dados reais), validando headers de autenticação, bloqueio com 0 chamadas quando desabilitado/sem consentimento e isolamento anti-injeção.

---

## Fase 9 — Auditoria Final, Otimização & Entrega `v1.0.0` (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run icon:generate` | Exit code `0` — gerados `resources/icons/jurisflow.ico` (`29.399 bytes`, 6 resoluções 16–256px) e `jurisflow-256.png`. |
| `npm run branding:generate` | Exit code `0` — gerados `resources/installer/sidebar.bmp` (`154.542 bytes`), `uninstaller-sidebar.bmp` (`154.542 bytes`), `header.bmp` (`25.818 bytes`) e `docs/images/hero-banner.png` (`83.599 bytes`). |
| `node scripts/capture-readme-screenshots.mjs` | Exit code `0` — capturadas 6 telas reais (`01-dashboard.png` a `06-ai-assistant.png`) em ambiente isolado com dados 100% sintéticos. |
| `npm run dist:win` (`electron-builder --win nsis`) | Exit code `0` — gerado `release/JurisFlow-Setup-1.0.0-x64.exe` (`195.867.178 bytes`, SHA-256 `44D00F2D568B5093E8C56F173CEC38EBB930105F84C5473D5517CC2CD59F3241`) estilizado em `pt_BR` (`1046`) e `release/win-unpacked/JurisFlow.exe` com `app.asar.unpacked` verificado. |
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (ESLint 10, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **20/20 arquivos passaram, 44/44 testes passaram** (`5.02s`), cobrindo toda a matriz automatizada (Fases 1–8 + `upgrade-and-packaging-audit.test.ts` Teste #27 de upgrade v0.5->v1.0.0 com preservação de dados e auditoria estática/XSS/RBAC/NSIS). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `712.71 kB`), Preload (`out/preload/index.cjs` `26.44 kB`), Renderer otimizado (`index` `232.09 kB`, `vendor-react` `634.76 kB`, `vendor-dnd` `120.08 kB`, `vendor-icons` `51.10 kB`, 24 módulos *lazy-loaded*). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`5.1s` / `5.6s` total). |
| `npm audit --omit=dev` | Exit code `0` — **0 vulnerabilidades** em dependências de produção (`found 0 vulnerabilities`). |

### Observações Honestamente Registradas
- **Teste #28 (`TEST_PLAN.md`):** A configuração de geração/desempacotamento NSIS (`release/JurisFlow-Setup-1.0.0-x64.exe`, `deleteAppDataOnUninstall: false`, `perMachine: false`, `oneClick: false`) foi executada e verificada em disco; a execução gráfica interativa de instalar/desinstalar no Windows do usuário final segue documentada como checklist assistido em [INSTALLATION.md](./INSTALLATION.md), sem simulação enganosa.
- **Assinatura de código:** Como registrado honestamente nos logs do `electron-builder` (`signing is skipped`), o `.exe` não possui certificado digital comercial EV/OV anexado.

---

## Release `v1.1.0` — Redesign Visual, Central de IA & Instalador com Componentes (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **21/21 arquivos passaram, 47/47 testes passaram** (`5.73s`), incluindo novo `tests/unit/aiRuntimeService.test.ts` (3 testes para validação anti-injeção de nomes de modelos, inspeção/SSRF e streaming NDJSON). |
| `npm run dist:win` (`electron-builder --win nsis`) | Exit code `0` — gerado `release/JurisFlow-Setup-1.1.0-x64.exe` (`195.877.620 bytes`, SHA-256 `1AA4AF38384A0CBECF0958231B14FC05BFF3D49976F3E5BAA184A7A34BCCAA18`) com página `nsDialogs` de componentes opcionais em `pt_BR` (`1046`), `deleteAppDataOnUninstall: false` e `out/` em chunks otimizados. |
| `node scripts/capture-readme-screenshots.mjs` | Exit code `0` — capturadas 7 telas reais da `v1.1.0` (`01-dashboard.png`..`07-lockscreen.png`) com dados 100% sintéticos. |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste Playwright Electron passou** (`20.5s` / `22.9s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Melhoria 1 (`v1.2.0-dev`) — Consulta Oficial DataJud CNJ (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **23/23 arquivos passaram, 51/51 testes passaram** (`13.32s`), incluindo `tests/unit/datajudClient.test.ts` (3 testes) e `tests/integration/datajud-sync.test.ts` (integração SQLCipher real via mock `fetch` verificando opt-in estrito, zero duplicatas, preservação de dados manuais e `audit.verifyChain`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `746.23 kB`), Preload (`out/preload/index.cjs`), Renderer (`ProcessesPage` `43.42 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`7.7s` / `8.1s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Melhoria 2 (`v1.2.0-dev`) — Leitor Offline de Intimações DJEN/PJe/e-Proc (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **25/25 arquivos passaram, 55/55 testes passaram** (`6.18s`), incluindo `tests/unit/intimationParser.test.ts` (3 testes) e `tests/integration/intimation-reader.test.ts` (leitura de recorte TXT e PDF sintético com `Antônio Duailibe` no SQLCipher, criação do prazo preliminar e `audit.verifyChain`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `761.90 kB`), Preload (`out/preload/index.cjs`), Renderer (`DeadlinesPage` `52.31 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`5.5s` / `5.8s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Melhoria 3 (`v1.2.0-dev`) — Compactador e Otimizador de PDF para Protocolo PJe/e-Proc/INSS (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **27/27 arquivos passaram, 60/60 testes passaram** (`8.88s`), incluindo `tests/unit/pdfOptimize.test.ts` (4 testes: redução real de PNG embutido > 40% para PJe `1,5 MB`, recompressão JPEG com tons de cinza, divisão automática em volumes dentro de `0,25 MB` e aviso de assinatura digital) e `tests/integration/documents-pdf-optimize.test.ts` (preservação bit a bit do original no cofre, vínculo/versão `optimized_filing`, exportação em disco e `audit.verifyChain`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `778.66 kB`), Preload (`out/preload/index.cjs` `28.48 kB`), Renderer (`DocumentsPage` `45.44 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`6.0s` / `6.5s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Melhoria 4 (`v1.2.0-dev`) — Relatório de Andamento para o Cliente em PDF (Linguagem Simples) (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **29/29 arquivos passaram, 64/64 testes passaram** (`23.74s`), incluindo `tests/unit/plainLanguageTranslator.test.ts` (3 testes) e `tests/integration/client-progress-report.test.ts` (PDF gerado validado via `PDFDocument.load` e `extractPdfTextPages`, salvo cifrado no cofre como `client_progress_report`, rascunho WhatsApp preparado e `audit.verifyChain`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `810.37 kB`), Preload (`out/preload/index.cjs` `28.66 kB`), Renderer (`ProcessesPage` `57.04 kB`, `CommunicationPage` `18.97 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`15.0s` / `16.0s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Melhoria 5 (`v1.2.0-dev`) — Auto-preenchimento Opcional por CEP e CNPJ (01/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **31/31 arquivos passaram, 70/70 testes passaram** (`14.00s`), incluindo `tests/unit/brLookupClient.test.ts` (5 testes: BrasilAPI CEP/CNPJ, fallbacks ViaCEP/ReceitaWS, rejeição local de CNPJ inválido sem `fetch`) e `tests/integration/br-lookup.test.ts` (consultas mockadas + SQLCipher + `audit.verifyChain`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `819.65 kB`), Preload (`out/preload/index.cjs` `28.94 kB`), Renderer (`ClientsPage` `45.85 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`7.1s` / `7.8s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Lote 1 / Grupo 2 (`v1.2.0-dev`) — Produtividade e Experiência de Uso (02/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **33/33 arquivos passaram, 74/74 testes passaram** (`27.11s`), incluindo `tests/unit/productivityTools.test.ts` (3 testes), `tests/integration/group2-productivity.test.ts` (petição DOCX/PDF com timbre e recuo 4 cm, prontuário completo do caso e conversão de horas em cobrança financeira) e upgrade `0006..0009` em `tests/integration/upgrade-and-packaging-audit.test.ts`. |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `848.94 kB`), Preload (`out/preload/index.cjs` `29.94 kB`), Renderer (`PetitionsPage` `56.59 kB`, `FinancePage` `50.66 kB`, `CasesPage` `29.65 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`14.4s` / `15.7s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Lote 2 / Grupo 3 (`v1.2.0-dev`) — Inteligência Documental e IA Mais Prática (02/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **35/35 arquivos passaram, 78/78 testes passaram** (`23.72s`), incluindo `tests/unit/structuredExtractor.test.ts` (3 testes: RG/CNH, comprovante de residência e vínculos/indicadores CNIS) e `tests/integration/group3-ai-and-extraction.test.ts` (3 presets jurídicos de IA com RAG citado e neutralização anti-Prompt Injection em SQLCipher). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `849.79 kB`), Preload (`out/preload/index.cjs` `29.94 kB`), Renderer (`TriagePage` `49.31 kB`, `AiAssistantPage` `45.54 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`12.6s` / `13.9s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Lote 3 / Grupo 4 (`v1.2.0-dev`) — Distribuição Profissional, Backups e Equipe (02/12/2026)

| Verificação / Comando | Resultado Real Observado |
|---|---|
| `npm run verify:signing` | Exit code `0` — diagnóstico executado confirmando ausência de certificado `.pfx` ou variáveis Azure Trusted Signing no ambiente local (comportamento transparente). |
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, 0 erros e 0 warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **37/37 arquivos passaram, 84/84 testes passaram** (`47.47s`), incluindo `tests/unit/opsAndDistribution.test.ts` (5 testes: SemVer, GitHub Releases mockado, rotação preservando manuais e periodicidade diária/semanal) e `tests/integration/group4-ops-team-demo.test.ts` (rotação `N=2` em SQLCipher real, carga/limpeza cirúrgica do Modo Demo preservando cliente real e multi-login RBAC `secretary` com `audit.verifyChain`). |
| `npm run build` (`electron-vite build`) | Exit code `0` — Main (`out/main/index.js` `899.70 kB`), Preload (`out/preload/index.cjs` `31.31 kB`), Renderer (`BackupPage` `26.43 kB`, `SettingsPage` `74.59 kB`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`16.3s` / `17.7s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities`. |

---

## Operação Final Release (`v1.2.0`) — Endurecimento, Estresse e Empacotamento (02/12/2026)

| Verificação / Comando | Resultado Real Observado (Pós-Empacotamento v1.2.0) |
|---|---|
| `npm run verify:signing` | Exit code `0` — confirmada ausência de certificado comercial `.pfx` ou variáveis Azure Trusted Signing no ambiente local. |
| `npm run branding:generate` | Exit code `0` — assets NSIS (`sidebar.bmp`, `uninstaller-sidebar.bmp`, `header.bmp`) e `hero-banner.png` regenerados com versão dinâmica `1.2.0`. |
| `npm run dist:win` | Exit code `0` — `release/JurisFlow-Setup-1.2.0-x64.exe` (`195.104.220 bytes`, SHA-256 `bc421ddc1376787d683dff7b76fcde65745d29ab7cd00f9490df73fbea52020a`) e `release/win-unpacked/JurisFlow.exe` (`250.417.152 bytes`, SHA-256 `ebc4ebcc880da6bc5f51b8ae2763dc17dfd1071dba478784021aafa7fd1b2380`). |
| Auditoria `app.asar` & `index.html` | `npx @electron/asar list`: `12.709` entradas, zero `src/`, `tests/`, `docs/` ou artefatos demo; `<meta http-equiv="Content-Security-Policy" ...>` validada em `out/renderer/index.html`. |
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`, `strict: true`, `noUncheckedIndexedAccess: true`). |
| `npm run lint` | Exit code `0` (`eslint .`, `0` erros e `0` warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **38/38 arquivos passaram, 87/87 testes passaram** (`9.56s`), incluindo `tests/integration/security-hardening-and-stress.test.ts` com estresse de **1.000 clientes, 1.000 casos e 2.000 tarefas/prazos** (`seed=3016ms`, `dashboard=4ms`, `myDay=7ms`, `ftsIndex=14ms`, `ftsSearch=1ms`, `backup=145ms`, `restore=142ms`, `audit=2002` registros íntegros, `PRAGMA integrity_check = ok`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`5.7s` / `6.1s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities` (`24` dependências diretas em runtime). |

---

## Homologação Final Uso Pessoal (`v1.3.0` Stable) — 02/12/2026

| Verificação / Comando | Resultado Real Observado (`v1.3.0`) |
|---|---|
| `npm run typecheck` | Exit code `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| `npm run lint` | Exit code `0` (`eslint .`, `0` erros e `0` warnings). |
| `npm run test` (`node scripts/run-vitest.mjs run`) | Exit code `0` — **39/39 arquivos passaram, 93/93 testes passaram** (`13.62s`), incluindo `tests/integration/personal-release-homologation.test.ts` (homônimos, `N01`–`N11`, `REV-01` 6 perfis, `A01`–`A12`, `N09` pós-queda, `v2`/`v1` restore, corrupção) + stress `1.000+` registros (`dashboard=7ms`, `myDay=10ms`, `ftsSearch=3ms`). |
| `npm run dist:win` (`release/v1.3.0/`) | Exit code `0` — `JurisFlow-Setup-1.3.0-x64.exe` (`195.139.199 bytes`, SHA-256 `3d1c0323dcd160196f1fac8f6fc3bdeb5a908519054b6fd434c1596bd9973374`) e `JurisFlow.exe` (`250.417.152 bytes`). |
| Auditoria `app.asar` & Smoke Nativo | `12.710` entradas, `0` vazamentos de `src/`/`tests/`/demo; `<meta http-equiv="Content-Security-Policy">` em `out/personal/renderer/index.html`; `JurisFlow.exe` (`ELECTRON_RUN_AS_NODE=1`) validou SQLCipher (`wrongKeyRejected: true`, `rightKeyOk: true`) e `sharp` (`pngBytes: 96`). |
| `npm run test:e2e` (`playwright test`) | Exit code `0` — **1/1 teste E2E Electron passou** (`7.5s` / `8.0s` total). |
| `npm audit --omit=dev` | Exit code `0` — `found 0 vulnerabilities` (`24` dependências diretas). |

---

## Template para Próximas Fases
```markdown
## Fase X — <Nome> (DD/MM/AAAA)
- Comando: `npm run test:unit` -> Resultado: X/X passaram
- Comando: `npm run test:integration` -> Resultado: X/X passaram
- Comando: `npm run test:e2e` -> Resultado: X/X passaram
- Limitações / Falhas observadas: ...
```
