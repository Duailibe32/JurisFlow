# Candidato Windows 1.3.0-rc.1 para uso pessoal

O candidato consolida as correções sem lançar uma versão comercial. O instalador é NSIS x64 por usuário, sem assinatura Authenticode e sem publicação. O código está no commit `21dbf1c`, na branch `codex/personal-release-fixes`.

- RBAC por perfil preservado. O candidato verifica a coerência dos vínculos documentais. ACL por caso permanece fora desta alteração.
- Backups novos usam formato v2. O leitor continua reconhecendo v1. A restauração valida em diretório intermediário, e a instalação limpa pode adotar uma cópia por senha ou kit.
- A migração 0011 adiciona o instante de vencimento em UTC aos novos prazos ou reconfirmados. Nenhuma base real foi migrada durante o desenvolvimento.
- Alertas são persistidos em sessão ativa. A recuperação de atrasados ocorre no desbloqueio. Um toast solicitado não comprova leitura nem entrega pelo Windows.
- PDFs escaneados sem camada utilizável de texto continuam sujeitos a revisão humana. O OCR local de imagens foi preservado.
- IA externa envia o conteúdo explícito da solicitação com as instruções do tipo de análise. Dados do caso e documentos não são anexados automaticamente.

O candidato ainda exige instalação isolada e homologação dos fluxos de recuperação, documentos e alertas antes de adoção exclusiva para dados ou prazos reais. O diário de atualização entre credenciais no SQLite e envelope permanece pendente. O [registro de correções](FIX_TRACKER.md) classifica os 42 achados. A [bateria de testes](TEST_REPORT.md) identifica o que foi efetivamente executado.

## Artefato

- Instalador local `release/personal-1.3.0-rc.1/JurisFlow-Setup-1.3.0-rc.1-x64.exe`, 195.221.339 bytes.
- SHA-256 `0694d2d82b6bb4cb624dd87ac5081c7cf2495fcc08ca19518ba20fc0c8d0eb73`.
- O manifesto `release/personal-1.3.0-rc.1/SHA256SUMS.txt` cobre instalador, mapa de blocos, executável e ASAR.
- A validação do PE confirmou o aplicativo x64 e a ausência de assinatura. O stub NSIS é x86 e carrega o payload x64.
- Para a primeira instalação, use uma conta Windows ou VM isolada e crie um escritório sintético. Para ensaiar recuperação, use uma pasta vazia separada e uma cópia de backup. O candidato não foi instalado sobre um escritório existente.
