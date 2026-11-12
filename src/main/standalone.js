const { createServer } = require('./server');
const { loadConfig } = require('./config');
const { getPrimaryIp, getHostname } = require('./network');
const qrcode = require('qrcode-terminal');

const config = loadConfig();
const server = createServer(config, (state) => {
  // Console logging for standalone mode
});

async function run() {
  try {
    const info = await server.start(config.port);
    const primaryIp = getPrimaryIp();
    const mobileUrl = `http://${primaryIp}:${config.port}/?token=${config.authToken}`;

    console.log('====================================================');
    console.log(`   DynamicLock Headless Server running!`);
    console.log(`   Hostname: ${getHostname()}`);
    console.log(`   Mobile Link: ${mobileUrl}`);
    console.log(`   Pairing PIN: ${config.pairingPin}`);
    console.log('====================================================');
    console.log('\nScan this QR code with your iPhone:');
    
    // Also render QR in terminal!
    qrcode.generate(mobileUrl, { small: true });

    console.log('\nReady. Press Ctrl+C to stop.');
  } catch (err) {
    console.error('Failed to start standalone server:', err);
  }
}

run();
