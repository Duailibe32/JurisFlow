# JurisFlow — auditoria independente

## Estado em 02/12/2026

**Fases 00 e 01 concluídas. Fase 02 aguardando aprovação conforme AGENTS.md.**

A auditoria começa no commit `ecfbfc8b1880a8e9a91b713c539ab0b72ff02af7`, antes em `main`, 11 commits à frente da referência local `origin/main`. A branch `codex/definitive-release` foi criada nesse commit. O índice estava vazio e a única alteração rastreada era `README.md` (+59/−6). A edição permaneceu no workspace, fora do índice.

| Referência da auditoria anterior | Objeto local |
| --- | --- |
| `pre-final-release-baseline` e `4a2fd83` | `4a2fd8339aa1316d82d09d4ec835d4282778c9c0` |
| `86a1551` | `86a1551676b596d3e591e2386b1c871597bb2a25` |
| `2f3939e` | `2f3939e090c2b44878b38683977a3bfb316eed73` |
| `ecfbfc8` | `ecfbfc8b1880a8e9a91b713c539ab0b72ff02af7` |

## Recuperação

O diretório local `%LOCALAPPDATA%\JurisFlow-AuditRecovery\ecfbfc8` contém `baseline.bundle` com o histórico alcançável pelas referências da tabela, o manifesto `baseline-manifest.txt`, cópias byte a byte do README e de `VaultPage.tsx`, e os arquivos existentes no primeiro nível de `release/`. As configurações rastreadas estão no bundle. A verificação confirmou histórico completo no bundle e igualdade de SHA-256 de cada cópia com seu original. Para recuperar, clone o bundle em outro diretório e aplique as duas cópias nos caminhos relativos registrados no manifesto. Use o clone para conferência antes de qualquer substituição no workspace.

| Instalador preservado | Bytes | SHA-256 |
| --- | ---: | --- |
| `JurisFlow-Setup-1.0.0-x64.exe` | 195867178 | `44d00f2d568b5093e8c56f173cec38ebb930105f84c5473d5517cc2cd59f3241` |
| `JurisFlow-Setup-1.1.0-x64.exe` | 195877620 | `1aa4af38384a0cbecf0958231b14fc05bff3d49976f3e5baa184a7a34bccaa18` |
| `JurisFlow-Setup-1.2.0-x64.exe` | 195104220 | `bc421ddc1376787d683dff7b76fcde65745d29ab7cd00f9490df73fbea52020a` |

O SHA-256 do instalador 1.2.0 coincide com o manifesto anterior. O executável original em `release/win-unpacked/JurisFlow.exe` também coincide com o manifesto anterior (`ebc4ebcc880da6bc5f51b8ae2763dc17dfd1071dba478784021aafa7fd1b2380`). O pacote descompactado foi preservado no local de origem. O hash comprova a correspondência entre arquivos e registros locais. Assinatura, procedência e funcionamento do pacote seguem pendentes de verificação.

## Itens encontrados no baseline

| ID | Evidência | Estado |
| --- | --- | --- |
| BASE-01 | [A regra `vault/`](../../.gitignore#L27) ignora `src/renderer/src/features/vault/VaultPage.tsx`. A listagem do Git para esse diretório está vazia e o [AppShell importa o módulo](../../src/renderer/src/features/shell/AppShell.tsx#L105). | Na Fase 01, a tipagem do renderer no snapshot Git falhou com `TS2307` no import. |
| BASE-02 | [README](../../README.md#L34) descreve a v1.2.0-dev, enquanto [KNOWN_ISSUES](../../KNOWN_ISSUES.md#L24) registra entrega v1.2.0. | Divergência documental. A edição local do README foi preservada. |
| BASE-03 | A [especificação](../../PRODUCT_SPEC.md#L68) prevê OCR para páginas sem texto, enquanto [KNOWN_ISSUES](../../KNOWN_ISSUES.md#L26) descreve revisão humana nesses casos. | Divergência documental. Comportamento em execução pendente. |

O inventário de ignorados também encontrou `node_modules/`, `out/`, `release/`, `test-results/`, `tsconfig.node.tsbuildinfo` e `tsconfig.web.tsbuildinfo`. São entradas locais fora da árvore versionada. Os resultados históricos e as verificações desta operação estão no relatório da Fase 01.

## Próxima fase

A [verificação independente](PREVIOUS_AUDIT_VERIFICATION.md) classifica as alegações anteriores e registra sete achados novos para tratamento. O parecer anterior de produção permanece sem validação independente.

Após aprovação, inventariar módulos, rotas, IPC, serviços, workers, tabelas, permissões, integrações, tarefas, backups e empacotamento. Produzir mapa de arquitetura e matriz de funcionalidades a partir da implementação.

[Contexto de retomada](RESUME_CONTEXT.md) · [Decisões](DECISION_LOG.md) · [Alterações](CHANGE_TRACKER.md)
