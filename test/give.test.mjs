import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ownedFoods, matchFoodName, parseGiveIntent, pickFoodToGive, resolveChatGive,
} from '../src/shared/give.mjs';
import { FOOD_BY_ID } from '../src/shared/items.mjs';

test('ownedFoods lists only foods with qty > 0', () => {
  const list = ownedFoods({ apple: 2, kibble: 1, twig_sword: 1, carrot: 0 });
  assert.deepEqual(list.map((f) => f.id).sort(), ['apple', 'kibble']);
  assert.equal(list.find((f) => f.id === 'apple').qty, 2);
});

test('matchFoodName finds apple and aliases', () => {
  assert.equal(matchFoodName('give him an apple'), 'apple');
  assert.equal(matchFoodName('Shiny Apple please'), 'apple');
  assert.equal(matchFoodName('some kibble'), 'kibble');
  assert.equal(matchFoodName('garden carrot'), 'carrot');
});

test('parseGiveIntent detects give/feed phrases', () => {
  assert.equal(parseGiveIntent('give him an apple').intent, true);
  assert.equal(parseGiveIntent('give him an apple').foodId, 'apple');
  assert.equal(parseGiveIntent('feed you').intent, true);
  assert.equal(parseGiveIntent('have an apple').intent, true);
  assert.equal(parseGiveIntent('eat this').intent, true);
  assert.equal(parseGiveIntent('hello there').intent, false);
  assert.equal(parseGiveIntent('are you hungry?').intent, false);
});

test('pickFoodToGive prefers named item and falls back', () => {
  const inv = { apple: 2, kibble: 3 };
  const named = pickFoodToGive(inv, { foodId: 'apple' });
  assert.equal(named.ok, true);
  assert.equal(named.foodId, 'apple');
  const any = pickFoodToGive(inv, {});
  assert.equal(any.ok, true);
  assert.equal(any.foodId, 'apple'); // prefer apple
  const miss = pickFoodToGive({ kibble: 1 }, { foodId: 'apple' });
  assert.equal(miss.ok, false);
  assert.equal(miss.error, 'missing');
  const empty = pickFoodToGive({}, { foodId: 'apple' });
  assert.equal(empty.ok, false);
  assert.equal(empty.error, 'empty');
});

test('resolveChatGive feeds named apple from inventory', () => {
  const r = resolveChatGive('give him an apple', { apple: 2, kibble: 1 });
  assert.equal(r.handled, true);
  assert.equal(r.fed, true);
  assert.equal(r.foodId, 'apple');
});

test('resolveChatGive reports missing item and empty bag', () => {
  const miss = resolveChatGive('give an apple', { kibble: 1 });
  assert.equal(miss.handled, true);
  assert.equal(miss.fed, false);
  assert.match(miss.message, /don't have|Bag|Shop/i);
  const empty = resolveChatGive('feed you', {});
  assert.equal(empty.handled, true);
  assert.equal(empty.fed, false);
  assert.match(empty.message, /Bag|Shop/i);
});

test('resolveChatGive ignores non-give chat', () => {
  const r = resolveChatGive('what time is it?', { apple: 1 });
  assert.equal(r.handled, false);
});

test('feed inventory decrement helper shape matches FOOD_BY_ID', () => {
  // Mirror app.mjs feed() inventory rules without DOM
  function feedPure(save, foodId) {
    const f = FOOD_BY_ID[foodId];
    const inv = save.inventory;
    if (!f || !inv[foodId]) return false;
    inv[foodId] -= 1;
    if (inv[foodId] <= 0) delete inv[foodId];
    save.pet.stats.hunger = Math.min(100, save.pet.stats.hunger + f.hunger);
    return true;
  }
  const save = { inventory: { apple: 2, kibble: 1 }, pet: { stats: { hunger: 40, happy: 50, energy: 50 } } };
  assert.equal(feedPure(save, 'apple'), true);
  assert.equal(save.inventory.apple, 1);
  assert.equal(save.pet.stats.hunger, 55);
  assert.equal(feedPure(save, 'apple'), true);
  assert.equal(save.inventory.apple, undefined);
  assert.equal(feedPure(save, 'apple'), false);
});
