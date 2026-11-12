$exe = Join-Path $env:LOCALAPPDATA 'AirLock\AirLock.exe'
$icon = Join-Path $env:LOCALAPPDATA 'AirLock\airlock.ico'
$lnk = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\AirLock.lnk'
$appsKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\AirLock'

[PSCustomObject]@{
  INSTALLED_EXE      = (Test-Path $exe)
  ICON_WRITTEN       = (Test-Path $icon)
  START_MENU_LNK     = (Test-Path $lnk)
  ICON_SIZE          = $(if (Test-Path $icon) { (Get-Item $icon).Length } else { 0 })
  APPS_REGISTERED    = (Test-Path $appsKey)
} | Format-List

if (Test-Path $appsKey) {
  Get-ItemProperty $appsKey | Select-Object DisplayName, UninstallString, DisplayIcon | Format-List
}
