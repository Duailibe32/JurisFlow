<div align="center">
  <img src="./docs/images/hero-banner.png" alt="JurisFlow — Intelligent Legal Workspace" width="100%" />

  <h1>JurisFlow</h1>

  <p><strong>Gestão jurídica no Windows, do primeiro atendimento ao acompanhamento processual.</strong></p>
  <p>Organize clientes, casos e processos, acompanhe prazos e transforme arquivos avulsos em um acervo pesquisável. O banco, o cofre e o processamento de documentos ficam no computador do escritório.</p>

  <p>
    <a href="./INSTALLATION.md"><img alt="Windows 10 e 11 x64" src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-0078D4?style=flat-square" /></a>
    <a href="#funcionalidades"><img alt="24 módulos" src="https://img.shields.io/badge/Gest%C3%A3o-24%20m%C3%B3dulos-243B53?style=flat-square" /></a>
    <a href="#privacidade-e-segurança"><img alt="Dados locais e criptografados" src="https://img.shields.io/badge/Dados-locais%20e%20criptografados-16675A?style=flat-square" /></a>
  </p>

  <p>
    <a href="#instalação-no-windows">Instalação</a> ·
    <a href="#galeria">Galeria</a> ·
    <a href="#funcionalidades">Funcionalidades</a> ·
    <a href="#novidades-em-desenvolvimento">Novidades</a> ·
    <a href="#próximas-melhorias">Roadmap</a> ·
    <a href="#documentação">Documentação</a>
  </p>
</div>

## Como o JurisFlow entra na rotina

1. **Receba o cliente.** Registre o atendimento, verifique alertas de duplicidade e conflito de interesses e vincule o caso ao cliente.
2. **Organize as provas.** Importe arquivos em lote, revise a triagem e monte um dossiê PDF com os documentos selecionados. O cofre preserva os originais.
3. **Acompanhe o trabalho.** Distribua tarefas no Kanban, agende audiências e confira o cálculo de cada prazo antes de confirmá-lo.
4. **Cuide do escritório.** Prepare peças e mensagens, acompanhe honorários e valores de clientes e gere backups criptografados.

| Versão | O que você encontra |
| --- | --- |
| **v1.1.0** · Instalador documentado | Gestão jurídica em 24 módulos, triagem documental, cofre criptografado e central de IA opcional. |
| **v1.2.0-dev** · Código em desenvolvimento | Consulta manual ao DataJud e Leitor Offline de Intimações integrado à Central de Prazos. |

[Histórico de versões](./CHANGELOG.md)

## Galeria

Capturas do aplicativo Electron v1.1.0 com dados sintéticos. Clique em uma imagem para ampliá-la.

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
| Processos judiciais | Registrar número CNJ, protocolos e andamentos. Na versão de desenvolvimento, consultar o DataJud sob demanda. |
| Processos administrativos | Acompanhar requerimentos e movimentações de órgãos como INSS e PROCON. |

### Documentos e prazos

| Módulo | O que você pode fazer |
| --- | --- |
| Documentos | Navegar por área, cliente e caso, visualizar PDFs, exportar pastas e montar dossiês com capa, índice e numeração. Aplicar tarjas em cópias derivadas. |
| Triagem inteligente | Importar PDFs, imagens, DOCX e TXT em lote ou por pasta monitorada. Detectar duplicatas por SHA-256 e revisar sugestões de classificação. |
| Central de prazos | Calcular por CPC em dias úteis, Penal, CLT, Administrativo, Horas, Data Fixa ou regime personalizado. Conferir a memória de cálculo e confirmar o resultado. Na versão de desenvolvimento, preencher a calculadora a partir de uma intimação. |
| Audiências | Controlar audiências e perícias, com links virtuais e roteiros. |
| Tarefas | Acompanhar atividades internas, subtarefas e checklists. |

A triagem usa **OCR offline em português nas imagens** e extrai a camada de texto dos PDFs. PDFs escaneados sem texto pesquisável e documentos com baixa confiança ou múltiplos titulares seguem para revisão humana. Na Central de Prazos, cálculos sem calendário homologado são sinalizados como **preliminares**. A confirmação cabe ao advogado.

### Produção e gestão

| Módulo | O que você pode fazer |
| --- | --- |
| Petições e modelos | Usar 14 modelos e 4 blocos reutilizáveis, importar modelos DOCX, revisar campos faltantes e exportar peças em DOCX ou PDF. |
| Assistente jurídico | Consultar documentos com citações por arquivo e página, usando Ollama local ou, mediante consentimento, Gemini, OpenAI ou Claude. |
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

| Atalho | Ação |
| --- | --- |
| `Ctrl + K` | Abrir a busca global FTS5, incluindo texto extraído de documentos |
| `Ctrl + Shift + D` | Abrir a triagem inteligente |
| `Ctrl + B` | Recolher ou expandir a barra lateral |
| `Ctrl + L` | Bloquear a sessão |

## Novidades em desenvolvimento

### DataJud CNJ

A consulta manual à API pública do CNJ está disponível na **v1.2.0-dev**. Em **Processos judiciais**, abra um processo com número CNJ e selecione **Atualizar Andamentos (DataJud)**. A primeira consulta pede autorização para enviar o número do processo.

O JurisFlow importa os andamentos disponíveis no índice público, descarta duplicatas, preenche metadados em branco e sinaliza movimentações que merecem avaliação de prazo. A cobertura depende do índice público do tribunal. O advogado decide se deve abrir um prazo a partir da movimentação. [Histórico do DataJud](./CHANGELOG.md)

### Leitor Offline de Intimações

Em **Central de prazos → Leitor de Intimações**, cole um recorte ou arraste um PDF com texto, DOCX, TXT ou imagem. O leitor identifica dados como número CNJ, origem (DJEN, PJe, e-Proc, e-SAJ, PROJUDI ou DJe), datas de disponibilização, publicação e ciência, prazo mencionado e ato processual, conforme o conteúdo disponível. Quando encontra um processo local com o número extraído, exibe o vínculo com o caso e o cliente.

Confira os campos extraídos e use **Preencher Calculadora &amp; Abrir Novo Prazo**. A confirmação continua sob responsabilidade do advogado. O processamento funciona offline e preserva o arquivo original. [Histórico do leitor](./CHANGELOG.md)

## Assistente jurídico opcional

A IA vem desativada por padrão. A central de dependências detecta o Ollama e a memória disponível, oferece instalação assistida e exibe o progresso do download de modelos. O assistente recupera trechos de documentos locais com citações e aplica verificações contra instruções maliciosas no conteúdo. O uso de provedores na nuvem exige consentimento explícito para o envio. [Guia do usuário](./USER_GUIDE.md)

## Instalação no Windows

O JurisFlow é destinado ao **Windows 10 e 11 de 64 bits**. A documentação registra o instalador NSIS `JurisFlow-Setup-1.1.0-x64.exe`, com interface em português, OCR offline incluído e opção de instalar o Ollama. O instalador documentado pode mostrar um alerta do SmartScreen por falta de assinatura de código. Consulte o guia para gerar o pacote e conferir o SHA-256 do artefato registrado. [Guia de instalação](./INSTALLATION.md)

Na primeira execução, cadastre o escritório, escolha a pasta de dados, defina a senha mestre e guarde o kit de recuperação offline. O diretório de dados padrão é `%LOCALAPPDATA%\JurisFlowData`, separado dos binários para preservar o banco e o cofre durante atualizações e desinstalações. [Configuração inicial](./USER_GUIDE.md#2-configuração-inicial-e-segurança)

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

Para gerar o instalador NSIS x64 em `release/`, execute `npm run dist:win`.

Os resultados registrados para a **v1.2.0-dev** incluem **55 testes Vitest em 25 arquivos** e **1 teste E2E Electron**. O DataJud foi testado com respostas simuladas da API. O Leitor de Intimações tem cobertura unitária e de integração com recortes sintéticos em TXT e PDF. [Resultados de testes](./TEST_RESULTS.md) · [Plano de testes](./TEST_PLAN.md)

## Próximas melhorias

Propostas para evoluir o JurisFlow. O teste prático da **v1.1.0** ajuda a definir a ordem final. Para a próxima entrega, o foco sugerido é **compactar PDFs para protocolo** e **gerar relatórios de andamento para clientes**, aproveitando os fluxos de documentos e processos que já existem.

### Rotina jurídica

| Proposta | O que entregar |
| --- | --- |
| **Compactador de PDF para protocolo** | Criar uma cópia otimizada do dossiê, com metas configuráveis de 1,5 MB, 3 MB ou 5 MB para fluxos como PJe, e-Proc e Meu INSS. Preservar o original no cofre e avisar quando a meta comprometer a legibilidade. |
| **Relatório de andamento para o cliente** | Gerar um PDF em linguagem simples a partir da linha do tempo, com prévia para revisão e abertura assistida do WhatsApp ou e-mail. |
| **Busca opcional por CEP e CNPJ** | Preencher dados cadastrais após consulta autorizada, com prévia antes de aplicar alterações à ficha do cliente. |

### Produtividade

| Proposta | O que entregar |
| --- | --- |
| **Editor visual de petições** | Editar peças com formatação jurídica, citações recuadas, listas, timbre e autocompletar de variáveis como `{{cliente.nome}}`. |
| **Linha do tempo unificada do caso** | Reunir atendimentos, documentos, movimentações, prazos cumpridos, audiências, pagamentos e comunicações. |
| **Criação rápida global** | Abrir formulários de prazo, tarefa ou atendimento com `Ctrl + N`, mantendo o contexto da tela atual. |
| **Controle de horas trabalhadas** | Cronometrar atividades por caso ou tarefa, revisar os registros e converter horas aprovadas em cobrança no Financeiro. |
| **Comparador de minutas e contratos** | Exibir duas versões lado a lado, com inserções e remoções destacadas. |

### Documentos e inteligência artificial

| Proposta | O que entregar |
| --- | --- |
| **Pré-cadastro assistido pela triagem** | Sugerir campos a partir de RG, CNH e comprovantes, além de vínculos e datas do CNIS. Mostrar a origem e exigir revisão antes de gravar os dados. |
| **Fluxos jurídicos guiados no assistente** | Oferecer modelos de tarefa para quesitos de perícia, checklist de impugnação e resumo para reunião, com citações por página e proteção contra instruções maliciosas nos documentos. |

### Distribuição, backups e equipe

| Proposta | O que entregar |
| --- | --- |
| **Backup automático com rotação** | Agendar cópias `.jfbackup` diárias ou semanais, manter as últimas cópias configuradas e avisar na bandeja se houver falha. |
| **Verificador de atualizações via GitHub Releases** | Mostrar novas versões e changelog dentro do app e exigir um backup validado antes de iniciar a atualização. |
| **Modo demonstração sintético** | Criar um escritório fictício em uma área de dados isolada, com opção de limpeza em um clique. |
| **Gestão de usuários do escritório** | Oferecer em Configurações uma interface para gerenciar logins e os seis perfis de acesso existentes. Avaliar sincronização criptografada na rede local em uma futura versão 2.0. |
| **Assinatura Authenticode do instalador** | Assinar os pacotes e identificar o editor no Windows, reduzindo a chance de alertas do SmartScreen. |

## Documentação

| Quero consultar | Documentos |
| --- | --- |
| Usar o aplicativo | [Guia do usuário](./USER_GUIDE.md) · [Instalação no Windows](./INSTALLATION.md) |
| Entender o produto | [Especificação](./PRODUCT_SPEC.md) · [Contexto](./PROJECT_CONTEXT.md) · [Design system](./DESIGN_SYSTEM.md) |
| Explorar a implementação | [Arquitetura](./ARCHITECTURE.md) · [Banco de dados](./DATABASE_SCHEMA.md) · [Decisões técnicas](./DECISIONS.md) |
| Acompanhar o desenvolvimento | [Changelog](./CHANGELOG.md) · [Roadmap](./ROADMAP.md) · [Tarefas](./TASKS.md) · [Governança](./AGENTS.md) |
