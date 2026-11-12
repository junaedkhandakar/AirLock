const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const TRAY_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$base = 'http://127.0.0.1:5050'
$exePath = '__EXEPATH__'
$exeDir = '__EXEDIR__'
$iconPath = '__ICONPATH__'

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

function Open-AppWindow {
  try {
    Start-Process 'msedge' -ArgumentList ('--app=' + $base + '/pc/ --window-size=920,680')
    return
  } catch {}
  try {
    Start-Process 'chrome' -ArgumentList ('--app=' + $base + '/pc/ --window-size=920,680')
    return
  } catch {}
  Start-Process ($base + '/pc/')
}

function Toggle-DesktopShortcut {
  try {
    $desk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'AirLock.lnk'
    if (Test-Path $desk) {
      Remove-Item $desk -Force
      $tray.ShowBalloonTip('AirLock', 'Desktop shortcut removed.', 'Info')
      return
    }
    $ws = New-Object -ComObject WScript.Shell
    $lnk = $ws.CreateShortcut($desk)
    $lnk.TargetPath = $exePath
    $lnk.WorkingDirectory = $exeDir
    $lnk.IconLocation = $iconPath
    $lnk.Description = 'AirLock - walk-away lock for Windows'
    $lnk.Save()
    $tray.ShowBalloonTip('AirLock', 'Desktop shortcut created.', 'Info')
  } catch {}
}

$iconOk = Get-AirLockIcon '#00FF66'
$iconWarn = Get-AirLockIcon '#FFAA00'
$iconOff = Get-AirLockIcon '#FF3344'

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemOpen = $menu.Items.Add('Open AirLock')
$itemOpen.Add_Click({ Open-AppWindow }) | Out-Null

$itemLock = $menu.Items.Add('Lock Workstation Now')
$itemLock.Add_Click({
  try { Invoke-RestMethod -Method Post -Uri ($base + '/api/lock') -ContentType 'application/json' -Body '{"source":"tray"}' | Out-Null } catch {}
}) | Out-Null

if ($exePath -ne '') {
  $itemDesk = $menu.Items.Add('Toggle Desktop Shortcut')
  $itemDesk.Add_Click({ Toggle-DesktopShortcut }) | Out-Null
}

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

function bake(template, replacements) {
  let out = template;
  for (const [token, value] of Object.entries(replacements)) {
    out = out.split(token).join(String(value));
  }
  return out;
}

function startTray(port, exePath = null) {
  const dir = dataDir();
  const scriptPath = path.join(dir, 'tray.ps1');

  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const iconPath = exePath ? path.join(path.dirname(exePath), 'airlock.ico') : '';

    const script = bake(TRAY_SCRIPT, {
      '5050': String(port),
      '__EXEPATH__': (exePath || '').replace(/'/g, "''"),
      '__EXEDIR__': (exePath ? path.dirname(exePath) : '').replace(/'/g, "''"),
      '__ICONPATH__': iconPath.replace(/'/g, "''")
    });

    fs.writeFileSync(scriptPath, script, 'utf8');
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
