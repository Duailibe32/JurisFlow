# BACKUP_AND_RECOVERY.md — Política de Backup e Recuperação (`v1.2.0`)

## 1. Formato e Proteção do Contêiner `.jfbackup`
- O backup reúne em formato compactado (`gzip` controlado com teto de descompressão de `512 MB` e contêiner limitado a `1 GB`) o snapshot consistente do banco `jurisflow.db`, todos os blobs criptografados do cofre e um manifesto JSON com checksums SHA-256.
- O payload integral é cifrado com **AES-256-GCM** usando a DEK ativa e acompanhado de cópia do envelope (`vault-envelope.json`) para permitir restauração independente mesmo em uma máquina limpa.

## 2. Backup Manual e Automático Agendado
- **Manual:** disponível a qualquer momento no módulo **Backups & Restauração** e exigido automaticamente antes de migrations críticas ou verificação assistida de atualização.
- **Agendado com Rotação:** configurável para frequência diária ou semanal em pasta dedicada (ex.: HD externo ou unidade secundária), mantendo apenas as últimas `N` cópias automáticas (`jurisflow-auto-*.jfbackup`) sem nunca apagar backups manuais.
- Caso o destino agendado esteja desconectado ou falhe, a falha é gravada atomicamente no banco/auditoria (apenas com o nome base da pasta de destino) e exibida como alerta urgente na bandeja do Windows.

## 3. Procedimento de Restauração em Nova Máquina
1. Instale o **JurisFlow v1.2.0** na máquina de destino.
2. Copie o arquivo `.jfbackup` mais recente e tenha em mãos a **Senha Mestre** da conta ou o **Kit de Recuperação Offline** (`JF-...`).
3. Na tela inicial ou módulo de **Restauração**, aponte o arquivo `.jfbackup` e escolha um diretório local seguro (ex.: `%LOCALAPPDATA%\JurisFlowData`).
4. O sistema valida assinatura GCM, desempacota de forma única (anti-TOCTOU), verifica manifesto SHA-256 e audita toda a integridade da cadeia `audit_logs` antes de liberar o uso.
