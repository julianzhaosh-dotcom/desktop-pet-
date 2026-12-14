import test from 'node:test';
import assert from 'node:assert/strict';
import {
  surfaceTop, pointOnSurface, landingSurface, floorAt, convertScreenSurfaces,
  clampToClearSit, clearSpans, hitsReservedHotspot, defaultTitlebarReserved,
  defaultDockReserved, buildChromeSurfaces, isImmersiveRect, estimateNotchWidth,
  likelyNotchedDisplay, DEFAULT_TITLEBAR_H, TRAFFIC_LIGHTS_WIDTH,
} from '../src/renderer/surfaces.mjs';

test('title bars and docks report a sit-able top', () => {
  const bar = { id: 'tb', kind: 'titlebar', x: 100, y: 60, w: 400, h: 34 };
  const dock = { id: 'd', kind: 'dock', x: 200, y: 740, w: 400, h: 50 };
  assert.equal(surfaceTop(bar), 94);
  assert.equal(surfaceTop(dock), 740);
  assert.equal(pointOnSurface(200, bar, 24), true);
  assert.equal(pointOnSurface(110, bar, 24), false);
});

test('landingSurface picks the highest surface the pet is over', () => {
  const surfaces = [
    { id: 'tb', kind: 'titlebar', x: 100, y: 60, w: 400, h: 34 },
    { id: 'dock', kind: 'dock', x: 200, y: 740, w: 500, h: 50 },
  ];
  const hit = landingSurface(250, 90, surfaces, 22);
  assert.equal(hit && hit.id, 'tb');
  const miss = landingSurface(20, 90, surfaces, 22);
  assert.equal(miss, null);
  const ontoDock = landingSurface(300, 745, surfaces, 22);
  assert.equal(ontoDock && ontoDock.id, 'dock');
});

test('floorAt uses the work area when provided', () => {
  assert.equal(floorAt({ width: 1280, height: 800 }), 792);
  assert.equal(floorAt({ width: 1280, height: 800 }, { x: 0, y: 28, width: 1280, height: 700 }), 720);
});

test('convertScreenSurfaces maps into overlay-local coordinates', () => {
  const out = convertScreenSurfaces({
    surfaces: [{ id: 'menubar', kind: 'menubar', x: 100, y: 200, w: 800, h: 28 }],
    windows: [{ id: 'w1', x: 150, y: 260, w: 400, h: 28, app: 'Notes' }],
  }, { x: 100, y: 200 });
  assert.equal(out[0].x, 0);
  assert.equal(out[0].y, 0);
  assert.equal(out[1].x, 50);
  assert.equal(out[1].y, 60);
  assert.equal(out[1].kind, 'titlebar');
});

test('title bars keep a clear sit band to the right of the traffic lights', () => {
  const bar = { id: 'tb', kind: 'titlebar', x: 100, y: 60, w: 400, h: 34 };
  bar.reserved = defaultTitlebarReserved(bar);
  assert.equal(bar.reserved[0].w, TRAFFIC_LIGHTS_WIDTH);
  const blocked = clampToClearSit(100 + 20, bar, 36);
  assert.ok(blocked != null);
  assert.ok(blocked >= 100 + TRAFFIC_LIGHTS_WIDTH, `scoot was ${blocked}`);
  const mid = clampToClearSit(100 + 220, bar, 36);
  assert.equal(mid, 100 + 220);
});

test('menu bar scoots off menus, the notch, and the clock', () => {
  const bar = { id: 'mb', kind: 'menubar', x: 0, y: 0, w: 1280, h: 28, reserved: [
    { x: 0, w: 320, kind: 'menus' },
    { x: 566, w: 148, kind: 'notch' },
    { x: 1160, w: 120, kind: 'status' },
  ]};
  const fromMenus = clampToClearSit(80, bar, 36);
  assert.ok(fromMenus >= 320, `got ${fromMenus}`);
  assert.ok(fromMenus <= 566 - 36);
  const fromNotch = clampToClearSit(640, bar, 36);
  assert.ok(fromNotch < 566 || fromNotch > 566 + 148);
  const fromClock = clampToClearSit(1240, bar, 36);
  assert.ok(fromClock <= 1160);
});

test('dock reserved strip leaves end caps to sit on', () => {
  const dock = { id: 'd', kind: 'dock', x: 400, y: 740, w: 480, h: 56 };
  dock.reserved = defaultDockReserved(dock);
  const mid = clampToClearSit(640, dock, 28);
  assert.ok(mid != null);
  // Mid is reserved (icons), so we should be pushed to a cap.
  assert.ok(mid < 400 + 80 || mid > 400 + 480 - 80, `got ${mid}`);
  const spans = clearSpans(dock, { inset: 4, minWidth: 20 });
  assert.ok(spans.length >= 1);
});

test('clicks on reserved chrome report a hotspot', () => {
  const surfaces = [{
    id: 'tb', kind: 'titlebar', x: 100, y: 80, w: 400, h: 34,
    reserved: [{ x: 100, y: 80, w: 86, h: 34, kind: 'traffic-lights' }],
  }];
  const hit = hitsReservedHotspot(110, 90, surfaces);
  assert.ok(hit && hit.band.kind === 'traffic-lights');
  assert.equal(hitsReservedHotspot(300, 90, surfaces), null);
});

test('buildChromeSurfaces does not invent a notch on external displays', () => {
  const bounds = { x: 0, y: 0, width: 1280, height: 800 };
  const workArea = { x: 0, y: 28, width: 1280, height: 700 };
  const laptop = buildChromeSurfaces({ bounds, workArea, isMac: true, internal: true });
  assert.ok(laptop.some((s) => s.kind === 'notch'));
  assert.ok(laptop.find((s) => s.kind === 'menubar').reserved.some((b) => b.kind === 'notch'));
  const ext = buildChromeSurfaces({ bounds, workArea, isMac: true, internal: false });
  assert.ok(!ext.some((s) => s.kind === 'notch'));
  const linux = buildChromeSurfaces({ bounds, workArea, isMac: false, internal: true });
  assert.ok(!linux.some((s) => s.kind === 'notch'));
  assert.equal(likelyNotchedDisplay({ isMac: true, internal: true, bounds }), true);
  assert.equal(likelyNotchedDisplay({ isMac: true, internal: true, bounds: { width: 2560, height: 1440 } }), false);
  const w = estimateNotchWidth({ width: 1280 });
  assert.ok(w >= 150 && w <= 230);
  assert.equal(DEFAULT_TITLEBAR_H, 28);
});

test('isImmersiveRect detects a nearly-fullscreen window', () => {
  const d = { x: 0, y: 0, width: 1280, height: 800 };
  assert.equal(isImmersiveRect({ x: 0, y: 0, w: 1280, h: 800 }, d), true);
  assert.equal(isImmersiveRect({ x: 0, y: 0, w: 1240, h: 780 }, d), true);
  assert.equal(isImmersiveRect({ x: 200, y: 200, w: 620, h: 380 }, d), false);
});

test('convertScreenSurfaces adds default title-bar reserved bands', () => {
  const out = convertScreenSurfaces({
    surfaces: [{ id: 'menubar', kind: 'menubar', x: 100, y: 200, w: 800, h: 28 }],
    windows: [{ id: 'w1', x: 150, y: 260, w: 400, h: 200, app: 'Notes' }],
  }, { x: 100, y: 200 });
  const win = out.find((s) => s.id === 'w1');
  assert.ok(win.reserved && win.reserved[0].kind === 'traffic-lights');
  assert.equal(win.reserved[0].x, 50); // 150-100
  assert.equal(win.h, DEFAULT_TITLEBAR_H);
});

test('a large body radius still finds a clear sit on a title bar', () => {
  const bar = { id: 'tb', kind: 'titlebar', x: 200, y: 250, w: 620, h: 34 };
  bar.reserved = defaultTitlebarReserved(bar);
  const nx = clampToClearSit(200 + 28, bar, 80);
  assert.ok(nx != null);
  assert.ok(nx >= 200 + TRAFFIC_LIGHTS_WIDTH, `got ${nx}`);
  assert.ok(nx <= 200 + 620 - 80);
});

test('clampPos scoots off traffic lights unless chromeClamp is held or the pet is walking', async () => {
  const { PetBrain } = await import('../src/renderer/petBrain.mjs');
  const bounds = { width: 1280, height: 800 };
  const bar = { id: 'tb', kind: 'titlebar', x: 200, y: 250, w: 520, h: 28 };
  bar.reserved = defaultTitlebarReserved(bar);
  const b = new PetBrain(bounds);
  b.scale = 76;
  b.setSurfaces([bar]);
  b.state = 'sit';
  b.perch = { id: 'tb' };
  b.x = 200 + 28;
  b.clampPos();
  assert.ok(b.x >= 200 + TRAFFIC_LIGHTS_WIDTH, `auto-scoot was ${b.x}`);
  const clearX = b.x;

  b.chromeClamp = false;
  b.x = 200 + 28;
  b.clampPos();
  assert.equal(b.x, 200 + 28);

  b.chromeClamp = true;
  b.state = 'walk';
  b.x = 200 + 28;
  b.clampPos();
  assert.equal(b.x, 200 + 28, 'walking should not snap off chrome');

  b.state = 'sit';
  b.clampPos();
  assert.equal(b.x, clearX);
});
