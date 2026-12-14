// Daily quests, first-session tutorial, and a care bonus (reward-only, never a penalty).
import { dayKey } from './cards.mjs';
import { createRng } from './rng.mjs';

export const TUTORIAL_STEPS = [
  { id: 'click', title: 'Boop me!', hint: 'Click me once to say hello.' },
  { id: 'pet', title: 'Pet me', hint: 'Rub the cursor back and forth over me.' },
  { id: 'panel', title: 'Open my menu', hint: 'Right-click or double-click me.' },
  { id: 'draw', title: 'Draw a card', hint: 'Open the Cards tab and draw a free card.' },
  { id: 'feed', title: 'Feed me a snack', hint: 'Open the Bag and feed me something tasty.' },
  { id: 'duel', title: 'A practice duel', hint: 'Open Duel and fight an Easy AI pet. Losing costs nothing!' },
  { id: 'manners', title: 'Desktop manners', hint: 'Flick me off a window, or let me sit on the menu bar — I stay off the traffic lights and menus.', events: ['toss', 'perchMenubar'] },
];

export function newTutorial() {
  return { step: 0, completed: false, skipped: false };
}

export function isTutorialActive(tutorial) {
  return !!(tutorial && !tutorial.completed && !tutorial.skipped);
}

export function currentTutorialStep(tutorial) {
  if (!isTutorialActive(tutorial)) return null;
  return TUTORIAL_STEPS[tutorial.step] || null;
}

// event ids match step ids. A step may also list alternate events (e.g. manners).
export function stepMatchesEvent(step, event) {
  if (!step || !event) return false;
  if (step.id === event) return true;
  return Array.isArray(step.events) && step.events.includes(event);
}

export function advanceTutorial(tutorial, event) {
  if (!isTutorialActive(tutorial)) return { advanced: false, done: !!(tutorial && tutorial.completed) };
  const step = TUTORIAL_STEPS[tutorial.step];
  if (!stepMatchesEvent(step, event)) return { advanced: false, done: false, step };
  tutorial.step += 1;
  if (tutorial.step >= TUTORIAL_STEPS.length) {
    tutorial.completed = true;
    return { advanced: true, done: true, justFinished: true, step: null };
  }
  return { advanced: true, done: false, step: TUTORIAL_STEPS[tutorial.step] };
}

export function skipTutorial(tutorial) {
  if (!tutorial) return tutorial;
  tutorial.skipped = true;
  tutorial.completed = true;
  return tutorial;
}

// Expanded pool. Five are picked each day from the seed + day key so chores rotate.
// Playing a duel counts; winning is optional (both events complete the duel goal).
export const QUEST_POOL = [
  { id: 'pet3', title: 'Give 3 pets', icon: '💖', target: 3, event: 'pet', coins: 15, xp: 12 },
  { id: 'draw3', title: 'Draw 3 cards', icon: '🃏', target: 3, event: 'draw', coins: 20, xp: 15 },
  { id: 'feed', title: 'Feed a hungry pet', icon: '🍖', target: 1, event: 'feedHungry', coins: 15, xp: 10 },
  { id: 'duel', title: 'Play a duel', icon: '⚔️', target: 1, events: ['duel', 'duelWin'], coins: 25, xp: 16 },
  { id: 'chat', title: 'Have a chat', icon: '💬', target: 1, event: 'chat', coins: 10, xp: 8 },
  { id: 'groom', title: 'Have a groom', icon: '✨', target: 1, event: 'groom', coins: 12, xp: 8 },
  { id: 'perch', title: 'Sit on a window', icon: '🪟', target: 1, event: 'perchWindow', coins: 12, xp: 8 },
  { id: 'helper', title: 'Use a helper', icon: '📝', target: 1, event: 'helper', coins: 15, xp: 10 },
];
export const QUEST_DEFS = QUEST_POOL; // alias: the pool is the full definition list
export const QUEST_BY_ID = Object.fromEntries(QUEST_POOL.map((d) => [d.id, d]));
export const DAILY_QUEST_COUNT = 5;

export const ALL_QUESTS_BONUS = { coins: 25, xp: 20 };

export function questMatchesEvent(def, event) {
  if (!def || !event) return false;
  if (def.event === event) return true;
  return Array.isArray(def.events) && def.events.includes(event);
}

export function pickDailyQuests(seed, day) {
  const rng = createRng(`${seed || 'demo'}|quests|${day}`);
  const pool = QUEST_POOL.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  return pool.slice(0, DAILY_QUEST_COUNT);
}

function itemsFromDefs(defs) {
  return defs.map((d) => ({ id: d.id, progress: 0, target: d.target, done: false, claimed: false }));
}

export function emptyQuestLog(today = dayKey(), seed = 'demo') {
  return {
    day: today,
    items: itemsFromDefs(pickDailyQuests(seed, today)),
    bonusClaimed: false,
  };
}

export function ensureQuests(save, today = dayKey()) {
  const seed = (save && save.seed) || 'demo';
  if (!save.quests || save.quests.day !== today) {
    save.quests = emptyQuestLog(today, seed);
    return save.quests;
  }
  // Keep today's existing picks (progress and mid-day / old-save lists stay put).
  const kept = [];
  for (const it of (save.quests.items || [])) {
    const def = QUEST_BY_ID[it.id];
    if (!def) continue;
    kept.push({ ...it, target: def.target });
  }
  save.quests.items = kept.length ? kept : itemsFromDefs(pickDailyQuests(seed, today));
  return save.quests;
}

export function questView(save, today = dayKey()) {
  const log = ensureQuests(save, today);
  const items = log.items.map((it) => {
    const def = QUEST_BY_ID[it.id] || QUEST_DEFS.find((d) => d.id === it.id);
    return { ...def, ...it, remaining: Math.max(0, it.target - it.progress) };
  });
  const completed = items.filter((i) => i.done).length;
  return {
    day: log.day,
    items,
    completed,
    total: items.length,
    allDone: items.length > 0 && completed === items.length,
    bonusClaimed: !!log.bonusClaimed,
    bonus: ALL_QUESTS_BONUS,
  };
}

// Auto-claims a quest the moment it completes. Returns what just finished so the UI can celebrate.
export function recordQuestEvent(save, event, n = 1, today = dayKey()) {
  const log = ensureQuests(save, today);
  const justCompleted = [];
  for (const it of log.items) {
    const def = QUEST_BY_ID[it.id];
    if (!def || it.done) continue;
    if (!questMatchesEvent(def, event)) continue;
    it.progress = Math.min(it.target, it.progress + n);
    if (it.progress >= it.target) {
      it.done = true;
      it.claimed = true;
      justCompleted.push({ ...def, coins: def.coins, xp: def.xp });
    }
  }
  let allBonus = null;
  if (justCompleted.length && log.items.every((i) => i.done) && !log.bonusClaimed) {
    log.bonusClaimed = true;
    allBonus = { ...ALL_QUESTS_BONUS };
  }
  return { justCompleted, allBonus };
}

// Hunger must already be low *before* the meal for the "feed when hungry" quest.
export const HUNGRY_THRESHOLD = 45;

export function feedCountsForQuest(hungerBefore) {
  return hungerBefore < HUNGRY_THRESHOLD;
}

// Carrot only: well-loved pets earn a little extra XP. Never a penalty.
export function careXpMultiplier(stats) {
  if (!stats) return 1;
  if (stats.hunger >= 70 && stats.energy >= 60 && stats.happy >= 70) return 1.15;
  return 1;
}

export function careLabel(stats) {
  if (!stats) return 'Okay';
  if (stats.hunger >= 70 && stats.energy >= 60 && stats.happy >= 70) return 'Loved';
  if (stats.hunger < 25 || stats.energy < 20 || stats.happy < 25) return 'Needs a little care';
  return 'Okay';
}

export function updateDuelRecord(record, won, now = new Date()) {
  const rec = record || { wins: 0, losses: 0 };
  const season = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  if (rec.seasonKey !== season) {
    rec.seasonKey = season;
    rec.seasonWins = 0;
    rec.seasonLosses = 0;
  }
  rec.wins = rec.wins || 0;
  rec.losses = rec.losses || 0;
  rec.seasonWins = rec.seasonWins || 0;
  rec.seasonLosses = rec.seasonLosses || 0;
  rec.bestStreak = rec.bestStreak || 0;
  if (won) {
    rec.wins += 1;
    rec.seasonWins += 1;
    rec.streak = (rec.streak || 0) + 1;
    rec.bestStreak = Math.max(rec.bestStreak, rec.streak);
  } else {
    rec.losses += 1;
    rec.seasonLosses += 1;
    rec.streak = 0;
  }
  return rec;
}
