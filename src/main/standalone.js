const path = require('path');
const { createServer, setIdleProvider } = require('./server');
const { loadConfig } = require('./config');
const { getPrimaryIp, getHostname } = require('./network');
const {
  ensureFirewall,
  ensureAutoStart,
  ensureInstalled,
  startIdleMonitor,
  isPackaged,
  uninstall,
  installDesktopIntegration,
  registerUninstall
} = require('./win');
const { startTray } = require('./tray');
const { openDashboard } = require('./gui');

const config = loadConfig();
const server = createServer(config);
const minimized = process.argv.includes('--minimized') || process.argv.includes('--quiet');

async function run() {
  if (process.argv.includes('--uninstall')) {
    await uninstall();
    process.exit(0);
  }

  try {
    await server.start(config.port);
  } catch (err) {
    // Most common case: another AirLock instance is already running.
    // Just show that instance's app window instead of dying silently.
    if (err && err.code === 'EADDRINUSE') {
      await openDashboard(config.port);
      process.exit(0);
    }
    const { execFile } = require('child_process');
    const detail = err && err.message ? String(err.message).replace(/'/g, "''") : 'port ' + config.port + ' unavailable';
    execFile('powershell', ['-NoProfile', '-Command',
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.MessageBox]::Show('AirLock failed to start: ${detail} - close other AirLock instances and try again.', 'AirLock', 'OK', 'Error') | Out-Null`],
      { windowsHide: true }, () => process.exit(1));
    return;
  }

  let exePath = null;
  if (isPackaged()) {
    exePath = ensureInstalled() || process.execPath;
  }

  const idle = startIdleMonitor();
  setIdleProvider(() => idle.lastMs ?? null);
  idle.onIdle((ms) => { idle.lastMs = ms; });

  startTray(config.port, exePath);

  if (!minimized) {
    await openDashboard(config.port);
  }

  ensureFirewall(config.port).then(() => {});

  if (isPackaged() && exePath) {
    installDesktopIntegration(exePath).catch(() => {});
    registerUninstall(exePath).catch(() => {});
    ensureAutoStart(true).then(() => {});
  }
}

run();
