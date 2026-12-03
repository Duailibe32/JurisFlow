# KNOWN_ISSUES.md — Riscos, Limitações Conhecidas e Mitigações

## Monitoramento de intimações (1.6.0-beta)

- **A checagem diária só roda com o app aberto e o cofre desbloqueado**, porque ela precisa gravar no banco cifrado. Se o computador ficar desligado, a checagem seguinte recupera os dias perdidos, com 3 dias de sobreposição.
- **Primeira checagem limitada a 30 dias.** Intimações mais antigas que isso precisam ser vistas no tribunal.
- **DataJud limitado a 10 processos por dia** na checagem automática, por causa dos HTTP 429 observados. Escritórios com muitos processos levam alguns dias para completar a volta.
- **A audiência é extraída por heurística.** Textos com mais de uma data ou redação incomum podem gerar uma sugestão errada ou nenhuma. Por isso a sugestão é sempre editável e só vira compromisso com a confirmação do advogado.
- **Peticionamento pelo MNI do PJe não foi feito.** Ele exige credenciais institucionais por tribunal.

## Diário de Justiça Eletrônico e visualizador (1.6.0-beta)

- **O DJEN traz só as comunicações publicadas** (intimações, citações e editais), não todos os andamentos. A lista completa continua vindo do DataJud quando ele está disponível.
- **"Abrir documento no tribunal" usa o navegador.** O link abre no site do tribunal, que pode pedir login ou captcha. O JurisFlow não baixa o documento.
- **O sumário depende do PDF.** Só aparece quando o arquivo tem marcadores; PDFs digitalizados sem marcadores mostram apenas as miniaturas.

## Calculadoras jurídicas (1.6.0-beta)

- **Resultados exigem conferência do advogado.** Toda memória de cálculo traz esse aviso. Os valores dependem da versão da tabela de índices.
- **Rescisão sem descontos.** O app não calcula INSS nem IRRF sobre as verbas: os valores são brutos.
- **Expectativa de sobrevida informada à mão.** O fator previdenciário do pedágio de 50% usa o valor digitado (tábua do IBGE), sem tábua embutida.
- **Somente feriados nacionais.** DSR e dias úteis não consideram feriados estaduais e municipais.
- **Carência estimada pelos meses dos períodos.** Sem leitura do CNIS, não há descarte de contribuições nem regras anteriores à EC 103/2019 (direito adquirido).
- **Índices mais recentes.** A tabela embutida vai até 10–12/2026, conforme a série. Mês sem índice entra como 0% com aviso; use "Atualizar índices" (internet, com autorização).
- **Correção trabalhista com divergência jurisprudencial.** O usuário escolhe o regime (TST 2024 ou ADC 58 original).

## Correções pós-1.5.0 (02/12/2026)

- **DataJud sujeito à disponibilidade do CNJ.** Em 02/12/2026 a API pública respondeu HTTP 429 (sobrecarga). O app agora tenta 3 vezes e explica o motivo, mas não tem como contornar uma indisponibilidade do CNJ. Processos recém-distribuídos ou ainda não protocolados podem não estar no índice.
- **API do PJe não integrada.** A documentação pública de padrões de API do PJe não pôde ser lida pelo acesso automatizado (HTTP 403), e as APIs do PJe normalmente exigem credenciais institucionais de cada tribunal. Fica fora do escopo até haver credenciais e documentação.
- **Timbrado em PDF não vai para o Word.** O Word não aceita página PDF como fundo; o documento em Word sai sem o timbrado e o app avisa. Use PDF, ou importe o timbrado em `.docx`, PNG ou JPG.
- **Leitura do timbrado do Word é aproximada em casos raros:** imagens ancoradas ao parágrafo do rodapé usam a altura de uma linha vazia como referência; caixas de texto e formas desenhadas (não imagens) do cabeçalho não são importadas — só o texto delas.

## Operação de release definitiva — Fase 01

- **REV-01 a REV-04.** A revisão estática identificou lacunas de autorização em respostas agregadas, verificação tardia na restauração, possível colisão de números de recibo e possível duplicidade de vínculos em aprovações em lote.
- **REV-05 a REV-07.** O dossiê pode registrar sucesso antes da geração do ZIP. O Meu Dia perdeu metadados de cartões no retorno. A busca pode ocultar erros operacionais como listagem vazia. [Evidência e tratamento](docs/definitive-release/PREVIOUS_AUDIT_VERIFICATION.md#correções-funcionais-alegadas-e-regressões)

## Operação de release definitiva — Fase 00

- **BASE-01 — Fonte necessário fora do Git.** A regra `vault/` ignora `VaultPage.tsx`, importado pelo shell. A cópia local foi preservada. Na Fase 01, a tipagem do renderer falhou ao compilar o snapshot do commit inicial por falta desse módulo.
- **BASE-02 e BASE-03 — Divergências documentais.** O README local e os registros de release divergem quanto ao estado da v1.2.0. A especificação e os registros de limitações divergem quanto ao OCR para páginas PDF sem texto. [Evidências e estado](docs/definitive-release/MASTER_AUDIT_TRACKER.md#itens-encontrados-no-baseline)

Registro transparente de restrições técnicas, riscos observados no ambiente e limites funcionais planejados.

---

## 1. Riscos de Ambiente Observados na Fase 0

| ID | Descrição | Impacto | Mitigação Planejada |
| :--- | :--- | :--- | :--- |
| `KI-001` | **Workspace de desenvolvimento dentro do OneDrive** (`c:\Users\duail\OneDrive\Desktop\_Revisar\Antigravity`) | Risco de travamento de arquivo e corrupção caso banco SQLite ativo ou cofre de testes fiquem em pasta sincronizada | Banco e cofre padrão em `%LOCALAPPDATA%\JurisFlowData`; testes usarão `os.tmpdir()`; alerta explícito no setup contra pastas OneDrive/Dropbox/Drive (`ADR-011`) |
| `KI-002` | **Node.js `v26.12.1` vs ABI do Electron** | Resolvido na Fase 1 (`electron-rebuild` + `ELECTRON_RUN_AS_NODE=1` em `scripts/run-vitest.mjs`) | Mantido apenas como atenção operacional ao atualizar versão do Electron ou adicionar novos módulos nativos |
| `KI-003` | **Ausência de `tesseract` nativo no Windows** | OCR via CLI externa falharia para usuários finais | Adoção de `tesseract.js` em `UtilityProcess` com `por.traineddata` embutido (`ADR-003`) |
| `KI-004` | **4 vulnerabilidades moderadas em `drizzle-kit` (devDependency)** | Relatadas por `npm audit` na árvore `@esbuild-kit/* -> esbuild <=0.24.2` | Afeta apenas ferramenta CLI de desenvolvimento (`drizzle-kit`); `npm audit --omit=dev` reportou **0 vulnerabilidades** em produção |

---

## 2. Limitações Conhecidas de Produto (Por Design)

1. **Notificações com Computador Desligado:** alertas nativos do Windows são locais e não podem ser exibidos enquanto o PC estiver desligado ou hibernando. Ao religar o PC e iniciar o JurisFlow, alertas perdidos são recuperados na Central de Notificações. Sincronização remota opcional (Google Calendar/Outlook) fica para fases posteriores.
2. **Assinatura de Código do Instalador Windows:** não há certificado digital comercial (OV/EV) disponível neste ambiente. Até a aquisição de um certificado, o Windows SmartScreen poderá exibir aviso de editor desconhecido.
3. **Integrações com Tribunais (PJe, e-SAJ, eproc, DataJud):** não há captura universal automática de processos na v1.0. Integrações futuras dependerão estritamente de APIs oficiais e termos de uso, jamais contornando CAPTCHA, autenticação ou certificados A1/A3.
4. **WhatsApp na v1.0 (Fase 6):** implementado exclusivamente com preparo de texto e abertura assistida via link oficial `https://wa.me/...` + confirmação manual de envio no histórico; automação clandestina de WhatsApp Web permanece proibida.
5. **Escopo Atual (`v1.2.0` — Operação Final Release concluída):** todos os 24 módulos funcionais, endurecimento de segurança/privacidade/banco, remoção do Modo Demonstração e o Instalador Windows NSIS x64 (`release/JurisFlow-Setup-1.2.0-x64.exe`) foram entregues, auditados e verificados com suíte automatizada (`38/38` arquivos / `87/87` testes Vitest, Playwright Electron E2E, `electron-vite build`, `npm audit --omit=dev` com `0` vulnerabilidades).
6. **Tamanho do bundle Renderer (`index-*.js` em `440,24 kB`, `vendor-react` `634,76 kB`):** otimizado com `manualChunks`, *code-splitting* por `React.lazy` em todos os 24 módulos (incluindo `PdfViewer` `798,96 kB` sob demanda) e tipografia `@fontsource/inter` restrita ao subset `latin`.
7. **Limites de importação/exportação DOCX no Estúdio (`1.4.0-rc.1`):**
   - A importação de arquivos `.docx` pessoais como **modelos editáveis** ou **papéis timbrados** extrai o texto estruturado (via `mammoth`) preservando integralmente o arquivo original criptografado no cofre, mas leiautes complexos proprietários do Microsoft Word (como caixas de texto flutuantes múltiplas, SmartArt, colunas irregulares ou formas VML complexas) não são convertidos 1:1 para elementos livres no canvas — nesses casos, recomenda-se exportar o papel timbrado do Word em `PDF` ou `PNG` de alta resolução para fidelidade visual pixel a pixel.
   - Arquivos `.docm` (com suporte a macros), binários ActiveX e archives ZIP com expansão excessiva são rejeitados por segurança.
   - **Assinaturas visuais** gravadas no Estúdio são representações gráficas ilustrativas que exigem autorização explícita por documento e **não substituem** assinatura eletrônica avançada/qualificada (ICP-Brasil).
8. **Status de candidato (`1.4.0-rc.1`):** aguarda homologação visual humana das interfaces do Estúdio e teste de instalação/upgrade em máquina limpa antes de promoção à versão estável.
9. **Limitações do Explorador e do visualizador (`1.5.0`):**
   - **Sem anotações nem impressão direta no visualizador.** Não foram adicionados botões fictícios: para imprimir, use "Exportar cópia" (o arquivo exportado deixa de estar protegido pelo cofre) ou o formato "PDF para impressão" do Studio.
   - **DOCX e formatos não PDF/imagem/TXT** são exibidos como **prévia textual simplificada** (aviso explícito na tela); a fidelidade de leiaute só é garantida abrindo o arquivo exportado no Word.
   - **PDF digitalizado sem camada de texto:** a busca usa o texto do OCR e informa a contagem, mas não destaca posições na página.
   - **Ferramentas PDF geram derivados:** "Girar" e "Reorganizar" incluem só as páginas informadas; "Dividir" gera uma parte por operação; "Unir" usa o Montador de Dossiês. O original nunca é alterado.
   - **Arrastar arquivos do Windows** para o Explorador envia à Triagem (revisão humana obrigatória), não direto a uma pasta.
   - **Miniaturas** são geradas sob demanda e guardadas no banco cifrado (`explorer_thumbnails`), invalidadas pelo SHA-256; o cache em memória continua limitado a 80.
   - **Busca pelo conteúdo** só encontra texto que foi extraído na importação (camada de texto do PDF, OCR de imagens ou texto de documentos gerados). PDFs escaneados sem camada de texto (item 7) não são encontrados pelo conteúdo até que haja OCR página a página.
   - **Memória de campos** é isolada por cliente + processo: um valor só volta como sugestão no mesmo cliente e no mesmo processo. Por isso, ao abrir um processo novo, nada é sugerido até que seja digitado nele pela primeira vez (comportamento intencional para evitar reutilização indevida entre processos).
   - **Atualização a partir da 1.3.0/1.4.0-rc.1:** no primeiro login a 1.5.0 aplica as migrações `0013`/`0014`, depois de gravar automaticamente um backup pré-migração (`pre-migration-*.db`). O índice de conteúdo é preenchido com o texto já extraído; miniaturas são geradas sob demanda. Se algo falhar, a migração é revertida pela transação e o backup pré-migração e os `.jfbackup` existentes continuam disponíveis para restauração.
   - **Desfazer** vale para a sessão aberta do Explorador (até 20 ações); exclusão definitiva e exportações não podem ser desfeitas.
   - **Comparação automática de telas** usa referências geradas no Windows desta máquina; outra máquina, escala de tela ou fonte pode exigir regerar as referências (`--update-snapshots`) após revisão humana.
   - **Nó "Modelos e papéis timbrados"** apenas direciona ao Document Studio, onde modelos e papéis timbrados são gerenciados.
10. **Status (`1.5.0`):** versão final congelada e validada localmente; instalador entregue para a conferência final do usuário. Merge na `main`, tag `v1.5.0` e GitHub Release privada só após a aprovação explícita. O instalador continua **sem assinatura Authenticode** (SmartScreen pode alertar).
7. **PDFs exclusivamente escaneados sem camada de texto embutida:** a extração direta de PDF usa `pdfjs-dist` (`getTextContent`); quando um PDF tiver menos de 15 caracteres extraíveis (`hasSearchableText = false`), ele é sinalizado para revisão humana na triagem, enquanto imagens (`.png`, `.jpg`, `.jpeg`, `.webp`, `.tif`, `.tiff`) passam diretamente por OCR offline (`tesseract_por`). Rasterização automática página a página de PDFs puramente imagem para OCR em lote pode ser adicionada como melhoria incremental sem alterar o banco.
