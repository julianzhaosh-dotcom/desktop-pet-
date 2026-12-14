import test from 'node:test';
import assert from 'node:assert/strict';
import {
  renderPowerMode, targetFps, frameDelayMs, cursorPollMs, pixelRatioCap,
  isActiveMotion, computeOverlayBounds, overlayMovedEnough, viewOrigin,
  IDLE_FPS, ACTIVE_FPS, SLOW_FPS, PIXEL_RATIO_CAP, AUTO_IDLE_MS,
} from '../src/shared/power.mjs';

test('default band is idle; active capped; calm/sleep slow; hide pauses', () => {
  assert.equal(renderPowerMode({}), 'idle');
  assert.equal(targetFps('idle'), IDLE_FPS);
  assert.equal(targetFps('active'), ACTIVE_FPS);
  assert.equal(targetFps('slow'), SLOW_FPS);
  assert.equal(frameDelayMs('idle'), Math.round(1000 / IDLE_FPS));
  // Never uncapped — high-refresh Macs would otherwise hit 120/144 fps WebGL
  assert.ok(frameDelayMs('active') >= Math.round(1000 / ACTIVE_FPS) - 1);
  assert.ok(frameDelayMs('active') > 0);
  assert.equal(frameDelayMs('slow'), Math.round(1000 / SLOW_FPS));
  assert.ok(frameDelayMs('hidden') >= 400);
  assert.equal(renderPowerMode({ active: true }), 'active');
  assert.equal(renderPowerMode({ calm: true, active: true }), 'slow'); // calm wins
  assert.ok(IDLE_FPS <= 24, 'idle must stay Shimeji-light');
  assert.ok(ACTIVE_FPS <= 30, 'active must stay capped');
});

test('pixel ratio is capped for Retina', () => {
  assert.equal(pixelRatioCap(1), 1);
  assert.equal(pixelRatioCap(2), PIXEL_RATIO_CAP);
  assert.equal(pixelRatioCap(3), PIXEL_RATIO_CAP);
  assert.ok(PIXEL_RATIO_CAP <= 1.5);
  assert.ok(AUTO_IDLE_MS >= 1500);
});

test('only high-energy motion counts as active; walk stays idle-band', () => {
  assert.equal(isActiveMotion('walk'), false);
  assert.equal(isActiveMotion('come'), false);
  assert.equal(isActiveMotion('run'), false);
  assert.equal(isActiveMotion('zoomies'), true);
  assert.equal(isActiveMotion('play'), true);
  assert.equal(isActiveMotion('dragged'), true);
  assert.equal(isActiveMotion('sit'), false);
  assert.equal(isActiveMotion('idle'), false);
  assert.equal(isActiveMotion('sleep'), false);
});

test('computeOverlayBounds stays tight around the pet and grows for UI', () => {
  const b = computeOverlayBounds({ petScreenX: 500, petScreenY: 400, petRadius: 70 });
  assert.ok(b.width >= 320 && b.width < 900, `width ${b.width}`);
  assert.ok(b.height >= 320 && b.height < 1000, `height ${b.height}`);
  assert.ok(b.x < 500 && b.x + b.width > 500);
  const withPanel = computeOverlayBounds({
    petScreenX: 500, petScreenY: 400, petRadius: 70,
    uiBoxes: [{ x: 520, y: 100, width: 400, height: 640 }],
  });
  assert.ok(withPanel.width > b.width);
  assert.ok(withPanel.height > b.height);
});

test('overlayMovedEnough ignores tiny nudges', () => {
  const a = { x: 10, y: 10, width: 400, height: 400 };
  assert.equal(overlayMovedEnough(a, { ...a, x: 12 }), false);
  assert.equal(overlayMovedEnough(a, { ...a, x: 50 }), true);
});

test('viewOrigin maps window into desktop space', () => {
  assert.deepEqual(
    viewOrigin({ x: 100, y: 200 }, { x: 0, y: 0 }),
    { x: 100, y: 200 },
  );
  assert.deepEqual(
    viewOrigin({ x: 100, y: 200 }, { x: 50, y: 50 }),
    { x: 50, y: 150 },
  );
});

test('cursor poll backs off when idle/slow', () => {
  assert.equal(cursorPollMs('hidden'), 0);
  assert.ok(cursorPollMs('idle') >= 80);
  assert.ok(cursorPollMs('slow') >= 100);
  assert.ok(cursorPollMs('active') <= 60);
});
