const { exec, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const RULE_NAME = 'AirLock';
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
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

function isPackaged() {
  return Boolean(process.pkg);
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

function ensureAutoStart(enable) {
  if (!isPackaged()) return Promise.resolve(false);

  const target = ensureInstalled() || process.execPath;
  const psPath = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  // quoted exe path + arg so paths with spaces still work in the Run key
  const value = `"${target}" --minimized`;
  const ps = enable
    ? `Set-ItemProperty -Path '${psPath}' -Name AirLock -Value '${value.replace(/'/g, "''")}'`
    : `Remove-ItemProperty -Path '${psPath}' -Name AirLock -ErrorAction SilentlyContinue`;

  return new Promise((resolve) => {
    execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      windowsHide: true
    }, (err) => resolve(!err));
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

function uninstall() {
  return new Promise((resolve) => {
    const target = installedPath();
    const cmd = `reg delete "${RUN_KEY}" /v AirLock /f`;
    exec(cmd, { windowsHide: true }, () => {
      try {
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch (_) {}
      resolve(true);
    });
  });
}

module.exports = { ensureFirewall, ensureAutoStart, startIdleMonitor, isPackaged, uninstall, installedPath };
