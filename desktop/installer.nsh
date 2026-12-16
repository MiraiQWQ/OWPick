; OWPick installer customization (electron-builder inserts this into its NSIS script via build.nsis.include).
; Comments are ASCII on purpose: NSIS is picky about the encoding of included files.
;
; Uninstall: remove the "OWPick" logon task that main.js (applyAutoStart) registers in Task Scheduler
; when "auto start" is on. Otherwise, after uninstalling, Windows keeps trying to start a missing exe at every logon.
; Skip it during an auto-update: electron-updater runs the old uninstaller with --updated before installing
; the new version, and the task must survive (the new exe lives at the same path).
; The task was created by an elevated OWPick (RunLevel Highest), so a normal uninstaller may not be allowed
; to delete it; in that case ask for admin once (UAC prompt) and delete it elevated.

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
  ${endIf}
!macroend
