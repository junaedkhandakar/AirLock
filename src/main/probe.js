const { execFile } = require('child_process');

const lastOk = new Map();

function normalize(ip) {
  if (!ip) return null;
  const clean = ip.replace(/^::ffff:/, '');
  if (clean === '127.0.0.1' || clean === '::1' || clean === '::') return null;
  return clean;
}

function probe(ip) {
  const target = normalize(ip);
  if (!target) return;

  execFile('ping', ['-n', '1', '-w', '800', target], {
    windowsHide: true,
    timeout: 2500
  }, (err) => {
    if (!err) lastOk.set(target, Date.now());
  });
}

function lastSeen(ip) {
  const target = normalize(ip);
  if (!target) return 0;
  return lastOk.get(target) || 0;
}

function forget(ip) {
  const target = normalize(ip);
  if (target) lastOk.delete(target);
}

module.exports = { probe, lastSeen, forget, normalize };
