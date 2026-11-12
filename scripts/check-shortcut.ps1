$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\AirLock.lnk'))
Write-Host ('LNK_TARGET: ' + $lnk.TargetPath)
Write-Host ('LNK_ICON:   ' + $lnk.IconLocation)
Write-Host ('LNK_WDIR:   ' + $lnk.WorkingDirectory)
