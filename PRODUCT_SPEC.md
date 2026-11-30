# PRODUCT_SPEC.md — Especificação Funcional do JurisFlow

## 1. Identidade do Produto
- **Nome:** JurisFlow
- **Subtítulo:** Intelligent Legal Workspace
- **Slogan:** *Seu escritório. Seus processos. Tudo sob controle.*
- **Idioma:** Português Brasileiro (100% da interface, mensagens, datas `dd/MM/yyyy`, moeda `R$`, máscaras CPF/CNPJ/CEP/telefone/CNJ).
- **Plataforma Alvo:** Windows 10 e Windows 11 (64 bits), funcionamento local-first e offline para todo o núcleo essencial.

---

## 2. Escopo por Fases: MVP v1.0 vs Pós-MVP

Para garantir entrega sólida sem dispersão, o produto é dividido em **MVP Operacional v1.0** (Fases 1 a 5 + empacotamento Windows da Fase 9) e **Expansão Avançada** (Fases 6, 7, 8 e polimento comercial da Fase 9):

### 2.1 Núcleo MVP v1.0 (Utilização Real Imediata pelo Advogado)
Atende integralmente todos os 22 critérios da Seção 41 e o Cenário Integrado da Seção 42:
- **Fundação & Segurança:** assistente de primeira utilização, senha local + criptografia do cofre/banco, bloqueio automático por inatividade, recuperação por chave offline, RBAC no backend.
- **Gestão Jurídica Central:** Cadastro de Clientes (PF/PJ, CPF/CNPJ validado, detecção de duplicidade e conflito de interesses), Áreas Jurídicas, Casos Jurídicos, Processos Judiciais/Administrativos (registro manual de protocolo e movimentações), Quadros Kanban estilo Trello (arrastar e soltar + visualizações lista/tabela/calendário), Tarefas, Dashboard executivo (dados reais) e Meu Dia.
- **Diferencial Prioritário — Documentos Inteligentes:** Central de Importação (drag-and-drop, pastas, lote misto, pasta monitorada opcional), Preservação de originais + SHA-256 + deduplicação, OCR local offline (`por`), Classificação de 30 tipos documentais com confiança estimada, Extração estruturada, Detecção de múltiplos titulares (sem auto-vinculação arriscada), Fila Visual de Revisão Humana, Organização Automática por Área -> Cliente -> Caso -> Subpastas `01..10`, Exportação para pastas reais do Windows, Checklists editáveis por tipo de ação com completude e solicitação de faltantes, Central de PDFs + Montador de Dossiês + Tarja Definitiva verificada.
- **Agenda, Prazos & Notificações:** Agenda (mensal/semanal/diária/linha do tempo), Calculadora de Prazos multi-regime (CPC, Penal, CLT, Administrativo, Horas, Data fixa) com feriados/recessos/suspensões e confirmação humana obrigatória, Notificações nativas Windows, Bandeja do sistema, inicialização opcional e recuperação de alertas após reinício.
- **Confiabilidade:** Auditoria encadeada, Lixeira recuperável, Backup criptografado com verificação de integridade e Restauração validada, Instalador Windows NSIS.

### 2.2 Módulos Pós-MVP (Fases 6 a 8)
- **Fase 6 — Produtividade Jurídica:** Atendimento estruturado (ficha + áudio opt-in com consentimento), Gerador de Documentos DOCX/PDF com variáveis do escritório, Biblioteca de Petições com revisão de consistência, Busca Global `Ctrl+K` com FTS5 abrangendo texto OCR, Comunicação WhatsApp (preparo sem envio automático clandestino), Importador JSON/CSV do Trello e clientes CSV/Excel.
- **Fase 7 — Financeiro & Automações:** Honorários (contratuais/sucumbenciais/êxito/consulta), separação escritório vs valores de cliente, fluxo de caixa em centavos inteiros, recibos, relatórios PDF/CSV/XLSX, Motor de Automações com idempotência, logs e modo de teste.
- **Fase 8 — Assistente Jurídico IA:** Camada agnóstica (Ollama local, Gemini, OpenAI, Claude — 100% opcional), RAG sobre documentos autorizados com citação arquivo/página, distinção fato vs inferência, defesa contra prompt injection.

---

## 3. Assistente de Configuração Inicial (Onboarding)

Na primeira execução, um wizard guiado em etapas coleta e persiste em `office_settings` e `app_settings`:
1. **Identidade Profissional:** nome do advogado, número da OAB + UF, nome do escritório, CPF ou CNPJ (opcional), endereço profissional, telefone, WhatsApp, e-mail, logotipo (imagem local), assinatura visual, cabeçalho e rodapé padrão.
2. **Atuação & Identificação:** áreas jurídicas ativas iniciais (Previdenciário, Consumidor, Família, Cível, Trabalhista, Criminal, Administrativo, Tributário, Empresarial, Militar + customizadas), fuso horário (`America/Sao_Paulo` padrão), formato de identificação de clientes (ex.: `CLI-0001`).
3. **Armazenamento & Segurança:** diretório de dados/cofre (bloqueando ou alertando contra pastas sincronizadas como OneDrive), diretório de backup, criação de senha mestre, opção de desbloqueio rápido Windows (DPAPI), exibição e confirmação de guarda do **Kit de Recuperação Offline**.
4. **Preferências:** regras padrão de notificações (30, 15, 7, 5, 3, 2, 1 dia e no dia) e preferência de IA (desabilitada por padrão).

---

## 4. Agrupamento dos 24 Módulos no Menu Principal

Para evitar poluição visual, a barra lateral recolhível organiza os 24 módulos em 5 grupos claros:

| Grupo | Módulos |
| :--- | :--- |
| **1. Visão Geral & Rotina** | Dashboard • Meu dia • Caixa de entrada • Agenda |
| **2. Fluxo & Contencioso** | Quadros Kanban • Clientes • Atendimentos • Casos jurídicos • Processos judiciais • Processos administrativos |
| **3. Documentos & Prazos** | Documentos • Triagem inteligente • Central de prazos • Audiências • Tarefas |
| **4. Produção & Gestão** | Petições e modelos • Assistente jurídico • Comunicação • Financeiro • Relatórios |
| **5. Sistema & Segurança** | Automações • Cofre digital • Backup e recuperação • Configurações |

> Módulos ainda em fase posterior exibem claramente seu status ou permanecem ocultos conforme maturidade da build, jamais simulando funcionamento falso.

---

## 5. Especificação Detalhada dos Módulos Prioritários

### 5.1 Triagem Inteligente de Documentos (Prioridade Máxima)
- **Formatos aceitos:** PDF, JPG, JPEG, PNG, TIFF, WEBP, DOCX, TXT, arraste direto do Windows Explorer, múltiplos arquivos e pastas completas, além de pasta de entrada monitorada opcional.
- **Pipeline em 20 etapas:**
  1. Receber lote (`import_batches`).
  2. Validar extensão/magic bytes e limite de tamanho.
  3. Preservar arquivo original no cofre imutável (zero modificação).
  4. Calcular hash SHA-256.
  5. Detectar duplicatas exatas pelo hash.
  6. Inspecionar PDF para verificar existência de camada de texto pesquisável.
  7. Executar OCR local (`tesseract.js`, `por`) em imagens ou páginas PDF sem texto.
  8. Persistir texto extraído (`ocr_results`).
  9. Classificar tipo documental entre os **30 tipos iniciais**: RG, CPF, CNH, Certidão de nascimento, Certidão de casamento, Certidão de óbito, Comprovante de residência, Procuração, Declaração de hipossuficiência, Contrato de honorários, Contratos em geral, CNIS, CTPS, Extrato do FGTS, Contracheques, Laudos médicos, Atestados, Receitas médicas, Extratos bancários, Boletim de ocorrência, Petições, Decisões, Sentenças, Acórdãos, Intimações, Comprovantes de protocolo, Processos administrativos, Documentos rurais, Prints e provas, Documentos desconhecidos.
  10. Extrair dados estruturados (nomes, CPFs/CNPJs, datas, números de processo, valores) com registro da origem (página/trecho).
  11. Identificar possíveis titulares (lista de candidatos, nunca apenas o primeiro nome).
  12. Buscar clientes correspondentes no banco por CPF/CNPJ exato e similaridade de nome.
  13. Sugerir área jurídica e caso de destino.
  14. Sugerir nome padronizado (ex.: `01 - RG - Antonio Duailibe.pdf`).
  15. Calcular escore de confiança por campo e classificação.
  16. Enviar obrigatoriamente para a **Fila Visual de Revisão Humana (`review_queue`)** qualquer documento desconhecido, com baixa confiança, com múltiplos titulares/CPFs, possível duplicata ou divergência de cliente.
  17. Permitir edição, aprovação individual/em lote, rejeição ou reprocessamento.
  18. Vincular ao repositório lógico definitivo (`document_links`).
  19. Atualizar checklist do caso correspondente e recalcular completude.
  20. Gravar evento completo no `audit_logs`.

### 5.2 Organização Automática & Exportação Windows
- Estrutura lógica hierárquica exibida na interface:
  `Área Jurídica -> Cliente -> Caso NNN — Título -> Subpastas 01..10`:
  - `01 — Documentos pessoais`
  - `02 — Procurações`
  - `03 — Declarações`
  - `04 — Contratos`
  - `05 — Documentos específicos`
  - `06 — Provas`
  - `07 — Petições`
  - `08 — Protocolos`
  - `09 — Decisões`
  - `10 — Dossiês`
- Padronização segura de nomes: remoção de acentos opcionais na exportação se configurado ou sanitização de `<>:"/\|?*`, prevenção de colisão (`_v2`, `_02`), controle de limite de path Windows (`< 240` chars).
- Botão **"Exportar Estrutura de Pastas"** e **"Abrir no Explorador do Windows"** (`shell.showItemInFolder` / `shell.openPath` validado).

### 5.3 Central de Manipulação de PDF & Montador de Dossiês
- Visualizador integrado (`pdfjs-dist`), união, divisão, extração, reordenação, rotação, conversão de imagens em PDF, compressão estrutural, numeração de páginas, capa automática com dados do escritório/cliente, índice com links, marcadores (bookmarks), PDF pesquisável (camada de texto OCR invisível sobre imagem), exportação em lote e divisão por tamanho máximo configurável (ex.: 5 MB / 10 MB conforme sistema de tribunal).
- **Montador de Dossiês Drag-and-Drop:** modelos rápidos (Dossiê Completo, Documentos Pessoais, Previdenciário, Provas, Protocolo, Volumes, ZIP organizado).
- **Integridade de Assinatura Digital:** antes de manipular PDF, inspecionar presença de dicionário `/Sig` / `/ByteRange`. Se assinado, bloquear modificação direta e gerar cópia derivada alertando que a assinatura digital original não é preservada no derivado.
- **Tarjas Definitivas:** aplica tarja por rasterização das páginas marcadas e valida via extração de texto que o conteúdo sensível tarjado foi efetivamente removido.

### 5.4 Checklists Inteligentes por Tipo de Ação
- Modelos iniciais editáveis para 19 demandas: Aposentadoria rural, Aposentadoria urbana, Benefícios por incapacidade, BPC/LOAS, Pensão por morte, Salário-maternidade, Revisão de benefício, Direito do consumidor, Cobrança indevida, Negativação indevida, Indenização, Divórcio, Guarda, Pensão alimentícia, Inventário, Reclamação trabalhista, Defesa criminal, Processo administrativo, Direito militar.
- Atualiza automaticamente após aprovação na triagem, calcula `%` de completude e gera texto pronto solicitando apenas os documentos faltantes.

### 5.5 Kanban Estilo Trello & Gestão de Casos/Processos
- 17 etapas padrão do fluxo jurídico (de *Novo atendimento* até *Finalizado* e *Arquivado*), personalizáveis por área jurídica.
- Visualizações intercambiáveis: **Kanban**, **Tabela**, **Lista** e **Calendário**.
- Separação clara: **Cliente** (pessoa física/jurídica única) -> **Caso Jurídico** (demanda pré-processual ou contenciosa) -> **Processo** (judicial CNJ ou administrativo), evitando duplicar o cadastro do cliente quando ele possui ações em áreas diferentes.
- Busca de conflito de interesses entre clientes, representantes e partes adversas com decisão final do advogado.

### 5.6 Agenda, Prazos Processuais & Notificações Windows
- Regimes explícitos de contagem (`cpc_dias_uteis`, `penal_dias_corridos`, `clt_dias_uteis`, `administrativo_corridos`, `horas`, `data_fixa`, `personalizado`) com regra de inclusão/exclusão configurável.
- Calendários versionados por tribunal/órgão com origem registrada; marcação obrigatória como **Preliminar** quando não houver calendário validado; memória detalhada de cálculo; **confirmação humana obrigatória** do advogado.
- Notificações nativas Windows + Bandeja do Sistema (`Tray`): lembretes configuráveis (30d, 15d, 7d, 5d, 3d, 2d, 1d, no dia e horários customizados), adiamento, confirmação de leitura, recuperação pós-reinício e aviso transparente de que notificações locais não disparam com o computador desligado.

---

## 6. Critérios de Aceitação da v1.0 (Seção 41)

A v1.0 somente será considerada entregue quando todos os 22 critérios forem validados de ponta a ponta:
1. Instalar o JurisFlow no Windows (NSIS x64).
2. Configurar um escritório no assistente inicial.
3. Cadastrar um cliente.
4. Criar um caso previdenciário.
5. Criar um caso de consumidor para outro cliente.
6. Importar vários documentos desorganizados.
7. Executar OCR local (português).
8. Sugerir a classificação documental.
9. Revisar e confirmar a associação ao cliente.
10. Organizar os documentos automaticamente.
11. Identificar documentos faltantes no checklist.
12. Gerar um PDF reunindo os documentos selecionados.
13. Exportar pastas organizadas para o Windows.
14. Criar um processo.
15. Registrar protocolo.
16. Cadastrar e confirmar um prazo.
17. Receber notificações nativas Windows.
18. Movimentar cartões no Kanban.
19. Fechar e reabrir o sistema sem perder dados.
20. Executar um backup criptografado.
21. Restaurar um backup validado.
22. Verificar proteção dos dados armazenados (autenticação e cifragem).

---

## 7. Cenário de Teste Integrado Oficial (Seção 42)

Executar integralmente com dados fictícios e documentos sintéticos:
- **Cliente 1:** Antônio Duailibe | **Área:** Direito Previdenciário | **Caso:** Aposentadoria | **Docs:** RG, CPF, Procuração, Declaração de hipossuficiência, Comprovante de residência, CNIS.
- **Cliente 2:** Vanessa Lima | **Área:** Direito do Consumidor | **Caso:** Cobrança indevida | **Docs:** RG, CPF, Procuração, Contrato, Comprovantes de pagamento.
- **Fluxo:** importar arquivos de ambos em um único lote + **1 arquivo ambíguo** -> sistema sugere classificações, separa clientes, envia o ambíguo para revisão humana -> usuário aprova/corrige -> organiza pastas -> gera dossiê PDF individual para cada cliente -> cadastra prazos -> movimenta cartões no Kanban -> executa backup -> encerra aplicativo -> reabre -> confirma 100% de persistência.
