// Shared helpers for giving / feeding snacks from bag, pet menu, or chat.
import { FOODS, FOOD_BY_ID } from './items.mjs';

/** Foods the player currently owns (qty > 0), richest first then catalogue order. */
export function ownedFoods(inventory = {}) {
  return FOODS
    .filter((f) => (inventory[f.id] || 0) > 0)
    .map((f) => ({ ...f, qty: inventory[f.id] }))
    .sort((a, b) => (b.qty - a.qty) || FOODS.indexOf(FOOD_BY_ID[a.id]) - FOODS.indexOf(FOOD_BY_ID[b.id]));
}

/** Resolve a named food from free text (apple, kibble, cupcake, …). */
export function matchFoodName(text = '') {
  const low = String(text).toLowerCase();
  // Prefer longer / more specific names first
  const ranked = [...FOODS].sort((a, b) => b.name.length - a.name.length);
  for (const f of ranked) {
    const name = f.name.toLowerCase();
    const short = name.replace(/^shiny\s+/, '').replace(/\s+treat$/, '').replace(/\s+/g, ' ');
    const idWords = f.id.replace(/_/g, ' ');
    if (low.includes(f.id) || low.includes(name) || low.includes(short) || low.includes(idWords)) return f.id;
    // common aliases
    if (f.id === 'apple' && /\bapples?\b/.test(low)) return f.id;
    if (f.id === 'kibble' && /\b(kibble|dog food)\b/.test(low)) return f.id;
    if (f.id === 'fish' && /\b(fish|tuna)\b/.test(low)) return f.id;
    if (f.id === 'carrot' && /\bcarrots?\b/.test(low)) return f.id;
    if (f.id === 'cupcake' && /\b(cupcake|cake)\b/.test(low)) return f.id;
    if (f.id === 'golden_bone' && /\b(golden\s*(bone|treat)|golden treat)\b/.test(low)) return f.id;
  }
  return null;
}

/**
 * Detect a give/feed intent in chat.
 * Returns { intent: true, foodId|null, reason } or { intent: false }.
 */
export function parseGiveIntent(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return { intent: false };
  const low = raw.toLowerCase();
  // Explicit give / feed / offer phrases (not "are you hungry?")
  const giveLike =
    /\b(give|feed)\b/.test(low)
    || /\b(have (an?|some|this)|here'?s? (an?|some|your)|eat this|eat up|snack time|food time)\b/.test(low)
    || /\b(want (an?|some|a) )?(apple|kibble|carrot|fish|cupcake)\b/.test(low) && /\b(give|feed|have|here|eat|take)\b/.test(low);
  if (!giveLike) return { intent: false };
  if (/\b(how (hungry|are you)|are you hungry|do you want food)\b/.test(low) && !/\b(give|feed|here'?s|have an?)\b/.test(low)) {
    return { intent: false };
  }
  const foodId = matchFoodName(low);
  return { intent: true, foodId, reason: foodId ? 'named' : 'any' };
}

/**
 * Pick which food to give from inventory for a give intent.
 * Prefers named item; else first owned snack (apple preferred among commons).
 */
export function pickFoodToGive(inventory = {}, intent = {}) {
  const owned = ownedFoods(inventory);
  if (!owned.length) return { ok: false, error: 'empty', message: 'I don’t have any snacks right now — grab one from the Bag or Shop! 🎒' };
  if (intent.foodId) {
    if ((inventory[intent.foodId] || 0) > 0) {
      return { ok: true, foodId: intent.foodId, food: FOOD_BY_ID[intent.foodId] };
    }
    const name = (FOOD_BY_ID[intent.foodId] && FOOD_BY_ID[intent.foodId].name) || intent.foodId;
    return {
      ok: false,
      error: 'missing',
      foodId: intent.foodId,
      message: `I don’t have a ${name} in my Bag. Open Bag & Gear to check, or buy one in the Shop! 🛍️`,
    };
  }
  // Prefer apple, then kibble, then anything
  const prefer = ['apple', 'kibble', 'carrot', 'fish', 'cupcake'];
  for (const id of prefer) {
    if ((inventory[id] || 0) > 0) return { ok: true, foodId: id, food: FOOD_BY_ID[id] };
  }
  return { ok: true, foodId: owned[0].id, food: owned[0] };
}

/** Resolve chat text against inventory into a give attempt result (no side effects). */
export function resolveChatGive(text, inventory = {}) {
  const intent = parseGiveIntent(text);
  if (!intent.intent) return { handled: false };
  const pick = pickFoodToGive(inventory, intent);
  if (!pick.ok) return { handled: true, fed: false, ...pick };
  return { handled: true, fed: true, foodId: pick.foodId, food: pick.food, message: null };
}
