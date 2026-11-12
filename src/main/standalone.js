const qrcode = require('qrcode-terminal');
const { createServer, setIdleProvider } = require('./server');
const { loadConfig } = require('./config');
const { getPrimaryIp, getHostname } = require('./network');
const { ensureFirewall, ensureAutoStart, startIdleMonitor, isPackaged } = require('./win');
const { startTray } = require('./tray');

const config = loadConfig();
const server = createServer(config);

async function run() {
  if (process.argv.includes('--uninstall')) {
    const { uninstall } = require('./win');
    await uninstall();
    console.log('[airlock] auto-start removed and installed copy deleted');
    process.exit(0);
  }

  try {
    await server.start(config.port);
  } catch (err) {
    console.error('[airlock] server error:', err);
    process.exit(1);
  }

  const ip = getPrimaryIp();
  const url = `http://${ip}:${config.port}/?token=${config.authToken}`;

  if (!process.argv.includes('--quiet')) {
    console.log(`\nAIRLOCK // HOST: ${getHostname()} [${ip}:${config.port}]`);
    console.log(`PIN: ${config.pairingPin}\n`);
    qrcode.generate(url, { small: true });
    console.log(`ENDPOINT: ${url}\n`);
  }

  const idle = startIdleMonitor();
  setIdleProvider(() => idle.lastMs ?? null);
  idle.onIdle((ms) => { idle.lastMs = ms; });

  startTray(config.port);

  ensureFirewall(config.port).then((ok) => {
    if (!ok) console.log('[airlock] firewall rule needs elevation - allow the prompt to pair your phone');
  });

  if (isPackaged()) {
    ensureAutoStart(true).then((ok) => {
      if (ok) console.log(`[airlock] installed + auto-start enabled`);
    });
  }
}

run();
