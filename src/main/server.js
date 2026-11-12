const fs = require('fs');
const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');
const QRCode = require('qrcode');
const { lockWindows, playWarningSound, getLockHistory } = require('./lock');
const { getPrimaryIp, getHostname } = require('./network');
const { saveConfig } = require('./config');
const probe = require('./probe');

let getIdleMs = null;

function setIdleProvider(fn) {
  getIdleMs = fn;
}

let bundledAssets = null;
try {
  bundledAssets = require('./bundled-assets');
} catch (_) {}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png'
};

function staticAssetMiddleware(req, res, next) {
  let target = req.path;
  if (target === '' || target === '/') target = '/index.html';
  if (target === '/pc') return res.redirect(301, '/pc/');
  if (target === '/pc/') target = '/pc/index.html';

  if (bundledAssets && bundledAssets[target]) {
    const item = bundledAssets[target];
    res.setHeader('Content-Type', item.contentType);
    return res.send(Buffer.from(item.base64, 'base64'));
  }

  const publicDir = path.resolve(__dirname, '..', 'public');
  const rendererDir = path.resolve(__dirname, '..', 'renderer');
  const diskFile = target.startsWith('/pc/')
    ? path.join(rendererDir, target.substring(3))
    : path.join(publicDir, target);

  try {
    if (diskFile && fs.existsSync(diskFile) && fs.statSync(diskFile).isFile()) {
      const ext = path.extname(diskFile).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      return res.send(fs.readFileSync(diskFile));
    }
  } catch (_) {}

  next();
}

function createServer(config, onStateChange) {
  const app = express();
  app.use(express.json());
  app.use(staticAssetMiddleware);

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });

  const devices = new Map();
  const desktopListeners = new Set();
  let proximityCountdown = null;
  let countdownSecondsLeft = 0;

  function presenceOf(device) {
    return Math.max(device.lastSeen, probe.lastSeen(device.ip));
  }

  function getCurrentState() {
    const mapped = Array.from(devices.values()).map(c => ({
      id: c.ip,
      name: c.deviceName || 'Node',
      ip: c.ip,
      lastSeen: c.lastSeen,
      battery: c.battery,
      isAlive: (Date.now() - presenceOf(c)) < 5000
    }));

    return {
      devices: mapped,
      proximityLockEnabled: config.proximityLockEnabled,
      timeoutSeconds: config.timeoutSeconds,
      warningSound: config.warningSound,
      countdownSecondsLeft,
      lockHistory: getLockHistory()
    };
  }

  function notifyState() {
    const state = getCurrentState();
    if (onStateChange) onStateChange(state);

    const payload = JSON.stringify({ type: 'server_state', state });
    for (const ws of desktopListeners) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }

  function isAuthorized(token) {
    return Boolean(token && token === config.authToken);
  }

  app.get('/api/status', (req, res) => {
    const now = Date.now();
    let hasLiveDevice = false;

    for (const device of devices.values()) {
      if (now - presenceOf(device) < 5000) {
        hasLiveDevice = true;
        break;
      }
    }

    res.json({
      hostname: getHostname(),
      ip: getPrimaryIp(),
      proximityLockEnabled: config.proximityLockEnabled,
      timeoutSeconds: config.timeoutSeconds,
      hasActiveDevice: devices.size > 0,
      hasLiveDevice,
      userIdleMs: getIdleMs ? getIdleMs() : null
    });
  });

  app.get('/api/desktop-init', (req, res) => {
    const ip = getPrimaryIp();
    res.json({
      config,
      ip,
      hostname: getHostname(),
      url: `http://${ip}:${config.port}/?token=${config.authToken}`,
      shortcutUrl: `http://${ip}:${config.port}/api/shortcut-lock?token=${config.authToken}`,
      serverState: getCurrentState(),
      history: getLockHistory()
    });
  });

  app.post('/api/config', (req, res) => {
    const updates = req.body;
    if (typeof updates.proximityLockEnabled === 'boolean') {
      config.proximityLockEnabled = updates.proximityLockEnabled;
    }
    if (typeof updates.timeoutSeconds === 'number') {
      config.timeoutSeconds = Math.max(5, Math.min(120, updates.timeoutSeconds));
    }
    if (typeof updates.warningSound === 'boolean') {
      config.warningSound = updates.warningSound;
    }

    saveConfig(config);
    notifyState();
    res.json({ success: true, config });
  });

  app.post('/api/pair', (req, res) => {
    const { pin, token } = req.body;
    if (token === config.authToken || pin === config.pairingPin) {
      res.json({
        success: true,
        authToken: config.authToken,
        hostname: getHostname()
      });
    } else {
      res.status(401).json({ success: false, message: 'invalid credentials' });
    }
  });

  app.post('/api/lock', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/, '') || req.body.token;
    const isLocal = req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1';

    if (!isLocal && !isAuthorized(token)) {
      return res.status(401).json({ success: false, message: 'unauthorized' });
    }

    const source = req.body.source || (isLocal ? 'desktop' : 'mobile');
    const locked = lockWindows(source);
    notifyState();
    res.json({ success: locked });
  });

  app.get('/api/shortcut-lock', (req, res) => {
    if (!isAuthorized(req.query.token)) {
      return res.status(401).send('unauthorized');
    }
    lockWindows('ios shortcut');
    notifyState();
    res.send('ok');
  });

  app.get('/api/qr', async (req, res) => {
    const ip = getPrimaryIp();
    const url = `http://${ip}:${config.port}/?token=${config.authToken}`;
    try {
      const qrDataUrl = await QRCode.toDataURL(url, {
        margin: 1,
        width: 320,
        color: { dark: '#000000', light: '#ffffff' }
      });
      res.json({ qrDataUrl, url, ip, port: config.port });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  const monitorInterval = setInterval(() => {
    const now = Date.now();
    const thresholdMs = config.timeoutSeconds * 1000;

    if (config.proximityLockEnabled && devices.size > 0) {
      let latestPresence = 0;

      for (const client of devices.values()) {
        probe.probe(client.ip);
        const presence = Math.max(client.lastSeen, probe.lastSeen(client.ip));
        if (presence > latestPresence) latestPresence = presence;
      }

      const elapsed = now - latestPresence;
      const idleMs = getIdleMs ? getIdleMs() : null;
      const userIsAtPc = idleMs !== null && idleMs < 15000;

      if (elapsed > thresholdMs && !userIsAtPc) {
        if (!proximityCountdown) {
          countdownSecondsLeft = config.gracePeriodSeconds;
          if (config.warningSound) playWarningSound();

          proximityCountdown = setInterval(() => {
            countdownSecondsLeft--;
            notifyState();

            if (countdownSecondsLeft <= 0) {
              clearInterval(proximityCountdown);
              proximityCountdown = null;
              countdownSecondsLeft = 0;
              lockWindows('proximity timeout');
              for (const c of devices.values()) probe.forget(c.ip);
              devices.clear();
              notifyState();
            }
          }, 1000);
        }
      } else if (proximityCountdown) {
        clearInterval(proximityCountdown);
        proximityCountdown = null;
        countdownSecondsLeft = 0;
        notifyState();
      }
    } else if (proximityCountdown) {
      clearInterval(proximityCountdown);
      proximityCountdown = null;
      countdownSecondsLeft = 0;
    }

    notifyState();
  }, 1000);

  wss.on('connection', (ws, req) => {
    const ip = probe.normalize(req.socket.remoteAddress) || req.socket.remoteAddress;
    let isDesktopListener = false;
    let deviceKey = null;

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());

        if (data.type === 'desktop_listen') {
          isDesktopListener = true;
          desktopListeners.add(ws);
          ws.send(JSON.stringify({ type: 'server_state', state: getCurrentState() }));
        } else if (data.type === 'auth') {
          if (data.token === config.authToken || data.pin === config.pairingPin) {
            deviceKey = ip;
            const existing = devices.get(deviceKey);

            devices.set(deviceKey, {
              ip,
              ws,
              deviceName: data.deviceName || (existing && existing.deviceName) || 'Node',
              battery: data.battery ?? (existing ? existing.battery : null),
              lastSeen: Date.now()
            });

            ws.send(JSON.stringify({
              type: 'auth_ok',
              hostname: getHostname(),
              proximityLockEnabled: config.proximityLockEnabled,
              timeoutSeconds: config.timeoutSeconds
            }));
            notifyState();
          } else {
            ws.send(JSON.stringify({ type: 'auth_error' }));
            ws.close();
          }
        } else if (data.type === 'heartbeat') {
          const device = deviceKey && devices.get(deviceKey);
          if (device) {
            device.lastSeen = Date.now();
            if (data.deviceName) device.deviceName = data.deviceName;
            if (data.battery !== undefined) device.battery = data.battery;
            ws.send(JSON.stringify({ type: 'heartbeat_ack', serverTime: Date.now() }));
          }
        } else if (data.type === 'lock') {
          const device = deviceKey && devices.get(deviceKey);
          lockWindows(device ? device.deviceName : 'remote node');
          ws.send(JSON.stringify({ type: 'locked', success: true }));
          notifyState();
        }
      } catch (err) {
        console.error('[airlock] message decode error:', err);
      }
    });

    const cleanup = () => {
      if (isDesktopListener) desktopListeners.delete(ws);
      if (deviceKey) {
        const device = devices.get(deviceKey);
        if (device && device.ws === ws) device.ws = null;
      }
      notifyState();
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  return {
    server,
    start: (port) => {
      return new Promise((resolve, reject) => {
        server.listen(port || config.port, '0.0.0.0', () => {
          resolve({
            port: config.port,
            ip: getPrimaryIp(),
            url: `http://${getPrimaryIp()}:${config.port}`
          });
        });
        server.on('error', reject);
      });
    },
    stop: () => {
      return new Promise((resolve) => {
        clearInterval(monitorInterval);
        if (proximityCountdown) clearInterval(proximityCountdown);
        for (const c of devices.values()) {
          try { if (c.ws) c.ws.terminate(); } catch (_) {}
        }
        for (const ws of desktopListeners) {
          try { ws.terminate(); } catch (_) {}
        }
        wss.close(() => server.close(resolve));
      });
    }
  };
}

module.exports = { createServer, setIdleProvider };
