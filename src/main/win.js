const { exec, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const RULE_NAME = 'AirLock';
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AirLock';
const IDLE_SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class AirLockIdle {
  [StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  public static uint Ms() {
    LASTINPUTINFO i = new LASTINPUTINFO();
    i.cbSize = (uint)Marshal.SizeOf(i);
    GetLastInputInfo(ref i);
    return (uint)Environment.TickCount - i.dwTime;
  }
}
"@
while ($true) { [Console]::WriteLine([AirLockIdle]::Ms()); Start-Sleep -Milliseconds 1500 }
`;

const ICON_SCRIPT = `
Add-Type -AssemblyName System.Drawing
$out = '__OUT__'
$size = 48
$bmp = New-Object System.Drawing.Bitmap($size, $size)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = 'AntiAlias'
$g.Clear([System.Drawing.Color]::Transparent)
$green = [System.Drawing.ColorTranslator]::FromHtml('#00e676')
$dark  = [System.Drawing.ColorTranslator]::FromHtml('#101014')

$x = 5; $y = 20; $w = 38; $h = 22; $r = 7
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc($x, $y, $r, $r, 180, 90)
$path.AddArc($x + $w - $r, $y, $r, $r, 270, 90)
$path.AddArc($x + $w - $r, $y + $h - $r, $r, $r, 0, 90)
$path.AddArc($x, $y + $h - $r, $r, $r, 90, 90)
$path.CloseFigure()
$brush = New-Object System.Drawing.SolidBrush($dark)
$g.FillPath($brush, $path)
$penBody = New-Object System.Drawing.Pen($green, 3)
$g.DrawPath($penBody, $path)

$penShackle = New-Object System.Drawing.Pen($green, 4)
$g.DrawArc($penShackle, 10, 4, 28, 30, 180, 180)

$brushGreen = New-Object System.Drawing.SolidBrush($green)
$g.FillEllipse($brushGreen, 21, 28, 6, 6)
$g.FillRectangle($brushGreen, 23, 32, 2, 5)
$g.Dispose()

$hIcon = $bmp.GetHicon()
$icon = [System.Drawing.Icon]::FromHandle($hIcon)
$fs = [System.IO.File]::Create($out)
$icon.Save($fs)
$fs.Close()
$icon.Dispose()
$bmp.Dispose()
Write-Host 'ICON_OK'
`;

const START_MENU_SCRIPT = `
$exe  = '__EXE__'
$dir  = '__DIR__'
$icon = '__ICON__'
$ws = New-Object -ComObject WScript.Shell
$dest = Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs\\AirLock.lnk'
$lnk = $ws.CreateShortcut($dest)
$lnk.TargetPath = $exe
$lnk.WorkingDirectory = $dir
$lnk.IconLocation = $icon
$lnk.Description = 'AirLock - walk-away lock for Windows'
$lnk.Save()
if (Test-Path $dest) { Write-Host 'LNK_OK' } else { Write-Host 'LNK_FAIL' }
`;

function isPackaged() {
  return Boolean(process.pkg);
}

function dataDir() {
  return path.join(process.env.APPDATA || process.env.USERPROFILE || '.', 'AirLock');
}

function runPsScript(name, content) {
  return new Promise((resolve) => {
    const dir = dataDir();
    const scriptPath = path.join(dir, name);
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(scriptPath, content, 'utf8');
    } catch (err) {
      console.error('[airlock] script write failed:', err.message);
      return resolve(false);
    }
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
      windowsHide: true
    }, (err) => resolve(!err));
  });
}

function bake(template, replacements) {
  let out = template;
  for (const [token, value] of Object.entries(replacements)) {
    out = out.split(token).join(String(value).replace(/'/g, "''"));
  }
  return out;
}

function ensureFirewall(port) {
  return new Promise((resolve) => {
    execFile('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=${RULE_NAME}`], {
      windowsHide: true
    }, (err) => {
      if (!err) return resolve(true);

      const args = `advfirewall firewall add rule name=${RULE_NAME} dir=in action=allow protocol=TCP localport=${port}`;
      exec(`powershell -NoProfile -Command "Start-Process -FilePath netsh -ArgumentList '${args}' -Verb RunAs -Wait"`, {
        windowsHide: true
      }, (e) => resolve(!e));
    });
  });
}

function installedPath() {
  const base = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '.', 'AppData', 'Local');
  return path.join(base, 'AirLock', 'AirLock.exe');
}

function ensureInstalled() {
  if (!isPackaged()) return null;

  const target = installedPath();
  if (path.resolve(process.execPath).toLowerCase() === path.resolve(target).toLowerCase()) return target;

  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(process.execPath, target);
    return target;
  } catch (err) {
    console.error('[airlock] self-install failed:', err.message);
    return null;
  }
}

function iconPathFor(exePath) {
  return path.join(path.dirname(exePath), 'airlock.ico');
}

async function installDesktopIntegration(exePath) {
  const icon = iconPathFor(exePath);
  const dir = path.dirname(exePath);

  await runPsScript('_gen-icon.ps1', bake(ICON_SCRIPT, { '__OUT__': icon }));
  await runPsScript('_start-menu.ps1', bake(START_MENU_SCRIPT, {
    '__EXE__': exePath,
    '__DIR__': dir,
    '__ICON__': icon
  }));
}

function regAdd(key, name, type, value) {
  return new Promise((resolve) => {
    execFile('reg', ['add', key, '/v', name, '/t', type, '/d', value, '/f'], {
      windowsHide: true
    }, (err) => resolve(!err));
  });
}

async function registerUninstall(exePath) {
  const dir = path.dirname(exePath);
  const icon = iconPathFor(exePath);
  let sizeKb = 0;
  try { sizeKb = Math.round(fs.statSync(exePath).size / 1024); } catch (_) {}

  await regAdd(UNINSTALL_KEY, 'DisplayName', 'REG_SZ', 'AirLock');
  await regAdd(UNINSTALL_KEY, 'DisplayVersion', 'REG_SZ', '1.0.0');
  await regAdd(UNINSTALL_KEY, 'Publisher', 'REG_SZ', 'Junaed Khandakar');
  await regAdd(UNINSTALL_KEY, 'InstallLocation', 'REG_SZ', dir);
  await regAdd(UNINSTALL_KEY, 'DisplayIcon', 'REG_SZ', icon);
  await regAdd(UNINSTALL_KEY, 'UninstallString', 'REG_SZ', `"${exePath}" --uninstall`);
  await regAdd(UNINSTALL_KEY, 'NoModify', 'REG_DWORD', '1');
  await regAdd(UNINSTALL_KEY, 'NoRepair', 'REG_DWORD', '1');
  await regAdd(UNINSTALL_KEY, 'EstimatedSize', 'REG_DWORD', String(sizeKb));
}

function ensureAutoStart(enable) {
  if (!isPackaged()) return Promise.resolve(false);

  const target = ensureInstalled() || process.execPath;
  // argv-safe: reg.exe receives the value verbatim, quotes included
  if (enable) {
    return regAdd(RUN_KEY, 'AirLock', 'REG_SZ', `"${target}" --minimized`);
  }
  return new Promise((resolve) => {
    execFile('reg', ['delete', RUN_KEY, '/v', 'AirLock', '/f'], { windowsHide: true }, (err) => resolve(!err));
  });
}

function startIdleMonitor() {
  const child = execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', IDLE_SCRIPT], {
    windowsHide: true
  });

  let buffer = '';
  const listeners = new Set();

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      const ms = parseInt(line.trim(), 10);
      if (Number.isFinite(ms)) listeners.forEach((fn) => fn(ms));
    }
  });

  child.on('error', () => {});

  return {
    onIdle: (fn) => listeners.add(fn),
    stop: () => {
      try { child.kill(); } catch (_) {}
    }
  };
}

function startMenuShortcut() {
  return path.join(
    process.env.APPDATA || path.join(process.env.USERPROFILE || '.', 'AppData', 'Roaming'),
    'Microsoft', 'Windows', 'Start Menu', 'Programs', 'AirLock.lnk'
  );
}

function desktopShortcut() {
  return path.join(
    process.env.USERPROFILE || '.',
    'Desktop', 'AirLock.lnk'
  );
}

function regDelete(key, name) {
  return new Promise((resolve) => {
    const args = name
      ? ['delete', key, '/v', name, '/f']
      : ['delete', key, '/f'];
    execFile('reg', args, { windowsHide: true }, () => resolve(true));
  });
}

function uninstall() {
  return new Promise((resolve) => {
    const installDir = path.dirname(installedPath());

    execFile('powershell', ['-NoProfile', '-Command',
      `Get-Process AirLock -ErrorAction SilentlyContinue | Stop-Process -Force; ` +
      `Start-Sleep -Seconds 2; ` +
      `Remove-Item -LiteralPath '${installDir.replace(/'/g, "''")}' -Recurse -Force -ErrorAction SilentlyContinue`],
      { windowsHide: true }, () => {});

    regDelete(RUN_KEY, 'AirLock');
    regDelete(UNINSTALL_KEY, null);

    try { fs.unlinkSync(startMenuShortcut()); } catch (_) {}
    try { fs.unlinkSync(desktopShortcut()); } catch (_) {}

    try { fs.rmSync(dataDir(), { recursive: true, force: true }); } catch (_) {}

    execFile('powershell', ['-NoProfile', '-Command',
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('AirLock has been removed from this PC.', 'AirLock', 'OK', 'Information') | Out-Null`],
      { windowsHide: true }, () => resolve(true));
  });
}

module.exports = {
  ensureFirewall,
  ensureAutoStart,
  startIdleMonitor,
  isPackaged,
  uninstall,
  installedPath,
  ensureInstalled,
  installDesktopIntegration,
  registerUninstall
};
