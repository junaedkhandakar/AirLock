const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, Notification } = require('electron');
const path = require('path');
const { createServer } = require('./server');
const { loadConfig, saveConfig } = require('./config');
const { lockWindows, getLockHistory } = require('./lock');
const { getPrimaryIp, getHostname } = require('./network');

let mainWindow = null;
let tray = null;
let serverInstance = null;
let currentConfig = loadConfig();
let latestServerState = null;

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 960,
    height: 700,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#090a0f',
    icon: path.join(__dirname, '..', 'public', 'icon.svg'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    },
    autoHideMenuBar: true,
    show: false
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Minimize to tray instead of quitting
  mainWindow.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      if (tray && process.platform === 'win32') {
        tray.displayBalloon({
          title: 'DynamicLock is running in background',
          content: 'Your PC will stay protected and monitor your iPhone.'
        });
      }
    }
    return false;
  });
}

function createTray() {
  // Use SVG or generate a native image
  const iconPath = path.join(__dirname, '..', 'public', 'icon.svg');
  const trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  
  tray = new Tray(trayIcon);
  tray.setToolTip(`DynamicLock PC (${getHostname()})`);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open DynamicLock',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Lock Windows PC Now',
      click: () => {
        lockWindows('System Tray Menu');
      }
    },
    { type: 'separator' },
    {
      label: 'Proximity Walk-Away Guard',
      type: 'checkbox',
      checked: currentConfig.proximityLockEnabled,
      click: (menuItem) => {
        currentConfig.proximityLockEnabled = menuItem.checked;
        saveConfig(currentConfig);
        if (mainWindow) {
          mainWindow.webContents.send('config-updated', currentConfig);
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);

  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

app.whenReady().then(async () => {
  createTray();
  createMainWindow();

  // Start internal web & websocket server
  serverInstance = createServer(currentConfig, (state) => {
    latestServerState = state;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('server-state', state);
    }
  });

  try {
    const info = await serverInstance.start(currentConfig.port);
    console.log(`DynamicLock Server listening on ${info.url}`);
  } catch (err) {
    console.error('Failed to start server:', err);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

// IPC Handlers
ipcMain.handle('get-initial-data', () => {
  const ip = getPrimaryIp();
  return {
    config: currentConfig,
    ip,
    hostname: getHostname(),
    url: `http://${ip}:${currentConfig.port}/?token=${currentConfig.authToken}`,
    shortcutUrl: `http://${ip}:${currentConfig.port}/api/shortcut-lock?token=${currentConfig.authToken}`,
    serverState: latestServerState,
    history: getLockHistory()
  };
});

ipcMain.handle('update-config', (event, newConfig) => {
  currentConfig = { ...currentConfig, ...newConfig };
  saveConfig(currentConfig);
  return currentConfig;
});

ipcMain.handle('lock-now', () => {
  return lockWindows('Desktop App');
});
