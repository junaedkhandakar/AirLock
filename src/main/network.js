const os = require('os');

function getLocalIpAddresses() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    // Skip virtual or loopback interfaces
    const lowerName = name.toLowerCase();
    const isVirtual = lowerName.includes('virtual') ||
                      lowerName.includes('vmware') ||
                      lowerName.includes('vbox') ||
                      lowerName.includes('loopback') ||
                      lowerName.includes('wsl');

    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        // Skip common host-only subnet ranges like 192.168.56.x
        if (addr.address.startsWith('192.168.56.')) continue;

        candidates.push({
          interface: name,
          ip: addr.address,
          isVirtual,
          priority: lowerName.includes('wi-fi') || lowerName.includes('wireless') || lowerName.includes('wlan') ? 1 : 2
        });
      }
    }
  }

  // Sort by priority (Wi-Fi first, then physical Ethernet)
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

function getPrimaryIp() {
  const candidates = getLocalIpAddresses();
  if (candidates.length > 0) {
    return candidates[0].ip;
  }
  return '127.0.0.1';
}

function getHostname() {
  return os.hostname();
}

module.exports = {
  getLocalIpAddresses,
  getPrimaryIp,
  getHostname
};
