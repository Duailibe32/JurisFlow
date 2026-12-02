# INSTALLATION.md — Empacotamento e Instalação no Windows (`v1.2.0`)

---

## 1. Requisitos do Sistema Alvo
- **Sistema Operacional:** Windows 10 ou Windows 11 (64 bits / `x64`).
- **Conectividade:** Nenhuma obrigatória (instalador offline completo, incluindo `por.traineddata` para OCR local e fontes `@fontsource/inter`).
- **Espaço em Disco:** ~350 MB para instalação dos binários + espaço livre para cofre documental criptografado e backups locais.

---

## 2. Artefato Oficial Gerado (`electron-builder` NSIS x64)

- **Nome do Produto:** JurisFlow — Intelligent Legal Workspace (`v1.2.0`)
- **Identificador da Aplicação (`appId`):** `br.com.jurisflow.desktop`
- **Instalador Gerado:** `release/JurisFlow-Setup-1.2.0-x64.exe` (`195.104.220 bytes`, ~195,1 MB)
- **SHA-256 Verificado (Instalador):** `bc421ddc1376787d683dff7b76fcde65745d29ab7cd00f9490df73fbea52020a` (registrado também em [release/SHA256SUMS.txt](./release/SHA256SUMS.txt))
- **Executável Principal (`win-unpacked`):** `release/win-unpacked/JurisFlow.exe` (`250.417.152 bytes`, SHA-256 `ebc4ebcc880da6bc5f51b8ae2763dc17dfd1071dba478784021aafa7fd1b2380`)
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
- Ao executar `JurisFlow-Setup-1.2.0-x64.exe` pela primeira vez em outra máquina Windows, o **Microsoft Defender SmartScreen** poderá exibir aviso de editor desconhecido ("Mais informações -> Executar assim mesmo"). A integridade local pode ser conferida previamente comparando o hash `Get-FileHash JurisFlow-Setup-1.2.0-x64.exe -Algorithm SHA256`.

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
