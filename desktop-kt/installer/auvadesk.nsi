; AuvaDesk v3 Native Kotlin + Skia Windows NSIS Installer
; Supports both interactive installation and seamless auto-upgrade from AuvaDesk v2.2.0 (electron-updater).
; Never modifies user data in %APPDATA%\auvadesk (auvadesk.db stays 100% intact).

Unicode True

!ifndef APP_VERSION
  !define APP_VERSION "3.0.1"
!endif
!ifndef DIST_DIR
  !define DIST_DIR "..\build\compose\binaries\main\app\AuvaDesk"
!endif
!ifndef ICON_FILE
  !define ICON_FILE "..\..\build\icon.ico"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "..\build\AuvaDesk-Setup-${APP_VERSION}.exe"
!endif

!define APP_NAME "AuvaDesk"
!define APP_PUBLISHER "Arrasyd Nanda Fairuz (ZyuuDev)"
!define APP_EXE "AuvaDesk.exe"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AuvaDesk"
!define APP_REG_KEY "Software\AuvaDesk"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP_NAME}"
InstallDirRegKey HKCU "${APP_REG_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUnInstDetails show

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Jalankan ${APP_NAME} sekarang"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Indonesian"
!insertmacro MUI_LANGUAGE "English"

Var IsAutoUpdate
Var ForceRunAfter

Function .onInit
  StrCpy $IsAutoUpdate "0"
  StrCpy $ForceRunAfter "0"

  ${GetParameters} $R0

  ; electron-updater v2.2.0 invokes: Setup.exe --updated --force-run
  ClearErrors
  ${GetOptions} $R0 "--updated" $R1
  ${IfNot} ${Errors}
    StrCpy $IsAutoUpdate "1"
    SetSilent silent
  ${EndIf}

  ClearErrors
  ${GetOptions} $R0 "--force-run" $R1
  ${IfNot} ${Errors}
    StrCpy $ForceRunAfter "1"
  ${EndIf}
FunctionEnd

Section "Install" SecMain
  ; Allow existing AuvaDesk (Electron v2.2.0 or previous v3) to exit cleanly, then ensure file locks are free
  ${If} $IsAutoUpdate == "1"
    Sleep 1400
  ${EndIf}
  nsExec::ExecToStack 'taskkill /F /IM ${APP_EXE}'
  Pop $0
  Pop $1
  Sleep 700

  SetOutPath "$INSTDIR"

  ; Remove legacy Electron v2.2.0 and previous v3 runtime files inside $INSTDIR only
  ; (%APPDATA%\auvadesk user database & cache are untouched)
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\swiftshader"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\LICENSES*"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\AuvaDesk.ico"
  Delete "$INSTDIR\Uninstall ${APP_NAME}.exe"

  ; Install complete native Kotlin + Skia distributable image
  File /r "${DIST_DIR}\*.*"

  ; Create uninstaller and registry metadata
  WriteUninstaller "$INSTDIR\Uninstall ${APP_NAME}.exe"

  WriteRegStr HKCU "${APP_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APP_REG_KEY}" "Version" "${APP_VERSION}"

  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\AuvaDesk.ico"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall ${APP_NAME}.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall ${APP_NAME}.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1

  ; Start Menu & Desktop shortcuts
  CreateDirectory "$SMPROGRAMS\${APP_NAME}"
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\AuvaDesk.ico" 0
  CreateShortCut "$SMPROGRAMS\${APP_NAME}\Uninstall ${APP_NAME}.lnk" "$INSTDIR\Uninstall ${APP_NAME}.exe" "" "$INSTDIR\AuvaDesk.ico" 0
  CreateShortCut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\AuvaDesk.ico" 0
SectionEnd

Function .onInstSuccess
  ; Auto-launch AuvaDesk v3 immediately after silent electron-updater upgrade from v2.2.0
  ${If} $IsAutoUpdate == "1"
  ${OrIf} $ForceRunAfter == "1"
    Exec '"$INSTDIR\${APP_EXE}"'
  ${EndIf}
FunctionEnd

Section "Uninstall"
  nsExec::ExecToStack 'taskkill /F /IM ${APP_EXE}'
  Pop $0
  Pop $1
  Sleep 500

  Delete "$DESKTOP\${APP_NAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APP_NAME}"

  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\AuvaDesk.ico"
  Delete "$INSTDIR\Uninstall ${APP_NAME}.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "${APP_REG_KEY}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_NAME}"
SectionEnd
