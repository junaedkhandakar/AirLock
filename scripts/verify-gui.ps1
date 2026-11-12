$win = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like '*pair-window*' }
if ($win) { Write-Host 'PAIR_WINDOW: RUNNING' } else { Write-Host 'PAIR_WINDOW: NOT RUNNING' }

$qrPath = Join-Path $env:APPDATA 'AirLock\qr.png'
if (Test-Path $qrPath) {
  Write-Host ('QR_PNG: ' + (Get-Item $qrPath).Length + ' bytes')
} else {
  Write-Host 'QR_PNG: MISSING'
}

$scriptPath = Join-Path $env:APPDATA 'AirLock\pair-window.ps1'
Write-Host ('PAIR_SCRIPT: ' + (Test-Path $scriptPath))
