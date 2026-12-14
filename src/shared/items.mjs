// Item catalogue. Gear stats are flat bonuses. `model` selects the sculpted GLB mesh family (art/build_gear.py) shown on the pet; `variant` picks a
// per-rarity silhouette inside that family, so a Steel Sword and a Twig Sword look different at a glance.
export const RARITIES = {
  common:    { name: 'Common',    color: '#9aa5b1', weight: 60, mult: 1 },
  rare:      { name: 'Rare',      color: '#3d9cf0', weight: 27, mult: 1.6 },
  epic:      { name: 'Epic',      color: '#a259f7', weight: 10, mult: 2.4 },
  legendary: { name: 'Legendary', color: '#f5a623', weight: 3,  mult: 3.5 },
};
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

export const SLOTS = ['head', 'weapon', 'shield', 'back', 'accessory'];
export const SLOT_NAMES = { head: 'Head', weapon: 'Weapon', shield: 'Shield', back: 'Back', accessory: 'Charm' };

// stats: atk, def, hp, spd, crit (crit in % points)
export const GEAR = [
  // head
  { id: 'leaf_cap',      name: 'Leaf Cap',        slot: 'head', rarity: 'common',    model: 'cap',    color: '#6cc24a', stats: { def: 2, hp: 6 }, icon: '🍃' },
  { id: 'iron_helm',     name: 'Iron Helmet',     slot: 'head', rarity: 'rare',      model: 'helmet', color: '#b8c4cf', stats: { def: 5, hp: 10 }, icon: '⛑️' },
  { id: 'wizard_hat',    name: 'Starry Wizard Hat', slot: 'head', rarity: 'epic',    model: 'wizard', color: '#5b3fc4', stats: { atk: 4, crit: 6, hp: 8 }, icon: '🎩' },
  { id: 'royal_crown',   name: 'Royal Crown',     slot: 'head', rarity: 'legendary', model: 'crown',  color: '#ffcf33', stats: { atk: 5, def: 5, hp: 20, crit: 4 }, icon: '👑' },
  // weapon
  { id: 'twig_sword',    name: 'Twig Sword',      slot: 'weapon', rarity: 'common',    model: 'sword',  variant: 'twig', color: '#a8794a', stats: { atk: 3 }, icon: '🪵' },
  { id: 'steel_sword',   name: 'Steel Sword',     slot: 'weapon', rarity: 'rare',      model: 'sword',  variant: 'steel', color: '#dfe7ee', stats: { atk: 7, crit: 2 }, icon: '🗡️' },
  { id: 'candy_hammer',  name: 'Candy Hammer',    slot: 'weapon', rarity: 'rare',      model: 'hammer', color: '#ff8fb8', stats: { atk: 9, spd: -2 }, icon: '🔨' },
  { id: 'moon_staff',    name: 'Moonlight Staff', slot: 'weapon', rarity: 'epic',      model: 'staff',  color: '#9fd3ff', stats: { atk: 11, crit: 5 }, icon: '🪄' },
  { id: 'dragon_blade',  name: 'Dragonfire Blade', slot: 'weapon', rarity: 'legendary', model: 'sword', variant: 'dragon', color: '#ff5a3c', stats: { atk: 18, crit: 8, spd: 2 }, icon: '🔥' },
  // shield
  { id: 'pot_lid',       name: 'Pot Lid Shield',  slot: 'shield', rarity: 'common',    model: 'round',  variant: 'potlid', color: '#aeb8c2', stats: { def: 3 }, icon: '🛡️' },
  { id: 'oak_shield',    name: 'Oak Shield',      slot: 'shield', rarity: 'rare',      model: 'round',  variant: 'oak', color: '#b07a45', stats: { def: 6, hp: 8 }, icon: '🛡️' },
  { id: 'knight_shield', name: 'Knight Shield',   slot: 'shield', rarity: 'epic',      model: 'heater', variant: 'knight', color: '#3d6fd6', stats: { def: 10, hp: 14 }, icon: '🛡️' },
  { id: 'aegis',         name: 'Starlight Aegis', slot: 'shield', rarity: 'legendary', model: 'heater', variant: 'aegis', color: '#ffd23f', stats: { def: 16, hp: 25, spd: 1 }, icon: '✨' },
  // back
  { id: 'red_cape',      name: 'Hero Cape',       slot: 'back', rarity: 'common',    model: 'cape',   variant: 'hero', color: '#e8453c', stats: { spd: 2, hp: 4 }, icon: '🧣' },
  { id: 'night_cape',    name: 'Night Cape',      slot: 'back', rarity: 'rare',      model: 'cape',   variant: 'night', color: '#3b2f6b', lining: '#b9a6ff', trim: '#ffd23f', stats: { spd: 4, crit: 3 }, icon: '🦇' },
  { id: 'fairy_wings',   name: 'Fairy Wings',     slot: 'back', rarity: 'epic',      model: 'wings',  color: '#6fd3ff', stats: { spd: 7, crit: 3, hp: 6 }, icon: '🧚' },
  { id: 'phoenix_cape',  name: 'Phoenix Cape',    slot: 'back', rarity: 'legendary', model: 'cape',   variant: 'phoenix', color: '#ff6a1c', lining: '#ffd23f', trim: '#fff1a8', stats: { spd: 8, atk: 6, hp: 15 }, icon: '🐦‍🔥' },
  // accessory
  { id: 'bell_collar',   name: 'Bell Collar',     slot: 'accessory', rarity: 'common',    model: 'bell',   color: '#ffd23f', stats: { hp: 8 }, icon: '🔔' },
  { id: 'cool_shades',   name: 'Cool Shades',     slot: 'accessory', rarity: 'rare',      model: 'shades', color: '#3a2a66', trim: '#ff6fb0', stats: { crit: 6, atk: 2 }, icon: '🕶️' },
  { id: 'heart_amulet',  name: 'Heart Amulet',    slot: 'accessory', rarity: 'epic',      model: 'amulet', color: '#ff4f8b', stats: { hp: 24, def: 3 }, icon: '💖' },
  { id: 'clover_charm',  name: 'Lucky Clover',    slot: 'accessory', rarity: 'legendary', model: 'amulet', color: '#2ecc71', stats: { crit: 12, spd: 3, atk: 4 }, icon: '🍀' },
];

export const FOODS = [
  { id: 'kibble',      name: 'Crunchy Kibble',  rarity: 'common',    hunger: 25, happy: 3,  energy: 0,  xp: 2,  icon: '🥣' },
  { id: 'apple',       name: 'Shiny Apple',     rarity: 'common',    hunger: 15, happy: 5,  energy: 5,  xp: 2,  icon: '🍎' },
  { id: 'carrot',      name: 'Garden Carrot',   rarity: 'common',    hunger: 18, happy: 6,  energy: 3,  xp: 2,  icon: '🥕' },
  { id: 'fish',        name: 'Grilled Fish',    rarity: 'rare',      hunger: 35, happy: 10, energy: 5,  xp: 6,  icon: '🐟' },
  { id: 'cupcake',     name: 'Star Cupcake',    rarity: 'rare',      hunger: 20, happy: 20, energy: 10, xp: 6,  icon: '🧁' },
  { id: 'cloud_cake',  name: 'Cloud Cake',      rarity: 'epic',      hunger: 45, happy: 30, energy: 25, xp: 20, icon: '🍰' },
  { id: 'golden_bone', name: 'Golden Treat',    rarity: 'legendary', hunger: 60, happy: 50, energy: 50, xp: 60, icon: '🦴' },
];

export const GEAR_BY_ID = Object.fromEntries(GEAR.map((g) => [g.id, g]));
export const FOOD_BY_ID = Object.fromEntries(FOODS.map((f) => [f.id, f]));

export function getItem(id) {
  return GEAR_BY_ID[id] || FOOD_BY_ID[id] || null;
}

export function gearStats(equipped) {
  const total = { atk: 0, def: 0, hp: 0, spd: 0, crit: 0 };
  for (const slot of SLOTS) {
    const id = equipped && equipped[slot];
    const g = id && GEAR_BY_ID[id];
    if (!g) continue;
    for (const k of Object.keys(total)) total[k] += g.stats[k] || 0;
  }
  return total;
}

export const SHOP = [
  { id: 'kibble', price: 15 },
  { id: 'apple', price: 12 },
  { id: 'fish', price: 40 },
  { id: 'cupcake', price: 45 },
  { id: 'capsule', price: 150, name: 'Gear Capsule', icon: '🎁', desc: 'A random piece of gear' },
];
