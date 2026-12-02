# ARCHITECTURE.md — Arquitetura Técnica de Produção (`v1.2.0`)

## 1. Visão Geral

O **JurisFlow — Intelligent Legal Workspace (`v1.2.0`)** é uma aplicação desktop **Windows 10/11 (x64)** construída sobre modelo **100% local-first** e **zero telemetria**, organizada em quatro camadas isoladas com fronteiras de segurança estritas:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Renderer Process (React 19 + TypeScript Strict + Vite + Tailwind CSS v4) │
│ • contextIsolation: true | sandbox: true | nodeIntegration: false        │
│ • CSP embutida via <meta http-equiv="Content-Security-Policy">          │
│ • ErrorBoundary global e por módulo + React.lazy (24 módulos)            │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ window.jurisflow (contextBridge)
┌───────────────────────────────┴─────────────────────────────────────────┐
│ Preload Bridge (`out/preload/index.cjs` — 31,00 kB)                     │
│ • Expõe exclusivamente canais IPC tipados e validados por schema Zod     │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ ipcMain.handle + sender check (fail-closed)
┌───────────────────────────────┴─────────────────────────────────────────┐
│ Main Process (`out/main/index.js` — 905,87 kB)                           │
│ • AuthService (scrypt + DEK wrapping + brute-force lockout + RBAC 6x)    │
│ • SessionManager (DEK em RAM, zeroizada com .fill(0) no lock/finally)    │
│ • 24 Serviços de Domínio Jurídico (`src/modules/*`, `src/services/*`)    │
│ • UtilityProcess OCR Worker (`tesseract.js` + `@tesseract.js-data/por`)  │
│ • DiagnosticLogger rotativo sanitizado (`logs/jurisflow.log`, 2 MB x 5)  │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ better-sqlite3-multiple-ciphers + Drizzle
┌───────────────────────────────┴─────────────────────────────────────────┐
│ Persistência Local Criptografada (`%LOCALAPPDATA%\JurisFlowData`)       │
│ • Banco `jurisflow.db` (SQLCipher, WAL, `secure_delete=ON`)              │
│ • Cofre documental (`vault/`, AES-256-GCM por arquivo com chave DEK)     │
│ • Backups `.jfbackup` (tar/gzip interno + AES-256-GCM + manifesto SHA256)│
└─────────────────────────────────────────────────────────────────────────┘
```

## 2. Fronteiras e Ciclo de Vida

- **Main Process (`src/main/index.ts`):**
  - Lock de instância única (`app.requestSingleInstanceLock()` com restauração da janela ativa no `second-instance`).
  - Handlers globais `uncaughtException`, `unhandledRejection`, `render-process-gone` e `child-process-gone` gravando eventos sanitizados no `DiagnosticLogger`.
  - Bloqueio estrito de navegação (`will-navigate`), `will-attach-webview`, `setWindowOpenHandler(() => ({ action: 'deny' }))` e `setPermissionCheckHandler(() => false)`.
  - Encerramento único e ordenado (`before-quit`): interrompe monitoramento de pastas, zera `SessionManager`, executa `PRAGMA wal_checkpoint(TRUNCATE)` via `conn.close()` e libera recursos.
- **IPC Router (`src/main/ipc/handlers.ts`):**
  - Verificação fail-closed de `event.senderFrame?.url` contra origem do renderer local.
  - Validação Zod em 100% dos payloads de entrada, autenticação obrigatória nos canais privados e matriz RBAC com 6 perfis (`admin`, `lawyer`, `intern`, `secretary`, `finance`, `viewer`).
  - Portões de pré-autenticação (`AI_ENV_STATUS`, `SYSTEM_SELECT_DIRECTORY`) permitidos apenas antes de `configStore.initialized === true`.
- **Workers & ASAR Unpacked (`electron-builder.yml`):**
  - Módulos nativos e trabalhadores desempacotados em `app.asar.unpacked`: `better-sqlite3-multiple-ciphers`, `sharp`, `tesseract.js`, `@tesseract.js-data/por`, `pdfjs-dist/legacy/build` (`pdf.worker.mjs`), `out/main/ocr.worker.js`.

## 3. Persistência e Migrations

- **Motor:** `better-sqlite3-multiple-ciphers@13.2.0` + `drizzle-orm@0.45.4` (`src/database/connection.ts`, `src/database/migrations.ts`).
- **Pragmas obrigatórios de segurança e concorrência:**
  - `cipher_memory_security = ON`
  - `journal_mode = WAL`
  - `foreign_keys = ON`
  - `busy_timeout = 5000`
  - `secure_delete = ON`
  - `wal_checkpoint(TRUNCATE)` ao encerrar conexão.
- **Histórico de Migrations:** `0001` a `0010`, incluindo `0009` (`time_entries`) e `0010` (`v12_production_indexes` com 16 índices de cobertura para prazos, tarefas, movimentações, auditoria e consultas frequentes).
