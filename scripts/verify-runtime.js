const { exec } = require('child_process');

async function retry(url, attempts = 15) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res.json();
    } catch (_) {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('server not reachable');
}

(async () => {
  const status = await retry('http://127.0.0.1:5050/api/status');
  console.log('STATUS:', JSON.stringify(status));

  exec('powershell -NoProfile -Command "Get-Process powershell -ErrorAction SilentlyContinue | Measure-Object | Select-Object -ExpandProperty Count"', (err, out) => {
    console.log('POWERSHELL_PROCESSES:', out.trim(), '(tray + idle monitor expected)');

    exec('powershell -NoProfile -Command "Test-Path ($env:APPDATA + \'\\AirLock\\tray.ps1\')"', (e2, o2) => {
      console.log('TRAY_SCRIPT_WRITTEN:', o2.trim());
      process.exit(0);
    });
  });
})();
