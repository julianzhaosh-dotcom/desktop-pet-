// 3D chibi pets: sculpted skinned GLB characters + sculpted GLB gear.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { clone as skClone } from './vendor/utils/SkeletonUtils.js';
import PET_GLB from './assets/petGlb.mjs';
import GEAR_GLB from './assets/gearGlb.mjs';
import { GEAR_BY_ID } from '../shared/items.mjs';
import { COLORWAYS } from '../shared/collection.mjs';
import { normalizeLook, resolveLookMods, speciesDefaultLook, EAR_STYLE_IDS, FACE_STYLE_IDS } from '../shared/parts.mjs';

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
// ---------------------------------------------------------------------------------------------
// Pets: sculpted, skinned GLB characters (built in Blender by art/build_pets.py) rendered with a
// soft two-tone gradient shader, rim light and an inverted-hull outline. Poses are procedural:
// the same pose parameters the brain / duel code produce drive the armature bones.
// ---------------------------------------------------------------------------------------------
const PET_STYLE = {
  mochi:  { outline: '#5b3f2f', shadow: '#e6c9c0', rim: '#fff1de', rimK: 0.35, ow: 0.032 },
  lumi:   { outline: '#0d0a14', shadow: '#8f7fbf', rim: '#b9a6ff', rimK: 0.55, ow: 0.032 },
  bamboo: { outline: '#4d5a40', shadow: '#cdd8cf', rim: '#f6fff0', rimK: 0.35, ow: 0.032 },
};
// gear attachment points in model space (rest pose); head items are authored around the head centre
const SLOT_POS = {
  head: [0, 1.62, 0.04], face: [0, 1.52, -0.02], weapon: [-0.74, 0.6, 0.42], shield: [0.72, 0.68, 0.36],
  back: [0, 1.12, -0.5], accessory: [0, 0.28, 0.0],
};

const VS = /* glsl */`
#include <common>
#include <color_pars_vertex>
#include <skinning_pars_vertex>
uniform float uOutline;
uniform float uOutlineZ;
varying vec3 vN;
varying vec3 vV;
void main() {
  #include <color_vertex>
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  transformed += normalize(normal) * uOutline;
  #include <skinning_vertex>
  #include <project_vertex>
  if (uOutlineZ > 0.0) { mvPosition.z -= uOutlineZ * length(modelViewMatrix[0].xyz); gl_Position = projectionMatrix * mvPosition; }
  vN = normalize(transformedNormal);
  vV = -mvPosition.xyz;
}`;
const FS = /* glsl */`
#include <common>
#include <color_pars_fragment>
uniform vec3 uShadow;
uniform vec3 uRim;
uniform float uRimK;
uniform float uUnlit;
uniform float uGloss;
uniform vec3 uFlash;
uniform float uFlashK;
uniform float uOpacity;
uniform float uSolid;
uniform vec3 uSolidColor;
uniform vec3 uTint;
varying vec3 vN;
varying vec3 vV;
void main() {
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    vec4 vc = vColor;
  #else
    vec4 vc = vec4(1.0);
  #endif
  vec3 col;
  if (uSolid > 0.5) {
    col = uSolidColor;
  } else {
    vec3 base = vc.rgb;
    base *= mix(vec3(1.0), uTint, 0.45);
    float lum = dot(base, vec3(0.3, 0.5, 0.2));
    base += (uTint - vec3(1.0)) * 0.32 * (1.0 - smoothstep(0.12, 0.55, lum));
    vec3 N = normalize(vN);
    if (!gl_FrontFacing) N = -N;
    vec3 V = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vV);
    vec3 L = normalize(vec3(-0.45, 0.8, 0.62));
    float ndl = dot(N, L);
    float lit = smoothstep(-0.32, 0.38, ndl);              // soft gradient terminator
    float sky = 0.5 + 0.5 * N.y;                          // gentle top-down fill
    vec3 shade = base * uShadow;
    col = mix(shade, base, lit);
    col *= mix(0.93, 1.03, sky);
    float sp = pow(max(dot(N, normalize(L + V)), 0.0), 40.0);
    col += uGloss * smoothstep(0.35, 0.6, sp) * 0.5 + sp * 0.06;
    float fr = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);
    float rimSide = smoothstep(-0.3, 0.6, dot(N, normalize(vec3(0.8, 0.35, -0.2))));
    col += uRim * fr * uRimK * (0.35 + 0.65 * rimSide);
    col = mix(col, base, uUnlit);
  }
  col = mix(col, uFlash, uFlashK * 0.45) + uFlash * uFlashK * 0.55; // reads as a bright pink glow on dark pets too
  gl_FragColor = vec4(col, vc.a * uOpacity);
  #include <colorspace_fragment>
}`;

function petMaterial(kind, style) {
  const u = {
    uOutline: { value: 0 }, uOutlineZ: { value: 0 }, uShadow: { value: new THREE.Color(style.shadow) }, uRim: { value: new THREE.Color(style.rim) },
    uRimK: { value: style.rimK }, uUnlit: { value: 0 }, uGloss: { value: 0 }, uFlash: { value: new THREE.Color('#ffb0b8') },
    uFlashK: { value: 0 }, uOpacity: { value: 1 }, uSolid: { value: 0 }, uSolidColor: { value: new THREE.Color(style.outline) }, uTint: { value: new THREE.Color('#ffffff') },
  };
  const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, vertexColors: true });
  if (kind === 'outline') { u.uSolid.value = 1; m.side = THREE.BackSide; u.uOutlineZ.value = 0.1; }
  if (kind === 'eye' || kind === 'white' || kind === 'dark' || kind === 'glow') u.uUnlit.value = 1;
  if (kind === 'eye') { u.uUnlit.value = 0.82; u.uRimK.value = 0; }
  if (kind === 'blush') { u.uUnlit.value = 1; m.transparent = true; m.depthWrite = false; u.uOpacity.value = 0.85; }
  if (kind === 'acc') { u.uRimK.value = style.rimK * 0.6; u.uShadow.value = new THREE.Color('#c9c3d6'); u.uGloss.value = 0.6; }
  if (kind === 'body') u.uGloss.value = 0.0;
  m.userData.kind = kind;
  return m;
}

function b64ToBuf(b64) {
  const bin = atob(b64); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}
const TEMPLATES = {};
const GEAR_TEMPLATES = {};
async function loadTemplates() {
  const loader = new GLTFLoader();
  const pets = Object.entries(PET_GLB).map(([sp, b64]) => new Promise((res, rej) => {
    loader.parse(b64ToBuf(b64), '', (gltf) => { TEMPLATES[sp] = gltf.scene; res(); }, rej);
  }));
  const gear = new Promise((res, rej) => {
    loader.parse(b64ToBuf(GEAR_GLB), '', (gltf) => {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => { if (o.name && o.name.startsWith('g_')) GEAR_TEMPLATES[o.name] = o; });
      res();
    }, rej);
  });
  await Promise.all([...pets, gear]);
}
await loadTemplates();

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
function prepBone(b) {
  const pq = new THREE.Quaternion(); b.parent.getWorldQuaternion(pq);
  b.userData.rest = b.quaternion.clone(); b.userData.restPos = b.position.clone();
  b.userData.pq = pq; b.userData.pqi = pq.clone().invert();
}
// rotate a bone about model-space axes (relative to its parent), like the old pivot groups
function rotB(b, x, y = 0, z = 0) {
  if (!b) return;
  _e.set(x, y, z, 'XYZ'); _q.setFromEuler(_e);
  _q2.copy(b.userData.pqi).multiply(_q).multiply(b.userData.pq);
  b.quaternion.copy(_q2).multiply(b.userData.rest);
}
function attachAt(obj, pos) {
  const g = new THREE.Group();
  const inv = obj.matrixWorld.clone().invert();
  g.position.set(...pos).applyMatrix4(inv);
  const wq = new THREE.Quaternion(); obj.getWorldQuaternion(wq);
  g.quaternion.copy(wq.invert());
  obj.add(g);
  return g;
}


function showPart(obj, on) {
  if (!obj) return;
  obj.visible = !!on;
  if (obj.userData && obj.userData.outlineMesh) obj.userData.outlineMesh.visible = !!on;
  obj.traverse?.((c) => { if (c.isMesh && c !== obj) c.visible = !!on; });
}

function collectLookVariants(nodes) {
  const earVariants = {};
  const faceVariants = {};
  for (const id of EAR_STYLE_IDS) earVariants[id] = [];
  for (const id of FACE_STYLE_IDS) faceVariants[id] = { eyes: [], happy: [], closed: [], blush: [], brows: [], extras: [] };
  for (const [name, obj] of Object.entries(nodes)) {
    if (!obj) continue;
    let m;
    if ((m = /^ear(?:Mesh|Tip|Inner)_(.+)_[LR]$/.exec(name))) {
      if (earVariants[m[1]]) earVariants[m[1]].push(obj);
      continue;
    }
    if ((m = /^eye_(.+)_[LR]$/.exec(name))) {
      if (faceVariants[m[1]]) faceVariants[m[1]].eyes.push(obj);
      continue;
    }
    if ((m = /^happy_(.+)_[LR]$/.exec(name))) {
      if (faceVariants[m[1]]) faceVariants[m[1]].happy.push(obj);
      continue;
    }
    if ((m = /^closed_(.+)_[LR]$/.exec(name))) {
      if (faceVariants[m[1]]) faceVariants[m[1]].closed.push(obj);
      continue;
    }
    if ((m = /^blush_(.+)_[LR]$/.exec(name))) {
      if (faceVariants[m[1]]) faceVariants[m[1]].blush.push(obj);
      continue;
    }
    if ((m = /^brow_(.+)_[LR]$/.exec(name))) {
      if (faceVariants[m[1]]) faceVariants[m[1]].brows.push(obj);
      continue;
    }
    if ((m = /^hl[12]_(.+)_[LR]$/.exec(name))) {
      if (faceVariants[m[1]]) faceVariants[m[1]].extras.push(obj);
      continue;
    }
  }
  return { earVariants, faceVariants };
}

export function buildPet(species, equipped = {}, opts = {}) {
  if (!TEMPLATES[species]) species = 'mochi';
  const style = PET_STYLE[species];
  const root = new THREE.Group(); root.name = 'petRoot';
  const yawG = new THREE.Group(); root.add(yawG);
  const jumpG = new THREE.Group(); yawG.add(jumpG);
  const bodyPivot = new THREE.Group(); jumpG.add(bodyPivot); // vertical offset (sit / lie / bob)
  const scene = skClone(TEMPLATES[species]);
  bodyPivot.add(scene);
  scene.updateMatrixWorld(true);

  const mats = {}; const getMat = (k) => (mats[k] ||= petMaterial(k, style));
  const outlineMat = getMat('outline');
  const accOutline = petMaterial('outline', style); accOutline.uniforms.uOutline.value = 0.012; mats.accOutline = accOutline;
  outlineMat.uniforms.uOutline.value = style.ow;
  const nodes = {}; const bones = {}; const meshes = [];
  scene.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    else if (o.name) nodes[o.name] = o;
    if (o.isMesh) meshes.push(o);
  });
  for (const o of meshes) {
    const kind = (o.material && o.material.name) || 'body';
    o.material = getMat(kind);
    o.frustumCulled = false;
    if (kind === 'body' || kind === 'acc') {
      const om = kind === 'body' ? outlineMat : accOutline;
      let ol;
      if (o.isSkinnedMesh) { ol = new THREE.SkinnedMesh(o.geometry, om); ol.bind(o.skeleton, o.bindMatrix); ol.bindMode = o.bindMode; }
      else ol = new THREE.Mesh(o.geometry, om);
      ol.position.copy(o.position); ol.quaternion.copy(o.quaternion); ol.scale.copy(o.scale);
      ol.frustumCulled = false; ol.userData.isOutline = true; ol.renderOrder = -1;
      o.parent.add(ol);
      o.userData.outlineMesh = ol;
    }
    if (kind === 'blush') o.renderOrder = 2;
  }
  // gltf node names: Blender object names (eye_L, happy_L, ...); meshes may sit one level below
  const N = (n) => nodes[n] || null;
  for (const b of Object.values(bones)) prepBone(b);
  scene.updateMatrixWorld(true);

  const slots = {
    head: attachAt(bones.head, SLOT_POS.head),
    weapon: attachAt(bones.body, SLOT_POS.weapon),
    shield: attachAt(bones.body, SLOT_POS.shield),
    back: attachAt(bones.body, SLOT_POS.back),
    accessory: attachAt(bones.body, SLOT_POS.accessory),
  };
  slots.weapon.position.add(new THREE.Vector3()); // keep
  const faceSlot = attachAt(bones.head, SLOT_POS.face);
  faceSlot.scale.set(1.12, 1.45, 1);
  faceSlot.position.z += { mochi: 0, lumi: -0.035, bamboo: -0.01 }[species] || 0; // muzzle depth differs per species
  // old gear models expect a head ~1.0 units wide centred 0.42 above the head pivot
  slots.head.position.y -= 0; // authored against the head centre
  const sparkG = new THREE.Group(); jumpG.add(sparkG);
  // Mochi's light-blue ball toy (from the reference sheet) appears while playing
  let ball = null;
  if (species === 'mochi') {
    ball = new THREE.Group();
    const bm = mesh(new THREE.SphereGeometry(0.2, 24, 16), toon('#8fd3ff'), { outline: '#3b6a8a', thickness: 0.02 });
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 8, 32), toon('#ffffff'));
    stripe.rotation.y = Math.PI / 2;
    const st = starMesh(0.06, 0.03, '#ffe36b', 0.02, '#c58a2a'); st.position.z = 0.2;
    ball.add(bm, stripe, st); ball.visible = false; ball.position.set(0.15, 0.2, 0.95); yawG.add(ball);
  }

  const side = (n) => (n.endsWith('_L') ? 1 : -1);
  const { earVariants, faceVariants } = collectLookVariants(nodes);
  // Hide every authored part until setLook picks a recipe
  for (const list of Object.values(earVariants)) for (const o of list) showPart(o, false);
  for (const fv of Object.values(faceVariants)) {
    for (const list of [fv.eyes, fv.happy, fv.closed, fv.blush, fv.brows, fv.extras]) {
      for (const o of list) showPart(o, false);
    }
  }
  const model = {
    species, root, yawG, jumpG, bodyPivot, scene, bones, nodes, slots, faceSlot,
    headPivot: bones.head, legs: ['leg_FL', 'leg_FR', 'leg_BL', 'leg_BR'].map((n) => bones[n]),
    ears: ['ear_L', 'ear_R'].map((n) => bones[n]).filter(Boolean),
    ears2: ['ear2_L', 'ear2_R'].map((n) => bones[n]).filter(Boolean),
    earVariants, faceVariants, activeEar: null, activeFace: null,
    tail: [0, 1, 2, 3, 4].map((i) => bones['tail' + i]).filter(Boolean),
    eyes: [], happyEyes: [], closedEyes: [],
    mouthG: N('mouth'), mouthOpen: N('mouth_open'), sprout: N('sprout'),
    mats, equippedKey: '', gearMeshes: {}, pose: defaultPose(),
    blink: 0, nextBlink: 2 + Math.random() * 3, flash: 0, sparkG, sparks: [], _prevJump: 0, _earVel: 0, _earLag: 0,
    ball, twitch: 0, nextTwitch: 3 + Math.random() * 4, side,
  };
  addExpressiveFace(model, species);
  model.setEquipment = (eq) => setEquipment(model, eq);
  model.setColorway = (id) => applyColorway(model, id);
  model.setLook = (look) => applyLook(model, look);
  model.update = (target, dt, t) => updateModel(model, target, dt, t);
  model.setEquipment(equipped);
  model.idleSparkle = !!(opts && opts.idleSparkle);
  const initialLook = (opts && opts.look) || speciesDefaultLook(species);
  model.setLook(initialLook);
  if (opts && opts.colorway && !opts.look) model.setColorway(opts.colorway);
  return model;
}

function applyColorway(m, id) {
  const cw = COLORWAYS[id] || COLORWAYS.default;
  const style = PET_STYLE[m.species] || PET_STYLE.mochi;
  const tint = new THREE.Color(cw.tint || '#ffffff');
  const rim = new THREE.Color(cw.rim || style.rim);
  for (const mat of Object.values(m.mats || {})) {
    if (!mat.uniforms) continue;
    if (mat.uniforms.uTint) mat.uniforms.uTint.value.copy(tint);
    if (mat.userData.kind === 'body' && mat.uniforms.uRim) mat.uniforms.uRim.value.copy(rim);
  }
  m.colorway = cw.id;
}

function applyLook(m, rawLook) {
  const look = normalizeLook(rawLook || {}, { species: m.species, mode: 'restyle', level: 99 });
  const mods = resolveLookMods(look);
  m.look = look;
  m.lookMods = mods;

  // --- shape (proportion-safe) ---
  // bodyPivot scales the whole pet; head is compensated so skull/face/ears never egg-stretch.
  // Legs are compensated against body so paws stay readable (no stick limbs).
  const sh = mods.shape;
  const bx = sh.body[0], by = sh.body[1], bz = sh.body[2];
  const hx = sh.head[0], hy = sh.head[1], hz = sh.head[2];
  if (m.bodyPivot) m.bodyPivot.scale.set(bx, by, bz);
  if (m.bones.head) {
    // Desired head world-ish scale / parent body scale => local head scale
    m.bones.head.scale.set(hx / bx, hy / by, hz / bz);
  }
  const legMul = sh.legs / Math.max(0.001, (bx + bz) * 0.5);
  for (const leg of m.legs || []) {
    if (!leg) continue;
    if (!leg.userData.baseScale) leg.userData.baseScale = leg.scale.clone();
    leg.scale.set(
      leg.userData.baseScale.x * legMul,
      leg.userData.baseScale.y * (sh.legs / Math.max(0.001, by)),
      leg.userData.baseScale.z * legMul,
    );
  }

  // --- ears: swap authored meshes (bone scale stays identity; wiggle still animates) ---
  const earId = look.ears;
  if (m.earVariants) {
    for (const [id, list] of Object.entries(m.earVariants)) {
      const on = id === earId;
      for (const o of list) showPart(o, on);
    }
    m.activeEar = earId;
  }
  // Reset ear bone scales so mesh silhouettes stay authored; nudge roots slightly
  // outward so shape compensation / walk wiggle cannot plunge them into the skull.
  const earOut = (mods.ears && mods.ears.outBias != null) ? mods.ears.outBias : 0.12;
  for (const e of [...(m.ears || []), ...(m.ears2 || [])]) {
    if (!e) continue;
    if (!e.userData.baseScale) e.userData.baseScale = e.scale.clone();
    if (!e.userData.basePos) e.userData.basePos = e.position.clone();
    e.scale.copy(e.userData.baseScale);
    const side = Math.sign(e.userData.basePos.x || e.position.x || 1) || 1;
    const isRoot = /^ear_[LR]$/.test(e.name);
    const nudge = isRoot ? 0.06 + earOut * 0.18 : 0.025 + earOut * 0.08;
    e.position.set(
      e.userData.basePos.x + side * nudge,
      e.userData.basePos.y + (isRoot ? 0.01 : 0.005),
      e.userData.basePos.z,
    );
  }

  // --- face: swap authored eye / lid / blush sets ---
  const face = mods.face;
  const faceId = look.face;
  if (m.faceVariants) {
    for (const [id, fv] of Object.entries(m.faceVariants)) {
      const on = id === faceId;
      for (const list of [fv.eyes, fv.happy, fv.closed, fv.blush, fv.brows, fv.extras]) {
        for (const o of list) showPart(o, on);
      }
    }
    const fv = m.faceVariants[faceId] || m.faceVariants.round;
    m.eyes = (fv && fv.eyes) ? fv.eyes.slice() : [];
    m.happyEyes = (fv && fv.happy) ? fv.happy.slice() : [];
    m.closedEyes = (fv && fv.closed) ? fv.closed.slice() : [];
    m.activeFace = faceId;
    // Catchlights + base poses for active eyes
    for (const e of m.eyes) {
      if (!e) continue;
      e.userData.baseScale = e.scale.clone();
      e.userData.basePos = e.position.clone();
      if (!e.userData.catchlight) {
        const glint = new THREE.Mesh(
          new THREE.SphereGeometry(0.028, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }),
        );
        glint.position.set(-0.03, 0.035, 0.055);
        glint.name = 'catchlight';
        glint.renderOrder = 5;
        e.add(glint);
        e.userData.catchlight = glint;
      }
    }
    // Happy/closed start hidden; updateModel toggles with expression
    for (const e of m.happyEyes) showPart(e, false);
    for (const e of m.closedEyes) showPart(e, false);
  }
  if (m.mouthG) {
    if (!m.mouthG.userData.origPos) m.mouthG.userData.origPos = m.mouthG.position.clone();
    m.mouthG.position.z = m.mouthG.userData.origPos.z + (face.muzzleZ || 0);
  }
  if (m.mouthOpen) {
    if (!m.mouthOpen.userData.origPos) m.mouthOpen.userData.origPos = m.mouthOpen.position.clone();
    m.mouthOpen.position.z = m.mouthOpen.userData.origPos.z + (face.muzzleZ || 0);
  }
  if (m.mouthFrown) {
    if (!m.mouthFrown.userData.origPos) m.mouthFrown.userData.origPos = m.mouthFrown.position.clone();
    m.mouthFrown.position.z = m.mouthFrown.userData.origPos.z + (face.muzzleZ || 0);
  }
  if (m.sadBrows) {
    if (!m.sadBrows.userData.origPos) m.sadBrows.userData.origPos = m.sadBrows.position.clone();
    m.sadBrows.position.y = m.sadBrows.userData.origPos.y + (face.browY || 0);
  }

  // --- coat + accent ---
  const tint = new THREE.Color(mods.coat.tint || '#ffffff');
  const rim = new THREE.Color(mods.coat.rim || mods.accent.color || '#ffffff');
  const accent = new THREE.Color(mods.accent.color || '#9b6b43');
  for (const mat of Object.values(m.mats || {})) {
    if (!mat.uniforms) continue;
    if (mat.uniforms.uTint) mat.uniforms.uTint.value.copy(tint);
    if (mat.userData.kind === 'body' && mat.uniforms.uRim) {
      // Blend coat rim with accent so ear-inner / marking read as a second color.
      mat.uniforms.uRim.value.copy(rim).lerp(accent, 0.35);
    }
  }
  // Legacy Album colorway id for anything that still reads it
  m.colorway = ({
    cream: 'default', peach: 'blush', snow: 'default', cocoa: 'default',
    midnight: 'dusk', mintfog: 'mint', lavender: 'dusk', honey: 'blush',
  })[look.coat] || 'default';
}

export function defaultPose() {
  return {
    legAmp: 0, legSpeed: 0, bob: 0, bobSpeed: 0, sit: 0, lie: 0, headTilt: 0, headPitch: 0, headYaw: 0,
    earPerk: 0, tailSpeed: 2, tailAmp: 0.3, eyeOpen: 1, happy: 0, mouth: 0, frown: 0, brow: 0,
    squash: 0, jump: 0, dangle: 0, kick: 0, weaponSwing: 0, lean: 0, breathe: 1, stretch: 0,
    eyeLookX: 0, eyeLookY: 0, pawLift: 0, pawSide: 1, wave: 0, groom: 0, dizzy: 0, shake: 0,
  };
}

const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));


function tubeArc({ width, height, radius = 0.015, n = 18, frown = true }) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n * 2 - 1;
    const x = t * width;
    const y = frown ? height * (1 - t * t) : -height * (1 - t * t);
    pts.push(new THREE.Vector3(x, y, 0));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, radius, 6, false);
}

function addExpressiveFace(m, species) {
  const col = species === 'lumi' ? 0xcdbdf0 : 0x4a2a20;
  const mat = new THREE.MeshBasicMaterial({ color: col });
  const parent = (m.mouthG && m.mouthG.parent) || m.bones.head;
  const frown = new THREE.Mesh(tubeArc({ width: 0.12, height: 0.075, radius: 0.017 }), mat);
  frown.name = 'mouth_frown';
  frown.visible = false;
  frown.frustumCulled = false;
  if (m.mouthG) {
    frown.position.copy(m.mouthG.position);
    frown.quaternion.copy(m.mouthG.quaternion);
    // Sit just over the smile so the inverted-U reads clearly on all three muzzles.
    frown.position.y += 0.01;
  }
  parent.add(frown);
  m.mouthFrown = frown;

  const browG = new THREE.Group();
  browG.name = 'sad_brows';
  browG.visible = false;
  const mkBrow = (side) => {
    // Puppy-sad brows: inner corners raised  /  \ 
    const pts = [
      new THREE.Vector3(side * 0.22, 0.0, 0),
      new THREE.Vector3(side * 0.13, 0.022, 0),
      new THREE.Vector3(side * 0.05, 0.055, 0),
    ];
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.013, 5, false);
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    return mesh;
  };
  browG.add(mkBrow(1), mkBrow(-1));
  // Place above the eyes, in head space.
  const head = m.bones.head;
  if (head) {
    m.scene.updateMatrixWorld(true);
    const eyes = m.eyes.filter(Boolean);
    if (eyes.length) {
      const mid = new THREE.Vector3();
      for (const e of eyes) mid.add(e.getWorldPosition(new THREE.Vector3()));
      mid.multiplyScalar(1 / eyes.length);
      mid.y += 0.13;
      mid.z += 0.02;
      head.worldToLocal(mid);
      browG.position.copy(mid);
    } else {
      browG.position.set(0, 0.28, 0.55);
    }
  }
  (head || parent).add(browG);
  m.sadBrows = browG;
}


/** Style-aware ear angles that keep tips outside the skull. Exported for tests. */
export function computeEarAngles({
  style = 'floppy', lm = {}, walk = 0, walkBob = 0, idleWig = 0, flop = 0, tuck = 0,
  tw = 0, twSide = 1, lie = 0, sleepy = 0, earPerk = 0, dangle = 0, t = 0, ph = 0,
} = {}) {
  const out0 = (lm.outBias != null ? lm.outBias : 0.12);
  let rx = lm.earRx || 0;
  let rz = Math.max(out0 * 0.85, lm.earRz || 0); // never start inward of outward bias
  let rx2 = lm.ear2Rx || 0;
  let rz2 = out0 * 0.35;
  const perk = Math.max(0, earPerk + (lm.perkBias || 0)); // perk lifts / perks up — never pulls inward

  if (style === 'floppy') {
    // Keep hang outside the cheek — prefer outward rz over pitch that swings into skull
    rx += walkBob * 0.28 - flop * 0.14 * (1 - 0.5 * tuck) + idleWig * 0.7;
    rz += out0 * 0.35 + perk * 0.05 + flop * 0.16 * (1 - 0.4 * tuck) + idleWig * 0.45;
    rx2 += -flop * 0.12 + walkBob * 0.18 + idleWig * 0.3;
    rz2 += out0 * 0.25 + flop * 0.08;
  } else if (style === 'perky' || style === 'tufted') {
    rx += -lie * 0.08 * (1 - tuck) - sleepy * 0.1 * (1 - tuck) + walkBob * 0.35 + idleWig;
    rz += out0 * 0.15 + perk * 0.05 + idleWig * 0.45;
    rx2 += idleWig * 0.3 - sleepy * 0.15;
    rz2 += out0 * 0.15;
  } else if (style === 'long') {
    rx += -lie * 0.18 * (1 - tuck) - sleepy * 0.08 * (1 - tuck) + walkBob * 0.3 + flop * 0.08 * (1 - tuck) + idleWig;
    rz += out0 * 0.2 + idleWig * 0.4;
    rx2 += -lie * 0.12 * (1 - tuck) + walkBob * 0.2 + idleWig * 0.25;
    rz2 += out0 * 0.12;
  } else { // folded + default
    rx += walkBob * 0.25 + idleWig * 0.6;
    rz += out0 * 0.2 + idleWig * 0.35;
    rx2 += (lm.ear2Rx || 0) * 0 + walkBob * 0.15;
    rz2 += out0 * 0.15;
  }

  // Hard clamps — cannot fold into the head
  rx = clamp(rx, -0.4, 0.5);
  rz = Math.max(out0 * 0.55, Math.min(0.55, rz));
  rx2 = clamp(rx2, -0.55, 0.55);
  rz2 = Math.max(0.04, Math.min(0.4, rz2));

  return {
    rx, rz, rx2, rz2,
    debug: { style, out0, walk, rx, rz, minOut: out0 * 0.55 },
  };
}

function updateModel(m, target, dt, t) {
  const p = m.pose;
  const k = 1 - Math.exp(-dt * 10);
  // Unfold hips fast when locomotion asks for a standing pose (don't scoot while still sat).
  const locoStand = (target.legAmp || 0) > 0.2 && (target.sit || 0) < 0.05 && (target.lie || 0) < 0.05;
  const kSit = locoStand ? (1 - Math.exp(-dt * 28)) : k;
  for (const key of Object.keys(target)) {
    if (key === 'jump' || key === 'squash' || key === 'weaponSwing' || key === 'lean') p[key] = target[key];
    else if ((key === 'sit' || key === 'lie') && locoStand) p[key] = lerp(p[key] ?? 0, target[key], kSit);
    else p[key] = lerp(p[key] ?? 0, target[key], k);
  }
  m._phase = (m._phase || 0) + dt * p.legSpeed;
  const ph = m._phase;
  const sit = p.sit, lie = p.lie, stretch = p.stretch || 0, B = m.bones, sp = m.species;
  const sleepy = clamp(1 - p.eyeOpen, 0, 1) * lie; // curled-up sleep amount

  // vertical velocity -> secondary motion (ears / tail flop)
  const vy = dt > 0 ? (p.jump - m._prevJump) / dt : 0; m._prevJump = p.jump;
  m._earVel += (clamp(-vy * 0.12, -0.7, 0.7) - m._earLag) * 40 * dt - m._earVel * 8 * dt;
  m._earLag += m._earVel * dt;
  const flop = m._earLag;

  // body: bob, breathe, squash & stretch
  const breathe = Math.sin(t * 2.2) * 0.012 * p.breathe;
  const bob = Math.abs(Math.sin(ph)) * p.bob;
  m.bodyPivot.position.y = bob - sit * 0.1 - lie * 0.3 - stretch * 0.06;
  const sq = p.squash;
  m.jumpG.scale.set(1 + sq * 0.5 + breathe * 0.6, 1 - sq + breathe, 1 + sq * 0.5 + breathe * 0.6);
  m.jumpG.position.y = p.jump;
  const shk = p.shake || 0, diz = p.dizzy || 0;
  rotB(B.body, -sit * 0.3 + lie * 0.06 + p.lean - stretch * 0.28 + Math.sin(t * 28) * shk * 0.12,
    Math.sin(t * 30) * shk * 0.28 + Math.sin(t * 5) * diz * 0.12,
    Math.sin(ph) * p.legAmp * 0.07 + sleepy * 0.08 + Math.cos(t * 26) * shk * 0.1);
  if (m.bodyPivot) m.bodyPivot.rotation.y = Math.sin(t * 32) * shk * 0.28;

  // legs
  const legDef = { leg_FL: [1, 1], leg_FR: [1, -1], leg_BL: [0, 1], leg_BR: [0, -1] };
  for (const [name, [front, sd]] of Object.entries(legDef)) {
    const b = B[name]; if (!b) continue;
    const phase = (front ? 0 : Math.PI) + (sd > 0 ? 0 : Math.PI);
    let rx = Math.sin(ph + phase) * p.legAmp * 0.9;
    if (front) rx += sit * 0.3 - lie * 1.3 - stretch * 1.05;
    else rx += -sit * 1.2 + lie * 1.3 + stretch * 0.55;
    const dang = p.dangle || 0;
    const kick = dang * (0.55 + (p.kick || 0) * 0.85);
    // Held / falling: legs hang down and flail, rather than staying tucked.
    rx += dang * (front ? 0.85 : 1.15) + Math.sin(t * (10 + (p.kick || 0) * 14) + phase) * kick;
    let rz = sd * (lie * 0.18 + dang * 0.45 + (p.shake || 0) * Math.sin(t * 30) * 0.15);
    if (front && (p.pawLift || 0) > 0.05) {
      const both = !p.pawSide;
      const use = both || sd === (p.pawSide || 1);
      if (use) {
        const wave = (p.wave || 0) > 0.05 ? Math.sin(t * 11) * 0.85 * p.wave : 0;
        const gro = p.groom || 0;
        // Lift high enough to read as a wave / high-five / ear-scratch from the front.
        rx = -0.25 - p.pawLift * (1.85 + gro * 1.1) + wave;
        rz += sd * (0.35 + p.pawLift * 0.45 + gro * 0.25);
      }
    }
    rotB(b, rx, 0, rz);
  }

  // head
  rotB(B.head, p.headPitch + sit * 0.3 + lie * 0.06 + Math.sin(ph * 2) * p.legAmp * 0.05 - sleepy * 0.12 - stretch * 0.22,
    p.headYaw, p.headTilt + Math.sin(t * 1.3) * 0.02 + sleepy * 0.1);
  if (m.sprout) m.sprout.rotation.z = Math.sin(t * 3 + ph) * 0.12 + flop * 0.2;

  // ears — style-based, always outside the skull (no inward perk pull during walk)
  m.twitch = Math.max(0, m.twitch - dt);
  m.nextTwitch -= dt; if (m.nextTwitch <= 0) { m.twitch = 0.25; m.nextTwitch = 2.5 + Math.random() * 5; m._twSide = Math.random() < 0.5 ? 1 : -1; }
  const tw = m.twitch > 0 ? Math.sin((m.twitch / 0.25) * Math.PI) : 0;
  const tuck = m._tuckEars ? 1 : 0;
  const style = m.activeEar || (m.look && m.look.ears) || 'floppy';
  const lm = (m.lookMods && m.lookMods.ears) || {};
  const walk = clamp(p.legAmp || 0, 0, 1);
  // Gentle secondary motion — old legAmp*0.3 Rx + inward perk Z plunged ears into the head
  const walkBob = Math.sin(ph * 2) * walk * 0.07;
  const idleWig = Math.sin(t * 5.2) * 0.028 * (1 - 0.55 * tuck);
  const earAngles = computeEarAngles({
    style, lm, walk, walkBob, idleWig, flop, tuck, tw, twSide: m._twSide,
    lie, sleepy, earPerk: p.earPerk || 0, dangle: p.dangle || 0, t, ph,
  });
  m._earDebug = earAngles.debug;
  for (const e of m.ears) {
    const s = m.side(e.name);
    const twk = (m._twSide === s ? tw : 0) * (1 - 0.7 * tuck);
    rotB(e, earAngles.rx, 0, s * earAngles.rz - s * twk * 0.12 + s * (p.dangle || 0) * 0.12 + s * tuck * 0.1);
  }
  for (const e of m.ears2) {
    const s = m.side(e.name);
    rotB(e, earAngles.rx2, 0, s * earAngles.rz2 + s * idleWig * 0.35);
  }

  // tail
  const wag = Math.sin(t * p.tailSpeed * 3) * p.tailAmp;
  if (sp === 'lumi') {
    m.tail.forEach((b, i) => {
      const w = Math.sin(t * p.tailSpeed * 1.6 - i * 0.6) * p.tailAmp * 0.35;
      // curl around the body when sleeping
      rotB(b, (i === 0 ? -lie * 0.5 : 0) + sleepy * (i === 0 ? 0.6 : 0.15), w + sleepy * (i < 3 ? 0.55 : 0.3), w * 0.4);
    });
  } else if (m.tail[0]) {
    rotB(m.tail[0], -lie * 0.3 + flop * 0.3, wag, 0);
    // a short puff tail tucks under a cape instead of poking through it
    m.tail[0].scale.setScalar(m.gearMeshes.cape ? 0.4 : 1);
  }

  // eyes: blink, sleep, happy
  m.nextBlink -= dt;
  if (m.nextBlink <= 0) { m.blink = 0.14; m.nextBlink = 2 + Math.random() * 4; if (Math.random() < 0.2) m._double = true; }
  if (m.blink > 0) { m.blink -= dt; if (m.blink <= 0 && m._double) { m._double = false; m.blink = 0.12; } }
  const blinkK = m.blink > 0 ? Math.sin(clamp(m.blink / 0.14, 0, 1) * Math.PI) : 0;
  const open = clamp(p.eyeOpen * (1 - blinkK * 0.92), 0.06, 1);
  const happy = p.happy > 0.5;
  const frowning = (p.frown || 0) > 0.45 && !happy;
  const closed = !happy && open < 0.25;
  m.eyes.forEach((e) => {
    if (!e) return;
    e.scale.y = e.userData.baseScale.y * open;
    e.visible = !happy && !closed;
    if (e.userData.basePos) {
      const lx = clamp(p.eyeLookX || 0, -1, 1), ly = clamp(p.eyeLookY || 0, -1, 1);
      e.position.set(e.userData.basePos.x + lx * 0.045, e.userData.basePos.y + ly * 0.03, e.userData.basePos.z);
    }
  });
  m.happyEyes.forEach((e) => showPart(e, happy));
  m.closedEyes.forEach((e) => showPart(e, closed));
  if (m.mouthG) m.mouthG.visible = p.mouth < 0.5 && !frowning;
  if (m.mouthOpen) m.mouthOpen.visible = p.mouth >= 0.5 && !frowning;
  if (m.mouthFrown) m.mouthFrown.visible = frowning && p.mouth < 0.5;
  if (m.sadBrows) m.sadBrows.visible = frowning || (p.brow || 0) > 0.4;

  // Dizzy stars
  if ((p.dizzy || 0) > 0.4 && m.sparkG && m._sparkAcc > 0.2 && m.sparks.length < 6) {
    m._sparkAcc = 0;
    const s = starMesh(0.08, 0.035, '#ffe36b', 0.03, '#c58a2a');
    const a = t * 3 + m.sparks.length;
    s.position.set(Math.cos(a) * 0.7, 2.0, 0.5 + Math.sin(a) * 0.2);
    s.userData.life = 0.7; s.userData.v = 0.15; s.userData.spin = 4;
    m.sparkG.add(s); m.sparks.push(s);
  }

  // gear animation
  const g = m.gearMeshes;
  if (g.cape) g.cape.rotation.x = (m.species === 'lumi' ? 0.25 : 0.42) + Math.min(0.5, p.legAmp * 0.8) + Math.sin(t * 5) * 0.05 - p.sit * 0.2;
  WING_U.uTime.value = t;
  if (g.wings) {
    const flap = Math.sin(t * (p.legAmp > 0.3 ? 14 : 3)) * 0.28;
    (g.wings.children[0]?.children || []).filter((w) => w.name === 'wing_L' || w.name === 'wing_R').forEach((w, i) => {
      const s = i ? -1 : 1;
      // Flutter up/down; keep the wings fanned out to the sides so they stay visible from the front.
      w.rotation.z = s * (0.08 + flap);
      w.rotation.y = s * 0.10;
    });
  }
  m.slots.weapon.rotation.x = -0.25 + p.weaponSwing + Math.sin(ph) * p.legAmp * 0.3;
  m.slots.shield.rotation.x = Math.sin(ph + Math.PI) * p.legAmp * 0.2;

  if (m.ball) {
    const playing = p.happy > 0.5 && p.legAmp > 0.3;
    m._ballK = lerp(m._ballK || 0, playing ? 1 : 0, 1 - Math.exp(-dt * 6));
    m.ball.visible = m._ballK > 0.05;
    m.ball.scale.setScalar(m._ballK);
    m.ball.position.y = 0.2 + Math.abs(Math.sin(t * 6 + 1.2)) * 0.5;
    m.ball.rotation.x += dt * 5;
  }

  // excitement sparkles
  m._sparkAcc = (m._sparkAcc || 0) + dt;
  if (p.happy > 0.5 && (p.jump > 0.05 || p.mouth > 0.5) && m._sparkAcc > 0.12 && m.sparks.length < 10) {
    m._sparkAcc = 0;
    const s = starMesh(0.09, 0.04, Math.random() < 0.5 ? '#ffe36b' : '#ffb3d1', 0.03, '#c58a2a');
    s.position.set((Math.random() - 0.5) * 2.6, 1.4 + Math.random() * 1.4, 0.4 + Math.random() * 0.3);
    s.userData.life = 0.9; s.userData.v = 0.6 + Math.random() * 0.5; s.userData.spin = (Math.random() - 0.5) * 6;
    m.sparkG.add(s); m.sparks.push(s);
  } else if (m.lovedSparkle && m._sparkAcc > 0.9 && m.sparks.length < 4) {
    m._sparkAcc = 0;
    const s = starMesh(0.08, 0.032, Math.random() < 0.5 ? '#ffe36b' : '#ffb3d1', 0.02, '#c58a2a');
    s.position.set((Math.random() - 0.5) * 1.6, 1.6 + Math.random() * 0.8, 0.5);
    s.userData.life = 0.9; s.userData.v = 0.3; s.userData.spin = (Math.random() - 0.5) * 4;
    m.sparkG.add(s); m.sparks.push(s);
  } else if (m.idleSparkle && (p.sit > 0.4 || p.lie > 0.4) && p.happy < 0.6 && m._sparkAcc > 1.6 && m.sparks.length < 3) {
    m._sparkAcc = 0;
    const s = starMesh(0.07, 0.03, Math.random() < 0.5 ? '#ffe36b' : '#d8c6ff', 0.02, '#c58a2a');
    s.position.set((Math.random() - 0.5) * 1.4, 1.8 + Math.random() * 0.6, 0.45);
    s.userData.life = 0.85; s.userData.v = 0.25; s.userData.spin = (Math.random() - 0.5) * 3;
    m.sparkG.add(s); m.sparks.push(s);
  }
  for (let i = m.sparks.length - 1; i >= 0; i--) {
    const s = m.sparks[i]; s.userData.life -= dt;
    s.position.y += s.userData.v * dt; s.rotation.z += s.userData.spin * dt;
    const l = s.userData.life; s.scale.setScalar(Math.max(0.01, Math.sin(clamp(l / 0.9, 0, 1) * Math.PI)) * 1.2);
    if (l <= 0) { m.sparkG.remove(s); m.sparks.splice(i, 1); }
  }

  // hit flash
  if (m.flash > 0 || m._flashOn) {
    m.flash = Math.max(0, m.flash - dt);
    const amt = Math.min(0.22, m.flash * 1.5);
    for (const mt of Object.values(m.mats)) if (mt.userData.kind !== 'outline' && mt.uniforms) mt.uniforms.uFlashK.value = amt;
    setFlash(m, amt);
    m._flashOn = m.flash > 0;
  }
}

function setFlash(m, amount) {
  if (!m._flashMats) {
    m._flashMats = [];
    for (const s of [...Object.values(m.slots), m.faceSlot]) s.traverse((o) => {
      if (o.isMesh && o.material && o.material.isMeshToonMaterial && !o.userData.isOutline) {
        o.material = o.material.clone(); o.userData.baseEmissive = o.material.emissive.clone(); m._flashMats.push(o);
      }
    });
  }
  for (const o of m._flashMats) o.material.emissive.copy(o.userData.baseEmissive).lerp(new THREE.Color('#ff8a92'), Math.min(1, amount * 0.8));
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
    else if (m.slots[slot]) m.slots[slot].add(gm);
    if (item.model === 'cape') m.gearMeshes.cape = gm;
    if (item.model === 'wings') m.gearMeshes.wings = gm;
  }
  const headItem = GEAR_BY_ID[(eq || {}).head];
  const covers = !!(headItem && ['helmet', 'cap', 'wizard', 'crown'].includes(headItem.model));
  const holes = !!(headItem && ['helmet', 'wizard'].includes(headItem.model));
  // hide head decorations together with their outline hulls (the hulls are siblings, not children)
  const show = (node, v) => { if (!node) return; node.visible = v; node.traverse((o) => { if (o.userData.outlineMesh) o.userData.outlineMesh.visible = v; }); };
  // every head item (including the forehead tiara) covers the crown of the head, so
  // Mochi's sprout, Bamboo's leaf clip and Lumi's forehead star always tuck away under it
  show(m.sprout, !covers);
  show(m.nodes.leafclip, !covers);
  show(m.nodes.star, !covers);
  m._tuckEars = holes;
  m.headModel = headItem ? headItem.model : null;
}


const METAL_OUT = '#3a3f48';
const HEAD_MODELS = new Set(['cap', 'helmet', 'wizard', 'crown']);
const HEAD_XFORM = {
  mochi: {
    cap:     { p: [0, 0.00, 0.02], r: [0.00, 0, 0], s: 1.00 },
    helmet:  { p: [0, 0.02, 0.00], r: [-0.04, 0, 0], s: 1.00 },
    wizard:  { p: [0, 0.00, 0.00], r: [-0.04, 0, 0], s: 1.00 },
    crown:   { p: [0, 0.00, 0.00], r: [0.00, 0, 0], s: 1.00 },
  },
  lumi: {
    cap:     { p: [0, 0.00, 0.02], r: [-0.04, 0, 0], s: 1.00 },
    helmet:  { p: [0, 0.00, 0.00], r: [-0.04, 0, 0], s: 1.00 },
    wizard:  { p: [0, -0.02, 0.00], r: [-0.06, 0, 0], s: 1.00 },
    crown:   { p: [0, 0.00, 0.02], r: [0.00, 0, 0], s: 1.00 },
  },
  bamboo: {
    cap:     { p: [0, 0.00, 0.00], r: [-0.04, 0, 0], s: 1.00 },
    helmet:  { p: [0, 0.00, 0.00], r: [-0.04, 0, 0], s: 1.00 },
    wizard:  { p: [0, -0.02, 0.00], r: [-0.06, 0, 0], s: 1.00 },
    crown:   { p: [0, 0.02, 0.00], r: [0.00, 0, 0], s: 1.00 },
  },
};
const HELD_XFORM = {
  sword:  { p: [0.00, 0.06, 0.08], r: [0.05, 0.22, 0.28], s: 1.18 },
  hammer: { p: [0.04, 0.08, 0.16], r: [0.10, 0.35, 0.18], s: 1.12 },
  staff:  { p: [-0.04, 0.0, 0.08], r: [0.05, 0.15, 0.36], s: 1.05 },
  round:  { p: [0, 0, 0], r: [0, -1.15, 0], s: 1.05 },
  heater: { p: [0, 0, 0], r: [0, -1.15, 0], s: 1.05 },
  cape:   { p: [0, 0.08, -0.04], r: [0, 0, 0], s: 1.05 },
  wings:  { p: [0, 0.24, -0.06], r: [0, 0, 0], s: 1.32 },
  bell:   { p: [0, 0.04, 0.04], r: [0, 0, 0], s: 1.12 },
  amulet: { p: [0, 0.02, 0.02], r: [0, 0, 0], s: 0.85 },
};
// per-species nudges on top of HELD_XFORM (body shapes differ: Lumi's chest is narrower, Bamboo's muzzle lower)
const SPECIES_XFORM = {
  mochi:  { cape: { p: [0, 0.07, -0.08] } },
  lumi:   {},
  bamboo: { cape: { p: [0, 0.06, -0.18] }, amulet: { p: [0.0, -0.10, 0.13] }, bell: { p: [0, -0.04, 0.10] } },
};

function gearRole(mat) {
  const n = (mat && mat.name) || 'primary';
  return n.split('.')[0];
}

// Iridescent fairy-wing shader: pearly pink root -> item colour -> lilac edge, fresnel glow and a slow shimmer band.
const WING_U = { uTime: { value: 0 } };
const wingMats = new Map();
function wingMat(color) {
  if (wingMats.has(color)) return wingMats.get(color);
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: WING_U.uTime, uColor: { value: new THREE.Color(color) }, uFlashK: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uColor; uniform float uFlashK;
      varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main() {
        vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vV);
        float t = clamp(length(vP.xy) / 0.95, 0.0, 1.0);
        vec3 root = vec3(1.0, 0.86, 0.95);
        vec3 edge = vec3(0.62, 0.45, 1.0);
        vec3 col = mix(root, uColor, smoothstep(0.08, 0.5, t));
        col = mix(col, edge, smoothstep(0.55, 0.98, t));
        float fr = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.0);
        col += fr * vec3(0.35, 0.3, 0.4);
        float sh = 0.5 + 0.5 * sin(vP.x * 9.0 + vP.y * 7.0 - uTime * 2.2);
        col += pow(sh, 10.0) * vec3(0.35, 0.32, 0.3);
        float l = 0.82 + 0.18 * smoothstep(-0.4, 0.6, dot(N, normalize(vec3(-0.45, 0.8, 0.62))));
        col *= l;
        col = mix(col, vec3(1.0, 0.55, 0.6), uFlashK);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
  });
  wingMats.set(color, m);
  return m;
}

function lighten(hex, k) { return '#' + new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k).getHexString(); }
function gearMat(role, item) {
  const col = item.color;
  switch (role) {
    case 'primary': return toon(col, { emissive: new THREE.Color(col).multiplyScalar(item.model === 'shades' ? 0.25 : 0.08) });
    case 'gold':    return toon('#ffd23f', { emissive: new THREE.Color('#4a3500') });
    case 'trim':    return toon(item.trim || '#ffd23f', { emissive: new THREE.Color(item.trim || '#ffd23f').multiplyScalar(0.25) });
    case 'lining':  return toon(item.lining || lighten(col, 0.55), { emissive: new THREE.Color(item.lining || lighten(col, 0.55)).multiplyScalar(0.18) });
    case 'frame':   return toon(item.trim || '#ff6fb0', { emissive: new THREE.Color(item.trim || '#ff6fb0').multiplyScalar(0.2) });
    case 'wood':    return toon('#8a5a2b');
    case 'cream':   return toon('#fff4e0');
    case 'white':   return toon('#ffffff');
    case 'pearl':   return toon('#fff8f0', { emissive: new THREE.Color('#2a2420') });
    case 'black':   return toon('#1a1a1c');
    case 'knob':    return toon('#3a3d48');
    case 'gem':     return toon('#3bd1ff', { emissive: new THREE.Color('#0a4a66') });
    case 'gem2':    return toon('#ff3b7b', { emissive: new THREE.Color('#661028') });
    case 'gem3':    return toon('#3fe07a', { emissive: new THREE.Color('#0a4a20') });
    case 'gem4':    return toon('#b46bff', { emissive: new THREE.Color('#33106a') });
    case 'silver':  return toon('#d0d6dc');
    case 'steel':   return toon('#eef3f8', { emissive: new THREE.Color('#1a2430') });
    case 'steel2':  return toon('#a9bccf', { emissive: new THREE.Color('#0e1822') });
    case 'leather': return toon('#6b3f22');
    case 'accent':  return toon('#e8453c');
    case 'flame':   return toon('#ffd23f', { emissive: new THREE.Color('#aa5a00') });
    case 'wing':    return wingMat(col);
    case 'wingedge': return toon('#ffffff', { emissive: new THREE.Color('#3a3040') });
    case 'glow': {
      const gcol = new THREE.Color(col).lerp(new THREE.Color('#7eb8dc'), 0.35);
      return toon('#' + gcol.getHexString(), { emissive: gcol.clone().multiplyScalar(0.5) });
    }
    case 'bow':     return toon('#e8453c');
    case 'leaf':    return toon('#6cc24a');
    default:        return toon(col);
  }
}
function gearOutline(role, item) {
  const map = {
    gold: '#7a5a00', trim: '#5a3a10', wood: '#3b2b1b', cream: '#6b4a32', black: '#000000', knob: '#101014',
    gem: '#0f4a66', gem2: '#6a1030', gem3: '#0f5a2a', gem4: '#3a1470', silver: METAL_OUT, steel: '#4a5868', steel2: null,
    leather: '#2b1a10', accent: '#5a1a14', glow: '#3a5a6a', bow: '#5a1a14', leaf: '#2f5f1e', pearl: '#8a7a70',
    wing: '#4a3a8a', wingedge: '#6a4aa8', flame: null, white: '#6a6a7a', frame: '#4a1030',
  };
  if (role === 'primary' || role === 'lining') {
    const c = new THREE.Color(role === 'lining' ? (item.lining || item.color) : item.color); c.multiplyScalar(0.3);
    return '#' + c.getHexString();
  }
  return role in map ? map[role] : '#3b2b2b';
}

// Even-width outlines: push a back-face hull out along averaged (crease-free) normals, so thin blades,
// wings and gems get the same line weight everywhere instead of a bounding-sphere scale.
const hullMats = new Map();
function hullMat(color, w) {
  const key = color + '|' + w.toFixed(4);
  if (hullMats.has(key)) return hullMats.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uW: { value: w } },
    vertexShader: /* glsl */`
      attribute vec3 onormal; uniform float uW;
      void main() { vec4 mv = modelViewMatrix * vec4(position + normalize(onormal) * uW, 1.0); mv.z -= uW * 0.6; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0);
      #include <colorspace_fragment>
    }`,
    side: THREE.BackSide,
  });
  hullMats.set(key, m);
  return m;
}
function ensureOutlineNormals(geo) {
  if (geo.attributes.onormal) return;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count;
  const acc = new Map(); const keys = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
    keys[i] = k;
    const a = acc.get(k) || [0, 0, 0];
    a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); acc.set(k, a);
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = acc.get(keys[i]); const l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
  }
  geo.setAttribute('onormal', new THREE.BufferAttribute(out, 3));
}
function addGearOutline(mesh, color, thickness = 0.02) {
  if (!color) return;
  ensureOutlineNormals(mesh.geometry);
  mesh.geometry.computeBoundingSphere();
  const r = mesh.geometry.boundingSphere.radius || 1;
  const w = Math.min(thickness, Math.max(0.006, r * 0.16));
  const o = new THREE.Mesh(mesh.geometry, hullMat(color, w));
  o.userData.isOutline = true;
  o.renderOrder = -1;
  o.frustumCulled = false;
  mesh.add(o);
}

function gearTemplateKey(item, species) {
  if (HEAD_MODELS.has(item.model)) return `g_${item.model}_${species}`;
  if (item.model === 'amulet') return item.id === 'clover_charm' ? 'g_amulet_clover' : 'g_amulet_heart';
  if (item.variant && GEAR_TEMPLATES[`g_${item.model}_${item.variant}`]) return `g_${item.model}_${item.variant}`;
  return `g_${item.model}`;
}

export function buildGear(item, species) {
  const src = GEAR_TEMPLATES[gearTemplateKey(item, species)];
  if (!src) return null;
  const inner = src.clone(true);
  inner.position.set(0, 0, 0); // keep the template's own rotation (e.g. pot lid faces +X), drop its scene offset
  const g = new THREE.Group(); g.add(inner); g.name = 'gear_' + item.id;
  const meshes = [];
  inner.traverse((o) => { if (o.isMesh && !o.userData.isOutline) meshes.push(o); });
  for (const o of meshes) {
    const role = gearRole(o.material);
    o.material = gearMat(role, item);
    o.frustumCulled = false;
    const thick = role === 'wing' ? 0.014 : role === 'wingedge' ? 0.008 : (role.startsWith('gem') || role === 'pearl') ? 0.009 : 0.018;
    addGearOutline(o, gearOutline(role, item), thick);
  }
  if (HEAD_XFORM[species] && HEAD_XFORM[species][item.model]) {
    const x = HEAD_XFORM[species][item.model];
    g.position.set(...x.p);
    g.rotation.set(...x.r);
    g.scale.setScalar(x.s);
  } else if (HELD_XFORM[item.model]) {
    const x = { ...HELD_XFORM[item.model], ...((SPECIES_XFORM[species] || {})[item.model] || {}) };
    if (x.p) g.position.set(...x.p);
    if (x.r) g.rotation.set(...x.r);
    if (x.s) g.scale.setScalar(x.s);
  }
  return g;
}
