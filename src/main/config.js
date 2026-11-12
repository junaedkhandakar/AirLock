const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CONFIG_FILE = path.join(process.env.APPDATA || process.env.USERPROFILE || '.', 'DynamicLock', 'config.json');

function getDefaultConfig() {
  return {
    port: 5050,
    authToken: crypto.randomBytes(16).toString('hex'),
    pairingPin: Math.floor(1000 + Math.random() * 9000).toString(),
    proximityLockEnabled: true,
    timeoutSeconds: 20,
    gracePeriodSeconds: 5,
    warningSound: true,
    pairedDevices: []
  };
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = fs.readFileSync(CONFIG_FILE, 'utf8');
      return { ...getDefaultConfig(), ...JSON.parse(data) };
    }
  } catch (err) {
    console.error('Error reading config, using defaults:', err);
  }
  const config = getDefaultConfig();
  saveConfig(config);
  return config;
}

function saveConfig(config) {
  try {
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving config:', err);
  }
}

module.exports = {
  loadConfig,
  saveConfig,
  CONFIG_FILE
};
