# TEST_PLAN.md — Estratégia de Testes e Critérios de Qualidade

## 1. Política Geral de Testes
- **Dados 100% Sintéticos:** é terminantemente proibido usar nomes, CPFs, documentos ou processos de clientes reais em fixtures ou scripts de teste. Geradores sintéticos criarão PDFs, imagens PNG/JPG (para OCR) e arquivos DOCX em tempo de execução.
- **Pirâmide de Testes:**
  1. **Unitários (`Vitest`):** regras puras em `src/core` e `src/security` (CPF/CNPJ, prazos processuais, classificadores documentais, derivação de chave, `PathGuard`).
  2. **Integração (`Vitest` + SQLite real em pasta temporária):** migrations Drizzle, repositórios, transações, fila de triagem, recuperação de interrupção, PDF/tarja definitiva, backup e restauração completa.
  3. **Ponta a Ponta (`Playwright` + Electron):** inicialização do app real compilado, fluxos de UI, drag-and-drop, persistência pós-reinício e Cenário Integrado.

---

## 2. Matriz dos 28 Testes Obrigatórios (Seção 37)

| # | Requisito de Teste | Tipo | Fase Alvo |
| :--- | :--- | :--- | :--- |
| 01 | Cadastro de cliente (PF/PJ, validação CPF/CNPJ) | Unitário + Integração | Fase 2 |
| 02 | Detecção de duplicidade e conflito de interesses | Unitário + Integração | Fase 2 |
| 03 | Criação de casos jurídicos vinculados a cliente/área | Integração | Fase 2 |
| 04 | Persistência integral após fechar e reabrir o aplicativo | E2E Electron | Fases 1–5 |
| 05 | Movimentação de cartões no Kanban e ordem persistida | Integração + E2E | Fase 2 |
| 06 | Importação de documentos (PDF, imagem, DOCX, lote) | Integração | Fase 3 |
| 07 | Reconhecimento OCR local em português (`por`) | Integração (Worker) | Fase 3 |
| 08 | Documentos com vários titulares/CPFs (bloqueio de auto-vínculo) | Unitário + Integração | Fase 3 |
| 09 | Classificação ambígua enviada para fila de revisão humana | Integração + E2E | Fase 3 |
| 10 | Documentos corrompidos ou extensão adulterada (sem crash) | Integração | Fase 3 |
| 11 | Arquivos duplicados detectados por SHA-256 | Integração | Fase 3 |
| 12 | Recuperação de processamento interrompido (retomada idempotente) | Integração | Fase 3 |
| 13 | Geração de PDF unido, índice, numeração e tarja definitiva verificada | Integração | Fase 3 |
| 14 | Preservação intacta dos arquivos originais e alerta de assinatura | Integração | Fase 3 |
| 15 | Criação de pastas exportadas reais no Windows Explorer | Integração | Fase 3 |
| 16 | Cálculo de prazos (CPC, Penal, CLT, Administrativo, Horas) | Unitário | Fase 4 |
| 17 | Feriados nacionais/locais, virada de ano, finais de semana e recesso | Unitário | Fase 4 |
| 18 | Alteração de calendários forenses e recálculo/marcação preliminar | Integração | Fase 4 |
| 19 | Disparo e confirmação de notificações nativas | Integração + E2E | Fase 4 |
| 20 | Recuperação de alertas não exibidos após reinicialização | Integração | Fase 4 |
| 21 | Geração de documentos DOCX/PDF com sinalização de faltantes | Integração | Fase 6 |
| 22 | Fluxo financeiro em centavos (escritório vs valores de cliente) | Unitário + Integração | Fase 7 |
| 23 | Permissões RBAC aplicadas no backend/IPC | Integração | Fases 1 e 5 |
| 24 | Segurança do IPC (rejeição de canais/payloads/paths inválidos) | Integração | Fase 1 |
| 25 | Criação de backup criptografado com verificação de integridade | Integração | Fase 5 |
| 26 | Restauração completa em diretório limpo e validação de dados | Integração + E2E | Fase 5 |
| 27 | Preservação de dados em simulação de atualização do aplicativo | E2E / Packaging | Fase 9 |
| 28 | Validação de instalação e desinstalação Windows NSIS (dados preservados) | Manual assistido + Checklist | Fase 9 |

---

## 3. Roteiro do Cenário de Teste Integrado (Seção 42)

Será automatizado como suíte dedicada em `tests/e2e/integrated-scenario.spec.ts` (conclusão na Fase 5) utilizando documentos sintéticos gerados em `tests/fixtures/`:
1. Configurar escritório fictício no Onboarding.
2. Cadastrar **Antônio Duailibe** (CPF fictício válido) -> Caso **Aposentadoria** (*Direito Previdenciário*).
3. Cadastrar **Vanessa Lima** (CPF fictício válido) -> Caso **Cobrança indevida** (*Direito do Consumidor*).
4. Importar em **lote único** os 6 documentos de Antônio (RG, CPF, Procuração, Declaração de hipossuficiência, Comprovante de residência, CNIS), os 5 de Vanessa (RG, CPF, Procuração, Contrato, Comprovantes de pagamento) e **1 arquivo ambíguo** (contendo nomes/CPFs de ambos ou título genérico sem identificação clara).
5. Validar que o sistema:
   - Executa OCR/extração local;
   - Sugere classificação e separa corretamente os documentos de Antônio (Previdenciário) e Vanessa (Consumidor);
   - Retém o arquivo ambíguo na fila de revisão humana com alerta explícito;
   - Organiza os arquivos aprovados nas respectivas subpastas e atualiza os checklists;
   - Gera 1 dossiê PDF consolidado para Antônio e 1 dossiê PDF consolidado para Vanessa mantendo todos os originais intactos;
   - Exporta as pastas organizadas para diretório temporário verificável.
6. Cadastrar e confirmar prazos para os casos, movimentar cartões no Kanban e executar backup criptografado.
7. Encerrar completamente o processo Electron, reabrir e validar 100% da persistência de clientes, casos, documentos, checklists, prazos e posição dos cartões.
