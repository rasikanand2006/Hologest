// Writes reference outputs of the JS pipeline (filter -> features -> rules) to
// analysis/tests/fixtures/js_reference.json. analysis/tests/test_parity.py checks that the
// Python version gives the same numbers, so offline training matches the live app.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { FILTER_DEFAULTS, HISTORY_LENGTH } from '../src/config.js';
import { computeFeatures, toHandSpace, toVector } from '../src/features.js';
import { LandmarkFilter, OneEuroFilter } from '../src/oneEuro.js';
import { classifyRules } from '../src/rules.js';
import { synthSequence } from './synthHand.js';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'analysis', 'tests', 'fixtures');

function noise(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
}

it('writes JS reference outputs for the Python parity test', () => {
  const rnd = noise(42);
  // 1) scalar 1€ filter on a noisy ramp with uneven frame times
  const t = [];
  const x = [];
  let tt = 0;
  for (let k = 0; k < 120; k++) {
    tt += 0.03 + 0.01 * (rnd() + 0.5);
    t.push(tt);
    x.push((k < 60 ? 0.3 : 0.3 + (k - 60) * 0.01) + 0.003 * rnd());
  }
  const params = { minCutoff: 1.2, beta: 8, dCutoff: 1 };
  const f = new OneEuroFilter(params);
  const y = x.map((v, i) => f.filter(v, t[i]));

  // 2) full feature pipeline on synthetic gesture sequences (16:9 frames)
  const aspect = 16 / 9;
  const cases = [
    { name: 'palm', opts: { spreadDeg: 3 }, vx: 0 },
    { name: 'spread', opts: { spreadDeg: 18 }, vx: 0 },
    { name: 'fist', opts: { curled: ['index', 'middle', 'ring', 'pinky'] }, vx: 0 },
    { name: 'pinch', opts: { pinch: true }, vx: 0.3 },
    { name: 'swipe', opts: { spreadDeg: 4 }, vx: -1.2 },
  ].map(({ name, opts, vx }) => {
    const seq = synthSequence(opts, { frames: 20, vx }).map((fr) => ({
      t: fr.t,
      lms: fr.lms.map((p) => ({ x: p.x + 0.002 * rnd(), y: p.y + 0.002 * rnd(), z: p.z })),
    }));
    const lf = new LandmarkFilter(FILTER_DEFAULTS);
    const hist = [];
    const vectors = [];
    const labels = [];
    for (const fr of seq) {
      const flt = lf.filter(fr.lms, fr.t);
      hist.push({ t: fr.t, p: toHandSpace(flt, aspect) });
      if (hist.length > HISTORY_LENGTH) hist.shift();
      const feats = computeFeatures(hist);
      vectors.push(toVector(feats));
      labels.push(classifyRules(feats));
    }
    return { name, aspect, t: seq.map((s) => s.t), lms: seq.map((s) => s.lms.map((p) => [p.x, p.y, p.z])), vectors, labels };
  });

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'js_reference.json'), JSON.stringify({ one_euro: { t, x, y, params }, cases }));
  expect(cases.find((c) => c.name === 'swipe').labels).toContain('swipe_right');
});
