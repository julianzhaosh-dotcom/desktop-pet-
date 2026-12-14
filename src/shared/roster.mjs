// Multi-pet roster: one friend on the desktop at a time. Coins, items, and cards are shared.
import { SPECIES, SPECIES_IDS } from './pets.mjs';

export function snapshotPet(save) {
  const p = save.pet;
  if (!p || !p.species) return null;
  const colorway = (save.style && save.style.colorway) || 'default';
  const look = (save.style && save.style.look) ? { ...save.style.look } : undefined;
  return {
    species: p.species,
    name: p.name || SPECIES[p.species].name,
    level: p.level || 1,
    xp: p.xp || 0,
    stats: { hunger: 85, energy: 90, happy: 85, ...(p.stats || {}) },
    equipped: { ...(save.equipped || {}) },
    colorway,
    look,
  };
}

export function applySnapshot(save, snap) {
  save.pet = {
    species: snap.species,
    name: snap.name || SPECIES[snap.species].name,
    level: snap.level || 1,
    xp: snap.xp || 0,
    stats: { hunger: 85, energy: 90, happy: 85, ...(snap.stats || {}) },
  };
  save.equipped = { ...(snap.equipped || {}) };
  save.activeSpecies = snap.species;
  if (!save.style) save.style = { title: 'species', colorway: 'default', idleBits: [] };
  if (snap.colorway) save.style.colorway = snap.colorway;
  if (snap.look) save.style.look = { ...snap.look };
}

export function ensureRoster(save) {
  if (!save) return save;
  if (!save.roster || typeof save.roster !== 'object') save.roster = {};
  if (save.pet && save.pet.species) {
    const id = save.pet.species;
    if (!save.roster[id]) save.roster[id] = snapshotPet(save);
    save.activeSpecies = id;
  }
  return save;
}

export function stashActivePet(save) {
  if (!save || !save.pet || !save.pet.species) return;
  ensureRoster(save);
  save.roster[save.pet.species] = snapshotPet(save);
}

export function rosterList(save) {
  ensureRoster(save);
  return SPECIES_IDS.map((id) => {
    const snap = save.roster[id];
    const active = !!(save.pet && save.pet.species === id);
    return {
      id,
      adopted: !!snap,
      active,
      name: snap ? snap.name : SPECIES[id].name,
      level: snap ? snap.level : 0,
      species: SPECIES[id],
    };
  });
}

export function switchToPet(save, species) {
  ensureRoster(save);
  if (!SPECIES[species]) return { ok: false, reason: 'unknown' };
  if (!save.roster[species]) return { ok: false, reason: 'not-adopted' };
  if (save.pet && save.pet.species === species) return { ok: true, switched: false };
  stashActivePet(save);
  applySnapshot(save, save.roster[species]);
  return { ok: true, switched: true };
}

// Adopt a new species, or switch to one already in the roster. Never resets coins, items, or cards.
export function adoptPet(save, species, name) {
  ensureRoster(save);
  if (!SPECIES[species]) return { ok: false, reason: 'unknown' };
  const label = (name && String(name).trim()) || SPECIES[species].name;
  if (save.roster[species]) {
    save.roster[species].name = label;
    const r = switchToPet(save, species);
    return { ...r, already: true };
  }
  stashActivePet(save);
  save.roster[species] = {
    species,
    name: label,
    level: 1,
    xp: 0,
    stats: { hunger: 85, energy: 90, happy: 85 },
    equipped: {},
    colorway: (save.style && save.style.colorway) || 'default',
    look: (save.style && save.style.look) ? { ...save.style.look } : undefined,
  };
  applySnapshot(save, save.roster[species]);
  return { ok: true, switched: true, adopted: true };
}

// If another roster pet is wearing this gear, take it back so only one friend wears a piece at a time.
export function unequipFromOthers(save, itemId, exceptSpecies) {
  if (!save || !save.roster || !itemId) return;
  for (const [id, snap] of Object.entries(save.roster)) {
    if (id === exceptSpecies || !snap || !snap.equipped) continue;
    for (const [slot, worn] of Object.entries(snap.equipped)) {
      if (worn === itemId) delete snap.equipped[slot];
    }
  }
}
