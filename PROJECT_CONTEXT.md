# PROJECT_CONTEXT.md — Contexto, Origem e Ambiente do JurisFlow

## 1. Visão Geral e Origem da Demanda

O **JurisFlow — Intelligent Legal Workspace** nasce para resolver um problema prático e cotidiano da advocacia brasileira: a fragmentação de ferramentas entre quadros de acompanhamento (Trello), agendas/planilhas de prazos, pastas manuais do Windows, editores de PDF externos e atendimento descentralizado.

### Necessidades Originais Expressas pelo Advogado Fundador
1. **Fluxo visual estilo Trello + Agenda integrada:** organizar clientes, atendimentos e processos em quadros e cartões com dados completos e prazos visíveis.
2. **Controle rigoroso de prazos pós-protocolo:** ao protocolar uma petição ou registrar uma intimação, digitar/calcular o prazo e receber lembretes recorrentes e confiáveis no Windows.
3. **Triagem, renomeação e unificação inteligente de documentos:** ao receber arquivos avulsos do cliente (RG, CPF, declaração de hipossuficiência, procuração, comprovante de residência, CNIS, etc.), jogar tudo no sistema para que ele reconheça o conteúdo, identifique o cliente, padronize os nomes (ex.: `01 - RG - Antonio Duailibe.pdf`), organize na pasta correta e permita juntar rapidamente os documentos escolhidos em um PDF único pronto para envio/protocolo.
4. **Separação automática por área jurídica:** clientes de **Direito Previdenciário** organizados automaticamente em sua estrutura própria de Previdenciário; clientes de **Direito do Consumidor** em sua estrutura própria de Consumidor (e demais áreas configuráveis), permitindo também exportar pastas organizadas no Windows Explorer.

### Evolução Estratégica
Embora o uso inicial seja em **escritório particular individual** no Windows, toda a arquitetura é desenhada com separação de camadas, controle de acesso (RBAC), identificadores estáveis e abstração de serviços para possibilitar **futura comercialização e expansão** (múltiplos usuários, servidor dedicado, portal do cliente, integrações oficiais e apps móveis), sem comprometer a independência offline da versão desktop v1.0.

---

## 2. Referências Conceituais (Inspiração Funcional)

O JurisFlow extrai conceitos consolidados de mercado sem copiar marcas, interfaces ou código proprietário:
- **Trello:** quadros, listas, cartões arrastáveis, etiquetas e checklists rápidos.
- **Notion:** páginas estruturadas de cliente/caso com propriedades e notas organizadas.
- **Google Drive:** repositório pesquisável com hierarquia lógica de pastas e visualização prévia.
- **ClickUp:** prioridades, subtarefas, visualizações múltiplas (Kanban/Lista/Tabela/Calendário) e automações.
- **Adobe Acrobat:** visualização de PDF, união, divisão, extração/rotação de páginas, OCR pesquisável, numeração e tarja definitiva.
- **Astrea e ADVBOX:** aderência ao vocabulário e rotina jurídica brasileira (CNJ, intimações, audiências, honorários, fichas de atendimento).
- **Obsidian:** conexões explícitas entre fatos, provas, documentos, tarefas, casos e peças jurídicas.
- **Assistentes de IA modernos:** análise contextual sob demanda com citação de fonte (arquivo/página) e sem alucinações.

---

## 3. Ambiente Local Observado (Fase 0 — 30/11/2026)

Verificação real realizada na estação de desenvolvimento:

| Item | Valor Observado | Impacto no Projeto |
| :--- | :--- | :--- |
| Sistema Operacional | Microsoft Windows 11 Pro 64 bits (`10.0.26300`) | Alvo primário nativo x64 |
| Workspace do Código | `c:\Users\duail\OneDrive\Desktop\_Revisar\Antigravity` | **Atenção:** localizado dentro do OneDrive (ver alerta abaixo) |
| Node.js | `v26.12.1` | Runtime recente; atenção ao ABI de módulos nativos no Electron |
| npm | `11.20.0` | Gerenciador de pacotes padrão adotado (`package-lock.json`) |
| Git | `2.56.1.windows.1` | Disponível para versionamento local |
| Python | `3.12` | Disponível como suporte para `node-gyp` se necessário |
| Compilador C++ | Ferramentas de Build do Visual Studio 2022 | Viabiliza compilação nativa de SQLite/SQLCipher no Windows |
| `pnpm` / `yarn` | Não instalados | Usar `npm` como padrão oficial do projeto |
| `tesseract` (CLI) | Não instalado no PATH | Confirma adoção de `tesseract.js` + `por.traineddata` embarcado offline |

> [!WARNING]
> **Alerta Crítico sobre OneDrive:** O diretório atual de desenvolvimento está sincronizado pelo OneDrive. Para o código-fonte isso é administrável (com `.gitignore` adequado), porém **o banco de dados SQLite ativo e o cofre documental de execução do JurisFlow NUNCA deverão ficar dentro de pastas sincronizadas em nuvem (OneDrive, Google Drive, Dropbox)** devido ao risco de bloqueio de arquivo, corrupção de WAL e vazamento automático de dados sigilosos de clientes. O instalador e a configuração inicial do JurisFlow adotarão diretórios locais dedicados fora de pastas sincronizadas e exibirão alerta caso o usuário tente apontar para o OneDrive.
