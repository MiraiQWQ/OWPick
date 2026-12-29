; OWPick installer customization (electron-builder NSIS).
; Stop the lightweight game watcher before removing/replacing its executable.
; Keep startup task registrations during an auto-update. New OWPick restarts the
; game watcher on launch. Delete both registrations on a real uninstall.

!macro customUnInit
  nsExec::Exec 'schtasks.exe /Query /TN "OWPick Game Watcher"'
  Pop $0
  ${if} $0 == 0
    nsExec::Exec 'schtasks.exe /End /TN "OWPick Game Watcher"'
    Pop $0
    ${if} $0 != 0
      ExecShellWait "runas" "schtasks.exe" '/End /TN "OWPick Game Watcher"' SW_HIDE
    ${endIf}
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    nsExec::Exec 'schtasks.exe /Query /TN "OWPick"'
    Pop $0
    ${if} $0 == 0
      nsExec::Exec 'schtasks.exe /Delete /TN "OWPick" /F'
      Pop $0
      ${if} $0 != 0
        ExecShellWait "runas" "schtasks.exe" '/Delete /TN "OWPick" /F' SW_HIDE
      ${endIf}
    ${endIf}
    nsExec::Exec 'schtasks.exe /Query /TN "OWPick Game Watcher"'
    Pop $0
    ${if} $0 == 0
      nsExec::Exec 'schtasks.exe /Delete /TN "OWPick Game Watcher" /F'
      Pop $0
      ${if} $0 != 0
        ExecShellWait "runas" "schtasks.exe" '/Delete /TN "OWPick Game Watcher" /F' SW_HIDE
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
