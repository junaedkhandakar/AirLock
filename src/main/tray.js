const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const TRAY_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$base = 'http://127.0.0.1:5050'

function Get-AirLockIcon([string]$hex) {
  $bmp = New-Object System.Drawing.Bitmap(32, 32)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $color = [System.Drawing.ColorTranslator]::FromHtml($hex)
  $pen = New-Object System.Drawing.Pen($color, 3)
  $g.DrawArc($pen, 9, 5, 14, 16, 180, 180)
  $g.DrawRectangle($pen, 7, 12, 18, 15)
  $g.Dispose()
  $hIcon = $bmp.GetHicon()
  $icon = [System.Drawing.Icon]::FromHandle($hIcon)
  $bmp.Dispose()
  return $icon
}

$iconOk = Get-AirLockIcon '#00FF66'
$iconWarn = Get-AirLockIcon '#FFAA00'
$iconOff = Get-AirLockIcon '#FF3344'

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemOpen = $menu.Items.Add('Open Dashboard')
$itemOpen.Add_Click({ Start-Process ($base + '/pc') }) | Out-Null

$itemLock = $menu.Items.Add('Lock Workstation Now')
$itemLock.Add_Click({
  try { Invoke-RestMethod -Method Post -Uri ($base + '/api/lock') -ContentType 'application/json' -Body '{"source":"tray"}' | Out-Null } catch {}
}) | Out-Null

$menu.Items.Add('-') | Out-Null

$autoItem = New-Object System.Windows.Forms.ToolStripMenuItem('Proximity Auto-Lock')
$menu.Items.Add($autoItem) | Out-Null

$menu.Items.Add('-') | Out-Null

$itemQuit = $menu.Items.Add('Quit AirLock')
$itemQuit.Add_Click({ $tray.Visible = $false; [System.Windows.Forms.Application]::Exit(); Get-Process AirLock -ErrorAction SilentlyContinue | Stop-Process -Force }) | Out-Null

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = $iconOk
$tray.ContextMenuStrip = $menu
$tray.Visible = $true
$tray.Text = 'AirLock'

$state = @{ auto = $true }

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
  try {
    $s = Invoke-RestMethod -Uri ($base + '/api/status') -TimeoutSec 2
    $state.auto = $s.proximityLockEnabled

    if ($s.hasLiveDevice) {
      $tray.Icon = $iconOk
      $tray.Text = 'AirLock: protected - phone linked'
      $autoItem.Text = 'Proximity Auto-Lock: ON'
    } else {
      $tray.Icon = $iconWarn
      $tray.Text = 'AirLock: running - no phone linked'
      $autoItem.Text = 'Proximity Auto-Lock: ON'
    }

    if (-not $state.auto) {
      $tray.Icon = $iconOff
      $tray.Text = 'AirLock: auto-lock disabled'
      $autoItem.Text = 'Proximity Auto-Lock: OFF'
    }
  } catch {
    $tray.Icon = $iconOff
    $tray.Text = 'AirLock: host unreachable'
  }
})
$timer.Start()

$autoItem.Add_Click({
  $next = -not $state.auto
  try {
    Invoke-RestMethod -Method Post -Uri ($base + '/api/config') -ContentType 'application/json' -Body ('{"proximityLockEnabled":' + ($next.ToString().ToLower()) + '}') | Out-Null
    $state.auto = $next
  } catch {}
}) | Out-Null

[System.Windows.Forms.Application]::Run()
`;

function dataDir() {
  return path.join(process.env.APPDATA || process.env.USERPROFILE || '.', 'AirLock');
}

function startTray(port) {
  const dir = dataDir();
  const scriptPath = path.join(dir, 'tray.ps1');

  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(scriptPath, TRAY_SCRIPT.replace(/5050/g, String(port)), 'utf8');
  } catch (err) {
    console.error('[airlock] tray write failed:', err.message);
    return null;
  }

  const child = execFile('powershell', [
    '-NoProfile',
    '-NonInteractive',
    '-WindowStyle', 'Hidden',
    '-ExecutionPolicy', 'Bypass',
    '-File', scriptPath
  ], { windowsHide: true });

  child.on('error', () => {});
  return child;
}

module.exports = { startTray };
