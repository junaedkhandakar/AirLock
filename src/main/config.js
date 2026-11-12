const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CONFIG_FILE = path.join(process.env.APPDATA || process.env.USERPROFILE || '.', 'AirLock', 'config.json');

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
      return { ...getDefaultConfig(), ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
    }
  } catch (err) {
    console.error('[airlock] invalid config file, resetting to defaults');
  }
  const config = getDefaultConfig();
  saveConfig(config);
  return config;
}

function saveConfig(config) {
  try {
    const dir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.error('[airlock] failed to persist config:', err);
  }
}

module.exports = {
  loadConfig,
  saveConfig,
  CONFIG_FILE
};
