# SECURITY_AUDIT.md — Auditoria de Segurança e Remediações (`v1.2.0`)

**Baseline auditada:** `v1.1.0` (tag `pre-final-release-baseline`, commit `4a2fd83`)  
**Versão remediada:** `v1.2.0`

## Resumo das Achados & Estado Final

Todas as vulnerabilidades identificadas na Fase 1 (Análise Estática, Electron, IPC, Banco de Dados, Sistema de Arquivos e Privacidade) foram corrigidas e verificadas por testes automatizados.

| ID | Severidade | Área / Arquivo | Achado Original | Correção Aplicada na v1.2.0 | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SEC-01` | Alta | `src/services/authService.ts` | Ausência de limite contra força bruta no login e chave de recuperação | Implementado `loginGuard` com lockout progressivo (15s / 300s) e reset em sucesso | Corrigido e Testado |
| `SEC-02` | Alta | `src/main/ipc/handlers.ts`, `authService.ts` | Canais pré-auth (`AI_ENV_STATUS`, seletores de pasta/imagem) acessíveis quando já inicializado e bloqueado; exposição de caminhos no `status` bloqueado | Travados após `initialized && !isUnlocked()`; `SYSTEM_SELECT_IMAGE` exige auth (`office:write`); `getStatus()` redige `vaultRootPath`/`backupRootPath` (`null`) | Corrigido e Testado |
| `SEC-03` | Alta | `src/security/pathGuard.ts`, `handlers.ts` | Ausência de verificação de symlinks/junctions e caminhos de exportação perigosos (UNC / `.exe` / cofre interno) | `assertPathInsideRoot` usando `realpathSync`; `assertSafeExportPath` aplicado nas exportações IPC | Corrigido e Testado |
| `SEC-04` | Média | `electron.vite.config.ts`, `src/main/index.ts` | CSP apenas em `onHeadersReceived` (inconsistente para `file://`), permissões de window/webview não reforçadas | Meta CSP injetada no `index.html` no build; `webviewTag: false`, `nodeIntegrationInWorker: false`, `will-attach-webview` negado e `will-navigate` estrito | Corrigido e Verificado |
| `SEC-05` | Média | `src/core/finance/calculations.ts`, `xlsxLite.ts` | Possível CSV/XLSX Formula Injection em células exportadas e limite ausente no parser XML XLSX | Sanitização de prefixos `=`, `+`, `-`, `@`, `\t`, `\r` (mantendo negativos numéricos); limite 50 MB XML e 100.000 linhas no XLSX | Corrigido e Testado |
| `SEC-06` | Média | `src/modules/datajudService.ts`, `aiAssistantService.ts` | `datajud_config.customApiKey` gravado sem criptografia adicional e buffers de chave sem zeroização em `finally` | `customApiKey` cifrado com `enc:v1:` AES-256-GCM + `is_sensitive=1`; buffers zerados com `.fill(0)` em blocos `finally`; `SessionManager.withDek()` | Corrigido e Testado |
| `SEC-07` | Média | `src/services/authService.ts` | DPAPI compartilhado permanecia ativo mesmo após adicionar outros usuários na equipe | Desativa `dpapiEnabled` ao criar usuário da equipe e bloqueia `unlockWithDpapi()` no modo multiusuário | Corrigido e Testado |
| `SEC-08` | Média | `src/services/backupService.ts` | Ausência de teto de descompressão `gunzip`, TOCTOU em leitura dupla na restauração e log de caminho completo | `MAX_GUNZIP_BYTES` (512 MB), teto de contêiner 1 GB, leitura única verificada em `restoreBackupToDirectory`, `targetFolder` resumido | Corrigido e Testado |
| `SEC-09` | Média | `src/modules/*Service.ts`, `importersService.ts` | Leituras de arquivos sem validação prévia de tamanho máximo/magic bytes | Checagem via `fs.statSync` + magic bytes (ZIP `PK`, áudio WAV/MP3/OGG/M4A, WEBP, PDF) e limite de tamanho | Corrigido e Verificado |
| `SEC-10` | Baixa | `src/security/audit.ts`, `diagnosticLogger.ts` | Regex de auditoria sem redação explícita de CNPJ/Bearer/ApiKey; ausência de logger rotativo | Adicionada redação para CNPJ, tokens `Bearer`/`ApiKey` e chaves sensíveis; criado `DiagnosticLogger` rotativo sanitizado | Corrigido e Testado |
| `SEC-11` | Baixa | `src/integrations/ai/adapters.ts`, `aiRuntimeService.ts`, `main/index.ts` | Risco residual em redirecionamentos Ollama, URLs com credenciais embutidas, `openExternalUrl` permissivo e busca de executável no PATH | `redirect: 'error'` no Ollama, bloqueio de `username`/`password` em URL, suporte IPv6 `[::1]`, `openExternalUrl` restrito a domínios permitidos + `auth: settings:read`, checagem canônica Windows para binários | Corrigido e Verificado |
| `SEC-12` | Baixa | `src/modules/searchService.ts` | Consultas FTS5 malformadas ou muito longas podiam gerar exceções de sintaxe SQL | Limite de 12 tokens e bloco `try/catch` defensivo | Corrigido e Verificado |

## Verificação Pós-Remediação
- `npm audit --omit=dev`: **0 vulnerabilidades** em produção.
- `tests/integration/rbac-and-audit-hardening.test.ts` + `ipc-security.test.ts` + `security-hardening-and-stress.test.ts`: **100% aprovados** pós-build v1.2.0.
