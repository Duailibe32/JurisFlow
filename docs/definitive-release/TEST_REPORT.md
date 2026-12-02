# Validação do candidato pessoal 1.3.0-rc.1

Somente bancos e documentos sintéticos foram usados. O código avaliado está no commit `21dbf1c`.

| Verificação | Resultado observado |
| --- | --- |
| TypeScript e ESLint | Código de saída 0 para ambos na rodada final. |
| Snapshot de `git archive 21dbf1c` | O snapshot continha `VaultPage.tsx`. A tipagem Main/Node e renderer passou usando as dependências já instaladas na estação. |
| Vitest | **88/88 testes em 38 arquivos**, em 14,25 s na rodada final. Inclui prazo com contagem interrompida, tarja em página inexistente, SQLCipher com chave incorreta, DataJud sem data, reenvio financeiro e recuperação por kit sem sessão. |
| Playwright no Electron | **1/1** passou no build final em 5,6 s. O sandbox padrão bloqueou a abertura do Electron. A repetição usou o diretório temporário sintético do teste. Cobre configuração inicial, cadastro, backup e persistência após reabertura. |
| Build | Main, preload e renderer gerados em `out/personal/`. |
| NSIS e ASAR | Build do instalador concluído com código 0 usando Electron e cache local do NSIS após falha de DNS e restrição de execução do compilador no sandbox. ASAR com 12.710 entradas. Main idêntico ao build, CSP presente, sem marcadores de demonstração pesquisados e workers e módulos nativos esperados presentes. |
| Módulos nativos do pacote | Carregados a partir do ASAR em modo Node do Electron 45.5.0, Node 24.22.3 e Chromium 156.0.8078.109. O módulo SQLCipher gravou um banco sintético cifrado e recusou a chave incorreta. O módulo Canvas produziu PNG. |
| `npm audit --omit=dev` | **0 avisos** no retorno do cadastro público para as dependências de produção desta execução. |
| `npm audit` | **11 avisos**, dez moderados e um alto, em ferramentas de desenvolvimento. Os grupos são `esbuild` via Drizzle Kit, `minimatch` via Electron Builder e `tar`. Nenhum downgrade forçado foi aplicado. |

O Vitest reportou aviso sobre compatibilidade futura do carregamento da configuração Vite. O Electron emitiu aviso de depreciação de `safeStorage.isEncryptionAvailable`.

Continuam pendentes o ciclo do instalador em Windows limpo, os seis perfis pelo aplicativo instalado, a entrega real de alertas em suspensão e retomada, uma fixture v1 de referência e a recuperação em outra máquina. Também faltam cenários dedicados de interrupção abrupta, falta de espaço, dois cofres no mesmo destino e concorrência financeira simultânea. O E2E existente não cobre esses cenários.
