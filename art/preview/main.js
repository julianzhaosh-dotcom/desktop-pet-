// Offscreen-ish preview renderer for the pet models: electron art/preview/main.js <out.png> <config-json>
const { app, BrowserWindow } = require('electron');
const fs = require('fs'); const path = require('path');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.commandLine.appendSwitch('use-gl', 'angle');
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
const [out, cfg] = process.argv.slice(-2);
app.whenReady().then(async () => {
  const c = JSON.parse(cfg);
  const win = new BrowserWindow({ width: c.w, height: c.h, show: true, useContentSize: true, frame: false, webPreferences: { contextIsolation: false, nodeIntegration: true } });
  win.webContents.on('console-message', (e, l, m) => console.log('[r]', m));
  await win.loadFile(path.join(__dirname, 'index.html'), { query: { cfg } });
  const ok = await win.webContents.executeJavaScript('window.__ready');
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(out, img.toPNG());
  console.log('WROTE', out, ok);
  app.quit();
});
