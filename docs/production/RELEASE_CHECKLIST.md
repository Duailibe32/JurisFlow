# RELEASE_CHECKLIST.md — Checklist de Liberação (`v1.2.0`)

| Item | Critério de Liberação | Evidência Real Observada | Status |
| :--- | :--- | :--- | :--- |
| 1 | Tag de restauração antes de alterações | `pre-final-release-baseline` (`4a2fd83`) | Aprovado |
| 2 | Zero modo demonstração e telas de protótipo em `src/` e `app.asar` | Arquivos removidos + varredura `Select-String` (`0` ocorrências) + teste de auditoria | Aprovado |
| 3 | `npm run typecheck` sem erros (`strict` + `noUncheckedIndexedAccess`) | Exit code `0` pós-empacotamento `1.2.0` | Aprovado |
| 4 | `npm run lint` sem erros nem warnings | Exit code `0` (`0` erros, `0` warnings) | Aprovado |
| 5 | Suíte unitária & integração 100% aprovada | `38/38` arquivos, `87/87` testes (`9,56s`) | Aprovado |
| 6 | Teste de estresse (1.000 clientes, 1.000 casos, 2.000 prazos/tarefas) | `dashboard=4ms`, `myDay=7ms`, `ftsSearch=1ms`, `integrity_check=ok` | Aprovado |
| 7 | E2E Electron real (`Playwright`) aprovado | `1/1` aprovado (`5,7s` / `6,1s` total) | Aprovado |
| 8 | Vulnerabilidades em dependências de produção | `npm audit --omit=dev`: `0` vulnerabilidades | Aprovado |
| 9 | Content Security Policy (CSP) embutida no `index.html` de produção | `<meta http-equiv="Content-Security-Policy" ...>` verificado em `out/renderer/index.html` | Aprovado |
| 10 | Auditoria de conteúdo do `app.asar` | `12.709` entradas, sem `src/`, `tests/`, `docs/` ou artefatos demo | Aprovado |
| 11 | Instalador Windows NSIS x64 compilado e versionado (`1.2.0`) | `release/JurisFlow-Setup-1.2.0-x64.exe` (`195.104.220` bytes) | Aprovado |
| 12 | Hashes SHA-256 publicados em `release/SHA256SUMS.txt` | Hashes reais gravados para Setup e `win-unpacked/JurisFlow.exe` | Aprovado |
| 13 | Assinatura Digital Authenticode Windows (EV/OV/Trusted Signing) | `verify:signing`: **ausente no ambiente local** (aviso SmartScreen possível) | **Ressalva** |
| 14 | Repositório local limpo sem dados reais, `.db` ou secrets | `git status` revisado; `README.md` de usuário preservado; zero `git push` | Aprovado |
