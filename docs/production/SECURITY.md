# SECURITY.md — Modelo e Controles de Segurança (`v1.2.0`)

## 1. Modelo Criptográfico

- **Chave Mestra & DEK:** Uma *Data Encryption Key* (DEK) aleatória de 256 bits protege banco e cofre. A senha do usuário e o Kit de Recuperação Offline (`JF-XXXX-...`) derivam chaves de empacotamento via **`scrypt`** com salt único por usuário; os hashes de senha são comparados em tempo constante.
- **Cofre Documental (`src/services/vaultService.ts`):** Cada arquivo importado ou gerado é cifrado individualmente com **AES-256-GCM** e armazenado de forma imutável no cofre; arquivos originais do usuário nunca são sobrescritos.
- **Banco SQLCipher (`src/database/connection.ts`):** Criptografia em repouso gerida via chave hex derivada da DEK, com `PRAGMA cipher_memory_security = ON` e `PRAGMA secure_delete = ON`.
- **Segredos em Configurações:** Chaves opcionais como `datajud_config.customApiKey` e provedores de IA em nuvem são armazenados cifrados com `enc:v1:<base64>` (AES-256-GCM via DEK) e sinalizados com `is_sensitive = 1` em `app_settings`.

## 2. Autenticação, Bloqueio e RBAC

- **Proteção contra Força Bruta (`AuthService`):** Tanto `loginWithPassword` quanto `recoverWithOfflineKey` aplicam bloqueio progressivo em memória após falhas consecutivas (15s após 3 erros; 300s após 5 erros), zerando o contador no sucesso.
- **Isolamento DPAPI Windows:** O desbloqueio rápido via Windows DPAPI só pode existir em instalação monoposto; ao criar qualquer membro adicional da equipe, `dpapiEnabled` é desativado e `unlockWithDpapi()` bloqueia caso existam outros usuários ativos.
- **RBAC (6 perfis):** `admin`, `lawyer`, `intern`, `secretary`, `finance` e `viewer`, validados no processo Main em `defineSecureHandler`. Usuários autenticados podem alterar a própria senha (`settings:read`), enquanto gestão de equipe exige `security:manage`.
- **Inatividade e Bloqueio Rápido (`Ctrl+L`):** O encerramento ou bloqueio da sessão limpa imediatamente o timer de inatividade, encerra `WatchedFolderService`, limpa alertas da bandeja (`trayManager.clearBriefing()`), fecha o SQLCipher executando `wal_checkpoint(TRUNCATE)` e zera a DEK em memória.

## 3. Endurecimento Electron, IPC e Arquivos

- **Sandboxing Renderer:** `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`, `webviewTag: false`, `nodeIntegrationInSubFrames: false`, `nodeIntegrationInWorker: false`.
- **Content Security Policy (CSP):** Injetada em tempo de build diretamente no `out/renderer/index.html` (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'`).
- **Path Traversal & Symlinks (`src/security/pathGuard.ts`):**
  - `assertPathInsideRoot` valida `fs.realpathSync` para neutralizar escapes via *symlinks* ou *junctions* NTFS.
  - `assertSafeExportPath` recusa caminhos UNC (`\\servidor\...`), diretórios internos protegidos do cofre e extensões executáveis/scripts (`.exe`, `.bat`, `.cmd`, `.ps1`, `.vbs`, `.js`, `.mjs`, `.lnk`, `.msi`, `.dll`).
- **Prevenção a Injection:**
  - **CSV / XLSX Formula Injection:** células textuais iniciadas por `=`, `+`, `-`, `@`, tab ou CR recebem prefixo `'`, preservando números negativos válidos.
  - **FTS5 Injection:** consultas globais (`SearchService`) higienizam operadores e limitam tokens a 12 termos com `try/catch`.
  - **SSRF & URLs Externas:** `openExternalUrl` e adaptadores Ollama validam protocolo/origem (`loopback` IPv4/IPv6 e domínios permitidos) com `redirect: 'error'` e rejeição de caracteres de controle ou credenciais embutidas na URL.
- **Cadeia de Auditoria e Logs Sanitizados:** `audit_logs` encadeados por hash SHA-256 verificável (`verifyChain`); CPFs, CNPJs, tokens `Bearer`/`ApiKey` e chaves sensíveis são redigidos (`[REDACTED]`) por `sanitizeAuditSummary` antes de gravar no banco ou em `DiagnosticLogger`.
