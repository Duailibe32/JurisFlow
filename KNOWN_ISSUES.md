# KNOWN_ISSUES.md — Riscos, Limitações Conhecidas e Mitigações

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
4. **WhatsApp na v1.0 (Fase 6):** será implementado apenas preparo de texto e abertura assistida da conversa/cópia de mensagem; automação clandestina de WhatsApp Web é proibida.
5. **Escopo Atual (Fase 5 — MVP Core concluído):** estão implementados e validados (inclusive via Playwright Electron E2E) Fundação, Clientes, Casos, Processos, Kanban, Tarefas, Dashboard, Meu Dia, Cofre Documental Imutável, OCR offline (`tesseract.js` + `@tesseract.js-data/por`), Triagem Inteligente, Revisão Humana, Checklists (19 modelos), Exportação de Pastas Windows, PDF/Dossiês/ZIP, Tarja Verificada, Agenda (5 visões), Central de Prazos Multi-Regime, Audiências, Notificações Nativas Windows, Bandeja (`Tray`), Backup Criptografado (`.jfbackup`) e Restauração Validada com Kit Offline. Os módulos Pós-MVP (Atendimentos, Gerador DOCX/PDF, FTS5, WhatsApp, Trello Import, Financeiro, Relatórios, Automações, IA Opcional e Instalador NSIS) compõem as **Fases 6 a 9**.
6. **Tamanho do bundle Renderer (`872,63 kB` no entrypoint; `PdfViewer` e páginas em chunks separados):** mitigado na Fase 3 aplicando `React.lazy` + `Suspense` em `AppShell.tsx`, separando `PdfViewer` (`814,73 kB`), `KanbanPage` (`139,66 kB`), `DocumentsPage` (`38,21 kB`) e `TriagePage` (`24,53 kB`). Otimização complementar com `manualChunks` para ícones/componentes base pode ser avaliada na Fase 9 se necessário.
7. **PDFs exclusivamente escaneados sem camada de texto embutida:** a extração direta de PDF usa `pdfjs-dist` (`getTextContent`); quando um PDF tiver menos de 15 caracteres extraíveis (`hasSearchableText = false`), ele é sinalizado para revisão humana na triagem, enquanto imagens (`.png`, `.jpg`, `.jpeg`, `.webp`, `.tif`, `.tiff`) passam diretamente por OCR offline (`tesseract_por`). Rasterização automática página a página de PDFs puramente imagem para OCR em lote pode ser adicionada como melhoria incremental sem alterar o banco.
