# USER_GUIDE.md — Manual do Usuário (`JurisFlow v1.0.0`)

> **Seu escritório. Seus processos. Tudo sob controle.**

---

## 1. Conceitos Fundamentais

O **JurisFlow** funciona **100% offline / local-first** no Windows 10/11 (x64) e organiza a prática jurídica brasileira em três níveis conectados:
1. **Cliente:** pessoa física ou jurídica cadastrada uma única vez (com validação matemática de CPF/CNPJ e alerta automático contra duplicidades e conflito de interesses).
2. **Caso Jurídico:** a demanda concreta do cliente desde o primeiro atendimento (ex.: *Aposentadoria por Idade* ou *Cobrança Indevida*), mesmo antes do protocolo judicial.
3. **Processo (Judicial ou Administrativo):** numeração CNJ (Resolução 65/2008) ou administrativa (INSS, PROCON, órgãos públicos), protocolo e movimentações.

---

## 2. Configuração Inicial e Segurança

1. Ao abrir pela primeira vez, preencha o assistente de configuração: **Nome do advogado**, **OAB/UF**, **Nome do escritório**, telefone/WhatsApp, e-mail e áreas jurídicas ativas.
2. Escolha a pasta local de dados (recomendado manter fora de pastas sincronizadas na nuvem como OneDrive para evitar travamento do SQLite criptografado).
3. Defina sua **Senha Mestre** e **salve em local seguro o seu Kit de Recuperação Offline** (impresso ou em cofre offline). Ele é indispensável para recuperar dados ou restaurar backups em outro PC caso esqueça a senha.
4. Opcionalmente ative o **Desbloqueio Rápido Windows (DPAPI)** em *Configurações -> Segurança & Sessão*.

### Atalhos Principais
- `Ctrl + K`: Paleta de Comandos e **Busca Global instantânea (FTS5)** por clientes, casos, processos, prazos, modelos e **texto OCR de documentos** (sem diferenciação de acentos).
- `Ctrl + Shift + D`: Abrir **Triagem Inteligente**.
- `Ctrl + B`: Recolher/expandir barra lateral.
- `Ctrl + L`: Bloquear o cofre imediatamente (ou aguardar o bloqueio automático por inatividade).

---

## 3. Guia Rápido dos 24 Módulos

### Fluxo Documental, Triagem e PDFs
- **Caixa de Entrada & Triagem Inteligente (`Ctrl+Shift+D`):** arraste lotes de PDFs, imagens (`.png`, `.jpg`, `.tiff`, `.webp`), `.docx` ou `.txt`. O JurisFlow preserva os originais cifrados (`AES-256-GCM`), detecta duplicatas via SHA-256, executa OCR offline em português (`tesseract.js`) em processo isolado e envia documentos ambíguos ou com múltiplos titulares obrigatoriamente para **Revisão Humana**.
- **Documentos & Cofre Digital:** navegue pela árvore *Área Jurídica -> Cliente -> Caso -> Subpastas `01` a `10`*, visualize PDFs localmente, gere **Dossiês PDF** (com capa, índice, numeração, divisão automática por MB e pacote ZIP), aplique **Tarja Definitiva Verificada** (rasterização + verificação de zero texto residual) e exporte pastas para o Windows Explorer.

### Gestão Jurídica, Prazos e Agenda
- **Dashboard Executivo & Meu Dia:** acompanhe indicadores reais do banco (clientes, processos, prazos, audiências, backup, pendências e saldos financeiros), personalizando os widgets visíveis.
- **Clientes, Atendimentos, Casos, Processos, Kanban & Tarefas:** controle quadros Kanban estilo Trello (arraste entre colunas, crie etiquetas e checklists), registre **Atendimentos** com retorno sincronizado à Agenda e anexo de áudio **estritamente opt-in** mediante termo de consentimento.
- **Agenda, Central de Prazos & Audiências:** utilize a calculadora multi-regime (`CPC Dias Úteis`, `Penal`, `CLT`, `Administrativo`, `Horas`, `Data Fixa`, `Personalizado`) com memória passo a passo, alerta automático **Preliminar** sem calendário homologado e **confirmação humana obrigatória** pelo advogado. Alertas são disparados localmente via Bandeja Windows (`Tray`) e recuperados ao religar o computador.

### Produtividade, Financeiro, Automações e IA
- **Petições e Modelos:** utilize os **14 modelos editáveis** e **4 blocos reutilizáveis**, importe arquivos `.docx` (`{{variavel}}`), confira campos sinalizados como `[CAMPO FALTANTE: ...]` pelo **Verificador de Consistência** e exporte em `.docx` ou `.pdf`.
- **Comunicação Assistida:** prepare mensagens por modelo e abra diretamente via link oficial (`https://wa.me/...` ou `mailto:`), confirmando o envio manualmente no histórico (zero automação clandestina).
- **Importadores (`Configurações -> Importações`):** importe quadros do Trello (JSON/CSV) com pré-visualização, deduplicação e botão **Desfazer (Undo)**, além de planilhas de clientes (CSV/XLSX).
- **Financeiro & Relatórios:** controle honorários parcelados e lançamentos em centavos inteiros separando rigorosamente **Escritório (`office`)** e **Valores de Clientes (`client_funds`)**, gere **Recibos PDF** cifrados no Cofre e exporte Livro-Caixa e Relatórios em **PDF, CSV e XLSX**.
- **Automações Locais:** crie ou habilite regras internas (criação de tarefa/notificação) com chave de **idempotência** e simulação prévia em **Modo de Teste (Dry-Run)**, sem disparos externos.
- **Assistente Jurídico (IA Opcional):** desabilitado por padrão; permite conectar **Ollama local** ou **Gemini/OpenAI/Claude** sob consentimento explícito por envio, com recuperação RAG por página/arquivo e proteção anti-*Prompt Injection*.

---

## 4. Backup e Recuperação Segura

1. Em **Backup e Recuperação**, gere cópias completas `.jfbackup` (SQLCipher + Cofre + Configurações + Manifesto SHA-256 cifrado em AES-256-GCM) para um disco externo ou pasta dedicada.
2. Utilize **Validar Backup (Dry-Run)** periodicamente para checar a integridade antes de precisar restaurar.
3. Para restaurar em uma nova instalação ou pasta limpa, utilize sua **Senha Mestre** ou seu **Kit de Recuperação Offline**.
