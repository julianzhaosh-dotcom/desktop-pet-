import test from 'node:test';
import assert from 'node:assert/strict';
import { PetBrain, LOCOMOTION, REST_POSES } from '../src/renderer/petBrain.mjs';

function brain() {
  const b = new PetBrain({ width: 1280, height: 800 });
  b.x = 640; b.y = 600;
  b.chromeClamp = false;
  return b;
}

test('LOCOMOTION and REST_POSES catalogs cover walk/sit/lie/sleep', () => {
  assert.ok(LOCOMOTION.includes('walk'));
  assert.ok(LOCOMOTION.includes('run'));
  assert.ok(LOCOMOTION.includes('come'));
  assert.ok(REST_POSES.includes('sit'));
  assert.ok(REST_POSES.includes('lie'));
  assert.ok(REST_POSES.includes('sleep'));
});

test('sit pose folds hips; walk pose stands with legAmp', () => {
  const b = brain();
  b.set('sit', 5);
  let p = b.update(0.05, 1);
  assert.ok(p.sit > 0.9, 'sit should request folded hips');
  assert.ok((p.legAmp || 0) < 0.2, 'sit should not stride');

  b.set('walk', 5, { target: { x: 900, y: 600 } });
  // After rise completes
  for (let i = 0; i < 40; i++) p = b.update(0.05, 1 + i * 0.05);
  assert.equal(p.sit, 0, 'walk must stand (sit=0)');
  assert.equal(p.lie, 0, 'walk must stand (lie=0)');
  assert.ok(p.legAmp >= 0.4, 'walk should stride');
});

test('leaving sit for walk starts a stand-up before moving', () => {
  const b = brain();
  b.set('sit', 5);
  b.update(0.05, 1);
  const x0 = b.x;
  b.set('walk', 5, { target: { x: 1000, y: 600 } });
  assert.ok(b._rising > 0, 'should schedule a stand-up');
  const p = b.update(0.05, 2);
  assert.equal(p.sit, 0);
  assert.equal(p.lie, 0);
  assert.ok(Math.abs(b.x - x0) < 1, 'must not scoot while still rising');
  // Finish rising
  for (let i = 0; i < 20; i++) b.update(0.05, 3 + i * 0.05);
  assert.ok(b._rising === 0);
  const x1 = b.x;
  b.update(0.1, 10);
  assert.ok(Math.abs(b.x - x1) > 2, 'after rising, walk should move');
});

test('lie/sleep also rise before run/zoomies', () => {
  for (const rest of ['lie', 'sleep']) {
    for (const loco of ['run', 'zoomies', 'come']) {
      const b = brain();
      b.set(rest, 5);
      b.set(loco, 4, { target: { x: 200, y: 600 } });
      assert.ok(b._rising > 0, `${rest}→${loco} should rise`);
      const p = b.update(0.02, 1);
      assert.equal(p.sit, 0);
      assert.equal(p.lie, 0);
    }
  }
});

test('idle→walk does not force a rise delay', () => {
  const b = brain();
  b.set('idle', 2);
  b.set('walk', 4, { target: { x: 900, y: 600 } });
  assert.equal(b._rising, 0);
  const x0 = b.x;
  b.update(0.1, 1);
  assert.ok(Math.abs(b.x - x0) > 1);
});
