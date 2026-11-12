const { exec } = require('child_process');

let isLocking = false;
let lockHistory = [];

function lockWindows(source = 'Unknown') {
  if (isLocking) return false;
  isLocking = true;

  const event = {
    id: Date.now().toString(),
    timestamp: new Date().toISOString(),
    source
  };
  lockHistory.unshift(event);
  if (lockHistory.length > 50) lockHistory.pop();

  console.log(`[DynamicLock] Locking Windows PC now (Triggered by: ${source})...`);

  // Call user32.dll LockWorkStation via rundll32
  exec('rundll32.exe user32.dll,LockWorkStation', (err) => {
    isLocking = false;
    if (err) {
      console.error('[DynamicLock] Failed to lock screen:', err);
    }
  });

  return true;
}

function playWarningSound() {
  exec('powershell -Command "[console]::beep(880, 200); [console]::beep(880, 200)"', () => {});
}

function getLockHistory() {
  return lockHistory;
}

module.exports = {
  lockWindows,
  playWarningSound,
  getLockHistory
};
