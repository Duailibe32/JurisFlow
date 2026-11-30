# PRIVACY.md — Diretrizes de Privacidade e LGPD do JurisFlow

## 1. Princípios de Privacidade desde a Concepção (Privacy by Design)

O JurisFlow processa dados pessoais e dados pessoais sensíveis (ex.: laudos médicos em ações previdenciárias, documentos de identidade, dados bancários) sob a ótica da **Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD)** e orientações da **ANPD**.

> [!NOTE]
> Este software implementa controles técnicos para apoiar a conformidade com a LGPD, mas **não declara conformidade jurídica automática**. Cabe ao escritório definir bases legais, termos de atendimento, política de privacidade própria e prazos de retenção aplicáveis a cada caso.

---

## 2. Compromissos Técnicos Implementados

1. **Local-First por Padrão:** todos os dados residem exclusivamente no computador do escritório. Não há telemetria oculta, analytics de terceiros nem sincronização automática em nuvem.
2. **Controle Estrito de Saída de Dados:**
   - OCR (`tesseract.js`) roda 100% offline.
   - Geração e manipulação de PDF rodam 100% offline.
   - Pesquisa Global (FTS5) indexa apenas localmente, dentro do armazenamento protegido.
   - IA externa (Fase 8) é **desabilitada por padrão** e exige consentimento explícito por provedor/requisição antes de enviar trechos selecionados.
3. **Minimização e Sanitização de Logs:**
   - `audit_logs` registra *quem*, *quando*, *qual ação* e *qual ID de entidade*, evitando armazenar conteúdo integral de petições, laudos ou dados pessoais sensíveis no texto do log.
   - Logs de diagnóstico de erros em disco aplicam mascaramento de padrões de CPF/CNPJ e e-mails.
4. **Gravação de Áudio / Atendimento (Fase 6):**
   - Recurso estritamente opcional, jamais iniciado automaticamente, exigindo marcação de ciência/consentimento do cliente na ficha de atendimento.

---

## 3. Retenção, Lixeira, Portabilidade e Eliminação Controlada

- **Lixeira Recuperável (`deleted_at`):** evita exclusão acidental e permite restauração imediata de clientes, casos ou documentos.
- **Preservação por Obrigação Legal ou Exercício Regular de Direitos:** documentos ligados a processos ativos, prestações de contas ou guarda legal configurada recebem trava de retenção impedindo eliminação definitiva acidental.
- **Eliminação Controlada:** quando autorizada após verificação de retenção, remove o registro lógico e sobrescreve/remove os arquivos criptografados associados no cofre (e alerta que backups antigos mantêm cópias até expirar a política de retenção de backups).
- **Portabilidade / Exportação do Titular:** funcionalidade planejada para exportar os dados estruturados e documentos vinculados a um cliente específico em pacote organizado para atendimento a requisições de acesso ou encerramento de mandato.
