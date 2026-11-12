const { exec } = require('child_process');

function openDashboard(port) {
  const url = `http://127.0.0.1:${port}/pc/`;
  return new Promise((resolve) => {
    // `start` is a cmd builtin; exec runs through cmd.exe on Windows
    exec(`start "" "${url}"`, { windowsHide: true }, () => resolve());
  });
}

module.exports = { openDashboard };
