# Decisões da auditoria

| Data | Decisão | Motivo e evidência |
| --- | --- | --- |
| 02/12/2026 | Isolar o trabalho em `codex/definitive-release`, no mesmo commit da árvore de trabalho inicial. | Preserva a referência `main` e a edição local do README. O Git confirmou a troca de branch com o README modificado. |
| 02/12/2026 | Guardar o ponto de recuperação em `%LOCALAPPDATA%\JurisFlow-AuditRecovery\ecfbfc8`. | O bundle preserva o histórico e as configurações rastreadas. As cópias incluem os arquivos relevantes fora do Git. O destino está fora do workspace sincronizado. |
| 02/12/2026 | Tratar a falta de `VaultPage.tsx` no Git como bloqueio de reprodutibilidade aberto. | A regra de exclusão e o import do módulo foram verificados. A cópia de recuperação preserva o arquivo para revisão na próxima fase. |
