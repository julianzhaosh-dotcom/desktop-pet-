// Automated screenshot scenario used for testing (PET_DEMO=shots). Not used in normal play.
import { App, say } from './app.mjs';
import { unlockSound, applySoundSettings, playSfx, playChirp } from './sound.mjs';
import { openPanel, openTab, closePanel, handleChat, equip } from './ui.mjs';
import { startLocalDuel, stopDuel } from './duel.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const params = new URLSearchParams(location.search);

export async function runDemo(mode) {
  const species = (mode.split(':')[1]) || 'mochi';
  const shot = async (name) => { await wait(120); const f = await App.api.capture(`${species}-${name}`); console.log('captured', f); };
  try {
    await wait(2500);
    if (App._pickerSelect) {
      App._pickerSelect(species);
      await wait(900);
      await shot('01-picker');
      await App._pickerFinish();
    }
    await wait(2500);
    const b = App.brain;
    b.x = window.innerWidth * 0.62; b.y = window.innerHeight * 0.78; b.set('idle', 30); b.restYaw = 0.35;
    say(`Hi! I'm ${App.save.pet.name}! Right-click me for the menu 💕`, 6000);
    await wait(1200);
    await shot('02-desktop');
    b.set('walk', 30, { target: { x: b.x - 400, y: b.y } });
    await wait(900);
    await shot('03-walk');
    b.set('sleep', 60);
    await wait(2600);
    await shot('04-sleep');
    b.set('sit', 60);
    await wait(800);
    openPanel('chat');
    await handleChat('Hi!');
    await wait(900);
    await handleChat('remind me in 10 minutes to stretch');
    await wait(500);
    await handleChat('what is 12*7');
    await wait(1200);
    await shot('05-chat');
    openTab('cards');
    await wait(400);
    document.querySelector('#drawBtn').click();
    await wait(1400);
    await shot('06-cards');
    // gear showcase
    const gearSets = {
      mochi: ['iron_helm', 'steel_sword', 'knight_shield', 'red_cape', 'bell_collar'],
      lumi: ['wizard_hat', 'moon_staff', 'oak_shield', 'night_cape', 'cool_shades'],
      bamboo: ['royal_crown', 'dragon_blade', 'aegis', 'fairy_wings', 'clover_charm'],
    }[species];
    for (const id of gearSets) { App.save.inventory[id] = 1; equip(id, true); }
    openTab('bag');
    await wait(1500);
    await shot('07-bag');
    closePanel();
    b.set('idle', 60); b.restYaw = 0.5; b.x = window.innerWidth * 0.5; b.y = window.innerHeight * 0.75;
    App.save.settings.size = 'large';
    const { spawnPet } = await import('./app.mjs');
    spawnPet();
    await wait(1500);
    await shot('08-gear');
    b.restYaw = -0.6; b.set('sit', 60);
    await wait(1200);
    await shot('09-gear-sit');
    App.save.pet.level = 6;
    startLocalDuel('even', 4242);
    await wait(5200);
    await shot('10-duel');
    await wait(1600);
    await shot('11-duel2');
    App._duelState.skipped = true;
    await wait(2200);
    await shot('12-duel-end');
    stopDuel();
    await wait(500);
    console.log('DEMO_DONE');
  } catch (e) {
    console.error('DEMO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}

// Interaction self-test (PET_DEMO=interact): synthetic mouse events through the real handlers.
export async function runInteract() {
  const out = [];
  const ok = (name, cond) => { out.push(`${cond ? 'PASS' : 'FAIL'} ${name}`); };
  await wait(2500);
  if (App._pickerSelect) { App._pickerSelect('bamboo'); await App._pickerFinish(); }
  await wait(1500);
  const b = App.brain; b.set('idle', 60); b.x = 700; b.y = 700;
  await wait(300);
  const canvas = document.getElementById('stage');
  const ev = (type, x, y, extra = {}) => (type === 'mousedown' || type === 'dblclick' ? canvas : window).dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, ...extra }));
  const px = 700, py = 700 - App.scale * 1.2;
  ev('mousemove', 100, 100);
  await wait(50);
  ok('click-through when cursor is away from the pet', document.body.style.cursor === '');
  ev('mousemove', px, py);
  ok('hover over pet detected', document.body.style.cursor === 'grab');
  const happy0 = App.save.pet.stats.happy;
  ev('mousedown', px, py); ev('mouseup', px, py);
  await wait(100);
  ok('click makes the pet happy', b.state === 'happy');
  ok('click raises happiness', App.save.pet.stats.happy >= happy0);
  await wait(1600);
  ev('mousedown', px, py); ev('mousemove', px + 50, py); ev('mousemove', px + 300, py - 100);
  ok('dragging state', b.state === 'dragged' && App.dragging);
  ev('mouseup', px + 300, py - 100);
  ok('drag moved the pet', Math.abs(b.x - 1000) < 5);
  ok('falls after drop', b.state === 'falling');
  await wait(1200);
  ok('lands after falling', b.state !== 'falling');
  b.set('idle', 60);
  await wait(200);
  const sx = b.x, sy = b.y - App.scale * 1.2;
  window.dispatchEvent(new MouseEvent('contextmenu', { clientX: sx, clientY: sy, bubbles: true, cancelable: true }));
  await wait(200);
  const pm = document.getElementById('petMenu');
  ok('right-click opens the pet give menu', pm && !pm.classList.contains('hidden'));
  const bagBtn = pm && pm.querySelector('[data-pm-bag]');
  if (bagBtn) bagBtn.click();
  await wait(200);
  ok('pet menu Bag opens the panel', !document.getElementById('panel').classList.contains('hidden'));
  ok('pet calms down while panel open', b.paused);
  const { closePanel: cp, handleChat: hc } = await import('./ui.mjs');
  const xp0 = App.save.pet.xp + App.save.pet.level * 1000;
  await hc('todo water the plants');
  ok('todo added via chat', App.save.todos.some((t) => t.text === 'water the plants'));
  await hc('remind me in 2 seconds to drink water');
  ok('reminder scheduled', App.save.reminders.length === 1);
  await wait(2600);
  ok('reminder fired', App.save.reminders.length === 0);
  ok('helper tasks give XP', App.save.pet.xp + App.save.pet.level * 1000 > xp0);
  cp();
  // rubbing = petting
  b.set('idle', 60); await wait(100);
  for (let i = 0; i < 16; i++) ev('mousemove', b.x + (i % 2 ? 40 : -40), b.y - App.scale * 1.2);
  ok('rubbing the pet = petting', b.state === 'nuzzle');
  // feeding
  const h0 = App.save.pet.stats.hunger;
  const { feed } = await import('./app.mjs');
  App.save.pet.stats.hunger = 40;
  feed('kibble');
  ok('feeding raises hunger stat', App.save.pet.stats.hunger > 40);
  ok('daily quests are created', !!(App.save.quests && App.save.quests.items && App.save.quests.items.length >= 5));
  ok('petting counts toward the daily pet quest', (App.save.quests.items.find((i) => i.id === 'pet3') || {}).progress >= 1);
  await App.api.writeSave(App.save);
  const reloaded = await App.api.loadSave();
  ok('save round-trips to JSON on disk', reloaded.pet.species === 'bamboo' && reloaded.todos.length === App.save.todos.length);
  console.log('INTERACT_RESULTS\n' + out.join('\n'));
  setTimeout(() => App.api.quit(), 300);
}

// Online duel E2E (PET_DEMO=online:<species>:<url>): two real app instances matchmake on the duel server.
export async function runOnline(mode) {
  const [, species, ...rest] = mode.split(':');
  const url = rest.join(':') || 'ws://127.0.0.1:8787';
  await wait(2500);
  if (App._pickerSelect) { App._pickerSelect(species); await App._pickerFinish(); }
  await wait(1000);
  App.save.pet.level = 7;
  const { onlineDuel } = await import('./duel.mjs');
  onlineDuel.find(url, (st, text) => console.log('ONLINE_STATUS', st, text));
  while (!App._lastOnlineMatch) await wait(100);
  const m = App._lastOnlineMatch;
  // wait for synchronized start then grab a frame mid-fight
  while (Date.now() < m.startAt + 200) await wait(20);
  console.log('ONLINE_PLAYBACK_STARTED', JSON.stringify({ matchId: m.matchId, seed: m.seed, you: m.you, winner: m.winner, events: App._duelState && document.querySelector('#dlog')?.textContent, localStart: Date.now() }));
  await wait(3500);
  await App.api.capture(`online-${species}-duel`);
  while (!App._duelBanner) await wait(200);
  await wait(500);
  await App.api.capture(`online-${species}-end`);
  console.log('ONLINE_DONE', JSON.stringify({ coins: App.save.coins, record: App.save.duelRecord }));
  setTimeout(() => App.api.quit(), 300);
}

// App icon generator (PET_DEMO=icon): prints a PNG data URL of a pet portrait.
export async function runIcon() {
  const THREE = await import('../../node_modules/three/build/three.module.js');
  const { buildPet } = await import('./petModel.mjs');
  const N = 1024;
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(N, N, false); r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0, 0);
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0xffe0d0, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(-2, 3, 4); sc.add(dl);
  const m = buildPet('mochi', {}); sc.add(m.root);
  const pose = { legAmp: 0, legSpeed: 0, bob: 0, sit: 1, lie: 0, headTilt: 0.12, headPitch: 0, headYaw: 0, earPerk: 0.5, tailSpeed: 2, tailAmp: 0.3, eyeOpen: 1, happy: 0, mouth: 1, squash: 0, jump: 0, dangle: 0, weaponSwing: 0, lean: 0, breathe: 0 };
  for (let i = 0; i < 60; i++) m.update(pose, 0.05, 1);
  m.blink = 0; m.nextBlink = 99; m.update(pose, 0.001, 1);
  const cam = new THREE.PerspectiveCamera(27, 1, 0.1, 100); cam.position.set(0, 1.85, 8.6); cam.lookAt(0, 1.42, 0);
  r.render(sc, cam);
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const rr = 220, pad = 80;
  g.beginPath(); g.roundRect(pad, pad, N - pad * 2, N - pad * 2, rr); g.closePath();
  const grd = g.createLinearGradient(0, pad, 0, N - pad); grd.addColorStop(0, '#ffd9ec'); grd.addColorStop(1, '#ffb38a');
  g.fillStyle = grd; g.fill();
  g.save(); g.clip(); g.drawImage(r.domElement, 0, 0); g.restore();
  console.log('ICON_DATA ' + c.toDataURL('image/png'));
  setTimeout(() => App.api.quit(), 200);
}

// Visual QA for the playable loop (PET_DEMO=v5): onboarding, goals, duel flow, desktop pet.
export async function runV5() {
  const shot = async (name) => { await wait(150); const f = await App.api.capture(name); console.log('captured', f); };
  try {
    await wait(2500);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(800);
      await App._pickerFinish();
    }
    await wait(2200);
    const b = App.brain;
    b.x = window.innerWidth * 0.62; b.y = window.innerHeight * 0.78; b.set('idle', 60); b.restYaw = 0.35;
    await wait(800);
    await shot('v5-onboarding');
    // walk through the first two tips so the desktop shot still feels alive
    const canvas = document.getElementById('stage');
    const ev = (type, x, y) => (type === 'mousedown' || type === 'dblclick' ? canvas : window).dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0 }));
    const px = b.x, py = b.y - App.scale * 1.2;
    ev('mousedown', px, py); ev('mouseup', px, py);
    await wait(600);
    for (let i = 0; i < 16; i++) ev('mousemove', b.x + (i % 2 ? 40 : -40), b.y - App.scale * 1.2);
    await wait(800);
    b.set('idle', 60); b.restYaw = 0.35;
    say(`Hi! I'm ${App.save.pet.name}! Let's play 💕`, 5000);
    await wait(500);
    await shot('v5-desktop');
    const { openPanel, closePanel, openTab } = await import('./ui.mjs');
    openPanel('goals');
    await wait(700);
    await shot('v5-quests');
    closePanel();
    await wait(300);
    App.save.pet.level = 6;
    const { startLocalDuel, stopDuel } = await import('./duel.mjs');
    startLocalDuel('even', 4242);
    await wait(5200);
    await shot('v5-duel');
    if (App._duelState) App._duelState.skipped = true;
    await wait(2200);
    await shot('v5-duel-end');
    stopDuel();
    console.log('V5_DONE');
  } catch (e) {
    console.error('V5_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// Screen-capture walkthrough (PET_DEMO=video): a paced first-run session for recording.
function demoCaption(text) {
  let el = document.getElementById('demoCaption');
  if (!el) {
    el = document.createElement('div');
    el.id = 'demoCaption';
    el.className = 'demo-caption';
    document.body.appendChild(el);
  }
  if (!text) { el.classList.remove('on'); return; }
  el.textContent = text;
  el.classList.add('on');
}

export async function runVideo() {
  const mark = (name) => console.log('VIDEO_MARK', name, Date.now());
  try {
    unlockSound();
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    console.log('VIDEO_BOOT');
    await wait(2200);
    console.log('VIDEO_READY');
    mark('picker');
    demoCaption('Choose your pet');
    await wait(4000);
    if (App._pickerSelect) {
      App._pickerSelect('lumi');
      await wait(1600);
      App._pickerSelect('bamboo');
      await wait(1600);
      App._pickerSelect('mochi');
      await wait(1700);
      demoCaption('');
      await App._pickerFinish();
    }
    await wait(600);
    const b = App.brain;
    b.x = window.innerWidth * 0.62;
    b.y = window.innerHeight * 0.75;
    b.restYaw = 0.35;
    if (App.save && App.save.settings) {
      App.save.settings.sound = true;
      App.save.settings.volume = 0.95;
      App.save.settings.music = false;
      applySoundSettings(App.save.settings);
    }
    unlockSound();
    mark('desktop');
    demoCaption('A pet on your desktop');
    await wait(3200);
    const canvas = document.getElementById('stage');
    const ev = (type, x, y) => (type === 'mousedown' || type === 'dblclick' ? canvas : window).dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0 }));
    const px = b.x, py = b.y - App.scale * 1.2;
    mark('boop');
    ev('mousedown', px, py); ev('mouseup', px, py);
    await wait(2000);
    demoCaption('');
    mark('wander');
    b.set('walk', 30, { target: { x: Math.max(220, b.x - 280), y: b.y } });
    await wait(2400);
    b.set('jump', 1.2);
    await wait(1500);
    b.set('idle', 60);
    b.restYaw = 0.35;
    await wait(500);

    // Hide the coach so tips don't cover the panel, and sit the pet to the left
    // with a taller panel so Today's goals and the card stage fully fit on 1280x800.
    if (App.save && App.save.tutorial) {
      App.save.tutorial.skipped = true;
      App.save.tutorial.completed = true;
    }
    const coach = document.getElementById('coach');
    if (coach) { coach.classList.add('hidden'); coach.innerHTML = ''; }
    b.x = Math.round(window.innerWidth * 0.32);
    b.y = Math.round(window.innerHeight * 0.78);
    b.set('sit', 60);
    b.restYaw = 0.25;
    await wait(300);

    mark('goals');
    demoCaption("Today's goals");
    openPanel('goals');
    const panel = document.getElementById('panel');
    if (panel) {
      panel.style.height = '650px';
      panel.style.top = '18px';
      const left = Math.min(window.innerWidth - 416, Math.max(b.x + App.scale * 1.8, window.innerWidth - 520));
      panel.style.left = `${left}px`;
    }
    await wait(4000);

    mark('cards');
    demoCaption('Daily cards');
    openTab('cards');
    await wait(1100);
    document.querySelector('#drawBtn')?.click();
    await wait(3400);

    mark('bag');
    demoCaption('');
    openTab('bag');
    await wait(900);
    document.querySelector('[data-item="kibble"]')?.click();
    await wait(800);
    document.querySelector('#feedBtn')?.click();
    await wait(1700);
    document.querySelector('[data-item="twig_sword"]')?.click();
    await wait(700);
    document.querySelector('#eqBtn')?.click();
    await wait(900);
    document.querySelector('[data-item="pot_lid"]')?.click();
    await wait(600);
    document.querySelector('#eqBtn')?.click();
    await wait(1000);

    closePanel();
    await wait(500);
    App.save.pet.level = 5;
    equip('twig_sword', true);
    equip('pot_lid', true);

    mark('duel');
    demoCaption('');
    startLocalDuel('easy', 129);
    const until = Date.now() + 20000;
    while (!App._duelBanner && Date.now() < until) await wait(200);
    mark('reward');
    demoCaption('');
    await wait(5200);
    await wait(400);
    console.log('VIDEO_DONE');
  } catch (e) {
    console.error('VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

// Screen-capture walkthrough (PET_DEMO=chat): paced Chat / helper-task / AI-brain settings clip.
async function typeIntoChat(text, charMs = 80) {
  const input = document.querySelector('#chatInput');
  if (!input) throw new Error('chat input missing');
  input.focus();
  input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  for (const ch of text) {
    input.value += ch;
    try { input.setSelectionRange(input.value.length, input.value.length); } catch {}
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(charMs);
  }
  await wait(420);
  const sentAt = Date.now();
  document.querySelector('#sendBtn')?.click();
  const until = Date.now() + 2500;
  while (Date.now() < until) {
    const last = App.save.chatLog[App.save.chatLog.length - 1];
    if (last && last.from === 'pet' && last.t >= sentAt - 20) break;
    await wait(40);
  }
  const msgs = document.querySelector('#msgs');
  if (msgs) msgs.scrollTop = msgs.scrollHeight;
}

function placeChatPanel() {
  const panel = document.getElementById('panel');
  const b = App.brain;
  if (!panel || !b) return;
  // Tall enough for the input and a readable log, but short enough that
  // the bottom caption (if any) and the pet stay clear of the panel edge.
  panel.style.height = '640px';
  panel.style.top = '16px';
  const left = Math.min(window.innerWidth - 416, Math.max(b.x + App.scale * 1.8, window.innerWidth - 520));
  panel.style.left = `${left}px`;
}

export async function runChatVideo() {
  const mark = (name) => console.log('CHAT_MARK', name, Date.now());
  try {
    unlockSound();
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    console.log('CHAT_BOOT');
    await wait(2000);
    console.log('CHAT_READY');
    mark('picker');
    demoCaption('Choose your pet');
    await wait(2200);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(900);
      demoCaption('');
      await App._pickerFinish();
    }
    await wait(500);
    const b = App.brain;
    b.x = Math.round(window.innerWidth * 0.32);
    b.y = Math.round(window.innerHeight * 0.78);
    b.restYaw = 0.25;
    b.set('idle', 60);
    if (App.save && App.save.settings) {
      App.save.settings.sound = true;
      App.save.settings.volume = 0.95;
      App.save.settings.music = false;
      applySoundSettings(App.save.settings);
    }
    unlockSound();
    mark('desktop');
    demoCaption('A pet on your desktop');
    await wait(2600);

    // Hide first-run coach/tips so they don't cover the chat panel.
    if (App.save && App.save.tutorial) {
      App.save.tutorial.skipped = true;
      App.save.tutorial.completed = true;
    }
    const coach = document.getElementById('coach');
    if (coach) { coach.classList.add('hidden'); coach.innerHTML = ''; }
    b.set('sit', 60);
    b.restYaw = 0.25;
    demoCaption('');
    await wait(350);

    mark('chat');
    openPanel('chat');
    placeChatPanel();
    await wait(1100);

    mark('hi');
    await typeIntoChat('Hi!');
    await wait(2800);

    mark('love');
    await typeIntoChat('I love you');
    await wait(3000);

    mark('remind');
    await typeIntoChat('remind me in 10 minutes to stretch');
    await wait(3400);

    mark('math');
    await typeIntoChat('what is 12*7');
    await wait(2800);

    mark('todo');
    await typeIntoChat('todo water the plants');
    await wait(3000);

    mark('tasks');
    demoCaption('Tasks from chat');
    openTab('tasks');
    placeChatPanel();
    await wait(4500);

    mark('settings');
    demoCaption('AI brain (optional)');
    openTab('settings');
    placeChatPanel();
    await wait(700);
    const pbEl = document.getElementById('pb');
    const ai = [...(pbEl?.querySelectorAll('.section') || [])].find((el) => /AI brain/i.test(el.textContent));
    if (ai && pbEl) {
      const aiRect = ai.getBoundingClientRect();
      const pbRect = pbEl.getBoundingClientRect();
      pbEl.scrollTop += (aiRect.top - pbRect.top) - 8;
    }
    await wait(6500);

    demoCaption('');
    await wait(400);
    console.log('CHAT_VIDEO_DONE');
  } catch (e) {
    console.error('CHAT_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

// Screen-capture walkthrough (PET_DEMO=actions|react): paced body + face reactions.
function hideCoach() {
  if (App.save && App.save.tutorial) {
    App.save.tutorial.skipped = true;
    App.save.tutorial.completed = true;
  }
  const coach = document.getElementById('coach');
  if (coach) { coach.classList.add('hidden'); coach.innerHTML = ''; }
  const toasts = document.getElementById('toasts');
  if (toasts) toasts.style.display = 'none';
}

function placePet(fracX = 0.48, fracY = 0.76) {
  const b = App.brain;
  if (!b) return;
  b.perch = null;
  b.x = Math.round(window.innerWidth * fracX);
  b.y = Math.round(window.innerHeight * fracY);
  b.restYaw = 0.2;
  b.yaw = 0.2;
  b.clampPos();
}

export async function runActionsVideo() {
  const mark = (name) => console.log('ACTIONS_MARK', name, Date.now());
  try {
    unlockSound();
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    console.log('ACTIONS_BOOT');
    await wait(1800);
    mark('picker');
    demoCaption('Choose your pet');
    await wait(500);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(1000);
      demoCaption('');
      await App._pickerFinish();
    }
    await wait(400);
    hideCoach();
    if (App.save && App.save.settings) {
      App.save.settings.sound = true;
      App.save.settings.volume = 0.95;
      App.save.settings.music = false;
      App.save.settings.size = 'large';
      applySoundSettings(App.save.settings);
    }
    const { spawnPet } = await import('./app.mjs');
    spawnPet();
    hideCoach();
    const b = App.brain;
    placePet(0.48);
    b.set('idle', 60);
    b.restYaw = 0.2; b.yaw = 0.2;
    unlockSound();
    mark('idle');
    demoCaption('A living desktop pet');
    await wait(2400);

    demoCaption('A boop');
    const canvas = document.getElementById('stage');
    const ev = (type, x, y) => (type === 'mousedown' || type === 'dblclick' ? canvas : window).dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0 }));
    mark('boop');
    ev('mousedown', b.x, b.y - App.scale * 1.2); ev('mouseup', b.x, b.y - App.scale * 1.2);
    await wait(2800);

    placePet(0.34);
    b.set('sit', 10);
    b.restYaw = 0.2; b.yaw = 0.2;
    hideCoach();
    demoCaption('');
    openPanel('chat');
    placeChatPanel();
    await wait(700);

    mark('love');
    demoCaption('I love you');
    await typeIntoChat('I love you');
    await wait(3600);

    mark('question');
    demoCaption('A curious tilt');
    await typeIntoChat('why is the sky blue?');
    await wait(3400);

    mark('nod');
    demoCaption('A little nod');
    await typeIntoChat('remind me in 10 minutes to stretch');
    await wait(3600);

    closePanel();
    hideCoach();
    placePet(0.48);
    await wait(400);

    mark('play');
    demoCaption('Playtime');
    await handleChat("let's play fetch");
    await wait(5000);

    mark('walk');
    demoCaption('Tromp around');
    const mid = window.innerWidth * 0.5;
    const toX = b.x < mid ? Math.min(window.innerWidth * 0.72, b.x + 400) : Math.max(window.innerWidth * 0.28, b.x - 400);
    b.set('walk', 8, { target: { x: toX, y: b.y } });
    await wait(3400);

    placePet(0.50);
    b.restYaw = 0.18; b.yaw = 0.18;
    mark('sleep');
    demoCaption('Nap time');
    await handleChat('time for a nap');
    await wait(5200);

    mark('stretch');
    demoCaption('A big stretch');
    ev('mousedown', b.x, b.y - App.scale * 1.0); ev('mouseup', b.x, b.y - App.scale * 1.0);
    await wait(3200);

    demoCaption('');
    await wait(400);
    console.log('ACTIONS_VIDEO_DONE');
  } catch (e) {
    console.error('ACTIONS_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

// Still QA for all three species (PET_DEMO=actionshots).
export async function runActionShots() {
  const shot = async (name) => {
    await wait(80);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    await wait(1800);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(400);
      await App._pickerFinish();
    }
    await wait(600);
    hideCoach();
    if (App.save && App.save.settings) {
      App.save.settings.size = 'large';
      App.save.settings.sound = false;
    }
    const { spawnPet } = await import('./app.mjs');
    const { SPECIES } = await import('../shared/pets.mjs');
    const poses = [
      ['idle', 900],
      ['happy', 1100],
      ['nuzzle', 1600],
      ['nod', 900],
      ['tilt', 1100],
      ['stretch', 1400],
      ['look', 1200],
      ['sad', 1100],
      ['lie', 1200],
      ['sleep', 1800],
      ['play', 1400],
      ['walk', 1200],
    ];
    for (const species of ['mochi', 'lumi', 'bamboo']) {
      App.save.pet.species = species;
      App.save.pet.name = SPECIES[species].name;
      App.save.equipped = {};
      spawnPet();
      hideCoach();
      const b = App.brain;
      placePet(0.52, 0.74);
      b.paused = true;
      for (const [pose, ms] of poses) {
        if (pose === 'walk' || pose === 'play') {
          b.set(pose, 20, { target: { x: Math.max(200, b.x - 280), y: b.y } });
        } else {
          b.set(pose, 30);
        }
        b.restYaw = 0.22; b.yaw = 0.22;
        await wait(ms);
        const bubble = document.getElementById('bubble');
        if (bubble) { bubble.classList.add('hidden'); bubble.textContent = ''; }
        const cap = document.getElementById('demoCaption');
        if (cap) cap.classList.remove('on');
        hideCoach();
        await shot(`qa-${species}-${pose}`);
        placePet(0.52, 0.74);
      }
    }
    console.log('ACTION_SHOTS_DONE');
  } catch (e) {
    console.error('ACTION_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}

// ---------------------------------------------------------------------------
// Screen-capture walkthrough (PET_DEMO=desktop): new desktop manners.
// Do not change the timing of runVideo / runChatVideo / runActionsVideo.
// ---------------------------------------------------------------------------
function ensureDemoCursor() {
  let el = document.getElementById('demoCursor');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'demoCursor';
  el.innerHTML = `<svg width="18" height="22" viewBox="0 0 18 22" xmlns="http://www.w3.org/2000/svg">
    <path d="M1 1 L1 17 L5.2 13.6 L8.2 21 L11.2 19.6 L8.1 12.4 L14 12.4 Z"
      fill="#fff" stroke="#111" stroke-width="1.2" stroke-linejoin="round"/>
  </svg>`;
  document.body.appendChild(el);
  return el;
}

function setDemoCursor(x, y, visible = true) {
  const el = ensureDemoCursor();
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.display = visible ? 'block' : 'none';
  if (App.brain) App.brain.setCursor({ x, y });
  window.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
}

function hideDemoCursor() {
  const el = document.getElementById('demoCursor');
  if (el) el.style.display = 'none';
}

async function moveDemoCursor(x, y, ms = 700) {
  const el = ensureDemoCursor();
  const start = { x: parseFloat(el.style.left) || x, y: parseFloat(el.style.top) || y };
  const t0 = performance.now();
  if (ms <= 0) { setDemoCursor(x, y); return; }
  await new Promise((resolve) => {
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      setDemoCursor(start.x + (x - start.x) * e, start.y + (y - start.y) * e);
      if (k < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

async function slideDemoWindow(dx, dy, ms = 1600) {
  const el = document.querySelector('.demo-window');
  if (!el) return;
  const startL = parseFloat(el.style.left || getComputedStyle(el).left) || 160;
  const startT = parseFloat(el.style.top || getComputedStyle(el).top) || 88;
  const t0 = performance.now();
  await new Promise((resolve) => {
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      el.style.left = `${startL + dx * e}px`;
      el.style.top = `${startT + dy * e}px`;
      if (k < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

function hideBubbles() {
  const bubble = document.getElementById('bubble');
  if (bubble) { bubble.classList.add('hidden'); bubble.textContent = ''; }
}

export async function runDesktopVideo() {
  const mark = (name) => console.log('DESKTOP_MARK', name, Date.now());
  const bubbleWatch = setInterval(hideBubbles, 250);
  try {
    unlockSound();
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    console.log('DESKTOP_BOOT');
    await wait(1600);
    mark('picker');
    demoCaption('Choose your pet');
    await wait(400);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(800);
      demoCaption('');
      await App._pickerFinish();
    }
    await wait(350);
    hideCoach();
    if (App.save && App.save.settings) {
      App.save.settings.sound = true;
      App.save.settings.volume = 0.9;
      App.save.settings.music = false;
      App.save.settings.size = 'large';
      App.save.settings.calmMode = false;
      App.save.settings.followMouse = false;
      App.save.settings.perchWindows = true;
      App.save.settings.idleSleep = true;
      applySoundSettings(App.save.settings);
    }
    const { spawnPet } = await import('./app.mjs');
    spawnPet();
    hideCoach();
    hideBubbles();
    const winEl = document.querySelector('.demo-window');
    // Low enough that a pet sitting on the title bar stays clear of the menu bar / notch.
    if (winEl) { winEl.style.left = '180px'; winEl.style.top = '260px'; }
    const b = App.brain;
    b.paused = true;
    b.calm = false;
    b.perchEnabled = true;
    b.idleSleepEnabled = true;
    placePet(0.52, 0.70);
    b.set('idle', 60);
    b.restYaw = 0.18; b.yaw = 0.18;
    unlockSound();
    mark('idle');
    demoCaption('A living desktop pet');
    await wait(1400);

    // 1. Real frown — in front of the document, easy to read
    placePet(0.50, 0.70);
    b.restYaw = 0.16; b.yaw = 0.16;
    hideCoach(); hideBubbles();
    mark('sad');
    demoCaption("When they're sad, it shows");
    b.set('sad', 30);
    await wait(4000);

    // 2. Eye track + linger paw + come / follow
    b.set('sit', 30);
    b.restYaw = 0.1; b.yaw = 0.1;
    mark('look');
    demoCaption('Eyes on the cursor');
    const headY = () => b.y - App.scale * 1.45;
    setDemoCursor(b.x + 180, headY() - 40, true);
    await wait(200);
    await moveDemoCursor(b.x + 170, headY() - 70, 800);
    await wait(450);
    await moveDemoCursor(b.x - 160, headY() + 30, 950);
    await wait(400);
    await moveDemoCursor(b.x + 24, headY() + 8, 750);
    await wait(300);
    mark('reach');
    demoCaption('A little reach');
    setDemoCursor(b.x + 36, headY() + 8, true);
    b.set('reach', 1.4);
    await wait(1500);

    mark('follow');
    demoCaption('Come here');
    const followX = Math.round(window.innerWidth * 0.78);
    const followY = Math.round(window.innerHeight * 0.78);
    await moveDemoCursor(followX, followY - 40, 600);
    b.comeToCursor({ x: followX, y: followY });
    await wait(3000);
    hideBubbles();
    await wait(400);

    // 3. Drag dangle + throw + shake-off, out on the open desktop
    hideDemoCursor();
    placePet(0.72, 0.76);
    b.set('idle', 20);
    b.restYaw = 0.15; b.yaw = 0.15;
    await wait(300);
    mark('drag');
    demoCaption('Dangle, toss, shake it off');
    const canvas = document.getElementById('stage');
    const ev = (type, x, y) => (type === 'mousedown' || type === 'dblclick' ? canvas : window)
      .dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0 }));
    const grabX = b.x, grabY = b.y - App.scale * 1.15;
    setDemoCursor(grabX, grabY, true);
    ev('mousedown', grabX, grabY);
    // Lift clearly into the air, then hold so the flail reads.
    for (let i = 1; i <= 12; i++) {
      const x = grabX + i * 8;
      const y = grabY - i * 14;
      await wait(60);
      ev('mousemove', x, y);
      setDemoCursor(x, y, true);
    }
    await wait(1100);
    mark('throw');
    // Flick up and to the right so the toss arc is visible.
    const f0x = grabX + 96, f0y = grabY - 168;
    const flickX = f0x + 240, flickY = f0y + 40;
    for (let i = 1; i <= 6; i++) {
      const x = f0x + (flickX - f0x) * (i / 6);
      const y = f0y + (flickY - f0y) * (i / 6);
      await wait(28);
      ev('mousemove', x, y);
      setDemoCursor(x, y, true);
    }
    ev('mouseup', flickX, flickY);
    await wait(3000);
    hideBubbles();
    hideDemoCursor();

    // 4. Sit on the demo window, ride it, fall off, recover
    if (winEl) { winEl.style.left = '180px'; winEl.style.top = '260px'; }
    await wait(200);
    mark('perch');
    demoCaption('A seat on the window');
    // Hop straight onto the title bar, facing the camera.
    const barMid = 180 + 310;
    b.x = barMid;
    b.mountSurface('demo-titlebar');
    b.restYaw = 0.2; b.yaw = 0.2; b.targetYaw = 0.2;
    b.set('sit', 20);
    await wait(1800);
    mark('ride');
    demoCaption('Riding along');
    await slideDemoWindow(300, 0, 1800);
    await wait(600);
    mark('fall');
    demoCaption('A tumble, then a shake');
    // Step to the right edge, then drop to the desktop below, facing us on landing.
    const sRight = (parseFloat(winEl.style.left) || 180) + 620 - 40;
    b.set('walk', 1.2, { target: { x: sRight, y: b.y } });
    await wait(700);
    b.perch = null;
    b.restYaw = 0.2;
    b.beginFall({ reason: 'walk-off', vx: 140, vy: 60, thrown: true });
    await wait(2800);
    b.restYaw = 0.2; b.yaw = 0.2; b.targetYaw = 0.2;
    hideBubbles();
    await wait(800);

    // 5. Idle sleep on the title bar (a cozy perch), then greet / wave on return
    if (winEl) { winEl.style.left = parseFloat(winEl.style.left) || 480; winEl.style.top = '260px'; }
    const barX = (parseFloat(winEl.style.left) || 480) + 310;
    b.x = barX;
    b.mountSurface('demo-titlebar');
    b.restYaw = 0.18; b.yaw = 0.18; b.targetYaw = 0.18;
    hideDemoCursor();
    hideBubbles();
    mark('yawn');
    demoCaption("When you're away");
    b._sleptFromIdle = true;
    b.set('yawn', 2.0);
    b.pending = 'sleep';
    await wait(2400);
    mark('idlesleep');
    await wait(3000);
    mark('return');
    demoCaption('Welcome back');
    hideBubbles();
    setDemoCursor(b.x + 90, b.y - App.scale * 1.3, true);
    b.userIdle = false;
    b.onUserReturn();
    await wait(3800);
    hideBubbles();
    hideDemoCursor();

    // 6. Zoomies + a quick groom, down on the open desktop
    placePet(0.72, 0.78);
    b.restYaw = 0.2; b.yaw = 0.2; b.targetYaw = 0.2;
    mark('zoomies');
    demoCaption('A case of the zoomies');
    b._zoomCenter = { x: b.x, y: b.y };
    b.set('zoomies', 4.4);
    await wait(4000);
    mark('groom');
    demoCaption('A little tidy-up');
    placePet(0.72, 0.78);
    b.restYaw = 0.2; b.yaw = 0.2;
    b.set('groom', 3.0, { kind: 'ear' });
    await wait(2800);

    demoCaption('');
    hideBubbles();
    hideDemoCursor();
    await wait(400);
    console.log('DESKTOP_VIDEO_DONE');
  } catch (e) {
    console.error('DESKTOP_VIDEO_ERROR', e && e.stack || e);
  }
  clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

export async function runDesktopShots() {
  const shot = async (name) => {
    await wait(80);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    await wait(1600);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(300);
      await App._pickerFinish();
    }
    await wait(400);
    hideCoach();
    if (App.save && App.save.settings) {
      App.save.settings.size = 'large';
      App.save.settings.sound = false;
    }
    const { spawnPet } = await import('./app.mjs');
    const { SPECIES } = await import('../shared/pets.mjs');
    const winEl = document.querySelector('.demo-window');
    if (winEl) { winEl.style.left = '200px'; winEl.style.top = '220px'; }
    const poses = [
      ['sad', 1100],
      ['wave', 1100],
      ['paw', 900],
      ['beg', 900],
      ['groom', 1100],
      ['yawn', 1100],
      ['shake', 800],
      ['dizzy', 900],
      ['sit', 800],
    ];
    for (const species of ['mochi', 'lumi', 'bamboo']) {
      App.save.pet.species = species;
      App.save.pet.name = SPECIES[species].name;
      App.save.equipped = {};
      spawnPet();
      hideCoach();
      const b = App.brain;
      placePet(0.52, 0.72);
      b.paused = true;
      b.perch = null;
      for (const [pose, ms] of poses) {
        b.set(pose, 30);
        b.restYaw = 0.2; b.yaw = 0.2;
        await wait(ms);
        hideBubbles();
        const cap = document.getElementById('demoCaption');
        if (cap) cap.classList.remove('on');
        hideCoach();
        await shot(`qa-${species}-${pose}`);
        placePet(0.52, 0.72);
      }
      // Dangle (dragged) pose
      b.set('dragged', 30);
      b.restYaw = 0.2; b.yaw = 0.2;
      await wait(700);
      hideBubbles(); hideCoach();
      await shot(`qa-${species}-dangle`);
      // Perch on the demo title bar
      b.mountSurface('demo-titlebar');
      b.set('sit', 30);
      b.restYaw = 0.2; b.yaw = 0.2;
      await wait(900);
      hideBubbles(); hideCoach();
      await shot(`qa-${species}-perch`);
      b.perch = null;
      placePet(0.52, 0.72);
    }
    console.log('DESKTOP_SHOTS_DONE');
  } catch (e) {
    console.error('DESKTOP_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}

// ---------------------------------------------------------------------------
// Presence walkthrough (PET_DEMO=presence): scoot off chrome, tuck, hide/battery.
// Do not change the timing of earlier walkthroughs.
// ---------------------------------------------------------------------------
function setDemoFullscreen(on) {
  const el = document.getElementById('demoFullscreen') || document.querySelector('.demo-fullscreen');
  if (el) el.classList.toggle('hidden', !on);
  App._forceImmersive = !!on;
  if (App.updateTuckFromImmersive) App.updateTuckFromImmersive();
}

async function bootPresence(species = 'mochi') {
  unlockSound();
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
  await wait(1500);
  if (App._pickerSelect) {
    App._pickerSelect(species);
    await wait(500);
    demoCaption('');
    await App._pickerFinish();
  }
  await wait(300);
  hideCoach();
  if (App.save && App.save.settings) {
    App.save.settings.sound = true;
    App.save.settings.volume = 0.85;
    App.save.settings.music = false;
    App.save.settings.size = 'large';
    App.save.settings.calmMode = false;
    App.save.settings.followMouse = false;
    App.save.settings.perchWindows = true;
    App.save.settings.idleSleep = true;
    App.save.settings.tuckFullscreen = true;
    applySoundSettings(App.save.settings);
  }
  const { spawnPet } = await import('./app.mjs');
  spawnPet();
  hideCoach();
  hideBubbles();
  const winEl = document.querySelector('.demo-window');
  if (winEl) { winEl.style.left = '200px'; winEl.style.top = '250px'; }
  const { currentSurfaces } = await import('./app.mjs');
  if (App.brain && currentSurfaces) App.brain.setSurfaces(currentSurfaces());
  const b = App.brain;
  b.paused = true;
  b.calm = false;
  b.perchEnabled = true;
  b.scale = App.scale || 76;
  return { b, winEl, spawnPet };
}

function trafficLightX(winEl) {
  const r = (winEl || document.querySelector('.demo-window')).getBoundingClientRect();
  return r.left + 28;
}

function titleClearX(winEl) {
  const r = (winEl || document.querySelector('.demo-window')).getBoundingClientRect();
  return r.left + r.width * 0.55;
}

function menuItemX() {
  const el = document.querySelector('.demo-menubar span:nth-of-type(2)'); // Finder
  if (el) {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2;
  }
  return 90;
}

function dockIconX() {
  const icons = document.querySelectorAll('.demo-dock > span');
  if (icons.length) {
    const mid = icons[Math.floor(icons.length / 2)].getBoundingClientRect();
    return mid.left + mid.width / 2;
  }
  const d = document.querySelector('.demo-dock');
  return d ? d.getBoundingClientRect().left + d.getBoundingClientRect().width / 2 : 640;
}

export async function runPresenceVideo() {
  const mark = (name) => console.log('PRESENCE_MARK', name, Date.now());
  const bubbleWatch = setInterval(hideBubbles, 300);
  try {
    console.log('PRESENCE_BOOT');
    demoCaption('A pet that stays out of the way');
    const { b, winEl } = await bootPresence('mochi');
    demoCaption('A pet that stays out of the way');
    hideDemoCursor();
    // Sit on the floor, to the right of the window — not inside the document.
    placePet(0.78, 0.72);
    b.set('sit', 30);
    b.restYaw = 0.18; b.yaw = 0.18;
    mark('intro');
    await wait(1600);

    // 1. Title-bar traffic lights: sit on them, then scoot clear.
    mark('title-blocked');
    demoCaption('Off the traffic lights');
    b.chromeClamp = false;
    b.x = trafficLightX(winEl);
    b.mountSurface('demo-titlebar', { sit: true, scoot: false });
    b.set('sit', 30);
    b.restYaw = 0.2; b.yaw = 0.2; b.targetYaw = 0.2;
    await wait(1800);
    mark('title-scoot');
    b.scootOnSurface({ animate: true });
    b.chromeClamp = true;
    await wait(2800);
    b.set('sit', 20);
    b.restYaw = 0.2; b.yaw = 0.2;
    await wait(1000);

    // 2. Menu items → gap between menus and the notch
    mark('menu-blocked');
    demoCaption('Off the menus');
    b.chromeClamp = false;
    b.perch = null;
    b.x = menuItemX();
    b.mountSurface('demo-menubar', { sit: true, scoot: false });
    b.set('sit', 30);
    b.restYaw = 0.16; b.yaw = 0.16;
    await wait(1800);
    mark('menu-scoot');
    b.scootOnSurface({ animate: true });
    b.chromeClamp = true;
    await wait(3600);
    b.set('sit', 16);
    await wait(1000);

    // 3. Dock icons → end cap
    mark('dock-blocked');
    demoCaption('Off the Dock icons');
    b.chromeClamp = false;
    b.perch = null;
    b.x = dockIconX();
    b.mountSurface('demo-dock', { sit: true, scoot: false });
    b.set('sit', 30);
    b.restYaw = 0.2; b.yaw = 0.2;
    await wait(1800);
    mark('dock-scoot');
    b.scootOnSurface({ animate: true });
    b.chromeClamp = true;
    await wait(2800);
    b.set('sit', 16);
    await wait(900);

    // 4. Click-through: cursor over the lights while the pet sits nearby
    mark('clickthrough');
    demoCaption('Clicks still go through');
    b.x = titleClearX(winEl);
    b.mountSurface('demo-titlebar', { sit: true, scoot: true });
    b.set('sit', 30);
    b.restYaw = 0.2; b.yaw = 0.2;
    await wait(400);
    const lights = trafficLightX(winEl);
    const barY = (winEl.getBoundingClientRect().top || 250) + 16;
    setDemoCursor(titleClearX(winEl), barY + 80, true);
    await moveDemoCursor(lights, barY, 900);
    await wait(1400);
    hideDemoCursor();

    // 5. Fullscreen / game tuck
    mark('game');
    demoCaption('In a game or fullscreen, I tuck away');
    await wait(700);
    setDemoFullscreen(true);
    mark('tuck');
    await wait(2600);
    demoCaption("I'm back when you're done");
    setDemoFullscreen(false);
    if (App.model) { App.model.root.visible = true; }
    b.x = titleClearX(winEl);
    b.mountSurface('demo-titlebar', { sit: true, scoot: true });
    b.set('stretch', 2.2);
    b.pending = 'wave';
    mark('untuck');
    await wait(2800);
    hideBubbles();

    // 6. Hide pauses the pet
    mark('hide');
    demoCaption('Hide pauses everything so your Mac can rest');
    await wait(600);
    if (App.setUserHidden) App.setUserHidden(true);
    await wait(2000);
    mark('show');
    demoCaption("And I'm here when you want me");
    if (App.setUserHidden) App.setUserHidden(false);
    b.perch = null;
    placePet(0.78, 0.72);
    b.set('wave', 2.6);
    b.restYaw = 0.2; b.yaw = 0.2;
    await wait(2600);

    demoCaption('');
    hideBubbles();
    hideDemoCursor();
    await wait(400);
    console.log('PRESENCE_VIDEO_DONE');
  } catch (e) {
    console.error('PRESENCE_VIDEO_ERROR', e && e.stack || e);
  }
  clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

export async function runPresenceShots() {
  const shot = async (name) => {
    await wait(120);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  let bubbleWatch;
  try {
    demoCaption('');
    const { b, winEl, spawnPet } = await bootPresence('mochi');
    const { SPECIES } = await import('../shared/pets.mjs');
    hideCoach();
    hideBubbles();
    hideDemoCursor();
    bubbleWatch = setInterval(hideBubbles, 200);

    // Before/after scoot on the title bar, Mochi
    b.chromeClamp = false;
    b.x = trafficLightX(winEl);
    b.mountSurface('demo-titlebar', { sit: true, scoot: false });
    b.set('sit', 30);
    b.restYaw = 0.2; b.yaw = 0.2;
    await wait(500);
    hideBubbles(); hideCoach();
    await shot('qa-mochi-titlebar-blocked');
    // Refresh surfaces first so a just-moved demo window is ridden, not treated as a fall.
    { const { currentSurfaces } = await import('./app.mjs');
      if (currentSurfaces) b.setSurfaces(currentSurfaces()); }
    b.chromeClamp = true;
    b.scootOnSurface({ animate: false });
    b.set('sit', 30);
    await wait(500);
    hideBubbles();
    await shot('qa-mochi-titlebar-clear');

    for (const species of ['mochi', 'lumi', 'bamboo']) {
      if (species !== 'mochi') {
        App.save.pet.species = species;
        App.save.pet.name = SPECIES[species].name;
        App.save.equipped = {};
        spawnPet();
        b.paused = true;
        b.perchEnabled = true;
        b.scale = App.scale || 76;
      }
      hideCoach(); hideBubbles();
      // Clear title bar
      b.x = titleClearX(winEl);
      b.mountSurface('demo-titlebar', { sit: true, scoot: true });
      b.set('sit', 30);
      b.restYaw = 0.2; b.yaw = 0.2;
      await wait(500);
      hideBubbles(); hideCoach();
      await shot(`qa-${species}-titlebar-sit`);
      // Menu gap
      b.x = menuItemX();
      b.mountSurface('demo-menubar', { sit: true, scoot: true });
      b.set('sit', 30);
      b.restYaw = 0.16; b.yaw = 0.16;
      await wait(500);
      hideBubbles(); hideCoach();
      await shot(`qa-${species}-menubar-clear`);
      // Dock cap
      b.x = dockIconX();
      b.mountSurface('demo-dock', { sit: true, scoot: true });
      b.set('sit', 30);
      b.restYaw = 0.2; b.yaw = 0.2;
      await wait(500);
      hideBubbles(); hideCoach();
      await shot(`qa-${species}-dock-clear`);
    }

    // Tuck: game visible, pet gone
    App.save.pet.species = 'mochi';
    App.save.pet.name = 'Mochi';
    spawnPet();
    b.paused = true;
    b.x = titleClearX(winEl);
    b.mountSurface('demo-titlebar', { sit: true, scoot: true });
    b.set('sit', 30);
    await wait(400);
    hideBubbles(); hideCoach();
    await shot('qa-mochi-before-tuck');
    setDemoFullscreen(true);
    await wait(400);
    hideBubbles();
    await shot('qa-mochi-tuck-game');
    setDemoFullscreen(false);
    await wait(300);
    if (App.setUserHidden) App.setUserHidden(true);
    await wait(300);
    hideBubbles();
    await shot('qa-mochi-hidden');
    if (App.setUserHidden) App.setUserHidden(false);
    console.log('PRESENCE_SHOTS_DONE');
  } catch (e) {
    console.error('PRESENCE_SHOTS_ERROR', e && e.stack || e);
  }
  if (bubbleWatch) clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// Screen-capture walkthrough (PET_DEMO=sounds): species chirps + wave/zoomies/walk + manners tip.
async function bootSounds(species = 'mochi') {
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
  await unlockSound();
  await wait(1400);
  if (App._pickerSelect) {
    App._pickerSelect(species);
    await wait(400);
    demoCaption('');
    await App._pickerFinish();
  }
  await wait(280);
  hideCoach();
  if (App.save && App.save.settings) {
    App.save.settings.sound = true;
    App.save.settings.volume = 0.95;
    App.save.settings.music = false;
    App.save.settings.size = 'large';
    App.save.settings.calmMode = false;
    App.save.settings.followMouse = false;
    App.save.settings.perchWindows = true;
    App.save.settings.idleSleep = false;
    applySoundSettings(App.save.settings);
  }
  await unlockSound();
  const { spawnPet } = await import('./app.mjs');
  spawnPet();
  hideCoach();
  hideBubbles();
  const winEl = document.querySelector('.demo-window');
  if (winEl) { winEl.style.left = '200px'; winEl.style.top = '220px'; }
  const b = App.brain;
  b.paused = false;
  b.calm = false;
  b.perchEnabled = true;
  b.scale = App.scale || 76;
  App._lastIdleChirpAt = Date.now();
  return { b, winEl, spawnPet };
}

async function switchSoundSpecies(species, spawnPet) {
  const { SPECIES } = await import('../shared/pets.mjs');
  App.save.pet.species = species;
  App.save.pet.name = SPECIES[species].name;
  App.save.equipped = {};
  spawnPet();
  const b = App.brain;
  b.paused = false;
  b.calm = false;
  b.perchEnabled = true;
  b.scale = App.scale || 76;
  hideCoach();
  hideBubbles();
  return b;
}

export async function runSoundsVideo() {
  const mark = (name) => console.log('SOUNDS_MARK', name, Date.now());
  const bubbleWatch = setInterval(hideBubbles, 280);
  try {
    console.log('SOUNDS_BOOT');
    demoCaption('Every pet has a little voice');
    const { winEl, spawnPet } = await bootSounds('mochi');
    hideDemoCursor();
    await unlockSound();
    let b = App.brain;
    placePet(0.80, 0.72);
    b.set('sit', 30);
    b.restYaw = 0.2; b.yaw = 0.2;
    mark('intro');
    await wait(900);

    mark('mochi-wave');
    demoCaption('Mochi yips when he waves');
    b.set('wave', 2.5);
    playSfx('wave', 'mochi');
    await wait(2300);

    mark('mochi-walk');
    demoCaption('Soft steps when I wander');
    b.set('walk', 3.4, { target: { x: Math.round(window.innerWidth * 0.46), y: b.y } });
    await wait(3000);
    b.set('sit', 8);
    await wait(350);

    mark('mochi-zoomies');
    demoCaption('Zoomies!');
    b.set('zoomies', 3.1);
    playSfx('zoomies');
    await wait(2800);
    b.set('sit', 8);
    await wait(400);

    mark('lumi');
    demoCaption("Lumi's a tiny mew");
    b = await switchSoundSpecies('lumi', spawnPet);
    placePet(0.80, 0.72);
    b.set('wave', 2.5);
    b.restYaw = 0.18; b.yaw = 0.18;
    playSfx('wave', 'lumi');
    await wait(2400);

    mark('bamboo');
    demoCaption("Bamboo's a soft mrrp");
    b = await switchSoundSpecies('bamboo', spawnPet);
    placePet(0.80, 0.72);
    b.set('wave', 2.5);
    b.restYaw = 0.16; b.yaw = 0.16;
    playSfx('wave', 'bamboo');
    await wait(2400);

    mark('coach');
    demoCaption('One skippable tip for manners');
    b = await switchSoundSpecies('mochi', spawnPet);
    placePet(0.80, 0.72);
    b.set('sit', 30);
    b.restYaw = 0.2; b.yaw = 0.2;
    const { TUTORIAL_STEPS } = await import('../shared/quests.mjs');
    const { updateCoach } = await import('./app.mjs');
    const idx = TUTORIAL_STEPS.findIndex((s) => s.id === 'manners');
    App.save.tutorial = { step: idx, completed: false, skipped: false };
    updateCoach();
    await wait(2800);

    mark('perch');
    demoCaption("I'll hop on the menu bar and stay off the menus");
    b.chromeClamp = true;
    b.x = 900;
    b.mountSurface('demo-menubar', { sit: true, scoot: true });
    b.set('sit', 20);
    playChirp('mochi');
    await wait(3000);

    demoCaption('');
    hideBubbles();
    await wait(500);
    console.log('SOUNDS_VIDEO_DONE');
  } catch (e) {
    console.error('SOUNDS_VIDEO_ERROR', e && e.stack || e);
  }
  clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

export async function runSoundShots() {
  const shot = async (name) => {
    await wait(140);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  let bubbleWatch;
  try {
    demoCaption('');
    const { spawnPet } = await bootSounds('mochi');
    hideDemoCursor();
    hideCoach();
    hideBubbles();
    bubbleWatch = setInterval(hideBubbles, 200);
    let b = App.brain;

    placePet(0.80, 0.72);
    b.set('wave', 8);
    b.restYaw = 0.2; b.yaw = 0.2;
    await wait(400);
    hideBubbles();
    await shot('qa-mochi-wave');

    placePet(0.82, 0.72);
    b.set('walk', 8, { target: { x: Math.round(window.innerWidth * 0.55), y: b.y } });
    await wait(500);
    hideBubbles();
    await shot('qa-mochi-walk');

    placePet(0.78, 0.72);
    b.set('zoomies', 8);
    await wait(400);
    hideBubbles();
    await shot('qa-mochi-zoomies');

    b = await switchSoundSpecies('lumi', spawnPet);
    placePet(0.80, 0.72);
    b.set('wave', 8);
    b.restYaw = 0.18; b.yaw = 0.18;
    await wait(400);
    hideBubbles();
    await shot('qa-lumi-wave');

    b = await switchSoundSpecies('bamboo', spawnPet);
    placePet(0.80, 0.72);
    b.set('wave', 8);
    b.restYaw = 0.16; b.yaw = 0.16;
    await wait(400);
    hideBubbles();
    await shot('qa-bamboo-wave');

    b = await switchSoundSpecies('mochi', spawnPet);
    placePet(0.80, 0.72);
    b.set('sit', 30);
    b.restYaw = 0.2; b.yaw = 0.2;
    const { TUTORIAL_STEPS } = await import('../shared/quests.mjs');
    const { updateCoach } = await import('./app.mjs');
    const idx = TUTORIAL_STEPS.findIndex((s) => s.id === 'manners');
    App.save.tutorial = { step: idx, completed: false, skipped: false };
    updateCoach();
    await wait(400);
    await shot('qa-mochi-manners-coach');

    b.chromeClamp = true;
    b.x = 900;
    b.mountSurface('demo-menubar', { sit: true, scoot: true });
    b.set('sit', 20);
    await wait(400);
    await shot('qa-mochi-menubar-manners');

    console.log('SOUND_SHOTS_DONE');
  } catch (e) {
    console.error('SOUND_SHOTS_ERROR', e && e.stack || e);
  }
  if (bubbleWatch) clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// Screen-capture walkthrough (PET_DEMO=collection): rotating goals, album, safe roster.
const COLLECTION_GOALS_A = [
  { id: 'groom', progress: 0, target: 1, done: false, claimed: false },
  { id: 'duel', progress: 0, target: 1, done: false, claimed: false },
  { id: 'perch', progress: 0, target: 1, done: false, claimed: false },
  { id: 'helper', progress: 0, target: 1, done: false, claimed: false },
  { id: 'pet3', progress: 1, target: 3, done: false, claimed: false },
];
const COLLECTION_GOALS_B = [
  { id: 'draw3', progress: 0, target: 3, done: false, claimed: false },
  { id: 'feed', progress: 0, target: 1, done: false, claimed: false },
  { id: 'chat', progress: 0, target: 1, done: false, claimed: false },
  { id: 'groom', progress: 0, target: 1, done: false, claimed: false },
  { id: 'perch', progress: 0, target: 1, done: false, claimed: false },
];

async function applyCollectionSave(species = 'mochi') {
  const { GEAR } = await import('../shared/items.mjs');
  const { SPECIES } = await import('../shared/pets.mjs');
  const { dayKey } = await import('../shared/cards.mjs');
  const { skipTutorial } = await import('../shared/quests.mjs');
  const { ensureRoster } = await import('../shared/roster.mjs');
  const { ensureCollection } = await import('../shared/collection.mjs');
  const s = App.save;
  if (!s) return;
  skipTutorial(s.tutorial);
  s.settings = s.settings || {};
  s.settings.sound = true;
  s.settings.volume = 0.85;
  s.settings.music = false;
  s.settings.size = 'large';
  s.settings.calmMode = false;
  s.settings.followMouse = false;
  s.settings.perchWindows = true;
  s.settings.idleSleep = false;
  applySoundSettings(s.settings);
  s.pet.species = species;
  s.pet.name = SPECIES[species].name;
  s.pet.level = 16;
  s.pet.xp = 40;
  s.pet.stats = { hunger: 88, energy: 90, happy: 92 };
  s.coins = 240;
  const foundIds = GEAR.slice(0, 12).map((g) => g.id);
  s.inventory = { kibble: 3, apple: 2 };
  s.foundGear = {};
  for (const id of foundIds) { s.inventory[id] = 1; s.foundGear[id] = true; }
  s.equipped = {};
  if (foundIds.includes('twig_sword')) s.equipped.weapon = 'twig_sword';
  if (foundIds.includes('leaf_cap')) s.equipped.head = 'leaf_cap';
  s.style = { title: 'pal', colorway: 'default', idleBits: ['perky', 'sparkle'] };
  s.roster = {};
  s.quests = { day: dayKey(), items: COLLECTION_GOALS_A.map((i) => ({ ...i })), bonusClaimed: false };
  ensureRoster(s);
  ensureCollection(s);
}

async function bootCollection(species = 'mochi') {
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
  await unlockSound();
  await wait(1400);
  if (App._pickerSelect) {
    App._pickerSelect(species);
    await wait(350);
    demoCaption('');
    await App._pickerFinish();
  }
  await wait(220);
  hideCoach();
  const { spawnPet } = await import('./app.mjs');
  await applyCollectionSave(species);
  spawnPet();
  hideCoach();
  hideBubbles();
  const winEl = document.querySelector('.demo-window');
  if (winEl) { winEl.style.left = '860px'; winEl.style.top = '90px'; winEl.style.width = '380px'; }
  const dock = document.querySelector('.demo-dock');
  if (dock) dock.style.opacity = '0.85';
  const b = App.brain;
  b.paused = false;
  b.calm = false;
  b.perchEnabled = true;
  b.scale = App.scale || 76;
  placePet(0.78, 0.72);
  b.set('sit', 60);
  await unlockSound();
  return { b, spawnPet };
}

export async function runCollectionVideo() {
  const mark = (name) => console.log('COLLECTION_MARK', name, Date.now());
  const bubbleWatch = setInterval(hideBubbles, 280);
  try {
    console.log('COLLECTION_BOOT');
    const { switchFriend } = await import('./app.mjs');
    const { dayKey } = await import('../shared/cards.mjs');
    await bootCollection('mochi');
    hideCoach();
    const toasts = document.getElementById('toasts');
    if (toasts) toasts.style.display = 'none';

    demoCaption("Today's goals rotate — not the same five chores");
    placePet(0.80, 0.70);
    App.brain.set('sit', 60);
    App.brain.paused = true;
    openPanel('goals');
    await wait(2800);
    mark('goals-a');

    demoCaption('Another day, another mix — still just five');
    App.save.quests = { day: dayKey(), items: COLLECTION_GOALS_B.map((i) => ({ ...i })), bonusClaimed: false };
    openTab('goals');
    await wait(2400);
    mark('goals-b');

    App.save.quests = { day: dayKey(), items: COLLECTION_GOALS_A.map((i) => ({ ...i })), bonusClaimed: false };
    demoCaption('12 / 21 gear found — looks unlock by playing');
    openTab('album');
    await wait(2800);
    mark('album');

    const blush = document.querySelector('[data-colorway="blush"]');
    if (blush) blush.click();
    await wait(1600);
    mark('blush');

    closePanel();
    App.brain.paused = false;
    placePet(0.62, 0.72);
    App.brain.set('sit', 20);
    App.brain.restYaw = 0.22;
    App.brain.yaw = 0.22;
    demoCaption('Blush colorway, earned at level 8');
    await wait(2200);
    mark('mochi-blush');

    demoCaption('Invite a friend — coins and items stay put');
    placePet(0.80, 0.70);
    App.brain.set('sit', 30);
    App.brain.paused = true;
    openPanel('settings');
    await wait(2200);
    mark('friends');

    switchFriend('lumi', 'Lumi');
    openTab('settings');
    demoCaption('Lumi is out. Coins still 🪙 240');
    await wait(2600);
    mark('lumi');

    switchFriend('bamboo', 'Bamboo');
    closePanel();
    App.brain.paused = false;
    placePet(0.62, 0.72);
    App.brain.set('wave', 4);
    App.brain.restYaw = 0.18;
    App.brain.yaw = 0.18;
    demoCaption('Bamboo too — one friend on the desktop at a time');
    await wait(2800);
    mark('bamboo');

    demoCaption('');
    console.log('COLLECTION_VIDEO_DONE');
  } catch (e) {
    console.error('COLLECTION_VIDEO_ERROR', e && e.stack || e);
  }
  clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

export async function runCollectionShots() {
  const shot = async (name) => {
    await wait(160);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  let bubbleWatch;
  try {
    demoCaption('');
    const { switchFriend } = await import('./app.mjs');
    const { dayKey } = await import('../shared/cards.mjs');
    await bootCollection('mochi');
    hideDemoCursor();
    hideCoach();
    hideBubbles();
    bubbleWatch = setInterval(hideBubbles, 200);
    const toasts = document.getElementById('toasts');
    if (toasts) toasts.style.display = 'none';

    placePet(0.80, 0.70);
    App.brain.set('sit', 60);
    App.brain.paused = true;
    App.save.quests = { day: dayKey(), items: COLLECTION_GOALS_A.map((i) => ({ ...i })), bonusClaimed: false };
    openPanel('goals');
    await wait(400);
    hideBubbles();
    await shot('qa-goals-rotate');

    App.save.quests = { day: dayKey(), items: COLLECTION_GOALS_B.map((i) => ({ ...i })), bonusClaimed: false };
    openTab('goals');
    await wait(300);
    await shot('qa-goals-other-day');

    App.save.quests = { day: dayKey(), items: COLLECTION_GOALS_A.map((i) => ({ ...i })), bonusClaimed: false };
    openTab('album');
    await wait(400);
    await shot('qa-album-12-21');

    const blush = document.querySelector('[data-colorway="blush"]');
    if (blush) blush.click();
    await wait(400);
    closePanel();
    App.brain.paused = false;
    placePet(0.62, 0.72);
    App.brain.set('sit', 20);
    App.brain.restYaw = 0.22;
    App.brain.yaw = 0.22;
    await wait(400);
    hideBubbles();
    await shot('qa-mochi-blush');

    placePet(0.80, 0.70);
    App.brain.set('sit', 30);
    App.brain.paused = true;
    openPanel('settings');
    await wait(400);
    await shot('qa-roster-friends');

    switchFriend('lumi', 'Lumi');
    openTab('settings');
    await wait(400);
    await shot('qa-lumi-adopted');

    closePanel();
    App.brain.paused = false;
    placePet(0.62, 0.72);
    App.brain.set('sit', 20);
    App.brain.restYaw = 0.18;
    App.brain.yaw = 0.18;
    await wait(400);
    hideBubbles();
    await shot('qa-lumi-desktop');

    switchFriend('bamboo', 'Bamboo');
    placePet(0.80, 0.70);
    App.brain.set('sit', 30);
    App.brain.paused = true;
    openPanel('settings');
    await wait(400);
    await shot('qa-bamboo-switch');

    closePanel();
    App.brain.paused = false;
    placePet(0.62, 0.72);
    App.brain.set('wave', 8);
    App.brain.restYaw = 0.16;
    App.brain.yaw = 0.16;
    await wait(400);
    hideBubbles();
    await shot('qa-bamboo-desktop');

    console.log('COLLECTION_SHOTS_DONE');
  } catch (e) {
    console.error('COLLECTION_SHOTS_ERROR', e && e.stack || e);
  }
  if (bubbleWatch) clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Memory walkthrough (PET_DEMO=memory): day-aware chat, stance+cheer, dual
// displays, go home, Focus, light 3D polish. Also tidies Step 3 layout nits.
// Do not change the timing of earlier walkthroughs.
// ---------------------------------------------------------------------------
const MEMORY_GOALS = [
  { id: 'groom', progress: 0, target: 1, done: false, claimed: false },
  { id: 'duel', progress: 0, target: 1, done: false, claimed: false },
  { id: 'perch', progress: 0, target: 1, done: false, claimed: false },
  { id: 'helper', progress: 0, target: 1, done: false, claimed: false },
  { id: 'pet3', progress: 1, target: 3, done: false, claimed: false },
];

async function applyMemorySave(species = 'mochi') {
  const { GEAR } = await import('../shared/items.mjs');
  const { SPECIES } = await import('../shared/pets.mjs');
  const { dayKey } = await import('../shared/cards.mjs');
  const { skipTutorial } = await import('../shared/quests.mjs');
  const { ensureRoster } = await import('../shared/roster.mjs');
  const { ensureCollection } = await import('../shared/collection.mjs');
  const s = App.save;
  if (!s) return;
  skipTutorial(s.tutorial);
  s.settings = s.settings || {};
  s.settings.sound = true;
  s.settings.volume = 0.85;
  s.settings.music = false;
  s.settings.size = 'large';
  s.settings.calmMode = false;
  s.settings.followMouse = false;
  s.settings.perchWindows = true;
  s.settings.idleSleep = false;
  s.settings.ownerName = 'Zhao';
  s.settings.duelStance = 'swift';
  s.settings.duelCheer = true;
  applySoundSettings(s.settings);
  s.pet.species = species;
  s.pet.name = SPECIES[species].name;
  s.pet.level = 16;
  s.pet.xp = 40;
  s.pet.stats = { hunger: 92, energy: 94, happy: 96 };
  s.coins = 240;
  const foundIds = GEAR.slice(0, 12).map((g) => g.id);
  s.inventory = { kibble: 3, apple: 2 };
  s.foundGear = {};
  for (const id of foundIds) { s.inventory[id] = 1; s.foundGear[id] = true; }
  s.equipped = {};
  if (foundIds.includes('twig_sword')) s.equipped.weapon = 'twig_sword';
  if (foundIds.includes('leaf_cap')) s.equipped.head = 'leaf_cap';
  s.style = { title: 'pal', colorway: 'default', idleBits: ['perky', 'sparkle'] };
  s.roster = {};
  s.quests = { day: dayKey(), items: MEMORY_GOALS.map((i) => ({ ...i })), bonusClaimed: false };
  s.cards = { day: dayKey(), used: 3, history: [] };
  s.timer = { endAt: Date.now() + 12 * 60 * 1000, label: 'Pomodoro', total: 25 * 60 * 1000 };
  s.lastDuel = { at: Date.now() - 3600e3, won: true, opponent: 'Lumi', stance: 'swift' };
  s.duelRecord = { wins: 3, losses: 1, streak: 2, bestStreak: 2, seasonWins: 3, seasonLosses: 1, seasonKey: '2026-12' };
  s.home = { kind: 'bottom-right', displayId: 'right' };
  ensureRoster(s);
  ensureCollection(s);
}

async function bootMemory(species = 'mochi') {
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
  await unlockSound();
  await wait(1400);
  if (App._pickerSelect) {
    App._pickerSelect(species);
    await wait(350);
    demoCaption('');
    await App._pickerFinish();
  }
  await wait(200);
  hideCoach();
  const { spawnPet, installDemoDisplays } = await import('./app.mjs');
  if (installDemoDisplays) installDemoDisplays();
  await applyMemorySave(species);
  spawnPet();
  hideCoach();
  hideBubbles();
  const b = App.brain;
  b.paused = false;
  b.calm = false;
  b.perchEnabled = true;
  b.scale = App.scale || 76;
  b.x = 320;
  b.y = 732;
  b.perch = null;
  b.set('sit', 60);
  await unlockSound();
  return { b, spawnPet };
}

export async function runMemoryVideo() {
  const mark = (name) => console.log('MEMORY_MARK', name, Date.now());
  const bubbleWatch = setInterval(hideBubbles, 280);
  try {
    console.log('MEMORY_BOOT');
    const { goHome, setHomeHere, summonToCursor, switchFriend, applyTimeOfDay } = await import('./app.mjs');
    await bootMemory('mochi');
    hideCoach();
    const toasts = document.getElementById('toasts');
    if (toasts) toasts.style.display = 'none';
    App._clockHour = 18;
    App._todAt = 0;
    if (applyTimeOfDay) applyTimeOfDay();

    demoCaption("Today's five goals — nothing clipped at the bottom");
    App.brain.x = 700; App.brain.y = 732; App.brain.set('sit', 60);
    App.brain.paused = true;
    openPanel('goals');
    await wait(2400);
    mark('goals');

    demoCaption('Titles, colorways, idle bits — no scavenger hunt');
    openTab('album');
    await wait(2600);
    mark('album');

    demoCaption('Ask and I remember — I never volunteer advice');
    openTab('chat');
    await wait(200);
    await handleChat('Hi!');
    await wait(1100);
    await handleChat("what's left today?");
    await wait(1100);
    await handleChat('how much time is left on the timer?');
    await wait(1400);
    mark('chat');

    closePanel();
    demoCaption('Swift stance, plus a cosmetic cheer — no mid-fight clicks');
    App.brain.paused = true;
    openPanel('duel');
    await wait(1600);
    mark('stance');
    closePanel();
    startLocalDuel('even', 4242);
    await wait(800);
    mark('cheer');
    await wait(900);
    stopDuel();
    await wait(200);

    hideDemoCursor();
    App.brain.paused = false;
    App.brain.perch = null;
    App.brain.x = 260;
    App.brain.y = 732;
    App.brain.set('sit', 4);
    demoCaption('Two displays — Call Pet Here follows the cursor');
    await moveDemoCursor(260, 600, 0);
    await wait(400);
    await moveDemoCursor(1000, 640, 900);
    summonToCursor();
    await wait(2800);
    mark('walk');

    demoCaption('A saved home. Calm and Go home walk here.');
    App.brain.x = 1000;
    App.brain.y = 732;
    App.brain.perch = null;
    setHomeHere();
    App.brain.x = 260;
    App.brain.y = 732;
    App.brain.set('sit', 1);
    await wait(300);
    goHome();
    await wait(2400);
    mark('home');
    hideDemoCursor();

    clearInterval(bubbleWatch);
    App.info.focusActive = true;
    demoCaption('Focus is on — the timer stays in-app, no system toast');
    App.brain.paused = true;
    App.brain.x = 1000;
    App.brain.y = 732;
    App.brain.set('sit', 20);
    App.brain.restYaw = 0.2;
    App.brain.yaw = 0.2;
    if (App.model) App.model.lovedSparkle = true;
    say('⏰ Pomodoro done! (25m) Great job!', 4000);
    await wait(2800);
    mark('focus-dusk');

    demoCaption('');
    console.log('MEMORY_VIDEO_DONE');
  } catch (e) {
    console.error('MEMORY_VIDEO_ERROR', e && e.stack || e);
  }
  clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 500);
}

export async function runMemoryShots() {
  const shot = async (name) => {
    await wait(180);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  let bubbleWatch;
  try {
    demoCaption('');
    const { goHome, setHomeHere, summonToCursor, switchFriend, spawnPet, applyTimeOfDay } = await import('./app.mjs');
    await bootMemory('mochi');
    hideDemoCursor();
    hideCoach();
    hideBubbles();
    bubbleWatch = setInterval(hideBubbles, 200);
    const toasts = document.getElementById('toasts');
    if (toasts) toasts.style.display = 'none';
    App._clockHour = 18;
    App._todAt = 0;
    if (applyTimeOfDay) applyTimeOfDay();

    App.brain.x = 700; App.brain.y = 732; App.brain.set('sit', 60);
    App.brain.paused = true;
    openPanel('goals');
    await wait(400);
    hideBubbles();
    await shot('qa-goals-five');

    openTab('album');
    await wait(400);
    await shot('qa-album-cosmetics');

    openTab('chat');
    await handleChat('Hi!');
    await wait(900);
    await handleChat("what's left today?");
    await wait(900);
    await handleChat('how much time is left on the timer?');
    await wait(1100);
    await shot('qa-chat-day');

    openTab('duel');
    await wait(350);
    await shot('qa-duel-stance');
    closePanel();

    startLocalDuel('even', 4242);
    await wait(900);
    await shot('qa-duel-cheer');
    stopDuel();
    await wait(150);

    App.brain.paused = false;
    App.brain.perch = null;
    App.brain.x = 260;
    App.brain.y = 732;
    App.brain.set('sit', 20);
    setDemoCursor(1000, 640, true);
    await wait(200);
    await shot('qa-dual-left');
    summonToCursor();
    await wait(1800);
    hideDemoCursor();
    App.brain.x = 1000;
    App.brain.y = 732;
    App.brain.set('sit', 20);
    await shot('qa-dual-right');

    setHomeHere();
    App.brain.x = 260;
    App.brain.y = 732;
    goHome();
    await wait(1800);
    App.brain.x = 1000;
    App.brain.y = 732;
    App.brain.set('sit', 20);
    openPanel('settings');
    // scroll home section into view if possible
    const homeChip = document.querySelector('.home-chip');
    if (homeChip) homeChip.scrollIntoView({ block: 'center' });
    await wait(300);
    await shot('qa-home-settings');
    closePanel();

    if (bubbleWatch) { clearInterval(bubbleWatch); bubbleWatch = null; }
    App.info.focusActive = true;
    App.brain.paused = true;
    App.brain.x = 1000;
    App.brain.y = 732;
    App.brain.set('sit', 20);
    App.brain.restYaw = 0.22;
    App.brain.yaw = 0.22;
    if (App.model) App.model.lovedSparkle = true;
    if (applyTimeOfDay) applyTimeOfDay();
    say('⏰ Pomodoro done! (25m) Great job!', 3500);
    await wait(1400);
    await shot('qa-mochi-dusk-loved');

    App._clockHour = 6;
    App._todAt = 0;
    switchFriend('lumi', 'Lumi');
    App.save.pet.stats = { hunger: 92, energy: 94, happy: 96 };
    spawnPet();
    hideBubbles();
    if (applyTimeOfDay) applyTimeOfDay();
    App.brain.x = 1000; App.brain.y = 732;
    App.brain.set('sit', 20);
    App.brain.paused = true;
    App.brain.restYaw = 0.22;
    App.brain.yaw = 0.22;
    if (App.model) App.model.lovedSparkle = true;
    await wait(1200);
    hideBubbles();
    await shot('qa-lumi-dawn');

    App._clockHour = 21;
    App._todAt = 0;
    switchFriend('bamboo', 'Bamboo');
    App.save.pet.stats = { hunger: 92, energy: 94, happy: 96 };
    spawnPet();
    hideBubbles();
    if (applyTimeOfDay) applyTimeOfDay();
    App.brain.x = 1000; App.brain.y = 732;
    App.brain.set('sit', 20);
    App.brain.paused = true;
    App.brain.restYaw = 0.18;
    App.brain.yaw = 0.18;
    if (App.model) App.model.lovedSparkle = true;
    await wait(1200);
    hideBubbles();
    await shot('qa-bamboo-night');

    console.log('MEMORY_SHOTS_DONE');
  } catch (e) {
    console.error('MEMORY_SHOTS_ERROR', e && e.stack || e);
  }
  if (bubbleWatch) clearInterval(bubbleWatch);
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Customize walkthrough (PET_DEMO=customize): first-open character creation,
// live preview updates, confirm onto desktop, later restyle / invite without wipe.
// ---------------------------------------------------------------------------
export async function runCustomizeVideo() {
  const mark = (label) => console.log('CUSTOMIZE_MARK', label, Date.now());
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1600);
    mark('customize-open');
    demoCaption('First launch — customize your pet');
    await wait(1600);

    if (!App._pickerSelect) throw new Error('customize UI missing');

    // Species turnthrough with live preview
    App._pickerSelect('mochi');
    if (App._customizeColorway) App._customizeColorway('default');
    await wait(900);
    mark('mochi-classic');

    App._pickerSelect('lumi');
    if (App._customizeColorway) App._customizeColorway('blush');
    if (App._customizeName) App._customizeName('Lumi');
    demoCaption('Live preview · Lumi · Blush');
    await wait(1200);
    mark('lumi-blush');

    App._pickerSelect('bamboo');
    if (App._customizeColorway) App._customizeColorway('mint');
    if (App._customizeName) App._customizeName('Sprout');
    demoCaption('Live preview · Bamboo · Mint · named Sprout');
    await wait(1300);
    mark('bamboo-mint');

    App._pickerSelect('mochi');
    if (App._customizeColorway) App._customizeColorway('blush');
    if (App._customizeName) App._customizeName('Puff');
    demoCaption('Confirm — Meet Puff');
    await wait(1000);
    mark('confirm');
    await App._pickerFinish();
    await wait(1800);

    const b = App.brain;
    b.x = window.innerWidth * 0.62;
    b.y = window.innerHeight * 0.78;
    b.set('wave', 2.4);
    b.restYaw = 0.3;
    demoCaption('Puff is on the desktop · Blush look saved');
    try { playChirp(App.save.pet.species); } catch {}
    await wait(2000);
    mark('desktop');

    // Later customize without wipe
    const coinsBefore = App.save.coins;
    const invBefore = { ...App.save.inventory };
    openPanel('settings');
    await wait(700);
    demoCaption(`More → Customize look… · coins still ${coinsBefore}`);
    await wait(900);
    const cust = document.querySelector('#customizeLook');
    if (cust) cust.click();
    await wait(800);
    if (App._customizeColorway) App._customizeColorway('mint');
    if (App._customizeName) App._customizeName('Puff');
    demoCaption('Restyle without wiping progress');
    await wait(1100);
    if (App._pickerFinish) await App._pickerFinish();
    await wait(900);
    mark('restyle');

    // Invite a friend, prove purse intact
    openPanel('settings');
    await wait(500);
    const invite = document.querySelector('#inviteFriend');
    if (invite) invite.click();
    await wait(700);
    if (App._pickerSelect) App._pickerSelect('lumi');
    if (App._customizeColorway) App._customizeColorway('default');
    if (App._customizeName) App._customizeName('Lumi');
    demoCaption('Invite Lumi — coins & items stay put');
    await wait(1100);
    if (App._pickerFinish) await App._pickerFinish();
    await wait(1200);
    mark('invite');

    const okPurse = App.save.coins === coinsBefore
      && App.save.inventory.kibble === invBefore.kibble
      && App.save.inventory.twig_sword === invBefore.twig_sword;
    demoCaption(okPurse
      ? `Progress kept · ${App.save.coins} coins · Lumi on desk`
      : 'WARNING: purse changed');
    if (App.brain) {
      App.brain.x = window.innerWidth * 0.58;
      App.brain.y = window.innerHeight * 0.76;
      App.brain.set('excited', 2.2);
    }
    try { playSfx('quest'); } catch {}
    await wait(2000);
    closePanel();
    await wait(600);
    mark('done');
    console.log('CUSTOMIZE_VIDEO_DONE', { coins: App.save.coins, species: App.save.pet.species, colorway: App.save.style.colorway, okPurse });
  } catch (e) {
    console.error('CUSTOMIZE_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 400);
}

export async function runCustomizeShots() {
  const shot = async (name) => {
    await wait(150);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1400);

    if (!App._pickerSelect) throw new Error('customize UI missing');
    demoCaption('');
    App._pickerSelect('mochi');
    if (App._customizeColorway) App._customizeColorway('default');
    if (App._customizeName) App._customizeName('Mochi');
    await wait(700);
    await shot('qa-create-mochi-classic');

    App._pickerSelect('lumi');
    if (App._customizeColorway) App._customizeColorway('blush');
    if (App._customizeName) App._customizeName('Lumi');
    await wait(700);
    await shot('qa-create-lumi-blush');

    App._pickerSelect('bamboo');
    if (App._customizeColorway) App._customizeColorway('mint');
    if (App._customizeName) App._customizeName('Bamboo');
    await wait(700);
    await shot('qa-create-bamboo-mint');

    App._pickerSelect('mochi');
    if (App._customizeColorway) App._customizeColorway('blush');
    if (App._customizeName) App._customizeName('Puff');
    await wait(500);
    await shot('qa-create-ready');
    await App._pickerFinish();
    await wait(1400);

    App.brain.x = window.innerWidth * 0.62;
    App.brain.y = window.innerHeight * 0.78;
    App.brain.set('sit', 30);
    App.brain.paused = true;
    App.brain.restYaw = 0.28;
    await wait(600);
    await shot('qa-desktop-puff');

    openPanel('settings');
    await wait(500);
    await shot('qa-more-customize-btn');
    document.querySelector('#customizeLook')?.click();
    await wait(700);
    if (App._customizeColorway) App._customizeColorway('mint');
    await wait(500);
    await shot('qa-restyle');
    if (App._pickerFinish) await App._pickerFinish();
    await wait(700);
    await shot('qa-desktop-restyled');

    openPanel('settings');
    await wait(400);
    document.querySelector('#inviteFriend')?.click();
    await wait(700);
    if (App._pickerSelect) App._pickerSelect('lumi');
    if (App._customizeColorway) App._customizeColorway('default');
    await wait(500);
    await shot('qa-invite');
    if (App._pickerFinish) await App._pickerFinish();
    await wait(900);
    App.brain.x = window.innerWidth * 0.58;
    App.brain.y = window.innerHeight * 0.76;
    App.brain.set('sit', 20);
    App.brain.paused = true;
    await wait(500);
    await shot('qa-desktop-lumi');

    console.log('CUSTOMIZE_SHOTS_DONE');
  } catch (e) {
    console.error('CUSTOMIZE_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Creator walkthrough (PET_DEMO=creator): mix-and-match ears/face/coat/accent/shape.
// New filename AI-Desktop-Pet-creator.mp4 — does not overwrite customize.mp4.
// ---------------------------------------------------------------------------
export async function runCreatorVideo() {
  const mark = (label) => console.log('CREATOR_MARK', label, Date.now());
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1500);
    mark('open');
    demoCaption('Create your pet — mix ears, face, colors & shape');
    await wait(1400);
    if (!App._pickerSelect) throw new Error('creator UI missing');

    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'floppy');
      App._customizePart('face', 'round');
      App._customizePart('coat', 'cream');
      App._customizePart('accent', 'caramel');
      App._customizePart('shape', 'classic');
    }
    if (App._customizeName) App._customizeName('Puff');
    await wait(900);
    mark('mochi-classic');

    if (App._customizePart) {
      App._customizePart('ears', 'tufted');
      App._customizePart('face', 'sparkle');
      App._customizePart('coat', 'peach');
      App._customizePart('accent', 'rose');
      App._customizePart('shape', 'rounder');
    }
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Mochi remix · Tufted + Sparkle + Peach + Rounder');
    await wait(1400);
    mark('mochi-remix');

    App._pickerSelect('lumi');
    if (App._customizePart) {
      App._customizePart('ears', 'folded');
      App._customizePart('face', 'sharp');
      App._customizePart('coat', 'midnight');
      App._customizePart('accent', 'gold');
      App._customizePart('shape', 'slim');
    }
    if (App._customizeName) App._customizeName('Nova');
    if (App._customizeExpr) App._customizeExpr('frown');
    demoCaption('Lumi remix · Folded + Sharp + Midnight · frown works');
    await wait(1400);
    mark('lumi-remix');

    App._pickerSelect('bamboo');
    if (App._customizePart) {
      App._customizePart('ears', 'long');
      App._customizePart('face', 'soft');
      App._customizePart('coat', 'mintfog');
      App._customizePart('accent', 'leaf');
      App._customizePart('shape', 'fluffy');
    }
    if (App._customizeName) App._customizeName('Sprout');
    if (App._customizeExpr) App._customizeExpr('idle');
    demoCaption('Bamboo remix · Long + Soft + Mint fog + Fluffy');
    await wait(1300);
    mark('bamboo-remix');

    // Confirm a distinct Mochi
    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'perky');
      App._customizePart('face', 'tiny');
      App._customizePart('coat', 'cocoa');
      App._customizePart('accent', 'caramel');
      App._customizePart('shape', 'tall');
    }
    if (App._customizeName) App._customizeName('Bean');
    demoCaption('Meet Bean');
    await wait(900);
    mark('confirm');
    await App._pickerFinish();
    await wait(1600);

    App.brain.x = window.innerWidth * 0.62;
    App.brain.y = window.innerHeight * 0.78;
    App.brain.set('wave', 2.2);
    demoCaption('Bean on the desktop · recipe saved');
    try { playChirp(App.save.pet.species); } catch {}
    await wait(1800);
    mark('desktop');

    const coinsBefore = App.save.coins;
    const lookBefore = { ...(App.save.style.look || {}) };
    openPanel('settings');
    await wait(600);
    document.querySelector('#customizeLook')?.click();
    await wait(700);
    if (App._customizePart) {
      App._customizePart('ears', 'long');
      App._customizePart('coat', 'lavender');
      App._customizePart('shape', 'fluffy');
    }
    demoCaption('Restyle later — progress stays put');
    await wait(1100);
    if (App._pickerFinish) await App._pickerFinish();
    await wait(900);
    mark('restyle');

    const ok = App.save.coins === coinsBefore && App.save.style.look.ears === 'long';
    demoCaption(ok ? `Still ${coinsBefore} coins · look updated` : 'WARNING');
    if (App.brain) App.brain.set('excited', 2);
    try { playSfx('quest'); } catch {}
    await wait(1600);
    closePanel();
    mark('done');
    console.log('CREATOR_VIDEO_DONE', { coins: App.save.coins, look: App.save.style.look, lookBefore, ok });
  } catch (e) {
    console.error('CREATOR_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 400);
}

export async function runCreatorShots() {
  const shot = async (name) => {
    await wait(150);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1200);
    if (!App._pickerSelect) throw new Error('creator UI missing');

    const combos = [
      ['mochi', { ears: 'floppy', face: 'round', coat: 'cream', accent: 'caramel', shape: 'classic' }, 'qa-mochi-classic', 'idle'],
      ['mochi', { ears: 'tufted', face: 'sparkle', coat: 'peach', accent: 'rose', shape: 'rounder' }, 'qa-mochi-tufted-peach', 'smile'],
      ['mochi', { ears: 'perky', face: 'tiny', coat: 'cocoa', accent: 'gold', shape: 'tall' }, 'qa-mochi-perky-cocoa', 'frown'],
      ['lumi', { ears: 'folded', face: 'sharp', coat: 'midnight', accent: 'lilac', shape: 'slim' }, 'qa-lumi-folded-midnight', 'idle'],
      ['lumi', { ears: 'long', face: 'sparkle', coat: 'lavender', accent: 'gold', shape: 'fluffy' }, 'qa-lumi-long-lavender', 'smile'],
      ['bamboo', { ears: 'long', face: 'soft', coat: 'mintfog', accent: 'leaf', shape: 'fluffy' }, 'qa-bamboo-long-mint', 'idle'],
      ['bamboo', { ears: 'tufted', face: 'round', coat: 'snow', accent: 'charcoal', shape: 'classic' }, 'qa-bamboo-tufted-snow', 'frown'],
    ];
    for (const [sp, parts, name, expr] of combos) {
      App._pickerSelect(sp);
      await wait(200);
      if (App._customizePart) {
        for (const [k, v] of Object.entries(parts)) {
          // sky may be locked on create — skip if button missing
          App._customizePart(k, v);
        }
      }
      if (App._customizeExpr) App._customizeExpr(expr);
      await wait(500);
      await shot(name);
    }

    if (App._customizeName) App._customizeName('Bean');
    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'perky');
      App._customizePart('face', 'tiny');
      App._customizePart('coat', 'cocoa');
      App._customizePart('accent', 'caramel');
      App._customizePart('shape', 'tall');
    }
    await wait(400);
    await shot('qa-create-ready');
    await App._pickerFinish();
    await wait(1200);
    App.brain.x = window.innerWidth * 0.62;
    App.brain.y = window.innerHeight * 0.78;
    App.brain.set('sit', 30);
    App.brain.paused = true;
    await wait(500);
    await shot('qa-desktop-bean');

    openPanel('settings');
    await wait(400);
    await shot('qa-more-customize');
    document.querySelector('#customizeLook')?.click();
    await wait(600);
    if (App._customizePart) {
      App._customizePart('ears', 'long');
      App._customizePart('coat', 'lavender');
      App._customizePart('shape', 'fluffy');
    }
    await wait(400);
    await shot('qa-restyle-parts');
    if (App._pickerFinish) await App._pickerFinish();
    await wait(700);
    await shot('qa-desktop-restyled');

    console.log('CREATOR_SHOTS_DONE');
  } catch (e) {
    console.error('CREATOR_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Authored-parts creator walkthrough (PET_DEMO=creatorparts):
// AI-Desktop-Pet-creator-parts.mp4 — does NOT overwrite creator.mp4 / customize.mp4.
// ---------------------------------------------------------------------------
export async function runCreatorPartsVideo() {
  const mark = (label) => console.log('CREATOR_PARTS_MARK', label, Date.now());
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1400);
    mark('open');
    demoCaption('Authored parts — swap real ears & faces');
    await wait(1200);
    if (!App._pickerSelect) throw new Error('creator UI missing');

    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'floppy');
      App._customizePart('face', 'round');
      App._customizePart('coat', 'cream');
      App._customizePart('accent', 'caramel');
      App._customizePart('shape', 'classic');
    }
    if (App._customizeName) App._customizeName('Puff');
    demoCaption('Mochi · Floppy ears + Round face');
    await wait(1100);
    mark('mochi-floppy');

    if (App._customizePart) {
      App._customizePart('ears', 'perky');
      App._customizePart('face', 'sparkle');
      App._customizePart('coat', 'peach');
      App._customizePart('shape', 'rounder');
    }
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Swap → Perky ears + Sparkle face (smile)');
    await wait(1300);
    mark('mochi-perky');

    if (App._customizePart) {
      App._customizePart('ears', 'long');
      App._customizePart('face', 'tiny');
      App._customizePart('coat', 'cocoa');
      App._customizePart('shape', 'tall');
    }
    if (App._customizeExpr) App._customizeExpr('frown');
    demoCaption('Swap → Long ears + Tiny face (frown)');
    await wait(1300);
    mark('mochi-long');

    App._pickerSelect('lumi');
    if (App._customizePart) {
      App._customizePart('ears', 'folded');
      App._customizePart('face', 'sharp');
      App._customizePart('coat', 'midnight');
      App._customizePart('accent', 'gold');
      App._customizePart('shape', 'slim');
    }
    if (App._customizeName) App._customizeName('Nova');
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Lumi · Folded + Sharp (authored meshes)');
    await wait(1300);
    mark('lumi-folded');

    App._pickerSelect('bamboo');
    if (App._customizePart) {
      App._customizePart('ears', 'tufted');
      App._customizePart('face', 'soft');
      App._customizePart('coat', 'mintfog');
      App._customizePart('accent', 'leaf');
      App._customizePart('shape', 'fluffy');
    }
    if (App._customizeName) App._customizeName('Sprout');
    if (App._customizeExpr) App._customizeExpr('idle');
    demoCaption('Bamboo · Tufted + Soft + Fluffy');
    await wait(1200);
    mark('bamboo-tufted');

    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'tufted');
      App._customizePart('face', 'sparkle');
      App._customizePart('coat', 'lavender');
      App._customizePart('accent', 'rose');
      App._customizePart('shape', 'rounder');
    }
    if (App._customizeName) App._customizeName('Bean');
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Meet Bean');
    await wait(900);
    mark('confirm');
    await App._pickerFinish();
    await wait(1500);

    App.brain.x = window.innerWidth * 0.62;
    App.brain.y = window.innerHeight * 0.78;
    App.brain.set('wave', 2.2);
    demoCaption('Bean on the desktop · part recipe saved');
    try { playChirp(App.save.pet.species); } catch {}
    await wait(1700);
    mark('desktop');

    const coinsBefore = App.save.coins;
    openPanel('settings');
    await wait(500);
    document.querySelector('#customizeLook')?.click();
    await wait(700);
    if (App._customizePart) {
      App._customizePart('ears', 'folded');
      App._customizePart('face', 'sharp');
      App._customizePart('coat', 'midnight');
      App._customizePart('shape', 'slim');
    }
    if (App._customizeExpr) App._customizeExpr('frown');
    demoCaption('Restyle ears+face — coins/items stay');
    await wait(1200);
    if (App._pickerFinish) await App._pickerFinish();
    await wait(900);
    mark('restyle');

    const ok = App.save.coins === coinsBefore && App.save.style.look.ears === 'folded';
    demoCaption(ok ? `Still ${coinsBefore} coins · look updated` : 'WARNING');
    if (App.brain) App.brain.set('excited', 2);
    try { playSfx('quest'); } catch {}
    await wait(1500);
    closePanel();
    mark('done');
    console.log('CREATOR_PARTS_VIDEO_DONE', { coins: App.save.coins, look: App.save.style.look, ok });
  } catch (e) {
    console.error('CREATOR_PARTS_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 400);
}

export async function runCreatorPartsShots() {
  const shot = async (name) => {
    await wait(180);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1100);
    if (!App._pickerSelect) throw new Error('creator UI missing');

    const combos = [
      ['mochi', { ears: 'floppy', face: 'round', coat: 'cream', accent: 'caramel', shape: 'classic' }, 'qa-parts-mochi-floppy-round', 'idle'],
      ['mochi', { ears: 'perky', face: 'sparkle', coat: 'peach', accent: 'rose', shape: 'rounder' }, 'qa-parts-mochi-perky-sparkle', 'smile'],
      ['mochi', { ears: 'long', face: 'tiny', coat: 'cocoa', accent: 'gold', shape: 'tall' }, 'qa-parts-mochi-long-tiny', 'frown'],
      ['mochi', { ears: 'tufted', face: 'soft', coat: 'lavender', accent: 'lilac', shape: 'fluffy' }, 'qa-parts-mochi-tufted-soft', 'smile'],
      ['lumi', { ears: 'folded', face: 'sharp', coat: 'midnight', accent: 'gold', shape: 'slim' }, 'qa-parts-lumi-folded-sharp', 'idle'],
      ['lumi', { ears: 'floppy', face: 'sparkle', coat: 'lavender', accent: 'lilac', shape: 'fluffy' }, 'qa-parts-lumi-floppy-sparkle', 'smile'],
      ['bamboo', { ears: 'long', face: 'soft', coat: 'mintfog', accent: 'leaf', shape: 'fluffy' }, 'qa-parts-bamboo-long-soft', 'idle'],
      ['bamboo', { ears: 'tufted', face: 'round', coat: 'snow', accent: 'charcoal', shape: 'classic' }, 'qa-parts-bamboo-tufted-round', 'frown'],
      ['bamboo', { ears: 'perky', face: 'sharp', coat: 'mintfog', accent: 'leaf', shape: 'slim' }, 'qa-parts-bamboo-perky-sharp', 'smile'],
    ];
    for (const [sp, parts, name, expr] of combos) {
      App._pickerSelect(sp);
      await wait(220);
      if (App._customizePart) {
        for (const [k, v] of Object.entries(parts)) App._customizePart(k, v);
      }
      if (App._customizeExpr) App._customizeExpr(expr);
      await wait(550);
      await shot(name);
    }

    // Gear on different ears
    if (App._customizeName) App._customizeName('Bean');
    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'long');
      App._customizePart('face', 'round');
      App._customizePart('coat', 'cream');
      App._customizePart('shape', 'classic');
    }
    await wait(400);
    await shot('qa-parts-create-ready');
    await App._pickerFinish();
    await wait(1100);
    App.brain.x = window.innerWidth * 0.62;
    App.brain.y = window.innerHeight * 0.78;
    App.brain.set('sit', 30);
    App.brain.paused = true;
    await wait(500);
    await shot('qa-parts-desktop');

    // Equip a hat if possible then restyle ears
    try {
      if (App.save) {
        App.save.inventory = App.save.inventory || {};
        App.save.inventory.leaf_cap = (App.save.inventory.leaf_cap || 0) + 1;
        App.save.equipped = App.save.equipped || {};
        App.save.equipped.head = 'leaf_cap';
        if (App.model && App.model.setEquipment) App.model.setEquipment(App.save.equipped);
      }
    } catch {}
    await wait(400);
    await shot('qa-parts-gear-long');

    openPanel('settings');
    await wait(400);
    document.querySelector('#customizeLook')?.click();
    await wait(600);
    if (App._customizePart) {
      App._customizePart('ears', 'floppy');
      App._customizePart('face', 'sharp');
      App._customizePart('shape', 'rounder');
    }
    await wait(450);
    await shot('qa-parts-restyle');
    if (App._pickerFinish) await App._pickerFinish();
    await wait(700);
    await shot('qa-parts-desktop-restyled');

    console.log('CREATOR_PARTS_SHOTS_DONE');
  } catch (e) {
    console.error('CREATOR_PARTS_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Form quality pass walkthrough (PET_DEMO=creatorform):
// AI-Desktop-Pet-creator-form.mp4 — does NOT overwrite creator-parts / creator / customize.
// ---------------------------------------------------------------------------
export async function runCreatorFormVideo() {
  const mark = (label) => console.log('CREATOR_FORM_MARK', label, Date.now());
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1300);
    mark('open');
    demoCaption('Cute chibi creator — proportion-safe shapes');
    await wait(1100);
    if (!App._pickerSelect) throw new Error('creator UI missing');

    // Worst former offenders first
    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'long');
      App._customizePart('face', 'tiny');
      App._customizePart('coat', 'cocoa');
      App._customizePart('accent', 'gold');
      App._customizePart('shape', 'tall');
    }
    if (App._customizeExpr) App._customizeExpr('frown');
    if (App._customizeName) App._customizeName('Bean');
    demoCaption('Mochi · Long + Tiny + Tall — still a puppy');
    await wait(1400);
    mark('mochi-tall');

    if (App._customizePart) {
      App._customizePart('ears', 'floppy');
      App._customizePart('face', 'round');
      App._customizePart('coat', 'cream');
      App._customizePart('accent', 'caramel');
      App._customizePart('shape', 'classic');
    }
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Mochi classic · Floppy + Round');
    await wait(1100);
    mark('mochi-classic');

    App._pickerSelect('lumi');
    if (App._customizePart) {
      App._customizePart('ears', 'floppy');
      App._customizePart('face', 'sparkle');
      App._customizePart('coat', 'lavender');
      App._customizePart('accent', 'lilac');
      App._customizePart('shape', 'fluffy');
    }
    if (App._customizeName) App._customizeName('Nova');
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Lumi · Floppy + Sparkle + Fluffy — still a kitten');
    await wait(1400);
    mark('lumi-floppy');

    if (App._customizePart) {
      App._customizePart('ears', 'perky');
      App._customizePart('face', 'sharp');
      App._customizePart('coat', 'midnight');
      App._customizePart('shape', 'slim');
    }
    if (App._customizeExpr) App._customizeExpr('idle');
    demoCaption('Lumi · Perky + Sharp + Slim');
    await wait(1200);
    mark('lumi-perky');

    App._pickerSelect('bamboo');
    if (App._customizePart) {
      App._customizePart('ears', 'tufted');
      App._customizePart('face', 'round');
      App._customizePart('coat', 'snow');
      App._customizePart('accent', 'leaf');
      App._customizePart('shape', 'rounder');
    }
    if (App._customizeName) App._customizeName('Sprout');
    if (App._customizeExpr) App._customizeExpr('frown');
    demoCaption('Bamboo · Tufted + Round + Rounder — still a bunny');
    await wait(1400);
    mark('bamboo-tufted');

    if (App._customizePart) {
      App._customizePart('ears', 'long');
      App._customizePart('face', 'soft');
      App._customizePart('coat', 'mintfog');
      App._customizePart('shape', 'classic');
    }
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Bamboo classic · Long ears');
    await wait(1100);
    mark('bamboo-long');

    App._pickerSelect('mochi');
    if (App._customizePart) {
      App._customizePart('ears', 'tufted');
      App._customizePart('face', 'sparkle');
      App._customizePart('coat', 'peach');
      App._customizePart('accent', 'rose');
      App._customizePart('shape', 'fluffy');
    }
    if (App._customizeName) App._customizeName('Puff');
    if (App._customizeExpr) App._customizeExpr('smile');
    demoCaption('Meet Puff');
    await wait(900);
    mark('confirm');
    await App._pickerFinish();
    await wait(1400);

    App.brain.x = window.innerWidth * 0.62;
    App.brain.y = window.innerHeight * 0.78;
    App.brain.set('wave', 2.0);
    demoCaption('Puff on the desktop');
    try { playChirp(App.save.pet.species); } catch {}
    await wait(1600);
    mark('desktop');

    const coinsBefore = App.save.coins;
    openPanel('settings');
    await wait(450);
    document.querySelector('#customizeLook')?.click();
    await wait(650);
    if (App._customizePart) {
      App._customizePart('ears', 'perky');
      App._customizePart('face', 'tiny');
      App._customizePart('shape', 'slim');
    }
    demoCaption('Restyle — progress stays');
    await wait(1100);
    if (App._pickerFinish) await App._pickerFinish();
    await wait(800);
    mark('restyle');
    const ok = App.save.coins === coinsBefore && App.save.style.look.ears === 'perky';
    demoCaption(ok ? `Still ${coinsBefore} coins` : 'WARNING');
    try { playSfx('quest'); } catch {}
    await wait(1400);
    closePanel();
    mark('done');
    console.log('CREATOR_FORM_VIDEO_DONE', { coins: App.save.coins, look: App.save.style.look, ok });
  } catch (e) {
    console.error('CREATOR_FORM_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 400);
}

export async function runCreatorFormShots() {
  const shot = async (name) => {
    await wait(160);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1000);
    if (!App._pickerSelect) throw new Error('creator UI missing');

    const ears = ['floppy', 'perky', 'long', 'folded', 'tufted'];
    const faces = ['round', 'sparkle', 'soft', 'sharp', 'tiny'];
    const shapes = ['classic', 'rounder', 'slim', 'tall', 'fluffy'];
    const species = [
      ['mochi', { coat: 'cream', accent: 'caramel' }],
      ['lumi', { coat: 'midnight', accent: 'lilac' }],
      ['bamboo', { coat: 'snow', accent: 'leaf' }],
    ];

    // Grid A: every ear on every species (classic + round)
    for (const [sp, base] of species) {
      for (const ear of ears) {
        App._pickerSelect(sp);
        await wait(120);
        if (App._customizePart) {
          App._customizePart('ears', ear);
          App._customizePart('face', 'round');
          App._customizePart('coat', base.coat);
          App._customizePart('accent', base.accent);
          App._customizePart('shape', 'classic');
        }
        if (App._customizeExpr) App._customizeExpr('idle');
        await wait(380);
        await shot(`form-ear-${sp}-${ear}`);
      }
    }

    // Grid B: every face on every species (classic + species default ear)
    const defEar = { mochi: 'floppy', lumi: 'perky', bamboo: 'long' };
    for (const [sp, base] of species) {
      for (const face of faces) {
        App._pickerSelect(sp);
        await wait(120);
        if (App._customizePart) {
          App._customizePart('ears', defEar[sp]);
          App._customizePart('face', face);
          App._customizePart('coat', base.coat);
          App._customizePart('accent', base.accent);
          App._customizePart('shape', 'classic');
        }
        const expr = face === 'tiny' ? 'frown' : (face === 'sparkle' ? 'smile' : 'idle');
        if (App._customizeExpr) App._customizeExpr(expr);
        await wait(380);
        await shot(`form-face-${sp}-${face}`);
      }
    }

    // Grid C: every shape on every species (default ear/face)
    for (const [sp, base] of species) {
      for (const shape of shapes) {
        App._pickerSelect(sp);
        await wait(120);
        if (App._customizePart) {
          App._customizePart('ears', defEar[sp]);
          App._customizePart('face', 'round');
          App._customizePart('coat', base.coat);
          App._customizePart('accent', base.accent);
          App._customizePart('shape', shape);
        }
        if (App._customizeExpr) App._customizeExpr('idle');
        await wait(380);
        await shot(`form-shape-${sp}-${shape}`);
      }
    }

    // Former offenders
    const offenders = [
      ['mochi', { ears: 'long', face: 'tiny', coat: 'cocoa', accent: 'gold', shape: 'tall' }, 'form-fix-mochi-long-tiny-tall', 'frown'],
      ['lumi', { ears: 'floppy', face: 'sparkle', coat: 'lavender', accent: 'lilac', shape: 'fluffy' }, 'form-fix-lumi-floppy-sparkle-fluffy', 'smile'],
      ['bamboo', { ears: 'tufted', face: 'round', coat: 'snow', accent: 'charcoal', shape: 'rounder' }, 'form-fix-bamboo-tufted-round-rounder', 'frown'],
      ['mochi', { ears: 'tufted', face: 'soft', coat: 'lavender', accent: 'rose', shape: 'fluffy' }, 'form-fix-mochi-tufted-soft-fluffy', 'smile'],
      ['lumi', { ears: 'folded', face: 'sharp', coat: 'midnight', accent: 'gold', shape: 'slim' }, 'form-fix-lumi-folded-sharp-slim', 'idle'],
      ['bamboo', { ears: 'perky', face: 'sharp', coat: 'mintfog', accent: 'leaf', shape: 'tall' }, 'form-fix-bamboo-perky-sharp-tall', 'smile'],
    ];
    for (const [sp, parts, name, expr] of offenders) {
      App._pickerSelect(sp);
      await wait(150);
      if (App._customizePart) for (const [k, v] of Object.entries(parts)) App._customizePart(k, v);
      if (App._customizeExpr) App._customizeExpr(expr);
      await wait(450);
      await shot(name);
    }

    console.log('CREATOR_FORM_SHOTS_DONE');
  } catch (e) {
    console.error('CREATOR_FORM_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Walk-stand fix (PET_DEMO=walkstand): sit → stand up → walk.
// AI-Desktop-Pet-walk-stand.mp4 — does NOT overwrite earlier clips.
// ---------------------------------------------------------------------------
export async function runWalkStandVideo() {
  const mark = (label) => console.log('WALK_STAND_MARK', label, Date.now());
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1400);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(350);
      if (App._customizePart) {
        App._customizePart('ears', 'floppy');
        App._customizePart('face', 'round');
        App._customizePart('shape', 'classic');
      }
      if (App._customizeName) App._customizeName('Mochi');
      await App._pickerFinish();
    }
    await wait(500);
    const b = App.brain;
    if (!b) throw new Error('brain missing after picker');
    b.paused = false;
    b.chromeClamp = false;
    b.x = window.innerWidth * 0.38;
    b.y = window.innerHeight * 0.72;
    b.restYaw = 0.35; b.yaw = 0.35; b.targetYaw = 0.35;
    mark('sit');
    b.set('sit', 30);
    demoCaption('Sitting…');
    try { playChirp(App.save.pet.species); } catch {}
    await wait(1800);

    mark('stand-walk');
    demoCaption('Standing up to walk');
    b.set('walk', 8, { target: { x: window.innerWidth * 0.78, y: window.innerHeight * 0.72 } });
    await wait(2200);
    mark('walking');
    demoCaption('Walking upright');
    try { playSfx('walk'); } catch {}
    await wait(2200);

    // Show lie → walk too
    b.set('lie', 30);
    demoCaption('Lying down…');
    await wait(1400);
    mark('lie');
    b.set('walk', 6, { target: { x: window.innerWidth * 0.32, y: window.innerHeight * 0.72 } });
    demoCaption('Up from a lie — then walk');
    await wait(2400);
    mark('done');
    console.log('WALK_STAND_VIDEO_DONE', { state: b.state, rising: b._rising, x: b.x });
  } catch (e) {
    console.error('WALK_STAND_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 400);
}

export async function runWalkStandShots() {
  const shot = async (name) => {
    await wait(200);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1400);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(300);
      if (App._customizeName) App._customizeName('Mochi');
      await App._pickerFinish();
    }
    await wait(450);
    const b = App.brain;
    if (!b) throw new Error('brain missing after picker');
    b.paused = true;
    b.chromeClamp = false;
    b.x = window.innerWidth * 0.45;
    b.y = window.innerHeight * 0.72;
    b.restYaw = 0.35; b.yaw = 0.35; b.targetYaw = 0.35;

    b.set('sit', 30);
    for (let i = 0; i < 12; i++) App.model.update(b.update(0.05, i * 0.05), 0.05, i * 0.05);
    b.timer = 999;
    hideBubbles();
    await wait(400);
    await shot('qa-walk-sit');

    b.paused = false;
    b.set('walk', 8, { target: { x: window.innerWidth * 0.8, y: b.y } });
    // Mid rise
    App.model.update(b.update(0.08, 1), 0.08, 1);
    await wait(180);
    await shot('qa-walk-rising');

    // After rise, walking — freeze a clear mid-stride standing pose
    let last = null;
    for (let i = 0; i < 30; i++) {
      last = b.update(0.05, 2 + i * 0.05);
      App.model.update(last, 0.05, 2 + i * 0.05);
    }
    // Force a readable standing stride for the still (hips unfolded)
    last = { ...last, sit: 0, lie: 0, legAmp: 0.75, legSpeed: 12, bob: 0.1 };
    for (let i = 0; i < 8; i++) App.model.update(last, 0.04, 4 + i * 0.04);
    b.timer = 999; // keep walk; paused chooseNext would otherwise sit again
    b.paused = true;
    hideBubbles();
    console.log('WALK_STAND_POSE', { sit: last.sit, lie: last.lie, legAmp: last.legAmp, rising: b._rising });
    await wait(350);
    await shot('qa-walk-standing');

    console.log('WALK_STAND_SHOTS_DONE');
  } catch (e) {
    console.error('WALK_STAND_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Ear-clip fix (PET_DEMO=earclip): sit → stand → walk, close on ears staying out.
// AI-Desktop-Pet-ear-clip.mp4 — does NOT overwrite earlier clips.
// ---------------------------------------------------------------------------
export async function runEarClipVideo() {
  const mark = (label) => console.log('EAR_CLIP_MARK', label, Date.now());
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1400);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(350);
      if (App._customizePart) {
        App._customizePart('ears', 'floppy');
        App._customizePart('face', 'round');
        App._customizePart('shape', 'classic');
      }
      if (App._customizeName) App._customizeName('Mochi');
      await App._pickerFinish();
    }
    await wait(500);
    const b = App.brain;
    if (!b) throw new Error('brain missing after picker');
    b.paused = false;
    b.chromeClamp = false;
    // 3/4 camera-friendly placement — ears clearly visible beside the skull
    b.x = window.innerWidth * 0.42;
    b.y = window.innerHeight * 0.70;
    b.restYaw = 0.55; b.yaw = 0.55; b.targetYaw = 0.55;
    App.save.settings.size = 'large';
    try {
      const { spawnPet } = await import('./app.mjs');
      spawnPet();
    } catch {}
    await wait(200);

    mark('sit');
    b.set('sit', 30);
    demoCaption('Ears stay outside the head');
    try { playChirp(App.save.pet.species); } catch {}
    await wait(1500);

    mark('stand-walk');
    demoCaption('Sit → stand → walk');
    b.set('walk', 10, { target: { x: window.innerWidth * 0.78, y: window.innerHeight * 0.70 } });
    await wait(2400);
    mark('walking-floppy');
    demoCaption('Floppy ears — clear of the skull');
    try { playSfx('walk'); } catch {}
    await wait(2000);

    // Swap to perky mid-walk so the clip covers the worst prior offender
    if (App.model && App.model.setLook) {
      App.model.setLook({ ...(App.save.style.look || {}), ears: 'perky' });
      if (App.save.style.look) App.save.style.look.ears = 'perky';
    }
    mark('walking-perky');
    demoCaption('Perky ears — still outside');
    b.restYaw = 0.7; b.targetYaw = 0.7;
    b.set('walk', 8, { target: { x: window.innerWidth * 0.30, y: window.innerHeight * 0.70 } });
    await wait(2400);

    // Long ears + a head turn / nod
    if (App.model && App.model.setLook) {
      App.model.setLook({ ...(App.save.style.look || {}), ears: 'long' });
      if (App.save.style.look) App.save.style.look.ears = 'long';
    }
    mark('long-turn');
    demoCaption('Long ears + head turn');
    b.set('idle', 4);
    b.targetYaw = -0.55;
    await wait(900);
    b.headPitch = 0.25;
    await wait(500);
    b.headPitch = -0.15;
    await wait(500);
    b.headPitch = 0;
    b.set('walk', 6, { target: { x: window.innerWidth * 0.72, y: window.innerHeight * 0.70 } });
    await wait(2000);

    mark('done');
    const dbg = App.model && App.model._earDebug;
    console.log('EAR_CLIP_VIDEO_DONE', { state: b.state, ear: dbg, look: App.save.style && App.save.style.look });
  } catch (e) {
    console.error('EAR_CLIP_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 400);
}

export async function runEarClipShots() {
  const shot = async (name) => {
    await wait(200);
    const f = await App.api.capture(name);
    console.log('captured', f);
  };
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1400);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(300);
      if (App._customizePart) {
        App._customizePart('ears', 'floppy');
        App._customizePart('face', 'round');
        App._customizePart('shape', 'classic');
      }
      if (App._customizeName) App._customizeName('Mochi');
      await App._pickerFinish();
    }
    await wait(450);
    const b = App.brain;
    if (!b) throw new Error('brain missing after picker');
    b.paused = true;
    b.chromeClamp = false;
    b.x = window.innerWidth * 0.52;
    b.y = window.innerHeight * 0.68;
    // Side-ish 3/4 so ear attach is clearly beside the skull
    b.restYaw = 1.05; b.yaw = 1.05; b.targetYaw = 1.05;
    App.save.settings.size = 'large';
    try {
      const { spawnPet } = await import('./app.mjs');
      spawnPet();
    } catch {}
    await wait(200);

    // Mid-stride floppy walk freeze
    b.paused = false;
    b.set('walk', 8, { target: { x: window.innerWidth * 0.8, y: b.y } });
    let last = null;
    for (let i = 0; i < 28; i++) {
      last = b.update(0.05, 1 + i * 0.05);
      App.model.update(last, 0.05, 1 + i * 0.05);
    }
    last = { ...last, sit: 0, lie: 0, legAmp: 0.8, legSpeed: 12, bob: 0.1, earPerk: 0.4 };
    for (let i = 0; i < 10; i++) App.model.update(last, 0.04, 3 + i * 0.04);
    b.timer = 999;
    b.paused = true;
    hideBubbles();
    await wait(300);
    await shot('qa-ear-walk-floppy');
    console.log('EAR_CLIP_DEBUG', App.model && App.model._earDebug);

    // Perky mid-stride
    App.model.setLook({ ...(App.save.style.look || {}), ears: 'perky' });
    for (let i = 0; i < 10; i++) App.model.update(last, 0.04, 5 + i * 0.04);
    await wait(250);
    await shot('qa-ear-walk-perky');

    // Long mid-stride
    App.model.setLook({ ...(App.save.style.look || {}), ears: 'long' });
    for (let i = 0; i < 10; i++) App.model.update(last, 0.04, 7 + i * 0.04);
    await wait(250);
    await shot('qa-ear-walk-long');

    console.log('EAR_CLIP_SHOTS_DONE');
  } catch (e) {
    console.error('EAR_CLIP_SHOTS_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 300);
}


// ---------------------------------------------------------------------------
// Give / feed snacks (PET_DEMO=give): bag Give + pet-menu Give.
// AI-Desktop-Pet-give.mp4 — does NOT overwrite earlier clips.
// ---------------------------------------------------------------------------
export async function runGiveVideo() {
  const mark = (label) => console.log('GIVE_MARK', label, Date.now());
  try {
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 8, clientY: 8 }));
    await unlockSound();
    await wait(1200);
    if (App._pickerSelect) {
      App._pickerSelect('mochi');
      await wait(300);
      if (App._customizeName) App._customizeName('Mochi');
      await App._pickerFinish();
    }
    await wait(500);
    const b = App.brain;
    if (!b) throw new Error('brain missing');
    b.paused = false;
    b.chromeClamp = false;
    b.x = window.innerWidth * 0.45;
    b.y = window.innerHeight * 0.70;
    b.restYaw = 0.4; b.yaw = 0.4; b.targetYaw = 0.4;
    // Ensure apple is on hand
    App.save.inventory.apple = Math.max(2, App.save.inventory.apple || 0);
    App.save.inventory.kibble = Math.max(1, App.save.inventory.kibble || 0);

    mark('bag');
    demoCaption('Bag — tap Give on an apple');
    openPanel('bag');
    await wait(1600);
    const giveBtn = document.querySelector('[data-give="apple"]');
    if (!giveBtn) throw new Error('Give apple button missing in bag');
    mark('bag-give');
    demoCaption('Giving a Shiny Apple');
    giveBtn.click();
    try { playSfx('feed'); } catch {}
    await wait(2200);
    closePanel();
    await wait(600);

    mark('pet-menu');
    demoCaption('Right-click pet → Give');
    App.save.inventory.apple = Math.max(1, App.save.inventory.apple || 0);
    const sx = b.x, sy = b.y - 40;
    window.dispatchEvent(new MouseEvent('contextmenu', { clientX: sx, clientY: sy, bubbles: true, cancelable: true }));
    await wait(900);
    const pmGive = document.querySelector('#petMenu [data-pm-give="apple"], #petMenu [data-pm-give="kibble"]');
    if (!pmGive) throw new Error('pet menu give missing');
    mark('pet-give');
    demoCaption('Giving from the pet menu');
    pmGive.click();
    try { playSfx('feed'); } catch {}
    await wait(2200);

    mark('chat');
    demoCaption('Chat: “give him an apple”');
    App.save.inventory.apple = Math.max(1, App.save.inventory.apple || 0);
    openPanel('chat');
    await wait(700);
    await handleChat('give him an apple');
    await wait(2000);
    closePanel();
    mark('done');
    console.log('GIVE_VIDEO_DONE', { apple: App.save.inventory.apple, kibble: App.save.inventory.kibble });
  } catch (e) {
    console.error('GIVE_VIDEO_ERROR', e && e.stack || e);
  }
  if (!params.has('stay')) setTimeout(() => App.api.quit(), 400);
}
