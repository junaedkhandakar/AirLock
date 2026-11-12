const { exec } = require('child_process');

function openDashboard(port) {
  const url = `http://127.0.0.1:${port}/pc/`;
  // Edge/Chrome app mode: frameless window, own taskbar presence - feels like a native app
  const cmd = `start "" msedge --app="${url}" --window-size=920,680 || start "" chrome --app="${url}" --window-size=920,680 || start "" "${url}"`;
  return new Promise((resolve) => {
    exec(cmd, { windowsHide: true }, () => resolve());
  });
}

module.exports = { openDashboard };
