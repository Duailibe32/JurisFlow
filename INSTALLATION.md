# INSTALLATION.md — Empacotamento e Instalação no Windows (`v1.5.0`)

---

## 1. Requisitos do Sistema Alvo
- **Sistema Operacional:** Windows 10 ou Windows 11 (64 bits / `x64`).
- **Conectividade:** Nenhuma obrigatória (instalador offline completo, incluindo `por.traineddata` para OCR local e fontes `@fontsource/inter`).
- **Espaço em Disco:** ~350 MB para instalação dos binários + espaço livre para cofre documental criptografado e backups locais.

---

## 2. Artefato Oficial Gerado (`electron-builder` NSIS x64)

- **Nome do Produto:** JurisFlow — Intelligent Legal Workspace (`v1.5.0` Uso Pessoal — versão final congelada, aguardando a conferência do usuário antes da publicação)
- **Identificador da Aplicação (`appId`):** `br.com.jurisflow.desktop`
- **Instalador Gerado:** `release/v1.5.0/JurisFlow-Setup-1.5.0-x64.exe` (`195.261.848 bytes`, ~186,2 MiB), gerado a partir do commit `9d2b377` com a árvore de trabalho limpa
- **SHA-256 Verificado (Instalador):** `2b7505e79e586fbbf5ebed442100d48b2e46727a74777c613812f3bd32229dbd` (registrado também em `release/v1.5.0/SHA256SUMS.txt`, junto do `.blockmap` e do executável)
- **Executável Principal (`win-unpacked`):** `release/v1.5.0/win-unpacked/JurisFlow.exe` (`250.417.152 bytes`, SHA-256 `0fcaa297aa7ef231f2c5fefb1be8adabb6db220b1bfad1f057433b4afb5e2e66`)
- **Versões anteriores preservadas (hash conferido em 02/12/2026):** `release/v1.3.0/JurisFlow-Setup-1.3.0-x64.exe` (SHA-256 `3d1c0323dcd160196f1fac8f6fc3bdeb5a908519054b6fd434c1596bd9973374`) e `release/v1.4.0-rc.1/JurisFlow-Setup-1.4.0-rc.1-x64.exe` (SHA-256 `ca409742421db7e769392d64a380af833d35a4993fc9fc8943d10b390a2a3ace`).
- **Atualização a partir da 1.3.0/1.4.0-rc.1:** banco, cofre e backups ficam em `%LOCALAPPDATA%\JurisFlowData\` e são preservados (seção 3); as migrações aditivas `0013` (pastas virtuais do Explorador) e `0014` (índice de conteúdo, miniaturas e memória de campos por cliente + processo) rodam uma única vez, numa transação, depois do backup automático pré-migração em `%LOCALAPPDATA%\JurisFlowData\db\backups\pre-migration-*.db`. Recomenda-se gerar um `.jfbackup` manual na versão anterior antes de instalar.
- **Configuração em [electron-builder.yml](./electron-builder.yml):**
  - Assistente NSIS interativo em **Português do Brasil (`pt_BR`, código `1046`)** (`oneClick: false`, `allowToChangeInstallationDirectory: true`, `perMachine: false` — dispensa elevação UAC desnecessária).
  - **Página de Componentes Opcionais (`nsDialogs`):** permite marcar opcionalmente durante o setup a instalação do motor local **Ollama** (via `winget`) e a inicialização automática com o Windows (Bandeja), mantendo 100% opt-in.
  - Identidade visual própria em `resources/installer/`: barra lateral de instalação ([sidebar.bmp](./resources/installer/sidebar.bmp)), barra lateral de desinstalação com aviso de preservação ([uninstaller-sidebar.bmp](./resources/installer/uninstaller-sidebar.bmp)), cabeçalho ([header.bmp](./resources/installer/header.bmp)), termos LGPD/privacidade em PT-BR ([LICENSE-PTBR.txt](./resources/installer/LICENSE-PTBR.txt)) e script NSIS ([installer.nsh](./resources/installer/installer.nsh)).
  - Atalhos configuráveis no Menu Iniciar (`JurisFlow`) e Área de Trabalho (`JurisFlow`), com opção de execução ao concluir (`runAfterFinish: true`).
  - Ícone próprio multi-resolução [jurisflow.ico](./resources/icons/jurisflow.ico) (`16`–`256` px) empacotado em `resources/icons`.
  - Módulos nativos/workers desempacotados em `app.asar.unpacked`: `better-sqlite3-multiple-ciphers`, `sharp`, `tesseract.js`, `@tesseract.js-data/por`, `pdfjs-dist/legacy/build` e `out/main/ocr.worker.js`.

---

## 3. Separação de Diretórios e Preservação de Dados em Atualização/Desinstalação

| Tipo de Arquivo | Caminho Padrão no Windows | Atualização de Versão | Desinstalação |
| :--- | :--- | :--- | :--- |
| Binários do JurisFlow | `%LOCALAPPDATA%\Programs\JurisFlow\` | Substituídos de forma limpa | Removidos |
| Preferências locais | `%APPDATA%\JurisFlow\` | **Preservado** | **Preservado** (`deleteAppDataOnUninstall: false`) |
| Banco SQLCipher + Cofre + Backups | `%LOCALAPPDATA%\JurisFlowData\` (fora de pastas OneDrive) | **Preservado** + backup automático pré-migração | **Preservado** integralmente |

> [!IMPORTANT]
> Nunca execute desinstalação sem confirmar que seu último backup `.jfbackup` e seu **Kit de Recuperação Offline** estão acessíveis caso deseje migrar de computador.

---

## 4. Transparência sobre Assinatura de Código (SmartScreen)

- **Situação atual:** Não há certificado comercial EV/OV de assinatura de código configurado neste ambiente; o `electron-builder` registra explicitamente *"no code signing certificate configured, signing is skipped"*.
- Ao executar `JurisFlow-Setup-1.5.0-x64.exe` pela primeira vez em outra máquina Windows, o **Microsoft Defender SmartScreen** poderá exibir aviso de editor desconhecido ("Mais informações -> Executar assim mesmo"). A integridade local pode ser conferida previamente comparando o hash `Get-FileHash JurisFlow-Setup-1.5.0-x64.exe -Algorithm SHA256`.

---

## 5. Como Recompilar e Gerar o Instalador Localmente

```powershell
npm ci
npm run icon:generate
npm run branding:generate
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run dist:win
```

O executável instalador será gravado em `release/JurisFlow-Setup-1.1.0-x64.exe` (e a versão descompactada para diagnóstico em `release/win-unpacked/JurisFlow.exe`).

---

## Assinatura Digital Authenticode (SmartScreen Windows)

Builds gerados localmente sem certificado comercial funcionam perfeitamente na máquina do desenvolvedor e para testes internos, mas o Windows Defender SmartScreen pode exibir a tela azul **"O Windows protegeu o computador"** quando o instalador é distribuído para terceiros.

Para eliminar definitivamente esse aviso em distribuições comerciais ou para clientes/colegas, assine o executável e o instalador NSIS com um certificado **Authenticode** válido usando uma das duas opções suportadas:

### Opção A — Certificado Comercial (.pfx OV/EV) com `electron-builder`

Defina as variáveis de ambiente no PowerShell antes de rodar `npm run dist:win`:

```powershell
$env:CSC_LINK = "C:\caminho\seguro\certificado-authenticode.pfx"
$env:CSC_KEY_PASSWORD = "SENHA_DO_CERTIFICADO"
npm run verify:signing
npm run dist:win
```

O `electron-builder` assinará automaticamente `JurisFlow.exe`, os binários empacotados e o instalador `JurisFlow-Setup-*.exe` com carimbo de tempo (RFC 3161).

### Opção B — Microsoft Azure Trusted Signing

Para equipes que utilizam assinatura em nuvem via **Azure Trusted Signing** (Identity Validation):

1. Provisione a conta Trusted Signing e o *Certificate Profile* no portal Azure.
2. Defina as 6 variáveis no ambiente de build / GitHub Actions:
   - `AZURE_TENANT_ID`
   - `AZURE_CLIENT_ID`
   - `AZURE_CLIENT_SECRET`
   - `AZURE_TRUSTED_SIGNING_ENDPOINT`
   - `AZURE_TRUSTED_SIGNING_ACCOUNT`
   - `AZURE_TRUSTED_SIGNING_CERT_PROFILE`
3. Execute `npm run verify:signing` para conferir o ambiente e utilize o `signtool.exe` com o dlib do Azure Trusted Signing sobre o instalador em `release/`.

### Conferência pós-build

```powershell
signtool verify /pa /v release\JurisFlow-Setup-*.exe
```

> **Transparência:** Nunca distribuir executáveis alegando assinatura comercial sem que `signtool verify /pa` confirme cadeia válida emitida por Autoridade Certificadora confiável.
