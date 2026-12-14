import test from 'node:test';
import assert from 'node:assert/strict';
import {
  needsFirstCustomize, createChoices, applyCustomize, normalizeDraft,
  colorwayFromCoat, speciesDefaultLook,
} from '../src/shared/customize.mjs';
import {
  EARS, FACES, COATS, ACCENTS, SHAPES, normalizeLook, looksEqual, partOptions, resolveLookMods,
} from '../src/shared/parts.mjs';
import { ensureCollection } from '../src/shared/collection.mjs';
import { ensureRoster, switchToPet } from '../src/shared/roster.mjs';

function baseSave(species = 'mochi') {
  return {
    seed: 'customize-test',
    pet: { species, name: 'Mochi', level: 4, xp: 12, stats: { hunger: 80, energy: 80, happy: 80 } },
    coins: 240,
    inventory: { kibble: 3, apple: 2, twig_sword: 1 },
    equipped: { weapon: 'twig_sword' },
    style: { title: 'species', colorway: 'default', idleBits: [], look: speciesDefaultLook(species) },
    cards: { day: '2026-12-05', draws: 2, history: [] },
    quests: { day: '2026-12-05', items: [{ id: 'chat', progress: 1, target: 1, done: true, claimed: true }], bonusClaimed: false },
    customized: true,
  };
}

test('first launch needs customize; existing pets do not', () => {
  assert.equal(needsFirstCustomize(null), true);
  assert.equal(needsFirstCustomize(baseSave()), false);
});

test('parts catalogs expose starter ears, faces, coats, accents and shapes', () => {
  assert.ok(Object.keys(EARS).length >= 5);
  assert.ok(Object.keys(FACES).length >= 5);
  assert.ok(Object.keys(COATS).length >= 6);
  assert.ok(Object.keys(ACCENTS).length >= 5);
  assert.ok(Object.keys(SHAPES).length >= 5);
  const createEars = partOptions('ears', { mode: 'create' });
  assert.ok(createEars.every((p) => p.starter ? p.available : !p.available || p.starter));
  assert.equal(partOptions('coat', { mode: 'create' }).find((c) => c.id === 'honey').available, false);
  assert.equal(partOptions('coat', { mode: 'restyle', level: 12 }).find((c) => c.id === 'honey').available, true);
});

test('createChoices stores a full look recipe', () => {
  const c = createChoices({
    species: 'lumi', name: 'Nova',
    look: { ears: 'folded', face: 'sharp', coat: 'lavender', accent: 'gold', shape: 'tall' },
  });
  assert.equal(c.species, 'lumi');
  assert.equal(c.name, 'Nova');
  assert.deepEqual(c.look, { ears: 'folded', face: 'sharp', coat: 'lavender', accent: 'gold', shape: 'tall' });
  assert.equal(c.colorway, colorwayFromCoat('lavender'));
});

test('normalizeLook falls back to species defaults and rejects locked parts on create', () => {
  const d = normalizeLook({ coat: 'honey', ears: 'nope' }, { species: 'mochi', mode: 'create' });
  assert.equal(d.ears, 'floppy');
  assert.equal(d.coat, 'cream'); // honey locked on create
  const later = normalizeLook({ coat: 'honey' }, { species: 'mochi', mode: 'restyle', level: 12 });
  assert.equal(later.coat, 'honey');
});

test('restyle updates look without wiping progress', () => {
  const save = baseSave('mochi');
  ensureRoster(save);
  ensureCollection(save);
  const before = { coins: save.coins, inv: { ...save.inventory }, cards: save.cards, quests: save.quests, level: save.pet.level };
  const r = applyCustomize(save, {
    species: 'lumi', name: 'Cloudpuff',
    look: { ears: 'tufted', face: 'sparkle', coat: 'peach', accent: 'rose', shape: 'rounder' },
  }, 'restyle');
  assert.equal(r.ok, true);
  assert.equal(save.pet.species, 'mochi');
  assert.equal(save.pet.name, 'Cloudpuff');
  assert.equal(save.style.look.ears, 'tufted');
  assert.equal(save.style.look.coat, 'peach');
  assert.equal(save.coins, before.coins);
  assert.deepEqual(save.inventory, before.inv);
  assert.equal(save.roster.mochi.look.face, 'sparkle');
});

test('invite customize adopts a friend with its own recipe and keeps the purse', () => {
  const save = baseSave('mochi');
  ensureRoster(save);
  applyCustomize(save, {
    name: 'Mochi', look: { ears: 'floppy', face: 'round', coat: 'cream', accent: 'caramel', shape: 'classic' },
  }, 'restyle');
  const before = { coins: save.coins, inv: { ...save.inventory } };
  const r = applyCustomize(save, {
    species: 'bamboo', name: 'Sprout',
    look: { ears: 'long', face: 'soft', coat: 'mintfog', accent: 'leaf', shape: 'fluffy' },
  }, 'invite');
  assert.equal(r.ok, true);
  assert.equal(r.adopted, true);
  assert.equal(save.pet.species, 'bamboo');
  assert.equal(save.style.look.shape, 'fluffy');
  assert.equal(save.coins, before.coins);
  assert.deepEqual(save.inventory, before.inv);
});

test('switching friends restores that friend\'s look recipe', () => {
  const save = baseSave('mochi');
  ensureRoster(save);
  applyCustomize(save, {
    name: 'Mochi', look: { ears: 'tufted', face: 'tiny', coat: 'cocoa', accent: 'caramel', shape: 'rounder' },
  }, 'restyle');
  applyCustomize(save, {
    species: 'lumi', name: 'Lumi',
    look: { ears: 'perky', face: 'sharp', coat: 'midnight', accent: 'lilac', shape: 'slim' },
  }, 'invite');
  assert.equal(save.style.look.coat, 'midnight');
  const sw = switchToPet(save, 'mochi');
  assert.equal(sw.ok, true);
  assert.equal(save.style.look.ears, 'tufted');
  assert.equal(save.style.look.coat, 'cocoa');
});

test('shapes stay proportion-safe (no melted head scales)', () => {
  for (const s of Object.values(SHAPES)) {
    assert.ok(s.body.every((v) => v >= 0.9 && v <= 1.12), s.id + ' body too extreme');
    assert.ok(s.head.every((v) => v >= 0.98 && v <= 1.04), s.id + ' head must stay near 1');
  }
  assert.equal(speciesDefaultLook('lumi').shape, 'classic');
});

test('ear and face catalogs mark authored mesh parts', () => {
  assert.equal(EARS.floppy.mesh, true);
  assert.equal(FACES.sharp.mesh, true);
  assert.ok(Object.keys(EARS).length >= 5);
  assert.ok(Object.keys(FACES).length >= 5);
});

test('resolveLookMods returns numeric ear/face/shape data', () => {
  const mods = resolveLookMods(speciesDefaultLook('mochi'));
  assert.ok(mods.ears.earScale);
  assert.ok(mods.face.eyeScale);
  assert.ok(mods.shape.body);
  assert.ok(mods.coat.tint);
});

test('looksEqual compares recipes', () => {
  const a = speciesDefaultLook('mochi');
  assert.equal(looksEqual(a, { ...a }), true);
  assert.equal(looksEqual(a, { ...a, ears: 'perky' }), false);
});

test('normalizeDraft falls back safely', () => {
  const d = normalizeDraft({});
  assert.equal(d.species, 'mochi');
  assert.ok(d.look.ears);
  assert.ok(d.name);
});
