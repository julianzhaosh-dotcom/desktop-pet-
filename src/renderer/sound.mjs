// Lightweight synthesized SFX + an optional soft loop. No audio files, no copyrighted material.
// One-shots are short oscillators/noise with envelopes; the AudioContext is created lazily
// and resumed on the first user gesture so the overlay stays easy on CPU when quiet.

let ctx = null;
let master = null;
let enabled = true;
let volume = 0.7;
let musicOn = false;
let musicNodes = null;
let musicTimer = 0;
const lastPlayed = new Map();

function ac() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  return ctx;
}

export function unlockSound() {
  const c = ac();
  if (c && c.state === 'suspended') return c.resume().catch(() => {});
  return Promise.resolve();
}

export function applySoundSettings(settings = {}) {
  enabled = settings.sound !== false;
  volume = Math.max(0, Math.min(1, settings.volume == null ? 0.7 : Number(settings.volume)));
  musicOn = !!settings.music;
  if (master) master.gain.value = enabled ? volume : 0;
  if (musicOn && enabled && volume > 0) startMusic();
  else stopMusic();
}

function now() {
  const c = ac();
  return c ? c.currentTime : 0;
}

function envGain(t, attack, hold, release, peak = 1) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  return g;
}

function tone({ freq = 440, freq2, type = 'sine', dur = 0.12, attack = 0.008, peak = 0.18, delay = 0, filter, q = 0 } = {}) {
  if (!enabled || volume <= 0) return;
  const c = ac(); if (!c) return;
  const t = now() + delay;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (freq2 != null) o.frequency.exponentialRampToValueAtTime(Math.max(1, freq2), t + dur);
  const g = envGain(t, attack, Math.max(0, dur - attack - 0.04), 0.06 + dur * 0.15, peak);
  let node = o;
  if (filter) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(filter, t);
    if (q) f.Q.value = q;
    o.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + dur + 0.08);
  o.onended = () => { try { o.disconnect(); g.disconnect(); } catch {} };
}

function noise({ dur = 0.08, peak = 0.12, filter = 1800, type = 'lowpass', delay = 0, q = 0 } = {}) {
  if (!enabled || volume <= 0) return;
  const c = ac(); if (!c) return;
  const t = now() + delay;
  const n = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, n, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(filter, t);
  if (q) f.Q.value = q;
  const g = envGain(t, 0.004, dur * 0.25, dur * 0.7, peak);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
  src.onended = () => { try { src.disconnect(); f.disconnect(); g.disconnect(); } catch {} };
}

function throttle(name, ms) {
  const t = performance.now();
  if ((lastPlayed.get(name) || 0) + ms > t) return true;
  lastPlayed.set(name, t);
  return false;
}

const SFX = {
  ui() { if (throttle('ui', 40)) return; tone({ freq: 1400, freq2: 1800, type: 'triangle', dur: 0.04, peak: 0.07 }); },
  boop() {
    tone({ freq: 720, freq2: 420, type: 'sine', dur: 0.11, peak: 0.2 });
    tone({ freq: 1080, freq2: 640, type: 'triangle', dur: 0.08, peak: 0.08, delay: 0.02 });
  },
  pet() {
    tone({ freq: 380, freq2: 520, type: 'sine', dur: 0.22, peak: 0.14 });
    tone({ freq: 570, freq2: 740, type: 'sine', dur: 0.2, peak: 0.08, delay: 0.05 });
    tone({ freq: 860, type: 'triangle', dur: 0.12, peak: 0.05, delay: 0.1 });
  },
  card() {
    noise({ dur: 0.07, peak: 0.08, filter: 2400, type: 'highpass' });
    tone({ freq: 480, freq2: 920, type: 'triangle', dur: 0.14, peak: 0.14, delay: 0.02 });
  },
  rare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      tone({ freq: f, type: 'sine', dur: 0.22, peak: 0.16, delay: i * 0.09 });
      tone({ freq: f * 2, type: 'triangle', dur: 0.16, peak: 0.05, delay: i * 0.09 + 0.02 });
    });
  },
  equip() {
    tone({ freq: 880, freq2: 1320, type: 'sine', dur: 0.12, peak: 0.12 });
    tone({ freq: 1320, freq2: 1760, type: 'triangle', dur: 0.16, peak: 0.08, delay: 0.06 });
    tone({ freq: 1976, type: 'sine', dur: 0.18, peak: 0.06, delay: 0.1 });
  },
  feed() {
    [220, 180, 200, 160].forEach((f, i) => tone({ freq: f, type: 'square', dur: 0.07, peak: 0.07, delay: i * 0.07, filter: 700 }));
  },
  levelup() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.22, peak: 0.16, delay: i * 0.08 }));
    tone({ freq: 523, type: 'triangle', dur: 0.5, peak: 0.08, delay: 0.32 });
    tone({ freq: 784, type: 'triangle', dur: 0.5, peak: 0.06, delay: 0.32 });
    tone({ freq: 1046, type: 'sine', dur: 0.55, peak: 0.08, delay: 0.32 });
  },
  hit() {
    noise({ dur: 0.06, peak: 0.16, filter: 900 });
    tone({ freq: 180, freq2: 90, type: 'square', dur: 0.09, peak: 0.12, filter: 500 });
  },
  crit() {
    noise({ dur: 0.08, peak: 0.18, filter: 1600 });
    tone({ freq: 220, freq2: 110, type: 'square', dur: 0.1, peak: 0.12, filter: 600 });
    tone({ freq: 1320, type: 'sine', dur: 0.16, peak: 0.1, delay: 0.02 });
    tone({ freq: 1760, type: 'triangle', dur: 0.18, peak: 0.08, delay: 0.05 });
  },
  miss() {
    tone({ freq: 420, freq2: 240, type: 'triangle', dur: 0.12, peak: 0.08 });
    noise({ dur: 0.06, peak: 0.05, filter: 3000, type: 'highpass', delay: 0.02 });
  },
  skill() {
    tone({ freq: 392, freq2: 784, type: 'sine', dur: 0.22, peak: 0.14 });
    tone({ freq: 784, freq2: 1175, type: 'triangle', dur: 0.2, peak: 0.08, delay: 0.06 });
    noise({ dur: 0.1, peak: 0.06, filter: 2000, delay: 0.04 });
  },
  win() {
    [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.28, peak: 0.16, delay: 0.05 + i * 0.1 }));
    tone({ freq: 659, type: 'triangle', dur: 0.5, peak: 0.07, delay: 0.35 });
    tone({ freq: 1046, type: 'sine', dur: 0.55, peak: 0.08, delay: 0.35 });
  },
  lose() {
    [392, 349, 311, 262].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.28, peak: 0.1, delay: i * 0.12 }));
  },
  quest() {
    tone({ freq: 660, type: 'sine', dur: 0.12, peak: 0.12 });
    tone({ freq: 880, type: 'sine', dur: 0.16, peak: 0.12, delay: 0.08 });
    tone({ freq: 1320, type: 'triangle', dur: 0.22, peak: 0.08, delay: 0.16 });
  },
  fight() {
    tone({ freq: 196, type: 'triangle', dur: 0.18, peak: 0.12 });
    tone({ freq: 392, type: 'sine', dur: 0.16, peak: 0.1, delay: 0.04 });
  },
  land() {
    if (throttle('land', 180)) return;
    noise({ dur: 0.07, peak: 0.08, filter: 600 });
    tone({ freq: 180, freq2: 90, type: 'sine', dur: 0.1, peak: 0.08, filter: 400 });
  },
  shake() {
    if (throttle('shake', 200)) return;
    noise({ dur: 0.12, peak: 0.05, filter: 1800, type: 'highpass' });
    tone({ freq: 320, freq2: 180, type: 'triangle', dur: 0.12, peak: 0.06 });
  },
  yawn() {
    tone({ freq: 280, freq2: 200, type: 'sine', dur: 0.35, peak: 0.06 });
  },
  wave() {
    if (throttle('wave', 500)) return;
    noise({ dur: 0.1, peak: 0.045, filter: 2200, type: 'highpass' });
    tone({ freq: 540, freq2: 820, type: 'sine', dur: 0.14, peak: 0.1 });
    tone({ freq: 820, freq2: 500, type: 'triangle', dur: 0.12, peak: 0.06, delay: 0.08 });
  },
  zoomies() {
    if (throttle('zoomies', 1400)) return;
    noise({ dur: 0.16, peak: 0.07, filter: 1500 });
    [392, 523, 659, 784].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.09, peak: 0.09, delay: i * 0.05 }));
    tone({ freq: 220, freq2: 140, type: 'sine', dur: 0.16, peak: 0.05, delay: 0.2, filter: 500 });
  },
  walk() {
    if (throttle('walk', 340)) return;
    noise({ dur: 0.045, peak: 0.055, filter: 520 });
    tone({ freq: 150, freq2: 95, type: 'sine', dur: 0.07, peak: 0.06, filter: 300 });
  },
};

// Short original "voices" per species — not speech, not a narrator.
// Mochi: warm mid yip. Lumi: higher kitten mew. Bamboo: soft bunny mrrp.
export const CHIRPS = {
  mochi: [
    { freq: 340, freq2: 430, type: 'sine', dur: 0.09, peak: 0.13 },
    { freq: 410, freq2: 300, type: 'triangle', dur: 0.11, peak: 0.09, delay: 0.08 },
  ],
  lumi: [
    { freq: 760, freq2: 920, type: 'sine', dur: 0.1, peak: 0.11 },
    { freq: 940, freq2: 680, type: 'sine', dur: 0.13, peak: 0.08, delay: 0.07 },
  ],
  bamboo: [
    { freq: 530, freq2: 620, type: 'triangle', dur: 0.08, peak: 0.1 },
    { freq: 490, freq2: 560, type: 'sine', dur: 0.11, peak: 0.07, delay: 0.07 },
  ],
};

export function playChirp(species = 'mochi') {
  if (throttle('chirp', 1000)) return;
  const plan = CHIRPS[species] || CHIRPS.mochi;
  for (const n of plan) tone({ ...n });
}

export function playSfx(name, species) {
  if (name === 'chirp') return playChirp(species);
  if (name === 'wave') {
    const fn = SFX.wave;
    if (fn) fn();
    playChirp(species);
    return;
  }
  const fn = SFX[name];
  if (fn) fn();
}

export const SFX_NAMES = Object.keys(SFX).concat(['chirp']);

const PENTA = [392, 440, 494, 587, 659, 784];

function startMusic() {
  if (musicNodes || !enabled) return;
  const c = ac(); if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const pad = c.createOscillator();
  pad.type = 'sine';
  pad.frequency.value = 196;
  const pad2 = c.createOscillator();
  pad2.type = 'sine';
  pad2.frequency.value = 246.9;
  const g = c.createGain();
  g.gain.value = 0.0001;
  const t = c.currentTime;
  g.gain.exponentialRampToValueAtTime(0.035, t + 1.2);
  pad.connect(g); pad2.connect(g); g.connect(master);
  pad.start(); pad2.start();
  musicNodes = { pad, pad2, g, pluck: null };
  const tick = () => {
    if (!musicNodes) return;
    const f = PENTA[Math.floor(Math.random() * PENTA.length)];
    tone({ freq: f, type: 'sine', dur: 0.7, peak: 0.035, attack: 0.04 });
    musicTimer = setTimeout(tick, 1400 + Math.random() * 1600);
  };
  musicTimer = setTimeout(tick, 800);
}

function stopMusic() {
  if (musicTimer) { clearTimeout(musicTimer); musicTimer = 0; }
  if (!musicNodes) return;
  const { pad, pad2, g } = musicNodes;
  musicNodes = null;
  try {
    const t = now();
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    setTimeout(() => { try { pad.stop(); pad2.stop(); pad.disconnect(); pad2.disconnect(); g.disconnect(); } catch {} }, 500);
  } catch {}
}

export const Sound = { play: playSfx, chirp: playChirp, unlock: unlockSound, apply: applySoundSettings };
