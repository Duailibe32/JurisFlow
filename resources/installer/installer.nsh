!ifndef BUILD_UNINSTALLER
  Var JurisFlowOptDialog
  Var OptOllamaCheckbox
  Var OptAutoStartCheckbox
  Var OptOllamaChecked
  Var OptAutoStartChecked
!endif

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Bem-vindo ao Instalador do JurisFlow v${VERSION}"
  !define MUI_WELCOMEPAGE_TEXT "Este assistente instalará o JurisFlow — Intelligent Legal Workspace no seu computador.$\r$\n$\r$\n• 24 módulos jurídicos completos 100% local-first$\r$\n• Banco SQLCipher e cofre criptografado (AES-256-GCM)$\r$\n• OCR offline em Português e Central de Dependências de IA$\r$\n$\r$\nClique em Avançar para continuar."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro customPageAfterChangeDir
  !ifndef BUILD_UNINSTALLER
    Page custom JurisFlowOptPageCreate JurisFlowOptPageLeave

    Function JurisFlowOptPageCreate
      !insertmacro MUI_HEADER_TEXT "Componentes Opcionais e Dependências de IA" "Escolha recursos extras (100% opcionais) antes da instalação."

      nsDialogs::Create 1018
      Pop $JurisFlowOptDialog
      ${If} $JurisFlowOptDialog == error
        Abort
      ${EndIf}

      ${NSD_CreateLabel} 0 0 100% 28u "O JurisFlow funciona integralmente offline sem componentes externos. Caso deseje utilizar Inteligência Artificial local gratuita no futuro, você pode habilitar a instalação opcional abaixo:"
      Pop $0

      ${NSD_CreateCheckbox} 0 36u 100% 18u "Instalar motor de IA Local (Ollama via Winget) — opcional, requer internet"
      Pop $OptOllamaCheckbox
      ${If} $OptOllamaChecked == ${BST_CHECKED}
        ${NSD_Check} $OptOllamaCheckbox
      ${EndIf}

      ${NSD_CreateCheckbox} 0 60u 100% 18u "Iniciar o JurisFlow automaticamente ao entrar no Windows (Bandeja)"
      Pop $OptAutoStartCheckbox
      ${If} $OptAutoStartChecked == ${BST_CHECKED}
        ${NSD_Check} $OptAutoStartCheckbox
      ${EndIf}

      ${NSD_CreateLabel} 0 92u 100% 34u "Nota de Privacidade LGPD: nenhum documento é enviado para fora do computador sem sua autorização explícita. Você também poderá instalar ou gerenciar modelos de IA a qualquer momento na aba Assistente Jurídico."
      Pop $1

      nsDialogs::Show
    FunctionEnd

    Function JurisFlowOptPageLeave
      ${NSD_GetState} $OptOllamaCheckbox $OptOllamaChecked
      ${NSD_GetState} $OptAutoStartCheckbox $OptAutoStartChecked
    FunctionEnd
  !endif
!macroend

!macro customInstall
  ${If} $OptOllamaChecked == ${BST_CHECKED}
    DetailPrint "Verificando e instalando motor de IA local (Ollama via Winget)..."
    nsExec::ExecToLog 'winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements'
    Pop $0
    ${If} $0 != 0
      DetailPrint "Aviso: Ollama não foi instalado agora (código $0). Você poderá instalá-lo depois dentro do JurisFlow."
    ${EndIf}
  ${EndIf}

  ${If} $OptAutoStartChecked == ${BST_CHECKED}
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "JurisFlow" '"$INSTDIR\JurisFlow.exe"'
  ${EndIf}
!macroend

!macro customFinishPage
  !ifndef HIDE_RUN_AFTER_FINISH
    Function StartApp
      ${if} ${isUpdated}
        StrCpy $1 "--updated"
      ${else}
        StrCpy $1 ""
      ${endif}
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
    FunctionEnd

    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
    !define MUI_FINISHPAGE_RUN_TEXT "Abrir o JurisFlow agora"
  !endif
  !define MUI_FINISHPAGE_TITLE "JurisFlow v${VERSION} instalado com sucesso"
  !define MUI_FINISHPAGE_TEXT "O JurisFlow — Intelligent Legal Workspace v${VERSION} foi instalado no seu computador.$\r$\n$\r$\nAo abrir pela primeira vez, configure o escritório, defina sua Senha Mestre e guarde o Kit de Recuperação Offline em local seguro."
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Desinstalação do JurisFlow"
  !define MUI_WELCOMEPAGE_TEXT "Este assistente removerá apenas os binários do programa JurisFlow.$\r$\n$\r$\nSeus dados locais (%LOCALAPPDATA%\JurisFlowData), o banco SQLCipher, o cofre criptografado e seus backups serão preservados integralmente.$\r$\n$\r$\nClique em Avançar para continuar."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "JurisFlow"
!macroend
