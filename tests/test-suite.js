const http = require('http');
const { WebSocket } = require('ws');
const { createServer } = require('../src/main/server');
const { loadConfig, saveConfig } = require('../src/main/config');
const probe = require('../src/main/probe');

async function runTests() {
  console.log('====================================================');
  console.log('   AIRLOCK AUTOMATED TEST SUITE');
  console.log('====================================================\n');

  const config = loadConfig();
  const originalProximity = config.proximityLockEnabled;
  config.proximityLockEnabled = false;
  const testPort = 5055;
  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName}`);
      failed++;
    }
  }

  // 1. Initialize Test Server
  const serverInstance = createServer(config);
  const info = await serverInstance.start(testPort);
  console.log(`[TEST SERVER] Running on ${info.url}\n`);

  try {
    // ----------------------------------------------------
    // TEST 1: Static Assets
    // ----------------------------------------------------
    console.log('--- SUITE 1: STATIC ASSETS & PWA ---');
    const staticEndpoints = [
      '/',
      '/style.css',
      '/app.js',
      '/icon.svg',
      '/manifest.json',
      '/pc/',
      '/pc/style.css',
      '/pc/app.js'
    ];

    for (const ep of staticEndpoints) {
      const res = await fetch(`http://127.0.0.1:${testPort}${ep}`);
      assert(res.status === 200, `GET ${ep} returns 200 OK (Content-Type: ${res.headers.get('content-type')})`);
    }

    // ----------------------------------------------------
    // TEST 2: REST API Endpoints
    // ----------------------------------------------------
    console.log('\n--- SUITE 2: REST API & TELEMETRY ---');
    
    // Status
    const statusRes = await fetch(`http://127.0.0.1:${testPort}/api/status`);
    const statusData = await statusRes.json();
    assert(statusRes.status === 200 && statusData.hostname && statusData.ip, 'GET /api/status returns valid host data');

    // Desktop Init
    const initRes = await fetch(`http://127.0.0.1:${testPort}/api/desktop-init`);
    const initData = await initRes.json();
    assert(initRes.status === 200 && initData.config && initData.url.includes(config.authToken), 'GET /api/desktop-init returns config and authenticated url');

    // QR Code Generation
    const qrRes = await fetch(`http://127.0.0.1:${testPort}/api/qr`);
    const qrData = await qrRes.json();
    assert(qrRes.status === 200 && qrData.qrDataUrl.startsWith('data:image/png;base64,'), 'GET /api/qr generates valid PNG Base64 Data URL');

    // Pairing Auth with Correct Token
    const pairOkRes = await fetch(`http://127.0.0.1:${testPort}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: config.authToken, deviceName: 'iPhone 16 Pro' })
    });
    const pairOkData = await pairOkRes.json();
    assert(pairOkRes.status === 200 && pairOkData.success === true, 'POST /api/pair with valid token succeeds');

    // Pairing Auth with Invalid PIN
    const pairBadRes = await fetch(`http://127.0.0.1:${testPort}/api/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '0000000', deviceName: 'Rogue Device' })
    });
    assert(pairBadRes.status === 401, 'POST /api/pair with invalid PIN rejects with 401 Unauthorized');

    // Update Config
    const configRes = await fetch(`http://127.0.0.1:${testPort}/api/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeoutSeconds: 30, warningSound: false })
    });
    const configData = await configRes.json();
    assert(configRes.status === 200 && configData.config.timeoutSeconds === 30, 'POST /api/config correctly updates settings');

    // Shortcut Lock Unauthorized
    const unauthLockRes = await fetch(`http://127.0.0.1:${testPort}/api/shortcut-lock?token=fake_token`);
    assert(unauthLockRes.status === 401, 'GET /api/shortcut-lock rejects unauthorized token');

    // ----------------------------------------------------
    // TEST 3: WebSocket Telemetry & Heartbeat
    // ----------------------------------------------------
    console.log('\n--- SUITE 3: WEBSOCKET PROTOCOL & HEARTBEAT ---');

    // Test WS Mobile Client
    const wsPromise = new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${testPort}`);
      let authConfirmed = false;
      let ackReceived = false;

      ws.on('open', () => {
        ws.send(JSON.stringify({
          type: 'auth',
          token: config.authToken,
          deviceName: 'Automated Test Node'
        }));
      });

      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());

        if (msg.type === 'auth_ok') {
          authConfirmed = true;
          // Send heartbeat
          ws.send(JSON.stringify({
            type: 'heartbeat',
            battery: 92
          }));
        } else if (msg.type === 'heartbeat_ack') {
          ackReceived = true;
          ws.close();
          resolve({ authConfirmed, ackReceived });
        }
      });

      ws.on('error', reject);
      setTimeout(() => reject(new Error('WebSocket test timeout')), 5000);
    });

    const wsResult = await wsPromise;
    assert(wsResult.authConfirmed, 'WebSocket authenticates client successfully');
    assert(wsResult.ackReceived, 'WebSocket handles heartbeat and responds with heartbeat_ack');

    // Test Desktop Listener WebSocket
    const desktopWsPromise = new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${testPort}`);
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'desktop_listen' }));
      });
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'server_state') {
          ws.close();
          resolve(true);
        }
      });
      ws.on('error', reject);
      setTimeout(() => reject(new Error('Desktop WS timeout')), 5000);
    });

    const desktopWsOk = await desktopWsPromise;
    assert(desktopWsOk, 'Desktop WebSocket listener receives real-time server_state telemetry broadcast');

    // ----------------------------------------------------
    // TEST 4: LAN PROBE PRESENCE (screen-off resilience)
    // ----------------------------------------------------
    console.log('\n--- SUITE 4: LAN PROBE & DEVICE PERSISTENCE ---');

    assert(probe.normalize('::ffff:192.168.0.42') === '192.168.0.42', 'probe strips IPv4-mapped IPv6 prefix');
    assert(probe.normalize('127.0.0.1') === null, 'probe ignores loopback address');
    assert(probe.normalize('::1') === null, 'probe ignores IPv6 loopback');
    assert(probe.normalize(null) === null, 'probe handles missing address');
    assert(probe.lastSeen('10.255.255.1') === 0, 'unknown host reports zero presence');

    const persistPromise = new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${testPort}`);
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'auth', token: config.authToken, deviceName: 'Persist Node' }));
      });
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'auth_ok') ws.close();
      });
      ws.on('close', () => {
        setTimeout(async () => {
          try {
            const res = await fetch(`http://127.0.0.1:${testPort}/api/status`);
            const body = await res.json();
            resolve(body.hasActiveDevice === true);
          } catch (err) {
            reject(err);
          }
        }, 300);
      });
      ws.on('error', reject);
      setTimeout(() => reject(new Error('persistence test timeout')), 5000);
    });

    const persisted = await persistPromise;
    assert(persisted, 'device record survives socket close so walk-away lock can still fire');

  } catch (err) {
    console.error('Test execution error:', err);
    failed++;
  } finally {
    config.proximityLockEnabled = originalProximity;
    saveConfig(config);
    await serverInstance.stop();
  }

  console.log('\n====================================================');
  console.log(`   TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log('====================================================\n');

  if (failed > 0) process.exit(1);
}

runTests();
