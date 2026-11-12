const qrcode = require('qrcode-terminal');
const { createServer } = require('./server');
const { loadConfig } = require('./config');
const { getPrimaryIp, getHostname } = require('./network');

const config = loadConfig();
const server = createServer(config);

async function run() {
  try {
    await server.start(config.port);
    const primaryIp = getPrimaryIp();
    const mobileUrl = `http://${primaryIp}:${config.port}/?token=${config.authToken}`;

    console.log(`\nAIRLOCK // HOST: ${getHostname()} [${primaryIp}:${config.port}]`);
    console.log(`PIN: ${config.pairingPin}\n`);
    qrcode.generate(mobileUrl, { small: true });
    console.log(`ENDPOINT: ${mobileUrl}\n`);
  } catch (err) {
    console.error('[airlock] server error:', err);
    process.exit(1);
  }
}

run();
