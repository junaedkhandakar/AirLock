const fs = require('fs');
const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');
const QRCode = require('qrcode');
const { lockWindows, playWarningSound, getLockHistory } = require('./lock');
const { getPrimaryIp, getLocalIpAddresses, getHostname } = require('./network');
const { saveConfig } = require('./config');

let bundledAssets = null;
try {
  bundledAssets = require('./bundled-assets');
} catch (e) {}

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
  if (target === '/' || target === '') target = '/index.html';
  if (target === '/pc' || target === '/pc/') target = '/pc/index.html';

  // 1. Try bundled in-memory assets (always 100% reliable in .exe)
  if (bundledAssets && bundledAssets[target]) {
    const item = bundledAssets[target];
    res.setHeader('Content-Type', item.contentType);
    return res.send(Buffer.from(item.base64, 'base64'));
  }

  // 2. Fallback to filesystem
  const publicDir = path.resolve(__dirname, '..', 'public');
  const rendererDir = path.resolve(__dirname, '..', 'renderer');
  let diskFile = null;

  if (target.startsWith('/pc/')) {
    diskFile = path.join(rendererDir, target.substring(3));
  } else {
    diskFile = path.join(publicDir, target);
  }

  try {
    if (diskFile && fs.existsSync(diskFile) && fs.statSync(diskFile).isFile()) {
      const ext = path.extname(diskFile).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      return res.send(fs.readFileSync(diskFile));
    }
  } catch (err) {}

  next();
}

function createServer(config, onStateChange) {
  const app = express();
  app.use(express.json());

  // Static assets (Both mobile PWA at / and PC console at /pc)
  app.use(staticAssetMiddleware);

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });

  // Connected devices tracking
  const activeClients = new Map();
  const desktopListeners = new Set();
  let proximityCountdown = null;
  let countdownSecondsLeft = 0;

  function getCurrentState() {
    const devices = Array.from(activeClients.values()).map(c => ({
      id: c.id,
      name: c.deviceName || 'Mobile Device',
      ip: c.ip,
      lastSeen: c.lastSeen,
      battery: c.battery,
      isAlive: (Date.now() - c.lastSeen) < 5000
    }));

    return {
      devices,
      proximityLockEnabled: config.proximityLockEnabled,
      timeoutSeconds: config.timeoutSeconds,
      warningSound: config.warningSound,
      countdownSecondsLeft,
      lockHistory: getLockHistory()
    };
  }

  // Helper to notify desktop UI of changes
  function notifyState() {
    const state = getCurrentState();
    if (onStateChange) {
      onStateChange(state);
    }

    // Broadcast to any browser-based desktop dashboards connected via WS
    const broadcastMsg = JSON.stringify({ type: 'server_state', state });
    for (const ws of desktopListeners) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(broadcastMsg);
      }
    }
  }

  // Check auth
  function isAuthorized(token) {
    return token && token === config.authToken;
  }

  // REST API: PC Status
  app.get('/api/status', (req, res) => {
    res.json({
      hostname: getHostname(),
      ip: getPrimaryIp(),
      proximityLockEnabled: config.proximityLockEnabled,
      timeoutSeconds: config.timeoutSeconds,
      hasActiveDevice: activeClients.size > 0
    });
  });

  // REST API: Initial data for PC Web Dashboard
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

  // REST API: Update settings from PC Dashboard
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

  // REST API: Pairing validation
  app.post('/api/pair', (req, res) => {
    const { pin, token, deviceName } = req.body;
    if (token === config.authToken || pin === config.pairingPin) {
      res.json({
        success: true,
        authToken: config.authToken,
        hostname: getHostname()
      });
    } else {
      res.status(401).json({ success: false, message: 'Invalid PIN or Token' });
    }
  });

  // REST API: Instant Lock trigger
  app.post('/api/lock', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/, '') || req.body.token;

    // Allow localhost/127.0.0.1 or authenticated mobile clients
    const isLocal = req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1';
    if (!isLocal && !isAuthorized(token)) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const source = req.body.source || (isLocal ? 'PC Dashboard' : 'Mobile Web App');
    const locked = lockWindows(source);
    notifyState();
    res.json({ success: locked });
  });

  // REST API: Simple GET Lock trigger (perfect for iOS Siri Shortcuts & Action Button!)
  app.get('/api/shortcut-lock', (req, res) => {
    const token = req.query.token;
    if (!isAuthorized(token)) {
      return res.status(401).send('Unauthorized: Invalid Token');
    }

    lockWindows('iOS Shortcut / Action Button');
    notifyState();
    res.send('PC Locked Successfully!');
  });

  // REST API: Get Pairing QR Code as Data URL
  app.get('/api/qr', async (req, res) => {
    const ip = getPrimaryIp();
    const url = `http://${ip}:${config.port}/?token=${config.authToken}`;
    try {
      const qrDataUrl = await QRCode.toDataURL(url, {
        margin: 2,
        width: 320,
        color: { dark: '#000000', light: '#ffffff' }
      });
      res.json({ qrDataUrl, url, ip, port: config.port });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Proximity monitor loop (runs every second)
  const monitorInterval = setInterval(() => {
    const now = Date.now();
    const thresholdMs = config.timeoutSeconds * 1000;

    // Proximity check logic
    if (config.proximityLockEnabled && activeClients.size > 0) {
      let latestHeartbeat = 0;
      for (const client of activeClients.values()) {
        if (client.lastSeen > latestHeartbeat) {
          latestHeartbeat = client.lastSeen;
        }
      }

      const elapsed = now - latestHeartbeat;

      if (elapsed > thresholdMs) {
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
              lockWindows('Proximity Auto-Lock (Walked Away)');
              activeClients.clear();
              notifyState();
            }
          }, 1000);
        }
      } else {
        if (proximityCountdown) {
          clearInterval(proximityCountdown);
          proximityCountdown = null;
          countdownSecondsLeft = 0;
          console.log('[DynamicLock] Proximity auto-lock canceled: Device heartbeat restored.');
          notifyState();
        }
      }
    } else {
      if (proximityCountdown) {
        clearInterval(proximityCountdown);
        proximityCountdown = null;
        countdownSecondsLeft = 0;
      }
    }

    notifyState();
  }, 1000);

  // WebSocket Connection Handling
  wss.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress;
    const clientId = Math.random().toString(36).substring(2, 9);
    let isDesktopListener = false;

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());

        if (data.type === 'desktop_listen') {
          // Register browser dashboard as listener
          isDesktopListener = true;
          desktopListeners.add(ws);
          ws.send(JSON.stringify({ type: 'server_state', state: getCurrentState() }));
        } else if (data.type === 'auth') {
          if (data.token === config.authToken || data.pin === config.pairingPin) {
            activeClients.set(clientId, {
              id: clientId,
              ws,
              ip,
              deviceName: data.deviceName || 'Mobile Device',
              battery: data.battery || null,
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
            ws.send(JSON.stringify({ type: 'auth_error', message: 'Authentication failed' }));
            ws.close();
          }
        } else if (data.type === 'heartbeat') {
          const client = activeClients.get(clientId);
          if (client) {
            client.lastSeen = Date.now();
            if (data.deviceName) client.deviceName = data.deviceName;
            if (data.battery !== undefined) client.battery = data.battery;

            ws.send(JSON.stringify({
              type: 'heartbeat_ack',
              serverTime: Date.now()
            }));
          }
        } else if (data.type === 'lock') {
          const client = activeClients.get(clientId);
          const source = client ? (client.deviceName || 'iPhone') : 'Mobile Device';
          lockWindows(source);
          ws.send(JSON.stringify({ type: 'locked', success: true }));
          notifyState();
        }
      } catch (err) {
        console.error('WebSocket message parsing error:', err);
      }
    });

    ws.on('close', () => {
      if (isDesktopListener) {
        desktopListeners.delete(ws);
      }
      activeClients.delete(clientId);
      notifyState();
    });

    ws.on('error', () => {
      if (isDesktopListener) {
        desktopListeners.delete(ws);
      }
      activeClients.delete(clientId);
      notifyState();
    });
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
        for (const ws of activeClients.values()) {
          try { ws.ws.terminate(); } catch (e) {}
        }
        for (const ws of desktopListeners) {
          try { ws.terminate(); } catch (e) {}
        }
        wss.close(() => {
          server.close(resolve);
        });
      });
    }
  };
}

module.exports = { createServer };
