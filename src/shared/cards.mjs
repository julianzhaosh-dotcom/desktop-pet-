// Daily free card draws: 5 per local day. Deterministic given (seed, day, index).
import { createRng } from './rng.mjs';
import { RARITIES, RARITY_ORDER, GEAR, FOODS } from './items.mjs';

export const DRAWS_PER_DAY = 5;

export function dayKey(date = new Date()) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function drawsLeft(cards, today = dayKey()) {
  if (!cards || cards.day !== today) return DRAWS_PER_DAY;
  return Math.max(0, DRAWS_PER_DAY - (cards.used || 0));
}

const TYPE_WEIGHTS = [['food', 34], ['xp', 22], ['coins', 16], ['gear', 28]];

export function rollCard(rng) {
  const rarity = rng.weighted(RARITY_ORDER.map((r) => [r, RARITIES[r].weight]));
  const type = rng.weighted(TYPE_WEIGHTS);
  const mult = RARITIES[rarity].mult;
  if (type === 'food') {
    let pool = FOODS.filter((f) => f.rarity === rarity);
    if (!pool.length) pool = FOODS;
    const f = rng.pick(pool);
    return { type, rarity, itemId: f.id, name: f.name, icon: f.icon, qty: rarity === 'common' ? 2 : 1 };
  }
  if (type === 'gear') {
    let pool = GEAR.filter((g) => g.rarity === rarity);
    const g = rng.pick(pool);
    return { type, rarity, itemId: g.id, name: g.name, icon: g.icon, qty: 1, slot: g.slot };
  }
  if (type === 'xp') {
    const amount = Math.round(rng.int(25, 45) * mult);
    return { type, rarity, amount, name: `${amount} XP`, icon: '⭐' };
  }
  const amount = Math.round(rng.int(20, 40) * mult);
  return { type: 'coins', rarity, amount, name: `${amount} Coins`, icon: '🪙' };
}

// Mutates `save` (cards, inventory, coins). Returns { card, levelsGained } or { error }.
export function drawCard(save, { now = new Date(), addXpFn } = {}) {
  const today = dayKey(now);
  if (!save.cards || save.cards.day !== today) save.cards = { day: today, used: 0, history: [] };
  if (save.cards.used >= DRAWS_PER_DAY) return { error: 'No free draws left today. Come back tomorrow!' };
  const rng = createRng(`${save.seed}|${today}|${save.cards.used}`);
  const card = rollCard(rng);
  save.cards.used += 1;
  save.cards.history = [...(save.cards.history || []), card].slice(-DRAWS_PER_DAY);
  let levelsGained = 0;
  applyReward(save, card, (amt) => { levelsGained = addXpFn ? addXpFn(amt) : 0; });
  return { card, levelsGained, left: DRAWS_PER_DAY - save.cards.used };
}

export function applyReward(save, card, onXp) {
  save.inventory = save.inventory || {};
  if (card.type === 'food' || card.type === 'gear') {
    save.inventory[card.itemId] = (save.inventory[card.itemId] || 0) + (card.qty || 1);
  } else if (card.type === 'coins') {
    save.coins = (save.coins || 0) + card.amount;
  } else if (card.type === 'xp') {
    onXp && onXp(card.amount);
  }
}
