# Validação Final da Versão Estável Pessoal `1.3.0`

Somente bancos e documentos sintéticos foram usados. Todos os resultados abaixo foram observados após as correções residuais (`N09`, `N05` em modelos e `A03` reabertura explícita) e empacotamento em `1.3.0`.

| Verificação | Resultado observado (`v1.3.0`) |
| --- | --- |
| TypeScript (`strict` + `noUncheckedIndexedAccess`) | Código de saída `0` (`tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json`). |
| ESLint | Código de saída `0` (`0` erros, `0` warnings). |
| Vitest | **93/93 testes aprovados em 39/39 arquivos** (`13,62s`). Inclui a nova suíte [personal-release-homologation.test.ts](../../tests/integration/personal-release-homologation.test.ts) (homônimos, bloqueio cruzado `N01`/`N03`, template SHA-256 `N05`, tarja `N07`, ZIP `REV-05`, lote `A08`, `A01`–`A12`, `NOT-01`, `REV-01` nos 6 perfis, `N09` queda pré e pós-commit SQLite, `N11`, `N04`, `REV-07`, restauração `v2` senha/kit e `v1` `N06`, corrupção não-destrutiva e cofres `A11`) e o benchmark `1.000+` registros (`seed=3492ms`, `dashboard=7ms`, `myDay=10ms`, `ftsSearch=3ms`). |
| Playwright no Electron | **1/1** aprovado no build `1.3.0` (`7,5s` teste / `8,0s` total) cobrindo onboarding, IPC, cadastro, backup e persistência pós-reabertura. |
| Build & Branding | `out/personal/main/index.js`, `out/personal/preload/index.cjs` e renderer (`PdfViewer` `798,96 kB` lazy) compilados em `1,05s` com CSP embutida em `out/personal/renderer/index.html`. |
| NSIS & ASAR (`release/v1.3.0/`) | `JurisFlow-Setup-1.3.0-x64.exe` (`195.139.199` bytes, SHA-256 `3d1c0323dcd160196f1fac8f6fc3bdeb5a908519054b6fd434c1596bd9973374`). `app.asar` (`145.395.668` bytes) auditado com **12.710 entradas** e **0** vazamentos de `src/`, `tests/`, `docs/` ou código de demonstração. |
| Módulos nativos no executável | Executado via `release/v1.3.0/win-unpacked/JurisFlow.exe` (`ELECTRON_RUN_AS_NODE=1`, Electron `45.5.0`, Node `24.22.3`): `better-sqlite3-multiple-ciphers` gravou SQLCipher e rejeitou chave errada (`wrongKeyRejected: true`, `rightKeyOk: true`); `sharp` gerou PNG (`pngBytes: 96`). |
| `npm audit --omit=dev` | **0 avisos** nas **24 dependências diretas de produção**. |
| `npm audit` (ferramentas dev) | **11 avisos** (10 moderados e 1 alto) restritos a ferramentas CLI de desenvolvimento fora do `app.asar`: `esbuild <=0.24.2` (`drizzle-kit`), `minimatch` (`electron-builder`) e `tar@7.5.24` (`node-gyp`/`electron-builder` após `npm audit fix` atualizar `electron-builder` para `26.18.1`). Nenhum `--force` aplicado para evitar regressão do compilador/ORM. |

Limitações físicas remanescentes documentadas transparentemente no [resumo de liberação](RELEASE_CANDIDATE_REPORT.md): restauração em outra máquina física, instalação completa em VM Windows limpa sem Node.js e disparo real de toasts durante suspensão/retomada do Windows.
