// Species definitions, progression and fighter stats.
import { gearStats } from './items.mjs';

export const SPECIES = {
  mochi: {
    id: 'mochi', name: 'Mochi', title: 'the Cloud Pup', emoji: '🐶',
    blurb: 'A fluffy, cheerful puppy with a little sprout. Loyal and tough.',
    base: { hp: 120, atk: 14.5, def: 9, spd: 11, crit: 5 },
    growth: { hp: 14, atk: 2.35, def: 1.4, spd: 0.25, crit: 0.3 },
    skill: { id: 'cloud_pounce', name: 'Cloud Pounce', mult: 1.7, desc: 'A heavy fluffy pounce (170% damage).' },
    passive: { id: 'fluffy_guard', name: 'Fluffy Guard', desc: 'Takes 12% less damage.' },
    color: '#fff1d6', accent: '#9b6b43',
  },
  lumi: {
    id: 'lumi', name: 'Lumi', title: 'the Star Kitten', emoji: '🐱',
    blurb: 'A mysterious black kitten with a starry spark. Fast and sharp.',
    base: { hp: 102, atk: 14.5, def: 7, spd: 12.5, crit: 10 },
    growth: { hp: 11.5, atk: 2.3, def: 1.1, spd: 0.3, crit: 0.35 },
    skill: { id: 'starfall', name: 'Starfall', mult: 1.45, pierce: 0.5, desc: 'Falling stars that ignore half of defense.' },
    passive: { id: 'nine_lives', name: 'Nine Lives', desc: 'Survives one lethal hit with 1 HP.' },
    color: '#2b2835', accent: '#b98cf0',
  },
  bamboo: {
    id: 'bamboo', name: 'Bamboo', title: 'the Leaf Bunny', emoji: '🐰',
    blurb: 'A gentle bunny wrapped in a leaf scarf. Calm and resilient.',
    base: { hp: 112, atk: 13, def: 10, spd: 11.5, crit: 6 },
    growth: { hp: 13.5, atk: 2.0, def: 1.35, spd: 0.25, crit: 0.3 },
    skill: { id: 'leaf_storm', name: 'Leaf Storm', hits: 3, mult: 0.62, desc: 'Three whirling leaf strikes (3 x 62%).' },
    passive: { id: 'photosynthesis', name: 'Photosynthesis', desc: 'Heals 3% max HP each turn.' },
    color: '#ffffff', accent: '#6cc24a',
  },
};
export const SPECIES_IDS = Object.keys(SPECIES);

export const MAX_LEVEL = 50;
export function xpToNext(level) {
  return Math.round(40 + level * 25 + level * level * 6);
}

// Adds XP, handles multi-level-ups. Returns number of levels gained.
export function addXp(pet, amount) {
  let gained = 0;
  pet.xp = (pet.xp || 0) + Math.max(0, Math.round(amount));
  while (pet.level < MAX_LEVEL && pet.xp >= xpToNext(pet.level)) {
    pet.xp -= xpToNext(pet.level);
    pet.level += 1;
    gained += 1;
  }
  if (pet.level >= MAX_LEVEL) pet.xp = Math.min(pet.xp, xpToNext(pet.level));
  return gained;
}

export function skillsFor(species, level) {
  const sp = SPECIES[species];
  const list = [{ ...sp.passive, kind: 'passive', unlock: 1 }];
  list.push({ ...sp.skill, kind: 'active', unlock: 3 });
  list.push({ id: 'second_wind', name: 'Second Wind', kind: 'passive', unlock: 5, desc: 'Once per duel, heals 25% HP when below 30%.' });
  list.push({ id: 'focus', name: 'Focus', kind: 'passive', unlock: 8, desc: '+5% crit chance and +10% crit damage.' });
  return list.map((s) => ({ ...s, unlocked: level >= s.unlock }));
}

export function computeStats(species, level, equipped) {
  const sp = SPECIES[species];
  if (!sp) throw new Error('Unknown species ' + species);
  const lv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level || 1)));
  const g = gearStats(equipped || {});
  const s = {};
  for (const k of ['hp', 'atk', 'def', 'spd', 'crit']) {
    s[k] = sp.base[k] + sp.growth[k] * (lv - 1) + (g[k] || 0);
  }
  s.hp = Math.round(s.hp);
  s.atk = Math.round(s.atk * 10) / 10;
  s.def = Math.round(s.def * 10) / 10;
  s.spd = Math.max(1, Math.round(s.spd * 10) / 10);
  s.crit = Math.min(60, Math.round(s.crit * 10) / 10);
  return s;
}

// A fighter is the canonical, server-recomputable description of a pet in a duel.
// Pre-fight stance is part of the canonical fighter (server recomputes it).
// `steady` is a no-op so existing seeds replay identically.
export const STANCES = {
  steady: { id: 'steady', name: 'Steady', hint: 'Balanced and familiar.', atk: 1, def: 1, spd: 1 },
  swift:  { id: 'swift',  name: 'Swift',  hint: 'A little quicker, a little less guarded.', atk: 1, def: 0.95, spd: 1.08 },
  guard:  { id: 'guard',  name: 'Guard',  hint: 'A little sturdier, a slightly softer hit.', atk: 0.95, def: 1.08, spd: 1 },
};
export function normalizeStance(id) {
  return STANCES[id] ? id : 'steady';
}

export function makeFighter({ name, species, level, equipped, stance } = {}) {
  const lv = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level || 1)));
  const eq = {};
  for (const [slot, id] of Object.entries(equipped || {})) if (id) eq[slot] = id;
  const stanceId = normalizeStance(stance);
  const stats = computeStats(species, lv, eq);
  const mul = STANCES[stanceId];
  if (mul && stanceId !== 'steady') {
    stats.atk = Math.round(stats.atk * mul.atk * 10) / 10;
    stats.def = Math.round(stats.def * mul.def * 10) / 10;
    stats.spd = Math.max(1, Math.round(stats.spd * mul.spd * 10) / 10);
  }
  return {
    name: String(name || SPECIES[species].name).slice(0, 24),
    species,
    level: lv,
    equipped: eq,
    stance: stanceId,
    stats,
    skills: skillsFor(species, lv).filter((s) => s.unlocked).map((s) => s.id),
  };
}

export function powerScore(f) {
  const s = f.stats;
  return Math.round(s.hp * 0.5 + s.atk * 4 + s.def * 3 + s.spd * 3 + s.crit * 2);
}
