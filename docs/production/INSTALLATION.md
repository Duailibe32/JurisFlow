# INSTALLATION.md — Guia de Instalação e Distribuição Windows (`v1.2.0`)

## 1. Requisitos de Sistema
- **Sistema Operacional:** Windows 10 ou Windows 11 (64 bits / `x64`).
- **Rede:** Instalação 100% offline (inclui engine OCR PT-BR `@tesseract.js-data/por` e tipografia local `@fontsource/inter`). Acesso externo só ocorre se o usuário acionar consultas opt-in (DataJud CNJ, BrasilAPI/ViaCEP/ReceitaWS, GitHub Releases ou provedores de IA).
- **Armazenamento:** ~350 MB para o programa + espaço livre para cofre criptografado e backups `.jfbackup`.

## 2. Artefatos Oficiais (`v1.2.0`)
- **Instalador Windows (NSIS x64):** `release/JurisFlow-Setup-1.2.0-x64.exe` (`195.104.220` bytes)
  - SHA-256: `bc421ddc1376787d683dff7b76fcde65745d29ab7cd00f9490df73fbea52020a`
- **Binário Principal Desempacotado:** `release/win-unpacked/JurisFlow.exe` (`250.417.152` bytes)
  - SHA-256: `ebc4ebcc880da6bc5f51b8ae2763dc17dfd1071dba478784021aafa7fd1b2380`
- **Arquivo de Verificação:** `release/SHA256SUMS.txt`

Para conferir integridade antes da instalação no PowerShell:
```powershell
Get-FileHash .\release\JurisFlow-Setup-1.2.0-x64.exe -Algorithm SHA256
```

## 3. Separação Programa vs Dados e Preservação
- **Binários:** `%LOCALAPPDATA%\Programs\JurisFlow\`
- **Configuração Bootstrap:** `%APPDATA%\JurisFlow\` (`deleteAppDataOnUninstall: false`)
- **Dados Jurídicos, Cofre e Backups:** `%LOCALAPPDATA%\JurisFlowData\` (evite mover para pastas sincronizadas por OneDrive/Google Drive).
- Atualizações e desinstalações preservam integralmente o banco SQLCipher, o cofre AES-256-GCM e os backups locais.

## 4. Aviso sobre Assinatura Digital (Microsoft SmartScreen)
Este pacote foi gerado sem certificado comercial Authenticode EV/OV ou Azure Trusted Signing (`npm run verify:signing` confirma ambiente local sem credenciais de assinatura). Ao distribuir para estações de terceiros, o Microsoft Defender SmartScreen exibirá aviso de editor desconhecido até que um certificado válido seja configurado nas variáveis `CSC_LINK` / `CSC_KEY_PASSWORD` ou Azure Trusted Signing.

## 5. Build a Partir do Código-Fonte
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
