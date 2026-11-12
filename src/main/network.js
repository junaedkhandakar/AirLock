const os = require('os');

function getLocalIpAddresses() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    const lower = name.toLowerCase();
    const isVirtual = lower.includes('virtual') ||
                      lower.includes('vmware') ||
                      lower.includes('vbox') ||
                      lower.includes('loopback') ||
                      lower.includes('wsl');

    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        if (addr.address.startsWith('192.168.56.')) continue;

        candidates.push({
          interface: name,
          ip: addr.address,
          isVirtual,
          priority: lower.includes('wi-fi') || lower.includes('wireless') || lower.includes('wlan') ? 1 : 2
        });
      }
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

function getPrimaryIp() {
  const candidates = getLocalIpAddresses();
  return candidates.length > 0 ? candidates[0].ip : '127.0.0.1';
}

function getHostname() {
  return os.hostname();
}

module.exports = {
  getLocalIpAddresses,
  getPrimaryIp,
  getHostname
};
