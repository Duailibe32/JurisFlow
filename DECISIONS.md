# DECISIONS.md — Registro de Decisões Arquiteturais (ADRs)

### ADR-029 — Monitoramento de intimações pela OAB e checagem diária no processo principal

**Decidido em 02/12/2026.**

- **Contexto:** o usuário pediu três coisas:
  - receber as intimações pela OAB, inclusive de processos ainda não cadastrados;
  - uma checagem automática diária;
  - sugestão de audiência a partir da intimação.
  
  A API Comunica (DJEN) aceita filtro por `numeroOab` e `ufOab`, sem chave; isso foi conferido na API real. O MNI do PJe também foi avaliado, mas exige credenciais institucionais por tribunal, e por isso ficou fora do escopo.
- **Decisão:**
  1. **Configuração.** O monitoramento fica em `app_settings` (`cnj_monitor`): OABs, data da última checagem e estado ligado/desligado. Ligar exige o consentimento explícito validado no schema Zod, e cada mudança vai para a auditoria.
  2. **Onde a checagem roda.** Ela fica no processo principal, dentro do ciclo de notificações que já existe (a cada 60 s com a sessão desbloqueada) e só para quem tem `processes:write`. É uma checagem por dia local, com nova tentativa após 30 min em caso de falha. Não foi criado um serviço do Windows nem tarefa agendada, porque o cofre precisa estar desbloqueado para gravar.
  3. **Consulta por OAB.** A janela é incremental: desde a última checagem menos 3 dias de sobreposição, ou os últimos 30 dias na primeira vez. São no máximo 20 páginas por OAB.
  4. **Armazenamento.** As comunicações ficam em `djen_communications`, sem duplicar por `external_id`, com status novo, lida ou arquivada. A ligação ao processo é automática pelo número CNJ e gera movimentação `source = 'djen'` com a deduplicação existente.
  5. **DataJud.** A checagem diária atualiza até 10 processos ativos por execução, os mais antigos primeiro (`process_sync_state`), para respeitar o limite de requisições do DataJud.
  6. **Audiência e prazo exigem confirmação.** A audiência é extraída por heurística pura (`hearingExtractor`) e aparece só como sugestão editável. Comparecimento presencial expresso prevalece sobre uma alternativa oferecida "caso haja interesse". O prazo usa o cálculo existente e fica pendente de confirmação.
- **Consequências:** o advogado passa a ver as intimações sem cadastrar o processo antes e sem abrir o app do tribunal. A checagem só acontece com o app aberto e desbloqueado, e isso está documentado. A heurística de audiência é conferida pelo advogado antes de virar compromisso.

### ADR-028 — Diário de Justiça Eletrônico Nacional como segunda fonte oficial de andamentos

**Decidido em 02/12/2026.**

- **Contexto:** com um processo real do TJPI informado pelo usuário, o DataJud respondeu HTTP 429 (sobrecarga) em quase todas as tentativas. Quando respondeu, levou 51 s e não trouxe registro, porque o processo ainda não estava no índice público. A API pública Comunica (DJEN, também do CNJ) trouxe a intimação do mesmo processo em cerca de 1 s.
- **Decisão:**
  1. DataJud e DJEN são consultados **em paralelo** (`Promise.allSettled`) sob o mesmo consentimento explícito já existente. Às duas APIs vai só o número CNJ; o DJEN não exige chave.
  2. Basta uma fonte responder. O erro só aparece quando as duas falham, e cita o motivo de cada uma.
  3. A comunicação do DJEN vira movimentação com `source = 'djen'`:
     - a data é a da disponibilização;
     - intimação, citação ou notificação gera sugestão de prazo;
     - a deduplicação usa a mesma regra do DataJud;
     - comunicações canceladas ou inativas são descartadas.
  4. Links de documentos só são aceitos se forem `https` de domínio `.jus.br`. A abertura externa fica restrita a esses domínios e acontece só com o clique do usuário.
  5. O DataJud tem prioridade para completar os metadados do processo; o DJEN preenche apenas o que continuar vazio.
- **Consequências:** processos recentes passam a ter andamento no mesmo dia em que a intimação é publicada. O DJEN não traz todos os andamentos, só as comunicações publicadas, e o DataJud continua sendo a fonte completa quando está disponível.

### ADR-027 — Calculadoras jurídicas com índices oficiais embutidos e cálculo no processo principal

**Decidido em 02/12/2026.**

- **Contexto:** o usuário pediu calculadoras trabalhista, financeira e previdenciária com memória de cálculo, exportação e vínculo a clientes/processos, sem envio externo silencioso.
- **Decisão:**
  1. O cálculo roda em módulos puros (`src/core/calculators`), sem I/O, com dinheiro em centavos inteiros; o processo principal valida a entrada com Zod, calcula e grava — o renderer só exibe.
  2. Índices do BCB/SGS embutidos em JSON versionado no pacote; atualização exige `consent: true` no canal IPC, consulta só `api.bcb.gov.br` e grava o resultado em `economic_index_updates` (a tabela embutida continua como base). Mês sem índice conta como 0% **com aviso** na memória, nunca em silêncio.
  3. O cálculo salvo guarda a entrada e o resultado completo (com a versão dos índices), para que reabrir não mude valores; recalcular é explícito.
  4. Exportação em PDF reaproveita o motor do Document Studio (papel timbrado); XLSX usa o gerador já existente — sem dependências novas.
  5. Trechos com divergência jurisprudencial (correção trabalhista) são escolha explícita do usuário (`tst_2024` × `adc58`), registrada nas regras do resultado.
- **Consequências:** os resultados dependem da tabela de índices da versão; repositórios de terceiros avaliados não foram usados (um com licença proprietária, outro simplificado demais).

### ADR-026 — Exclusão lógica de processo, novas tentativas no DataJud e timbrado do Word por imagens posicionadas

**Decidido em 02/12/2026.**

- **Contexto:** o usuário não conseguia apagar um processo, a consulta ao DataJud ficava girando e terminava em erro técnico, e o papel timbrado feito no Word não saía igual ao modelo.
- **Decisão:**
  1. Processo é excluído **logicamente** (`deleted_at`), com auditoria e restauração; vínculos (prazos, audiências, documentos, movimentações) nunca são apagados em cascata, para não perder dados jurídicos por um clique.
  2. DataJud: novas tentativas só para falhas transitórias (429, 5xx, timeout/rede), no máximo 3, com espera fixa curta; 401/403 e 4xx falham na hora. Vários registros do mesmo processo (um por grau) são mesclados.
  3. Timbrado DOCX: leitura do XML do pacote (cabeçalho/rodapé, DrawingML e VML) com expressões regulares simples, sem dependência nova; cada imagem vira ativo sanitizado no cofre e um elemento posicionado em mm. Caminhos de relação que saem de `word/` são ignorados.
  4. Timbrado PDF/imagem: margens medidas por análise de linhas de uma rasterização de baixa resolução feita localmente (pdf.js/sharp), com limites e folga de 6 mm; sem medição confiável, mantém o padrão.
  5. O timbrado é desenhado no PDF **antes** do conteúdo de cada página; topo e base do texto usam o maior valor entre a configuração do documento e o timbrado.
  6. No Word, o timbrado vai como imagens flutuantes atrás do texto ancoradas na página; fundo em PDF não tem equivalente no Word e gera aviso em vez de falha silenciosa.
- **Consequências:** nenhum dado sai da máquina; documentos antigos não mudam; a mudança de camada (timbrado atrás) vale para todos os PDFs gerados a partir de agora.

### ADR-025 — Busca pelo conteúdo, cache persistente, memória de campos e padrão visual (JurisFlow 1.5.0 final)

**Decidido em 02/12/2026.**

- **Contexto:** o usuário pediu busca no texto dos documentos, miniaturas persistentes, sugestão de pasta aprendida, memória de campos na revisão, desfazer múltiplo, comparação automática de telas e um padrão visual mais consistente — tudo dentro da 1.5.0.
- **Decisão:**
  1. Índice FTS5 dedicado (`document_content_fts`, migração aditiva `0014`) mantido por **gatilhos** em `ocr_results` — sem reconstrução manual nem dependência do índice global. Consulta sanitizada pela mesma função da busca global (`sanitizeFtsQuery`), exclui documentos na Lixeira.
  2. Miniaturas persistidas no **banco cifrado** (não em arquivos soltos), chaveadas por documento e invalidadas pelo SHA-256 do original; o canal IPC só aceita data URL de imagem validada por Zod.
  3. Sugestão de pasta por hábito calculada a partir das próprias pastas (documentos do **mesmo cliente** e do mesmo tipo); sem tabela nova e sem cruzar clientes. Continua exigindo clique (ADR-024).
  4. Memória de campos (`review_field_memory`) com escopo exato **cliente + processo** (chave `client_id, process_id, token`; sem fallback entre escopos, para não reutilizar dados entre processos distintos) e **lista de exclusão LGPD** compartilhada (`isRememberableReviewToken`: CPF/CNPJ/RG/datas nunca são guardados); os valores são só sugestões no modal.
  5. Desfazer como pilha de ações inversas no renderer (até 20), sem novo estado no banco; cada ação inversa passa pelos mesmos canais IPC validados e auditados.
  6. Padrão visual via componentes `PageHeader`/`EmptyState` e tokens CSS; regressão visual por `toHaveScreenshot` só na área de conteúdo (cabeçalho/rodapé têm conteúdo dinâmico).
  7. A versão do app é injetada no build do Main (`__JURISFLOW_VERSION__`), porque `app.getVersion()` devolve a versão do Electron fora do pacote.
- **Consequências:** busca e miniaturas não dependem de rede nem saem do cofre; backup `.jfbackup` inclui as novas tabelas por ser cópia integral do banco; o ADR-024 item 4 (miniaturas só em memória) fica substituído pelo item 2 acima.

### ADR-024 — Pastas virtuais no banco, visualizador com geometria por viewport e revisão com lista estável (JurisFlow 1.5.0)

**Decidido em 02/12/2026.**

- **Contexto:** o modal de revisão perdia o foco ao digitar; páginas PDF apareciam distorcidas; o repositório não permitia organização livre sem duplicar arquivos.
- **Decisão:**
  1. A lista de campos da revisão deriva apenas dos tokens do documento (`buildReviewFieldStates`); valores digitados nunca entram na chave de consultas. O diálogo é um portal com foco preso e controle de teclado mesmo quando o foco sai do painel.
  2. O visualizador calcula a caixa CSS de cada página pelo `viewport` do pdf.js (com `/Rotate`), usa `devicePixelRatio` com teto de 16 MP por canvas e renderiza só páginas próximas da área visível.
  3. Pastas do Explorador são **metadados** no SQLCipher (`0013`, aditiva). Documentos continuam únicos no cofre; vínculo de cliente/processo do documento nunca muda ao mover entre pastas; pasta de cliente só aceita documentos do mesmo cliente; exclusão definitiva de pasta remove só a organização.
  4. Miniaturas existem apenas em memória do renderer (limite de 80) e são descartadas ao desmontar (o bloqueio da sessão desmonta a área autenticada).
- **Consequências:** sem cópias físicas, backup/restauração cobre pastas automaticamente, e nenhuma decisão de organização altera originais. Visualização fiel de DOCX não é feita (prévia textual sinalizada).

### ADR-023 — Verificação de release a partir da árvore versionada

**Decidido em 02/12/2026.** A validação de reprodutibilidade de release deve usar uma cópia limpa do commit candidato. No baseline, a tipagem passou no workspace com `VaultPage.tsx` local e falhou na árvore exportada pelo Git. Verificações de execução do produto instalado exigem evidência do pacote candidato. [Verificação da Fase 01](docs/definitive-release/PREVIOUS_AUDIT_VERIFICATION.md)

### ADR-022 — Ponto de recuperação local para a auditoria de release

**Decidido em 02/12/2026.** Usar um bundle Git verificado para o histórico e as configurações rastreadas. Guardar os artefatos de release e os arquivos relevantes fora do Git em cópias verificadas por SHA-256 no diretório local de recuperação, fora do OneDrive. Usar diretórios distintos em empacotamentos posteriores. [Decisões e evidências](docs/definitive-release/DECISION_LOG.md)

Todas as escolhas tecnológicas relevantes e bibliotecas adicionais adotadas no **JurisFlow** são justificadas formalmente abaixo.

---

### ADR-001 — `electron-vite` + React + TypeScript Strict
- **Status:** Aceita (Fase 0)
- **Contexto:** Necessidade de build rápida e segura separando os três entrypoints do Electron (`main`, `preload`, `renderer`).
- **Decisão:** Adotar `electron-vite` sobre Vite + React + TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`).
- **Alternativas rejeitadas:** Webpack manual (configuração verbosa) ou CRA (descontinuado).
- **Consequências:** HMR rápido na UI, isolamento claro de bundles e menor risco de vazamento de dependências Node para o Renderer.

### ADR-002 — SQLite com `better-sqlite3-multiple-ciphers` + Drizzle ORM
- **Status:** Aceita com Plano B documentado (Fase 0)
- **Contexto:** Necessidade de banco relacional local-first robusto, transações ACID, FTS5 e suporte a criptografia em repouso (SQLCipher).
- **Decisão:** Adotar `better-sqlite3-multiple-ciphers` + `drizzle-orm`.
- **Justificativa:** Desempenho síncrono previsível no Main Process, suporte nativo a FTS5 e criptografia de página SQLCipher sem servidor externo.
- **Plano B (caso haja incompatibilidade ABI com Electron/Node 26 na Fase 1):** utilizar `better-sqlite3` padrão + cifragem autenticada AES-256-GCM na camada de aplicação para campos sensíveis e cofre de arquivos, registrando novo ADR se acionado.

### ADR-003 — OCR Local Offline via `tesseract.js` em `UtilityProcess`
- **Status:** Aceita (Fase 0)
- **Contexto:** Verificação do ambiente local mostrou que `tesseract` não está instalado no Windows do usuário; além disso, o app precisa funcionar pronto após instalação sem exigir que o advogado instale binários extras.
- **Decisão:** Utilizar `tesseract.js` rodando dentro de Electron `UtilityProcess`, embarcando `por.traineddata` em `resources/tessdata/`.
- **Consequências:** OCR 100% offline em português brasileiro; aumento aceitável de ~15–20 MB no pacote instalável; UI nunca trava durante processamento.

### ADR-004 — Manipulação e Visualização PDF (`pdfjs-dist` + `pdf-lib` + `@pdf-lib/fontkit`)
- **Status:** Aceita (Fase 0)
- **Contexto:** Necessidade de visualizar, unir, dividir, numerar, gerar capas/índices com acentuação pt-BR, detectar assinaturas digitais e aplicar tarjas definitivas.
- **Decisão:** `pdfjs-dist` (worker local) para renderização/extração de texto e verificação pós-tarja; `pdf-lib` + `@pdf-lib/fontkit` para criação/composição de PDFs.
- **Regra de Tarja Definitiva:** páginas com tarja serão rasterizadas com retângulo opaco e reconstruídas, seguidas de verificação automática confirmando ausência de texto extraível na região.
- **Regra de Assinatura Digital:** detectar dicionários `/Sig`/`/ByteRange`; nunca alterar in-place; gerar cópia derivada com aviso claro.

### ADR-005 — Criptografia Local e Recuperação de Chaves
- **Status:** Aceita (Fase 0)
- **Contexto:** Dados jurídicos são altamente confidenciais e exigem proteção em repouso sem depender de nuvem nem criar algoritmos próprios.
- **Decisão:**
  - Senha do usuário -> hash com `crypto.scrypt` (salt aleatório de 16+ bytes).
  - Geração de DEK (256 bits aleatórios) para cifragem do banco/cofre (`AES-256-GCM`).
  - DEK envelopada (wrapped) por KEK derivada da senha e, opcionalmente, por `safeStorage` (Windows DPAPI) para conveniência local.
  - Geração obrigatória de **Kit de Recuperação Offline** (chave de recuperação de alta entropia que também envelopa uma cópia da DEK) para permitir restauração de backups em outro computador.

### ADR-006 — Cofre Imutável Desacoplado da Estrutura Lógica Exportável
- **Status:** Aceita (Fase 0)
- **Contexto:** Renomear um cliente, corrigir grafia ou reclassificar área jurídica não pode quebrar caminhos físicos ou sobrescrever originais.
- **Decisão:** Armazenar arquivos físicos cifrados por UUID/SHA-256 no cofre e manter a árvore `Área -> Cliente -> Caso -> 01..10` como projeção relacional exportável para pastas reais do Windows sob demanda.

### ADR-007 — Motor de Prazos Multi-Regime com Confirmação Humana
- **Status:** Aceita (Fase 0)
- **Contexto:** A contagem de prazos no Brasil varia entre CPC (dias úteis), CPP (dias corridos), CLT, Processo Administrativo, prazos em horas e regras locais de tribunais.
- **Decisão:** Regimes explícitos e configuráveis, calendários forenses versionados com origem documentada, memória de cálculo salva passo a passo, flag `is_preliminary` quando o calendário não estiver verificado e confirmação humana obrigatória.

### ADR-008 — Bibliotecas Adicionais Justificadas
- **Status:** Aceita (Fase 0)
- **Bibliotecas e justificativas:**
  - `@fontsource/inter`: garante fonte Inter 100% offline sem requisições externas.
  - `mammoth`: extração local limpa de texto em arquivos `.docx` durante a triagem.
  - `docxtemplater` + `pizzip`: preenchimento local de modelos `.docx` do advogado preservando formatação original.
  - `exceljs`: geração e leitura segura de planilhas `.xlsx`/`.csv` para financeiro, relatórios e importação de clientes.
  - `archiver` + `yauzl`: geração e extração segura de pacotes `.zip` (dossiês e backups) com validação explícita contra Zip-Slip.

### ADR-009 — Camada Agnóstica de IA (Opt-in e Protegida)
- **Status:** Aceita (Fase 0)
- **Decisão:** Criar interface única de provedor suportando Ollama (local), Gemini, OpenAI e Anthropic Claude na Fase 8. IA desabilitada por padrão; zero envio automático; proteção contra prompt injection delimitando documentos como dados não confiáveis.

### ADR-010 — Representação Monetária e Separação Patrimonial
- **Status:** Aceita (Fase 0)
- **Decisão:** Todo valor monetário no banco usa `INTEGER` em centavos; lançamentos distinguem `office` vs `client_funds` para jamais misturar honorários do escritório com valores de clientes.

### ADR-011 — Proteção Contra Corrupção em Pastas Sincronizadas (OneDrive)
- **Status:** Aceita (Fase 0)
- **Contexto:** O workspace de desenvolvimento está dentro do OneDrive.
- **Decisão:** O runtime padrão do JurisFlow armazena banco SQLite e cofre em `%LOCALAPPDATA%\JurisFlowData` (fora de OneDrive/Dropbox/Drive) e valida caminhos escolhidos pelo usuário, emitindo bloqueio/alerta crítico se detectar pasta sincronizada para o banco ativo.

### ADR-012 — Empacotamento Windows x64 via Electron Builder (NSIS)
- **Status:** Aceita (Fase 0)
- **Decisão:** Gerar instalador NSIS 64 bits com preservação integral de `%APPDATA%` e `JurisFlowData` em atualizações e desinstalações (remoção de dados somente mediante confirmação específica). Preparar hooks de assinatura de código futura sem declarar assinatura inexistente.

### ADR-013 — Envelope do Cofre, Instanciação Drizzle sobre SQLCipher e Vitest no Runtime Electron
- **Status:** Aceita (Fase 1)
- **Contexto:** Como `jurisflow.db` é integralmente cifrado via SQLCipher com uma DEK aleatória de 256 bits, o sistema precisa desempacotar a DEK antes de abrir o banco. Além disso, `drizzle-orm/better-sqlite3/driver` importa diretamente o pacote `"better-sqlite3"`, enquanto o projeto utiliza `"better-sqlite3-multiple-ciphers"`, e o Node 26 do host possui ABI diferente do Electron 45.
- **Decisão:**
  1. Persistir `vault-envelope.json` (com escrita atômica) contendo salt/hash `scrypt` e os envelopes cifrados da DEK (por senha, Kit de Recuperação Offline e opcionalmente Windows DPAPI), mantendo `users` sincronizado dentro do SQLite.
  2. Instanciar o Drizzle diretamente via `BetterSQLiteSession` + `BaseSQLiteDatabase` (`drizzle-orm/sqlite-core/db`) sobre a conexão aberta de `better-sqlite3-multiple-ciphers`, evitando dependência duplicada de `better-sqlite3`.
  3. Executar a suíte Vitest através de `scripts/run-vitest.mjs` usando o binário do Electron com `ELECTRON_RUN_AS_NODE=1` para garantir alinhamento exato de ABI nativo entre testes e runtime real.

### ADR-014 — Stack de Documentos Inteligentes Offline, Tarja Definitiva Verificada e Empacotamento ZIP via `yazl`
- **Status:** Aceita (Fase 3)
- **Contexto:** O sistema precisa processar OCR em português 100% offline sem requisições a CDNs externos, aplicar tarjas definitivas sem deixar texto selecionável oculto sob retângulos, gerar fontes UTF-8 com acentuação pt-BR em PDFs e gerar pacotes ZIP sem vulnerabilidades em dependências de produção.
- **Decisão:**
  1. Adotar `@tesseract.js-data/por` em conjunto com `sharp` (pré-processamento de imagem em escala de cinza/normalização e rasterização) para garantir `por.traineddata.gz` embutido localmente em produção e em testes.
  2. Adotar `@pdf-lib/fontkit` embutindo fonte TrueType do sistema (`arial.ttf` / `segoeui.ttf` com fallback seguro) para acentuação pt-BR nativa em capas, sumários e numeração de dossiês.
  3. Implementar `applyVerifiedRedaction` convertendo páginas tarjadas para imagem PNG rasterizada (com retângulos pretos sobrepostos) e executando leitura pós-salvamento via `pdfjs-dist` para validar `verifiedTextRemoved = true`, preservando sempre o arquivo original intacto no cofre.
  4. Substituir `archiver` por `yazl` para criação de arquivos `.zip` por possuir superfície mínima de dependências (`buffer-crc32` apenas), zerando vulnerabilidades no `npm audit --omit=dev` (eliminando a cadeia `glob` / `minimatch` reportada em `archiver` v7/v8).

### ADR-015 — Aritmética de Prazos Segura em Fuso, Salvaguarda Preliminar e Bandeja Windows Programática
- **Status:** Aceita (Fase 4)
- **Contexto:** Cálculos de data usando `new Date('YYYY-MM-DD')` ou `Date` local sofrem desvios de 1 dia em mudanças de horário de verão/fuso; além disso, prazos baseados apenas em calendário genérico sem feriados municipais/estaduais podem induzir erro se exibidos como definitivos, e a Bandeja do Windows precisa funcionar sem depender de assets `.ico` externos em testes/builds.
- **Decisão:**
  1. Executar toda aritmética de datas em `src/core/deadlines/calculator.ts` via parsing explícito `YYYY-MM-DD` e `Date.UTC(..., 12, 0, 0)`, registrando cada dia contado/pulado em `dayByDayLog`.
  2. Persistir todo prazo recém-criado com `status = 'pending_confirmation'` e `is_preliminary = 1` sempre que o calendário não estiver marcado como homologado (`is_verified = 1`), exigindo ação explícita de confirmação do advogado para ativação definitiva.
  3. Gerar o ícone 16×16 BGRA da Bandeja (`TrayManager`) diretamente em memória via `nativeImage.createFromBitmap`, associando menu de contexto, minimização para bandeja, *toasts* nativos com clique roteado e recuperação transparente de lembretes vencidos durante desligamento (`recovered_after_restart = 1`).

### ADR-016 — Contêiner de Backup Autenticado `.jfbackup` e Isolamento E2E via Variáveis de Ambiente de Teste
- **Status:** Aceita (Fase 5)
- **Contexto:** Backups completos precisam preservar o SQLCipher (`db/jurisflow.db`), todo o cofre documental (`vault/`) e o envelope de chaves sem depender de bibliotecas externas com superfície vulnerável e sem vazar blobs DPAPI presos ao perfil Windows local. Além disso, testes E2E no Electron real não podem poluir o `%APPDATA%` do usuário.
- **Decisão:**
  1. Definir formato binário `JFBK0001` contendo cabeçalho JSON (incluindo `VaultEnvelopeFile` com `dpapiWrappedDekBase64: null` e `manifestSha256`) seguido de payload gzip + `AES-256-GCM` autenticado pela DEK, com verificação *dry-run* de todos os hashes e proteção contra *Zip-Slip* antes de gravar qualquer arquivo na restauração.
  2. Restringir ao modo não empacotado (`!app.isPackaged`) o suporte em `src/main/index.ts` às variáveis `JURISFLOW_TEST_USER_DATA_DIR` e `JURISFLOW_DISABLE_TRAY=1` para execução isolada da suíte Playwright `_electron.launch`.

---

## ADR-017: Planilhas XLSX via OOXML Direto (`xlsxLite.ts` sobre `pizzip`), FTS5 com Filtro RBAC e Guard de URL Assistida (30/11/2026 — Fase 6)

- **Status:** Aceita e Implementada na Fase 6.
- **Contexto:** Ao planejar o leitor/escritor `.xlsx` da Fase 6, a inspeção prévia de árvore de dependências mostrou que `exceljs` trazia `archiver@5`, `unzipper@0.10`, `minimatch` e `glob` com histórico de vulnerabilidades, enquanto `pizzip` já é dependência direta do `docxtemplater`. Além disso, a Busca Global FTS5 indexa textos OCR confidenciais e o módulo Comunicação aciona apps externos.
- **Decisão:**
  1. Implementar [xlsxLite.ts](./src/core/spreadsheets/xlsxLite.ts) diretamente sobre `pizzip` para leitura de `xl/sharedStrings.xml` + `xl/worksheets/sheet*.xml` e escrita OOXML com `inlineStr` em UTF-8, evitando `exceljs` e preservando `0 vulnerabilidades` em `npm audit --omit=dev`.
  2. Aplicar filtragem estrita de entidades via `hasPermission(roleCode, ENTITY_PERMISSION[type])` em [searchService.ts](./src/modules/searchService.ts) antes de consultar `global_search_fts`, além de exigir `permission` RBAC explícita em todos os canais IPC de busca, comunicação e utilitários.
  3. Restringir `SYSTEM_OPEN_EXTERNAL_URL` no Main Process apenas aos prefixos `https://wa.me/` e `mailto:`, exigindo clique humano e confirmação manual posterior do usuário.
- **Consequências:** Zero vulnerabilidades em dependências de produção, isolamento por perfil garantido também nos resultados FTS5 e total aderência às regras contra automação externa clandestina.

---

## ADR-018: Contabilidade por Centavos Inteiros (`office` vs `client_funds`) e Automações Estritamente Locais com Idempotência (01/12/2026 — Fase 7)

- **Status:** Aceita e Implementada na Fase 7.
- **Contexto:** Operações financeiras jurídicas exigem precisão monetária exata, distinção clara entre receita própria do escritório e valores pertencentes a terceiros (alvarás/depósitos), além de automações que nunca enviem dados externos nem dupliquem tarefas/notificações.
- **Decisão:**
  1. Armazenar 100% dos montantes em inteiros (`*_cents`), alocar eventual resto da divisão inteira na 1ª parcela em [calculations.ts](./src/core/finance/calculations.ts), e segregar todas as consultas e KPIs por `ownership_type` (`office` vs `client_funds`) em [financeService.ts](./src/modules/financeService.ts) e [dashboardService.ts](./src/modules/dashboardService.ts).
  2. Gerar Recibos PDF e Relatórios usando `pdf-lib` + `@pdf-lib/fontkit`, CSV UTF-8 BOM (`;`) e XLSX via [xlsxLite.ts](./src/core/spreadsheets/xlsxLite.ts) sem adicionar pacotes npm externos.
  3. Limitar [engine.ts](./src/core/automations/engine.ts) e `automationActionSchema` exclusivamente a ações locais (`create_task`, `create_notification`, `add_card_comment`, `log_audit`), iniciando regras do sistema com `is_enabled = 0` e `test_mode = 1` e aplicando `idempotency_key` única na tabela `automation_runs`.
- **Consequências:** Soma exata garantida em contratos parcelados, proteção contábil contra mistura de patrimônio de clientes e zero risco de disparo externo ou duplicação em massa nas automações.

---

## ADR-019: IA Estritamente Opt-in sobre `fetch` Nativo, Proteção de Segredos e Blindagem Anti-Injeção (01/12/2026 — Fase 8)

- **Status:** Aceita e Implementada na Fase 8.
- **Contexto:** Conectar modelos locais (Ollama) ou externos (Gemini, OpenAI, Anthropic) exige evitar SDKs pesados/vulneráveis, impedir envio silencioso de documentos sigilosos, proteger chaves de API em repouso e mitigar ataques de *Prompt Injection* em PDFs/OCRs recebidos de terceiros.
- **Decisão:**
  1. Implementar os 4 adaptadores em [adapters.ts](./src/integrations/ai/adapters.ts) sobre `fetch` nativo do Node com `AbortSignal.timeout`, restringindo `OllamaAdapter` apenas a endereços loopback (`127.0.0.1`, `localhost`, `::1`) contra SSRF.
  2. Armazenar credenciais na tabela `integrations` cifradas com AES-256-GCM (DEK) envolvendo payload protegido por Windows DPAPI (`safeStorage`) quando disponível, nunca retornando chaves em texto claro via IPC nem registrando-as em `audit_logs`.
  3. Exigir estado global habilitado (`enabled: true`), verificação de vínculo por documento em `document_links`, duplo consentimento para nuvem (`allowExternalCloud` + `externalConsentConfirmed`) e envolver todo trecho RAG em `<DOCUMENTO_NAO_CONFIAVEL>` com neutralização de tags e varredura em [promptInjection.ts](./src/core/ai/promptInjection.ts).
- **Consequências:** Desabilitação total verificável com zero tráfego de rede, zero novas vulnerabilidades de dependência e rastreabilidade completa de citações e alertas em `ai_requests`.

---

## ADR-020: Empacotamento NSIS x64 Preservar Dados (`deleteAppDataOnUninstall: false`), Unpack Nativo ASAR e Code-Splitting de Vendors (01/12/2026 — Fase 9 / v1.0.0)

- **Status:** Aceita e Implementada na Fase 9 (`v1.0.0`).
- **Contexto:** A distribuição profissional Windows precisa rodar com banco criptografado SQLCipher, OCR offline (`tesseract.js` em `UtilityProcess`) e PDF.js dentro de pacote empacotado, protegendo dados de clientes em atualizações e desinstalações.
- **Decisão:**
  1. Configurar [electron-builder.yml](./electron-builder.yml) com `perMachine: false`, `oneClick: false`, `deleteAppDataOnUninstall: false`, e `asarUnpack` explícito para `better-sqlite3-multiple-ciphers`, `sharp`, `@img`, `tesseract.js`, `tesseract.js-core`, `@tesseract.js-data`, `pdfjs-dist/legacy/build` e `out/main/ocr.worker.js`.
  2. Normalizar caminhos `app.asar` -> `app.asar.unpacked` em [ocrRunner.ts](./src/services/ocrRunner.ts) e [ocrService.ts](./src/services/ocrService.ts).
  3. Separar `vendor-react`, `vendor-dnd` e `vendor-icons` via `manualChunks` em [electron.vite.config.ts](./electron.vite.config.ts).
- **Consequências:** Instalador `JurisFlow-Setup-1.0.0-x64.exe` funcional gerado offline com zero vulnerabilidades em produção, bundle inicial enxuto (`232.09 kB`) e dados jurídicos preservados entre versões.

---

## ADR-021: Central de Dependências de IA Local (Ollama 1-Clique), Titlebar Windows 11, Splash Screen e Instalador NSIS com Componentes Opcionais (01/12/2026 — v1.1.0)

- **Status:** Aceita e Implementada na `v1.1.0`.
- **Contexto:** Usuários que desejam usar IA local (Ollama) precisavam instalá-la manualmente e configurar modelos sem visibilidade de compatibilidade de RAM ou progresso de download; além disso, a experiência desktop e o instalador NSIS podiam integrar-se melhor à identidade visual Windows 11 do escritório mantendo estrita privacidade local-first.
- **Decisão:**
  1. Manter o instalador offline compacto sem embutir binários/modelos pesados de LLM dentro do `.exe`, oferecendo página NSIS opcional (`nsDialogs` em [installer.nsh](./resources/installer/installer.nsh)) para instalar o `Ollama.Ollama` via Winget ou habilitar inicialização na bandeja somente por marcação explícita do usuário.
  2. Criar [aiRuntimeService.ts](./src/services/aiRuntimeService.ts) para detectar RAM, Ollama e modelos locais em `localhost`, instalar via `winget` (`shell: false`), iniciar servidor e baixar/remover modelos com stream NDJSON de progresso em tempo real e proteção anti-SSRF, protegido por RBAC (`settings:write`).
  3. Integrar `titleBarOverlay` no Windows 11 e Splash Screen isolada (`createSplashWindow`, desabilitada em execuções de teste E2E) em [index.ts](./src/main/index.ts), além do redesign visual (Split-Screen Login, gráficos SVG no Dashboard e badges ao vivo na barra lateral).
- **Consequências:** Experiência desktop e de instalação nativa moderna sem comprometer tamanho do instalador, zero vulnerabilidades adicionadas (`npm audit --omit=dev`), privacidade LGPD preservada (IA permanece desabilitada por padrão) e zero regressão nos fluxos E2E/Playwright.
