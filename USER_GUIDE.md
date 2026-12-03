# USER_GUIDE.md — Manual do Usuário (`JurisFlow v1.6.0-beta`)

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

## 3. Guia Rápido dos 25 Módulos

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

## 3.0 Novidades da versão 1.6.0-beta

### Calculadoras

Abra **Calculadoras** no menu *Produção & Gestão*.
1. **Escolha a aba.** As opções são *Trabalhista* (rescisão, horas extras e correção), *Financeira* (atualização de débito, art. 523, Price/SAC) ou *Previdenciária* (tempo de contribuição, regras da EC 103, RMI e atrasados).
2. **Preencha os dados e clique em Calcular.** O resultado mostra os totais, cada parcela da memória de cálculo, as regras aplicadas e os índices usados. **Confira sempre antes de usar.**
3. **Salve o cálculo.** Dê um título e, se quiser, vincule-o a um cliente, caso ou processo. Depois de salvo, exporte em **PDF timbrado**, **Excel** ou **CSV**.
4. **Consulte os salvos.** A aba *Cálculos salvos* lista tudo; ali você abre, edita ou exclui. A exclusão tem "Desfazer".
5. **Mantenha os índices em dia.** O topo da tela mostra a versão e o último mês da tabela. **Atualizar índices** consulta o Banco Central só depois que você marca a autorização. Nenhum dado de cliente é enviado.

### Andamentos pelo CNJ (DataJud + Diário de Justiça Eletrônico)
- No processo, clique em **Atualizar Andamentos (CNJ)**. Só o número CNJ é enviado, depois da sua autorização.
- O app consulta ao mesmo tempo o **DataJud** (andamentos) e o **Diário de Justiça Eletrônico Nacional** (intimações publicadas). Se o DataJud estiver fora do ar ou ainda não tiver o processo, as intimações chegam mesmo assim, com o selo **DJEN** e a sugestão de prazo.
- Em cada intimação, use **Ler texto completo** e **Abrir documento no tribunal**. Este segundo link abre no navegador.

### Intimações pela OAB (Caixa de entrada → Intimações)
1. Abra **Caixa de entrada** e depois a aba **Intimações (DJEN)**.
2. Confira a OAB sugerida (vem do seu cadastro) ou adicione outras com número e UF.
3. Marque a autorização e clique em **Ligar monitoramento**. São enviados ao CNJ só a OAB e os números CNJ.
4. A partir daí, o app faz uma checagem por dia enquanto estiver aberto e desbloqueado. Use **Verificar agora** quando quiser consultar na hora.
5. Em cada intimação:
   - **Criar prazo** calcula o vencimento, e o prazo fica pendente da sua confirmação.
   - **Criar audiência** aparece quando o texto designa uma audiência. Confira data, hora e modalidade antes de salvar.
   - **Arquivar** tira a intimação da lista.
6. Se a intimação for de um processo cadastrado, ela é ligada a ele sozinha e aparece nas movimentações. Nas movimentações do processo também aparece **Criar audiência** quando houver audiência designada.

### Visualizador de PDF
- **Sumário:** se o PDF tiver marcadores, como os autos do PJe, a aba *Sumário* lista as peças; clique para ir direto à página.
- **Zoom:** **Ctrl + roda do mouse** amplia ou reduz, e o modo de zoom escolhido vale para os próximos documentos.
- **Autos grandes:** abrem na hora, mesmo com centenas de páginas.
- **Imagens digitalizadas:** podem ser giradas na tela, e o arquivo original não muda.

## 3.1 Novidades da versão 1.5.0

### Explorador de Documentos (`Documentos → Explorador de Documentos`)
- **Navegação:** à esquerda, Todos, Recentes, Favoritos, Clientes (com as subpastas 01–10), Pastas personalizadas, Arquivadas, Documentos do escritório e Lixeira. Os painéis laterais podem ser redimensionados (arraste a borda) ou recolhidos.
- **Pastas personalizadas:** "Nova pasta" cria pastas e subpastas. Pastas são apenas organização: o arquivo continua único e protegido no cofre. Uma pasta criada dentro de um cliente só aceita documentos desse cliente.
- **Organizar:** selecione (Ctrl/Shift + clique, Ctrl+A) e use "Adicionar à pasta", "Mover" ou arraste para uma pasta da árvore (segure Ctrl para copiar).
- **Desfazer várias ações:** o botão de desfazer (com contador) e `Ctrl+Z` revertem, uma a uma, as últimas 20 ações: adicionar, mover ou retirar documentos, renomear, mover, arquivar ou excluir pastas e enviar documentos à Lixeira.
- **Busca pelo conteúdo:** com "No conteúdo" marcado, a busca também procura no **texto** dos documentos (camada de texto ou OCR), ignorando acentos — ex.: "cláusula rescisória". O trecho encontrado aparece abaixo do nome, com os termos destacados.
- **Sugestões de pasta:** no painel de detalhes, o Explorador sugere pastas com base no tipo do documento e em **onde você costuma guardar** documentos do mesmo cliente e tipo. Nunca sugere pasta de outro cliente; nada é movido sem o seu clique.
- **Miniaturas:** ficam guardadas no banco criptografado; reabrir pastas grandes é mais rápido.
- **Atalhos:** Enter abre, F2 renomeia, Delete envia à Lixeira (com confirmação), Ctrl+F busca, Esc limpa a seleção.
- **Importar:** "Importar arquivos", "Importar pasta (recursiva)" ou arraste arquivos do Windows — tudo passa pela Triagem para revisão humana.
- **Exportar:** documento ou pasta inteira para uma pasta do Windows; nada é sobrescrito. A cópia exportada deixa de estar protegida pelo cofre.

### Visualizador PDF
- Zoom de 25% a 400%, ajustar à largura/altura/página, tamanho real, rolagem contínua ou página a página, miniaturas, ir para página, girar a visualização (não altera o arquivo), selecionar/copiar texto, pesquisar com destaque (Ctrl+F), propriedades e tela cheia.
- "Ferramentas PDF" abre um painel lateral: extrair, girar, reorganizar, dividir, unir (Montador de Dossiês), otimizar para PJe/e-Proc/Meu INSS, tarja definitiva verificada e exportar. Toda ferramenta gera um **novo derivado**; o original é preservado.

### Revisar documento (Petições e modelos → Revisar e Gerar)
- Campos agrupados por categoria com máscaras e validação. Campos obrigatórios (*) bloqueiam a geração; opcionais em branco exigem confirmação.
- Valores do cadastro aparecem preenchidos; digitar substitui **apenas neste documento**, a menos que você escolha "atualizar o cadastro" (com confirmação).
- Escolha PDF Digital, PDF para impressão ou Word DOCX e o destino. O aviso de sucesso só aparece após o arquivo ser realmente gerado.
- **Memória de campos:** o que você digita em campos que não vêm do cadastro (parte contrária, vara, comarca, cidade…) é lembrado separadamente para cada cliente e cada processo — o que você digitou no processo A não aparece no processo B, nem para outro cliente. No próximo documento do mesmo cliente e processo aparece "Usar o último valor" em cada campo e "Usar valores lembrados" no topo. CPF/CNPJ, RG e datas nunca são lembrados.

### Processos por cliente
- Todo processo pertence a um cliente (por meio do caso jurídico). Em **Processos judiciais/administrativos** a lista é agrupada por cliente e pode ser filtrada por cliente.

### Excluir um processo
- Abra o processo em **Processos judiciais/administrativos** e clique em **Excluir** (ao lado do valor da causa). A confirmação mostra o cliente e quantos prazos, audiências, documentos e movimentações estão ligados a ele.
- O processo sai da lista, mas nada é apagado de vez: prazos, audiências e documentos continuam guardados. Logo após excluir aparece **Desfazer**.

### Consulta DataJud (CNJ)
- Se o servidor do CNJ estiver sobrecarregado ou lento, o app tenta de novo sozinho (até 3 vezes) e, se não conseguir, explica em português. Tente mais tarde: é uma limitação do CNJ.
- Processos recém-distribuídos ou ainda não protocolados podem demorar alguns dias para aparecer no DataJud.

### Papel timbrado
- **Formatos aceitos:** Word (`.docx`), PDF, PNG, JPG e SVG.
- **Feito no Word:** as imagens do cabeçalho, do rodapé e a marca d'água são importadas nas mesmas posições, com as margens do seu arquivo. Funciona para gerar em PDF e em Word.
- **PDF/PNG/JPG:** o app mede onde o cabeçalho termina e onde o rodapé começa e ajusta as margens. Ao escolher o timbrado no Studio, as margens do documento passam a ser as dele (dá para mudar depois).
- Timbrado importado em **PDF** só sai em documentos gerados em **PDF**; no Word o app avisa que o timbrado não foi aplicado.

### Selecionar vários documentos
- Em **Documentos**, marque a caixa ao lado de cada arquivo (não precisa segurar Ctrl). Com Shift, marca o intervalo. A caixa do cabeçalho (ou "Todos") seleciona tudo o que está visível.

## 4. Backup e Recuperação Segura

1. Em **Backup e Recuperação**, gere cópias completas `.jfbackup` (SQLCipher + Cofre + Configurações + Manifesto SHA-256 cifrado em AES-256-GCM) para um disco externo ou pasta dedicada.
2. Utilize **Validar Backup (Dry-Run)** periodicamente para checar a integridade antes de precisar restaurar.
3. Para restaurar em uma nova instalação ou pasta limpa, utilize sua **Senha Mestre** ou seu **Kit de Recuperação Offline**.
