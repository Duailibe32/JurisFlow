<a name="topo"></a>
<div align="center">
  <img src="./docs/images/hero-banner.png" alt="JurisFlow — Intelligent Legal Workspace" width="100%" />

  <h1>JurisFlow</h1>

  <p><strong>O escritório de advocacia inteiro no seu computador — organizado, criptografado e offline.</strong></p>
  <p>Clientes, casos, processos, prazos, documentos, petições e financeiro em um só lugar.<br />Feito para a rotina do advogado brasileiro, com o banco e o cofre de documentos na sua própria máquina.</p>

  <p>
    <a href="https://github.com/Duailibe32/JurisFlow/releases/tag/v1.5.0"><img alt="Versão 1.5.0" src="https://img.shields.io/badge/vers%C3%A3o-1.5.0-B08C47?style=for-the-badge" /></a>
    <a href="#-instalação"><img alt="Windows 10 e 11 x64" src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-173653?style=for-the-badge&logo=windows&logoColor=white" /></a>
    <a href="#-privacidade-e-segurança"><img alt="Local-first e criptografado" src="https://img.shields.io/badge/local--first-criptografado-196F68?style=for-the-badge" /></a>
  </p>
  <p>
    <img alt="Testes 109 aprovados" src="https://img.shields.io/badge/testes-109%20aprovados-2E7D32?style=flat-square" />
    <img alt="E2E 5 aprovados" src="https://img.shields.io/badge/E2E-5%20aprovados-2E7D32?style=flat-square" />
    <img alt="npm audit 0 vulnerabilidades" src="https://img.shields.io/badge/npm%20audit-0%20vulnerabilidades-2E7D32?style=flat-square" />
    <img alt="Electron 45" src="https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white" />
    <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" />
    <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  </p>

  <p>
    <a href="#-novidades-da-150">Novidades</a> ·
    <a href="#-instalação">Instalação</a> ·
    <a href="#-galeria">Galeria</a> ·
    <a href="#-funcionalidades">Funcionalidades</a> ·
    <a href="#-privacidade-e-segurança">Segurança</a> ·
    <a href="#-qualidade-e-limites">Qualidade</a> ·
    <a href="#-desenvolvimento">Desenvolvimento</a> ·
    <a href="#-documentação">Documentação</a>
  </p>
</div>

---

## 💡 Por que o JurisFlow

A rotina de um escritório costuma ficar espalhada em planilhas, pastas do Windows, calendários, ferramentas de PDF e mensagens. O JurisFlow junta tudo isso num aplicativo de desktop que **funciona sem internet** e **guarda tudo criptografado no seu computador**.

| 🗂️ Organização | 🔒 Sigilo | ⚖️ Controle humano |
| --- | --- | --- |
| Cliente → caso → processo → documentos, tudo vinculado. Nada fica perdido em pastas soltas. | Banco SQLCipher e cofre AES-256-GCM. Nenhum dado sai da máquina sem a sua autorização. | Prazos, classificações duvidosas e documentos com vários titulares sempre passam pela sua confirmação. |

---

## 🧪 Versão de teste 1.6.0-beta

Esta versão é para teste e ainda não foi publicada.
- **Calculadoras jurídicas:** trabalhista, financeira e previdenciária, com índices oficiais do Banco Central embutidos e exportação em PDF timbrado, Excel e CSV.
- **Andamentos pelo CNJ:** o DataJud é consultado junto com o Diário de Justiça Eletrônico Nacional, então as intimações chegam mesmo quando o DataJud está fora do ar.
- **Visualizador de PDF:** sumário pelos marcadores dos autos, abertura rápida de PDFs grandes e zoom com Ctrl + roda do mouse.

## ✨ Novidades da 1.5.0

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>📁 Explorador de Documentos</h4>
      Pastas virtuais, favoritos, recentes, arquivadas e lixeira, como no Windows — mas com cada arquivo guardado uma única vez no cofre. Importação recursiva de pastas, exportação sem sobrescrever nada e atalhos de teclado (Enter, F2, Delete, Ctrl+F).
    </td>
    <td width="50%" valign="top">
      <h4>🔎 Busca pelo conteúdo</h4>
      Encontre documentos pelo que está <em>escrito</em> neles (camada de texto ou OCR), sem se preocupar com acentos. O trecho encontrado aparece com os termos destacados.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>📄 Visualizador PDF profissional</h4>
      Zoom de 25% a 400%, miniaturas, rolagem contínua, busca com destaque e tela cheia. Ferramentas para extrair, girar, reorganizar, dividir, unir, otimizar para PJe/e-Proc/Meu INSS e aplicar tarja verificada — sempre gerando uma cópia; o original nunca é alterado.
    </td>
    <td valign="top">
      <h4>📝 Revisar antes de gerar</h4>
      Antes de gerar uma peça, uma tela mostra todos os campos com máscaras e validação de CPF, CNPJ e número CNJ. Obrigatórios bloqueiam a geração; opcionais em branco pedem confirmação. Escolha PDF digital, PDF para impressão ou Word.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h4>🧠 Memória de preenchimento</h4>
      O que você digita (vara, comarca, parte contrária…) é lembrado <strong>separadamente para cada cliente e cada processo</strong> e oferecido com um clique na próxima peça. CPF/CNPJ, RG e datas nunca são guardados.
    </td>
    <td valign="top">
      <h4>↩️ Desfazer e sugestões</h4>
      Desfaça até 20 ações seguidas (Ctrl+Z). O Explorador aprende onde você costuma guardar cada tipo de documento e sugere a pasta — nada é movido sem o seu clique. Miniaturas ficam salvas no banco cifrado.
    </td>
  </tr>
</table>

Também na 1.5.0: novo padrão visual com contraste revisado no tema escuro, processos agrupados e filtrados por cliente e comparação automática de telas nos testes. Veja o [CHANGELOG](./CHANGELOG.md) completo.

---

## 📦 Instalação

### 1. Baixe

Acesse a **[Release v1.5.0](https://github.com/Duailibe32/JurisFlow/releases/tag/v1.5.0)** e baixe:

| Arquivo | Para que serve |
| --- | --- |
| `JurisFlow-Setup-1.5.0-x64.exe` | Instalador para Windows 10/11 de 64 bits (~186 MB, funciona offline) |
| `SHA256SUMS.txt` | Hashes para conferir se o download chegou íntegro |

### 2. Confira a integridade (opcional, recomendado)

```powershell
Get-FileHash .\JurisFlow-Setup-1.5.0-x64.exe -Algorithm SHA256
```

O resultado deve ser `2b7505e79e586fbbf5ebed442100d48b2e46727a74777c613812f3bd32229dbd`.

### 3. Instale

O instalador ainda **não tem assinatura digital**, então o Windows SmartScreen pode avisar que o editor é desconhecido. Clique em **Mais informações → Executar assim mesmo**. A instalação é por usuário e não pede permissão de administrador.

### 4. Primeiro uso

1. Preencha seus dados de advogado, OAB e escritório.
2. Escolha a pasta de dados (de preferência **fora** do OneDrive ou de outras pastas sincronizadas).
3. Crie a **senha mestre** e guarde o **Kit de Recuperação Offline** — sem a senha ou o kit, não há como recuperar os dados.

> [!TIP]
> **Já usa uma versão anterior?** Faça um backup `.jfbackup` antes de instalar. Seus dados em `%LOCALAPPDATA%\JurisFlowData\` são preservados, e no primeiro login a 1.5.0 atualiza o banco automaticamente, depois de gravar uma cópia de segurança em `db\backups\pre-migration-*.db`.

Detalhes técnicos de empacotamento e atualização: [INSTALLATION.md](./INSTALLATION.md).

---

## 📸 Galeria

*Capturas reais da versão 1.5.0, feitas pelos testes automatizados com dados 100% fictícios. Clique para ampliar.*

<table>
  <tr>
    <td colspan="2" align="center"><a href="./docs/images/08-explorer.png"><img src="./docs/images/08-explorer.png" alt="Explorador de Documentos com árvore de pastas, lista de arquivos e painel de detalhes" width="100%" /></a><br /><strong>Explorador de Documentos</strong> · pastas por cliente, busca no conteúdo, integridade SHA-256 e versões</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="./docs/images/10-pdf-viewer.png"><img src="./docs/images/10-pdf-viewer.png" alt="Visualizador PDF com busca destacada e painel de ferramentas" width="100%" /></a><br /><strong>Visualizador PDF</strong> · busca com destaque e ferramentas para PJe, e-Proc e Meu INSS</td>
    <td width="50%" valign="top"><a href="./docs/images/11-review-dialog.png"><img src="./docs/images/11-review-dialog.png" alt="Tela Revisar documento com resumo de campos, formato e pré-visualização" width="100%" /></a><br /><strong>Revisar documento</strong> · campos validados, formato, destino e prévia</td>
  </tr>
  <tr>
    <td colspan="2" align="center"><a href="./docs/images/09-explorer-dark.png"><img src="./docs/images/09-explorer-dark.png" alt="Explorador de Documentos no tema escuro" width="100%" /></a><br /><strong>Tema escuro</strong> · claro, escuro ou automático, conforme o Windows</td>
  </tr>
</table>

<details>
<summary><strong>Ver mais telas</strong> (Dashboard, Kanban, Prazos, Triagem, Financeiro, IA e bloqueio — versão 1.1.0)</summary>
<br />
<table>
  <tr>
    <td colspan="2" align="center"><a href="./docs/images/01-dashboard.png"><img src="./docs/images/01-dashboard.png" alt="Dashboard do JurisFlow com indicadores do escritório" width="100%" /></a><br /><strong>Dashboard</strong> · indicadores da rotina, dos prazos e do financeiro</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="./docs/images/02-kanban.png"><img src="./docs/images/02-kanban.png" alt="Quadro Kanban com listas e cartões" width="100%" /></a><br /><strong>Kanban</strong> · cartões, prioridades e etapas</td>
    <td width="50%" valign="top"><a href="./docs/images/03-deadlines.png"><img src="./docs/images/03-deadlines.png" alt="Central de prazos com memória de cálculo" width="100%" /></a><br /><strong>Prazos</strong> · memória de cálculo e confirmação</td>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/04-triage.png"><img src="./docs/images/04-triage.png" alt="Tela de triagem inteligente de documentos" width="100%" /></a><br /><strong>Triagem</strong> · importação, classificação e revisão</td>
    <td valign="top"><a href="./docs/images/05-finance.png"><img src="./docs/images/05-finance.png" alt="Tela do módulo financeiro" width="100%" /></a><br /><strong>Financeiro</strong> · lançamentos, honorários e saldos</td>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/06-ai-assistant.png"><img src="./docs/images/06-ai-assistant.png" alt="Central de IA local" width="100%" /></a><br /><strong>Assistente jurídico</strong> · Ollama local opcional</td>
    <td valign="top"><a href="./docs/images/07-lockscreen.png"><img src="./docs/images/07-lockscreen.png" alt="Tela de bloqueio do JurisFlow" width="100%" /></a><br /><strong>Tela de bloqueio</strong> · acesso protegido por senha mestre</td>
  </tr>
</table>
</details>

---

## 🧭 Como o JurisFlow organiza o escritório

```mermaid
flowchart LR
    A["👤 Cliente<br/>PF ou PJ, CPF/CNPJ validado"] --> B["📂 Caso jurídico<br/>a demanda, desde o 1º atendimento"]
    B --> C["⚖️ Processo<br/>judicial (CNJ) ou administrativo"]
    C --> D["⏰ Prazos e audiências"]
    C --> E["📄 Documentos no cofre"]
    E --> F["📝 Petições e dossiês"]
    D --> G["✅ Confirmação do advogado"]
```

Cada processo pertence a um cliente (por meio do caso). Documentos, prazos, peças e lançamentos financeiros ficam vinculados a essa cadeia, e as listas podem ser filtradas e agrupadas por cliente.

---

## 🧩 Funcionalidades

São **24 módulos** em cinco áreas. Clique para abrir cada uma.

<details>
<summary><strong>📊 Visão geral e rotina</strong></summary>

| Módulo | O que você pode fazer |
| --- | --- |
| Dashboard | Acompanhar indicadores do escritório, saúde dos prazos e panorama financeiro, com widgets personalizáveis. |
| Meu dia | Ver prazos urgentes, compromissos e pendências de revisão em uma só tela. |
| Caixa de entrada | Acessar documentos recebidos, pendências e alertas recuperados. |
| Agenda | Consultar compromissos nas visões mensal, semanal, diária e em linha do tempo. |

</details>

<details>
<summary><strong>⚖️ Fluxo e contencioso</strong></summary>

| Módulo | O que você pode fazer |
| --- | --- |
| Quadros Kanban | Organizar cartões com arrastar e soltar, etiquetas, prioridades e checklists. |
| Clientes | Cadastrar pessoas físicas e jurídicas, validar CPF/CNPJ e receber alertas de duplicidade e conflito de interesses. |
| Atendimentos | Registrar atendimentos e retornos na agenda; anexar áudio só com termo de consentimento. |
| Casos jurídicos | Reunir fatos, provas, estratégias e vínculos com clientes e processos. |
| Processos judiciais | Registrar número CNJ, protocolos e andamentos; consultar o DataJud sob demanda. |
| Processos administrativos | Acompanhar requerimentos em órgãos como INSS e PROCON. |

</details>

<details>
<summary><strong>📁 Documentos e prazos</strong></summary>

| Módulo | O que você pode fazer |
| --- | --- |
| Documentos | Explorador com pastas virtuais, busca pelo conteúdo, visualizador PDF, dossiês com capa, índice e numeração, checklists por tipo de ação e tarja em cópias derivadas. |
| Triagem inteligente | Importar PDFs, imagens, DOCX e TXT em lote ou por pasta; detectar duplicatas por SHA-256; OCR offline em português; revisão humana obrigatória nos casos duvidosos. |
| Central de prazos | Calcular por CPC (dias úteis), Penal, CLT, Administrativo, horas, data fixa ou regime personalizado, com memória de cálculo passo a passo e confirmação pelo advogado. Inclui o Leitor de Intimações. |
| Audiências | Controlar audiências e perícias, com links virtuais e roteiros. |
| Tarefas | Acompanhar atividades internas, subtarefas e checklists. |

</details>

<details>
<summary><strong>✍️ Produção e gestão</strong></summary>

| Módulo | O que você pode fazer |
| --- | --- |
| Petições e modelos | Estúdio com editor A4, papel timbrado, biblioteca de modelos, kits em lote, comparação de versões, revisão pré-geração e exportação em PDF ou DOCX. |
| Assistente jurídico | Consultar documentos com citação de arquivo e página pelo Ollama local, ou usar Gemini, OpenAI ou Claude mediante autorização explícita. |
| Comunicação | Preparar mensagens com modelos e abrir WhatsApp ou e-mail para envio manual. |
| Financeiro | Controlar honorários, parcelas, custas e fluxo de caixa em centavos, separando valores do escritório e de clientes; recibos PDF no cofre. |
| Relatórios | Indicadores por área, produtividade e prazos; exportação em PDF, CSV ou XLSX. |

</details>

<details>
<summary><strong>🛡️ Sistema e segurança</strong></summary>

| Módulo | O que você pode fazer |
| --- | --- |
| Automações | Regras locais para criar tarefas e notificações, com simulação e proteção contra disparos duplicados. |
| Cofre digital | Consultar originais criptografados, verificar integridade e recuperar itens da lixeira. |
| Backup e recuperação | Gerar backups `.jfbackup` criptografados, validar sem restaurar e restaurar com a senha mestre ou o kit de recuperação. |
| Configurações | Dados do escritório, áreas jurídicas, identidade visual, temas, sessão, equipe e auditoria; importar Trello (JSON/CSV) e clientes (CSV/XLSX) com prévia e desfazer. |

</details>

### 🎹 Atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl + K` | Busca global e paleta de comandos (clientes, processos, prazos, modelos e texto de documentos) |
| `Ctrl + N` | Criar novo item |
| `Ctrl + Shift + D` | Abrir a Triagem inteligente |
| `Ctrl + B` | Recolher ou expandir a barra lateral |
| `Ctrl + L` | Bloquear a sessão imediatamente |
| `Ctrl + Z` | Desfazer a última ação no Explorador (até 20) |
| `Ctrl + F` | Buscar no Explorador ou dentro do PDF aberto |

---

## 🌐 Integrações opcionais

Tudo funciona offline. As integrações abaixo só são usadas quando **você** pede.

- **DataJud (CNJ):** em *Processos judiciais*, use **Atualizar Andamentos**. A primeira consulta pede autorização para enviar o número do processo. Andamentos duplicados são descartados e movimentações que podem gerar prazo são sinalizadas — a decisão continua sua.
- **Leitor de Intimações (offline):** cole um recorte ou arraste um PDF, DOCX, TXT ou imagem. O leitor identifica número CNJ, origem (DJEN, PJe, e-Proc, e-SAJ, PROJUDI, DJe), datas e prazo mencionado, e preenche a calculadora para você conferir.
- **Assistente de IA:** desativado por padrão. Com o **Ollama local**, nada sai do computador. Com Gemini, OpenAI ou Claude, cada envio exige consentimento e só a solicitação autorizada é enviada, com defesa contra *prompt injection*.

---

## 🔒 Privacidade e segurança

| Camada | Como o JurisFlow protege |
| --- | --- |
| **Banco de dados** | SQLCipher: o arquivo do banco é ilegível sem a chave. |
| **Documentos** | Originais cifrados com AES-256-GCM no cofre e conferidos por SHA-256. Ferramentas sempre geram cópias. |
| **Senha e sessão** | Senha mestre com derivação scrypt, bloqueio por inatividade, proteção contra tentativas repetidas e desbloqueio rápido opcional pelo Windows (DPAPI). |
| **Recuperação** | Kit de Recuperação Offline e backups `.jfbackup` criptografados, com validação antes de restaurar. |
| **Acesso** | Perfis com permissões (administrador, advogado, estagiário, secretária, financeiro, visualizador) e validação de todas as chamadas internas. |
| **Auditoria** | Trilha de auditoria encadeada, que denuncia alterações indevidas, com registros sem dados sensíveis. |
| **LGPD** | Minimização de dados (a memória de preenchimento nunca guarda CPF/CNPJ, RG ou datas), consentimento explícito e nenhum envio externo silencioso. |

[Segurança](./SECURITY.md) · [Privacidade](./PRIVACY.md) · [Limitações conhecidas](./KNOWN_ISSUES.md)

---

## ✅ Qualidade e limites

Resultados reais da versão 1.5.0, registrados em [TEST_RESULTS.md](./TEST_RESULTS.md):

| Verificação | Resultado |
| --- | --- |
| Testes unitários e de integração (Vitest) | **109 de 109** aprovados em 42 arquivos |
| Testes de ponta a ponta no Electron (Playwright) | **5 de 5** aprovados, incluindo comparação de telas claro/escuro |
| Backup e restauração com a migração `0014` | Busca, miniaturas, memória e pastas preservadas; banco íntegro |
| Permissões, sessão bloqueada e criptografia | Acesso negado aos perfis sem permissão e com sessão bloqueada; nenhum dado em claro no disco |
| Dependências de produção (`npm audit`) | **0** vulnerabilidades |
| Instalador | Conteúdo idêntico ao código publicado; teste do binário empacotado aprovado |

**O que ainda tem limites** (lista completa em [KNOWN_ISSUES.md](./KNOWN_ISSUES.md)):
- O instalador não tem assinatura digital (aviso do SmartScreen).
- PDFs escaneados sem camada de texto não são encontrados pela busca de conteúdo e vão para revisão humana.
- Prazos calculados sem calendário homologado aparecem como **preliminares** e sempre exigem a sua confirmação.
- A instalação em um Windows limpo e a recuperação em outra máquina ainda devem ser conferidas por você.

---

## 🔧 Desenvolvimento

<details>
<summary><strong>Arquitetura e tecnologias</strong></summary>
<br />

```mermaid
flowchart TB
    R["🖥️ Renderer<br/>React 19 · Tailwind · TanStack Query"] -- "IPC validado (Zod + RBAC)" --> P["🔌 Preload<br/>API mínima e tipada"]
    P --> M["⚙️ Main<br/>serviços, auditoria, sessão"]
    M --> DB[("🗄️ SQLCipher<br/>Drizzle · FTS5")]
    M --> V["🔐 Cofre<br/>AES-256-GCM"]
    M --> W["🧵 UtilityProcess<br/>OCR Tesseract.js"]
    M --> PDF["📄 PDF.js · pdf-lib · sharp"]
```

- **Desktop:** Electron 45, electron-vite e electron-builder (NSIS x64).
- **Interface:** React 19, TypeScript `strict` com `noUncheckedIndexedAccess`, Tailwind CSS 4, TanStack Query 5, dnd-kit.
- **Dados:** better-sqlite3-multiple-ciphers (SQLCipher), Drizzle ORM, FTS5 e migrações com backup automático.
- **Documentos:** Tesseract.js (português, offline), PDF.js, pdf-lib e sharp.

[Arquitetura](./ARCHITECTURE.md) · [Banco de dados](./DATABASE_SCHEMA.md) · [Decisões técnicas](./DECISIONS.md)
</details>

<details>
<summary><strong>Rodar, testar e empacotar</strong></summary>
<br />

Requisitos: Windows, Node.js (o ambiente registrado usa a 26.12.1) e, para recompilar módulos nativos, as ferramentas C++ do Visual Studio 2022.

```powershell
npm ci
npm run dev
```

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
```

```powershell
npm run dist:win
```

O instalador é gerado em `release/v1.6.0-beta/`. Os testes usam somente dados fictícios (CPFs e CNPJs matematicamente válidos, mas inventados).
</details>

---

## 📚 Documentação

| Quero… | Documentos |
| --- | --- |
| Usar o aplicativo | [Guia do usuário](./USER_GUIDE.md) · [Instalação](./INSTALLATION.md) · [Limitações](./KNOWN_ISSUES.md) |
| Entender o produto | [Especificação](./PRODUCT_SPEC.md) · [Contexto](./PROJECT_CONTEXT.md) · [Design system](./DESIGN_SYSTEM.md) |
| Explorar a implementação | [Arquitetura](./ARCHITECTURE.md) · [Banco de dados](./DATABASE_SCHEMA.md) · [Decisões técnicas](./DECISIONS.md) |
| Acompanhar a evolução | [Changelog](./CHANGELOG.md) · [Roadmap](./ROADMAP.md) · [Tarefas](./TASKS.md) · [Resultados de testes](./TEST_RESULTS.md) · [Governança](./AGENTS.md) |

---

## 👤 Autoria

<div align="center">
  <p><strong>JurisFlow · Criado e desenvolvido por Duailibe32</strong></p>
  <p>Desenvolvi o JurisFlow para reunir em um só lugar a rotina que vivia espalhada entre planilhas, pastas, calendários e ferramentas de PDF.</p>
  <p><a href="https://github.com/Duailibe32">Duailibe32 no GitHub</a> · <a href="#topo">Voltar ao topo</a></p>
</div>
