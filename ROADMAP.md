# ROADMAP.md — Plano de Evolução por Fases do JurisFlow

## Operação de release definitiva

As Fases 00 de proteção e 01 de verificação da auditoria anterior foram encerradas em 02/12/2026. A Fase 02 de inventário e arquitetura aguarda aprovação. O [tracker da operação](docs/definitive-release/MASTER_AUDIT_TRACKER.md) registra evidências, pendências e o ponto de recuperação.

## 1. Visão de Dependências entre Fases

```mermaid
flowchart LR
    F0["Fase 0\nPlanejamento"] --> F1["Fase 1\nFundação & Auth"]
    F1 --> F2["Fase 2\nGestão Jurídica & Kanban"]
    F2 --> F3["Fase 3\nTriagem, OCR & PDF"]
    F2 --> F4["Fase 4\nAgenda, Prazos & Alertas"]
    F3 --> F5["Fase 5\nSegurança, Backup & Auditoria"]
    F4 --> F5
    F5 --> MVP(["Marco MVP v1.0\nInstalador & Cenário Integrado"])
    MVP --> F6["Fase 6\nProdutividade & Trello Import"]
    F6 --> F7["Fase 7\nFinanceiro & Automações"]
    F7 --> F8["Fase 8\nAssistente IA Opcional"]
    F8 --> F9["Fase 9\nAuditoria Final & Release"]
```

---

## 2. Quadro de Status das Fases

| Fase | Nome | Escopo Resumido | Status Atual |
| :--- | :--- | :--- | :--- |
| **Fase 0** | Planejamento | Arquitetura, 50+ tabelas, design system, ADRs e 18 arquivos de memória | **Concluída** (30/11/2026) |
| **Fase 1** | Fundação | Electron + React + TS strict + SQLCipher/Drizzle + IPC seguro + Auth + Setup inicial | **Concluída** (30/11/2026) |
| **Fase 2** | Gestão Jurídica Básica | Clientes, Áreas, Casos, Processos, Kanban estilo Trello, Tarefas, Dashboard, Meu Dia | **Concluída** (30/11/2026) |
| **Fase 3** | Documentos Inteligentes | Importação, Cofre imutável, OCR local, Triagem + Revisão, Pastas, Checklists, PDF/Dossiês | **Concluída** (30/11/2026) |
| **Fase 4** | Agenda e Prazos | Agenda múltipla, Calculadora multi-regime, Feriados, Notificações Windows, Bandeja | **Concluída** (30/11/2026) |
| **Fase 5** | Segurança Operacional | Reforço criptográfico, Backup criptografado, Restauração validada, Auditoria e Testes | **Concluída** (30/11/2026) |
| **Fase 6** | Produtividade Jurídica | Atendimentos, Modelos DOCX/PDF, Petições, Busca Global FTS5, WhatsApp, Trello Import | **Concluída** (30/11/2026) |
| **Fase 7** | Financeiro e Automações | Honorários, Fluxo de caixa, Recibos, Relatórios, Motor de Automações | **Concluída** (01/12/2026) |
| **Fase 8** | IA Avançada (Opcional) | Ollama, Gemini, OpenAI, Claude, RAG citado, Defesa Prompt Injection | **Concluída** (01/12/2026) |
| **Fase 9** | Auditoria e Entrega | Auditoria completa, Otimização, Instalador NSIS final, Manual e Release v1.0 | **Concluída** (01/12/2026) |
| **v1.4.0-rc.1** | Document Studio | Identidade visual, 12 papéis timbrados, biblioteca, kits, exportação DOCX/PDF | **Candidato** (02/12/2026) — absorvido pela 1.5.0 |
| **v1.5.0** | Explorador & Visualizador PDF | Correção do modal de revisão, nova revisão pré-geração, visualizador PDF profissional, Explorador com pastas virtuais (`0013`) | **Estável** (02/12/2026) — inclui busca pelo conteúdo, miniaturas persistidas, sugestão por hábito, memória de campos, desfazer múltiplo, novo padrão visual e comparação de telas (`0014`); instalador final aguardando conferência do usuário antes do merge, da tag e da GitHub Release privada |
| **v1.6.0-beta** | Calculadoras, DJEN e visualizador | Calculadoras trabalhista, financeira e previdenciária com índices do BCB embutidos (`0015`); Diário de Justiça Eletrônico como 2ª fonte do CNJ; monitoramento de intimações pela OAB com checagem diária e audiência sugerida (`0016`); sumário e abertura rápida no visualizador de PDF | **Beta** (02/12/2026) — para teste por advogado parceiro; sem desvio de escopo |

---

## 3. Critérios Objetivos de Conclusão por Fase

- **Fase 0 — Planejamento:** Todos os 18 arquivos de memória persistente criados, consistentes entre si e aprovados pelo usuário. *(Atingido em 30/11/2026, aguardando aprovação para Fase 1.)*
- **Fase 1 — Fundação:** Janela Electron abre com `contextIsolation: true` e `sandbox: true`; banco SQLite/SQLCipher inicializa com migrations; setup inicial persiste dados do escritório; bloqueio por senha e inatividade funcionam; testes unitários/integração da Fase 1 passam.
- **Fase 2 — Gestão Jurídica Básica:** CRUD completo de Clientes (com validação CPF/CNPJ e conflito de interesses), Casos, Processos, Tarefas, Kanban drag-and-drop persistente e Dashboard com contadores reais do banco.
- **Fase 3 — Documentos Inteligentes:** Importação de lote misto preservando originais; OCR offline em português no `UtilityProcess`; detecção de duplicatas e múltiplos titulares; fila de revisão humana funcional; organização `Área -> Cliente -> Caso -> 01..10`; exportação para Windows Explorer; checklists atualizados; união/divisão/tarja verificada/dossiê PDF funcionais.
- **Fase 4 — Agenda e Prazos:** Cálculo multi-regime com memória passo a passo e confirmação obrigatória; agenda diária/semanal/mensal; notificações nativas Windows + Bandeja + recuperação pós-reinício testadas.
- **Fase 5 — Segurança Operacional & Validação MVP:** Backup completo (banco + cofre + config) e restauração validada em diretório limpo; cadeia `audit_logs` verificada; testes do Cenário Integrado (Antônio Duailibe & Vanessa Lima) e empacotamento inicial validados.
- **Fase 6 — Produtividade Jurídica:** Ficha de atendimento, gerador DOCX/PDF, biblioteca de petições com verificador de consistência, Busca Global `Ctrl+K` (FTS5 inclusive em texto OCR), envio preparado WhatsApp e importação JSON/CSV do Trello com undo.
- **Fase 7 — Financeiro e Automações:** Lançamentos em centavos com separação escritório vs clientes, parcelas, recibos, exportação XLSX/CSV/PDF e motor de automações com idempotência e modo de teste.
- **Fase 8 — IA Avançada:** Adaptadores Ollama/Gemini/OpenAI/Claude funcionais sob opt-in explícito, RAG com citação de arquivo/página e bateria de testes contra prompt injection aprovada.
- **Fase 9 — Auditoria e Entrega:** Auditoria independente de segurança/código, zero falhas críticas nos 28 testes obrigatórios, instalador NSIS gerado e testado em instalação/atualização/desinstalação preservando dados.
