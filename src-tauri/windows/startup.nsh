; Installer-only startup choice. No runtime service or scheduled task is used.
!include "LogicLib.nsh"
!include "nsDialogs.nsh"

Var DaylightStartupDialog
Var DaylightStartupCheckbox
Var DaylightStartupChoice

!macro DAYLIGHT_STARTUP_PAGE
  Page custom DaylightStartupCreate DaylightStartupLeave
!macroend

!macro DAYLIGHT_STARTUP_FUNCTIONS
  Function DaylightStartupCreate
    ; Automatic updates and silent/passive installs retain the existing choice.
    ${If} ${Silent}
    ${OrIf} $PassiveMode == 1
    ${OrIf} $UpdateMode == 1
      Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "Start with Windows" "Choose when Daylight opens."
    nsDialogs::Create 1018
    Pop $DaylightStartupDialog
    ${If} $DaylightStartupDialog == error
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 34u "Open your dashboard automatically when you sign in to Windows. This setting applies to your Windows account."
    Pop $0
    ${NSD_CreateCheckbox} 0 46u 100% 14u "Start Daylight with Windows"
    Pop $DaylightStartupCheckbox

    ${If} $DaylightStartupChoice == ""
      ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
      ${If} $0 == ""
        StrCpy $DaylightStartupChoice 0
      ${Else}
        StrCpy $DaylightStartupChoice 1
      ${EndIf}
    ${EndIf}
    ${If} $DaylightStartupChoice == 1
      ${NSD_Check} $DaylightStartupCheckbox
    ${EndIf}
    ${NSD_OnClick} $DaylightStartupCheckbox DaylightStartupChanged
    nsDialogs::Show
  FunctionEnd

  Function DaylightStartupChanged
    Pop $0 ; nsDialogs callback HWND
    Call DaylightStartupLeave
  FunctionEnd

  Function DaylightStartupLeave
    ${NSD_GetState} $DaylightStartupCheckbox $DaylightStartupChoice
  FunctionEnd

  Function DaylightApplyStartupChoice
    ${If} ${Silent}
    ${OrIf} $PassiveMode == 1
    ${OrIf} $UpdateMode == 1
      Return
    ${EndIf}
    ${If} $DaylightStartupChoice == 1
      WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}" '"$INSTDIR\${MAINBINARYNAME}.exe"'
    ${ElseIf} $DaylightStartupChoice == 0
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
    ${EndIf}
  FunctionEnd
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Call DaylightApplyStartupChoice
!macroend
