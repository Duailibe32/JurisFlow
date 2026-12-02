# RELEASE_REPORT.md — Parecer Técnico de Liberação (`v1.2.0`)

**Produto:** JurisFlow — Intelligent Legal Workspace  
**Versão:** `1.2.0` (`Electron 45.5.0` / Windows 10 & 11 x64)  
**Baseline Anterior:** `1.1.0` (tag `pre-final-release-baseline`, commit `4a2fd83`)  
**Veredito Técnico:** **APROVADO COM RESSALVAS**

## 1. Critérios Verificados Pós-Build `v1.2.0`

- **Compilação & Tipagem (`npm run typecheck`):** Exit `0` (0 erros sob `strict: true` e `noUncheckedIndexedAccess: true`).
- **Qualidade Estática (`npm run lint`):** Exit `0` (0 erros, 0 warnings).
- **Testes Unitários & Integração (`npm run test`):** **38/38 arquivos aprovados, 87/87 testes aprovados** em `9,56s`, incluindo suíte de segurança e estresse com 1.000 clientes, 1.000 casos e 2.000 tarefas/prazos.
- **E2E Real Electron (`npm run test:e2e`):** **1/1 teste aprovado** em `6,1s` (onboarding, RBAC/IPC, cadastro, backup e persistência pós-reinício).
- **Dependências de Produção (`npm audit --omit=dev`):** **0 vulnerabilidades**.
- **Empacotamento Windows (`npm run dist:win`):**
  - Instalador: `release/JurisFlow-Setup-1.2.0-x64.exe` (`195.104.220` bytes, SHA-256 `bc421ddc1376787d683dff7b76fcde65745d29ab7cd00f9490df73fbea52020a`).
  - Executável: `release/win-unpacked/JurisFlow.exe` (`250.417.152` bytes, SHA-256 `ebc4ebcc880da6bc5f51b8ae2763dc17dfd1071dba478784021aafa7fd1b2380`).
  - CSP embutida no `out/renderer/index.html` e zero código-fonte/demo dentro de `app.asar` (`12.709` entradas).

## 2. Motivos da Ressalva (`APROVADO COM RESSALVAS`)

1. **Assinatura Digital Authenticode Ausente no Ambiente:** Não há certificado EV/OV ou credencial Azure Trusted Signing configurada nesta máquina. O Windows Defender SmartScreen exibirá alerta em estações de terceiros até assinatura comercial oficial antes de distribuição pública em massa.
2. **Responsabilidade LGPD e Conferência Jurídica Humana:** Enquanto ferramenta local de apoio ao advogado, o escritório controlador permanece responsável pela guarda física do Kit de Recuperação Offline, pela conferência humana obrigatória de prazos processuais e pela base legal de documentos e contatos armazenados.
