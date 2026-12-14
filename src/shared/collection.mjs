// Collection album, play-unlocked titles / colorways / idle bits. Nothing here is paid.
import { GEAR } from './items.mjs';

export const GEAR_TOTAL = GEAR.length; // 21

// Cosmetic colorways: a soft body tint + rim, applied in the existing pet shader (no new art).
export const COLORWAYS = {
  // Classic / Blush / Mint are free at first-open customize; Dusk stays a play unlock.
  default: { id: 'default', name: 'Classic', tint: '#ffffff', rim: null, unlock: { level: 1 }, starter: true },
  blush:   { id: 'blush',   name: 'Blush',   tint: '#ffd6e4', rim: '#ffb0c8', unlock: { level: 1 }, starter: true },
  mint:    { id: 'mint',    name: 'Mint',    tint: '#d8ffe8', rim: '#9fe8c4', unlock: { level: 1 }, starter: true },
  dusk:    { id: 'dusk',    name: 'Dusk',    tint: '#e4ddff', rim: '#b9a6ff', unlock: { level: 16 }, starter: false },
};

export const TITLES = [
  { id: 'species',    name: null,              unlock: { level: 1 }, speciesTitle: true }, // uses SPECIES[id].title
  { id: 'pal',        name: 'Desktop Pal',     unlock: { level: 8 } },
  { id: 'collector',  name: 'Collector',       unlock: { found: 10 } },
  { id: 'scout',      name: 'Window Scout',    unlock: { level: 16 } },
  { id: 'archivist',  name: 'Archivist',       unlock: { found: 21 } },
];

export const IDLE_BITS = [
  { id: 'perky',    name: 'Perky ears',     hint: 'A little perkier while sitting still.', unlock: { level: 8 } },
  { id: 'sparkle',  name: 'Idle sparkle',   hint: 'A tiny sparkle now and then when sitting.', unlock: { level: 10 } },
  { id: 'showoff',  name: 'Show-off stretch', hint: 'Stretches a bit more often when idle.', unlock: { level: 14 } },
];

export function hexToRgb(hex) {
  const h = String(hex || '#ffffff').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

export function ensureCollection(save) {
  if (!save) return save;
  if (!save.foundGear || typeof save.foundGear !== 'object') save.foundGear = {};
  // Inventory is the source of truth for anything already owned.
  const inv = save.inventory || {};
  for (const id of Object.keys(inv)) {
    if (inv[id] > 0 && GEAR.some((g) => g.id === id)) save.foundGear[id] = true;
  }
  // Gear worn by any roster pet also counts.
  const worn = [];
  if (save.equipped) worn.push(save.equipped);
  if (save.roster) {
    for (const p of Object.values(save.roster)) if (p && p.equipped) worn.push(p.equipped);
  }
  for (const eq of worn) {
    for (const id of Object.values(eq || {})) {
      if (id && GEAR.some((g) => g.id === id)) save.foundGear[id] = true;
    }
  }
  if (!save.style) save.style = { title: 'species', colorway: 'default', idleBits: [] };
  return save;
}

export function discoverGear(save, id) {
  if (!save || !id) return false;
  ensureCollection(save);
  if (!GEAR.some((g) => g.id === id)) return false;
  if (save.foundGear[id]) return false;
  save.foundGear[id] = true;
  return true;
}

export function foundGearCount(save) {
  ensureCollection(save);
  return GEAR.filter((g) => save.foundGear[g.id]).length;
}

export function highestRosterLevel(save) {
  let lv = (save && save.pet && save.pet.level) || 1;
  if (save && save.roster) {
    for (const p of Object.values(save.roster)) {
      if (p && p.level > lv) lv = p.level;
    }
  }
  return lv;
}

export function isUnlocked(unlock, { level = 1, found = 0 } = {}) {
  if (!unlock) return true;
  if (unlock.level && level < unlock.level) return false;
  if (unlock.found && found < unlock.found) return false;
  return true;
}

export function collectionView(save) {
  ensureCollection(save);
  const level = highestRosterLevel(save);
  const found = foundGearCount(save);
  const ctx = { level, found };
  const gear = GEAR.map((g) => ({
    ...g,
    found: !!save.foundGear[g.id],
  }));
  const titles = TITLES.map((t) => ({ ...t, unlocked: isUnlocked(t.unlock, ctx) }));
  const colorways = Object.values(COLORWAYS).map((c) => ({ ...c, unlocked: isUnlocked(c.unlock, ctx) }));
  const idleBits = IDLE_BITS.map((b) => ({ ...b, unlocked: isUnlocked(b.unlock, ctx) }));
  const style = save.style || { title: 'species', colorway: 'default', idleBits: [] };
  return {
    found,
    total: GEAR_TOTAL,
    label: `${found} / ${GEAR_TOTAL} gear found`,
    gear,
    titles,
    colorways,
    idleBits,
    style: {
      title: style.title || 'species',
      colorway: style.colorway || 'default',
      idleBits: Array.isArray(style.idleBits) ? style.idleBits : [],
    },
    level,
  };
}

export function titleText(save, speciesTitle) {
  const view = collectionView(save);
  const id = view.style.title || 'species';
  const t = view.titles.find((x) => x.id === id && x.unlocked) || view.titles[0];
  if (!t || t.speciesTitle) return speciesTitle || '';
  return t.name;
}

export function setStyleTitle(save, id) {
  const view = collectionView(save);
  const t = view.titles.find((x) => x.id === id);
  if (!t || !t.unlocked) return false;
  save.style.title = id;
  return true;
}

export function setStyleColorway(save, id) {
  const view = collectionView(save);
  const c = view.colorways.find((x) => x.id === id);
  if (!c || !c.unlocked) return false;
  save.style.colorway = id;
  return true;
}

export function toggleIdleBit(save, id, on) {
  const view = collectionView(save);
  const b = view.idleBits.find((x) => x.id === id);
  if (!b || !b.unlocked) return false;
  const cur = new Set(save.style.idleBits || []);
  if (on) cur.add(id); else cur.delete(id);
  save.style.idleBits = [...cur];
  return true;
}

export function hasIdleBit(save, id) {
  ensureCollection(save);
  const view = collectionView(save);
  const b = view.idleBits.find((x) => x.id === id);
  return !!(b && b.unlocked && (save.style.idleBits || []).includes(id));
}
