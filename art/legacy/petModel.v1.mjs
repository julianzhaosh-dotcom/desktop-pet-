// Procedural 3D chibi pets built from primitives (no external assets).
import * as THREE from '../../node_modules/three/build/three.module.js';
import { GEAR_BY_ID } from '../shared/items.mjs';

let gradientMap = null;
function getGradient() {
  if (gradientMap) return gradientMap;
  const data = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  gradientMap = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

const matCache = new Map();
export function toon(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (matCache.has(key) && !opts.unique) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: getGradient(), ...opts });
  delete m.unique;
  if (!opts.unique) matCache.set(key, m);
  return m;
}
const basic = (color, opts = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color), ...opts });

const outlineMats = new Map();
function outlineMat(color) {
  if (!outlineMats.has(color)) outlineMats.set(color, new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }));
  return outlineMats.get(color);
}

// Mesh with an inverted-hull cartoon outline.
function mesh(geo, material, { outline = '#3b2b2b', thickness = 0.045, name } = {}) {
  const m = new THREE.Mesh(geo, material);
  if (name) m.name = name;
  if (outline) {
    const o = new THREE.Mesh(geo, outlineMat(outline));
    geo.computeBoundingSphere();
    const r = geo.boundingSphere.radius || 1;
    const s = 1 + thickness / r;
    o.scale.setScalar(s);
    o.userData.isOutline = true;
    o.renderOrder = -1;
    m.add(o);
  }
  return m;
}

const sphere = (r, ws = 32, hs = 24) => new THREE.SphereGeometry(r, ws, hs);

function starShape(outer = 0.2, inner = 0.09, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}
export function starMesh(outer, inner, color, depth = 0.06, outline = '#8a5a00') {
  const g = new THREE.ExtrudeGeometry(starShape(outer, inner), { depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  g.center();
  return mesh(g, toon(color, { emissive: new THREE.Color(color).multiplyScalar(0.25) }), { outline, thickness: 0.02 });
}

function leafGeo(len = 0.35, wid = 0.16) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(wid, len * 0.45, 0, len);
  s.quadraticCurveTo(-wid, len * 0.45, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
  return g;
}

const SPEC = {
  mochi: { fur: '#fff3dc', fur2: '#ffe7c2', ear: '#a06b42', outline: '#6b4a32', eye: '#2a1a12', iris: null, nose: '#5a3a2a', blush: '#ffa3a3', inner: '#f3b8a0' },
  lumi:  { fur: '#2e2a3a', fur2: '#3a3549', ear: '#2e2a3a', outline: '#120f18', eye: '#1b1424', iris: '#ffd23f', nose: '#c88ef0', blush: '#ff8fb8', inner: '#b98cf0' },
  bamboo:{ fur: '#ffffff', fur2: '#f6f6f2', ear: '#ffffff', outline: '#5f6b5a', eye: '#2a1d1d', iris: null, nose: '#ff9fb2', blush: '#ffb0c0', inner: '#ffc9d6' },
};

export function buildPet(species, equipped = {}) {
  const c = SPEC[species] || SPEC.mochi;
  const O = c.outline;
  const root = new THREE.Group(); root.name = 'petRoot';
  const yawG = new THREE.Group(); root.add(yawG);
  const jumpG = new THREE.Group(); yawG.add(jumpG);
  const bodyPivot = new THREE.Group(); bodyPivot.position.y = 0.3; jumpG.add(bodyPivot);

  // body
  const body = mesh(sphere(0.6), toon(c.fur), { outline: O });
  body.scale.set(1.0, 0.88, 1.08); body.position.set(0, 0.42, -0.05);
  bodyPivot.add(body);
  // belly patch
  const belly = mesh(sphere(0.42), toon(species === 'lumi' ? '#3d3850' : '#ffffff'), { outline: null });
  belly.scale.set(1, 1, 0.5); belly.position.set(0, 0.36, 0.42);
  bodyPivot.add(belly);

  // legs
  const legs = [];
  const legGeo = new THREE.CapsuleGeometry(0.15, 0.16, 6, 12);
  const pawGeo = sphere(0.17, 16, 12);
  const legDefs = [
    { x: 0.3, z: 0.28, front: true, side: 1 }, { x: -0.3, z: 0.28, front: true, side: -1 },
    { x: 0.32, z: -0.32, front: false, side: 1 }, { x: -0.32, z: -0.32, front: false, side: -1 },
  ];
  for (const d of legDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(d.x, 0.22, d.z);
    const leg = mesh(legGeo, toon(c.fur), { outline: O, thickness: 0.035 });
    leg.position.y = -0.2;
    const paw = mesh(pawGeo, toon(c.fur2), { outline: O, thickness: 0.035 });
    paw.scale.set(1, 0.7, 1.15); paw.position.set(0, -0.34, 0.03);
    pivot.add(leg, paw);
    pivot.userData = d;
    bodyPivot.add(pivot);
    legs.push(pivot);
  }

  // tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.4, -0.62);
  bodyPivot.add(tailPivot);
  const tailSegs = [];
  if (species === 'mochi') {
    const t = mesh(sphere(0.2), toon(c.fur), { outline: O });
    t.scale.set(0.9, 1.4, 0.9); t.position.set(0, 0.2, -0.05); t.rotation.x = -0.6;
    tailPivot.add(t);
  } else if (species === 'bamboo') {
    const t = mesh(sphere(0.2), toon('#ffffff'), { outline: O });
    t.position.set(0, 0.0, 0.0);
    tailPivot.add(t);
  } else {
    // long kitten tail, 4 segments with a star at the tip
    let parent = tailPivot;
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      if (i > 0) seg.position.y = 0.24;
      const m = mesh(new THREE.CapsuleGeometry(0.075, 0.18, 4, 10), toon(c.fur), { outline: O, thickness: 0.03 });
      m.position.y = 0.12;
      seg.add(m);
      seg.rotation.x = i === 0 ? -0.9 : 0.35;
      parent.add(seg);
      tailSegs.push(seg);
      parent = seg;
    }
    const tipStar = starMesh(0.17, 0.08, '#ffd23f');
    tipStar.position.y = 0.32;
    parent.add(tipStar);
  }

  // head
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.95, 0.12);
  bodyPivot.add(headPivot);
  const head = mesh(sphere(0.92, 40, 32), toon(c.fur), { outline: O });
  head.scale.set(1.1, 0.95, 0.95); head.position.y = 0.42;
  headPivot.add(head);
  const face = new THREE.Group(); face.position.y = 0.42; headPivot.add(face);

  // muzzle
  const muzzle = mesh(sphere(0.3), toon(species === 'lumi' ? '#3b3648' : '#ffffff'), { outline: null });
  muzzle.scale.set(1.15, 0.72, 0.6); muzzle.position.set(0, -0.26, 0.74);
  face.add(muzzle);

  // eyes
  const eyes = [];
  const happyEyes = [];
  for (const sx of [-1, 1]) {
    const eyeG = new THREE.Group();
    eyeG.position.set(sx * 0.37, -0.02, 0.8);
    eyeG.rotation.y = sx * 0.32;
    const eyeBall = mesh(sphere(0.17), toon(c.eye, { emissive: new THREE.Color('#000000') }), { outline: null });
    eyeBall.scale.set(0.82, 1.1, 0.45);
    eyeG.add(eyeBall);
    if (c.iris) {
      const iris = new THREE.Mesh(sphere(0.13), basic(c.iris));
      iris.scale.set(0.82, 1.1, 0.3); iris.position.z = 0.035;
      const pupil = new THREE.Mesh(sphere(0.07), basic('#140f1c'));
      pupil.scale.set(0.7, 1.35, 0.3); pupil.position.z = 0.06;
      eyeG.add(iris, pupil);
    }
    const hl1 = new THREE.Mesh(sphere(0.055, 12, 8), basic('#ffffff'));
    hl1.position.set(0.045, 0.07, 0.085);
    const hl2 = new THREE.Mesh(sphere(0.028, 10, 8), basic('#ffffff'));
    hl2.position.set(-0.05, -0.06, 0.085);
    eyeG.add(hl1, hl2);
    face.add(eyeG);
    eyes.push(eyeG);
    // happy ^ eyes
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 8, 16, Math.PI), basic(c.eye === '#1b1424' ? '#ffd23f' : c.eye));
    arc.position.set(sx * 0.37, -0.02, 0.84);
    arc.rotation.y = sx * 0.32;
    arc.visible = false;
    face.add(arc);
    happyEyes.push(arc);
  }
  // blush
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(sphere(0.12, 16, 12), basic(c.blush, { transparent: true, opacity: 0.75 }));
    b.scale.set(1.3, 0.75, 0.25);
    b.position.set(sx * 0.6, -0.24, 0.66);
    b.rotation.y = sx * 0.6;
    face.add(b);
  }
  // nose
  const nose = new THREE.Mesh(sphere(0.07, 16, 12), toon(c.nose));
  nose.scale.set(1.3, 0.85, 0.8); nose.position.set(0, -0.17, 0.93);
  face.add(nose);
  // mouth "ω"
  const mouthG = new THREE.Group(); mouthG.position.set(0, -0.3, 0.9); face.add(mouthG);
  const mouthColor = species === 'lumi' ? '#c9b8e8' : '#4a2c22';
  for (const sx of [-1, 1]) {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12, Math.PI), basic(mouthColor));
    arc.rotation.z = Math.PI; arc.position.x = sx * 0.055;
    mouthG.add(arc);
  }
  const mouthOpen = new THREE.Mesh(sphere(0.08, 16, 12), basic('#e0566e'));
  mouthOpen.scale.set(1, 0.8, 0.4); mouthOpen.position.set(0, -0.33, 0.88); mouthOpen.visible = false;
  face.add(mouthOpen);

  // ears & species features
  const ears = [];
  if (species === 'mochi') {
    for (const sx of [-1, 1]) {
      const ep = new THREE.Group();
      ep.position.set(sx * 0.78, 0.62, 0.02);
      const ear = mesh(sphere(0.3), toon(c.ear), { outline: O });
      ear.scale.set(0.62, 1.15, 0.38); ear.position.set(sx * 0.1, -0.28, 0);
      ep.add(ear);
      ep.rotation.z = sx * 0.45;
      ep.userData.base = { z: sx * 0.45, x: 0 };
      headPivot.add(ep); ears.push(ep);
    }
    // sprout
    const sprout = new THREE.Group(); sprout.position.set(0, 1.3, 0.05);
    const stem = mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.28, 8), toon('#5fae3c'), { outline: '#2f5f1e', thickness: 0.02 });
    stem.position.y = 0.12;
    sprout.add(stem);
    for (const sx of [-1, 1]) {
      const lf = mesh(leafGeo(0.34, 0.17), toon('#7dd35a'), { outline: '#2f5f1e', thickness: 0.02 });
      lf.position.set(0, 0.24, 0);
      lf.rotation.set(0, 0, -sx * 1.05);
      sprout.add(lf);
    }
    headPivot.add(sprout);
    headPivot.userData.sprout = sprout;
  } else if (species === 'lumi') {
    for (const sx of [-1, 1]) {
      const ep = new THREE.Group();
      ep.position.set(sx * 0.55, 1.12, 0.0);
      const ear = mesh(new THREE.ConeGeometry(0.3, 0.6, 24), toon(c.fur), { outline: O });
      ear.scale.set(1, 1, 0.55);
      ear.position.y = 0.18;
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 24), toon(c.inner));
      inner.scale.set(1, 1, 0.3); inner.position.set(0, 0.13, 0.11);
      ep.add(ear, inner);
      ep.rotation.z = -sx * 0.32;
      ep.userData.base = { z: -sx * 0.32, x: 0 };
      headPivot.add(ep); ears.push(ep);
    }
    const star = starMesh(0.2, 0.09, '#ffd23f', 0.05);
    star.position.set(0, 0.86, 0.72); star.rotation.x = -0.55;
    headPivot.add(star);
    // whiskers
    for (const sx of [-1, 1]) for (const dy of [0, -0.07]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 4), basic('#bdb3d6'));
      w.rotation.z = Math.PI / 2 + sx * (dy ? -0.15 : 0.1);
      w.position.set(sx * 0.62, -0.18 + dy, 0.6);
      face.add(w);
    }
  } else {
    for (const sx of [-1, 1]) {
      const ep = new THREE.Group();
      ep.position.set(sx * 0.36, 1.1, -0.05);
      const ear = mesh(new THREE.CapsuleGeometry(0.17, 0.62, 8, 16), toon(c.fur), { outline: O });
      ear.scale.set(1, 1, 0.6); ear.position.y = 0.45;
      const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.42, 6, 12), toon(c.inner));
      inner.scale.set(1, 1, 0.3); inner.position.set(0, 0.42, 0.08);
      const tip = mesh(leafGeo(0.42, 0.2), toon('#6cc24a'), { outline: '#2f5f1e', thickness: 0.02 });
      tip.position.set(0, 0.62, 0.02);
      ep.add(ear, inner, tip);
      ep.rotation.z = -sx * 0.18;
      ep.userData.base = { z: -sx * 0.18, x: -0.1 };
      headPivot.add(ep); ears.push(ep);
    }
    // leaf scarf with a flower
    const scarf = new THREE.Group(); scarf.position.set(0, 0.66, 0.0); scarf.rotation.x = 0.22;
    const ring = mesh(new THREE.TorusGeometry(0.56, 0.11, 10, 28), toon('#5bb53d'), { outline: '#2f5f1e', thickness: 0.02 });
    ring.rotation.x = Math.PI / 2; ring.scale.set(1, 0.95, 1);
    scarf.add(ring);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const lf = mesh(leafGeo(0.26, 0.12), toon(i % 2 ? '#6cc24a' : '#4ea832'), { outline: '#2f5f1e', thickness: 0.015 });
      lf.position.set(Math.sin(a) * 0.58, -0.05, Math.cos(a) * 0.58);
      lf.rotation.set(Math.PI - 0.5, a, 0);
      scarf.add(lf);
    }
    const flower = new THREE.Group(); flower.position.set(0.3, 0.02, 0.6); flower.rotation.y = 0.45; flower.scale.setScalar(1.5);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const p = new THREE.Mesh(sphere(0.07, 12, 8), toon('#ff9ec4'));
      p.scale.set(1, 1, 0.4); p.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0);
      flower.add(p);
    }
    const center = new THREE.Mesh(sphere(0.05, 12, 8), toon('#ffd23f')); center.position.z = 0.03;
    flower.add(center);
    scarf.add(flower);
    bodyPivot.add(scarf);
  }

  // gear slots
  const slots = {
    head: new THREE.Group(), weapon: new THREE.Group(), shield: new THREE.Group(), back: new THREE.Group(), accessory: new THREE.Group(),
  };
  slots.head.position.set(0, 0.42, 0); headPivot.add(slots.head);
  slots.weapon.position.set(-0.76, 0.26, 0.4); bodyPivot.add(slots.weapon);
  slots.shield.position.set(0.74, 0.4, 0.34); bodyPivot.add(slots.shield);
  slots.back.position.set(0, 0.86, -0.42); bodyPivot.add(slots.back);
  slots.accessory.position.set(0, 0, 0); bodyPivot.add(slots.accessory);
  const faceSlot = new THREE.Group(); face.add(faceSlot);

  const model = {
    species, root, yawG, jumpG, bodyPivot, headPivot, legs, ears, tailPivot, tailSegs, eyes, happyEyes, mouthG, mouthOpen,
    slots, faceSlot, equippedKey: '', gearMeshes: {},
    pose: defaultPose(),
    blink: 0, nextBlink: 2 + Math.random() * 3,
    flash: 0,
  };
  model.setEquipment = (eq) => setEquipment(model, eq);
  model.update = (target, dt, t) => updateModel(model, target, dt, t);
  model.setEquipment(equipped);
  return model;
}

export function defaultPose() {
  return { legAmp: 0, legSpeed: 0, bob: 0, bobSpeed: 0, sit: 0, lie: 0, headTilt: 0, headPitch: 0, headYaw: 0, earPerk: 0, tailSpeed: 2, tailAmp: 0.3, eyeOpen: 1, happy: 0, mouth: 0, squash: 0, jump: 0, dangle: 0, weaponSwing: 0, lean: 0, breathe: 1 };
}

const lerp = (a, b, k) => a + (b - a) * k;

function updateModel(m, target, dt, t) {
  const p = m.pose;
  const k = 1 - Math.exp(-dt * 10);
  for (const key of Object.keys(target)) {
    if (key === 'jump' || key === 'squash' || key === 'weaponSwing' || key === 'lean') p[key] = target[key];
    else p[key] = lerp(p[key] ?? 0, target[key], k);
  }
  m._phase = (m._phase || 0) + dt * p.legSpeed;
  const ph = m._phase;
  const sit = p.sit, lie = p.lie;

  // bob/breathe
  const breathe = Math.sin(t * 2.2) * 0.015 * p.breathe;
  const bob = Math.abs(Math.sin(ph)) * p.bob;
  m.bodyPivot.position.y = 0.3 + bob - sit * 0.08 - lie * 0.24;
  m.bodyPivot.rotation.x = -sit * 0.32 + lie * 0.04 + p.lean;
  const sq = p.squash;
  m.jumpG.scale.set(1 + sq * 0.5 + breathe, 1 - sq + breathe * 2, 1 + sq * 0.5 + breathe);
  m.jumpG.position.y = p.jump;
  m.bodyPivot.rotation.z = Math.sin(ph) * p.legAmp * 0.08;

  // legs
  for (const leg of m.legs) {
    const d = leg.userData;
    const phase = (d.front ? 0 : Math.PI) + (d.side > 0 ? 0 : Math.PI);
    let rx = Math.sin(ph + phase) * p.legAmp;
    if (d.front) rx += sit * 0.32 - lie * 1.35;
    else rx += -sit * 1.25 + lie * 1.35;
    rx += Math.sin(t * 9 + phase) * p.dangle * 0.5;
    leg.rotation.x = rx;
    leg.rotation.z = d.side * (lie * 0.15 + p.dangle * 0.2);
  }

  // head
  m.headPivot.rotation.z = p.headTilt + Math.sin(t * 1.3) * 0.02;
  m.headPivot.rotation.x = p.headPitch + sit * 0.3 + lie * 0.1 + Math.sin(ph * 2) * p.legAmp * 0.05;
  m.headPivot.rotation.y = p.headYaw;
  m.headPivot.position.y = 0.95 - lie * 0.05;
  if (m.headPivot.userData.sprout) m.headPivot.userData.sprout.rotation.z = Math.sin(t * 3 + ph) * 0.12;

  // ears
  for (const e of m.ears) {
    const b = e.userData.base;
    const side = Math.sign(e.position.x);
    const wig = Math.sin(t * 6 + side) * 0.06 * (1 + p.earPerk * 2) + Math.sin(ph * 2) * p.legAmp * 0.25;
    if (m.species === 'mochi') {
      e.rotation.z = b.z - side * p.earPerk * 0.35 + side * wig;
      e.rotation.x = Math.sin(ph * 2) * p.legAmp * 0.4;
    } else {
      e.rotation.z = b.z + wig * side - side * lie * 0.3 * (m.species === 'bamboo' ? 3 : 1);
      e.rotation.x = b.x - lie * (m.species === 'bamboo' ? 1.1 : 0.2) + p.earPerk * 0.1;
    }
  }

  // tail
  const wag = Math.sin(t * p.tailSpeed * 3) * p.tailAmp;
  m.tailPivot.rotation.y = wag;
  m.tailPivot.rotation.x = -lie * 0.4;
  m.tailSegs.forEach((s, i) => { s.rotation.z = Math.sin(t * p.tailSpeed * 2 - i * 0.7) * p.tailAmp * 0.6; });

  // eyes: blink, sleep, happy
  m.nextBlink -= dt;
  if (m.nextBlink <= 0) { m.blink = 0.15; m.nextBlink = 2 + Math.random() * 4; }
  if (m.blink > 0) m.blink -= dt;
  const open = Math.max(0.08, Math.min(1, p.eyeOpen * (m.blink > 0 ? 0.1 : 1)));
  const happy = p.happy > 0.5;
  m.eyes.forEach((e) => { e.scale.y = open; e.visible = !happy; });
  m.happyEyes.forEach((e) => { e.visible = happy; });
  m.mouthG.visible = p.mouth < 0.5;
  m.mouthOpen.visible = p.mouth >= 0.5;

  // gear animation
  const g = m.gearMeshes;
  if (g.cape) {
    g.cape.rotation.x = 0.25 + Math.min(0.9, p.legAmp * 1.2) + Math.sin(t * 5) * 0.06 - p.sit * 0.2;
  }
  if (g.wings) {
    const flap = Math.sin(t * (p.legAmp > 0.3 ? 14 : 3)) * 0.35;
    g.wings.children.forEach((w, i) => { w.rotation.y = (i ? -1 : 1) * (0.5 + flap); });
  }
  m.slots.weapon.rotation.x = -0.25 + p.weaponSwing + Math.sin(ph) * p.legAmp * 0.3;
  m.slots.shield.rotation.x = Math.sin(ph + Math.PI) * p.legAmp * 0.2;

  // hit flash
  if (m.flash > 0) {
    m.flash -= dt;
    const on = m.flash > 0;
    m.root.traverse((o) => { if (o.isMesh && o.material && o.material.emissive && !o.userData.isOutline) { if (!o.userData.baseEmissive) o.userData.baseEmissive = o.material.emissive.clone(); } });
    setFlash(m, on ? Math.max(0, m.flash) * 4 : 0);
  }
}

function setFlash(m, amount) {
  if (!m._flashMats) {
    m._flashMats = [];
    m.root.traverse((o) => {
      if (o.isMesh && o.material && o.material.isMeshToonMaterial && !o.userData.isOutline) {
        o.material = o.material.clone();
        o.userData.baseEmissive = o.material.emissive.clone();
        m._flashMats.push(o);
      }
    });
  }
  for (const o of m._flashMats) {
    o.material.emissive.copy(o.userData.baseEmissive).lerp(new THREE.Color('#ff4040'), Math.min(1, amount));
  }
}

// ---------------- gear ----------------
function setEquipment(m, eq) {
  const key = JSON.stringify(eq || {});
  if (key === m.equippedKey) return;
  m.equippedKey = key;
  m._flashMats = null;
  for (const s of Object.values(m.slots)) s.clear();
  m.faceSlot.clear();
  m.gearMeshes = {};
  for (const [slot, id] of Object.entries(eq || {})) {
    const item = GEAR_BY_ID[id];
    if (!item) continue;
    const gm = buildGear(item, m.species);
    if (!gm) continue;
    if (item.model === 'shades') m.faceSlot.add(gm);
    else m.slots[slot].add(gm);
    if (item.model === 'cape') m.gearMeshes.cape = gm;
    if (item.model === 'wings') m.gearMeshes.wings = gm;
  }
  const headItem = GEAR_BY_ID[(eq || {}).head];
  if (m.headPivot.userData.sprout) m.headPivot.userData.sprout.visible = !(headItem && ['helmet', 'cap', 'wizard'].includes(headItem.model));
}

const METAL_OUT = '#3a3f48';
export function buildGear(item, species) {
  const col = item.color;
  const g = new THREE.Group();
  switch (item.model) {
    case 'cap': {
      const dome = mesh(new THREE.SphereGeometry(0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(col), { outline: '#2f5f1e', thickness: 0.03 });
      dome.scale.set(1, 0.6, 1); dome.position.y = 0.66; dome.rotation.x = -0.15;
      const stem = mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.18, 6), toon('#8a5a2b'), { outline: '#3b2b1b', thickness: 0.015 });
      stem.position.y = 1.08;
      g.add(dome, stem);
      break;
    }
    case 'helmet': {
      const dome = mesh(new THREE.SphereGeometry(1.0, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2.1), toon(col, { emissive: new THREE.Color('#222831') }), { outline: METAL_OUT, thickness: 0.03 });
      dome.scale.set(1.06, 0.82, 0.98); dome.position.y = 0.22; dome.rotation.x = -0.12;
      const crest = mesh(new THREE.BoxGeometry(0.1, 0.32, 0.9), toon('#e8453c'), { outline: '#5a1a14', thickness: 0.02 });
      crest.position.set(0, 1.02, -0.05);
      const band = mesh(new THREE.TorusGeometry(1.02, 0.05, 8, 40), toon('#ffd23f'), { outline: null });
      band.rotation.x = Math.PI / 2 - 0.12; band.scale.set(1.04, 0.98, 1); band.position.y = 0.24;
      g.add(dome, crest, band);
      break;
    }
    case 'wizard': {
      const cone = mesh(new THREE.ConeGeometry(0.55, 1.1, 24), toon(col), { outline: '#1d1240', thickness: 0.03 });
      cone.position.set(0.05, 1.25, -0.05); cone.rotation.z = -0.25;
      const brim = mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 32), toon(col), { outline: '#1d1240', thickness: 0.03 });
      brim.position.set(0, 0.74, -0.02); brim.rotation.x = -0.12;
      const st = starMesh(0.14, 0.06, '#ffd23f', 0.03);
      st.position.set(0.0, 1.25, 0.45); st.rotation.x = -0.4;
      g.add(cone, brim, st);
      break;
    }
    case 'crown': {
      const band = mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.22, 24, 1, true), toon(col, { side: THREE.DoubleSide, emissive: new THREE.Color('#5a4000') }), { outline: '#7a5a00', thickness: 0.02 });
      band.position.y = 0.95;
      g.add(band);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const sp = mesh(new THREE.ConeGeometry(0.08, 0.2, 8), toon(col, { emissive: new THREE.Color('#5a4000') }), { outline: '#7a5a00', thickness: 0.015 });
        sp.position.set(Math.sin(a) * 0.4, 1.15, Math.cos(a) * 0.4);
        const gem = new THREE.Mesh(sphere(0.045, 10, 8), basic(i % 2 ? '#ff3b6b' : '#3bd1ff'));
        gem.position.set(Math.sin(a) * 0.42, 0.95, Math.cos(a) * 0.42);
        g.add(sp, gem);
      }
      g.rotation.z = 0.12;
      break;
    }
    case 'sword': {
      const blade = mesh(new THREE.BoxGeometry(0.11, 0.8, 0.035), toon(col, { emissive: new THREE.Color(col).multiplyScalar(0.15) }), { outline: METAL_OUT, thickness: 0.02 });
      blade.position.y = 0.55;
      const tip = mesh(new THREE.ConeGeometry(0.078, 0.14, 4), toon(col), { outline: METAL_OUT, thickness: 0.015 });
      tip.position.y = 1.02; tip.rotation.y = Math.PI / 4; tip.scale.z = 0.35;
      const guard = mesh(new THREE.BoxGeometry(0.36, 0.07, 0.09), toon('#ffd23f'), { outline: '#7a5a00', thickness: 0.015 });
      guard.position.y = 0.13;
      const hilt = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8), toon('#6b3f22'), { outline: '#2b1a10', thickness: 0.015 });
      hilt.position.y = 0.0;
      const pommel = mesh(sphere(0.06, 10, 8), toon('#ffd23f'), { outline: '#7a5a00', thickness: 0.015 });
      pommel.position.y = -0.12;
      g.add(blade, tip, guard, hilt, pommel);
      g.rotation.set(0.0, 0.3, 0.35);
      g.scale.setScalar(1.3);
      break;
    }
    case 'hammer': {
      const handle = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8), toon('#fff4e0'), { outline: '#6b4a32', thickness: 0.015 });
      handle.position.y = 0.35;
      const head = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 20), toon(col), { outline: '#7a2a4a', thickness: 0.02 });
      head.rotation.z = Math.PI / 2; head.position.y = 0.82;
      for (const sx of [-1, 1]) {
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 20), toon('#ffffff'));
        stripe.rotation.y = Math.PI / 2; stripe.position.set(sx * 0.1, 0.82, 0);
        g.add(stripe);
      }
      g.add(handle, head);
      g.rotation.set(0, 0.3, 0.3);
      break;
    }
    case 'staff': {
      const rod = mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.25, 8), toon('#8a5a2b'), { outline: '#3b2b1b', thickness: 0.015 });
      rod.position.y = 0.45;
      const orb = new THREE.Mesh(sphere(0.15, 20, 16), toon(col, { emissive: new THREE.Color(col).multiplyScalar(0.7) }));
      orb.position.y = 1.15;
      const moon = mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 20, Math.PI * 1.3), toon('#ffe9a8', { emissive: new THREE.Color('#665500') }), { outline: null });
      moon.position.y = 1.15; moon.rotation.z = 0.8;
      g.add(rod, orb, moon);
      g.rotation.set(0, 0, 0.25);
      break;
    }
    case 'round': {
      const disc = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.07, 28), toon(col), { outline: '#2b2b2b', thickness: 0.02 });
      const rim = mesh(new THREE.TorusGeometry(0.4, 0.04, 8, 28), toon('#d0d6dc'), { outline: null });
      rim.rotation.x = Math.PI / 2;
      const boss = mesh(sphere(0.1, 14, 10), toon('#ffd23f'), { outline: '#7a5a00', thickness: 0.015 });
      boss.position.y = 0.04; boss.scale.y = 0.6;
      const inner = new THREE.Group(); inner.add(disc, rim, boss);
      inner.rotation.z = -Math.PI / 2;
      g.add(inner);
      g.rotation.y = -1.15;
      break;
    }
    case 'heater': {
      const s = new THREE.Shape();
      s.moveTo(-0.36, 0.35); s.lineTo(0.36, 0.35); s.lineTo(0.36, 0.0);
      s.quadraticCurveTo(0.33, -0.3, 0, -0.48); s.quadraticCurveTo(-0.33, -0.3, -0.36, 0.0); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.025, bevelSegments: 2 });
      geo.center();
      const sh = mesh(geo, toon(col), { outline: '#1e2a4a', thickness: 0.02 });
      const emblem = starMesh(0.14, 0.06, item.id === 'aegis' ? '#ffffff' : '#ffd23f', 0.03);
      emblem.position.z = 0.07;
      const inner = new THREE.Group(); inner.add(sh, emblem);
      inner.rotation.y = Math.PI / 2;
      g.add(inner);
      g.rotation.y = -1.15;
      break;
    }
    case 'cape': {
      const geo = new THREE.PlaneGeometry(1.0, 1.05, 6, 6);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i); const x = pos.getX(i);
        const tNorm = (0.525 - y) / 1.05; // 0 top -> 1 bottom
        pos.setX(i, x * (0.6 + tNorm * 0.6));
        pos.setZ(i, -Math.sin(Math.abs(x) * 2.2) * 0.12 * (0.5 + tNorm));
      }
      geo.computeVertexNormals();
      geo.translate(0, -0.525, 0);
      const capeMat = toon(col, { side: THREE.DoubleSide });
      const cape = new THREE.Mesh(geo, capeMat);
      const pivot = new THREE.Group(); pivot.add(cape);
      pivot.position.set(0, 0.05, -0.05);
      return pivot; // the pivot is animated (flutters with movement)
    }
    case 'wings': {
      const wingsG = new THREE.Group();
      for (const sx of [-1, 1]) {
        const w = new THREE.Group();
        const wm = new THREE.Mesh(sphere(0.35, 20, 12), toon(col, { transparent: true, opacity: 0.75, emissive: new THREE.Color(col).multiplyScalar(0.3) }));
        wm.scale.set(1.3, 0.8, 0.12); wm.position.set(sx * 0.4, 0.15, 0);
        wm.rotation.z = sx * 0.5;
        const wm2 = new THREE.Mesh(sphere(0.22, 16, 10), toon(col, { transparent: true, opacity: 0.7 }));
        wm2.scale.set(1.2, 0.8, 0.12); wm2.position.set(sx * 0.3, -0.22, 0); wm2.rotation.z = -sx * 0.4;
        w.add(wm, wm2);
        wingsG.add(w);
      }
      wingsG.position.y = -0.15;
      return wingsG;
    }
    case 'bell': {
      const bow = new THREE.Group(); bow.position.set(0, 0.62, 0.6);
      for (const sx of [-1, 1]) { const lobe = mesh(new THREE.ConeGeometry(0.09, 0.16, 10), toon('#e8453c'), { outline: '#5a1a14', thickness: 0.012 }); lobe.rotation.z = sx * Math.PI / 2; lobe.position.x = sx * 0.09; lobe.scale.z = 0.5; bow.add(lobe); }
      const bell = mesh(sphere(0.1, 14, 10), toon(col, { emissive: new THREE.Color('#4a3a00') }), { outline: '#7a5a00', thickness: 0.02 });
      bell.position.set(0, 0.5, 0.64);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.015, 0.02), basic('#7a5a00')); slit.position.set(0, 0.47, 0.74);
      g.add(bow, bell, slit);
      break;
    }
    case 'amulet': {
      const chain = mesh(new THREE.TorusGeometry(0.42, 0.025, 6, 28), toon('#ffd23f'), { outline: null });
      chain.rotation.x = Math.PI / 2 - 0.5; chain.position.set(0, 0.72, 0.2); chain.scale.set(0.9, 1.1, 1);
      let gem;
      if (item.id === 'clover_charm') {
        gem = new THREE.Group();
        for (let i = 0; i < 4; i++) {
          const l = mesh(sphere(0.06, 10, 8), toon(col), { outline: '#145a2e', thickness: 0.012 });
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          l.position.set(Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0); l.scale.z = 0.4;
          gem.add(l);
        }
      } else {
        gem = new THREE.Group();
        for (const sx of [-1, 1]) { const lobe = new THREE.Mesh(sphere(0.065, 12, 10), toon(col, { emissive: new THREE.Color(col).multiplyScalar(0.3) })); lobe.position.set(sx * 0.05, 0.03, 0); lobe.scale.z = 0.6; gem.add(lobe); }
        const pt = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.13, 12), toon(col, { emissive: new THREE.Color(col).multiplyScalar(0.3) }));
        pt.rotation.z = Math.PI; pt.position.y = -0.05; pt.scale.z = 0.6; gem.add(pt);
      }
      gem.position.set(0, 0.48, 0.64); gem.scale.setScalar(1.3);
      g.add(chain, gem);
      break;
    }
    case 'shades': {
      for (const sx of [-1, 1]) {
        const lens = mesh(new THREE.BoxGeometry(0.3, 0.2, 0.05), toon(col), { outline: '#000000', thickness: 0.015 });
        lens.position.set(sx * 0.37, 0.0, 0.92); lens.rotation.y = sx * 0.3;
        const shine = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.05), basic('#ffffff', { transparent: true, opacity: 0.7 }));
        shine.position.set(sx * 0.37 + 0.06, 0.04, 0.96); shine.rotation.y = sx * 0.3;
        g.add(lens, shine);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.04), toon(col));
      bridge.position.set(0, 0.04, 0.98);
      g.add(bridge);
      break;
    }
    default: return null;
  }
  return g;
}


// A small 3D-ish preview for UI icons: render a gear item to a data URL (lazy, cached)
