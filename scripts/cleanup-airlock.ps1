Get-Process AirLock -ErrorAction SilentlyContinue | Stop-Process -Force
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
  Where-Object { $_.CommandLine -like '*tray.ps1*' -or $_.CommandLine -like '*pair-window*' -or $_.CommandLine -like '*AirLockIdle*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Write-Host 'cleaned'
