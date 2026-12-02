# Verificação independente da auditoria v1.2.0

Data de referência 02/12/2026. Escopo da Fase 01. Comparação da árvore inicial em `ecfbfc8` com `pre-final-release-baseline`. Revisados o tracker anterior, os registros de release da raiz, os 15 documentos em `docs/production/`, os diffs e o pacote local existente. As classificações abaixo se aplicam à extensão da evidência indicada. Evidência estática confirma a presença ou a ausência de controles. A eficácia em execução exige validação própria.

| Commit | Alteração verificada |
| --- | --- |
| `4a2fd83` | Introduziu gestão de equipe, verificador de atualização, backup agendado e modo demonstração. A tag de baseline aponta para esse commit, com versão 1.1.0 no manifesto. |
| `86a1551` | Removeu o serviço demo e dois protótipos, alterou controles IPC, auth, arquivos, backup, UI, consultas e adicionou três testes. |
| `2f3939e` | Elevou a versão para 1.2.0, removeu três dependências diretas e ajustou o versionamento de textos e imagens do NSIS. |
| `ecfbfc8` | Registrou 15 documentos de produção, tracker e registros de release. |

O intervalo após a tag altera 84 arquivos. A revisão separou segurança, serviços/renderer e cobertura de testes em leituras independentes. A auditoria anterior fica preservada como registro histórico.

## Alegações de release e testes

| Alegação anterior | Classificação | Evidência independente |
| --- | --- | --- |
| v1.2.0, Electron 45.5.0, React 19, TypeScript rigoroso, 24 dependências diretas | **Confirmada** para metadados | Manifesto no ASAR indica v1.2.0. Lock fixa Electron 45.5.0. Manifesto declara React 19 e 24 dependências de produção. Configurações TypeScript habilitam `strict` e `noUncheckedIndexedAccess`. Versões embutidas de Chromium e Node ainda não verificadas. |
| Typecheck, lint, build e tamanhos dos bundles | **Confirmada** no workspace atual | Typecheck e lint com saída 0. Build em saída temporária com saída 0. Main 905,87 kB, preload 31,00 kB, entrada renderer 440,24 kB, PdfViewer 798,96 kB e 8 fontes Inter latin, nos tamanhos arredondados do Vite. O build incluiu `VaultPage`, presente localmente e fora do Git. Em um snapshot de `ecfbfc8` gerado com `git archive`, usando as dependências já instaladas, a tipagem do renderer falhou com `TS2307` no import e `TS2322` no uso do componente. |
| 38 arquivos e 87 testes Vitest aprovados em 9,56 s | **Parcialmente confirmada** | O Git contém 38 arquivos e 87 declarações. A execução atual foi de 3 arquivos escolhidos e 13 testes aprovados. O tempo e a aprovação integral históricos continuam sem confirmação independente. |
| Um E2E aprovado, com RBAC e pós-build | **Parcialmente confirmada** | O Playwright listou 1 teste. O spec usa o Electron do npm e `out/main/index.js`, sem bandeja. A inspeção confirma onboarding, isolamento básico do renderer, cadastro, mensagem de criação de backup e reinício. O E2E não cobre a matriz RBAC, restauração ou NSIS. Execução do E2E pendente. |
| E2E valida RBAC | **Incorreta** | O spec mantém o mesmo usuário administrador nos dois lançamentos. As asserções sobre acesso ao Node no renderer verificam isolamento de contexto. |
| Migração e preservação de dados da v1.1.0 | **Parcialmente confirmada** | O teste gera uma base sintética até `0005`, aplica até `0010` e verifica cliente, documento cifrado e presença de backup. Upgrade real da v1.1.0, restauração do backup pré-migração e resíduos de demo não foram verificados. [Teste](../../tests/integration/upgrade-and-packaging-audit.test.ts#L53) |
| Estresse, tempos e integridade reportados | **Parcialmente confirmada** | O teste usa serviços para clientes/casos e SQL direto para tarefas/prazos. Há uma amostra e limiares para três operações. `integrity_check`, busca, cadeia e backup têm asserções. Os tempos históricos, os percentis e a escala documental permanecem sem confirmação. [Teste](../../tests/integration/security-hardening-and-stress.test.ts#L302) |
| 24 módulos operacionais | **Parcialmente confirmada** | A verificação anterior conta flags de módulo. Fluxos de produção por módulo serão inventariados e testados nas próximas fases. [Teste](../../tests/integration/upgrade-and-packaging-audit.test.ts#L159) |
| Demo e protótipos removidos | **Confirmada** para os componentes e marcadores identificados | Três arquivos removidos. Marcadores correspondentes ausentes de `src/` e de 36 JS/CJS/HTML de `out/` no ASAR. Ausência de registros legados em upgrades ou de outros placeholders segue pendente. |
| ASAR com 12.709 entradas, sem fonte de primeira parte, testes ou docs no topo | **Confirmada** para o pacote local | Entradas de topo `node_modules`, `out` e `package.json`. Sem source maps em `out/`. Dependências incluem mapas, entre eles 12 do PDF.js. OCR worker, PDF worker legado e dados `por` têm flag de desempacotamento. Execução instalada pendente. |
| Setup 195.104.220 bytes, binário 250.417.152 bytes, hashes divulgados | **Confirmada** para os arquivos locais | Tamanhos conferidos e SHA-256 conferidos na Fase 00. Binário principal PE x64. O stub do Setup é PE x86, compatível com distribuição de payload x64. |
| Assinatura ausente | **Confirmada** para estes binários | Diretório de certificados PE com tamanho zero em Setup e JurisFlow.exe. O cmdlet de assinatura não carregou seu módulo neste ambiente. |
| Suporte Windows 10/11, instalação offline e preservação em update/desinstalação | **Não testável no ambiente atual** como homologação em máquinas limpas | Requer ambientes isolados com as versões-alvo e ciclos completos. A opção de instalar Ollama chama o Winget. O guia raiz ainda indica saída 1.1.0 no passo de recompilação. |
| 0 avisos de produção e 4 moderados de desenvolvimento | **Não confirmada** quanto às contagens | Lock contém `esbuild@0.18.20` via `@esbuild-kit` e `drizzle-kit` de desenvolvimento. Ausentes como pacotes no ASAR. Consulta de avisos, licenças e SBOM transitória ficam na fase de cadeia de suprimentos. |
| 92,9/100 e “Aprovado com ressalvas” | **Não confirmada** como avaliação independente | O veredito textual está no relatório. A nota não apareceu no tracker, nos registros de testes ou nos 15 documentos de produção pesquisados. Os achados desta revisão impedem adotar o parecer anterior. |

## Alegações de segurança anteriores

| ID | Classificação | Evidência e pendência |
| --- | --- | --- |
| SEC-01 | **Confirmada** para o limite descrito | `AuthService` aplica bloqueio progressivo em memória à senha e recuperação. Persistência após reinício e comportamento em concorrência seguem pendentes. |
| SEC-02 | **Confirmada** para os canais nomeados | Controles de bloqueio e redação de caminhos presentes. O status pré-auth ainda inclui a lista de usuários e seus perfis. |
| SEC-03 | **Parcialmente confirmada** | `assertPathInsideRoot` usa caminhos canônicos. A checagem de destinos de exportação contra raízes protegidas ainda é lexical. Revisar todas as escritas e a contenção no Windows. [Paths](../../src/security/pathGuard.ts#L67) |
| SEC-04 | **Parcialmente confirmada** | Flags e meta CSP presentes. A release ainda considera configuração de renderer de desenvolvimento, e o remetente IPC é vinculado à janela/frame sem comprovar origem pela URL no guard. [Main](../../src/main/index.ts#L462) · [IPC](../../src/main/ipc/handlers.ts#L2837) |
| SEC-05 | **Parcialmente confirmada** | Sanitização CSV/XLSX e limites declarados no parser. O teto XML é conferido depois de materializar a entrada, sem limitar o custo de descompressão. [Parser](../../src/core/spreadsheets/xlsxLite.ts#L209) |
| SEC-06 | **Parcialmente confirmada** | Cifragem em gravações IPC com DEK. Leitura ainda aceita formato legado e o serviço aceita gravar sem DEK. O helper `withDek` está definido, sem chamadas localizadas. |
| SEC-07 | **Parcialmente confirmada** | Criação de equipe desativa DPAPI e desbloqueio tem guarda. A atualização de configurações ainda pode persistir `dpapiEnabled` nesse cenário. |
| SEC-08 | **Parcialmente confirmada** | Restauração tem leitura única, limites e verificação do payload. Escrita do destino precede validação da cadeia. O exportador não garante que a saída respeite o limite do restaurador. |
| SEC-09 | **Parcialmente confirmada** | Há validações de tamanho e assinatura em vários fluxos. Algumas leituras validam metadados separadamente da abertura, e há validações após leitura. |
| SEC-10 | **Parcialmente confirmada** | Rotação e redação por padrões/chaves presentes. Logs de mensagens livres e URLs exigem revisão de minimização. |
| SEC-11 | **Parcialmente confirmada** | Validações de URL, allowlist e restrição de redirecionamento presentes. A resolução de executável ainda aceita o resultado do PATH sem provar procedência. |
| SEC-12 | **Parcialmente confirmada** | FTS5 limita a 12 tokens. O tratamento amplo converte falhas do banco/índice em lista vazia, igual à resposta de busca sem resultados. [Busca](../../src/modules/searchService.ts#L278) |

A configuração de SQLCipher, WAL, `secure_delete`, `busy_timeout`, `cipher_memory_security` e checkpoint foi localizada. A eficácia dos pragmas na biblioteca distribuída está pendente. A migração `0010` contém 16 instruções de índices, mas a lista de tabelas no relatório de desempenho diverge do SQL. As opções de consentimento para IA e DataJud são visíveis no código. Zero telemetria, ausência de envio silencioso, escopo efetivo do RAG e operação offline completa exigem validação de execução. A revisão de licenças e privacidade seguirá nas fases respectivas.

## Correções funcionais alegadas e regressões

| ID anterior | Classificação | Evidência |
| --- | --- | --- |
| BUG-01 | **Confirmada** no registro IPC | Troca de senha exige `settings:read`. O caso novo chama o serviço com perfil secretaria. A cobertura por IPC para todos os perfis segue pendente. |
| BUG-02 | **Confirmada** na estrutura | Encerramento e limpeza consolidam listener e callback de bloqueio. Concorrência e falhas durante o fechamento não foram ensaiadas. |
| BUG-03 | **Confirmada** no código | Runner trata saída limpa sem resposta e encerra a promessa. Worker instalado pendente. |
| BUG-04 | **Confirmada** na resolução | Resolvedor normaliza o caminho ASAR e o arquivo foi localizado no pacote. Execução instalada pendente. |
| BUG-05 | **Parcialmente confirmada** | Transações adicionadas, mas o número do recibo sai de transação separada, antes da gravação, sem unicidade no banco. Dossiê registra sucesso antes da etapa ZIP. Escritas em disco não participam do rollback SQLite. |
| BUG-06 | **Confirmada** no código | Cache e cancelamento do render presentes. Troca rápida, consumo de memória e uso instalado pendentes. |
| BUG-07 | **Confirmada** no código | Cronômetro isolado e handlers de teclado atualizados. Impacto em renderização não mensurado. |
| BUG-08 | **Parcialmente confirmada** | Estado `submitting` desabilita botões. Idempotência da operação financeira continua sem comprovação. |
| BUG-09 | **Confirmada** para app e paths NSIS revisados | `app.getVersion()`, `${VERSION}` e versão do manifesto no branding. O texto estático da licença foi atualizado manualmente. |
| BUG-10 | **Confirmada** para os componentes removidos | As remoções aparecem no diff e os marcadores pesquisados estão ausentes do pacote. |

| ID novo | Prioridade preliminar | Achado estático e tratamento esperado |
| --- | --- | --- |
| REV-01 | P1 | Dashboard e Meu Dia montam respostas de domínios distintos com permissão única. O Dashboard inclui dados financeiros, de auditoria e backup sob `office:read`. Meu Dia inclui cartões e prazos sob `tasks:read`. Aplicar RBAC por domínio antes de consultar ou devolver dados. [IPC](../../src/main/ipc/handlers.ts#L783) · [Resultados](../../src/modules/dashboardService.ts#L270) |
| REV-02 | P1 | Restauração só está disponível com sessão e permissão de backup, embora o guia recomende a tela inicial. O serviço materializa conteúdo antes de checar a cadeia, e a UI pode exibir sucesso com cadeia inválida. Validar em destino intermediário, publicar somente após os controles e disponibilizar o fluxo documentado em instalação limpa. O envelope no cabeçalho fica separado do payload autenticado e precisa de integridade explícita. [IPC](../../src/main/ipc/handlers.ts#L1545) · [Serviço](../../src/services/backupService.ts#L549) · [UI](../../src/renderer/src/features/backup/BackupPage.tsx#L196) |
| REV-03 | P1 | Número de recibo selecionado antes de geração assíncrona e persistência. Garantir reserva atômica, unicidade e comportamento idempotente. [Financeiro](../../src/modules/financeService.ts#L572) |
| REV-04 | P1 | Otimização da triagem mantém um snapshot de pendências durante aprovação em lote. A operação individual não exige estado pendente e pode duplicar vínculos e auditoria. Proteger a transição de estado e idempotência no domínio. [Triagem](../../src/modules/triageService.ts#L455) |
| REV-05 | P2 | Auditoria de dossiê indica sucesso antes da criação do ZIP. Condicionar o registro de sucesso à conclusão e definir limpeza de saídas incompletas. [Dossiê](../../src/modules/documentsService.ts#L516) |
| REV-06 | P2 | Otimização do Meu Dia zerou contadores e esvaziou labels no DTO dos cartões. Efeito visível ainda pendente. [Dashboard](../../src/modules/dashboardService.ts#L393) |
| REV-07 | P2 | Busca devolve vazio quando há erro inesperado do SQLite. Preservar o retorno seguro para entradas inválidas e sinalizar indisponibilidade. [Busca](../../src/modules/searchService.ts#L293) |

Os testes removidos de demo correspondiam ao recurso eliminado. O substituto testa ausência de conteúdo de exemplo no cenário montado e presença de dados cadastrados, sem reproduzir migração com dados legados. A varredura de upgrade cobre três marcadores no fonte. A inspeção do ASAR desta fase é evidência separada. O teste de recuperação integrado tem cobertura superior ao benchmark no mesmo host, com reabertura do banco restaurado e asserções sobre clientes, documentos, checklist, prazo, cartão e cadeia. [Cenário integrado](../../tests/integration/mvp-integrated-scenario.test.ts#L391)

A Fase 01 encerra a verificação das alegações anteriores com as limitações registradas. A Fase 02 fará o inventário completo da implementação e das superfícies, antes de novas correções.
