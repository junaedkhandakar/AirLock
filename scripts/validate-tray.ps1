$path = Join-Path $env:TEMP 'tray-validate.ps1'
$err = $null
[System.Management.Automation.PSParser]::Tokenize((Get-Content -Raw $path), [ref]$err) | Out-Null
if ($err.Count -gt 0) {
  $err | ForEach-Object { Write-Host ("ERROR line " + $_.Token.StartLine + ": " + $_.Message) }
  exit 1
} else {
  Write-Host "TRAY SCRIPT SYNTAX OK"
}
