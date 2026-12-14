// Stays-open preview window for recording the character reel.
const { app, BrowserWindow } = require('electron');
const path = require('path');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.commandLine.appendSwitch('use-gl', 'angle');
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
const cfg = { reel: true, w: 1280, h: 800 };
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280, height: 800, show: true, useContentSize: true, frame: false,
    backgroundColor: '#fdf6f0',
    webPreferences: { contextIsolation: false, nodeIntegration: true },
  });
  win.webContents.on('console-message', (e, l, m) => console.log('[r]', m));
  await win.loadFile(path.join(__dirname, 'index.html'), { query: { cfg: JSON.stringify(cfg) } });
  const ok = await win.webContents.executeJavaScript('window.__ready');
  console.log('REEL_READY', ok);
});
