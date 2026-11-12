let currentConfig = null;
let currentUrl = '';
let currentShortcutUrl = '';
let ws = null;

const hostTag = document.getElementById('hostTag');
const qrImage = document.getElementById('qrImage');
const serverUrl = document.getElementById('serverUrl');
const pinCode = document.getElementById('pinCode');
const btnCopyUrl = document.getElementById('btnCopyUrl');
const copyUrlText = document.getElementById('copyUrlText');
const btnCopyShortcut = document.getElementById('btnCopyShortcut');
const copyShortcutText = document.getElementById('copyShortcutText');
const btnTestLock = document.getElementById('btnTestLock');
const toggleProximity = document.getElementById('toggleProximity');
const timeoutRange = document.getElementById('timeoutRange');
const timeoutLabel = document.getElementById('timeoutLabel');
const toggleSound = document.getElementById('toggleSound');
const countdownBanner = document.getElementById('countdownBanner');
const countdownSeconds = document.getElementById('countdownSeconds');
const deviceList = document.getElementById('deviceList');
const historyList = document.getElementById('historyList');

async function init() {
  let initialData = null;

  if (window.api && window.api.getInitialData) {
    initialData = await window.api.getInitialData();
  } else {
    try {
      const res = await fetch('/api/desktop-init');
      initialData = await res.json();
    } catch (err) {
      console.error('[airlock] init error:', err);
      return;
    }
  }

  currentConfig = initialData.config;
  currentUrl = initialData.url;
  currentShortcutUrl = initialData.shortcutUrl;

  hostTag.textContent = `HOST // ${initialData.hostname} [${initialData.ip}]`;
  serverUrl.textContent = initialData.url;
  pinCode.textContent = currentConfig.pairingPin;

  toggleProximity.checked = Boolean(currentConfig.proximityLockEnabled);
  timeoutRange.value = currentConfig.timeoutSeconds || 20;
  timeoutLabel.textContent = `${timeoutRange.value}S`;
  toggleSound.checked = Boolean(currentConfig.warningSound);

  try {
    const res = await fetch('/api/qr');
    const qrData = await res.json();
    if (qrData.qrDataUrl) qrImage.src = qrData.qrDataUrl;
  } catch (_) {}

  if (initialData.history) renderHistory(initialData.history);

  setupEventListeners();

  if (window.api && window.api.onServerState) {
    window.api.onServerState((state) => renderServerState(state));
  } else {
    connectBrowserWebSocket();
  }
}

function connectBrowserWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  try {
    ws = new WebSocket(`${protocol}//${window.location.host}`);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'desktop_listen' }));
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'server_state') renderServerState(msg.state);
      } catch (_) {}
    };
    ws.onclose = () => setTimeout(connectBrowserWebSocket, 2000);
  } catch (_) {}
}

async function updateSettings(updates) {
  if (window.api && window.api.updateConfig) {
    await window.api.updateConfig(updates);
  } else {
    await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
  }
}

async function triggerDesktopLock() {
  btnTestLock.style.opacity = '0.5';
  if (window.api && window.api.lockNow) {
    await window.api.lockNow();
  } else {
    await fetch('/api/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'console' })
    });
  }
  setTimeout(() => { btnTestLock.style.opacity = '1'; }, 1000);
}

function setupEventListeners() {
  btnTestLock.addEventListener('click', triggerDesktopLock);

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space' || e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      triggerDesktopLock();
    }
  });

  btnCopyUrl.addEventListener('click', () => {
    navigator.clipboard.writeText(currentUrl).then(() => {
      copyUrlText.textContent = 'COPIED TO CLIPBOARD';
      setTimeout(() => { copyUrlText.textContent = 'COPY MOBILE URL'; }, 2500);
    });
  });

  btnCopyShortcut.addEventListener('click', () => {
    navigator.clipboard.writeText(currentShortcutUrl).then(() => {
      copyShortcutText.textContent = 'COPIED TO CLIPBOARD';
      setTimeout(() => { copyShortcutText.textContent = 'COPY ACTION BUTTON WEBHOOK'; }, 2500);
    });
  });

  toggleProximity.addEventListener('change', async () => {
    await updateSettings({ proximityLockEnabled: toggleProximity.checked });
  });

  timeoutRange.addEventListener('input', () => {
    timeoutLabel.textContent = `${timeoutRange.value}S`;
  });

  timeoutRange.addEventListener('change', async () => {
    await updateSettings({ timeoutSeconds: parseInt(timeoutRange.value, 10) });
  });

  toggleSound.addEventListener('change', async () => {
    await updateSettings({ warningSound: toggleSound.checked });
  });
}

function renderServerState(state) {
  if (!state) return;

  if (state.countdownSecondsLeft > 0) {
    countdownBanner.classList.remove('hidden');
    countdownSeconds.textContent = state.countdownSecondsLeft;
  } else {
    countdownBanner.classList.add('hidden');
  }

  if (state.devices && state.devices.length > 0) {
    deviceList.innerHTML = state.devices.map(device => `
      <div class="node-card">
        <div class="node-meta">
          <h4>${escapeHtml(device.name.toUpperCase())}</h4>
          <p>${device.ip ? device.ip.replace('::ffff:', '') : 'LOCAL'}${device.battery !== null ? ` // BATT ${device.battery}%` : ''}</p>
        </div>
        <div class="node-badge">
          ${device.isAlive ? 'ONLINE // LINKED' : 'STANDBY'}
        </div>
      </div>
    `).join('');
  } else {
    deviceList.innerHTML = `
      <div class="node-empty">NO MOBILE NODES DETECTED // SCAN OPTICAL MATRIX TO PAIR</div>
    `;
  }

  if (state.lockHistory) renderHistory(state.lockHistory);
}

function renderHistory(history) {
  if (!history || history.length === 0) {
    historyList.innerHTML = '<div class="log-empty">STANDBY // NO STRIKE EVENTS RECORDED</div>';
    return;
  }

  historyList.innerHTML = history.slice(0, 6).map(item => {
    const time = new Date(item.timestamp).toLocaleTimeString();
    return `
      <div class="log-entry">
        <span class="log-source">[LOCK] ${escapeHtml(item.source.toUpperCase())}</span>
        <span class="log-time">${time}</span>
      </div>
    `;
  }).join('');
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

window.addEventListener('DOMContentLoaded', init);
