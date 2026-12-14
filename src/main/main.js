// Electron main process: transparent always-on-top overlay window, click-through except the pet/panels,
// tray menu, JSON save, LLM proxy, notifications.
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, Notification, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');

const isMac = process.platform === 'darwin';
const DEMO = process.env.PET_DEMO || ''; // screenshot automation scenario
if (process.env.PET_USER_DATA) app.setPath('userData', process.env.PET_USER_DATA);

// Linux needs these for transparent windows; harmless elsewhere.
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
  if (process.env.PET_SOFTWARE_GL) {
    app.commandLine.appendSwitch('enable-unsafe-swiftshader');
    app.commandLine.appendSwitch('use-gl', 'angle');
    app.commandLine.appendSwitch('use-angle', 'swiftshader');
    app.commandLine.appendSwitch('ignore-gpu-blocklist');
  }
}

let win = null;
let tray = null;
let ignoring = null;
let cursorTimer = null;
let forceInteractive = false;

const savePath = () => path.join(app.getPath('userData'), 'pet-save.json');

function readSave() {
  try { return JSON.parse(fs.readFileSync(savePath(), 'utf8')); } catch { return null; }
}
function writeSave(data) {
  const p = savePath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, p);
  return true;
}

function setIgnore(ignore) {
  if (!win || win.isDestroyed()) return;
  if (forceInteractive) ignore = false;
  if (ignoring === ignore) return;
  ignoring = ignore;
  // forward:true keeps mousemove events flowing to the renderer on macOS/Windows while click-through.
  win.setIgnoreMouseEvents(ignore, { forward: true });
}

let cursorPollMs = 33;
function tickCursor() {
  if (!win || win.isDestroyed()) return;
  const p = screen.getCursorScreenPoint();
  const b = win.getBounds();
  win.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y });
}
function startCursorPoll(ms) {
  if (cursorTimer) { clearInterval(cursorTimer); cursorTimer = null; }
  cursorPollMs = ms;
  if (!ms) return; // hidden: no need to poll; the overlay is click-through
  cursorTimer = setInterval(tickCursor, ms);
}

function serializeDisplay(d, primaryId) {
  return {
    id: d.id,
    bounds: d.bounds,
    workArea: d.workArea,
    scaleFactor: d.scaleFactor,
    rotation: d.rotation,
    internal: !!d.internal,
    primary: d.id === primaryId,
  };
}

function displayMetrics() {
  const primary = screen.getPrimaryDisplay();
  const all = screen.getAllDisplays().map((d) => serializeDisplay(d, primary.id));
  const xs = all.map((d) => d.bounds.x);
  const ys = all.map((d) => d.bounds.y);
  const x2 = all.map((d) => d.bounds.x + d.bounds.width);
  const y2 = all.map((d) => d.bounds.y + d.bounds.height);
  const bounds = {
    x: Math.min(...xs), y: Math.min(...ys),
    width: Math.max(...x2) - Math.min(...xs),
    height: Math.max(...y2) - Math.min(...ys),
  };
  const cursor = screen.getCursorScreenPoint();
  const cursorDisplay = all.find((d) => {
    const b = d.bounds;
    return cursor.x >= b.x && cursor.y >= b.y && cursor.x < b.x + b.width && cursor.y < b.y + b.height;
  }) || all.find((d) => d.primary) || all[0];
  return { bounds, workArea: primary.workArea, displays: all, cursor, cursorDisplay, primaryId: primary.id };
}

function createWindow() {
  const metrics = displayMetrics();
  // Light desktop-pet pattern (Shimeji/Neko): a SMALL always-on-top window around the
  // character — never a fullscreen transparent Retina framebuffer. Demos keep a full
  // wallpaper window for recording. Renderer hops the overlay via set-overlay-bounds.
  const desk = metrics.bounds;
  const startW = DEMO ? desk.width : 400;
  const startH = DEMO ? desk.height : 400;
  const startX = DEMO ? desk.x : Math.round((metrics.workArea.x || desk.x) + ((metrics.workArea.width || desk.width) - startW) / 2);
  const startY = DEMO ? desk.y : Math.round((metrics.workArea.y || desk.y) + ((metrics.workArea.height || desk.height) * 0.62));
  win = new BrowserWindow({
    x: startX, y: startY, width: startW, height: startH,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    roundedCorners: false,
    show: false,
    title: 'AI Desktop Pet',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // Allow Chromium to throttle when possible; renderer still drives our own FPS bands.
      backgroundThrottling: !DEMO,
    },
  });
  // Float above everything, on every Space and over full-screen apps (macOS).
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: false });
  if (isMac) win.setFullScreenable(false);
  setIgnore(true);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  if (DEMO) win.webContents.on('console-message', (e) => console.log('[renderer]', e.message || e));
  win.once('ready-to-show', () => { win.showInactive ? win.showInactive() : win.show(); });

  startCursorPoll(DEMO ? 33 : 50);

  const fit = () => {
    if (!win || win.isDestroyed()) return;
    const m = displayMetrics();
    if (DEMO) {
      win.setBounds(m.bounds);
    }
    // Always push desktop metrics; window size is owned by set-overlay-bounds when not DEMO.
    win.webContents.send('bounds', {
      bounds: win.getBounds(),
      desktopBounds: m.bounds,
      workArea: m.workArea,
      displays: m.displays,
      cursorDisplay: m.cursorDisplay,
      primaryId: m.primaryId,
    });
  };
  screen.on('display-metrics-changed', fit);
  screen.on('display-added', fit);
  screen.on('display-removed', fit);
  win.on('closed', () => { win = null; clearInterval(cursorTimer); lastOverlay = null; });
}

function trayIcon() {
  const file = path.join(__dirname, '..', '..', 'build', isMac ? 'trayTemplate.png' : 'tray.png');
  let img = nativeImage.createFromPath(file);
  if (img.isEmpty()) img = nativeImage.createEmpty();
  if (isMac) img.setTemplateImage(true);
  return img;
}

function createTray() {
  try {
    tray = new Tray(trayIcon());
  } catch (e) { console.warn('tray failed', e); return; }
  tray.setToolTip('AI Desktop Pet');
  if (isMac) tray.setTitle('🐾');
  const send = (cmd) => () => win && win.webContents.send('command', cmd);
  const menu = Menu.buildFromTemplate([
    { label: 'Open Pet Panel', click: send('panel') },
    { label: 'Chat', click: send('tab:chat') },
    { label: 'Daily Cards', click: send('tab:cards') },
    { label: 'Bag & Gear', click: send('tab:bag') },
    { label: 'Duel', click: send('tab:duel') },
    { label: 'Daily Goals', click: send('tab:goals') },
    { type: 'separator' },
    { label: 'Call Pet Here', click: send('summon') },
    { label: 'Go Home', click: send('go-home') },
    { label: 'Set Home Here', click: send('set-home') },
    { label: 'Hide / Show Pet', click: send('toggle-hide') },
    { label: 'Calm mode', click: send('toggle-calm') },
    { label: 'Tuck away in fullscreen', click: send('toggle-tuck') },
    { label: 'Follow the cursor', click: send('toggle-follow') },
    { label: 'Settings', click: send('tab:settings') },
    { label: 'Open Save Folder', click: () => shell.openPath(app.getPath('userData')) },
    { type: 'separator' },
    { label: 'Quit', role: 'quit' },
  ]);
  tray.setContextMenu(menu);
  if (!isMac) tray.on('click', send('panel'));
}

// ---------- IPC ----------
ipcMain.on('set-ignore', (_e, ignore) => setIgnore(!!ignore));
ipcMain.on('set-power-mode', (_e, mode) => {
  // Match light desktop pets: poll less when idle; stop when hidden.
  const ms = mode === 'hidden' ? 0
    : mode === 'slow' ? 120
    : mode === 'idle' ? 100
    : 50; // active / legacy "normal"
  if (ms !== cursorPollMs) startCursorPoll(ms);
  if (mode === 'hidden') setIgnore(true);
});

ipcMain.on('force-interactive', (_e, on) => { forceInteractive = !!on; if (on) setIgnore(false); });

// Tight pet-sized overlay (Shimeji-style). Renderer sends screen bounds around the pet.
let lastOverlay = null;
ipcMain.on('set-overlay-bounds', (_e, b) => {
  if (!win || win.isDestroyed() || !b) return;
  if (DEMO) return; // demos keep a full wallpaper window
  const next = {
    x: Math.round(b.x), y: Math.round(b.y),
    width: Math.max(200, Math.round(b.width)),
    height: Math.max(200, Math.round(b.height)),
  };
  const cur = win.getBounds();
  if (lastOverlay
    && Math.abs(cur.x - next.x) < 2 && Math.abs(cur.y - next.y) < 2
    && Math.abs(cur.width - next.width) < 2 && Math.abs(cur.height - next.height) < 2) {
    return;
  }
  lastOverlay = next;
  win.setBounds(next, false);
  // Tell renderer the new window + full desktop metrics (brain uses desktop space).
  const m = displayMetrics();
  win.webContents.send('bounds', {
    bounds: win.getBounds(),
    desktopBounds: m.bounds,
    workArea: m.workArea,
    displays: m.displays,
    cursorDisplay: m.cursorDisplay,
    primaryId: m.primaryId,
  });
});
ipcMain.handle('load-save', () => readSave());
ipcMain.handle('write-save', (_e, data) => writeSave(data));
function lanUrls(port) {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) {
      if ((n.family === 'IPv4' || n.family === 4) && !n.internal) out.push(`ws://${n.address}:${port}`);
    }
  }
  return out;
}

let hosted = null; // { wss, port, urls }

ipcMain.handle('get-info', () => {
  const m = displayMetrics();
  const focus = readFocusState();
  return {
    platform: process.platform,
    demo: DEMO,
    version: app.getVersion(),
    envLlm: !!(process.env.OPENAI_API_KEY || process.env.PET_LLM_API_KEY),
    bounds: win ? win.getBounds() : m.bounds,
    desktopBounds: m.bounds,
    workArea: m.workArea,
    displays: m.displays,
    cursorDisplay: m.cursorDisplay,
    primaryId: m.primaryId,
    focusActive: !!focus.focusActive,
    focusSource: focus.source,
    lanUrls: lanUrls(hosted ? hosted.port : 8787),
    hostedServer: hosted ? { port: hosted.port, urls: hosted.urls } : null,
  };
});

ipcMain.handle('host-server', async (_e, opts) => {
  if (hosted) return { ok: true, port: hosted.port, urls: hosted.urls, already: true };
  const want = (opts && opts.port) || 8787;
  try {
    const serverPath = path.join(app.getAppPath(), 'server', 'duel-server.mjs');
    const { startDuelServer, lanAddresses } = await import(pathToFileURL(serverPath).href);
    const wss = await startDuelServer({ port: want, host: '0.0.0.0', log: (...a) => console.log('[duel-server]', ...a) });
    const portNow = wss.address().port;
    const urls = lanAddresses(portNow);
    hosted = { wss, port: portNow, urls };
    return { ok: true, port: portNow, urls };
  } catch (err) {
    return { ok: false, error: String(err && err.message || err) };
  }
});

ipcMain.handle('stop-server', async () => {
  if (!hosted) return { ok: true };
  await new Promise((r) => hosted.wss.close(() => r()));
  hosted = null;
  return { ok: true };
});
ipcMain.on('focus-window', () => {
  if (!win) return;
  if (isMac) app.focus({ steal: true }); // accessory (menu-bar) apps must activate to receive keyboard input
  win.focus();
});
function readFocusState() {
  if (process.env.PET_FAKE_FOCUS === '1' || process.env.PET_FAKE_FOCUS === 'true') {
    return { focusActive: true, source: 'fake' };
  }
  if (!isMac) return { focusActive: false, source: 'n/a' };
  try {
    const assertions = path.join(os.homedir(), 'Library', 'DoNotDisturb', 'DB', 'Assertions.json');
    if (fs.existsSync(assertions)) {
      const j = JSON.parse(fs.readFileSync(assertions, 'utf8'));
      const data = j.data || j;
      // Any store with a non-empty assertion list means Focus is asserted.
      const store = data && (data[0] || data);
      const list = store && (store.storeAssertionRecords || store.assertions || store.appAssertions);
      if (Array.isArray(list) && list.length > 0) return { focusActive: true, source: 'assertions' };
      if (store && typeof store === 'object') {
        for (const v of Object.values(store)) {
          if (Array.isArray(v) && v.length) return { focusActive: true, source: 'assertions' };
        }
      }
    }
  } catch {}
  try {
    const { execFileSync } = require('child_process');
    const out = execFileSync('defaults', ['-currentHost', 'read', 'com.apple.notificationcenterui', 'doNotDisturb'], { timeout: 800, encoding: 'utf8' });
    if (String(out).trim() === '1') return { focusActive: true, source: 'defaults' };
  } catch {}
  return { focusActive: false, source: 'unknown' };
}

ipcMain.handle('get-focus-state', () => readFocusState());

ipcMain.on('notify', (_e, payload = {}) => {
  const { title, body, silent, kind } = payload;
  try {
    const focus = readFocusState();
    const isAlert = kind === 'timer' || kind === 'reminder';
    if (focus.focusActive && isAlert) return; // do not break Focus
    const quiet = silent || isAlert;
    if (Notification.isSupported()) new Notification({ title, body, silent: !!quiet }).show();
  } catch {}
});
ipcMain.on('quit', () => app.quit());

// OpenAI-compatible chat completion proxy (keeps the key out of the renderer's network stack).
ipcMain.handle('llm-chat', async (_e, { messages, settings }) => {
  const key = (settings && settings.apiKey) || process.env.PET_LLM_API_KEY || process.env.OPENAI_API_KEY;
  if (!key) return { error: 'no-key' };
  const base = ((settings && settings.baseUrl) || process.env.PET_LLM_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = (settings && settings.model) || process.env.PET_LLM_MODEL || 'gpt-4o-mini';
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, max_tokens: 220, temperature: 0.9 }),
      signal: ctrl.signal,
    });
    if (!res.ok) return { error: `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}` };
    const j = await res.json();
    return { text: j.choices?.[0]?.message?.content?.trim() || '' };
  } catch (err) {
    return { error: String(err && err.message || err) };
  } finally { clearTimeout(t); }
});

// Screenshot helper for automated testing.
ipcMain.handle('capture', async (_e, name) => {
  const dir = process.env.PET_SHOT_DIR || path.join(app.getPath('userData'), 'shots');
  fs.mkdirSync(dir, { recursive: true });
  const img = await win.webContents.capturePage();
  const file = path.join(dir, `${name}.png`);
  fs.writeFileSync(file, img.toPNG());
  return file;
});


// ---------- desktop surfaces (menu bar, dock, optional other windows) ----------
const surfacesLib = import(pathToFileURL(path.join(__dirname, '..', 'renderer', 'surfaces.mjs')).href);

async function chromeSurfaces() {
  const { buildChromeSurfaces } = await surfacesLib;
  const primary = screen.getPrimaryDisplay();
  const out = [];
  for (const d of screen.getAllDisplays()) {
    const part = buildChromeSurfaces({
      bounds: d.bounds,
      workArea: d.workArea,
      isMac,
      internal: d.internal,
    });
    for (const s of part) {
      // Prefix ids so two menu bars don't collide.
      const tag = String(d.id);
      out.push({ ...s, id: `${s.id}-${tag}`, displayId: d.id, primary: d.id === primary.id });
    }
  }
  return out;
}

const AX_SCRIPT = `
tell application "System Events"
  set out to ""
  repeat with proc in (application processes whose background only is false)
    try
      if visible of proc is true then
        set pname to name of proc as text
        if pname is not "AI Desktop Pet" and pname is not "Electron" then
          repeat with w in windows of proc
            try
              set {x, y} to position of w
              set {ww, hh} to size of w
              if ww > 120 and hh > 80 then
                set out to out & x & tab & y & tab & ww & tab & hh & tab & pname & linefeed
              end if
            end try
          end repeat
        end if
      end if
    end try
  end repeat
  return out
end tell
`;

let axAccess = isMac ? 'unknown' : 'n/a';

function parseAxWindows(text) {
  const windows = [];
  for (const line of String(text || '').split(/\n/)) {
    const parts = line.split('\t');
    if (parts.length < 5) continue;
    const [x, y, w, h, ...app] = parts;
    const ww = parseFloat(w), hh = parseFloat(h);
    if (!ww || !hh) continue;
    windows.push({
      id: `win-${app.join(' ')}-${Math.round(+x)}-${Math.round(+y)}`,
      x: parseFloat(x), y: parseFloat(y), w: ww, h: hh,
      titleH: 28, /* standard macOS title bar; measured in demo, estimated here */ app: app.join(' '),
    });
  }
  return windows;
}

function queryAxWindows() {
  const { execFile } = require('child_process');
  return new Promise((resolve) => {
    if (!isMac) return resolve({ access: 'n/a', windows: [] });
    execFile('osascript', ['-e', AX_SCRIPT], { timeout: 2500 }, (err, stdout) => {
      if (err) {
        axAccess = 'denied';
        return resolve({ access: 'denied', windows: [] });
      }
      axAccess = 'ok';
      resolve({ access: 'ok', windows: parseAxWindows(stdout) });
    });
  });
}

ipcMain.handle('desktop-surfaces', async () => {
  const surfaces = await chromeSurfaces();
  if (!isMac) return { surfaces, windows: [], access: 'n/a', immersive: false };
  if (axAccess === 'denied') return { surfaces, windows: [], access: 'denied', immersive: false };
  const ax = await queryAxWindows();
  const { isImmersiveRect } = await surfacesLib;
  const displays = screen.getAllDisplays();
  const immersive = (ax.windows || []).some((w) => displays.some((d) => isImmersiveRect(w, d.bounds)));
  return { surfaces, windows: ax.windows, access: ax.access, immersive };
});

ipcMain.handle('request-window-access', async () => {
  if (!isMac) return { access: 'n/a' };
  axAccess = 'unknown';
  const ax = await queryAxWindows();
  if (ax.access !== 'ok') {
    // Open the Accessibility pane so the user can grant permission. We never
    // move or throw other windows; this is read-only sitting/riding.
    try {
      const { execFile } = require('child_process');
      execFile('open', ['x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility'], () => {});
    } catch {}
  }
  return { access: ax.access };
});

const gotLock = DEMO ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => win && win.webContents.send('command', 'panel'));
  app.whenReady().then(() => {
    if (isMac && app.dock && !DEMO) app.dock.hide(); // accessory app: lives in the menu bar, floats over full-screen apps
    createWindow();
    createTray();
  });
  app.on('window-all-closed', () => app.quit());
}
