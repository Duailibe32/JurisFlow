# CHANGELOG.md — Histórico Oficial de Versões (`v1.2.0`)

## [1.2.0] — 2026-12-02 (Operação Final Release)

### Removido (Eliminação de Demonstração e Prototipagem)
- Removido integralmente o `DemoModeService` (`src/modules/demoModeService.ts`), canais IPC `demo:*`, namespace `window.jurisflow.demo` no Preload e cartões/abas de demonstração na UI.
- Removidos componentes residuais de protótipo de Fase 1 (`FoundationHome.tsx` e `PlannedModuleView.tsx`) e placeholders nominalmente personalizados do `OnboardingWizard.tsx`.

### Segurança & Privacidade (LGPD)
- Lockout progressivo contra força bruta no login e na recuperação por chave offline (`AuthService`).
- Bloqueio de canais pré-auth (`AI_ENV_STATUS`, seletores) quando o cofre já está inicializado e fechado; redação de caminhos (`vaultRootPath`/`backupRootPath`) no `status` bloqueado.
- Bloqueio de DPAPI compartilhado em ambientes multiusuário (`createTeamUser` desativa DPAPI; `unlockWithDpapi` recusa quando há usuários não-admin ativos).
- Troca de própria senha corrigida para qualquer perfil autenticado (`settings:read`), mantendo gestão de equipe restrita a `security:manage`.
- Verificação fail-closed da origem do remetente IPC; endurecimento de janelas (`webviewTag: false`, `nodeIntegrationInWorker: false`, `will-navigate` estrito) e injeção automática de `<meta http-equiv="Content-Security-Policy">` no build do Renderer.
- Cifragem AES-256-GCM (`enc:v1:`) da `customApiKey` do DataJud com `is_sensitive = 1`; zeroização de DEK e chaves de IA em blocos `finally` (`SessionManager.withDek()`).
- Defesa anti-symlink/junction (`fs.realpathSync`) em `assertPathInsideRoot` e bloqueio de UNC, diretórios do cofre e extensões executáveis em `assertSafeExportPath`.
- Neutralização de CSV/XLSX Formula Injection (`buildCsvBuffer` e `buildXlsxBuffer`) preservando números negativos válidos + limites de descompressão/linhas (`50 MB` XML / `100.000` linhas).
- Logger diagnóstico rotativo (`DiagnosticLogger`, 2 MB × 5 arquivos) com redação automática de CPF, CNPJ, `Bearer`/`ApiKey` e chaves sensíveis.
- Hardening do adaptador Ollama (`redirect: 'error'`, bloqueio de credenciais em URL, IPv6 `[::1]`) e checagem canônica Windows de binários.

### Banco de Dados, Estabilidade & Performance
- Pragmas SQLCipher reforçados: `cipher_memory_security = ON`, `busy_timeout = 5000`, `secure_delete = ON` e `wal_checkpoint(TRUNCATE)` ao fechar conexão.
- Schema `timeEntries` em Drizzle e Migration `0010` (`v12_production_indexes`, 16 índices de produção).
- Envolvimento de escritas compostas em `sqlite.transaction(...)` nos serviços de documentos, triagem, notificações, agenda, checklists, financeiro e agendamento de backups.
- Correção do worker de PDF (`app.asar.unpacked`) e promessa pendente em `ocrRunner.ts`.
- Otimização de `getMyDaySummary` (consulta SQL única) e `batchApproveLowRisk`; remoção de dependências não utilizadas (`zustand`, `react-hook-form`, `@hookform/resolvers`).
- `ErrorBoundary` global e por módulo no React, isolamento do timer de 1s em `<LiveTimerElapsed />`, lazy loading e cache de proxy no `PdfViewer`, fontes Inter restritas ao subset `latin` e travas anti-duplo clique no Financeiro.

### Empacotamento Windows (`x64`)
- Versionamento dinâmico para `1.2.0` em `package.json`, `installer.nsh`, `LICENSE-PTBR.txt` e `generate-branding.mjs`.
- Instalador NSIS x64 (`release/JurisFlow-Setup-1.2.0-x64.exe`) auditado e acompanhado de `release/SHA256SUMS.txt`.
