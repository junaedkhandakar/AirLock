Add-Type -AssemblyName System.Drawing
$iconPath = Join-Path $env:LOCALAPPDATA 'AirLock\airlock.ico'
$outPath = Join-Path $env:TEMP 'airlock-icon.png'
$icon = New-Object System.Drawing.Icon($iconPath, 48, 48)
$bmp = $icon.ToBitmap()
$bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host $outPath
