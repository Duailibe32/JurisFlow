# INSTALLATION.md — Empacotamento e Instalação no Windows (`v1.0.0`)

---

## 1. Requisitos do Sistema Alvo
- **Sistema Operacional:** Windows 10 ou Windows 11 (64 bits / `x64`).
- **Conectividade:** Nenhuma obrigatória (instalador offline completo, incluindo `por.traineddata` para OCR local e fontes `@fontsource/inter`).
- **Espaço em Disco:** ~250–350 MB para instalação dos binários + espaço livre para cofre documental criptografado e backups locais.

---

## 2. Artefato Oficial Gerado (`electron-builder` NSIS x64)

- **Nome do Produto:** JurisFlow — Intelligent Legal Workspace (`v1.0.0`)
- **Identificador da Aplicação (`appId`):** `br.com.jurisflow.desktop`
- **Instalador Gerado:** `release/JurisFlow-Setup-1.0.0-x64.exe` (`195.898.554 bytes`, ~186,8 MB)
- **SHA-256 Verificado:** `0D0B5DDE5FBFA53B2CBBBBFFD5D3107DC79594AB55AAE8CB537DB736B9031B71`
- **Configuração em [electron-builder.yml](./electron-builder.yml):**
  - Assistente NSIS interativo (`oneClick: false`, `allowToChangeInstallationDirectory: true`, `perMachine: false` — dispensa elevação UAC desnecessária).
  - Atalhos configuráveis no Menu Iniciar e Área de Trabalho (`JurisFlow`).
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
- Ao executar `JurisFlow-Setup-1.0.0-x64.exe` pela primeira vez em outra máquina Windows, o **Microsoft Defender SmartScreen** poderá exibir aviso de editor desconhecido ("Mais informações -> Executar assim mesmo"). A integridade local pode ser conferida previamente comparando o hash `Get-FileHash JurisFlow-Setup-1.0.0-x64.exe -Algorithm SHA256`.

---

## 5. Como Recompilar e Gerar o Instalador Localmente

```powershell
npm ci
npm run icon:generate
npm run typecheck
npm run lint
npm run test
npm run test:e2e
npm run dist:win
```

O executável instalador será gravado em `release/JurisFlow-Setup-1.0.0-x64.exe` (e a versão descompactada para diagnóstico em `release/win-unpacked/JurisFlow.exe`).
