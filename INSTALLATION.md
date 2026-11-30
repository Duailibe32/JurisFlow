# INSTALLATION.md — Empacotamento e Instalação no Windows

> **Status Atual (Fase 0):** Especificação de empacotamento definida. Os scripts de build e o instalador `.exe` serão implementados na Fase 1/Fase 9 conforme o roadmap.

---

## 1. Requisitos do Sistema Alvo
- **Sistema Operacional:** Windows 10 ou Windows 11 (64 bits / `x64`).
- **Conectividade:** Nenhuma obrigatória (instalador offline completo, incluindo `por.traineddata` para OCR).
- **Espaço em Disco Estimado:** ~350 MB para binários do aplicativo + espaço livre para cofre documental e backups.

---

## 2. Especificação do Instalador (`electron-builder` / NSIS x64)

- **Nome do Produto:** JurisFlow — Intelligent Legal Workspace
- **Identificador da Aplicação (`appId`):** `br.com.jurisflow.desktop` (provisório até domínio oficial)
- **Formato:** Instalador NSIS x64 (`JurisFlow-Setup-<versao>-x64.exe`).
- **Opções ao Usuário:**
  - Atalho no Menu Iniciar (padrão ativo).
  - Atalho opcional na Área de Trabalho (caixa de seleção no assistente).
  - Escolha entre instalação para o usuário atual (`perMachine: false` por padrão para não exigir elevação UAC desnecessária) ou para todos os usuários.
- **Recursos Empacotados (`extraResources`):**
  - `resources/icons/jurisflow.ico` (aplicativo e desinstalador).
  - `resources/tessdata/por.traineddata` (OCR offline em português).
  - `resources/templates/` (modelos iniciais editáveis e calendário base de feriados nacionais).

---

## 3. Separação de Diretórios e Preservação de Dados

| Tipo de Arquivo | Caminho Padrão no Windows | Comportamento na Atualização | Comportamento na Desinstalação |
| :--- | :--- | :--- | :--- |
| Binários do JurisFlow | `%LOCALAPPDATA%\Programs\JurisFlow\` | Substituídos de forma limpa | Removidos |
| Preferências locais | `%APPDATA%\JurisFlow\` | **Preservado** | **Preservado por padrão** |
| Banco SQLite + Cofre | `%LOCALAPPDATA%\JurisFlowData\` (ou pasta local escolhida fora do OneDrive) | **Preservado** + backup pré-migração | **Preservado por padrão** (só apaga com confirmação explícita do usuário) |

---

## 4. Assinatura de Código (Code Signing)

- **Situação atual:** Não há certificado de assinatura de código configurado na Fase 0. Sem certificado EV/OV válido, o **Windows Defender SmartScreen** exibirá aviso de editor desconhecido em novas instalações até que um certificado comercial seja adquirido e integrado ao pipeline de build.
- **Preparação futura:** A configuração do `electron-builder` preverá variáveis de ambiente para certificado/carimbo de tempo (`CSC_LINK`, `CSC_KEY_PASSWORD`), jamais armazenadas no código-fonte ou Git. **Nunca** será alegado que o instalador está assinado sem a existência real de certificado válido.

---

## 5. Instruções de Build Futuro (Previstas a partir da Fase 9)
```powershell
# A ser habilitado após implementação das Fases 1–9:
npm ci
npm run typecheck
npm run test
npm run build
npm run dist:win
```
O artefato final será gerado em `release/JurisFlow-Setup-<versao>-x64.exe`.
