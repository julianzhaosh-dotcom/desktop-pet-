// Small offscreen renders used by the UI: 3D gear thumbnails (instead of emoji) and the pet's portrait.
// One shared WebGL context, results cached as data URLs; falls back to the emoji if WebGL is unavailable.
import * as THREE from '../../node_modules/three/build/three.module.js';
import { buildPet, buildGear, defaultPose } from './petModel.mjs';
import { GEAR_BY_ID } from '../shared/items.mjs';

const SIZE = 160;
let R = null;
const cache = new Map();
function renderer() {
  if (R) return R;
  R = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  R.setPixelRatio(1); R.setSize(SIZE, SIZE, false);
  R.outputColorSpace = THREE.SRGBColorSpace; R.setClearColor(0, 0);
  return R;
}
function lights(sc) {
  sc.add(new THREE.HemisphereLight(0xffffff, 0xffe0d0, 1.7));
  const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(-2, 3, 4); sc.add(dl);
}
// view angle per model family so the most characteristic face shows
const VIEW = {
  round: [0, -Math.PI / 2 + 0.35, 0], heater: [0, -Math.PI / 2 + 0.35, 0],
  cape: [0.15, Math.PI + 0.45, 0], wings: [0.1, 0.0, 0],
  sword: [0, 0, -0.62], hammer: [0, 0.3, -0.5], staff: [0, 0, -0.5],
  helmet: [0.5, 0.4, 0], wizard: [0.3, 0.45, 0], crown: [0.45, 0.0, 0], cap: [0.55, 0.4, 0],
  bell: [0.1, 0.3, 0], amulet: [0.1, 0.0, 0], shades: [0.05, 0.35, 0],
};

export function gearThumb(item) {
  if (!item || !item.model) return null;
  const key = 'g:' + item.id;
  if (cache.has(key)) return cache.get(key);
  let url = null;
  try {
    const sc = new THREE.Scene(); lights(sc);
    const g = buildGear(item, 'mochi');
    if (g) {
      g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.scale.setScalar(1);
      const holder = new THREE.Group(); holder.add(g);
      const v = VIEW[item.model] || [0, 0.4, 0];
      holder.rotation.set(v[0], v[1], v[2]);
      sc.add(holder);
      // thumbnails show the charm itself, not the long chain / collar
      holder.traverse((o) => { if (o.isMesh && /chain|collar/.test(o.name || '')) o.visible = false; });
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3();
      holder.traverse((o) => { if (o.isMesh && o.visible && !o.userData.isOutline) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
      const c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3());
      const r = Math.max(s.x, s.y) * 0.5 * 1.18 + 0.02;
      const cam = new THREE.OrthographicCamera(-r, r, r, -r, -20, 20);
      cam.position.set(c.x, c.y, c.z + 5); cam.lookAt(c);
      renderer().render(sc, cam);
      url = R.domElement.toDataURL('image/png');
    }
  } catch (e) { console.log('thumb failed', item.id, e && e.message); url = null; }
  cache.set(key, url);
  return url;
}

export function petPortrait(species, equipped = {}) {
  const eq = {};
  for (const sl of ['head', 'accessory']) if (equipped && equipped[sl]) eq[sl] = equipped[sl];
  const key = 'p:' + species + JSON.stringify(eq);
  if (cache.has(key)) return cache.get(key);
  let url = null;
  try {
    const sc = new THREE.Scene(); lights(sc);
    const m = buildPet(species, eq); sc.add(m.root);
    m.yawG.rotation.y = 0.28; m.nextBlink = 999;
    const pose = { ...defaultPose(), earPerk: 0.5, mouth: 0 };
    for (let k = 0; k < 30; k++) m.update(pose, 0.03, k * 0.03);
    const [dist, look] = { mochi: [6.3, 1.72], lumi: [6.9, 1.86], bamboo: [7.8, 2.02] }[species] || [6.6, 1.8];
    const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    cam.position.set(0, look + 0.25, dist); cam.lookAt(0, look, 0);
    renderer().render(sc, cam);
    url = R.domElement.toDataURL('image/png');
  } catch (e) { url = null; }
  cache.set(key, url);
  return url;
}

// <img> for gear, emoji for everything else (food, coins, xp)
export function iconHTML(itemOrCard, cls = 'gthumb') {
  const id = itemOrCard && (itemOrCard.itemId || itemOrCard.id);
  const g = id && GEAR_BY_ID[id];
  const url = g ? gearThumb(g) : null;
  return url ? `<img class="${cls}" src="${url}" alt="" draggable="false"/>` : (itemOrCard && itemOrCard.icon) || '';
}
