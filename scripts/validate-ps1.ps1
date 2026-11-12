$files = @('ps1-tray.ps1', 'ps1-icon.ps1', 'ps1-lnk.ps1')
$failed = $false
foreach ($f in $files) {
  $path = Join-Path $env:TEMP $f
  $err = $null
  [System.Management.Automation.PSParser]::Tokenize((Get-Content -Raw $path), [ref]$err) | Out-Null
  if ($err.Count -gt 0) {
    $failed = $true
    $err | ForEach-Object { Write-Host ("$f ERROR line " + $_.Token.StartLine + ": " + $_.Message) }
  } else {
    Write-Host "$f SYNTAX OK"
  }
}
if ($failed) { exit 1 }
