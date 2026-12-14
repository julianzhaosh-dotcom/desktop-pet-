// Deterministic, seeded turn-based (ATB) combat simulation.
// Same (fighterA, fighterB, seed) => identical event log on every machine.
import { createRng } from './rng.mjs';
import { SPECIES, makeFighter, powerScore, SPECIES_IDS } from './pets.mjs';
import { GEAR, SLOTS, RARITY_ORDER } from './items.mjs';

export const SIM_VERSION = 1;
const MAX_ACTIONS = 80;
const r1 = (x) => Math.round(x * 10) / 10;

export const ATTACK_NAMES = { mochi: 'Paw Swipe', lumi: 'Star Scratch', bamboo: 'Hop Kick' };

function prep(f) {
  // Always recompute stats from the canonical fields (never trust incoming stats).
  const canon = makeFighter(f);
  return {
    ...canon,
    hp: canon.stats.hp,
    maxHp: canon.stats.hp,
    gauge: 0,
    usedNineLives: false,
    usedSecondWind: false,
    skillCooldown: 1,
  };
}

export function simulateDuel(fighterA, fighterB, seed) {
  const rng = createRng(seed >>> 0);
  const A = prep(fighterA);
  const B = prep(fighterB);
  const F = { a: A, b: B };
  const events = [];
  let actions = 0;
  const has = (f, id) => f.skills.includes(id);
  const push = (e) => events.push({ ...e, hpA: Math.round(A.hp), hpB: Math.round(B.hp) });

  // Tiny deterministic tie-break on initial gauge.
  A.gauge = rng.range(0, 20);
  B.gauge = rng.range(0, 20);

  while (A.hp > 0 && B.hp > 0 && actions < MAX_ACTIONS) {
    // advance ATB gauges until someone reaches 100
    let ticks = 0;
    while (A.gauge < 100 && B.gauge < 100 && ticks < 1000) {
      A.gauge += A.stats.spd;
      B.gauge += B.stats.spd;
      ticks++;
    }
    let side;
    if (A.gauge >= 100 && B.gauge >= 100) side = A.gauge === B.gauge ? (rng.chance(0.5) ? 'a' : 'b') : (A.gauge > B.gauge ? 'a' : 'b');
    else side = A.gauge >= 100 ? 'a' : 'b';
    const atk = F[side];
    const tSide = side === 'a' ? 'b' : 'a';
    const def = F[tSide];
    atk.gauge -= 100;
    actions++;

    // start-of-turn passive: photosynthesis
    if (has(atk, 'photosynthesis') && atk.hp < atk.maxHp) {
      const heal = Math.max(1, Math.round(atk.maxHp * 0.03));
      atk.hp = Math.min(atk.maxHp, atk.hp + heal);
      push({ type: 'heal', actor: side, amount: heal, skill: 'photosynthesis', text: `${atk.name} soaks up sunshine (+${heal})` });
    }

    // choose action
    const canSkill = atk.skills.includes(SPECIES[atk.species].skill.id) && atk.skillCooldown <= 0;
    const useSkill = canSkill && rng.chance(0.45);
    const skill = SPECIES[atk.species].skill;
    atk.skillCooldown = useSkill ? 3 : atk.skillCooldown - 1;

    const hits = useSkill && skill.hits ? skill.hits : 1;
    const mult = useSkill ? skill.mult : 1;
    const pierce = useSkill && skill.pierce ? skill.pierce : 0;
    const focus = has(atk, 'focus');
    const critChance = (atk.stats.crit + (focus ? 5 : 0) + (useSkill && skill.id === 'starfall' ? 10 : 0)) / 100;
    const critMult = 1.7 + (focus ? 0.1 : 0);
    const dodge = Math.max(0.03, Math.min(0.22, 0.06 + (def.stats.spd - atk.stats.spd) * 0.006));

    for (let h = 0; h < hits && def.hp > 0; h++) {
      if (rng.chance(dodge)) {
        push({ type: 'miss', actor: side, target: tSide, skill: useSkill ? skill.id : null, hit: h, text: `${def.name} dodges!` });
        continue;
      }
      const crit = rng.chance(critChance);
      const effDef = def.stats.def * (1 - pierce);
      let dmg = atk.stats.atk * mult * rng.range(0.88, 1.12);
      dmg = dmg * (100 / (100 + effDef * 4)) * 1.6; // defense as diminishing reduction
      if (crit) dmg *= critMult;
      if (has(def, 'fluffy_guard')) dmg *= 0.88;
      dmg = Math.max(1, Math.round(dmg));
      def.hp -= dmg;
      let saved = false;
      if (def.hp <= 0 && has(def, 'nine_lives') && !def.usedNineLives) {
        def.usedNineLives = true; def.hp = 1; saved = true;
      }
      const moveName = useSkill ? skill.name : (ATTACK_NAMES[atk.species] || 'Attack');
      push({
        type: useSkill ? 'skill' : 'attack', actor: side, target: tSide, dmg, crit,
        skill: useSkill ? skill.id : null, skillName: useSkill ? skill.name : null,
        attackName: moveName, hit: h, hits,
        text: `${atk.name} uses ${moveName}${crit ? ' — CRITICAL!' : ''} (-${dmg})`,
      });
      if (saved) push({ type: 'passive', actor: tSide, skill: 'nine_lives', text: `${def.name}'s Nine Lives saves them at 1 HP!` });
    }

    if (def.hp > 0 && has(def, 'second_wind') && !def.usedSecondWind && def.hp < def.maxHp * 0.3) {
      def.usedSecondWind = true;
      const heal = Math.round(def.maxHp * 0.25);
      def.hp = Math.min(def.maxHp, def.hp + heal);
      push({ type: 'heal', actor: tSide, amount: heal, skill: 'second_wind', text: `${def.name} catches a Second Wind (+${heal})` });
    }
  }

  let winner;
  if (A.hp <= 0 && B.hp > 0) winner = 'b';
  else if (B.hp <= 0 && A.hp > 0) winner = 'a';
  else winner = (A.hp / A.maxHp) >= (B.hp / B.maxHp) ? 'a' : 'b'; // timeout: higher HP% wins
  push({ type: 'end', winner, text: `${F[winner].name} wins!` });

  return {
    version: SIM_VERSION,
    seed: seed >>> 0,
    winner,
    actions,
    a: { name: A.name, species: A.species, level: A.level, equipped: A.equipped, maxHp: A.maxHp, stats: A.stats },
    b: { name: B.name, species: B.species, level: B.level, equipped: B.equipped, maxHp: B.maxHp, stats: B.stats },
    events,
  };
}

// Rewards: winner gets coins (+ maybe an item), loser loses nothing (no wagers yet) and gets consolation XP.
export function duelRewards(result, seed) {
  const rng = createRng(((seed >>> 0) ^ 0x9e3779b9) >>> 0);
  const loser = result.winner === 'a' ? result.b : result.a;
  const coins = 20 + loser.level * 6 + rng.int(0, 10);
  let itemId = null;
  if (rng.chance(0.3)) {
    const rarity = rng.weighted([['common', 60], ['rare', 30], ['epic', 9], ['legendary', 1]]);
    itemId = rng.pick(GEAR.filter((g) => g.rarity === rarity)).id;
  }
  return {
    winner: { coins, itemId, xp: 25 + loser.level * 4 },
    loser: { coins: 5, itemId: null, xp: 10 + loser.level * 2 },
  };
}

// Generate an AI opponent near the player's level. difficulty: 'easy' | 'even' | 'hard'
const NAMES = ['Pudding', 'Biscuit', 'Nugget', 'Sprinkle', 'Pebble', 'Waffles', 'Tofu', 'Maple', 'Cocoa', 'Bean', 'Pickle', 'Sesame', 'Noodle', 'Juniper'];
export function generateOpponent(level, seed, difficulty = 'even') {
  const rng = createRng(((seed >>> 0) ^ 0x5bd1e995) >>> 0);
  const delta = { easy: -2, even: 0, hard: 2 }[difficulty] ?? 0;
  const lv = Math.max(1, level + delta + rng.int(-1, 1));
  const species = rng.pick(SPECIES_IDS);
  const equipped = {};
  const gearChance = { easy: 0.25, even: 0.45, hard: 0.7 }[difficulty] ?? 0.45;
  const maxRarity = Math.min(3, Math.floor(lv / 6) + (difficulty === 'hard' ? 1 : 0));
  for (const slot of SLOTS) {
    if (!rng.chance(gearChance)) continue;
    const rarity = RARITY_ORDER[rng.int(0, maxRarity)];
    const pool = GEAR.filter((g) => g.slot === slot && g.rarity === rarity);
    if (pool.length) equipped[slot] = rng.pick(pool).id;
  }
  return makeFighter({ name: rng.pick(NAMES), species, level: lv, equipped });
}

export { powerScore };
