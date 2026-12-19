; Enterprise builds do not send uninstall analytics to a public service.
; Keep the macro entry points used by nsis-installer.nsh and remove snapshots
; written by older versions.
!define LOBSTER_UNINSTALL_ANALYTICS_FILE "uninstall-analytics.ini"

!macro LobsterPrepareUninstallAnalytics
  Push $0
  ${IfNot} ${isUpdated}
    SetShellVarContext current
    Delete "$APPDATA\LobsterAI\${LOBSTER_UNINSTALL_ANALYTICS_FILE}"
    ${If} $installMode == "all"
      SetShellVarContext all
    ${EndIf}
  ${EndIf}
  Pop $0
!macroend

!macro LobsterReportUninstallAnalytics
  ; Intentionally empty: removal is never followed by an analytics request.
!macroend
