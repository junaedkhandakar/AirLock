const { exec } = require('child_process');

let isLocking = false;
const lockHistory = [];

function lockWindows(source = 'local') {
  if (isLocking) return false;
  isLocking = true;

  const event = {
    id: Date.now().toString(),
    timestamp: new Date().toISOString(),
    source
  };
  lockHistory.unshift(event);
  if (lockHistory.length > 50) lockHistory.pop();

  console.log(`[airlock] lock workstation trigger: ${source}`);

  exec('rundll32.exe user32.dll,LockWorkStation', (err) => {
    isLocking = false;
    if (err) console.error('[airlock] lock execution failed:', err);
  });

  return true;
}

function playWarningSound() {
  exec('powershell -NoProfile -Command "[console]::beep(880, 200); [console]::beep(880, 200)"', () => {});
}

function getLockHistory() {
  return lockHistory;
}

module.exports = {
  lockWindows,
  playWarningSound,
  getLockHistory
};
