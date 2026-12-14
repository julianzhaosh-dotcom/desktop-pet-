import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTask, offlineReply, parseDuration, parseActionTag, CHAT_ACTIONS, buildChatContext, systemPrompt } from '../src/shared/chatbot.mjs';

const ctx = (species = 'mochi', stats) => ({
  species, name: 'X', level: 1, stats: { hunger: 80, energy: 80, happy: 80, ...(stats || {}) },
});

test('parses reminders, timers, todos, math', () => {
  assert.deepEqual(parseTask('remind me in 10 minutes to stretch'), { kind: 'reminder', ms: 600000, what: 'stretch' });
  assert.equal(parseTask('remind me to drink water in 1 hour').ms, 3600000);
  assert.equal(parseTask('set a timer for 5 min').ms, 300000);
  assert.equal(parseTask('todo buy milk').text, 'buy milk');
  assert.equal(parseTask('my todos').kind, 'todo_list');
  assert.equal(parseTask('done 2').index, 2);
  assert.equal(parseTask('what is 12*7').value, 84);
  assert.equal(parseTask('hello'), null);
  assert.equal(parseDuration('1h 30m'), 5400000);
});

test('offline replies always produce text for every species', () => {
  for (const species of ['mochi', 'lumi', 'bamboo']) {
    for (const t of ['hi', 'how are you?', 'tell me a joke', 'I love you', 'random words', 'why is the sky blue?', 'help']) {
      const r = offlineReply(t, { species, name: 'X', level: 1, stats: { hunger: 50, energy: 50, happy: 50 } });
      assert.ok(r.text && r.text.length > 2);
    }
  }
});

test('maps chat intents to fitting actions (not a generic jump)', () => {
  const r = (t, stats) => offlineReply(t, ctx('mochi', stats));
  assert.equal(r('Hi!').action, 'wave');
  assert.equal(r('hello there').action, 'wave');
  assert.equal(r('I love you').action, 'nuzzle');
  assert.equal(r("you're adorable").action, 'nuzzle');
  assert.equal(r('time for a nap').action, 'sleep');
  assert.equal(r('good night').action, 'sleep');
  assert.equal(r('lie down').action, 'lie');
  assert.equal(r('go stretch').action, 'stretch');
  assert.equal(r('roll over').action, 'roll');
  assert.equal(r('come here').action, 'come');
  assert.equal(r('high five').action, 'paw');
  assert.equal(r('shake').action, 'paw');
  assert.equal(r('beg').action, 'beg');
  assert.equal(r('wave').action, 'wave');
  assert.equal(r('see you later').action, 'wave');
  assert.equal(r('why is the sky blue?').action, 'tilt');
  assert.equal(r('thanks!').action, 'nod');
  assert.equal(r("let's play fetch").action, 'play');
  assert.equal(r('sit').action, 'sit');
  assert.equal(r('jump!').action, 'jump');
  assert.equal(r('tell me a joke').action, 'happy');
  assert.equal(r('how are you?', { hunger: 20, energy: 80, happy: 80 }).action, 'sad');
  assert.equal(r('how are you?', { hunger: 80, energy: 10, happy: 80 }).action, 'sleep');
  assert.equal(r('how are you?', { hunger: 80, energy: 80, happy: 20 }).action, 'sad');
  assert.equal(r('how are you?').action, 'happy');
  for (const species of ['mochi', 'lumi', 'bamboo']) {
    assert.equal(offlineReply('I love you', ctx(species)).action, 'nuzzle');
    assert.equal(offlineReply('Hi!', ctx(species)).action, 'wave');
  }
  // Default chatter should never request a celebration jump.
  for (let i = 0; i < 30; i++) {
    const a = r('random words hmm').action;
    assert.ok(a === 'tilt' || a === 'look' || a === 'nod' || a == null, `unexpected fallback action ${a}`);
  }
});

test('parseActionTag understands the expanded vocabulary', () => {
  assert.deepEqual(parseActionTag('Aww! [nuzzle]'), { text: 'Aww!', action: 'nuzzle' });
  assert.deepEqual(parseActionTag('Got it. [nod]'), { text: 'Got it.', action: 'nod' });
  assert.deepEqual(parseActionTag('Zzz [sleep]'), { text: 'Zzz', action: 'sleep' });
  assert.equal(parseActionTag('no tag here').action, null);
  assert.ok(CHAT_ACTIONS.includes('happy') && CHAT_ACTIONS.includes('stretch') && CHAT_ACTIONS.includes('roll'));
  assert.ok(CHAT_ACTIONS.includes('wave') && CHAT_ACTIONS.includes('paw') && CHAT_ACTIONS.includes('come') && CHAT_ACTIONS.includes('zoomies') && CHAT_ACTIONS.includes('groom'));
  assert.deepEqual(parseActionTag('Bye! [wave]'), { text: 'Bye!', action: 'wave' });
  assert.equal(parseActionTag('Paw! [paw]').action, 'paw');
  // Unknown tags are left alone (not stripped).
  assert.equal(parseActionTag('Hi [explode]').text, 'Hi [explode]');
});

test('ownerName personalizes hi, and day facts are asked-only', () => {
  const named = { species: 'mochi', name: 'Mochi', level: 4, stats: { hunger: 80, energy: 80, happy: 80 }, ownerName: 'Zhao' };
  const hi = offlineReply('Hi!', named);
  assert.match(hi.text, /Zhao/);
  const plain = offlineReply('Hi!', ctx('mochi'));
  assert.equal(plain.text.includes('Zhao'), false);

  const withDay = {
    ...named,
    cardsLeft: 2,
    currentGoal: { title: 'Groom me', progress: 0, target: 1 },
    lastDuel: { won: true, opponent: 'Lumi' },
    duelRecord: { wins: 3, losses: 1, streak: 2 },
    timer: { label: 'Pomodoro', remainingMs: 12 * 60 * 1000 },
  };
  const hello = offlineReply('hello there', withDay);
  assert.equal(/Groom me|Pomodoro|cards? left|Lumi|3W/.test(hello.text), false, 'hi must not volunteer day advice');

  assert.match(offlineReply("what's my name?", withDay).text, /Zhao/);
  assert.match(offlineReply("what's left today?", withDay).text, /Groom me/);
  assert.match(offlineReply('how many cards left?', withDay).text, /2/);
  assert.match(offlineReply('how did the last duel go?', withDay).text, /won|3W|streak/i);
  assert.match(offlineReply('how much time is left on the timer?', withDay).text, /Pomodoro/);
});

test('buildChatContext packs owner, cards, goal, last duel and timer', () => {
  const now = Date.parse('2026-12-03T01:00:00+08:00');
  const save = {
    pet: { species: 'mochi', name: 'Mochi', level: 8, stats: { hunger: 80, energy: 80, happy: 80 } },
    settings: { ownerName: 'Zhao' },
    cards: { day: '2026-12-03', used: 3, history: [{ name: 'Twig' }] },
    quests: { day: '2026-12-03', items: [
      { id: 'groom', progress: 0, target: 1, done: false, claimed: false },
      { id: 'duel', progress: 0, target: 1, done: false, claimed: false },
    ], bonusClaimed: false },
    duelRecord: { wins: 1, losses: 0, streak: 1 },
    lastDuel: { won: true, opponent: 'Lumi', stance: 'swift' },
    timer: { endAt: now + 5 * 60 * 1000, label: 'Pomodoro' },
  };
  const c = buildChatContext(save, now);
  assert.equal(c.ownerName, 'Zhao');
  assert.equal(c.cardsLeft, 2);
  assert.ok(c.currentGoal && /groom/i.test(c.currentGoal.title));
  assert.equal(c.lastDuel.won, true);
  assert.equal(c.timer.label, 'Pomodoro');
  const prompt = systemPrompt(c);
  assert.match(prompt, /Zhao/);
  assert.match(prompt, /Never volunteer unsolicited advice/i);
});

test('asking about an active timer is not parsed as starting a new one', () => {
  assert.equal(parseTask('how much time is left on the timer?'), null);
  assert.equal(parseTask('timer 10 min').kind, 'timer');
  assert.equal(parseTask('set a timer for 5 minutes').kind, 'timer');
});
