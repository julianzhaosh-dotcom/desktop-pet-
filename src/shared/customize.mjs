// First-open (and later) pet customization — mix-and-match look recipe + name.
import { SPECIES } from './pets.mjs';
import { COLORWAYS, ensureCollection, setStyleColorway } from './collection.mjs';
import { adoptPet, ensureRoster, stashActivePet } from './roster.mjs';
import {
  normalizeLook, speciesDefaultLook, partOptions, PART_KEYS, resolveLookMods,
} from './parts.mjs';

/** Kept for Album swatches; creator coat colors are richer (see parts.COATS). */
export const STARTER_COLORWAY_IDS = ['default', 'blush', 'mint'];
export const PLAY_COLORWAY_IDS = ['dusk'];

export function starterColorways() {
  return STARTER_COLORWAY_IDS.map((id) => COLORWAYS[id]).filter(Boolean);
}

export function isStarterColorway(id) {
  return STARTER_COLORWAY_IDS.includes(id);
}

export function needsFirstCustomize(save) {
  return !(save && save.pet && SPECIES[save.pet.species]);
}

export function normalizeName(name, species) {
  const sp = SPECIES[species] || SPECIES.mochi;
  const trimmed = String(name == null ? '' : name).trim().slice(0, 20);
  return trimmed || sp.name;
}

export function normalizeColorway(id, { allowPlayUnlocked = false, level = 1 } = {}) {
  const c = COLORWAYS[id];
  if (!c) return 'default';
  if (isStarterColorway(c.id)) return c.id;
  if (allowPlayUnlocked && c.unlock && level >= (c.unlock.level || 1)) return c.id;
  if (allowPlayUnlocked && !c.unlock) return c.id;
  return 'default';
}

/** Map a creator coat onto the closest legacy Album colorway for compatibility. */
export function colorwayFromCoat(coatId) {
  const map = {
    cream: 'default', peach: 'blush', snow: 'default', cocoa: 'default',
    midnight: 'dusk', mintfog: 'mint', lavender: 'dusk', honey: 'blush',
  };
  return map[coatId] || 'default';
}

export function normalizeDraft(draft = {}, opts = {}) {
  const mode = opts.mode || 'create';
  const level = opts.level || 1;
  const species = SPECIES[draft.species] ? draft.species : 'mochi';
  const name = normalizeName(draft.name, species);
  const look = normalizeLook(draft.look || draft, { species, mode, level });
  // Prefer explicit colorway; else derive a soft Album tint from the coat.
  const colorway = draft.colorway
    ? normalizeColorway(draft.colorway, { allowPlayUnlocked: mode !== 'create', level })
    : colorwayFromCoat(look.coat);
  return { species, name, colorway, look };
}

export function createChoices(draft) {
  return normalizeDraft(draft, { mode: 'create', level: 1 });
}

function paintColorway(save, id) {
  if (!isStarterColorway(id)) {
    if (!setStyleColorway(save, id)) {
      save.style.colorway = 'default';
      return 'default';
    }
  } else {
    save.style.colorway = id;
  }
  return id;
}

function writeLook(save, look, name) {
  ensureCollection(save);
  save.style = save.style || { title: 'species', colorway: 'default', idleBits: [] };
  save.style.look = { ...look };
  if (name && save.pet) save.pet.name = name;
  stashActivePet(save);
  if (save.roster && save.pet && save.roster[save.pet.species]) {
    save.roster[save.pet.species].name = save.pet.name;
    save.roster[save.pet.species].colorway = save.style.colorway;
    save.roster[save.pet.species].look = { ...look };
  }
}

/**
 * Apply look choices without touching coins, items, cards, or goals.
 * Modes: restyle | invite
 */
export function applyCustomize(save, draft, mode = 'restyle') {
  if (!save) return { ok: false, reason: 'no-save' };
  ensureCollection(save);
  ensureRoster(save);
  const level = Math.max(
    (save.pet && save.pet.level) || 1,
    ...Object.values(save.roster || {}).map((p) => (p && p.level) || 1),
  );
  const d = normalizeDraft(draft, { mode, level });

  if (mode === 'restyle') {
    d.colorway = paintColorway(save, d.colorway);
    writeLook(save, d.look, d.name);
    return { ok: true, mode: 'restyle', ...d };
  }

  if (mode === 'invite') {
    stashActivePet(save);
    const coins = save.coins;
    const inventory = save.inventory;
    const cards = save.cards;
    const quests = save.quests;
    const r = adoptPet(save, d.species, d.name);
    save.coins = coins;
    save.inventory = inventory;
    save.cards = cards;
    save.quests = quests;
    d.colorway = paintColorway(save, d.colorway);
    writeLook(save, d.look, d.name);
    return {
      ok: !!r.ok, mode: 'invite', adopted: !!r.adopted, already: !!r.already,
      switched: !!r.switched, ...d, reason: r.reason,
    };
  }

  return { ok: false, reason: 'unknown-mode' };
}

export function colorwayOptionsFor(save, mode = 'create') {
  ensureCollection(save || { pet: { level: 1 }, style: {} });
  let lv = (save && save.pet && save.pet.level) || 1;
  if (save && save.roster) {
    for (const p of Object.values(save.roster)) if (p && p.level > lv) lv = p.level;
  }
  return Object.values(COLORWAYS).map((c) => {
    const starter = isStarterColorway(c.id);
    const unlocked = starter || (c.unlock ? lv >= (c.unlock.level || 1) : true);
    const available = mode === 'create' ? starter : unlocked;
    return { ...c, starter, unlocked, available };
  });
}

export function lookOptionsFor(save, mode = 'create') {
  let lv = (save && save.pet && save.pet.level) || 1;
  if (save && save.roster) {
    for (const p of Object.values(save.roster)) if (p && p.level > lv) lv = p.level;
  }
  const opts = { mode: mode === 'create' ? 'create' : 'restyle', level: lv };
  return {
    ears: partOptions('ears', opts),
    face: partOptions('face', opts),
    coat: partOptions('coat', opts),
    accent: partOptions('accent', opts),
    shape: partOptions('shape', opts),
  };
}

export { speciesDefaultLook, normalizeLook, PART_KEYS, resolveLookMods };
