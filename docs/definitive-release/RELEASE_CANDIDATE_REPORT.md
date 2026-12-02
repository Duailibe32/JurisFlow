# JurisFlow `1.3.0` Stable (Uso Pessoal) — Resumo Executivo de Liberação

O produto foi estabilizado para **uso exclusivamente pessoal** na versão **`1.3.0`** (`electron-builder.yml` -> `release/v1.3.0/`, preservando integralmente o candidato `release/personal-1.3.0-rc.1/` e os instaladores anteriores `1.0.0`, `1.1.0` e `1.2.0`).

- **Principais fechamentos pós-RC1 (`1.3.0-rc.1` → `1.3.0`):**
  - **`N09` (Pendente eliminado):** Diário transacional atômico `vault-envelope.journal.json` gravado antes das transações SQLite em `recoverWithOfflineKey`, `changePassword`, `updateSecuritySettings`, `createTeamUser`, `updateTeamUser` e `resetTeamUserPassword`, com reconciliação automática pós-queda no próximo login/recuperação (`auth.envelope_reconciled`).
  - **`N05` (Modelos DOCX):** Leitura de modelos do cofre passou a conferir `source_sha256` via `VaultService.readDecrypted(...)`.
  - **`A03` (Reabertura explícita):** Criado `deadlinesService.reopenDeadline` + canal IPC `deadlines:reopen` exigindo justificativa, auditoria `deadlines.reopened`, reset de lembretes e nova confirmação humana obrigatória antes de ativar o prazo.
  - **Homologação funcional e regressão (`tests/integration/personal-release-homologation.test.ts`):** Validados em banco SQLCipher sintético homônimos separados, bloqueio cruzado de vínculos e dossiês, lote idempotente, tarja de sigilo, ZIP/erro sem falso positivo, cálculo/jurisdição/reabertura de prazos, caixa de entrada de notificações (`in_app`), parcelamento/parcial/quitação/cancelamento financeiro e conciliação com Dashboard, matriz RBAC dos 6 perfis, isolamento N04 da IA em nuvem, DataJud sem data fabricada, erro explícito de FTS5 e restauração integral v2 (senha e Kit Offline) + v1 + rejeição não-destrutiva de backup corrompido + isolamento entre cofres.

## Artefato Oficial `1.3.0` (Uso Pessoal)

- **Instalador Windows x64:** `release/v1.3.0/JurisFlow-Setup-1.3.0-x64.exe` (`195.139.199` bytes)
  - **SHA-256:** `3d1c0323dcd160196f1fac8f6fc3bdeb5a908519054b6fd434c1596bd9973374`
- **Executável Principal Desempacotado:** `release/v1.3.0/win-unpacked/JurisFlow.exe` (`250.417.152` bytes)
  - **SHA-256:** `b23878d0aef37f629b9f3c5acd0abb949c20b4f3403fe4888d7e890963a3f8a6`
- **Manifesto de Hashes:** `release/v1.3.0/SHA256SUMS.txt` (cobre Setup, `.blockmap`, `JurisFlow.exe` e `app.asar`).

## Limitações Explícitas Mantidas para Uso Pessoal

1. **Recuperação entre máquinas distintas / VM Windows limpa sem Node.js:** O fluxo completo de criação, backup `.jfbackup` e restauração integral foi homologado com sucesso no ambiente Windows local em diretórios isolados, porém restauração em hardware diferente e execução do instalador em VM Windows virgem não foram executadas fisicamente.
2. **Notificações em suspensão/retomada e PC desligado:** Lembretes perdidos enquanto o aplicativo ou o computador estão fechados/suspensos não disparam em segundo plano; são recuperados localmente na fila ao reabrir e desbloquear o cofre (`recoveredAfterRestart = true`). A entrega física de toasts nativos após ciclo de hibernação/suspensão do Windows não foi testada.
3. **Sem assinatura Authenticode comercial:** Autorizada para uso pessoal (`REL-001`). O Windows Defender SmartScreen pode solicitar confirmação ("Mais informações -> Executar assim mesmo") em primeira execução.
4. **PDFs puramente imagem sem camada de texto:** Sinalizados para revisão humana na triagem (OCR automático completo de imagens `.png`/`.jpg`/`.tif`/`.webp` preservado).
