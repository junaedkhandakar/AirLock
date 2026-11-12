const { createServer, setIdleProvider } = require('./server');
const { loadConfig } = require('./config');
const { getPrimaryIp, getHostname } = require('./network');
const { ensureFirewall, ensureAutoStart, startIdleMonitor, isPackaged } = require('./win');
const { startTray } = require('./tray');
const { openDashboard } = require('./gui');

const config = loadConfig();
const server = createServer(config);
const minimized = process.argv.includes('--minimized') || process.argv.includes('--quiet');

async function run() {
  if (process.argv.includes('--uninstall')) {
    const { uninstall } = require('./win');
    await uninstall();
    process.exit(0);
  }

  try {
    await server.start(config.port);
  } catch (err) {
    process.exit(1);
  }

  const idle = startIdleMonitor();
  setIdleProvider(() => idle.lastMs ?? null);
  idle.onIdle((ms) => { idle.lastMs = ms; });

  startTray(config.port);

  if (!minimized) {
    await openDashboard(config.port);
  }

  ensureFirewall(config.port).then(() => {});

  if (isPackaged()) {
    ensureAutoStart(true).then(() => {});
  }
}

run();
