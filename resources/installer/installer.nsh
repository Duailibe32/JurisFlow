!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Bem-vindo ao Instalador do JurisFlow v1.0.0"
  !define MUI_WELCOMEPAGE_TEXT "Este assistente instalará o JurisFlow — Intelligent Legal Workspace no seu computador.$\r$\n$\r$\n• 24 módulos jurídicos completos 100% local-first$\r$\n• Banco SQLCipher e cofre criptografado (AES-256-GCM)$\r$\n• OCR offline em Português e controle de prazos$\r$\n$\r$\nClique em Avançar para continuar."
  !insertmacro MUI_PAGE_WELCOME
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
  !define MUI_FINISHPAGE_TITLE "JurisFlow instalado com sucesso"
  !define MUI_FINISHPAGE_TEXT "O JurisFlow — Intelligent Legal Workspace v1.0.0 foi instalado no seu computador.$\r$\n$\r$\nAo abrir pela primeira vez, configure o escritório, defina sua Senha Mestre e guarde o Kit de Recuperação Offline em local seguro."
  !insertmacro MUI_PAGE_FINISH
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Desinstalação do JurisFlow"
  !define MUI_WELCOMEPAGE_TEXT "Este assistente removerá apenas os binários do programa JurisFlow.$\r$\n$\r$\nSeus dados locais (%LOCALAPPDATA%\JurisFlowData), o banco SQLCipher, o cofre criptografado e seus backups serão preservados integralmente.$\r$\n$\r$\nClique em Avançar para continuar."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend
