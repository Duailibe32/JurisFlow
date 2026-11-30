# ARCHITECTURE.md — Arquitetura do Sistema JurisFlow

## 1. Visão Arquitetural Geral

O **JurisFlow** adota uma arquitetura desktop modular **local-first**, com isolamento estrito entre interface gráfica, regras de domínio, persistência transacional, segurança criptográfica e processamento pesado em background.

```mermaid
flowchart TB
    subgraph Renderer["Renderer Process (Sandbox + ContextIsolation)"]
        UI["React + TypeScript Strict + shadcn/ui"]
        Query["TanStack Query + Zustand"]
        PDFView["Visualizador PDF.js (WebWorker local)"]
    end

    Preload["Preload Bridge (contextBridge + API Whitelisted)"]

    subgraph Main["Main Process (Node / Electron Privilegiado)"]
        IPC["IPC Router + Validação Zod + Sessão/RBAC"]
        Core["src/core + src/modules (Domínio Jurídico)"]
        Sec["src/security (DEK/KEK, scrypt, DPAPI, Auditoria)"]
        DB["src/database (Drizzle ORM + SQLite/SQLCipher + FTS5)"]
        VaultSvc["src/services (Cofre Imutável, Exportação, Backup)"]
        Scheduler["Agendador (Prazos, Tray, Notificações Windows)"]
        Auto["src/automations + src/integrations (Opt-in)"]
    end

    subgraph Workers["Electron UtilityProcess Workers"]
        OCR["OCR Worker (tesseract.js + por.traineddata)"]
        PDFW["PDF Worker (pdf-lib, Dossiês, Tarja Definitiva)"]
        CryptoW["Hash/Cripto/Backup Worker (SHA-256, AES-256-GCM, ZIP)"]
    end

    Disk[("Armazenamento Local Windows\n(%APPDATA% + JurisFlowData fora do OneDrive)")]

    UI --> Query
    Query --> Preload
    Preload <-->|IPC Tipado| IPC
    IPC --> Sec
    IPC --> Core
    Core --> DB
    Core --> VaultSvc
    Core --> Scheduler
    Core --> Auto
    VaultSvc -->|MessagePort| OCR
    VaultSvc -->|MessagePort| PDFW
    VaultSvc -->|MessagePort| CryptoW
    DB --> Disk
    VaultSvc --> Disk
```

---

## 2. Fronteira de Processos e Segurança Electron

| Processo | Privilégios | Responsabilidades | Restrições |
| :--- | :--- | :--- | :--- |
| **Main (`src/main`)** | Acesso ao SO, SQLite e sistema de arquivos | Janelas, Tray, Notificações nativas, roteamento IPC, sessão/RBAC, orquestração de workers e agendamentos | Não executa OCR/PDF pesado na thread principal |
| **Preload (`src/preload`)** | Ponte restrita (`contextBridge`) | Expor `window.jurisflow.<modulo>.<acao>` com lista explícita de canais | Sem acesso direto a `fs`, `path` irrestrito ou `child_process` |
| **Renderer (`src/renderer`)** | `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` | UI React, estado efêmero, formulários, visualizador PDF.js | Zero acesso direto a disco, SQLite, chaves ou rede arbitrária |
| **UtilityProcess (`src/workers`)** | Processos Node isolados sem acesso à UI | OCR (`tesseract.js`), render/manipulação PDF (`pdf-lib`), extração `.docx`, SHA-256, AES-256-GCM, empacotamento ZIP | Recebem jobs delimitados com timeout, limite de memória e cancelamento |

### Content Security Policy (CSP)
```text
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self';
worker-src 'self' blob:;
connect-src 'self';
object-src 'none';
base-uri 'none';
frame-ancestors 'none';
```
*(Em Fase 8, conexões para provedores de IA ou integrações explicitamente autorizadas passam exclusivamente pelo Main Process — nunca diretamente pelo Renderer.)*

---

## 3. Estrutura de Diretórios do Código-Fonte

```text
src/
├── main/               # Bootstrap Electron, Tray, Windows Notifications, IPC Handlers, Lifecycle
├── preload/            # Exposição tipada via contextBridge
├── renderer/           # Páginas, componentes shadcn/ui, hooks, stores Zustand, temas
├── shared/             # Contratos IPC, schemas Zod, enums, tipos DTO, erros tipados
├── core/               # Regras puras de domínio (calculadora de prazos, CPF/CNPJ, conflitos, triagem)
├── modules/            # Serviços de casos de uso por módulo (clientes, casos, kanban, pdf, etc.)
├── database/           # Drizzle schema, client SQLite/SQLCipher, migrations SQL, seeds iniciais
├── services/           # VaultService, FolderExportService, BackupService, OcrOrchestrator, PdfService
├── security/           # KeyManager (scrypt/DEK/KEK/DPAPI), RBAC, PathGuard, AuditChain, InputSanitizer
├── workers/            # Entrypoints dos UtilityProcess (ocr.worker.ts, pdf.worker.ts, backup.worker.ts)
├── integrations/       # Interfaces e adaptadores opcionais (IA providers, Trello import, futuros tribunais)
└── automations/        # Trigger/Condition/Action engine com idempotência e logs (Fase 7)
tests/
├── unit/               # Regras puras (prazos, CPF/CNPJ, classificadores, criptografia, paths)
├── integration/        # Banco SQLite real temporário, migrations, cofre, PDF, backup/restauração
├── e2e/                # Playwright + Electron (fluxos críticos e cenário integrado)
└── fixtures/           # Geradores de documentos sintéticos (nunca dados reais)
resources/
├── icons/              # Ícones .ico / .png para app e bandeja
├── tessdata/           # por.traineddata empacotado localmente
└── templates/          # Checklists padrão, feriados nacionais base e modelos editáveis
docs/                   # Materiais auxiliares de arquitetura
```

---

## 4. Separação Programa vs Dados do Usuário

- **Binários do Programa (somente leitura pós-instalação):** `C:\Program Files\JurisFlow\` (ou `%LOCALAPPDATA%\Programs\JurisFlow\` em instalação por usuário). Atualizações substituem apenas esta pasta.
- **Metadados de Configuração Local:** `%APPDATA%\JurisFlow\config.json` (apenas ponteiro do cofre, preferências visuais e estado de janela — zero dados sigilosos).
- **Diretório de Dados do Escritório (`JurisFlowData`):** padrão em `%LOCALAPPDATA%\JurisFlowData` (ou caminho local escolhido pelo usuário fora de pastas sincronizadas):
  - `db/jurisflow.db` (+ `-wal` / `-shm`)
  - `vault/originals/<aa>/<doc_uuid>.enc` (originais imutáveis cifrados)
  - `vault/derived/<bb>/<version_uuid>.enc` (versões derivadas, dossiês, PDFs pesquisáveis)
  - `vault/thumbs/<cc>/<doc_uuid>.enc`
  - `staging/` (fila temporária de importação para recuperação de falhas)
  - `logs/` (logs técnicos sanitizados sem PII)
- **Diretório de Backups:** configurável (idealmente disco secundário/externo ou pasta local dedicada), contendo arquivos `.jfbackup` criptografados com manifesto SHA-256.

---

## 5. Contrato IPC Tipado e Seguro

Todo canal IPC segue o padrão `<dominio>:<acao>` (ex.: `clients:create`, `triage:importFiles`, `deadlines:calculate`, `vault:exportPdf`) e passa por uma pipeline única no Main:
1. **Verificação de Sessão Desbloqueada** (exceto canais públicos de auth/setup/status de bloqueio).
2. **Verificação de Permissão RBAC** (`requirePermission('documents:write')`).
3. **Validação Estrita com Zod** do payload de entrada.
4. **PathGuard** para qualquer caminho de entrada/exportação (prevenção contra `..`, symlinks fora da raiz permitida e nomes reservados Windows `CON`, `PRN`, `NUL`, etc.).
5. **Execução Transacional** com tratamento de erro padronizado (sem stack trace interno vazado à UI) e gravação de auditoria quando aplicável.

---

## 6. Subsistemas Críticos

### 6.1 Pipeline de Triagem Inteligente e Recuperação de Falhas
- Cada lote cria um registro em `import_batches` e cada arquivo um registro em `review_queue` / `documents` com máquina de estados persistente:
  `received -> hashed -> original_encrypted -> text_extracted -> classified -> awaiting_review -> approved | rejected | failed`.
- Se o aplicativo for fechado ou ocorrer falha de energia durante OCR de um lote de 50 arquivos, ao reabrir o JurisFlow detecta jobs presos em `processing` e retoma de forma idempotente a partir do último estágio concluído (baseado em `sha256` e arquivo preservado em `staging`/`vault`).

### 6.2 Repositório Imutável vs Estrutura Lógica Exportável
- O cofre físico **nunca** usa o nome do cliente no caminho físico, evitando quebra de links ao corrigir grafia ou alterar área jurídica.
- A árvore `Área -> Cliente -> Caso -> 01..10 Subpastas` é construída relacionalmente via `document_links` e materializada sob demanda quando o usuário aciona **Exportar Pastas** (escrita atômica com sanitização de nomes e controle de comprimento `< 240` chars).

### 6.3 Motor de PDF, Assinaturas Digitais e Tarjas Definitivas
- **Verificação de Assinatura:** inspeciona dicionários PDF (`/Type /Sig` ou `/ByteRange`). Se detectada assinatura, a interface alerta e **impede alteração in-place**, exigindo geração de documento derivado com aviso persistente.
- **União / Montador de Dossiê:** combina páginas selecionadas no PDF Worker, gera capa e índice com fontes UTF-8 (`@pdf-lib/fontkit`), numera páginas, adiciona bookmarks e particiona automaticamente em volumes quando ultrapassar o limite em MB configurado pelo usuário.
- **Tarja Definitiva:** rasteriza apenas as páginas que contêm regiões tarjadas em PNG de alta resolução (200–300 DPI) com blocos pretos sólidos, reconstroi a página como imagem pura e executa verificação automática com `pdfjs-dist` confirmando que o texto da área tarjada não é mais extraível.

### 6.4 Motor de Prazos Processuais
- Implementado em `src/core/deadlines/` como módulo puro, determinístico e 100% testado unitariamente.
- Recebe `{ dataEvento, tipoEvento, publicacaoEm, cienciaEm, regime, diasOuHoras, tribunalId, regraInclusao }`, consulta `court_calendars` e `holidays` (feriados nacionais, estaduais, municipais, forenses, recessos e suspensões), produz **memória de cálculo dia a dia** e marca `is_preliminary = true` se o calendário não estiver verificado para o período.

### 6.5 Sistema de Notificações e Bandeja (Tray)
- Serviço no Main Process verifica lembretes pendentes a cada 60s e na inicialização do app.
- Ao iniciar após computador desligado ou reiniciado, identifica lembretes com `scheduled_for <= now` ainda não confirmados e os exibe na Central de Notificações como **Alertas Recuperados**.
- Fechar a janela principal minimiza para a Bandeja do Windows (se configurado); o menu da bandeja oferece "Abrir JurisFlow", "Bloquear Cofre" e "Encerrar Completamente".

### 6.6 Camada Agnóstica de Inteligência Artificial (Fase 8)
- Interface `AiProviderAdapter`: `OllamaAdapter`, `GeminiAdapter`, `OpenAiAdapter`, `AnthropicAdapter`.
- **Desabilitada por padrão.** Quando ativada pelo usuário:
  - Solicita confirmação explícita antes de enviar qualquer contexto para provedores em nuvem.
  - Aplica `PromptGuard`: delimita trechos de documentos como dados passivos (`<documento_nao_confiavel>`), remove diretivas de comando injetadas e nunca concede acesso a ferramentas/filesystem ao modelo.
  - Exige citação de `document_id` e página para cada fato extraído.

---

## 7. Preparação para Expansão Futura (Pós-v1.0)

Para viabilizar futura versão multiusuário, portal do cliente e apps Android/iOS sem reescrever o domínio:
- Todas as entidades possuem **UUID** estável (`id`), `created_at`, `updated_at`, `deleted_at` e `created_by`.
- Regras de negócio vivem em `src/core` e `src/modules` desacopladas de APIs do Electron.
- **Proibição explícita:** nunca sincronizar o arquivo SQLite ativo entre máquinas via OneDrive/Dropbox. A expansão multiusuário usará API HTTP/TLS própria + banco servidor (PostgreSQL) com protocolo de sincronização explícito e isolamento multi-tenant por `office_id`.
