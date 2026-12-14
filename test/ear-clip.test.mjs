import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEarAngles } from '../src/renderer/petModel.mjs';
import { EARS, resolveLookMods } from '../src/shared/parts.mjs';

const STYLES = Object.keys(EARS);

test('every ear style declares a positive outBias', () => {
  for (const id of STYLES) {
    const mods = resolveLookMods({ ears: id, face: 'round', coat: 'cream', accent: 'blush', shape: 'classic' });
    assert.ok(mods.ears.outBias > 0, `${id} needs outBias > 0`);
    assert.ok(mods.ears.earRz >= 0, `${id} rest earRz should not fold inward`);
  }
});

test('computeEarAngles keeps rz outside the skull across a walk cycle', () => {
  for (const style of STYLES) {
    const mods = resolveLookMods({ ears: style, face: 'round', coat: 'cream', accent: 'blush', shape: 'classic' });
    const lm = mods.ears;
    const minOut = (lm.outBias != null ? lm.outBias : 0.12) * 0.55;
    for (let i = 0; i < 24; i++) {
      const ph = (i / 24) * Math.PI * 2;
      const t = i * 0.08;
      const walk = 0.85;
      const walkBob = Math.sin(ph * 2) * walk * 0.07;
      const idleWig = Math.sin(t * 5.2) * 0.028;
      // Stress cases: high perk, flop, lie, sleepy, twitch
      for (const stress of [
        { earPerk: 0.9, flop: 0, lie: 0, sleepy: 0 },
        { earPerk: 0.4, flop: 0.6, lie: 0, sleepy: 0 },
        { earPerk: 0.2, flop: 0, lie: 0.8, sleepy: 0.5 },
        { earPerk: 0.7, flop: 0.3, lie: 0, sleepy: 0, tuck: 0 },
      ]) {
        const a = computeEarAngles({
          style, lm, walk, walkBob, idleWig,
          flop: stress.flop || 0, tuck: stress.tuck || 0,
          lie: stress.lie || 0, sleepy: stress.sleepy || 0,
          earPerk: stress.earPerk || 0, dangle: 0.2, t, ph,
        });
        assert.ok(a.rz >= minOut - 1e-9,
          `${style} walk phase ${i}: rz=${a.rz} fell below minOut=${minOut}`);
        assert.ok(a.rz2 >= 0.04, `${style} tip rz2 must stay outward`);
        // No huge inward pitch that folds the ear through the crown
        assert.ok(a.rx > -0.45 && a.rx < 0.55, `${style} rx out of clamp: ${a.rx}`);
      }
    }
  }
});

test('walk secondary motion does not produce an inward jump vs idle', () => {
  for (const style of STYLES) {
    const mods = resolveLookMods({ ears: style, face: 'round', coat: 'cream', accent: 'blush', shape: 'classic' });
    const lm = mods.ears;
    const idle = computeEarAngles({ style, lm, walk: 0, walkBob: 0, idleWig: 0, earPerk: 0.3 });
    let minRz = Infinity;
    for (let i = 0; i < 16; i++) {
      const ph = (i / 16) * Math.PI * 2;
      const walkBob = Math.sin(ph * 2) * 0.07;
      const a = computeEarAngles({
        style, lm, walk: 1, walkBob, idleWig: 0.02, earPerk: 0.55, flop: 0.2, t: i * 0.1, ph,
      });
      minRz = Math.min(minRz, a.rz);
    }
    // Walk may sway but must not dive more than a tiny epsilon inward of idle
    assert.ok(minRz + 0.02 >= idle.rz * 0.85,
      `${style} walk min rz ${minRz} jumped inward vs idle ${idle.rz}`);
  }
});
