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
5. **Escopo Atual (Fase 2 concluída):** fundação, segurança, onboarding, clientes, casos, processos, Kanban estilo Trello, tarefas, dashboard real e Meu Dia estão implementados; os módulos de Triagem Inteligente/OCR/PDF (Fase 3), Prazos/Notificações (Fase 4) e Backup/Restauração (Fase 5) serão entregues nas próximas etapas.
6. **Tamanho do bundle Renderer (`1.187 kB`):** com a adição de `@dnd-kit`, o chunk único do renderer ultrapassou 1 MB; na Fase 3/9 será aplicado *code-splitting* por rota/módulo (`React.lazy`) para manter carregamento instantâneo.
