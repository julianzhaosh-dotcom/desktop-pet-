import test from 'node:test';
import assert from 'node:assert/strict';
import {
  unionBounds, displayContaining, nearestDisplay, floorYAt, localizeDisplays,
} from '../src/shared/displays.mjs';
import { resolveHome, snapshotHomeHere, normalizeHome, homeLabel } from '../src/shared/home.mjs';
import { shouldSendSystemNotification, notificationShouldBeSilent } from '../src/shared/focus.mjs';

const left = { id: 1, primary: true, bounds: { x: 0, y: 0, width: 640, height: 800 }, workArea: { x: 0, y: 24, width: 640, height: 700 } };
const right = { id: 2, primary: false, bounds: { x: 640, y: 0, width: 640, height: 800 }, workArea: { x: 640, y: 24, width: 640, height: 700 } };

test('union of two side-by-side displays is the combined desktop', () => {
  const u = unionBounds([left, right]);
  assert.deepEqual(u, { x: 0, y: 0, width: 1280, height: 800 });
});

test('displayContaining picks the display under the cursor', () => {
  assert.equal(displayContaining({ x: 100, y: 400 }, [left, right]).id, 1);
  assert.equal(displayContaining({ x: 900, y: 400 }, [left, right]).id, 2);
  assert.equal(displayContaining({ x: -20, y: 400 }, [left, right]), null);
  assert.equal(nearestDisplay({ x: -20, y: 400 }, [left, right]).id, 1);
});

test('floor Y follows the display under the pet, not only the primary', () => {
  assert.equal(floorYAt(100, [left, right]), 24 + 700 - 8);
  assert.equal(floorYAt(900, [left, right]), 24 + 700 - 8);
});

test('localizeDisplays shifts screen space into the overlay origin', () => {
  const loc = localizeDisplays([
    { id: 2, bounds: { x: 1920, y: 0, width: 1280, height: 800 }, workArea: { x: 1920, y: 25, width: 1280, height: 700 } },
  ], { x: 1920, y: 0 });
  assert.equal(loc[0].bounds.x, 0);
  assert.equal(loc[0].workArea.y, 25);
});

test('go home: bottom-right of the chosen display, or a saved perch/spot', () => {
  const surfaces = [
    { id: 'demo-dock', kind: 'dock', x: 200, y: 740, w: 240, h: 60 },
    { id: 'demo-menubar', kind: 'menubar', x: 0, y: 0, w: 640, h: 24 },
  ];
  const br = resolveHome({ kind: 'bottom-right' }, { displays: [left, right], surfaces, current: { x: 100, y: 400 } });
  assert.ok(br.x > 500 && br.x < 640, 'bottom-right of the left display');
  const dock = resolveHome({ kind: 'dock' }, { displays: [left], surfaces, current: { x: 100, y: 400 } });
  assert.equal(dock.perchId, 'demo-dock');
  const spot = resolveHome({ kind: 'spot', x: 42, y: 99 }, { displays: [left], surfaces });
  assert.deepEqual({ x: spot.x, y: spot.y }, { x: 42, y: 99 });
  const snap = snapshotHomeHere({ x: 220, y: 740, perch: { id: 'demo-dock', kind: 'dock' }, displays: [left, right] });
  assert.equal(snap.kind, 'dock');
  assert.equal(snap.surfaceId, 'demo-dock');
  assert.equal(homeLabel(normalizeHome(null)), 'Bottom-right of the desk');
});

test('timer and reminder system toasts stay quiet and skip when Focus is on', () => {
  assert.equal(shouldSendSystemNotification({ focusActive: true, kind: 'timer' }), false);
  assert.equal(shouldSendSystemNotification({ focusActive: true, kind: 'reminder' }), false);
  assert.equal(shouldSendSystemNotification({ focusActive: false, kind: 'timer' }), true);
  assert.equal(notificationShouldBeSilent('timer'), true);
  assert.equal(notificationShouldBeSilent('reminder'), true);
  assert.equal(notificationShouldBeSilent('other'), false);
});
