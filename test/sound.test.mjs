import test from 'node:test';
import assert from 'node:assert/strict';
import { CHIRPS, playChirp, playSfx, SFX_NAMES } from '../src/renderer/sound.mjs';

test('each species has a short original chirp, and they are not the same tune', () => {
  for (const id of ['mochi', 'lumi', 'bamboo']) {
    const plan = CHIRPS[id];
    assert.ok(Array.isArray(plan) && plan.length >= 1, id);
    const dur = plan.reduce((s, n) => Math.max(s, (n.delay || 0) + (n.dur || 0)), 0);
    assert.ok(dur <= 0.35, `${id} chirp should stay short, got ${dur}`);
    for (const n of plan) {
      assert.ok(n.freq > 0 && n.peak > 0 && n.peak <= 0.2);
    }
  }
  const f0 = (id) => CHIRPS[id][0].freq;
  assert.ok(f0('mochi') < f0('lumi'), 'Lumi should sound higher than Mochi');
  assert.ok(f0('bamboo') !== f0('mochi') && f0('bamboo') !== f0('lumi'));
});

test('wave, zoomies, and walk SFX exist, and playing them is safe without an AudioContext', () => {
  for (const name of ['wave', 'zoomies', 'walk', 'chirp']) {
    assert.ok(SFX_NAMES.includes(name), name);
  }
  assert.doesNotThrow(() => {
    playSfx('wave', 'mochi');
    playSfx('zoomies');
    playSfx('walk');
    playChirp('lumi');
    playChirp('bamboo');
    playSfx('no-such-sfx');
  });
});
