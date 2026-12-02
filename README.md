<a name="topo"></a>
<div align="center">
  <img src="./docs/images/hero-banner.png" alt="JurisFlow — Intelligent Legal Workspace" width="100%" />

  <h1>JurisFlow</h1>

  <p><strong>Gestão jurídica local para Windows</strong></p>
  <p>Do primeiro atendimento ao protocolo. Reúna clientes, processos, prazos e documentos em um espaço de trabalho, com banco e cofre no próprio computador.</p>

  <p>
    <a href="#instalação-no-windows"><img alt="Windows x64" src="https://img.shields.io/badge/Windows-x64-173653?style=flat-square" /></a>
    <a href="./docs/definitive-release/RELEASE_CANDIDATE_REPORT.md"><img alt="Versão candidata 1.3.0-rc.1" src="https://img.shields.io/badge/Candidato-1.3.0--rc.1-B08C47?style=flat-square" /></a>
    <a href="#privacidade-e-segurança"><img alt="Cofre local criptografado" src="https://img.shields.io/badge/Cofre-local%20criptografado-196F68?style=flat-square" /></a>
  </p>

  <p>
    <a href="#instalação-no-windows">Instalação</a> ·
    <a href="#galeria">Galeria</a> ·
    <a href="#funcionalidades">Funcionalidades</a> ·
    <a href="#validação-e-limites">Validação</a> ·
    <a href="#documentação">Documentação</a> ·
    <a href="#autoria">Autoria</a>
  </p>
</div>

---

## Instalação no Windows

**Candidato disponível para ensaio · 1.3.0-rc.1**

| Item | Detalhes |
| --- | --- |
| **Plataforma** | Windows x64 |
| **Instalador local** | `release/personal-1.3.0-rc.1/JurisFlow-Setup-1.3.0-rc.1-x64.exe` |
| **Integridade** | Compare o SHA-256 com `SHA256SUMS.txt` na mesma pasta |
| **Status** | Candidato para uso pessoal, sem assinatura Authenticode. A instalação em Windows limpo ainda precisa ser validada. |

Faça o primeiro ensaio em um ambiente isolado com dados sintéticos. No assistente inicial, escolha a pasta local, defina a senha mestre e guarde o kit de recuperação offline. Para ensaiar uma recuperação, use uma cópia do backup e uma pasta vazia separada.

[Relatório do candidato e SHA-256](./docs/definitive-release/RELEASE_CANDIDATE_REPORT.md) · [Guia do usuário](./USER_GUIDE.md)

## Como o JurisFlow entra na rotina

| Da entrada ao andamento | Do controle à entrega |
| --- | --- |
| **Atendimento e casos**<br>Registre o cliente, confira alertas de duplicidade e conflito de interesses e reúna o histórico do caso. | **Agenda e prazos**<br>Organize tarefas no Kanban, agende audiências e confira a memória de cálculo antes de confirmar um prazo. |
| **Provas e dossiês**<br>Importe arquivos em lote, revise a classificação e monte dossiês PDF. O cofre preserva os originais. | **Produção e financeiro**<br>Prepare peças e mensagens, acompanhe honorários e valores de clientes e mantenha backups criptografados. |

## Galeria

*Interface da versão 1.1.0, com dados sintéticos. Clique em uma captura para ampliar.*

<table>
  <tr>
    <td colspan="2" align="center"><a href="./docs/images/01-dashboard.png"><img src="./docs/images/01-dashboard.png" alt="Dashboard do JurisFlow com indicadores do escritório" width="100%" /></a><br /><strong>Dashboard</strong> · Indicadores da rotina, dos prazos e do financeiro</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="./docs/images/02-kanban.png"><img src="./docs/images/02-kanban.png" alt="Quadro Kanban com listas e cartões" width="100%" /></a><br /><strong>Kanban</strong> · Cartões, prioridades e etapas do trabalho</td>
    <td width="50%" valign="top"><a href="./docs/images/03-deadlines.png"><img src="./docs/images/03-deadlines.png" alt="Central de prazos com memória de cálculo" width="100%" /></a><br /><strong>Prazos</strong> · Memória de cálculo e confirmação</td>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/04-triage.png"><img src="./docs/images/04-triage.png" alt="Tela de triagem inteligente de documentos" width="100%" /></a><br /><strong>Triagem</strong> · Importação, classificação e fila de revisão</td>
    <td valign="top"><a href="./docs/images/05-finance.png"><img src="./docs/images/05-finance.png" alt="Tela do módulo financeiro" width="100%" /></a><br /><strong>Financeiro</strong> · Lançamentos, honorários e saldos</td>
  </tr>
</table>

<details>
<summary>Ver a central de IA e a tela de bloqueio</summary>

<table>
  <tr>
    <td width="50%" valign="top"><a href="./docs/images/06-ai-assistant.png"><img src="./docs/images/06-ai-assistant.png" alt="Central de dependências de IA local" width="100%" /></a><br /><strong>Assistente jurídico</strong> · Configuração opcional do Ollama</td>
    <td width="50%" valign="top"><a href="./docs/images/07-lockscreen.png"><img src="./docs/images/07-lockscreen.png" alt="Tela de bloqueio e desbloqueio do JurisFlow" width="100%" /></a><br /><strong>Tela de bloqueio</strong> · Acesso ao espaço de trabalho</td>
  </tr>
</table>

</details>

## Funcionalidades

Os 24 módulos são organizados em cinco áreas. Abra o catálogo para consultar cada fluxo.

<details>
<summary><strong>Ver todos os módulos</strong></summary>

### Visão geral e rotina

| Módulo | O que você pode fazer |
| --- | --- |
| Dashboard | Acompanhar indicadores do escritório, saúde dos prazos e panorama financeiro. |
| Meu dia | Reunir prazos urgentes, compromissos e pendências de revisão. |
| Caixa de entrada | Acessar documentos recebidos, pendências e alertas recuperados. |
| Agenda | Consultar compromissos em visualizações mensal, semanal, diária e em linha do tempo. |

### Fluxo e contencioso

| Módulo | O que você pode fazer |
| --- | --- |
| Quadros Kanban | Organizar cartões em listas configuráveis com arrastar e soltar, etiquetas, prioridades e checklists. |
| Clientes | Cadastrar pessoas físicas e jurídicas, validar CPF/CNPJ e verificar alertas de duplicidade e conflito de interesses. |
| Atendimentos | Registrar atendimentos e retornos na agenda e anexar áudio mediante consentimento. |
| Casos jurídicos | Reunir fatos, provas, estratégias e vínculos com clientes e processos. |
| Processos judiciais | Registrar número CNJ, protocolos e andamentos e consultar o DataJud sob demanda. |
| Processos administrativos | Acompanhar requerimentos e movimentações de órgãos como INSS e PROCON. |

### Documentos e prazos

| Módulo | O que você pode fazer |
| --- | --- |
| Documentos | Navegar por área, cliente e caso, visualizar PDFs, exportar pastas e montar dossiês com capa, índice e numeração. Aplicar tarjas em cópias derivadas. |
| Triagem inteligente | Importar PDFs, imagens, DOCX e TXT em lote ou por pasta monitorada. Detectar duplicatas por SHA-256 e revisar sugestões de classificação. |
| Central de prazos | Calcular por CPC em dias úteis, Penal, CLT, Administrativo, Horas, Data Fixa ou regime personalizado. Conferir a memória de cálculo e confirmar o resultado ou preencher a calculadora a partir de uma intimação. |
| Audiências | Controlar audiências e perícias, com links virtuais e roteiros. |
| Tarefas | Acompanhar atividades internas, subtarefas e checklists. |

A triagem usa **OCR offline em português nas imagens** e extrai a camada de texto dos PDFs. PDFs escaneados sem texto pesquisável e documentos com baixa confiança ou múltiplos titulares seguem para revisão humana. Na Central de Prazos, cálculos sem calendário homologado são sinalizados como **preliminares**. A confirmação cabe ao advogado.

### Produção e gestão

| Módulo | O que você pode fazer |
| --- | --- |
| Petições e modelos | Usar 14 modelos e 4 blocos reutilizáveis, importar modelos DOCX, revisar campos faltantes e exportar peças em DOCX ou PDF. |
| Assistente jurídico | Consultar documentos com citações pelo Ollama local ou usar Gemini, OpenAI ou Claude para analisar a solicitação autorizada. |
| Comunicação | Preparar mensagens com modelos e abrir WhatsApp ou e-mail para envio manual. |
| Financeiro | Controlar honorários, parcelas, custas e fluxo de caixa em centavos, com saldos separados para o escritório e para clientes e recibos PDF no cofre. |
| Relatórios | Acompanhar indicadores por área, produtividade e prazos. Exportar relatórios e livro-caixa em PDF, CSV ou XLSX conforme a opção disponível. |

### Sistema e segurança

| Módulo | O que você pode fazer |
| --- | --- |
| Automações | Configurar regras locais para criação de tarefas e notificações, com simulação e prevenção de disparos duplicados. |
| Cofre digital | Consultar originais criptografados, verificar integridade e recuperar itens da lixeira. |
| Backup e recuperação | Gerar backups criptografados `.jfbackup`, validar a integridade e restaurar com a senha mestre ou o kit de recuperação. |
| Configurações | Gerenciar dados do escritório, áreas jurídicas, temas, sessão e auditoria. Importar quadros Trello (JSON/CSV) e clientes (CSV/XLSX) com prévia e opção de desfazer lotes. |

</details>

### Atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl + K` | Abrir a busca global FTS5, incluindo texto extraído de documentos |
| `Ctrl + Shift + D` | Abrir a triagem inteligente |
| `Ctrl + B` | Recolher ou expandir a barra lateral |
| `Ctrl + L` | Bloquear a sessão |

## Integrações opcionais

### DataJud CNJ

Em **Processos judiciais**, abra um processo com número CNJ e selecione **Atualizar Andamentos (DataJud)**. A primeira consulta pede autorização para enviar o número do processo.

O JurisFlow importa os andamentos disponíveis no índice público, descarta duplicatas, preenche metadados em branco e sinaliza movimentações que merecem avaliação de prazo. A cobertura depende do índice público do tribunal. O advogado decide se deve abrir um prazo a partir da movimentação. [Histórico do DataJud](./CHANGELOG.md)

### Leitor Offline de Intimações

Em **Central de prazos → Leitor de Intimações**, cole um recorte ou arraste um PDF com texto, DOCX, TXT ou imagem. O leitor identifica dados como número CNJ, origem (DJEN, PJe, e-Proc, e-SAJ, PROJUDI ou DJe), datas de disponibilização, publicação e ciência, prazo mencionado e ato processual, conforme o conteúdo disponível. Quando encontra um processo local com o número extraído, exibe o vínculo com o caso e o cliente.

Confira os campos extraídos e use **Preencher Calculadora &amp; Abrir Novo Prazo**. A confirmação continua sob responsabilidade do advogado. O processamento funciona offline e preserva o arquivo original. [Histórico do leitor](./CHANGELOG.md)

## Assistente jurídico opcional

A IA vem desativada por padrão. Com o **Ollama local**, o assistente pode consultar trechos dos documentos selecionados e citar arquivo e página. Ao autorizar um provedor na nuvem, você envia a solicitação digitada e as instruções do tipo de análise. Documentos, nomes e resumos do caso ficam fora do envio automático. [Guia do usuário](./USER_GUIDE.md)

## Privacidade e segurança

- **Banco e arquivos cifrados.** SQLCipher protege o banco e AES-256-GCM protege os originais no cofre. O SHA-256 permite conferir a integridade dos arquivos.
- **Sessão e recuperação.** A senha mestre usa derivação com scrypt. O aplicativo oferece bloqueio por inatividade, desbloqueio rápido opcional via Windows DPAPI e kit de recuperação offline.
- **Acesso e auditoria.** O aplicativo usa controle de acesso por função, validação Zod nos canais IPC e trilha de auditoria encadeada.
- **Processamento local.** OCR, busca e gestão do escritório funcionam offline. DataJud, provedores de IA em nuvem e abertura de canais de comunicação dependem de ação do usuário.

[Segurança](./SECURITY.md) · [Privacidade](./PRIVACY.md) · [Limitações conhecidas](./KNOWN_ISSUES.md)

## Desenvolvimento

O projeto usa **Electron**, **React**, **TypeScript strict**, **Vite** e **Tailwind CSS**. O processo principal expõe operações à interface pelo preload e executa o OCR em um `UtilityProcess`. A persistência usa **SQLCipher**, **Drizzle** e **FTS5**. O processamento de arquivos usa **Tesseract.js**, **PDF.js** e **pdf-lib**. [Arquitetura](./ARCHITECTURE.md) · [Banco de dados](./DATABASE_SCHEMA.md)

No Windows, use Node.js e npm. O ambiente registrado usa Node.js 26.12.1. As ferramentas C++ do Visual Studio 2022 são usadas quando é preciso recompilar módulos nativos. [Ambiente do projeto](./PROJECT_CONTEXT.md)

~~~powershell
npm ci
npm run dev
~~~

~~~powershell
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
~~~

Para empacotar localmente, execute `npm run dist:win -- --publish never`. A configuração padrão gera o instalador em `release/personal-candidate/`.

## Validação e limites

| Verificação do candidato | Resultado |
| --- | --- |
| Testes unitários e de integração | **88 passaram** em 38 arquivos |
| Playwright no Electron | **1 passou**, cobrindo cadastro, backup e reabertura |
| Empacotamento | NSIS x64 gerado. Workers de OCR e PDF conferidos |

- **Prazos.** Confira a memória de cálculo, o calendário e a data final antes de confirmar. Alertas são processados com a sessão ativa. Alertas atrasados são recuperados no desbloqueio.
- **Documentos.** Imagens podem passar pelo OCR offline em português. PDFs escaneados sem texto utilizável seguem para revisão humana.
- **Recuperação.** A restauração por kit foi verificada com dados sintéticos. A recuperação em outra máquina e a entrega nativa de alertas após suspensão ainda precisam ser validadas.

[Resultados de testes](./docs/definitive-release/TEST_REPORT.md) · [Correções e pendências](./docs/definitive-release/FIX_TRACKER.md)

## Documentação

| Quero consultar | Documentos |
| --- | --- |
| Usar o aplicativo | [Guia do usuário](./USER_GUIDE.md) · [Relatório do candidato Windows](./docs/definitive-release/RELEASE_CANDIDATE_REPORT.md) |
| Entender o produto | [Especificação](./PRODUCT_SPEC.md) · [Contexto](./PROJECT_CONTEXT.md) · [Design system](./DESIGN_SYSTEM.md) |
| Explorar a implementação | [Arquitetura](./ARCHITECTURE.md) · [Banco de dados](./DATABASE_SCHEMA.md) · [Decisões técnicas](./DECISIONS.md) |
| Acompanhar o desenvolvimento | [Changelog](./CHANGELOG.md) · [Roadmap](./ROADMAP.md) · [Tarefas](./TASKS.md) · [Governança](./AGENTS.md) |

---

## Autoria

<div align="center">
  <p><strong>JurisFlow · Criado e desenvolvido por Duailibe32</strong></p>
  <p>Desenvolvi o JurisFlow para reunir em um só lugar a rotina que vivia espalhada entre planilhas, pastas, calendários e ferramentas de PDF.</p>
  <p><a href="https://github.com/Duailibe32">Duailibe32 no GitHub</a> · <a href="#topo">Voltar ao topo</a></p>
</div>
