const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const QRCode = require('qrcode');
const { getPrimaryIp } = require('./network');

const PAIR_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$base = '__BASE__'
$endpoint = '__ENDPOINT__'
$pin = '__PIN__'
$qrPath = '__QRCODE__'

$form = New-Object System.Windows.Forms.Form
$form.Text = 'AirLock'
$form.ClientSize = New-Object System.Drawing.Size(340, 468)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.BackColor = [System.Drawing.ColorTranslator]::FromHtml('#101014')

$title = New-Object System.Windows.Forms.Label
$title.Text = 'AirLock'
$title.Font = New-Object System.Drawing.Font('Segoe UI', 15, [System.Drawing.FontStyle]::Bold)
$title.ForeColor = [System.Drawing.Color]::White
$title.AutoSize = $true
$title.Location = New-Object System.Drawing.Point(122, 14)
$form.Controls.Add($title)

$sub = New-Object System.Windows.Forms.Label
$sub.Text = 'Scan with your iPhone camera'
$sub.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#8a8a96')
$sub.AutoSize = $true
$sub.Location = New-Object System.Drawing.Point(94, 46)
$form.Controls.Add($sub)

$qrBox = New-Object System.Windows.Forms.PictureBox
$qrBox.Size = New-Object System.Drawing.Size(236, 236)
$qrBox.Location = New-Object System.Drawing.Point(52, 74)
$qrBox.BackColor = [System.Drawing.Color]::White
if (Test-Path $qrPath) {
  $qrBox.Image = [System.Drawing.Image]::FromFile($qrPath)
}
$form.Controls.Add($qrBox)

$pinLabel = New-Object System.Windows.Forms.Label
$pinLabel.Text = 'PIN  ' + $pin
$pinLabel.Font = New-Object System.Drawing.Font('Consolas', 13, [System.Drawing.FontStyle]::Bold)
$pinLabel.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#00e676')
$pinLabel.AutoSize = $true
$pinLabel.Location = New-Object System.Drawing.Point(136, 322)
$form.Controls.Add($pinLabel)

$urlLabel = New-Object System.Windows.Forms.Label
$urlLabel.Text = $endpoint
$urlLabel.Font = New-Object System.Drawing.Font('Consolas', 7)
$urlLabel.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#6a6a76')
$urlLabel.Size = New-Object System.Drawing.Size(316, 16)
$urlLabel.Location = New-Object System.Drawing.Point(12, 350)
$urlLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$form.Controls.Add($urlLabel)

$status = New-Object System.Windows.Forms.Label
$status.Text = 'Starting...'
$status.Font = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
$status.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#8a8a96')
$status.Size = New-Object System.Drawing.Size(316, 20)
$status.Location = New-Object System.Drawing.Point(12, 374)
$status.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$form.Controls.Add($status)

function New-AirLockButton([string]$text, [int]$x, [int]$width, [string]$hex) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = $text
  $b.Size = New-Object System.Drawing.Size($width, 34)
  $b.Location = New-Object System.Drawing.Point($x, 414)
  $b.FlatStyle = 'Flat'
  $b.FlatAppearance.BorderSize = 0
  $b.BackColor = [System.Drawing.ColorTranslator]::FromHtml($hex)
  $b.ForeColor = [System.Drawing.Color]::White
  $b.Cursor = [System.Windows.Forms.Cursors]::Hand
  $b.Font = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
  return $b
}

$btnLock = New-AirLockButton 'Lock PC now' 12 120 '#16a34a'
$btnLock.Add_Click({
  try {
    Invoke-RestMethod -Method Post -Uri ($base + '/api/lock') -ContentType 'application/json' -Body '{"source":"pair window"}' | Out-Null
    $status.Text = 'Workstation locked'
    $status.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#00e676')
  } catch {
    $status.Text = 'Lock failed'
    $status.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#ff5252')
  }
})
$form.Controls.Add($btnLock)

$btnDash = New-AirLockButton 'Dashboard' 134 96 '#2a2a33'
$btnDash.Add_Click({ Start-Process ($base + '/pc') })
$form.Controls.Add($btnDash)

$btnClose = New-AirLockButton 'Close' 232 96 '#2a2a33'
$btnClose.Add_Click({ $form.Close() })
$form.Controls.Add($btnClose)

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 2000
$timer.Add_Tick({
  try {
    $s = Invoke-RestMethod -Uri ($base + '/api/status') -TimeoutSec 2
    if ($s.hasLiveDevice) {
      $status.Text = 'Protected - phone in range'
      $status.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#00e676')
    } elseif ($s.hasActiveDevice) {
      $status.Text = 'Phone out of range'
      $status.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#ffb300')
    } else {
      $status.Text = 'No phone paired yet'
      $status.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#8a8a96')
    }
  } catch {
    $status.Text = 'Host unreachable'
    $status.ForeColor = [System.Drawing.ColorTranslator]::FromHtml('#ff5252')
  }
})
$timer.Start()

$form.Add_FormClosing({ $timer.Stop() })

[System.Windows.Forms.Application]::Run($form)
`;

function dataDir() {
  return path.join(process.env.APPDATA || process.env.USERPROFILE || '.', 'AirLock');
}

async function preparePairWindow(config) {
  const dir = dataDir();
  const endpoint = `http://${getPrimaryIp()}:${config.port}/?token=${config.authToken}`;
  const qrPath = path.join(dir, 'qr.png');
  const scriptPath = path.join(dir, 'pair-window.ps1');

  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    await QRCode.toFile(qrPath, endpoint, {
      margin: 1,
      width: 480,
      color: { dark: '#000000', light: '#ffffff' }
    });

    const script = PAIR_SCRIPT
      .replace('__BASE__', `http://127.0.0.1:${config.port}`)
      .replace('__ENDPOINT__', endpoint)
      .replace('__PIN__', String(config.pairingPin))
      .replace('__QRCODE__', qrPath.replace(/'/g, "''"));

    fs.writeFileSync(scriptPath, script, 'utf8');
    return scriptPath;
  } catch (err) {
    console.error('[airlock] pair window setup failed:', err.message);
    return null;
  }
}

async function openPairWindow(config) {
  const scriptPath = await preparePairWindow(config);
  if (!scriptPath) return null;

  const child = execFile('powershell', [
    '-NoProfile',
    '-WindowStyle', 'Hidden',
    '-ExecutionPolicy', 'Bypass',
    '-File', scriptPath
  ], { windowsHide: true });

  child.on('error', () => {});
  return child;
}

module.exports = { preparePairWindow, openPairWindow };
