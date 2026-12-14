// Duel arena: renders a deterministic combat replay with two 3D pets; local AI duels and online duels.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { App, say, toast, addXp, persist, changeStats, burst, noteEvent, updateCoach, noteGearGain } from './app.mjs';
import { playSfx } from './sound.mjs';
import { updateDuelRecord } from '../shared/quests.mjs';
import { buildPet, starMesh, toon } from './petModel.mjs';
import { simulateDuel, duelRewards, generateOpponent } from '../shared/combat.mjs';
import { makeFighter, SPECIES } from '../shared/pets.mjs';
import { GEAR_BY_ID, RARITIES } from '../shared/items.mjs';
import { randomSeed } from '../shared/rng.mjs';
import { refreshPanel, closePanel } from './ui.mjs';
import { iconHTML } from './thumbs.mjs';

const arenaEl = document.getElementById('arena');
let R = null; // renderer bundle
let running = null;

// Fighting-game stance: ~36° off the camera axis toward the opponent, so both faces stay in 3/4 front.
const FACE_YAW = 0.62;
const faceYaw = (side) => (side === 'a' ? FACE_YAW : -FACE_YAW);
const shortest = (d) => Math.atan2(Math.sin(d), Math.cos(d));

function ensureRenderer() {
  if (R) return R;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 900 / 600, 0.1, 100);
  camera.position.set(0, 2.35, 11.4); camera.lookAt(0, 1.15, 0);
  scene.add(new THREE.HemisphereLight(0xfff4ff, 0x6a4a8a, 1.5));
  const dl = new THREE.DirectionalLight(0xffffff, 1.7); dl.position.set(-3, 6, 6); scene.add(dl);
  const rim = new THREE.DirectionalLight(0xff9adf, 0.8); rim.position.set(3, 2, -4); scene.add(rim);
  // arena platform
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 0.6, 64), toon('#8fd16a'));
  plat.position.y = -0.3; scene.add(plat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.25, 0.12, 8, 64), toon('#f5d06b'));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
  const center = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), toon('#a7e07f'));
  center.rotation.x = -Math.PI / 2; center.position.y = 0.012; scene.add(center);
  // decorative stars: only on an arc BEHIND the pets (z < -2), so depth keeps them off faces; they twinkle instead of spinning edge-on
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * (1.1 + 0.8 * (i / 12));
    const s = starMesh(i % 3 === 0 ? 0.22 : 0.15, i % 3 === 0 ? 0.1 : 0.07, i % 2 ? '#ffd23f' : '#ff9ec4', 0.05, '#7a4a7a');
    s.position.set(Math.cos(a) * 7.2, 2.7 + Math.sin(i * 1.7) * 0.9 + Math.abs(Math.cos(a)) * 0.6, -3.2 + Math.sin(a) * 3.2);
    s.userData.twinkle = 0.8 + (i % 4) * 0.35; s.userData.phase = i * 1.3; s.userData.baseS = 1;
    scene.add(s);
  }
  // shadows
  const shTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const mkShadow = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.02; scene.add(m); return m; };
  R = { renderer, scene, camera, shadows: [mkShadow(), mkShadow()], particles: [] };
  return R;
}

let _sparkTex = null;
function sparkTexture() {
  if (_sparkTex) return _sparkTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,.95)';
  g.beginPath(); g.moveTo(32, 2); g.quadraticCurveTo(35, 29, 62, 32); g.quadraticCurveTo(35, 35, 32, 62); g.quadraticCurveTo(29, 35, 2, 32); g.quadraticCurveTo(29, 29, 32, 2); g.fill();
  _sparkTex = new THREE.CanvasTexture(c); _sparkTex.colorSpace = THREE.SRGBColorSpace;
  return _sparkTex;
}
function particle(pos, { color = '#ffd23f', vel, life = 0.8, size = 0.09, gravity = -6, star = false }) {
  let m;
  if (star) m = starMesh(size * 1.8, size * 0.8, color, 0.03, '#7a5a00');
  else {
    // glowing 4-point sparkle sprite (additive), much prettier than flat spheres on the purple arena
    m = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.scale.setScalar(size * 5.5);
  }
  m.position.copy(pos);
  R.scene.add(m);
  R.particles.push({ m, vel: vel || new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 4 + 1, (Math.random() - 0.5) * 3), life, max: life, gravity });
}
function sparks(pos, color, n = 14, opts = {}) { for (let i = 0; i < n; i++) particle(pos, { color, ...opts }); }

function hudHTML(res, you) {
  const side = (k) => res[k];
  const nm = (k) => `${SPECIES[side(k).species].emoji} ${side(k).name} <span style="opacity:.8;font-size:13px">Lv.${side(k).level}${you === k ? ' (you)' : ''}</span>`;
  return `<div class="arena-box"><canvas></canvas>
    <div class="hud"><div class="hp left"><div class="nm"><span>${nm('a')}</span></div><div class="bar"><div id="hpA" style="width:100%"></div></div><div class="num" id="hpAn">${res.a.maxHp} / ${res.a.maxHp}</div></div>
    <div class="hp right"><div class="nm"><span>${nm('b')}</span></div><div class="bar"><div id="hpB" style="width:100%"></div></div><div class="num" id="hpBn">${res.b.maxHp} / ${res.b.maxHp}</div></div></div>
    <div class="vs">VS</div>
    <div class="log" id="dlog">Get ready…</div>
    <button class="btn small secondary arena-close" id="skipBtn">Skip ⏩</button>
    <div id="dfx"></div></div>`;
}

// Play a replay. opts: { you:'a'|'b', startAt (local ms), online, onEnd(result) }
export function playDuel(result, opts = {}) {
  ensureRenderer();
  if (running) stopDuel();
  closePanel();
  arenaEl.innerHTML = hudHTML(result, opts.you || 'a');
  arenaEl.classList.remove('hidden');
  updateCoach();
  App.api.forceInteractive(true);
  const box = arenaEl.querySelector('.arena-box');
  const canvasHost = box.querySelector('canvas');
  const rect = box.getBoundingClientRect();
  R.renderer.setSize(rect.width, rect.height, false);
  R.camera.aspect = rect.width / rect.height; R.camera.updateProjectionMatrix();
  canvasHost.replaceWith(R.renderer.domElement);
  R.renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';

  const mk = (f, side) => {
    const m = buildPet(f.species, f.equipped);
    const home = new THREE.Vector3(side === 'a' ? -2.6 : 2.6, 0, 0);
    m.root.position.copy(home);
    m.yawG.rotation.y = faceYaw(side);
    R.scene.add(m.root);
    return { m, home, side, anim: null, ko: false, win: false, hopT: 0 };
  };
  const P = { a: mk(result.a, 'a'), b: mk(result.b, 'b') };
  const fx = box.querySelector('#dfx');
  const logEl = box.querySelector('#dlog');
  const hp = { a: result.a.maxHp, b: result.b.maxHp };

  const screenPos = (v) => { const p = v.clone().project(R.camera); return { x: (p.x * 0.5 + 0.5) * rect.width, y: (-p.y * 0.5 + 0.5) * rect.height }; };
  const popText = (side, text, cls) => {
    const pos = P[side].m.root.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 2.9, 0));
    const s = screenPos(pos);
    const d = document.createElement('div'); d.className = `dmg ${cls || ''}`; d.textContent = text; d.style.left = `${s.x}px`; d.style.top = `${s.y}px`;
    fx.appendChild(d); setTimeout(() => d.remove(), 1100);
  };
  const skillBanner = (text, cls = '') => { const d = document.createElement('div'); d.className = `skillname ${cls}`; d.textContent = text; fx.appendChild(d); setTimeout(() => d.remove(), 1100); };
  const setHp = (side, v) => {
    hp[side] = Math.max(0, v);
    const max = result[side].maxHp; const pct = (hp[side] / max) * 100;
    const bar = box.querySelector(side === 'a' ? '#hpA' : '#hpB');
    bar.style.width = `${pct}%`; bar.classList.toggle('low', pct < 30);
    box.querySelector(side === 'a' ? '#hpAn' : '#hpBn').textContent = `${Math.max(0, Math.round(hp[side]))} / ${max}`;
  };

  // schedule: each event gets a start time and a duration
  const timeline = [];
  let t = 0;
  for (const e of result.events) {
    const dur = e.type === 'end' ? 1.2 : (e.hits > 1 ? 0.55 : e.type === 'heal' || e.type === 'passive' ? 0.75 : 0.95);
    timeline.push({ e, at: t, dur, done: false, hitDone: false });
    t += dur;
  }
  const total = t;
  const state = { start: opts.startAt || performance.now() + 800, ended: false, banner: false, raf: 0, last: performance.now(), skipped: false };
  running = state;
  const countdownEl = document.createElement('div'); countdownEl.className = 'countdown'; box.appendChild(countdownEl);

  box.querySelector('#skipBtn').onclick = () => {
    if (state.ended) { stopDuel(); return; }
    if (opts.online) { toast('Online duels play in sync. Hang tight!'); return; }
    state.skipped = true;
  };

  const applyEventImpact = (ev) => {
    const e = ev.e;
    if (e.type === 'attack' || e.type === 'skill') {
      const tgt = P[e.target];
      tgt.m.flash = 0.18;
      tgt.hopT = 0.25;
      const hitPos = tgt.m.root.position.clone().add(new THREE.Vector3(0, 1.4, 0.3));
      playSfx(e.crit ? 'crit' : 'hit');
      sparks(hitPos, e.crit ? '#ffd23f' : '#ffffff', e.crit ? 22 : 12);
      if (e.skill === 'starfall') for (let i = 0; i < 6; i++) particle(hitPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 3 + Math.random(), 0)), { color: '#ffd23f', star: true, vel: new THREE.Vector3(0, -7, 0), gravity: -4, life: 0.7, size: 0.12 });
      if (e.skill === 'leaf_storm') for (let i = 0; i < 8; i++) particle(hitPos, { color: i % 2 ? '#6cc24a' : '#a7e07f', size: 0.1, vel: new THREE.Vector3(Math.cos(i) * 3, 2 + Math.random() * 2, Math.sin(i) * 3), gravity: -2, life: 0.9 });
      if (e.skill === 'cloud_pounce') sparks(tgt.m.root.position.clone().add(new THREE.Vector3(0, 0.3, 0)), '#ffffff', 18, { size: 0.2, gravity: 0.5, life: 0.9 });
      popText(e.target, e.crit ? `${e.dmg}!` : `${e.dmg}`, e.crit ? 'crit' : '');
      setHp('a', e.hpA); setHp('b', e.hpB);
    } else if (e.type === 'miss') {
      playSfx('miss');
      popText(e.target, 'MISS', 'miss');
      P[e.target].dodgeT = 0.4;
    }
  };

  const frame = (now) => {
    state.raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - state.last) / 1000); state.last = now;
    const tt = now / 1000;
    let el = (now - state.start) / 1000;
    if (el < 0) {
      countdownEl.textContent = Math.ceil(-el);
      logEl.textContent = opts.online ? 'Online duel starting on both screens…' : 'Get ready…';
    } else {
      if (!state.fightCalled && el >= 0) { state.fightCalled = true; if (el < 0.8) playSfx('fight'); }
      countdownEl.textContent = el < 0.6 ? 'FIGHT!' : '';
    }
    if (state.skipped) { el = total + 0.01; state.start = now - el * 1000; }

    // run timeline
    for (const ev of timeline) {
      if (el < ev.at) break;
      const local = (el - ev.at) / ev.dur;
      const e = ev.e;
      const alreadyPast = el > ev.at + ev.dur;
      if (!ev.done) {
        ev.done = true;
        logEl.textContent = e.text;
        if (!alreadyPast) {
          if (e.type === 'skill' && !e.hit) { playSfx('skill'); skillBanner(`${e.skillName}!`); }
          else if (e.type === 'attack' && !e.hit && e.attackName) skillBanner(e.attackName, 'atkname');
          if (e.type === 'heal') { popText(e.actor, `+${e.amount}`, 'heal'); setHp('a', e.hpA); setHp('b', e.hpB); sparks(P[e.actor].m.root.position.clone().add(new THREE.Vector3(0, 0.5, 0)), '#8affa0', 10, { gravity: 3, vel: null, life: 1 }); }
          if (e.type === 'passive') { skillBanner(e.text.includes('Nine') ? 'Nine Lives!' : e.text); setHp('a', e.hpA); setHp('b', e.hpB); }
        } else if (e.hpA != null) {
          setHp('a', e.hpA); setHp('b', e.hpB);
        }
        if (e.type === 'end') {
          setHp('a', e.hpA); setHp('b', e.hpB);
          const loser = e.winner === 'a' ? 'b' : 'a';
          P[loser].ko = true; P[e.winner].win = true;
          const you = opts.you || 'a';
          if (!alreadyPast) playSfx(e.winner === you ? 'win' : 'lose');
        }
        if (!alreadyPast && (e.type === 'attack' || e.type === 'skill' || e.type === 'miss')) P[e.actor].anim = { ev, kind: e.skill || 'attack' };
      }
      if (!ev.hitDone && (e.type === 'attack' || e.type === 'skill' || e.type === 'miss') && local >= 0.45) {
        ev.hitDone = true;
        if (alreadyPast) { setHp('a', e.hpA); setHp('b', e.hpB); }
        else applyEventImpact(ev);
      }
    }

    // animate pets
    for (const side of ['a', 'b']) {
      const f = P[side];
      const other = P[side === 'a' ? 'b' : 'a'];
      const pose = { legAmp: 0.12, legSpeed: 6, bob: 0.03, sit: 0, lie: 0, headTilt: 0, headPitch: 0, headYaw: 0, earPerk: 0.6, tailSpeed: 4, tailAmp: 0.5, eyeOpen: 1, happy: 0, mouth: 0, squash: 0, jump: 0, dangle: 0, weaponSwing: 0, lean: 0.04, breathe: 1.5 };
      if (el < 0 && opts.cheer) {
        pose.happy = 1;
        pose.mouth = 0.85;
        pose.earPerk = 1;
        pose.jump = Math.max(0, Math.sin((-el) * 11 + (side === 'a' ? 0 : 0.9)) * 0.16);
        if (!state.cheerBanner) { state.cheerBanner = true; skillBanner('Cheer! 🎉'); }
      }
      const pos = f.home.clone();
      const want = faceYaw(side);
      if (f.anim) {
        const ev = f.anim.ev; const local = (el - ev.at) / ev.dur;
        if (local >= 1 || local < 0) f.anim = null;
        else {
          const dir = other.home.clone().sub(f.home).normalize();
          const reach = f.home.distanceTo(other.home) - 2.3;
          const k = local < 0.45 ? easeOut(local / 0.45) : 1 - easeIn((local - 0.45) / 0.55);
          pos.addScaledVector(dir, reach * k);
          pose.legAmp = 0.8; pose.legSpeed = 18; pose.mouth = 1; pose.lean = 0.10;
          pose.weaponSwing = local < 0.45 ? -1.2 * (local / 0.45) : -1.2 + 2.2 * Math.min(1, (local - 0.45) / 0.15);
          if (f.anim.kind === 'cloud_pounce') pose.jump = Math.sin(Math.min(1, local / 0.5) * Math.PI) * 1.15;
          if (f.anim.kind === 'starfall') pose.jump = Math.sin(Math.min(1, local / 0.45) * Math.PI) * 0.55;
          // Keep a 3/4-front yaw even mid-lunge. Leaf Storm is a short flourish, not a full spin.
          if (f.anim.kind === 'leaf_storm') {
            f.m.yawG.rotation.y = want + Math.sin(local * Math.PI * 4) * 0.38;
          } else {
            const faceMore = want * 0.72; // even more toward the camera so a lunge doesn't show a back
            f.m.yawG.rotation.y += shortest(faceMore - f.m.yawG.rotation.y) * Math.min(1, dt * 10);
          }
        }
      } else {
        f.m.yawG.rotation.y += shortest(want - f.m.yawG.rotation.y) * Math.min(1, dt * 10);
      }
      if (f.hopT > 0) { f.hopT -= dt; const dir = f.home.x < 0 ? -1 : 1; pos.x += dir * Math.sin((f.hopT / 0.25) * Math.PI) * 0.35; pose.squash = 0.12; pose.happy = 0; pose.eyeOpen = 0.2; }
      if (f.dodgeT > 0) { f.dodgeT -= dt; pose.jump = Math.sin((f.dodgeT / 0.4) * Math.PI) * 0.8; pos.z -= Math.sin((f.dodgeT / 0.4) * Math.PI) * 0.6; }
      if (f.ko) { pose.lie = 1; pose.eyeOpen = 0; pose.legAmp = 0; pose.tailAmp = 0; pose.earPerk = -0.5; pose.headPitch = 0.25; }
      if (f.win) { pose.happy = 1; pose.mouth = 1; pose.jump = Math.abs(Math.sin(tt * 6)) * 0.6; pose.legAmp = 0; pose.tailAmp = 0.9; pose.tailSpeed = 8; }
      f.m.root.position.copy(pos);
      f.m.update(pose, dt, tt);
      R.shadows[side === 'a' ? 0 : 1].position.set(pos.x, 0.02, pos.z);
      const s = 1 - Math.min(0.5, (pose.jump || 0) / 3);
      R.shadows[side === 'a' ? 0 : 1].scale.set(s, s, s);
    }
    // particles
    for (let i = R.particles.length - 1; i >= 0; i--) {
      const p = R.particles[i];
      p.life -= dt;
      p.vel.y += p.gravity * dt;
      p.m.position.addScaledVector(p.vel, dt);
      if (p.m.isSprite) p.m.material.rotation += dt * 4; else p.m.rotation.z += dt * 5;
      if (p.m.material && p.m.material.opacity !== undefined && p.m.material.transparent) p.m.material.opacity = Math.max(0, p.life / p.max);
      if (p.life <= 0) { R.scene.remove(p.m); if (p.m.isSprite) p.m.material.dispose(); R.particles.splice(i, 1); }
    }
    R.scene.children.forEach((o) => { if (o.userData.twinkle) { const k = Math.sin(tt * o.userData.twinkle + o.userData.phase); o.scale.setScalar(0.85 + 0.2 * k); o.rotation.z = 0.25 * Math.sin(tt * 0.6 + o.userData.phase); } });
    // Fighting-game camera: sit in front of the pair, track their midpoint, stay slightly low so faces read clearly.
    const mid = P.a.m.root.position.clone().lerp(P.b.m.root.position, 0.5);
    const hop = Math.max(P.a.m.pose.jump || 0, P.b.m.pose.jump || 0);
    const camLook = new THREE.Vector3(mid.x * 0.35, 1.15 + hop * 0.12, mid.z * 0.35);
    const camPos = new THREE.Vector3(mid.x * 0.22, 2.35 + hop * 0.08, 11.4);
    R.camera.position.lerp(camPos, 1 - Math.exp(-dt * 3.2));
    R.camera.lookAt(camLook);
    R.renderer.render(R.scene, R.camera);

    if (!state.ended && el >= total) {
      state.ended = true;
      box.querySelector('#skipBtn').textContent = 'Close ✕';
      setTimeout(() => showBanner(), state.skipped ? 100 : 400);
    }
  };
  const showBanner = () => {
    const out = opts.onEnd ? opts.onEnd(result) : null;
    const you = opts.you || 'a';
    const won = result.winner === you;
    const rec = App.save && App.save.duelRecord;
    const streak = rec && rec.streak ? `<div class="streak">🔥 Win streak ${rec.streak}${rec.bestStreak && rec.bestStreak !== rec.streak ? ` · best ${rec.bestStreak}` : ''}</div>` : (rec && rec.bestStreak ? `<div class="streak muted">Best streak ${rec.bestStreak}</div>` : '');
    const season = rec && rec.seasonKey ? `<div class="muted">Season ${rec.seasonKey}: ${rec.seasonWins || 0}W / ${rec.seasonLosses || 0}L</div><div class="muted">Career ${rec.wins}W / ${rec.losses}L</div>` : '';
    const b = document.createElement('div'); b.className = 'banner';
    b.innerHTML = `<div class="inner"><h2>${won ? '🏆 Victory!' : '💫 Good fight!'}</h2>
      <div class="muted">${won ? `${result[you].name} defeated ${result[you === 'a' ? 'b' : 'a'].name}!` : `${result[result.winner].name} won this time. You lost nothing!`}</div>
      ${streak}${season}
      <div class="rw">${out ? out.html : ''}</div>
      <button class="btn" id="bClose">Back to desktop</button>${opts.online ? '' : ' <button class="btn purple" id="bAgain">Rematch</button>'}</div>`;
    box.appendChild(b);
    b.querySelector('#bClose').onclick = () => stopDuel();
    const again = b.querySelector('#bAgain'); if (again) again.onclick = () => { stopDuel(); startLocalDuel(opts.difficulty || 'even'); };
    state.banner = true;
    if (App.api && App.info && App.info.demo) App._duelBanner = true;
  };
  state.raf = requestAnimationFrame(frame);
  state.P = P;
  App._duelState = state;
  return state;
}

const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const easeIn = (x) => x * x;

export function stopDuel() {
  if (onlineDuel) { onlineDuel.wantOpen = false; }
  if (!running) return;
  cancelAnimationFrame(running.raf);
  if (running.P) for (const f of Object.values(running.P)) R.scene.remove(f.m.root);
  for (const p of R.particles) R.scene.remove(p.m);
  R.particles = [];
  running = null;
  arenaEl.classList.add('hidden');
  arenaEl.innerHTML = '';
  updateCoach();
  App.api.forceInteractive(false);
  App.api.setIgnore(true);
}

// Apply rewards for side `you`. Loser loses nothing. Dedupes by matchId so a replay reconnect cannot pay twice.
const grantedMatches = new Set();
function grantRewards(result, rewards, you, matchId) {
  const key = matchId || null;
  if (key && grantedMatches.has(key)) return { html: grantedMatches['html:' + key] || '' };
  const s = App.save;
  const won = result.winner === you;
  const rw = won ? rewards.winner : rewards.loser;
  s.coins += rw.coins;
  if (rw.itemId) { s.inventory[rw.itemId] = (s.inventory[rw.itemId] || 0) + 1; noteGearGain(rw.itemId); }
  updateDuelRecord(s.duelRecord, won);
  const other = result[you === 'a' ? 'b' : 'a'] || {};
  const mine = result[you] || {};
  s.lastDuel = {
    at: Date.now(),
    won,
    opponent: other.name || 'foe',
    stance: mine.stance || (s.settings && s.settings.duelStance) || 'steady',
  };
  changeStats({ energy: -8, hunger: -4, happy: won ? 8 : 2 });
  addXp(rw.xp);
  noteEvent('duel');
  if (won) noteEvent('duelWin');
  persist();
  const item = rw.itemId && GEAR_BY_ID[rw.itemId];
  App.brain.react(won ? 'zoomies' : 'sit');
  setTimeout(() => say(won ? 'We won!! You\'re the best trainer! 🏆' : 'I\'ll train harder next time! 💪', 3500), 300);
  refreshPanel();
  const streak = s.duelRecord.streak ? `<div>🔥 Win streak ${s.duelRecord.streak}</div>` : '';
  const html = `${streak}<div class="rw-line">+🪙 ${rw.coins} coins · +⭐ ${rw.xp} XP</div>${item ? `<div class="rw-loot">Loot: <b style="color:${RARITIES[item.rarity].color}">${iconHTML(item, 'gthumb inline')} ${item.name}</b></div>` : '<div class="muted">No item this time</div>'}`;
  if (key) { grantedMatches.add(key); grantedMatches['html:' + key] = html; }
  return { html };
}

export function startLocalDuel(difficulty = 'even', seedOverride) {
  const s = App.save;
  const seed = seedOverride ?? randomSeed();
  const stance = (s.settings && s.settings.duelStance) || 'steady';
  const me = makeFighter({ name: s.pet.name, species: s.pet.species, level: s.pet.level, equipped: s.equipped, stance });
  const opp = generateOpponent(s.pet.level, seed, difficulty);
  const result = simulateDuel(me, opp, seed);
  const rewards = duelRewards(result, seed);
  let granted = null;
  noteEvent('duel');
  return playDuel(result, { you: 'a', difficulty, cheer: s.settings && s.settings.duelCheer !== false, onEnd: () => (granted = granted || grantRewards(result, rewards, 'a')) });
}

// ---------------- online ----------------
export const onlineDuel = {
  ws: null,
  url: '',
  status: null,
  mode: 'queue', // queue | create | join
  code: '',
  matchId: null,
  you: null,
  wantOpen: false,
  retries: 0,

  fighter() {
    const s = App.save;
    return { name: s.pet.name, species: s.pet.species, level: s.pet.level, equipped: s.equipped, stance: (s.settings && s.settings.duelStance) || 'steady' };
  },

  find(url, status) { this.matchId = null; this.you = null; this.mode = 'queue'; this.code = ''; this._open(url, status); },
  createRoom(url, status) { this.matchId = null; this.you = null; this.mode = 'create'; this.code = ''; this._open(url, status); },
  joinRoom(url, code, status) { this.matchId = null; this.you = null; this.mode = 'join'; this.code = code; this._open(url, status); },

  _helloPayload() {
    if (this.matchId && this.you) return { type: 'replay', matchId: this.matchId, you: this.you };
    if (this.mode === 'create') return { type: 'create', fighter: this.fighter() };
    if (this.mode === 'join') return { type: 'join', code: this.code, fighter: this.fighter() };
    return { type: 'queue', fighter: this.fighter() };
  },

  _open(url, status) {
    this.cancel(true);
    this.wantOpen = true;
    this.url = url;
    this.status = status;
    let ws;
    try { ws = new WebSocket(url); } catch (e) { status('error', 'Invalid server URL'); return; }
    this.ws = ws;
    status('connecting', 'Connecting…');
    ws.onerror = () => { if (this.ws === ws) status('error', 'Could not reach the duel server'); };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      const playing = App._duelState && !App._duelState.ended;
      if (this.wantOpen && (this.matchId || this.mode)) {
        if (this.retries < 4) {
          this.retries += 1;
          if (this.status) this.status('connecting', this.matchId ? 'Reconnecting to finish the replay…' : 'Reconnecting…');
          setTimeout(() => { if (this.wantOpen && !this.ws) this._reopen(); }, 600 * this.retries);
        } else if (this.status && !playing) this.status('error', 'Disconnected');
      }
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      this.retries = 0;
      if (m.type === 'hello') {
        if (m.urls && m.urls.length && App.info) App.info.serverUrls = m.urls;
        ws.send(JSON.stringify(this._helloPayload()));
      } else if (m.type === 'queued') {
        this.status && this.status('queued', `Waiting for an opponent… (${m.online} online)`);
      } else if (m.type === 'room') {
        this.code = m.code;
        this.status && this.status('room', `Room ready. Share code ${m.code}`, { code: m.code });
      } else if (m.type === 'cancelled') {
        this.status && this.status('idle', 'Cancelled');
      } else if (m.type === 'error') {
        this.status && this.status('error', `Server: ${m.error}`);
      } else if (m.type === 'match') {
        this._beginMatch(m);
      }
    };
  },

  _reopen() {
    if (!this.url) return;
    const status = this.status || (() => {});
    // Don't call cancel — we want to keep matchId for replay.
    let ws;
    try { ws = new WebSocket(this.url); } catch (e) { return; }
    this.ws = ws;
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.wantOpen && this.retries < 4) {
        this.retries += 1;
        setTimeout(() => { if (this.wantOpen && !this.ws) this._reopen(); }, 600 * this.retries);
      }
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      this.retries = 0;
      if (m.type === 'hello') ws.send(JSON.stringify(this._helloPayload()));
      else if (m.type === 'match') this._beginMatch(m);
      else if (m.type === 'room') { this.code = m.code; this.status && this.status('room', `Room ready. Share code ${m.code}`, { code: m.code }); }
      else if (m.type === 'queued') this.status && this.status('queued', `Waiting for an opponent… (${m.online} online)`);
      else if (m.type === 'error') this.status && this.status('error', `Server: ${m.error}`);
    };
  },

  _beginMatch(m) {
    this.matchId = m.matchId;
    this.you = m.you;
    App._lastOnlineMatch = { matchId: m.matchId, seed: m.seed, you: m.you, winner: m.winner, startAt: m.startAt };
    this.status && this.status('matched', m.replay ? 'Resuming duel…' : 'Opponent found!');
    // Already playing this match (a reconnect while the replay is on screen).
    if (App._duelState && !App._duelState.ended && App._lastOnlineMatch && running) return;
    const offset = m.serverNow - Date.now();
    const startLocal = m.startAt - offset;
    const result = simulateDuel(m.a, m.b, m.seed);
    if (result.winner !== m.winner) console.warn('Local replay disagrees with server! Using server verdict.');
    let granted = null;
    const startPerf = performance.now() + (startLocal - Date.now());
    playDuel(result, {
      you: m.you, online: true, startAt: startPerf, matchId: m.matchId,
      onEnd: () => (granted = granted || grantRewards({ ...result, winner: m.winner }, m.rewards, m.you, m.matchId)),
    });
  },

  cancel(silent) {
    this.wantOpen = false;
    this.retries = 0;
    if (!this.matchId) { this.mode = 'queue'; this.code = ''; }
    if (this.ws) { try { this.ws.send(JSON.stringify({ type: 'cancel' })); this.ws.close(); } catch {} this.ws = null; }
    if (!this.matchId) { this.matchId = null; this.you = null; }
    if (!silent && this.status) this.status('idle', 'Search cancelled');
  },
};
