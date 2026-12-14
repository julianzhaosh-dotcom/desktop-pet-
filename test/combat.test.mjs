import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateDuel, duelRewards, generateOpponent } from '../src/shared/combat.mjs';
import { makeFighter, computeStats, addXp, xpToNext } from '../src/shared/pets.mjs';

const A = { name: 'Mochi', species: 'mochi', level: 5, equipped: { weapon: 'steel_sword', head: 'iron_helm' } };
const B = { name: 'Lumi', species: 'lumi', level: 5, equipped: { back: 'night_cape' } };

test('simulation is deterministic for the same seed', () => {
  const r1 = simulateDuel(A, B, 12345);
  const r2 = simulateDuel(A, B, 12345);
  assert.deepEqual(r1, r2);
});

test('different seeds can produce different fights', () => {
  const logs = new Set();
  for (let s = 1; s <= 20; s++) logs.add(JSON.stringify(simulateDuel(A, B, s).events));
  assert.ok(logs.size > 10);
});

test('fight always terminates with a winner and an end event', () => {
  for (let s = 0; s < 300; s++) {
    const r = simulateDuel(generateOpponent(1 + (s % 30), s), generateOpponent(1 + (s % 30), s + 999), s);
    assert.ok(r.winner === 'a' || r.winner === 'b');
    assert.equal(r.events.at(-1).type, 'end');
    assert.ok(r.actions <= 80);
    for (const e of r.events) { assert.ok(e.hpA >= -999 && e.hpB >= -999); }
  }
});

test('the loser hp reaches 0 unless timeout', () => {
  const r = simulateDuel(A, B, 777);
  const last = r.events.at(-1);
  const loserHp = r.winner === 'a' ? last.hpB : last.hpA;
  assert.ok(loserHp <= 0 || r.actions === 80);
});

test('incoming stats are ignored (anti-cheat): stats recomputed from level + gear', () => {
  const cheat = { ...B, stats: { hp: 99999, atk: 9999, def: 9999, spd: 999, crit: 100 } };
  assert.deepEqual(simulateDuel(A, cheat, 42), simulateDuel(A, B, 42));
});

test('higher level and better gear wins much more often', () => {
  const strong = { name: 'S', species: 'mochi', level: 15, equipped: { weapon: 'dragon_blade', shield: 'aegis', head: 'royal_crown' } };
  const weak = { name: 'W', species: 'mochi', level: 5, equipped: {} };
  let wins = 0;
  for (let s = 0; s < 200; s++) if (simulateDuel(strong, weak, s).winner === 'a') wins++;
  assert.ok(wins > 190, `strong won ${wins}/200`);
});

test('equal fighters are roughly balanced across seeds and sides', () => {
  let aWins = 0;
  for (let s = 0; s < 400; s++) if (simulateDuel({ ...A, name: 'X' }, { ...A, name: 'Y' }, s).winner === 'a') aWins++;
  assert.ok(aWins > 140 && aWins < 260, `aWins=${aWins}`);
});

test('species matchups at equal level are within a fair band', () => {
  const ids = ['mochi', 'lumi', 'bamboo'];
  for (const x of ids) for (const y of ids) {
    if (x === y) continue;
    let w = 0;
    for (let s = 0; s < 300; s++) if (simulateDuel({ species: x, level: 10 }, { species: y, level: 10 }, s).winner === 'a') w++;
    assert.ok(w > 75 && w < 225, `${x} vs ${y}: ${w}/300`);
  }
});

test('nine lives triggers at most once', () => {
  for (let s = 0; s < 100; s++) {
    const r = simulateDuel({ species: 'mochi', level: 20, equipped: { weapon: 'dragon_blade' } }, { species: 'lumi', level: 3 }, s);
    assert.ok(r.events.filter((e) => e.skill === 'nine_lives').length <= 1);
  }
});

test('rewards: winner gets coins, loser loses nothing', () => {
  const r = simulateDuel(A, B, 5);
  const rw = duelRewards(r, 5);
  assert.ok(rw.winner.coins > 0);
  assert.ok(rw.loser.coins >= 0);
  assert.deepEqual(duelRewards(r, 5), rw);
});

test('generated opponents are deterministic and valid', () => {
  const o1 = generateOpponent(10, 99, 'hard');
  assert.deepEqual(o1, generateOpponent(10, 99, 'hard'));
  assert.ok(o1.level >= 11 && o1.level <= 13);
  assert.ok(generateOpponent(1, 1, 'easy').level >= 1);
});

test('xp / leveling', () => {
  const p = { level: 1, xp: 0 };
  const gained = addXp(p, xpToNext(1) + xpToNext(2) + 3);
  assert.equal(gained, 2);
  assert.equal(p.level, 3);
  assert.equal(p.xp, 3);
  assert.ok(computeStats('mochi', 10, {}).hp > computeStats('mochi', 1, {}).hp);
  assert.equal(makeFighter({ species: 'lumi', level: 999 }).level, 50);
});

test('omitted stance equals steady and keeps the same combat log', () => {
  const seed = 4242;
  const bare = makeFighter({ name: 'Mochi', species: 'mochi', level: 8, equipped: { weapon: 'twig_sword' } });
  const steady = makeFighter({ name: 'Mochi', species: 'mochi', level: 8, equipped: { weapon: 'twig_sword' }, stance: 'steady' });
  assert.equal(bare.stance, 'steady');
  assert.deepEqual(bare.stats, steady.stats);
  const foe = makeFighter({ name: 'Lumi', species: 'lumi', level: 8, equipped: {} });
  const r1 = simulateDuel(bare, foe, seed);
  const r2 = simulateDuel(steady, foe, seed);
  assert.deepEqual(r1.events, r2.events);
});

test('swift stance changes the log without breaking the protocol', () => {
  const seed = 4242;
  const eq = { weapon: 'twig_sword' };
  const steady = makeFighter({ name: 'Mochi', species: 'mochi', level: 8, equipped: eq, stance: 'steady' });
  const swift = makeFighter({ name: 'Mochi', species: 'mochi', level: 8, equipped: eq, stance: 'swift' });
  assert.equal(swift.stance, 'swift');
  assert.ok(swift.stats.spd > steady.stats.spd);
  assert.ok(swift.stats.def < steady.stats.def);
  const foe = makeFighter({ name: 'Lumi', species: 'lumi', level: 8, equipped: {} });
  const a = simulateDuel(steady, foe, seed);
  const b = simulateDuel(swift, foe, seed);
  assert.notDeepEqual(a.events, b.events);
  assert.ok(b.winner === 'a' || b.winner === 'b');
  assert.equal(b.events.at(-1).type, 'end');
});
