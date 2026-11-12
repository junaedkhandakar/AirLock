const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'src', 'main', 'tray.js'), 'utf8');
const start = src.indexOf('`') + 1;
const end = src.lastIndexOf('`');
const script = src.slice(start, end);
fs.writeFileSync(require('path').join(process.env.TEMP, 'tray-validate.ps1'), script);
console.log('extracted', script.length, 'chars');
