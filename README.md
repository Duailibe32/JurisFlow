<div align="center">

<img src="./docs/images/hero-banner.png" alt="JurisFlow — Intelligent Legal Workspace" width="100%" />

<br />
<br />

[![Versão](https://img.shields.io/badge/vers%C3%A3o-1.1.0-14263D?style=for-the-badge)](./CHANGELOG.md)
[![Windows x64](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D6?style=for-the-badge&logo=windows)](./INSTALLATION.md)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=for-the-badge&logo=electron&logoColor=white)](./package.json)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](./tsconfig.json)
[![SQLCipher](https://img.shields.io/badge/Banco-SQLCipher%20%2B%20AES--256--GCM-168B76?style=for-the-badge&logo=sqlite&logoColor=white)](./SECURITY.md)
[![Segurança](https://img.shields.io/badge/npm%20audit%20prod-0%20vulnerabilidades-22C55E?style=for-the-badge)](./TEST_RESULTS.md)
[![Arquitetura](https://img.shields.io/badge/Modo-100%25%20Local--First%20Offline-D6B47A?style=for-the-badge)](./PRIVACY.md)

<p>
  <strong>Seu escritório. Seus processos. Tudo sob controle.</strong><br />
  Estação de trabalho jurídica profissional para <strong>Windows 10 e Windows 11 (64 bits)</strong>, projetada para a rotina do advogado brasileiro com privacidade criptográfica, OCR offline em português, gestão visual estilo Kanban e controle rigoroso de prazos processuais.
</p>

<p>
  <a href="#galeria-visual-capturas-reais">Galeria Visual</a> •
  <a href="#os-24-módulos-jurídicos">24 Módulos</a> •
  <a href="#arquitetura-local-first">Arquitetura</a> •
  <a href="#segurança-criptográfica-e-privacidade-lgpd">Segurança &amp; LGPD</a> •
  <a href="#instalador-windows-nsis-x64">Instalador Windows</a> •
  <a href="#como-executar-e-gerar-o-instalador">Desenvolvimento</a>
</p>

</div>

---

## Visão Geral e Principais Diferenciais

O **JurisFlow** substitui planilhas dispersas, pastas desorganizadas e sistemas web dependentes de assinatura mensal por uma **central jurídica desktop 100% local-first**:

- **Zero dependência de nuvem:** banco de dados SQLite criptografado (**SQLCipher**) e **Cofre Documental (`AES-256-GCM`)** ficam exclusivamente sob posse do escritório no Windows.
- **Triagem Inteligente com OCR Offline:** arraste lotes de PDFs, imagens (`.png`, `.jpg`, `.tiff`, `.webp`), `.docx` ou `.txt`; o processamento roda localmente em `UtilityProcess` com `tesseract.js` (`por.traineddata` embarcado), detecta duplicatas via SHA-256 e encaminha documentos ambíguos obrigatoriamente para **Revisão Humana**.
- **Prazos com Memória Dia a Dia:** calculadora multi-regime (**CPC Dias Úteis**, **Penal**, **CLT**, **Administrativo**, **Horas**, **Data Fixa**, **Personalizado**) com sinalização automática **Preliminar** na ausência de calendário homologado e **confirmação humana obrigatória** do advogado.
- **Financeiro em Centavos Inteiros:** separação contábil estrita entre **Receitas/Despesas do Escritório (`office`)** e **Valores de Clientes / Alvarás (`client_funds`)**, com emissão de recibos PDF cifrados no cofre e exportação em CSV/XLSX.
- **Produtividade Jurídica Integrada:** 14 modelos e 4 blocos reutilizáveis (`.docx`/`.pdf`), verificação de `[CAMPO FALTANTE: ...]`, comunicação assistida (`wa.me` / `mailto:`), importadores Trello e planilhas com botão **Desfazer (Undo)** e busca instantânea **FTS5** (`Ctrl + K`).
- **Experiência Desktop Moderna (Windows 11) & Design Executivo:** barra de título integrada (`titleBarOverlay`), **Splash Screen** dedicada de abertura, tela de bloqueio **Split-Screen**, barra lateral com **badges numéricos ao vivo** e gráficos SVG offline no Dashboard (`Panorama Financeiro` e `Saúde de Prazos`).
- **Central de Dependências de IA 100% Opcional (`Opt-in`):** desabilitada por padrão; inclui detecção automática de RAM e **Ollama**, instalação assistida em **1 clique** (via Winget ou diretamente pelo instalador Windows), catálogo de modelos recomendados para Português Jurídico (`qwen2.5:7b`, `llama3.2:3b`, `llama3.1:8b`, `gemma2:9b`) com download e progresso `%`, além de suporte a nuvem (Gemini/OpenAI/Claude) sob consentimento explícito e defesa anti-*Prompt Injection*.

---

## Galeria Visual (Capturas Reais)

> *Todas as capturas abaixo foram geradas diretamente a partir do executável Electron do JurisFlow v1.1.0 utilizando exclusivamente dados 100% sintéticos de demonstração.*

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="./docs/images/01-dashboard.png">
        <img src="./docs/images/01-dashboard.png" alt="Dashboard Executivo do JurisFlow" width="100%" />
      </a>
      <br />
      <strong>1. Dashboard Executivo, Gráficos &amp; Auditoria</strong><br />
      <sub>Indicadores reais, gráficos SVG de Panorama Financeiro e Saúde dos Prazos, badges ao vivo na sidebar e trilha de auditoria.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="./docs/images/02-kanban.png">
        <img src="./docs/images/02-kanban.png" alt="Quadros Kanban Jurídicos" width="100%" />
      </a>
      <br />
      <strong>2. Quadros Kanban Jurídicos</strong><br />
      <sub>Fluxo visual estilo Trello com múltiplos quadros, colunas configuráveis, prioridades em português e drag-and-drop acessível.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="./docs/images/03-deadlines.png">
        <img src="./docs/images/03-deadlines.png" alt="Central de Prazos Processuais" width="100%" />
      </a>
      <br />
      <strong>3. Central de Prazos &amp; Memória Dia a Dia</strong><br />
      <sub>Auditoria completa com cálculo transparente dia a dia (CPC/CLT/Penal/Adm), alertas preliminares e confirmação obrigatória do advogado.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="./docs/images/04-triage.png">
        <img src="./docs/images/04-triage.png" alt="Triagem Inteligente de Documentos" width="100%" />
      </a>
      <br />
      <strong>4. Triagem Inteligente &amp; OCR Offline</strong><br />
      <sub>Fila de revisão humana, extração de texto/CPF em português sem internet e organização automática nas subpastas <code>01</code>–<code>10</code> do caso.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="./docs/images/05-finance.png">
        <img src="./docs/images/05-finance.png" alt="Módulo Financeiro Jurídico" width="100%" />
      </a>
      <br />
      <strong>5. Financeiro (Escritório vs. Terceiros)</strong><br />
      <sub>Contabilidade rigorosa em centavos inteiros separando Receita Própria e Valores de Clientes, com rentabilidade por área e Livro-Caixa CSV/XLSX.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="./docs/images/06-ai-assistant.png">
        <img src="./docs/images/06-ai-assistant.png" alt="Central de Dependências de IA e Modelos Locais" width="100%" />
      </a>
      <br />
      <strong>6. Central de Dependências IA (Ollama 1-Clique)</strong><br />
      <sub>Diagnóstico de RAM e Ollama local, instalação em 1 clique, download com barra de progresso e catálogo PT-BR 100% opt-in.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center" valign="top">
      <a href="./docs/images/07-lockscreen.png">
        <img src="./docs/images/07-lockscreen.png" alt="Tela de Bloqueio Split-Screen do JurisFlow" width="75%" />
      </a>
      <br />
      <strong>7. Autenticação Split-Screen &amp; Desbloqueio Rápido Windows (DPAPI)</strong><br />
      <sub>Tela de acesso redesenhada com foco criptográfico local, suporte a DPAPI e recuperação via Kit Offline.</sub>
    </td>
  </tr>
</table>

---

## Os 24 Módulos Jurídicos

Todos os **24 módulos planejados** estão implementados, integrados ao shell principal e validados por suíte automatizada:

| Grupo de Navegação | Módulos Incluídos | Capacidades Principais |
| :--- | :--- | :--- |
| **Visão Geral & Rotina** | `Dashboard`, `Meu dia`, `Caixa de entrada`, `Agenda` | Widgets personalizáveis, briefing diário, alertas recuperados e calendário mensal/semanal |
| **Fluxo & Contencioso** | `Quadros Kanban`, `Clientes`, `Atendimentos`, `Casos jurídicos`, `Processos judiciais`, `Processos administrativos` | Validação CPF/CNPJ, detecção de conflito de interesses, áudio opt-in, CNJ e INSS/PROCON |
| **Documentos & Prazos** | `Documentos`, `Triagem inteligente`, `Central de prazos`, `Audiências`, `Tarefas` | OCR offline PT-BR, dossiês PDF, tarja definitiva verificada, prazos multi-regime e Bandeja Windows |
| **Produção & Gestão** | `Petições e modelos`, `Assistente jurídico`, `Comunicação`, `Financeiro`, `Relatórios` | 14 modelos + 4 blocos, exportação DOCX/PDF/XLSX/CSV, IA opcional e recibos cifrados |
| **Sistema & Segurança** | `Automações`, `Cofre digital`, `Backup e recuperação`, `Configurações` | Gatilhos idempotentes + *dry-run*, integridade do cofre, `.jfbackup` validado e RBAC/auditoria |

---

## Arquitetura Local-First

O processo principal aplica isolamento rigoroso entre interface e camada nativa (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`, validação Zod em toda fronteira IPC):

```mermaid
flowchart LR
  UI["Renderer (React 19 + TS Strict)<br/>sandbox: true • contextIsolation: true"]
  PRE["Preload (contextBridge)<br/>API whitelisted window.jurisflow"]
  MAIN["Main Process (Electron 45)<br/>Validação Zod • RBAC • IPC Handlers • Tray"]
  CORE["Core & Módulos de Domínio<br/>Prazos • Financeiro • Triagem • RAG • Automações"]
  DB[("SQLCipher (SQLite + FTS5)<br/>better-sqlite3-multiple-ciphers")]
  VAULT[("Cofre Digital AES-256-GCM<br/>Originais preservados + .enc")]
  WORKER["UtilityProcess Worker<br/>OCR Tesseract PT-BR + PDF pesado"]
  AI["Adaptadores IA (100% Opt-in)<br/>Ollama localhost ou Nuvem sob consentimento"]

  UI <--> PRE <--> MAIN --> CORE
  CORE <--> DB
  CORE <--> VAULT
  MAIN <--> WORKER
  CORE -. "Somente após consentimento explícito" .-> AI
```

---

## Segurança Criptográfica e Privacidade (LGPD)

- **Derivação e Chave Mestre:** `scrypt` para verificação de senha e **Data Encryption Key (DEK)** randômica envelopada; suporte opcional a **Windows DPAPI** (`safeStorage`) e **Kit de Recuperação Offline** obrigatório na configuração inicial.
- **Cofre de Documentos Imutável:** originais importados nunca são sobrescritos; permanecem armazenados em `vault/originals` criptografados com **AES-256-GCM** e conferidos por hash **SHA-256**.
- **Prevenção de Vazamento e Travamento:** detecção automática de pastas sincronizadas em nuvem (OneDrive, Dropbox, Google Drive) para evitar corrupção/travamento de arquivos `.db` e exposição acidental.
- **Trilha de Auditoria Encadeada:** registros encadeados por SHA-256 (`audit.verifyChain`), bloqueio automático por inatividade (`Ctrl + L`), tarjas definitivas rasterizadas sem texto residual e zero telemetria externa.

---

## Instalador Windows NSIS `x64`

O instalador oficial em Português do Brasil conta com assistente gráfico estilizado (`resources/installer/` com barra lateral executiva, cabeçalho customizado, termos LGPD/segurança em PT-BR e **página de Componentes Opcionais** para instalar o motor local **Ollama** via Winget ou iniciar o JurisFlow com o Windows):

- **Arquivo gerado:** `release/JurisFlow-Setup-1.1.0-x64.exe` (`195.877.620 bytes` / ~186,8 MB)
- **SHA-256 verificado:** `1AA4AF38384A0CBECF0958231B14FC05BFF3D49976F3E5BAA184A7A34BCCAA18`
- **Configuração NSIS ([electron-builder.yml](./electron-builder.yml)):** `oneClick: false`, `perMachine: false`, `allowToChangeInstallationDirectory: true`, `deleteAppDataOnUninstall: false`, `language: "1046"` (`pt_BR`).

| Tipo de Arquivo | Caminho Padrão no Windows | Atualização | Desinstalação |
| :--- | :--- | :--- | :--- |
| Binários do aplicativo | `%LOCALAPPDATA%\Programs\JurisFlow\` | Substituídos de forma limpa | Removidos |
| Preferências locais (`bootstrap.json`) | `%APPDATA%\jurisflow\` | **Preservado** | **Preservado** (`deleteAppDataOnUninstall: false`) |
| Banco SQLCipher, Cofre e Backups | `%LOCALAPPDATA%\JurisFlowData\` | **Preservado** + backup pré-migração | **Preservado integralmente** |

> [!NOTE]
> Como ainda não há certificado digital Authenticode EV/OV configurado neste ambiente (`no code signing certificate configured, signing is skipped`), o Windows Defender SmartScreen pode solicitar confirmação manual na primeira execução em outro computador. Você pode conferir a integridade do arquivo comparando o SHA-256 acima via `Get-FileHash JurisFlow-Setup-1.1.0-x64.exe -Algorithm SHA256`.

---

## Stack Tecnológica

| Camada | Tecnologia Principal | Função |
| :--- | :--- | :--- |
| Runtime Desktop | Electron 45 (Windows `x64`) | Processo principal isolado, Tray, Notificações nativas e DPAPI |
| Build & Empacotamento | `electron-vite` + Vite 8 + `electron-builder` | Chunks otimizados (`manualChunks`) e instalador NSIS `x64` |
| Interface & UX | React 19, TypeScript (`strict`), Tailwind CSS, Lucide, `@fontsource/inter` | Interface responsiva offline com tema claro, escuro e automático |
| Estado & Validação | Zustand, TanStack Query, React Hook Form, Zod | Contratos IPC tipados e validados nas fronteiras |
| Fluxos Kanban | `@dnd-kit/*` | Drag-and-drop fluido por mouse e teclado |
| Banco de Dados | `better-sqlite3-multiple-ciphers` + Drizzle ORM | SQLCipher criptografado, FTS5 e migrations versionadas |
| PDF & OCR | `pdfjs-dist`, `pdf-lib`, `@pdf-lib/fontkit`, `tesseract.js` | Visualização, dossiês, numeração, tarjas verificadas e OCR offline `por` |
| Documentos & Planilhas | `mammoth`, `docxtemplater`, `docx`, `pizzip`, `xlsxLite` | Geração/importação DOCX, CSV PT-BR (`;`) e planilhas XLSX |
| Qualidade | Vitest, Playwright Electron, ESLint, Prettier | Testes unitários, integração SQLCipher real e E2E Electron |

---

## Como Executar e Gerar o Instalador

### Requisitos
- **Windows 10 ou Windows 11 (64 bits)**
- **Node.js 22+** (validado com Node `v26.12.1`) e npm
- Para recompilação de módulos nativos (`better-sqlite3-multiple-ciphers`): Ferramentas de Build C++ do Visual Studio 2022

### Comandos Principais

```powershell
# 1. Instalar dependências
npm ci

# 2. Executar em modo desenvolvimento
npm run dev

# 3. Verificação completa de qualidade e testes
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e

# 4. Gerar ícone, artefatos visuais do instalador e pacote NSIS Windows x64
npm run icon:generate
npm run dist:win
```

O instalador final é gerado em `release/JurisFlow-Setup-1.1.0-x64.exe` e a versão descompactada de diagnóstico em `release/win-unpacked/JurisFlow.exe`.

---

## Qualidade e Evidências de Testes

Todas as verificações abaixo foram executadas no código final da versão `1.1.0` (dados de teste 100% sintéticos):

- **TypeScript Strict (`npm run typecheck`):** código de saída `0` (`strict: true`, `noUncheckedIndexedAccess: true`).
- **Lint (`npm run lint`):** código de saída `0` (0 erros, 0 avisos).
- **Testes Unitários e de Integração (`npm run test`):** **21/21 arquivos e 47/47 testes passando** em SQLite/SQLCipher real (incluindo testes do `AiRuntimeService`, preservação em upgrade `0001..0005 -> 0001..0008`, auditoria estática XSS/RBAC/NSIS e bateria anti-*Prompt Injection*).
- **Teste End-to-End Electron (`npm run test:e2e`):** **1/1 suíte Playwright Electron passando** (`20.5s` / `22.9s`, validação de `contextIsolation`, Onboarding, criação de cliente sintético, backup criptografado e reabertura com desbloqueio).
- **Auditoria de Dependências (`npm audit --omit=dev`):** **0 vulnerabilidades** em produção.

---

## Índice da Documentação

| Documento | Finalidade |
| :--- | :--- |
| [USER_GUIDE.md](./USER_GUIDE.md) | Manual operacional completo do advogado (atalhos, módulos, triagem, prazos e backup) |
| [INSTALLATION.md](./INSTALLATION.md) | Requisitos, personalização NSIS, hash SHA-256, diretórios e compilação local |
| [AGENTS.md](./AGENTS.md) | Papéis da equipe multidisciplinar, regras inegociáveis e governança |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Arquitetura de processos Electron, IPC, workers, cofre e subsistemas |
| [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) | Modelagem relacional SQLCipher, FTS5, índices e migrations (`0001`–`0008`) |
| [PRODUCT_SPEC.md](./PRODUCT_SPEC.md) | Especificação funcional completa do MVP e `v1.1.0` |
| [SECURITY.md](./SECURITY.md) | Modelo de ameaças, criptografia, DPAPI, RBAC e auditoria encadeada |
| [PRIVACY.md](./PRIVACY.md) | Diretrizes LGPD/ANPD, minimização e controle explícito de saída de dados |
| [DECISIONS.md](./DECISIONS.md) | Registro de Decisões Arquiteturais (`ADR-001` a `ADR-021`) |
| [ROADMAP.md](./ROADMAP.md) & [TASKS.md](./TASKS.md) | Histórico de execução das Fases 0 a 9 |
| [TEST_PLAN.md](./TEST_PLAN.md) & [TEST_RESULTS.md](./TEST_RESULTS.md) | Matriz de testes e resultados reais verificados por comando |
| [KNOWN_ISSUES.md](./KNOWN_ISSUES.md) | Limitações conhecidas, riscos mitigados e observações honestas |
| [CHANGELOG.md](./CHANGELOG.md) | Histórico detalhado de alterações por versão |
