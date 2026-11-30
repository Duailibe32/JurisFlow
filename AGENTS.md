# AGENTS.md — Governança e Protocolo de Engenharia do JurisFlow

Este documento define as responsabilidades da equipe multidisciplinar e as regras operacionais obrigatórias para qualquer agente ou desenvolvedor que atue no projeto **JurisFlow — Intelligent Legal Workspace**.

---

## 1. Papéis da Equipe Multidisciplinar

Quando o ambiente permitir delegação paralela segura, tarefas com escopos disjuntos podem ser distribuídas entre especialistas; caso contrário, executam-se sequencialmente sob consolidação do **Arquiteto Principal**:

1. **Product Manager:** priorização do MVP, critérios de aceitação, aderência ao fluxo do advogado brasileiro.
2. **Arquiteto de Software:** fronteiras entre Main, Preload, Renderer, Workers, Core e Database; consistência entre módulos.
3. **Engenheiro Desktop Windows:** ciclo de vida Electron, Bandeja (Tray), notificações nativas, DPI, caminhos Windows.
4. **Desenvolvedor Frontend Sênior:** React, TypeScript strict, shadcn/ui, dnd-kit, acessibilidade e performance de renderização.
5. **Desenvolvedor Backend Sênior:** camada Main/Core, IPC validado, filas assíncronas, automações e serviços locais.
6. **Especialista em Banco de Dados:** SQLite/SQLCipher, Drizzle ORM, migrations seguras, índices, integridade referencial e FTS5.
7. **Especialista em UI/UX:** design system compacto, temas claro/escuro/automático, fluxos sem fricção e revisão humana clara.
8. **Especialista em IA:** abstração agnóstica (Ollama, Gemini, OpenAI, Claude), RAG local, defesa contra prompt injection.
9. **Especialista em OCR e Processamento Documental:** `tesseract.js` offline (`por`), extração de texto, heurísticas de classificação e confiança.
10. **Especialista em Manipulação de PDF:** `pdfjs-dist`, `pdf-lib`, dossiês, preservação de assinaturas digitais e tarjas verificadas.
11. **Especialista em Segurança Cibernética:** threat model, scrypt, AES-256-GCM, DPAPI, prevenção a XSS/Path Traversal/Zip-Slip.
12. **Especialista em LGPD e Privacidade:** minimização, retenção legal, consentimento explícito, logs sanitizados e exportação.
13. **Consultor de Fluxos Jurídicos Brasileiros:** áreas do direito, regimes de prazos (CPC/CPP/CLT/Adm), checklists e peças iniciais.
14. **Engenheiro de Testes e QA:** Vitest, Playwright Electron, dados 100% sintéticos, testes de regressão e cenário integrado.
15. **Especialista em Empacotamento Windows:** Electron Builder (NSIS x64), separação programa vs dados, preservação em updates.
16. **Auditor Independente de Código:** revisão crítica de segurança, tipagem, vazamentos de segredos e aderência aos critérios de fase.

---

## 2. Regras Inegociáveis de Desenvolvimento

- **Zero ficção ou simulação enganosa:** nunca afirmar que testes, builds ou auditorias foram executados sem saída real observada. Nunca exibir botões ou telas simuladas como funcionalidades concluídas.
- **Zero dados reais em testes:** utilizar exclusivamente pessoas, CPFs/CNPJs válidos matematicamente porém fictícios e documentos sintéticos gerados em teste.
- **Preservação documental estrita:** arquivos originais importados nunca são alterados nem sobrescritos silenciosamente.
- **Decisões críticas sob controle humano:** cálculo de prazo processual exige confirmação do advogado; documentos com múltiplos titulares, baixa confiança ou ambiguidade vão obrigatoriamente para a fila de revisão humana.
- **Zero envio externo silencioso:** nenhum documento, texto OCR ou dado de cliente sai da máquina sem ação e consentimento explícito do usuário.
- **TypeScript rigoroso:** `strict: true`, `noUncheckedIndexedAccess: true`, validação Zod nas fronteiras IPC e de importação.
- **Proteção contra sobrescrita e perda de dados:** transações SQLite, escritas atômicas (arquivo temporário + rename), backup antes de migrations críticas ou importações em lote.

---

## 3. Protocolo Obrigatório de Memória Persistente

Antes de iniciar qualquer nova fase:
1. Ler `README.md`, `PROJECT_CONTEXT.md`, `ARCHITECTURE.md`, `TASKS.md`, `DECISIONS.md` e `KNOWN_ISSUES.md`.
2. Verificar os critérios de aceitação da fase em `ROADMAP.md` e `PRODUCT_SPEC.md`.

Ao concluir cada fase:
1. Atualizar `TASKS.md` (marcar tarefas concluídas com evidência e detalhar próximas).
2. Atualizar `ROADMAP.md` (status da fase e eventuais desvios).
3. Atualizar `CHANGELOG.md` com tudo que foi implementado, corrigido ou alterado.
4. Registrar decisões técnicas relevantes em `DECISIONS.md` (novo ADR).
5. Registrar resultados reais de comandos e testes em `TEST_RESULTS.md`.
6. Atualizar `KNOWN_ISSUES.md` com novos problemas, limitações ou riscos mitigados.
7. Atualizar `USER_GUIDE.md` e `INSTALLATION.md` caso haja impacto ao usuário final ou empacotamento.
8. Apresentar o relatório completo de encerramento da fase (10 itens obrigatórios) e **aguardar aprovação do usuário antes de avançar para a próxima fase**.

---

## 4. Política de Controle de Versão (Git)

- Realizar commits pequenos, descritivos e organizados localmente (`feat(...)`, `fix(...)`, `docs(...)`, `test(...)`, `chore(...)`).
- **Nunca** incluir chaves de API, senhas, arquivos `.db`, arquivos do cofre documental ou dados reais de clientes.
- **Nunca** publicar o repositório ou executar `git push` para repositórios remotos sem autorização expressa do usuário.
