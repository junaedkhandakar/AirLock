const fs = require('fs');
const path = require('path');
const TEMP = process.env.TEMP || 'C:\\Users\\Junaed\\AppData\\Local\\Temp';

function extract(file, marker) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const start = src.indexOf(marker);
  if (start === -1) throw new Error('marker not found: ' + marker);
  const btStart = src.indexOf('`', start) + 1;
  const btEnd = src.indexOf('`;', btStart);
  return src.slice(btStart, btEnd);
}

function extractConst(file, name) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const m = src.match(new RegExp('const ' + name + ' = `([\\s\\S]*?)`;'));
  if (!m) throw new Error('template not found: ' + name);
  return m[1];
}

const tray = extractConst('src/main/tray.js', 'TRAY_SCRIPT')
  .replace(/__EXEPATH__/g, '')
  .replace(/__EXEDIR__/g, '')
  .replace(/__ICONPATH__/g, '');
const icon = extractConst('src/main/win.js', 'ICON_SCRIPT').replace(/__OUT__/g, 'C:\\Temp\\airlock-test.ico');
const lnk = extractConst('src/main/win.js', 'START_MENU_SCRIPT')
  .replace(/__EXE__/g, 'C:\\Temp\\AirLock.exe')
  .replace(/__DIR__/g, 'C:\\Temp')
  .replace(/__ICON__/g, 'C:\\Temp\\airlock.ico');

fs.writeFileSync(path.join(TEMP, 'ps1-tray.ps1'), tray);
fs.writeFileSync(path.join(TEMP, 'ps1-icon.ps1'), icon);
fs.writeFileSync(path.join(TEMP, 'ps1-lnk.ps1'), lnk);
console.log('extracted 3 scripts');
