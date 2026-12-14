import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TUTORIAL_STEPS, newTutorial, isTutorialActive, currentTutorialStep,
  advanceTutorial, skipTutorial, QUEST_DEFS, QUEST_POOL, QUEST_BY_ID, ALL_QUESTS_BONUS,
  DAILY_QUEST_COUNT, pickDailyQuests, questMatchesEvent,
  ensureQuests, recordQuestEvent, feedCountsForQuest, HUNGRY_THRESHOLD,
  careXpMultiplier, careLabel, updateDuelRecord, questView,
} from '../src/shared/quests.mjs';
import { makeJoinCode, normalizeJoinCode, isValidJoinCode, CODE_LENGTH } from '../src/shared/rooms.mjs';

test('tutorial starts on the first step and only advances on the matching action', () => {
  const t = newTutorial();
  assert.equal(isTutorialActive(t), true);
  assert.equal(currentTutorialStep(t).id, 'click');
  assert.equal(advanceTutorial(t, 'pet').advanced, false);
  assert.equal(currentTutorialStep(t).id, 'click');
  const r = advanceTutorial(t, 'click');
  assert.equal(r.advanced, true);
  assert.equal(r.step.id, 'pet');
});

test('tutorial can be skipped and completing the last step marks it done', () => {
  const skipped = newTutorial();
  skipTutorial(skipped);
  assert.equal(isTutorialActive(skipped), false);
  assert.equal(advanceTutorial(skipped, 'click').advanced, false);

  const t = newTutorial();
  for (const step of TUTORIAL_STEPS) {
    const r = advanceTutorial(t, step.id);
    assert.equal(r.advanced, true);
    if (step !== TUTORIAL_STEPS.at(-1)) assert.equal(r.done, false);
    else {
      assert.equal(r.done, true);
      assert.equal(r.justFinished, true);
    }
  }
  assert.equal(isTutorialActive(t), false);
  assert.equal(t.completed, true);
});

test('daily quests rotate by day, stay stable for a seed, and reset at midnight', () => {
  const seed = 'quest-test';
  const a = pickDailyQuests(seed, '2026-12-01').map((d) => d.id);
  const a2 = pickDailyQuests(seed, '2026-12-01').map((d) => d.id);
  assert.deepEqual(a, a2);
  assert.equal(a.length, DAILY_QUEST_COUNT);
  assert.equal(new Set(a).size, DAILY_QUEST_COUNT);
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
  const sets = days.map((d) => pickDailyQuests(seed, d).map((q) => q.id).join(','));
  assert.ok(new Set(sets).size >= 2, 'at least two days should pick a different set');

  const save = { seed, quests: null, coins: 0 };
  ensureQuests(save, '2026-12-01');
  assert.equal(save.quests.items.length, 5);
  const firstId = save.quests.items[0].id;
  const def = QUEST_BY_ID[firstId];
  const ev = def.event || def.events[0];
  const first = recordQuestEvent(save, ev, def.target, '2026-12-01');
  assert.equal(first.justCompleted.length, 1);
  assert.equal(first.justCompleted[0].id, firstId);
  assert.equal(save.quests.items[0].claimed, true);
  assert.equal(recordQuestEvent(save, ev, 1, '2026-12-01').justCompleted.length, 0);

  // mid-day ensure keeps progress
  ensureQuests(save, '2026-12-01');
  assert.equal(save.quests.items[0].progress, def.target);

  ensureQuests(save, '2026-12-02');
  assert.equal(save.quests.day, '2026-12-02');
  assert.equal(save.quests.items.length, 5);
  assert.ok(save.quests.items.every((i) => i.progress === 0 && !i.done));
  assert.equal(save.quests.bonusClaimed, false);
});

test('feed-when-hungry only counts below the hunger threshold', () => {
  assert.equal(feedCountsForQuest(HUNGRY_THRESHOLD - 1), true);
  assert.equal(feedCountsForQuest(HUNGRY_THRESHOLD), false);
  assert.equal(feedCountsForQuest(90), false);
  const save = {
    seed: 'feed-test',
    quests: { day: '2026-12-02', items: [{ id: 'feed', progress: 0, target: 1, done: false, claimed: false }], bonusClaimed: false },
  };
  recordQuestEvent(save, 'feedHungry', 1, '2026-12-02');
  assert.equal(questView(save, '2026-12-02').items.find((i) => i.id === 'feed').done, true);
});

test('completing every quest grants the daily bonus once', () => {
  const save = { seed: 'bonus-test' };
  const day = '2026-12-03';
  ensureQuests(save, day);
  let bonus = 0;
  for (const it of save.quests.items) {
    const def = QUEST_BY_ID[it.id];
    const ev = def.event || def.events[0];
    const r = recordQuestEvent(save, ev, def.target, day);
    if (r.allBonus) bonus += 1;
  }
  assert.equal(bonus, 1);
  const leftover = QUEST_BY_ID[save.quests.items[0].id];
  const ev = leftover.event || leftover.events[0];
  assert.deepEqual(recordQuestEvent(save, ev, 1, day).allBonus, null);
  const view = questView(save, day);
  assert.equal(view.allDone, true);
  assert.equal(view.bonusClaimed, true);
  assert.equal(view.bonus.coins, ALL_QUESTS_BONUS.coins);
});

test('playing a duel completes the duel goal; winning is optional', () => {
  assert.equal(questMatchesEvent(QUEST_BY_ID.duel, 'duel'), true);
  assert.equal(questMatchesEvent(QUEST_BY_ID.duel, 'duelWin'), true);
  const save = {
    seed: 'duel-test',
    quests: { day: '2026-12-04', items: [{ id: 'duel', progress: 0, target: 1, done: false, claimed: false }], bonusClaimed: false },
  };
  const r = recordQuestEvent(save, 'duel', 1, '2026-12-04');
  assert.equal(r.justCompleted[0].id, 'duel');
  assert.equal(r.justCompleted[0].title, 'Play a duel');
  const save2 = {
    seed: 'duel-test',
    quests: { day: '2026-12-04', items: [{ id: 'duel', progress: 0, target: 1, done: false, claimed: false }], bonusClaimed: false },
  };
  assert.equal(recordQuestEvent(save2, 'duelWin', 1, '2026-12-04').justCompleted[0].id, 'duel');
});

test('quest pool includes groom, window sit and helper, and only the day\'s picks advance', () => {
  const ids = QUEST_POOL.map((d) => d.id);
  for (const id of ['groom', 'perch', 'helper', 'duel', 'pet3', 'draw3', 'feed', 'chat']) {
    assert.ok(ids.includes(id), id);
  }
  const save = {
    seed: 'pool-test',
    quests: { day: '2026-12-05', items: [{ id: 'groom', progress: 0, target: 1, done: false, claimed: false }], bonusClaimed: false },
  };
  assert.equal(recordQuestEvent(save, 'helper', 1, '2026-12-05').justCompleted.length, 0);
  assert.equal(recordQuestEvent(save, 'groom', 1, '2026-12-05').justCompleted[0].id, 'groom');
});

test('care bonus is a reward only: loved pets get more XP, neglected pets are not penalized', () => {
  assert.equal(careXpMultiplier({ hunger: 80, energy: 80, happy: 80 }), 1.15);
  assert.equal(careXpMultiplier({ hunger: 10, energy: 10, happy: 10 }), 1);
  assert.equal(careLabel({ hunger: 80, energy: 80, happy: 80 }), 'Loved');
});

test('duel record tracks win streak and a monthly season', () => {
  const rec = { wins: 0, losses: 0 };
  const nov = new Date('2026-11-15T12:00:00');
  updateDuelRecord(rec, true, nov);
  updateDuelRecord(rec, true, nov);
  assert.equal(rec.streak, 2);
  assert.equal(rec.seasonKey, '2026-11');
  assert.equal(rec.seasonWins, 2);
  updateDuelRecord(rec, false, nov);
  assert.equal(rec.streak, 0);
  assert.equal(rec.bestStreak, 2);
  assert.equal(rec.losses, 1);
  updateDuelRecord(rec, true, new Date('2026-12-01T12:00:00'));
  assert.equal(rec.seasonKey, '2026-12');
  assert.equal(rec.seasonWins, 1);
  assert.equal(rec.seasonLosses, 0);
  assert.equal(rec.wins, 3);
});

test('join codes normalize and reject invalid input', () => {
  const seen = new Set();
  for (let i = 0; i < 80; i++) {
    const c = makeJoinCode(() => (i * 17 + 3) % 1000 / 1000);
    assert.equal(isValidJoinCode(c), true);
    assert.equal(c.length, CODE_LENGTH);
    seen.add(c);
  }
  assert.ok(seen.size > 20);
  assert.equal(normalizeJoinCode(' ab-cd '), 'ABCD');
  assert.equal(isValidJoinCode('ab cd'), true);
  assert.equal(isValidJoinCode('AB-CD'), true);
  assert.equal(isValidJoinCode('ABC'), false);
  assert.equal(isValidJoinCode('ABCI'), false); // I is not in the alphabet
  assert.equal(isValidJoinCode(''), false);
});

test('manners tip is one skippable step and advances on a toss or a menu-bar sit', () => {
  assert.equal(TUTORIAL_STEPS.at(-1).id, 'manners');
  assert.deepEqual(TUTORIAL_STEPS.at(-1).events, ['toss', 'perchMenubar']);
  const t = newTutorial();
  assert.equal(advanceTutorial(t, 'toss').advanced, false);
  assert.equal(advanceTutorial(t, 'perchMenubar').advanced, false);
  for (const step of TUTORIAL_STEPS) {
    if (step.id === 'manners') break;
    assert.equal(advanceTutorial(t, step.id).advanced, true);
  }
  assert.equal(currentTutorialStep(t).id, 'manners');
  const skipped = { ...t, step: t.step };
  // toss completes the last tip
  const r = advanceTutorial(t, 'toss');
  assert.equal(r.advanced, true);
  assert.equal(r.done, true);
  assert.equal(r.justFinished, true);
  assert.equal(isTutorialActive(t), false);

  // perch also works, and Skip still ends the coach
  const t2 = newTutorial();
  for (const step of TUTORIAL_STEPS) {
    if (step.id === 'manners') break;
    advanceTutorial(t2, step.id);
  }
  const r2 = advanceTutorial(t2, 'perchMenubar');
  assert.equal(r2.done, true);

  const t3 = newTutorial();
  skipTutorial(t3);
  assert.equal(isTutorialActive(t3), false);
  assert.equal(advanceTutorial(t3, 'toss').advanced, false);
});
