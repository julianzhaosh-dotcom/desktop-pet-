import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canHungryNudge, shouldResetHungryCount, axPollIntervalSec, renderPowerMode, cursorPollMs,
  HUNGRY_THRESHOLD, HUNGRY_COOLDOWN_MS, HUNGRY_INTERACT_GRACE_MS,
} from '../src/shared/manners.mjs';

const now = 1_700_000_000_000;

test('hungry nudge is capped to once, then stays quiet', () => {
  const base = { hunger: 20, now, lastInteractAt: now - HUNGRY_INTERACT_GRACE_MS - 1000, lastAt: 0, count: 0 };
  assert.equal(canHungryNudge(base), true);
  assert.equal(canHungryNudge({ ...base, count: 1 }), false);
  assert.equal(canHungryNudge({ ...base, hunger: HUNGRY_THRESHOLD }), false);
  assert.equal(canHungryNudge({ ...base, lastAt: now - 1000 }), false);
  assert.equal(canHungryNudge({ ...base, lastAt: now - HUNGRY_COOLDOWN_MS - 1, count: 1 }), false);
  assert.equal(canHungryNudge({ ...base, lastInteractAt: now - 1000 }), false);
  assert.equal(canHungryNudge({ ...base, calm: true }), false);
  assert.equal(canHungryNudge({ ...base, hidden: true }), false);
  assert.equal(canHungryNudge({ ...base, userIdle: true }), false);
  assert.equal(canHungryNudge({ ...base, busy: true }), false);
});

test('feeding resets the hungry-nudge counter eligibility', () => {
  assert.equal(shouldResetHungryCount(20), false);
  assert.equal(shouldResetHungryCount(40), true);
  assert.equal(shouldResetHungryCount(90), true);
});

test('AX polling stops when hidden and slows when not perched', () => {
  assert.equal(axPollIntervalSec({ hidden: true }), null);
  assert.equal(axPollIntervalSec({ tucked: true }), 1.0);
  assert.equal(axPollIntervalSec({ perchedOnOs: true }), 0.8);
  assert.equal(axPollIntervalSec({}), 2.5);
});

test('render power modes: hidden stops, sleep/calm slow, idle by default, active when busy', () => {
  assert.equal(renderPowerMode({ hidden: true }), 'hidden');
  assert.equal(renderPowerMode({ tucked: true }), 'hidden');
  assert.equal(renderPowerMode({ asleep: true }), 'slow');
  assert.equal(renderPowerMode({ calm: true }), 'slow');
  assert.equal(renderPowerMode({}), 'idle');
  assert.equal(renderPowerMode({ active: true }), 'active');
  assert.equal(cursorPollMs('hidden'), 0);
  assert.equal(cursorPollMs('slow'), 120);
  assert.equal(cursorPollMs('idle'), 100);
  assert.equal(cursorPollMs('active'), 50);
});
