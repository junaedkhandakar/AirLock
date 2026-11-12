const fs = require('fs');
const path = require('path');

const target = process.argv[2] || path.join(__dirname, '..', 'dist', 'AirLock.exe');
if (!fs.existsSync(target)) {
  console.error('[patch-gui] target file not found:', target);
  process.exit(1);
}

const buf = fs.readFileSync(target);

if (buf.toString('ascii', 0, 2) !== 'MZ') {
  console.error('[patch-gui] not a DOS/PE executable');
  process.exit(1);
}

const peOffset = buf.readUInt32LE(0x3C);
if (buf.toString('ascii', peOffset, peOffset + 4) !== 'PE\0\0') {
  console.error('[patch-gui] PE signature not found at offset', peOffset);
  process.exit(1);
}

// Subsystem is at OptionalHeader + 68 bytes
// OptionalHeader starts after PE signature (4 bytes) + COFF FileHeader (20 bytes)
const subsystemOffset = peOffset + 4 + 20 + 68;
const current = buf.readUInt16LE(subsystemOffset);

// IMAGE_SUBSYSTEM_WINDOWS_GUI = 2, IMAGE_SUBSYSTEM_WINDOWS_CUI = 3
if (current === 2) {
  console.log('[patch-gui] already set to WINDOWS_GUI subsystem (no cmd window)');
  process.exit(0);
}

if (current !== 3) {
  console.warn(`[patch-gui] unexpected current subsystem: ${current}, continuing patch...`);
}

buf.writeUInt16LE(2, subsystemOffset);
fs.writeFileSync(target, buf);
console.log(`[patch-gui] patched subsystem: CONSOLE (${current}) -> GUI (2)`);
console.log('[patch-gui] executable will now launch as a native Windows app without opening a CMD console');
