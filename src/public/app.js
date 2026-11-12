// State
let token = localStorage.getItem('dynamiclock_token') || '';
let ws = null;
let pingInterval = null;
let lastPingTime = 0;
let latency = 0;
let pcHostname = 'HOST TARGET';
let audioCtx = null;

// DOM Elements
const connectionBadge = document.getElementById('connectionBadge');
const statusLabel = document.getElementById('statusLabel');
const pcHostnameEl = document.getElementById('pcHostname');
const btnLock = document.getElementById('btnLock');
const lockFeedback = document.getElementById('lockFeedback');
const lockStatusSub = document.getElementById('lockStatusSub');
const mainView = document.getElementById('mainView');
const pairView = document.getElementById('pairView');
const pairForm = document.getElementById('pairForm');
const pinInput = document.getElementById('pinInput');
const pairError = document.getElementById('pairError');
const signalValue = document.getElementById('signalValue');
const latencyValue = document.getElementById('latencyValue');
const timeoutValue = document.getElementById('timeoutValue');
const btnCopyShortcutUrl = document.getElementById('btnCopyShortcutUrl');
const copyBtnText = document.getElementById('copyBtnText');
const btnShowInstructions = document.getElementById('btnShowInstructions');
const instructionsModal = document.getElementById('instructionsModal');
const btnCloseModal = document.getElementById('btnCloseModal');
const btnDismissModal = document.getElementById('btnDismissModal');

// Synthesize Heavy Mechanical Vault Lock Strike
function playMechanicalLockSound() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const t = audioCtx.currentTime;

    // 1. Heavy Low-End Sub Strike (Deadbolt impact)
    const subOsc = audioCtx.createOscillator();
    const subGain = audioCtx.createGain();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(140, t);
    subOsc.frequency.exponentialRampToValueAtTime(32, t + 0.18);
    subGain.gain.setValueAtTime(0.7, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    subOsc.connect(subGain);
    subGain.connect(audioCtx.destination);
    subOsc.start(t);
    subOsc.stop(t + 0.22);

    // 2. High-Frequency Metallic Latch Snap
    const snapOsc = audioCtx.createOscillator();
    const snapGain = audioCtx.createGain();
    snapOsc.type = 'square';
    snapOsc.frequency.setValueAtTime(2400, t);
    snapOsc.frequency.exponentialRampToValueAtTime(800, t + 0.04);
    snapGain.gain.setValueAtTime(0.25, t);
    snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    snapOsc.connect(snapGain);
    snapGain.connect(audioCtx.destination);
    snapOsc.start(t);
    snapOsc.stop(t + 0.05);

    // 3. Second Tumbler Rebound Click (35ms delay)
    setTimeout(() => {
      if (!audioCtx) return;
      const t2 = audioCtx.currentTime;
      const click = audioCtx.createOscillator();
      const clickGain = audioCtx.createGain();
      click.type = 'sine';
      click.frequency.setValueAtTime(1800, t2);
      click.frequency.exponentialRampToValueAtTime(300, t2 + 0.03);
      clickGain.gain.setValueAtTime(0.2, t2);
      clickGain.gain.exponentialRampToValueAtTime(0.001, t2 + 0.04);
      click.connect(clickGain);
      clickGain.connect(audioCtx.destination);
      click.start(t2);
      click.stop(t2 + 0.04);
    }, 35);
  } catch (e) {}
}

// Check URL query parameters for token (e.g. from QR code scan)
const urlParams = new URLSearchParams(window.location.search);
const queryToken = urlParams.get('token');
if (queryToken) {
  token = queryToken;
  localStorage.setItem('dynamiclock_token', token);
  window.history.replaceState({}, document.title, window.location.pathname);
}

function getDeviceName() {
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  return 'Mobile Node';
}

// WebSocket Telemetry Connection
function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}`;

  statusLabel.textContent = 'CONNECTING';
  connectionBadge.className = 'hud-chip';

  try {
    ws = new WebSocket(wsUrl);
  } catch (err) {
    showOffline();
    return;
  }

  ws.onopen = () => {
    ws.send(JSON.stringify({
      type: 'auth',
      token: token,
      deviceName: getDeviceName()
    }));
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);

      if (msg.type === 'auth_ok') {
        showMainView();
        pcHostname = (msg.hostname || 'WINDOWS PC').toUpperCase();
        pcHostnameEl.textContent = `TARGET: ${pcHostname}`;
        if (msg.timeoutSeconds) {
          timeoutValue.textContent = `${msg.timeoutSeconds}S AWAY`;
        }
        startHeartbeat();
      } else if (msg.type === 'auth_error') {
        showPairView();
      } else if (msg.type === 'heartbeat_ack') {
        latency = Math.max(1, Date.now() - lastPingTime);
        latencyValue.textContent = `${latency} MS`;
        signalValue.textContent = latency < 45 ? 'OPTIMAL' : 'DEGRADED';
        signalValue.style.color = latency < 45 ? 'var(--signal-green)' : 'var(--signal-amber)';
      } else if (msg.type === 'locked') {
        showLockSuccess();
      }
    } catch (err) {
      console.error('Telemetry parse error:', err);
    }
  };

  ws.onclose = () => {
    showOffline();
    stopHeartbeat();
    setTimeout(connectWebSocket, 2500);
  };

  ws.onerror = () => {
    showOffline();
  };
}

function showMainView() {
  pairView.classList.add('hidden');
  mainView.classList.remove('hidden');
  connectionBadge.className = 'hud-chip connected';
  statusLabel.textContent = 'CONNECTED';
  lockFeedback.textContent = 'SYSTEM ARMED // READY';
  lockStatusSub.textContent = 'ENGAGED TO STRIKE';
}

function showPairView() {
  mainView.classList.add('hidden');
  pairView.classList.remove('hidden');
  connectionBadge.className = 'hud-chip';
  statusLabel.textContent = 'AUTH REQ';
}

function showOffline() {
  connectionBadge.className = 'hud-chip disconnected';
  statusLabel.textContent = 'OFFLINE';
  signalValue.textContent = 'LOST';
  signalValue.style.color = 'var(--signal-red)';
  latencyValue.textContent = '-- MS';
  lockFeedback.textContent = 'LINK SEVERED // WAITING';
}

// Continuous Heartbeat
function startHeartbeat() {
  stopHeartbeat();
  sendHeartbeat();
  pingInterval = setInterval(sendHeartbeat, 2000);
}

function stopHeartbeat() {
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }
}

async function sendHeartbeat() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    lastPingTime = Date.now();
    let batteryLevel = null;
    if (navigator.getBattery) {
      try {
        const battery = await navigator.getBattery();
        batteryLevel = Math.round(battery.level * 100);
      } catch (e) {}
    }

    ws.send(JSON.stringify({
      type: 'heartbeat',
      deviceName: getDeviceName(),
      battery: batteryLevel
    }));
  }
}

// Trigger Lock Action
async function triggerLock() {
  // Heavy dual haptic impact
  if (navigator.vibrate) {
    navigator.vibrate([40, 30, 80]);
  }
  playMechanicalLockSound();

  btnLock.classList.add('locking');
  lockFeedback.textContent = 'TRANSMITTING KILL SIGNAL...';
  lockStatusSub.textContent = 'COMMAND SENT';

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'lock' }));
  } else {
    // HTTP Fallback
    try {
      const res = await fetch('/api/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, source: `${getDeviceName()} [HTTP]` })
      });
      if (res.ok) {
        showLockSuccess();
      } else {
        lockFeedback.textContent = 'TRANSMISSION FAILED';
      }
    } catch (e) {
      lockFeedback.textContent = 'NETWORK UNREACHABLE';
    } finally {
      btnLock.classList.remove('locking');
    }
  }
}

function showLockSuccess() {
  btnLock.classList.remove('locking');
  lockFeedback.textContent = 'LOCK CONFIRMED // TARGET SECURED';
  lockStatusSub.textContent = 'WORKSTATION LOCKED';
  setTimeout(() => {
    lockFeedback.textContent = 'SYSTEM ARMED // READY';
    lockStatusSub.textContent = 'ENGAGED TO STRIKE';
  }, 4500);
}

// Event Listeners
btnLock.addEventListener('click', triggerLock);

// Manual PIN Form Submit
pairForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const pin = pinInput.value.trim();
  pairError.textContent = '';

  try {
    const res = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin, deviceName: getDeviceName() })
    });
    const data = await res.json();

    if (data.success) {
      token = data.authToken;
      localStorage.setItem('dynamiclock_token', token);
      connectWebSocket();
    } else {
      pairError.textContent = '> ERROR: PIN REJECTED';
    }
  } catch (err) {
    pairError.textContent = '> ERROR: CONNECTION REFUSED';
  }
});

// Copy Shortcut Lock URL
btnCopyShortcutUrl.addEventListener('click', () => {
  const shortcutUrl = `${window.location.origin}/api/shortcut-lock?token=${token}`;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(shortcutUrl).then(() => {
      copyBtnText.textContent = 'COPIED TO CLIPBOARD';
      setTimeout(() => {
        copyBtnText.textContent = 'COPY ACTION BUTTON WEBHOOK';
      }, 2500);
    });
  } else {
    prompt('Action Button URL:', shortcutUrl);
  }
});

// Guide Modal
btnShowInstructions.addEventListener('click', () => {
  instructionsModal.classList.remove('hidden');
});

btnCloseModal.addEventListener('click', () => {
  instructionsModal.classList.add('hidden');
});

btnDismissModal.addEventListener('click', () => {
  instructionsModal.classList.add('hidden');
});

connectWebSocket();
