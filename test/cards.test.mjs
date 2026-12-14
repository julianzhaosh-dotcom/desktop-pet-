import test from 'node:test';
import assert from 'node:assert/strict';
import { drawCard, drawsLeft, rollCard, DRAWS_PER_DAY, dayKey } from '../src/shared/cards.mjs';
import { createRng } from '../src/shared/rng.mjs';
import { getItem } from '../src/shared/items.mjs';

const fresh = () => ({ seed: 'abc', coins: 0, inventory: {}, cards: null });

test('exactly 5 free draws per day', () => {
  const s = fresh();
  const day = new Date(2026, 10, 12, 10);
  for (let i = 0; i < DRAWS_PER_DAY; i++) assert.ok(drawCard(s, { now: day }).card);
  assert.equal(drawsLeft(s.cards, dayKey(day)), 0);
  assert.ok(drawCard(s, { now: day }).error);
});

test('draws reset on a new day', () => {
  const s = fresh();
  const d1 = new Date(2026, 10, 12, 23, 59);
  for (let i = 0; i < 5; i++) drawCard(s, { now: d1 });
  const d2 = new Date(2026, 10, 13, 0, 1);
  assert.equal(drawsLeft(s.cards, dayKey(d2)), 5);
  assert.ok(drawCard(s, { now: d2 }).card);
});

test('draws are deterministic for a seed and day (no reroll by reloading)', () => {
  const d = new Date(2026, 0, 1);
  const a = fresh(), b = fresh();
  const ca = [], cb = [];
  for (let i = 0; i < 5; i++) { ca.push(drawCard(a, { now: d }).card); cb.push(drawCard(b, { now: d }).card); }
  assert.deepEqual(ca, cb);
});

test('rewards are applied to inventory / coins / xp', () => {
  const s = fresh();
  let xp = 0;
  for (let day = 1; day <= 30; day++) {
    for (let i = 0; i < 5; i++) drawCard(s, { now: new Date(2026, 0, day), addXpFn: (a) => { xp += a; return 0; } });
  }
  const invCount = Object.values(s.inventory).reduce((x, y) => x + y, 0);
  assert.ok(invCount > 0 && s.coins > 0 && xp > 0);
  for (const id of Object.keys(s.inventory)) assert.ok(getItem(id), id);
});

test('rarity distribution is roughly as weighted', () => {
  const rng = createRng(1);
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
  const N = 20000;
  for (let i = 0; i < N; i++) counts[rollCard(rng).rarity]++;
  assert.ok(Math.abs(counts.common / N - 0.6) < 0.03);
  assert.ok(Math.abs(counts.rare / N - 0.27) < 0.03);
  assert.ok(Math.abs(counts.epic / N - 0.10) < 0.02);
  assert.ok(Math.abs(counts.legendary / N - 0.03) < 0.01);
});

test('every card is well formed', () => {
  const rng = createRng(7);
  for (let i = 0; i < 2000; i++) {
    const c = rollCard(rng);
    assert.ok(['food', 'xp', 'coins', 'gear'].includes(c.type));
    assert.ok(c.name && c.icon);
    if (c.type === 'gear' || c.type === 'food') assert.ok(getItem(c.itemId));
    else assert.ok(c.amount > 0);
  }
});
