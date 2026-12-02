# PERFORMANCE_REPORT.md — Otimizações e Benchmark Real (`v1.2.0`)

## 1. Benchmark de Estresse Medido em SQLCipher Real

Executado sobre SQLite criptografado (SQLCipher + WAL + `cipher_memory_security=ON` + `secure_delete=ON`) no teste `tests/integration/security-hardening-and-stress.test.ts` pós-empacotamento `v1.2.0`:

| Operação Medida (Carga: 1.000 clientes, 1.000 casos, 1.000 tarefas, 1.000 prazos) | Tempo Real Observado |
| :--- | :--- |
| População transacional via serviços reais + cadeia de auditoria (`2.002` registros) | `3.016 ms` |
| `dashboardService.getDashboardSummary(sqlite, userId)` | **`4 ms`** |
| `dashboardService.getMyDaySummary(sqlite, userId)` (consulta unificada indexada) | **`7 ms`** |
| Reindexação global FTS5 (`searchService.rebuildIndex`, 2.000+ itens) | **`14 ms`** |
| Busca FTS5 acento-insensível (`searchService.search('Sintetico 0500')`) | **`1 ms`** |
| Exportação de Backup Completo Criptografado (`.jfbackup`) | **`145 ms`** |
| Restauração Completa + Verificação de Cadeia e Manifesto SHA-256 | **`142 ms`** |

## 2. Tamanho dos Artefatos de Build (`electron-vite build`)

| Artefato | v1.1.0 (Baseline) | v1.2.0 (Produção) | Otimização / Observação |
| :--- | :--- | :--- | :--- |
| `out/main/index.js` | `899,70 kB` | `905,87 kB` | Inclui novos módulos de segurança e logger sanitizado, sem `DemoModeService` |
| `out/preload/index.cjs` | `31,31 kB` | `31,00 kB` | Namespace `demo` removido |
| `out/renderer/assets/index-*.js` | `438,66 kB` | `440,24 kB` | Code-splitting ativo para todos os 24 módulos + `<ErrorBoundary>` |
| `out/renderer/assets/PdfViewer-*.js` | `813,96 kB` | `798,96 kB` | Lazy-loaded sob demanda em Documentos/Triagem; cache de proxy PDF |
| Fontes `@fontsource/inter` | Todos os alfabetos | **Apenas `latin` (8 arquivos woff/woff2)** | Removidos subsets cirílico/grego/vietnamita não usados em PT-BR |
| `release/JurisFlow-Setup-1.2.0-x64.exe` | `195,88 MB` (`v1.1.0`) | `195.104.220 bytes` (~195,1 MB) | Instalador NSIS x64 offline completo (inclui `por.traineddata` OCR) |

## 3. Otimizações Estruturais Implementadas

1. **Migration `0010` (`v12_production_indexes`):** Criação de 16 índices de banco em colunas de filtragem frequente (`deadlines`, `tasks`, `processes`, `process_movements`, `legal_cases`, `documents`, `audit_logs`, `notifications`, `calendar_events`, `financial_entries`, `time_entries`).
2. **Eliminação de Query N×7 no "Meu Dia":** `dashboardService.getMyDaySummary` substituído de loops por colunas de quadro para consulta SQL única ordenada com `LIMIT 15`.
3. **Aprovação em Lote na Triagem:** `triageService.batchApproveLowRisk` deixou de reconsultar `listReviewQueue` dentro de cada iteração.
4. **Isolamento do Cronômetro no Renderer:** `<LiveTimerElapsed />` encapsula o `setInterval` de 1s em `AppShell.tsx`, evitando re-renderizações globais do workspace inteiro enquanto um timer está ativo.
5. **Limpeza de Dependências Mortas:** Desinstalados `react-hook-form`, `@hookform/resolvers` e `zustand`, eliminando dependências não utilizadas em runtime.
