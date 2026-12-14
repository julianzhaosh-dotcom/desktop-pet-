// Desktop overlay: scene, pet behaviour loop, interaction, stats, save, helpers.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { buildPet } from './petModel.mjs';
import { PetBrain } from './petBrain.mjs';
import { SPECIES, addXp as addXpRaw, xpToNext } from '../shared/pets.mjs';
import { FOOD_BY_ID } from '../shared/items.mjs';
import { randomSeed } from '../shared/rng.mjs';
import { fmtDuration } from '../shared/chatbot.mjs';
import { initUI, openPanel, closePanel, isPanelOpen, refreshPanel, showPicker, openTab, showPetMenu, hidePetMenu } from './ui.mjs';
import { readDemoSurfaces, convertScreenSurfaces, floorAt, hitsReservedHotspot } from './surfaces.mjs';
import { localizeDisplays, displayContaining, floorYAt } from '../shared/displays.mjs';
import { resolveHome, snapshotHomeHere, normalizeHome, defaultHome } from '../shared/home.mjs';
import { shouldSendSystemNotification, notificationShouldBeSilent } from '../shared/focus.mjs';
import { axPollIntervalSec, renderPowerMode } from '../shared/manners.mjs';
import {
  frameDelayMs, pixelRatioCap, isActiveMotion, computeOverlayBounds,
  overlayMovedEnough, viewOrigin as viewOriginOf, AUTO_IDLE_MS,
} from '../shared/power.mjs';
import { playSfx, playChirp, unlockSound, applySoundSettings } from './sound.mjs';
import {
  newTutorial, isTutorialActive, currentTutorialStep, advanceTutorial, skipTutorial, TUTORIAL_STEPS,
  ensureQuests, recordQuestEvent, feedCountsForQuest, careXpMultiplier, careLabel,
} from '../shared/quests.mjs';
import { ensureCollection, discoverGear, hasIdleBit } from '../shared/collection.mjs';
import { ensureRoster, stashActivePet, adoptPet, switchToPet, unequipFromOthers } from '../shared/roster.mjs';
import { GEAR_BY_ID } from '../shared/items.mjs';

const api = window.petAPI || {
  setIgnore() {}, forceInteractive() {}, loadSave: async () => JSON.parse(localStorage.getItem('petsave') || 'null'),
  writeSave: async (d) => localStorage.setItem('petsave', JSON.stringify(d)), getInfo: async () => ({ platform: 'web', demo: '' }),
  notify() {}, getFocusState: async () => ({ focusActive: false, source: 'unknown' }), llmChat: async () => ({ error: 'no-key' }), capture: async () => '', focus() {}, onCursor() {}, onCommand() {}, onBounds() {}, quit() {},
  hostServer: async () => ({ ok: false, error: 'no-host' }), stopServer: async () => ({ ok: true }),
  getDesktopSurfaces: async () => ({ surfaces: [], windows: [], access: 'n/a' }),
  requestWindowAccess: async () => ({ access: 'n/a' }),
  setOverlayBounds() {}, setPowerMode() {},
  setPowerMode() {},
};

export const App = {
  api, save: null, info: null, model: null, brain: null, scale: 52,
  hidden: false, tucked: false, tuckSuppressed: false, dragging: false,
  _immersive: false, _powerMode: 'normal',
};
window.App = App;

const SIZES = { small: 44, medium: 60, large: 76 };

// ---------------- save ----------------
export function newSave(species, name, opts = {}) {
  const colorway = (opts && opts.colorway) || 'default';
  const look = (opts && opts.look) || undefined;
  return {
    version: 1,
    seed: String(randomSeed()),
    createdAt: Date.now(),
    lastSeen: Date.now(),
    pet: { species, name: name || SPECIES[species].name, level: 1, xp: 0, stats: { hunger: 85, energy: 90, happy: 85 } },
    coins: 60,
    inventory: { kibble: 3, apple: 2, twig_sword: 1, pot_lid: 1 },
    equipped: {},
    roster: {},
    foundGear: { twig_sword: true, pot_lid: true },
    style: { title: 'species', colorway, idleBits: [], ...(look ? { look } : {}) },
    customized: true,
    cards: null,
    todos: [],
    reminders: [],
    timer: null,
    chatLog: [],
    tutorial: newTutorial(),
    quests: null,
    duelRecord: { wins: 0, losses: 0, streak: 0, bestStreak: 0, seasonWins: 0, seasonLosses: 0, seasonKey: '' },
    settings: { apiKey: '', baseUrl: '', model: '', serverUrl: 'ws://localhost:8787', size: 'medium', sound: true, volume: 0.7, music: false, calmMode: false, followMouse: false, perchWindows: true, idleSleep: true, tuckFullscreen: true, ownerName: '', duelStance: 'steady', duelCheer: true },
    home: { kind: 'bottom-right' },
    lastDuel: null,
  };
}

let saveTimer = null;
export function persist(immediate = false) {
  if (!App.save) return;
  stashActivePet(App.save);
  App.save.lastSeen = Date.now();
  clearTimeout(saveTimer);
  const doSave = () => api.writeSave(App.save);
  if (immediate) return doSave();
  saveTimer = setTimeout(doSave, 600);
}

export function noteGearGain(id) {
  if (!App.save || !id) return false;
  if (!discoverGear(App.save, id)) return false;
  const g = GEAR_BY_ID[id];
  toast(`📦 New in the album: ${g ? g.name : id}`);
  try { playSfx('quest'); } catch {}
  return true;
}

export function switchFriend(species, name) {
  if (!App.save) return { ok: false };
  ensureRoster(App.save);
  const coins = App.save.coins;
  const inv = App.save.inventory;
  const r = name != null ? adoptPet(App.save, species, name) : switchToPet(App.save, species);
  if (!r.ok) {
    toast(r.reason === 'not-adopted' ? 'Invite that friend first — your coins and items stay put.' : 'Could not switch friends.');
    return r;
  }
  if (App.save.coins !== coins || App.save.inventory !== inv) {
    // adopt/switch must never rewrite the shared purse
    App.save.coins = coins;
    App.save.inventory = inv;
  }
  const x = App.brain ? App.brain.x : W * 0.72;
  const y = App.brain ? App.brain.y : H * 0.82;
  spawnPet();
  if (App.brain) {
    App.brain.x = x;
    App.brain.y = y;
    App.brain.set('wave', 2.2);
    App.brain.paused = isPanelOpen();
  }
  const who = App.save.pet.name;
  if (r.adopted) {
    say(`Hi! I'm ${who}! I'll take this shift 💕`, 3500);
    toast(`${who} joined you. Coins and items are still yours.`);
  } else if (r.switched) {
    say(`Hi! I'm ${who}! Miss me?`, 3000);
    toast(`Switched to ${who}. Everything else is still here.`);
  }
  persist(true);
  refreshPanel();
  return r;
}

export function addXp(amount, reason) {
  const pet = App.save.pet;
  const mult = careXpMultiplier(pet.stats);
  amount = Math.round(Math.max(0, amount) * mult);
  const gained = addXpRaw(pet, amount);
  if (amount > 0) floatFx(`+${Math.round(amount)} XP`, { color: '#ff9a00', size: 16 });
  if (gained > 0) {
    showLevelUp(pet.level);
    say(`✨ LEVEL UP! I'm level ${pet.level} now! ✨`, 4000);
    toast(`🎉 ${pet.name} reached level ${pet.level}!`);
    App.brain && App.brain.react('levelup');
    burst(['⭐', '✨', '🎉'], 8);
  }
  persist();
  refreshPanel();
  return gained;
}

function showLevelUp(level) {
  playSfx('levelup');
  const el = document.getElementById('levelup');
  if (!el) return;
  el.classList.remove('hidden');
  el.innerHTML = `<div class="lu-card"><div class="lu-kicker">LEVEL UP</div><div class="lu-lv">${level}</div><div class="lu-sub">${App.save.pet.name} grew stronger!</div></div>`;
  clearTimeout(showLevelUp._t);
  showLevelUp._t = setTimeout(() => el.classList.add('hidden'), 2400);
}

export function noteEvent(event, n = 1) {
  if (!App.save) return null;
  if (!App.save.tutorial) App.save.tutorial = newTutorial();
  const tut = advanceTutorial(App.save.tutorial, event);
  if (tut.advanced) {
    updateCoach();
    if (tut.justFinished) {
      toast('Tutorial complete! You know the ropes 🎉');
      playSfx('quest');
      burst(['🎉', '⭐'], 6);
    }
  }
  const q = recordQuestEvent(App.save, event, n);
  if (q.justCompleted.length) {
    playSfx('quest');
    for (const c of q.justCompleted) {
      App.save.coins += c.coins;
      addXp(c.xp);
      toast(`🎯 ${c.title}! +🪙${c.coins} +⭐${c.xp}`);
    }
    if (q.allBonus) {
      App.save.coins += q.allBonus.coins;
      addXp(q.allBonus.xp);
      toast(`🌟 All daily goals done! Bonus +🪙${q.allBonus.coins} +⭐${q.allBonus.xp}`);
      burst(['🌟', '🎯'], 8);
    }
    persist();
    refreshPanel();
  } else if (tut.advanced) persist();
  return { tut, q };
}

export function updateCoach() {
  const el = document.getElementById('coach');
  if (!el || !App.save) return;
  const arena = document.getElementById('arena');
  const picker = document.getElementById('picker');
  if ((arena && !arena.classList.contains('hidden')) || (picker && !picker.classList.contains('hidden'))) {
    el.classList.add('hidden');
    return;
  }
  const step = currentTutorialStep(App.save.tutorial);
  if (!step) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const n = App.save.tutorial.step + 1;
  el.classList.remove('hidden');
  el.innerHTML = `<div class="coach-card"><div class="coach-kicker">Tip ${n} / ${TUTORIAL_STEPS.length}</div><div class="coach-text">${step.hint}</div><button type="button" class="coach-skip" data-skip-tut>Skip tips</button></div>`;
  el.querySelector('[data-skip-tut]').onclick = (e) => {
    e.stopPropagation();
    skipTutorial(App.save.tutorial);
    persist();
    updateCoach();
  };
}

export function changeStats(d) {
  const s = App.save.pet.stats;
  for (const k of ['hunger', 'energy', 'happy']) if (d[k]) s[k] = Math.max(0, Math.min(100, s[k] + d[k]));
  if (App.brain) App.brain.stats = s;
}

export function feed(foodId) {
  const f = FOOD_BY_ID[foodId];
  const inv = App.save.inventory;
  if (!f || !inv[foodId]) return false;
  const hungerBefore = App.save.pet.stats.hunger;
  inv[foodId] -= 1; if (inv[foodId] <= 0) delete inv[foodId];
  changeStats({ hunger: f.hunger, happy: f.happy, energy: f.energy });
  App.brain.react('eat');
  playSfx('feed');
  floatFx(f.icon, { size: 34, dy: -0.55 });
  setTimeout(() => { burst(['💖'], 3); say(pickLine('eat'), 2500); }, 1300);
  addXp(f.xp);
  if (feedCountsForQuest(hungerBefore)) noteEvent('feedHungry');
  noteEvent('feed');
  persist();
  return true;
}

const LINES = {
  eat: { mochi: ['Nom nom nom! Yummy! Woof!', 'Best. Snack. Ever!'], lumi: ['Acceptable. ...Very acceptable. Nya~', '*purrs while munching*'], bamboo: ['Mmm, crunchy and fresh~ thank you!', '*happy munching sounds*'] },
  click: { mochi: ['Woof! Hi!', 'Hehe, that tickles!', 'Arf! Play with me!'], lumi: ['Nya? What do you want?', 'Hmph. *secretly happy*', 'Boop received.'], bamboo: ['Oh! Hello there~', '*ears perk up*', 'Hehe~'] },
  pet: { mochi: ['*melts* Best pets ever!', 'More scratches please!'], lumi: ['*purrrrrr* ...don\'t stop.', 'Fine, you may continue. Nya~'], bamboo: ['*happy thumps*', 'That feels so nice~ 🌸'] },
  hungry: { mochi: ['My tummy is rumbling... 🍖', 'Snack time? Pretty please?'], lumi: ['Human. Food. Now. Nya.', 'I could eat a whole fish...'], bamboo: ['I\'m a little peckish... a carrot maybe? 🥕', 'Tummy says hello~'] },
  drag: { mochi: ['Wheee!', 'Whoa, I\'m flying!'], lumi: ['Put me down! ...okay this is fun.', 'Nyaaa!'], bamboo: ['Eep! Gently please~', 'Up we go!'] },
  wake: { mochi: ['*yawn* Good morning!'], lumi: ['*stretches* Mrrrow.'], bamboo: ['*rubs eyes* Oh, hello~'] },
  paw: { mochi: ['High five! Arf!', 'Paw shake!'], lumi: ['*offers a polite paw* Nya~', 'Just this once.'], bamboo: ['*lifts a paw* Nice to meet you~', 'Paw bump!'] },
  greet: { mochi: ['You\'re back! I missed you! 💕', 'Arf! Welcome home!'], lumi: ['Oh. You\'re back. ...I noticed.', 'Hmph. Hi. *purrs*'], bamboo: ['Welcome back, friend~', '*happy thump* I saved you a spot.'] },
  seek: { mochi: ['Hey... just checking you\'re still there.', 'Woof? I\'m a little lonely...'], lumi: ['...You\'ve been gone a while.', 'Hmph. I\'m not needy. Just saying hi.'], bamboo: ['Just a quiet hello~ I\'ll let you work.', 'I\'m here if you need a stretch break.'] },
};
export function pickLine(kind) {
  const arr = (LINES[kind] || {})[App.save?.pet.species] || ['...'];
  return arr[Math.floor(Math.random() * arr.length)];
}

// ---------------- scene ----------------
const canvas = document.getElementById('stage');
// Small-canvas WebGL: no MSAA, low-power GPU, capped DPR (Shimeji-light, keep 3D look).
const renderer = new THREE.WebGLRenderer({
  canvas, alpha: true, antialias: false, premultipliedAlpha: true,
  powerPreference: 'low-power',
  stencil: false, depth: true,
});
renderer.setPixelRatio(pixelRatioCap(window.devicePixelRatio || 1));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
let W = window.innerWidth, H = window.innerHeight;
const camera = new THREE.OrthographicCamera(0, W, 0, -H, -3000, 3000);
camera.position.z = 1000;
scene.add(new THREE.HemisphereLight(0xffffff, 0xffe0d0, 1.6));
const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-0.6, 1.0, 1.2); scene.add(key);
const rim = new THREE.DirectionalLight(0xfff0e0, 0.6); rim.position.set(1, 0.5, -1); scene.add(rim);

// soft blob shadow
const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const grd = g.createRadialGradient(64, 70, 2, 64, 68, 62);
  grd.addColorStop(0, 'rgba(20,16,12,0.48)');
  grd.addColorStop(0.28, 'rgba(20,16,12,0.22)');
  grd.addColorStop(0.65, 'rgba(20,16,12,0.08)');
  grd.addColorStop(1, 'rgba(20,16,12,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
scene.add(shadow);

/** Full desktop union in screen space (brain playfield). Window is only a viewport. */
function desktopBounds() {
  const info = App.info || {};
  return info.desktopBounds || info.bounds || { x: 0, y: 0, width: W, height: H };
}
function windowBounds() {
  const info = App.info || {};
  return info.bounds || { x: 0, y: 0, width: W, height: H };
}
function viewOrigin() {
  return viewOriginOf(windowBounds(), desktopBounds());
}
function toDesktop(clientX, clientY) {
  const vo = viewOrigin();
  return { x: clientX + vo.x, y: clientY + vo.y };
}
function isDemoOverlay() {
  return !!(App.info && App.info.demo);
}

function workAreaFromInfo() {
  const info = App.info || {};
  const b = desktopBounds();
  const wa = info.workArea || b;
  // Desktop-relative work area (brain playfield), not the tiny window.
  return { x: (wa.x || 0) - (b.x || 0), y: (wa.y || 0) - (b.y || 0), width: wa.width || b.width || W, height: wa.height || b.height || H };
}

function localDisplays() {
  const info = App.info || {};
  const origin = desktopBounds();
  const list = info.displays && info.displays.length
    ? info.displays
    : [{ id: 'primary', primary: true, bounds: desktopBounds(), workArea: info.workArea || desktopBounds() }];
  const loc = localizeDisplays(list, origin);
  info._localDisplays = loc;
  return loc;
}

function applyBrainDesktopFlags() {
  const b = App.brain, st = App.save && App.save.settings;
  if (!b) return;
  if (st) {
    b.calm = !!st.calmMode;
    b.followMode = !!st.followMouse;
    b.perchEnabled = st.perchWindows !== false;
    b.idleSleepEnabled = st.idleSleep !== false;
  }
  if (App.save) {
    b.perkyEars = hasIdleBit(App.save, 'perky');
    b.showoffStretch = hasIdleBit(App.save, 'showoff');
  }
  b.setWorkArea(workAreaFromInfo());
  if (b.setDisplays) b.setDisplays(localDisplays());
}

function resize() {
  W = window.innerWidth; H = window.innerHeight;
  renderer.setPixelRatio(pixelRatioCap(window.devicePixelRatio || 1));
  renderer.setSize(W, H, false);
  camera.left = 0; camera.right = W; camera.top = 0; camera.bottom = -H; camera.updateProjectionMatrix();
  if (App.brain) {
    const desk = desktopBounds();
    // Playfield = full desktop; window is only the WebGL viewport.
    App.brain.setBounds({ width: desk.width || W, height: desk.height || H });
    applyBrainDesktopFlags();
  }
}
window.addEventListener('resize', resize);
resize();

export function spawnPet() {
  if (App.model) scene.remove(App.model.root);
  const s = App.save;
  App.scale = SIZES[s.settings.size] || SIZES.medium;
  App.model = buildPet(s.pet.species, s.equipped, {
    colorway: (s.style && s.style.colorway) || 'default',
    look: (s.style && s.style.look) || undefined,
    idleSparkle: hasIdleBit(s, 'sparkle'),
  });
  App.model.root.rotation.x = 0.16; // tilt toward the viewer so we see a bit of the top
  scene.add(App.model.root);
  if (!App.brain) {
    App.brain = new PetBrain({ width: W, height: H });
    App.brain.onStateChange = onStateChange;
  }
  App.brain.scale = App.scale;
  App.brain.stats = s.pet.stats;
  App.brain.species = s.pet.species;
  App.brain.margin = App.scale * 1.6;
  applyBrainDesktopFlags();
}
export function refreshGear() { if (App.model) App.model.setEquipment(App.save.equipped); }

function lifeMuted() {
  return !!(App.hidden || App.tucked);
}

function onStateChange(state, prev) {
  if (prev === 'sleep' && state !== 'sleep') say(pickLine('wake'), 2200);
  if ((prev === 'falling' || prev === 'thrown' || prev === 'tumble') && (state === 'shake' || state === 'dizzy' || state === 'sad')) {
    try { playSfx('land'); } catch {}
  }
  if (state === 'shake') { try { playSfx('shake'); } catch {} }
  if (!lifeMuted()) {
    const species = App.save && App.save.pet && App.save.pet.species;
    if (state === 'wave') { try { playSfx('wave', species); } catch {} }
    else if (state === 'zoomies') { try { playSfx('zoomies'); } catch {} }
    else if (state === 'walk' || state === 'come') { try { playSfx('walk'); } catch {} }
  }
  if (state === 'thrown' && prev !== 'thrown') noteEvent('toss');
  if (state === 'groom' && prev !== 'groom') noteEvent('groom');
}

// ---------------- helpers: screen positions ----------------
export function petScreen() {
  const b = App.brain, S = App.scale;
  const vo = viewOrigin();
  const jump = (App.model?.pose.jump || 0) * S;
  const tall = (App.save?.pet.species === 'bamboo' ? 3.15 : 2.65) * S;
  // CSS / hit-tests are window-local; brain is desktop-relative.
  const lx = b.x - vo.x;
  const ly = b.y - vo.y;
  return { x: lx, y: ly - jump, top: ly - jump - tall, w: 2.3 * S, h: tall, headY: ly - jump - 1.9 * S };
}

const fxLayer = document.getElementById('fx');
export function floatFx(text, { color, size = 22, dx = 0, dy = -0.95 } = {}) {
  if (!App.brain) return;
  const p = petScreen();
  const el = document.createElement('div');
  el.className = 'float-fx';
  el.textContent = text;
  el.style.left = `${p.x + dx}px`;
  el.style.top = `${p.y + dy * p.h}px`;
  el.style.fontSize = `${size}px`;
  if (color) { el.style.color = color; el.style.fontWeight = '900'; el.style.textShadow = '0 0 4px white, 0 0 2px white'; }
  el.style.setProperty('--dx', `${(Math.random() - 0.5) * 60}px`);
  fxLayer.appendChild(el);
  setTimeout(() => el.remove(), 1700);
}
export function burst(icons, n = 5) {
  for (let i = 0; i < n; i++) setTimeout(() => floatFx(icons[i % icons.length], { dx: (Math.random() - 0.5) * App.scale * 2, size: 18 + Math.random() * 12 }), i * 90);
}

const bubble = document.getElementById('bubble');
let bubbleUntil = 0;
export function say(text, ms = 3500) {
  if (!text) return;
  bubble.textContent = text;
  bubble.classList.remove('hidden');
  bubble.style.animation = 'none'; void bubble.offsetWidth; bubble.style.animation = '';
  bubbleUntil = performance.now() + ms + text.length * 25;
}

const toastsEl = document.getElementById('toasts');
export function toast(text, ms = 3200) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  toastsEl.appendChild(el); setTimeout(() => el.remove(), ms);
}

// ---------------- interaction / click-through ----------------
let cursor = { x: -1, y: -1 };
let lastUserInput = performance.now();
let lastCursorForIdle = { x: -1, y: -1, t: 0 };
let lastIgnore = null;
function setIgnore(v) { if (v !== lastIgnore) { lastIgnore = v; api.setIgnore(v); } }

function overPet(x, y) {
  if (!App.brain || App.hidden || App.tucked) return false;
  // Surfaces are desktop-relative; convert the window-local cursor first.
  const d = toDesktop(x, y);
  if (hitsReservedHotspot(d.x, d.y, currentSurfaces(), 2)) return false;
  const p = petScreen();
  return x > p.x - p.w / 2 && x < p.x + p.w / 2 && y > p.top && y < p.y + 6;
}
function overUI(x, y) {
  const el = document.elementFromPoint(x, y);
  return !!(el && el.closest && el.closest('#panel, #picker, #arena, #coach, #levelup, .interactive'));
}
function noteUserInput() {
  lastUserInput = performance.now();
  if (App.brain && App.brain.userIdle) {
    App.brain.userIdle = false;
    App.brain.onUserReturn();
  }
}

function updateHover(x, y) {
  cursor = { x, y };
  if (App.brain) {
    const d = toDesktop(x, y);
    App.brain.setCursor(d);
  }
  const interactive = App.dragging || overUI(x, y) || overPet(x, y);
  setIgnore(!interactive);
  document.body.style.cursor = overPet(x, y) ? (App.dragging ? 'grabbing' : 'grab') : '';
}
api.onCursor((p) => {
  const moved = Math.hypot((p.x - cursor.x) || 0, (p.y - cursor.y) || 0) > 2;
  updateHover(p.x, p.y);
  if (moved) noteUserInput();
});
window.addEventListener('mousemove', (e) => {
  noteUserInput();
  updateHover(e.clientX, e.clientY);
  if (down) onDragMove(e);
  else if (overPet(e.clientX, e.clientY)) rub(e);
});
window.addEventListener('keydown', noteUserInput, true);
window.addEventListener('pointerdown', noteUserInput, true);

let down = null; // {x,y,t,offX,offY,moved,lx,ly,lt,vx,vy}
canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !overPet(e.clientX, e.clientY)) return;
  const now = performance.now();
  const d0 = toDesktop(e.clientX, e.clientY);
  down = { x: e.clientX, y: e.clientY, t: now, offX: App.brain.x - d0.x, offY: App.brain.y - d0.y, moved: false, lx: e.clientX, ly: e.clientY, lt: now, vx: 0, vy: 0 };
});
function onDragMove(e) {
  if (!down) return;
  if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
    down.moved = true; App.dragging = true; api.forceInteractive(true);
    if (App.brain.perch) App.brain.perch = null;
    App.brain.set('dragged', 999);
    playSfx('ui');
    if (Math.random() < 0.6) say(pickLine('drag'), 1500);
  }
  const now = performance.now();
  const dt = now - down.lt;
  // Ignore sub-frame bursts (synthetic tests) so a one-tick teleport isn't a super-throw.
  if (dt >= 12) {
    down.vx = (e.clientX - down.lx) / (dt / 1000);
    down.vy = (e.clientY - down.ly) / (dt / 1000);
    down.lx = e.clientX; down.ly = e.clientY; down.lt = now;
    App.brain._dragVx = down.vx; App.brain._dragVy = down.vy;
  }
  if (down.moved) {
    const d = toDesktop(e.clientX, e.clientY);
    App.brain.x = d.x + down.offX;
    App.brain.y = d.y + down.offY + App.scale * 0.6; // lifted
    App.brain.jumpH = 0;
  }
}
window.addEventListener('mouseup', (e) => {
  if (!down) return;
  if (down.moved) {
    App.dragging = false; api.forceInteractive(false);
    const lift = App.scale * 0.6;
    App.brain.dropFromDrag({ vx: down.vx || 0, vy: down.vy || 0, lift });
    changeStats({ happy: 1 });
    persist();
  } else {
    onPetClick(e);
  }
  down = null;
});
canvas.addEventListener('dblclick', (e) => { if (overPet(e.clientX, e.clientY)) openPanel(); });
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (overPet(e.clientX, e.clientY)) {
    // Give snacks / open bag from the pet itself (easy to miss in Bag detail)
    showPetMenu(e.clientX, e.clientY);
  } else {
    hidePetMenu();
  }
});

function onPetClick(e) {
  const b = App.brain;
  playSfx('boop');
  noteEvent('click');
  if (b.state === 'sleep') {
    b.set('stretch', 2.2); // onStateChange already says the wake line
    return;
  }
  // A click on the lower-front of the pet is a paw / high-five.
  const p = petScreen();
  const cy = e ? e.clientY : p.y;
  const cx = e ? e.clientX : p.x;
  const pawHit = cy > p.y - p.h * 0.38 && cy < p.y + 8 && Math.abs(cx - p.x) < p.w * 0.5;
  if (pawHit && e) {
    b.react('paw');
    say(pickLine('paw') || pickLine('click'), 1800);
  } else {
    b.react('click');
    say(pickLine('click'), 2000);
  }
  burst(['💕'], 2);
  changeStats({ happy: 2 });
  clicksToday();
}
let clickXpBudget = { day: '', n: 0 };
function clicksToday() {
  const d = new Date().toDateString();
  if (clickXpBudget.day !== d) clickXpBudget = { day: d, n: 0 };
  if (clickXpBudget.n++ < 20) addXp(1);
}

// rubbing the cursor back & forth over the pet = petting
let rubDist = 0, rubLast = null, rubReset = 0, lastPet = 0;
function rub(e) {
  const now = performance.now();
  if (now - rubReset > 1500) { rubDist = 0; rubReset = now; }
  if (rubLast) rubDist += Math.hypot(e.clientX - rubLast.x, e.clientY - rubLast.y);
  rubLast = { x: e.clientX, y: e.clientY };
  if (rubDist > 420 && now - lastPet > 2500) {
    lastPet = now; rubDist = 0;
    App.brain.react('pet');
    playSfx('pet');
    say(pickLine('pet'), 2200);
    burst(['💖', '✨'], 5);
    changeStats({ happy: 6 });
    addXp(2);
    noteEvent('pet');
  }
}

export function isVisuallyHidden() { return !!(App.hidden || App.tucked); }

export function applyVisibility() {
  const vis = !isVisuallyHidden();
  if (App.model) App.model.root.visible = vis;
  if (typeof shadow !== 'undefined' && shadow) shadow.visible = vis;
  if (!vis) {
    const bubble = document.getElementById('bubble');
    if (bubble) bubble.classList.add('hidden');
  }
}

export function setUserHidden(on) {
  App.hidden = !!on;
  if (App.hidden) App.tucked = false;
  if (!App.hidden && App._immersive && App.save && App.save.settings && App.save.settings.tuckFullscreen !== false) {
    // User explicitly showed the pet during an immersive app — stay visible until it ends.
    App.tuckSuppressed = true;
  }
  applyVisibility();
}

function updateTuckFromImmersive() {
  const want = !!(App.save && App.save.settings && App.save.settings.tuckFullscreen !== false);
  const immersive = !!(App._immersive || App._forceImmersive);
  if (!immersive) App.tuckSuppressed = false;
  const shouldTuck = want && immersive && !App.hidden && !App.tuckSuppressed;
  if (shouldTuck !== !!App.tucked) {
    App.tucked = shouldTuck;
    applyVisibility();
    if (App.tucked) toast('Tucking away until fullscreen is done');
  }
}
App.updateTuckFromImmersive = updateTuckFromImmersive;
App.setUserHidden = setUserHidden;

api.onCommand((cmd) => {
  if (!App.save) return;
  if (cmd === 'panel') return isPanelOpen() ? closePanel() : openPanel();
  if (cmd.startsWith('tab:')) { openPanel(); return openTab(cmd.slice(4)); }
  if (cmd === 'summon') summonToCursor();
  if (cmd === 'go-home') goHome();
  if (cmd === 'set-home') setHomeHere();
  if (cmd === 'toggle-hide') {
    setUserHidden(!App.hidden);
    toast(App.hidden ? 'Hidden — I\'ll rest until you show me' : 'I\'m back');
  }
  if (cmd === 'toggle-tuck') {
    App.save.settings.tuckFullscreen = App.save.settings.tuckFullscreen === false;
    persist();
    updateTuckFromImmersive();
    toast(App.save.settings.tuckFullscreen !== false
      ? 'I\'ll tuck away in fullscreen or a game'
      : 'I\'ll stay visible in fullscreen');
  }
  if (cmd === 'toggle-calm') {
    App.save.settings.calmMode = !App.save.settings.calmMode;
    applyBrainDesktopFlags(); persist();
    toast(App.save.settings.calmMode ? 'Calm mode on — I\'ll head home and stay out of the way' : 'Calm mode off');
    if (App.save.settings.calmMode && App.brain) goHome({ quiet: true });
  }
  if (cmd === 'toggle-follow') {
    App.save.settings.followMouse = !App.save.settings.followMouse;
    applyBrainDesktopFlags(); persist();
    toast(App.save.settings.followMouse ? 'Following the cursor' : 'Stopped following');
  }
  if (cmd === 'mute') {
    App.save.settings.sound = !App.save.settings.sound;
    applySoundSettings(App.save.settings);
    persist();
    toast(App.save.settings.sound ? 'Sound on' : 'Sound muted');
  }
});
api.onBounds((b) => {
  if (b && App.info) {
    if (b.bounds) App.info.bounds = b.bounds;
    else if (b.width) App.info.bounds = b;
    if (b.desktopBounds) App.info.desktopBounds = b.desktopBounds;
    if (b.workArea) App.info.workArea = b.workArea;
    if (b.displays) App.info.displays = b.displays;
    if (b.cursorDisplay) App.info.cursorDisplay = b.cursorDisplay;
    if (b.focusActive != null) App.info.focusActive = b.focusActive;
  }
  resize();
});



function layoutForHome() {
  return {
    displays: localDisplays(),
    surfaces: (App.brain && App.brain.surfaces) || [],
    bounds: { x: 0, y: 0, width: W, height: H },
    W, H,
    current: App.brain ? { x: App.brain.x, y: App.brain.y } : { x: W * 0.7, y: H * 0.8 },
  };
}

export function goHome(opts = {}) {
  if (!App.save || !App.brain) return;
  if (App.hidden) setUserHidden(false);
  if (App.tucked) { App.tuckSuppressed = true; App.tucked = false; applyVisibility(); }
  const target = resolveHome(App.save.home, layoutForHome());
  const b = App.brain;
  if (b.perch && b.perch.id !== target.perchId) b.perch = null;
  const dx = target.x - b.x, dy = target.y - b.y;
  const dist = Math.hypot(dx, dy);
  if (target.perchId) {
    b.x = target.x;
    b.mountSurface(target.perchId, { sit: true, scoot: dist > 40 });
    b.set('sit', 8);
  } else if (dist > 24) {
    const speed = Math.max(160, Math.min(260, dist / 1.2));
    b.set('walk', Math.max(0.8, Math.min(3.2, dist / speed)), { target: { x: target.x, y: target.y } });
    b.pending = 'sit';
  } else {
    b.x = target.x; b.y = target.y;
    b.set('sit', 8);
  }
  if (!opts.quiet) say('Heading home 💕', 2200);
}

export function setHomeHere() {
  if (!App.save || !App.brain) return;
  const perch = App.brain.perch;
  const surf = perch && (App.brain.surfaces || []).find((x) => x.id === perch.id);
  App.save.home = snapshotHomeHere({
    x: App.brain.x, y: App.brain.y,
    perch: surf ? { id: surf.id, kind: surf.kind } : null,
    displays: localDisplays(),
  });
  persist();
  toast('Home set. Calm and Go home will come here.');
}

export function summonToCursor() {
  if (!App.save || !App.brain) return;
  if (App.hidden) setUserHidden(false);
  if (App.tucked) { App.tuckSuppressed = true; App.tucked = false; applyVisibility(); }
  const displays = localDisplays();
  const src = (Number.isFinite(cursor.x) && cursor.x >= 0) ? cursor : ((App.brain && App.brain.cursor) || cursor);
  const pt = { x: src.x, y: src.y };
  const d = (pt.x >= 0 ? displayContaining(pt, displays) : null) || displays[0];
  const wa = (d && (d.workArea || d.bounds)) || { x: 0, y: 0, width: W, height: H };
  let x = Number.isFinite(pt.x) && pt.x >= 0 ? pt.x : (wa.x || 0) + (wa.width || W) / 2;
  const floor = d ? floorYAt(x, displays, H) : H * 0.8;
  let y = Number.isFinite(pt.y) && pt.y >= 0 ? Math.min(floor, Math.max((wa.y || 0) + 40, pt.y + 8)) : floor;
  // Prefer the floor of that display so we don't sit mid-window unless the cursor is on a perch.
  if (pt.y < floor - 80) y = floor;
  const b = App.brain;
  if (b.perch) b.perch = null;
  const dist = Math.hypot(x - b.x, y - b.y);
  if (dist > 28) b.comeToCursor({ x, y });
  else { b.x = x; b.y = y; b.set('wave', 2.2); }
  say('You called? 💕', 2200);
}

async function notifyQuiet(kind, title, body) {
  try {
    const silent = notificationShouldBeSilent(kind);
    let focusActive = !!(App.info && App.info.focusActive);
    if (api.getFocusState) {
      const st = await api.getFocusState();
      if (st && st.focusActive) focusActive = true;
      if (App.info) App.info.focusActive = focusActive;
    }
    if (!shouldSendSystemNotification({ focusActive, kind })) return;
    if (api.notify.length >= 3) api.notify(title, body, { silent, kind });
    else api.notify(title, body);
  } catch {}
}

function timeOfDayPalette(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 5 && h < 8) return { name: 'dawn', hemi: 0xffe2c8, ground: 0xffc9a8, key: 0xffe8d4, keyI: 1.45, rim: 0xffd0b0, rimI: 0.7 };
  if (h >= 8 && h < 17) return { name: 'day', hemi: 0xffffff, ground: 0xffe0d0, key: 0xffffff, keyI: 1.6, rim: 0xfff0e0, rimI: 0.6 };
  if (h >= 17 && h < 20) return { name: 'dusk', hemi: 0xffd4c0, ground: 0xc9a0d8, key: 0xffc09a, keyI: 1.25, rim: 0xb9a6ff, rimI: 0.85 };
  return { name: 'night', hemi: 0xc9d4f0, ground: 0x6a70a0, key: 0xd8e4ff, keyI: 1.05, rim: 0x8aa0ff, rimI: 0.75 };
}

export function applyTimeOfDay(date = new Date()) {
  const hour = (App._clockHour != null) ? App._clockHour : date.getHours();
  const p = timeOfDayPalette(hour);
  App._tod = p;
  try {
    const hemi = scene.children.find((c) => c.isHemisphereLight);
    if (hemi) { hemi.color.setHex(p.hemi); hemi.groundColor.setHex(p.ground); hemi.intensity = p.name === 'night' ? 1.25 : 1.6; }
    if (typeof key !== 'undefined' && key && key.color) { key.color.setHex(p.key); key.intensity = p.keyI; }
    if (typeof rim !== 'undefined' && rim && rim.color) { rim.color.setHex(p.rim); rim.intensity = p.rimI; }
  } catch {}
}

// ---------------- reminders / timer ----------------
const scheduled = new Map();
export function scheduleReminders() {
  for (const t of scheduled.values()) clearTimeout(t);
  scheduled.clear();
  for (const r of App.save.reminders || []) {
    const ms = Math.max(0, r.dueAt - Date.now());
    scheduled.set(r.id, setTimeout(() => fireReminder(r), Math.min(ms, 2 ** 31 - 1)));
  }
}
function fireReminder(r) {
  App.save.reminders = App.save.reminders.filter((x) => x.id !== r.id);
  App.brain.set('happy', 2.2);
  say(`⏰ Reminder: ${r.what}!`, 8000);
  notifyQuiet('reminder', `${App.save.pet.name} reminds you`, r.what);
  addXp(5);
  persist();
  refreshPanel();
}
export function addReminder(ms, what) {
  const r = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dueAt: Date.now() + ms, what };
  App.save.reminders.push(r);
  scheduleReminders();
  persist();
  return r;
}
export function startTimer(ms, label) {
  App.save.timer = { endAt: Date.now() + ms, label, total: ms };
  persist();
}
function checkTimer() {
  const t = App.save.timer;
  if (!t) return;
  if (Date.now() >= t.endAt) {
    App.save.timer = null;
    App.brain.set('excited', 2.5);
    say(`⏰ ${t.label} done! (${fmtDuration(t.total)}) Great job!`, 7000);
    notifyQuiet('timer', `${t.label} finished`, `${fmtDuration(t.total)} is up!`);
    burst(['🎉', '⭐'], 6);
    addXp(Math.min(30, 5 + Math.round(t.total / 60000)));
    persist();
  }
}

// ---------------- stats decay ----------------
const PER_HOUR = { hunger: -9, happy: -5, energyAwake: -7, energySleep: 35 };
function tickStats(dtSec) {
  const s = App.save.pet.stats;
  const h = dtSec / 3600;
  const sleeping = App.brain && App.brain.state === 'sleep';
  s.hunger = Math.max(0, s.hunger + PER_HOUR.hunger * h);
  s.happy = Math.max(0, Math.min(100, s.happy + (PER_HOUR.happy * (s.hunger < 25 ? 2 : 1)) * h));
  s.energy = Math.max(0, Math.min(100, s.energy + (sleeping ? PER_HOUR.energySleep : PER_HOUR.energyAwake) * h));
}
export function applyOfflineDecay() {
  const s = App.save.pet.stats;
  const hrs = Math.min(48, Math.max(0, (Date.now() - (App.save.lastSeen || Date.now())) / 3600e3));
  if (hrs <= 0) return;
  s.hunger = Math.max(10, s.hunger + PER_HOUR.hunger * hrs * 0.6);
  s.happy = Math.max(15, s.happy + PER_HOUR.happy * hrs * 0.5);
  s.energy = Math.min(100, s.energy + 10 * hrs); // rested while you were away
}

// ---------------- main loop ----------------
const chip = document.getElementById('statusChip');
let last = performance.now();
let statAcc = 0, zzzAcc = 0, hungryAcc = 0, saveAcc = 0, surfAcc = 0, seekAcc = 0, chirpAcc = 0;
let cachedOsSurfaces = [];
let osSurfacePoll = 0;

export function currentSurfaces() {
  return [...readDemoSurfaces(), ...cachedOsSurfaces];
}

async function pollOsSurfaces() {
  if (App.info && App.info.demo) {
    const fs = document.querySelector('.demo-fullscreen');
    const demoImmersive = !!(App._forceImmersive || (fs && !fs.classList.contains('hidden')));
    if (demoImmersive !== !!App._immersive) {
      App._immersive = demoImmersive;
      updateTuckFromImmersive();
    }
    return;
  }
  if (!api.getDesktopSurfaces) return;
  if (App.hidden) return;
  try {
    const payload = await api.getDesktopSurfaces();
    App._surfaceAccess = payload && payload.access;
    const perchOn = !(App.save && App.save.settings && App.save.settings.perchWindows === false);
    cachedOsSurfaces = perchOn ? convertScreenSurfaces(payload, desktopBounds()) : [];
    const next = !!(payload && payload.immersive);
    if (next !== !!App._immersive) {
      App._immersive = next;
      updateTuckFromImmersive();
    }
  } catch { /* optional, degrade gracefully */ }
}

function desiredPowerMode() {
  const st = App.brain && App.brain.state;
  const recent = (performance.now() - lastUserInput) < AUTO_IDLE_MS;
  const panelOpen = (() => { try { return isPanelOpen(); } catch { return false; } })();
  const menuOpen = !!(document.getElementById('petMenu') && !document.getElementById('petMenu').classList.contains('hidden'));
  const active = !!(App.dragging || panelOpen || menuOpen || recent || isActiveMotion(st) || (App.brain && App.brain._rising));
  return renderPowerMode({
    hidden: !!App.hidden,
    tucked: !!App.tucked,
    asleep: st === 'sleep',
    calm: !!(App.brain && App.brain.calm),
    active,
  });
}

function scheduleFrame() {
  const mode = App._powerMode || 'idle';
  const period = frameDelayMs(mode); // always > 0 — never uncapped vsync
  if (App._powerTimer) { clearTimeout(App._powerTimer); App._powerTimer = null; }
  const elapsed = performance.now() - (App._frameStartedAt || 0);
  const wait = Math.max(0, period - elapsed);
  App._powerTimer = setTimeout(() => {
    App._frameStartedAt = performance.now();
    App._raf = requestAnimationFrame(frame);
  }, wait);
}

/** Hop the tiny always-on-top window around the pet (Shimeji-style). */
function syncOverlayWindow() {
  if (isDemoOverlay() || !api.setOverlayBounds || !App.brain) return;
  const now = performance.now();
  if (App._overlayAt && now - App._overlayAt < 120) return; // don't spam setBounds (SetWindowPos is expensive)
  App._overlayAt = now;
  const desk = desktopBounds();
  const winB = windowBounds();
  const petSX = desk.x + App.brain.x;
  const petSY = desk.y + App.brain.y;
  const S = App.scale || 60;
  const uiBoxes = [];
  const panelEl = document.getElementById('panel');
  if (panelEl && !panelEl.classList.contains('hidden')) {
    const r = panelEl.getBoundingClientRect();
    uiBoxes.push({ x: winB.x + r.left, y: winB.y + r.top, width: r.width, height: r.height });
  }
  const menuEl = document.getElementById('petMenu');
  if (menuEl && !menuEl.classList.contains('hidden')) {
    const r = menuEl.getBoundingClientRect();
    uiBoxes.push({ x: winB.x + r.left, y: winB.y + r.top, width: r.width, height: r.height });
  }
  const bubble = document.getElementById('bubble');
  if (bubble && !bubble.classList.contains('hidden')) {
    const r = bubble.getBoundingClientRect();
    uiBoxes.push({ x: winB.x + r.left, y: winB.y + r.top, width: r.width, height: r.height });
  }
  const next = computeOverlayBounds({
    petScreenX: petSX,
    petScreenY: petSY,
    petRadius: Math.max(70, S * 1.35),
    uiBoxes,
    desktop: desk,
  });
  if (!overlayMovedEnough(App._lastOverlay, next)) return;
  App._lastOverlay = next;
  api.setOverlayBounds(next);
}

function applyPowerMode(mode) {
  if (App._powerMode === mode) return;
  App._powerMode = mode;
  if (api.setPowerMode) api.setPowerMode(mode);
}

function frame(now) {
  const mode = desiredPowerMode();
  applyPowerMode(mode);
  const rawDt = (now - last) / 1000;
  last = now;
  const dt = Math.min(mode === 'slow' || mode === 'hidden' ? 0.12 : mode === 'idle' ? 0.05 : 0.05, Math.max(0, rawDt));
  const t = now / 1000;
  const visuallyHidden = isVisuallyHidden();
  if (!App._todAt || now - App._todAt > 30000) { App._todAt = now; applyTimeOfDay(); }
  if (App.model && App.brain && App.save) {
    applyBrainDesktopFlags();
    App.brain.setSurfaces(currentSurfaces());
    const pose = App.brain.update(dt, t);
    if (App.model) {
      App.model.lovedSparkle = careLabel(App.save.pet.stats) === 'Loved';
    }
    App.model.update(pose, dt, t);
    const S = App.scale;
    const vo = viewOrigin();
    const lx = App.brain.x - vo.x;
    const ly = App.brain.y - vo.y;
    App.model.root.position.set(lx, -ly, 0);
    App.model.root.scale.setScalar(S);
    App.model.yawG.rotation.y = App.brain.yaw;
    // shadow
    const air = App.model.pose.jump * S + (App.brain.state === 'dragged' ? S * 0.6 : 0);
    const groundY = App.brain.state === 'dragged' ? ly - S * 0.6 + S * 0.6 : ly;
    shadow.position.set(lx, -groundY + 2, -500);
    const sh = Math.max(0.35, 1 - air / (S * 3));
    shadow.scale.set(S * 2.15 * sh, S * 0.62 * sh, 1);

    statAcc += dt; zzzAcc += dt; hungryAcc += dt; saveAcc += dt; surfAcc += dt; seekAcc += dt;
    if (statAcc >= 1) { tickStats(statAcc); statAcc = 0; checkTimer(); }
    if (saveAcc >= 30) { saveAcc = 0; persist(); refreshPanel(true); }
    if (surfAcc > 0.2) {
      surfAcc = 0;
      const perchId = App.brain.perch && App.brain.perch.id;
      const perchedOnOs = !!(perchId && !String(perchId).startsWith('demo-'));
      const interval = axPollIntervalSec({ hidden: !!App.hidden, tucked: !!App.tucked, perchedOnOs });
      if (interval != null) {
        osSurfacePoll += 0.2;
        if (osSurfacePoll >= interval) { osSurfacePoll = 0; pollOsSurfaces(); }
      }
    }
    if (App.brain.state === 'sleep' && zzzAcc > 1.1 && !visuallyHidden) { zzzAcc = 0; spawnZ(); }
    if (hungryAcc > 5) {
      hungryAcc = 0;
      if (!visuallyHidden && App.brain.maybeHungry(Date.now()) === 'hungry') {
        say(pickLine('hungry'), 4000);
        App.brain.react(Math.random() < 0.55 ? 'beg' : 'sad');
      }
    }
    // User-idle napping (independent of pet energy). Cursor motion in other apps counts.
    const idleFor = now - lastUserInput;
    if (App.brain.idleSleepEnabled && !App.brain.paused && !visuallyHidden) {
      if (idleFor > (App.brain.idleSleepMs || 75000) && !App.brain.userIdle) {
        App.brain.userIdle = true;
        App.brain.onUserIdle();
      } else if (idleFor > (App.brain.idleYawnMs || 45000) && idleFor < (App.brain.idleSleepMs || 75000)
          && (App.brain.state === 'idle' || App.brain.state === 'sit') && !App.brain._preYawn) {
        App.brain._preYawn = true;
        App.brain.set('yawn', 2.0);
      }
      if (idleFor < 800) App.brain._preYawn = false;
    }
    if (seekAcc > 5) {
      seekAcc = 0;
      if (App.brain.maybeSeek(Date.now()) === 'seek') {
        say(pickLine('seek'), 3500);
        try { playSfx('pet'); } catch {}
      }
    }
    // Soft paw-steps while walking; SFX self-throttles.
    if (!visuallyHidden && (App.brain.state === 'walk' || App.brain.state === 'come')) {
      try { playSfx('walk'); } catch {}
    }
    // Sparse idle chirp (life, not a nag). Calm / hide / sleep stay quiet.
    chirpAcc += dt;
    if (chirpAcc > 8) {
      chirpAcc = 0;
      const st = App.brain.state;
      const idleLike = st === 'idle' || st === 'sit' || st === 'lie';
      const quiet = visuallyHidden || lifeMuted() || App.brain.calm || App.brain.paused;
      const now = Date.now();
      if (idleLike && !quiet && (now - (App._lastIdleChirpAt || 0)) > 70000) {
        App._lastIdleChirpAt = now;
        try { playChirp(App.save.pet && App.save.pet.species); } catch {}
      }
    }
    const perchId = App.brain.perch && App.brain.perch.id;
    if (perchId !== App._lastPerchId) {
      App._lastPerchId = perchId;
      if (perchId) {
        const surfaces = currentSurfaces();
        const s = surfaces && surfaces.find((x) => x.id === perchId);
        const kind = (s && s.kind) || '';
        if (kind === 'menubar' || String(perchId).includes('menubar')) noteEvent('perchMenubar');
        if (kind === 'titlebar' || String(perchId).includes('titlebar')) noteEvent('perchWindow');
      }
    }

    const p = petScreen();
    if (!bubble.classList.contains('hidden')) {
      if (now > bubbleUntil || visuallyHidden) bubble.classList.add('hidden');
      let bx = clampX(p.x, 140);
      bubble.style.left = `${bx}px`;
      bubble.style.top = `${Math.max(70, p.top - 16)}px`;
      bubble.style.setProperty('--ax', '50%');
      // never tuck the speech bubble under an open panel: slide it to the free side and re-aim the tail
      const panelEl = document.getElementById('panel');
      if (panelEl && !panelEl.classList.contains('hidden')) {
        const pr = panelEl.getBoundingClientRect(); const bw = bubble.offsetWidth;
        let l = bx - bw / 2;
        if (l + bw > pr.left - 6 && l < pr.right + 6) {
          l = p.x >= (pr.left + pr.right) / 2 ? pr.right + 8 : pr.left - 8 - bw;
          l = Math.max(6, Math.min(W - bw - 6, l)); bx = l + bw / 2;
          bubble.style.left = `${bx}px`;
          bubble.style.setProperty('--ax', `${Math.max(18, Math.min(bw - 18, p.x - l))}px`);
        }
      }
    }
    const coach = document.getElementById('coach');
    if (coach && !coach.classList.contains('hidden') && !visuallyHidden) {
      const cw = coach.offsetWidth || 240;
      let cx = clampX(p.x, cw / 2 + 8);
      coach.style.left = `${cx}px`;
      coach.style.top = `${Math.max(16, p.top - 18)}px`;
    }
    const tm = App.save.timer;
    if (tm && !visuallyHidden) {
      const left = Math.max(0, tm.endAt - Date.now());
      const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
      chip.textContent = `⏱ ${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
      chip.style.left = `${p.x}px`; chip.style.top = `${p.y + 8}px`;
      chip.classList.remove('hidden');
    } else chip.classList.add('hidden');
  }
  if (visuallyHidden) {
    if (!App._hiddenCleared) {
      applyVisibility();
      renderer.render(scene, camera);
      App._hiddenCleared = true;
    }
  } else {
    App._hiddenCleared = false;
    applyVisibility();
    renderer.render(scene, camera);
    syncOverlayWindow();
  }
  scheduleFrame();
}
const clampX = (x, m) => Math.max(m, Math.min(W - m, x));
function spawnZ() {
  const p = petScreen();
  const el = document.createElement('div');
  el.className = 'zzz';
  el.textContent = Math.random() < 0.5 ? 'Z' : 'z';
  el.style.left = `${p.x + App.scale * 0.5}px`;
  el.style.top = `${p.y - App.scale * 1.7}px`;
  el.style.fontSize = `${16 + Math.random() * 12}px`;
  fxLayer.appendChild(el);
  setTimeout(() => el.remove(), 2700);
}

// ---------------- boot ----------------
export async function startWithSave(save) {
  App.save = save;
  if (!save.tutorial) save.tutorial = newTutorial();
  ensureRoster(save);
  ensureCollection(save);
  ensureQuests(save);
  applySoundSettings(save.settings || {});
  const demo = App.info && App.info.demo;
  const keepTut = demo === 'v5' || String(demo).startsWith('v5') || demo === 'video' || String(demo).startsWith('video');
  if (demo && !keepTut) skipTutorial(save.tutorial);
  const awayMs = Math.max(0, Date.now() - (save.lastSeen || Date.now()));
  applyOfflineDecay();
  save.home = normalizeHome(save.home);
  spawnPet();
  applyTimeOfDay();
  {
    const desk = desktopBounds();
    const wa = workAreaFromInfo();
    App.brain.x = (wa.x || 0) + (wa.width || desk.width || W) * 0.72;
    App.brain.y = (wa.y || 0) + (wa.height || desk.height || H) * 0.82;
  }
  const longAway = awayMs > 30 * 60e3;
  App.brain.set(longAway ? 'wave' : 'excited', longAway ? 2.4 : 1.5);
  scheduleReminders();
  persist(true);
  setTimeout(() => {
    if (isTutorialActive(save.tutorial)) {
      say(`Hi! I'm ${save.pet.name}! Let's play 💕`, 3500);
      updateCoach();
    } else if (longAway) {
      say(pickLine('greet'), 4500);
      updateCoach();
    } else {
      say(`Hi! I'm ${save.pet.name}! Right-click me for the menu 💕`, 4500);
      updateCoach();
    }
  }, 600);
}

window.addEventListener('pointerdown', () => unlockSound(), true);

async function boot() {
  App.info = await api.getInfo();
  if (!App.info.desktopBounds) App.info.desktopBounds = App.info.bounds;
  if (App.info.demo || /demo-wallpaper/.test(location.search)) addDemoWallpaper();
  initUI(App);
  let save = await api.loadSave();
  if (save && save.pet && SPECIES[save.pet.species]) {
    save = { ...newSave(save.pet.species), ...save, settings: { ...newSave('mochi').settings, ...(save.settings || {}) } };
    if (save.customized == null) save.customized = true; // migrating players skip first-open customize
    await startWithSave(save);
  } else {
    showPicker(async (species, name, choices = {}) => {
      await startWithSave(newSave(species, name, {
        colorway: choices.colorway || 'default',
        look: choices.look,
      }));
    }, { mode: 'create' });
  }
  requestAnimationFrame(frame);
  if (App.info.demo) {
    import('./demo.mjs').then((m) => {
      const d = App.info.demo;
      if (d === 'icon') return m.runIcon();
      if (d === 'interact') return m.runInteract();
      if (d === 'v5' || d.startsWith('v5:')) return m.runV5();
      if (d === 'video' || d.startsWith('video:')) return m.runVideo();
      if (d === 'chat' || d.startsWith('chat:')) return m.runChatVideo();
      if (d === 'actions' || d.startsWith('actions:') || d === 'react' || d.startsWith('react:')) return m.runActionsVideo();
      if (d === 'actionshots' || d.startsWith('actionshots:')) return m.runActionShots();
      if (d === 'desktop' || d.startsWith('desktop:')) return m.runDesktopVideo();
      if (d === 'desktopshots' || d.startsWith('desktopshots:')) return m.runDesktopShots();
      if (d === 'presence' || d.startsWith('presence:')) return m.runPresenceVideo();
      if (d === 'presenceshots' || d.startsWith('presenceshots:')) return m.runPresenceShots();
      if (d === 'sounds' || d.startsWith('sounds:')) return m.runSoundsVideo();
      if (d === 'soundshots' || d.startsWith('soundshots:')) return m.runSoundShots();
      if (d === 'collection' || d.startsWith('collection:')) return m.runCollectionVideo();
      if (d === 'collectionshots' || d.startsWith('collectionshots:')) return m.runCollectionShots();
      if (d === 'memory' || d.startsWith('memory:')) return m.runMemoryVideo();
      if (d === 'memoryshots' || d.startsWith('memoryshots:')) return m.runMemoryShots();
      if (d === 'customize' || d.startsWith('customize:')) return m.runCustomizeVideo();
      if (d === 'customizeshots' || d.startsWith('customizeshots:')) return m.runCustomizeShots();
      if (d === 'creator' || d.startsWith('creator:')) return m.runCreatorVideo();
      if (d === 'creatorshots' || d.startsWith('creatorshots:')) return m.runCreatorShots();
      if (d === 'creatorparts' || d.startsWith('creatorparts:')) return m.runCreatorPartsVideo();
      if (d === 'creatorpartsshots' || d.startsWith('creatorpartsshots:')) return m.runCreatorPartsShots();
      if (d === 'creatorform' || d.startsWith('creatorform:')) return m.runCreatorFormVideo();
      if (d === 'creatorformshots' || d.startsWith('creatorformshots:')) return m.runCreatorFormShots();
      if (d === 'walkstand' || d.startsWith('walkstand:')) return m.runWalkStandVideo();
      if (d === 'walkstandshots' || d.startsWith('walkstandshots:')) return m.runWalkStandShots();
      if (d === 'earclip' || d.startsWith('earclip:')) return m.runEarClipVideo();
      if (d === 'earclipshots' || d.startsWith('earclipshots:')) return m.runEarClipShots();
      if (d === 'give' || d.startsWith('give:')) return m.runGiveVideo();
      if (d.startsWith('online')) return m.runOnline(d);
      return m.runDemo(d);
    });
  }
}

function addDemoWallpaper() {
  document.body.classList.add('demo-wallpaper');
  const demo = (App.info && App.info.demo) || '';
  const dual = /^(memory|memoryshots)/.test(demo) || /demo-dual/.test(location.search);
  if (dual) {
    document.body.classList.add('demo-dual');
    App.info.bounds = { x: 0, y: 0, width: 1280, height: 800 };
    App.info.displays = [
      { id: 'left', primary: true, bounds: { x: 0, y: 0, width: 640, height: 800 }, workArea: { x: 0, y: 28, width: 640, height: 712 } },
      { id: 'right', primary: false, bounds: { x: 640, y: 0, width: 640, height: 800 }, workArea: { x: 640, y: 28, width: 640, height: 712 } },
    ];
  }
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="demo-menubar"><span class="demo-apple"></span><span>Finder</span><span>File</span><span>Edit</span><span>View</span><span>Window</span><span>Help</span>
      <div class="demo-notch"></div>
      <span class="demo-menu-right">Tue 6:19 PM</span>
    </div>
    <div class="demo-icons"><div><span>📁</span>Projects</div><div><span>📝</span>Notes.txt</div><div><span>🖼️</span>Photos</div><div><span>🗑️</span>Trash</div></div>
    <div class="demo-window"><div class="bar"><i></i><i></i><i></i><em>Quarterly plan.docx</em></div><div class="body"><strong>Quarterly plan.docx</strong><b style="width:90%"></b><b style="width:75%"></b><b style="width:82%"></b><b style="width:60%"></b><b style="width:88%"></b></div></div>
    <div class="demo-dock"><span>🧭</span><span>📬</span><span>🎵</span><span>📷</span><span>⚙️</span><span>🐾</span></div>
    <div class="demo-fullscreen hidden" id="demoFullscreen">
      <div class="demo-game-title">Star Valley</div>
      <div class="demo-game-sub">A game is filling the screen</div>
    </div>` + (dual ? `
    <div class="demo-bezel"></div>
    <div class="demo-display-label left">Display 1</div>
    <div class="demo-display-label right">Display 2</div>
    <div class="demo-menubar demo-menubar-b"><span class="demo-apple"></span><span>Finder</span><span>File</span><span>Edit</span><span>View</span>
      <span class="demo-menu-right">Tue 6:19 PM</span>
    </div>
    <div class="demo-dock demo-dock-b"><span>🧭</span><span>📬</span><span>🎵</span><span>📷</span><span>⚙️</span><span>🐾</span></div>` : '');
  document.body.insertBefore(wrap, document.body.firstChild);
  wrap.style.position = 'fixed'; wrap.style.inset = '0'; wrap.style.pointerEvents = 'none';
}

export function installDemoDisplays() {
  document.body.classList.add('demo-dual');
  App.info = App.info || {};
  App.info.bounds = { x: 0, y: 0, width: 1280, height: 800 };
  App.info.displays = [
    { id: 'left', primary: true, bounds: { x: 0, y: 0, width: 640, height: 800 }, workArea: { x: 0, y: 28, width: 640, height: 712 } },
    { id: 'right', primary: false, bounds: { x: 640, y: 0, width: 640, height: 800 }, workArea: { x: 640, y: 28, width: 640, height: 712 } },
  ];
  applyBrainDesktopFlags();
}

export { xpToNext, scene, camera, renderer };
boot();
