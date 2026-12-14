import test from 'node:test';
import assert from 'node:assert/strict';
import { GEAR } from '../src/shared/items.mjs';
import { xpToNext, SPECIES_IDS } from '../src/shared/pets.mjs';
import {
  GEAR_TOTAL, COLORWAYS, TITLES, IDLE_BITS,
  ensureCollection, discoverGear, foundGearCount, collectionView,
  setStyleTitle, setStyleColorway, toggleIdleBit, hasIdleBit, titleText, highestRosterLevel,
} from '../src/shared/collection.mjs';
import {
  ensureRoster, stashActivePet, adoptPet, switchToPet, rosterList, unequipFromOthers,
} from '../src/shared/roster.mjs';

test('xp curve is unchanged (no grind inflation)', () => {
  for (const lv of [1, 7, 8, 9, 16, 20, 40, 49]) {
    assert.equal(xpToNext(lv), Math.round(40 + lv * 25 + lv * lv * 6));
  }
});

test('album counts discovered gear out of 21 and scans existing inventory', () => {
  assert.equal(GEAR.length, 21);
  assert.equal(GEAR_TOTAL, 21);
  const save = { inventory: { kibble: 3, twig_sword: 1, pot_lid: 1, leaf_cap: 2 }, equipped: { weapon: 'twig_sword' } };
  ensureCollection(save);
  assert.equal(foundGearCount(save), 3);
  assert.equal(collectionView(save).label, '3 / 21 gear found');
  assert.equal(discoverGear(save, 'steel_sword'), true);
  assert.equal(discoverGear(save, 'steel_sword'), false);
  assert.equal(foundGearCount(save), 4);
  assert.equal(discoverGear(save, 'kibble'), false); // food is not gear
});

test('titles, colorways and idle bits unlock through play, not pay', () => {
  const save = { pet: { species: 'mochi', name: 'Mochi', level: 7, xp: 0, stats: {} }, inventory: { twig_sword: 1 }, style: null };
  let v = collectionView(save);
  // Classic / Blush / Mint are starter looks (free at create); Dusk + titles/idle bits stay play unlocks.
  assert.equal(v.colorways.find((c) => c.id === 'blush').unlocked, true);
  assert.equal(v.colorways.find((c) => c.id === 'mint').unlocked, true);
  assert.equal(v.colorways.find((c) => c.id === 'dusk').unlocked, false);
  assert.equal(v.titles.find((t) => t.id === 'pal').unlocked, false);
  assert.equal(setStyleColorway(save, 'blush'), true);
  assert.equal(setStyleColorway(save, 'dusk'), false); // needs level 16
  save.pet.level = 8;
  v = collectionView(save);
  assert.equal(v.titles.find((t) => t.id === 'pal').unlocked, true);
  assert.equal(v.idleBits.find((b) => b.id === 'perky').unlocked, true);
  assert.equal(setStyleTitle(save, 'pal'), true);
  assert.equal(titleText(save, 'Corgi Pal'), 'Desktop Pal');
  assert.equal(toggleIdleBit(save, 'perky', true), true);
  assert.equal(hasIdleBit(save, 'perky'), true);
  assert.equal(v.idleBits.find((b) => b.id === 'sparkle').unlocked, false);

  save.pet.level = 16;
  const found = {};
  for (const g of GEAR.slice(0, 10)) found[g.id] = true;
  save.foundGear = found;
  v = collectionView(save);
  assert.equal(v.found, 10);
  assert.equal(v.titles.find((t) => t.id === 'collector').unlocked, true);
  assert.equal(v.titles.find((t) => t.id === 'archivist').unlocked, false);
  assert.equal(v.colorways.find((c) => c.id === 'dusk').unlocked, true);
  assert.equal(setStyleColorway(save, 'dusk'), true);
  for (const g of GEAR) save.foundGear[g.id] = true;
  assert.equal(collectionView(save).titles.find((t) => t.id === 'archivist').unlocked, true);
});

test('highest level across the roster unlocks cosmetics for everyone (switching is not punishing)', () => {
  const save = {
    pet: { species: 'lumi', name: 'Lumi', level: 1, xp: 0, stats: {} },
    roster: { mochi: { species: 'mochi', name: 'Mochi', level: 12, xp: 0, stats: {}, equipped: {} } },
    inventory: {},
  };
  assert.equal(highestRosterLevel(save), 12);
  assert.equal(collectionView(save).colorways.find((c) => c.id === 'mint').unlocked, true);
});

function baseSave(species = 'mochi') {
  return {
    seed: 'roster-test',
    pet: { species, name: species[0].toUpperCase() + species.slice(1), level: 4, xp: 12, stats: { hunger: 80, energy: 80, happy: 80 } },
    coins: 240,
    inventory: { kibble: 3, apple: 2, twig_sword: 1, pot_lid: 1, steel_sword: 1 },
    equipped: { weapon: 'twig_sword' },
    cards: { day: '2026-12-03', draws: 2, history: [] },
    quests: { day: '2026-12-03', items: [{ id: 'chat', progress: 1, target: 1, done: true, claimed: true }], bonusClaimed: false },
  };
}

test('adopting another friend does not reset coins, items, cards or goals', () => {
  const save = baseSave('mochi');
  ensureRoster(save);
  const before = { coins: save.coins, inv: { ...save.inventory }, cards: save.cards, quests: save.quests };
  const r = adoptPet(save, 'lumi', 'Lumi');
  assert.equal(r.ok, true);
  assert.equal(r.adopted, true);
  assert.equal(save.pet.species, 'lumi');
  assert.equal(save.pet.level, 1);
  assert.equal(save.coins, before.coins);
  assert.deepEqual(save.inventory, before.inv);
  assert.equal(save.cards, before.cards);
  assert.equal(save.quests, before.quests);
  assert.equal(save.roster.mochi.level, 4);
  assert.equal(save.roster.mochi.equipped.weapon, 'twig_sword');
  // Lumi starts unequipped; Mochi still holds the twig in the roster snapshot
  assert.deepEqual(save.equipped, {});

  const sw = switchToPet(save, 'mochi');
  assert.equal(sw.switched, true);
  assert.equal(save.pet.species, 'mochi');
  assert.equal(save.pet.level, 4);
  assert.equal(save.pet.xp, 12);
  assert.equal(save.equipped.weapon, 'twig_sword');
  assert.equal(save.coins, 240);

  const again = adoptPet(save, 'lumi', 'Moonbeam');
  assert.equal(again.already, true);
  assert.equal(save.pet.species, 'lumi');
  assert.equal(save.pet.name, 'Moonbeam');
  assert.equal(save.coins, 240);

  const list = rosterList(save);
  assert.equal(list.find((p) => p.id === 'mochi').adopted, true);
  assert.equal(list.find((p) => p.id === 'lumi').active, true);
  assert.equal(list.find((p) => p.id === 'bamboo').adopted, false);
});

test('only one roster pet wears a given piece of gear at a time', () => {
  const save = baseSave('mochi');
  adoptPet(save, 'lumi');
  adoptPet(save, 'bamboo');
  switchToPet(save, 'mochi');
  save.equipped.weapon = 'steel_sword';
  stashActivePet(save);
  unequipFromOthers(save, 'steel_sword', 'mochi');
  assert.equal(save.roster.mochi.equipped.weapon, 'steel_sword');
  // If Lumi had it, it would be cleared
  save.roster.lumi.equipped = { weapon: 'steel_sword' };
  unequipFromOthers(save, 'steel_sword', 'mochi');
  assert.equal(save.roster.lumi.equipped.weapon, undefined);
});

test('existing single-pet saves migrate into the roster without a wipe', () => {
  const save = baseSave('bamboo');
  delete save.roster;
  ensureRoster(save);
  assert.equal(save.roster.bamboo.level, 4);
  assert.equal(save.activeSpecies, 'bamboo');
  assert.equal(switchToPet(save, 'mochi').ok, false);
});
