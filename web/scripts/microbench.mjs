// Micro-benchmark of the app's own per-frame stages (everything except MediaPipe and rendering):
// 1€ filter on 63 coordinates, feature extraction, rule classifier, MLP forward pass (72-64-32-6),
// state machine. Runs in Node on this computer with a synthetic hand. Writes results/microbench.json.
//
// Usage: node scripts/microbench.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILTER_DEFAULTS } from '../src/config.js';
import { computeFeatures, FEATURE_LENGTH, toHandSpace, toVector } from '../src/features.js';
import { MLPClassifier } from '../src/mlp.js';
import { LandmarkFilter } from '../src/oneEuro.js';
import { classifyRules } from '../src/rules.js';
import { GestureStateMachine } from '../src/stateMachine.js';
import { synthHand } from '../tests/synthHand.js';

const N = 20000;
const sizes = [FEATURE_LENGTH, 64, 32, 6];
let seed = 1;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5) * 0.2;
// random weights of the real size: the time does not depend on the values
const mlp = new MLPClassifier({
  classes: ['pinch', 'swipe_left', 'swipe_right', 'spread', 'fist', 'open_palm'],
  mean: Array(FEATURE_LENGTH).fill(0),
  scale: Array(FEATURE_LENGTH).fill(1),
  layers: sizes.slice(1).map((n, i) => ({
    W: Array.from({ length: sizes[i] }, () => Array.from({ length: n }, rnd)),
    b: Array.from({ length: n }, rnd),
  })),
});

const frames = Array.from({ length: 64 }, (_, k) =>
  synthHand({ spreadDeg: 4 + (k % 8), dx: 0.002 * Math.sin(k) }).map((p) => ({ x: p.x + rnd() * 0.01, y: p.y + rnd() * 0.01, z: p.z })),
);

function bench(name, fn) {
  for (let i = 0; i < 2000; i++) fn(i); // warm-up (JIT)
  const times = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const t0 = performance.now();
    fn(i);
    times[i] = performance.now() - t0;
  }
  const s = [...times].sort((a, b) => a - b);
  return { stage: name, median_us: s[N >> 1] * 1000, p95_us: s[Math.floor(N * 0.95)] * 1000, mean_us: (times.reduce((a, b) => a + b) / N) * 1000 };
}

const lf = new LandmarkFilter(FILTER_DEFAULTS);
const hist = [];
const sm = new GestureStateMachine();
let last = null;
const results = [
  bench('1€ filter (63 values)', (i) => (last = lf.filter(frames[i & 63], i / 30))),
  bench('Features (12-frame history)', (i) => {
    hist.push({ t: i / 30, p: toHandSpace(frames[i & 63], 16 / 9) });
    if (hist.length > 12) hist.shift();
    last = computeFeatures(hist);
  }),
  bench('Rule classifier', () => classifyRules(last)),
  bench('MLP forward pass (72-64-32-6)', () => mlp.predict(toVector(last))),
  bench('State machine', (i) => sm.update(i % 7 ? 'fist' : 'none', i * 33)),
];
const total = results.reduce((a, r) => a + r.median_us, 0);
const out = {
  date: new Date().toISOString(),
  note: 'Node.js micro-benchmark of HoloGest per-frame code (no MediaPipe, no rendering), synthetic hand, ' + N + ' runs per stage.',
  machine: { cpu: cpus()[0].model, cores: cpus().length, ram_gb: Math.round(totalmem() / 2 ** 30), node: process.version },
  stages: results,
  total_median_us: total,
};
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'results');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'microbench.json'), JSON.stringify(out, null, 2));
console.table(results.map((r) => ({ stage: r.stage, 'median µs': r.median_us.toFixed(2), 'p95 µs': r.p95_us.toFixed(2) })));
console.log(`Total (medians): ${total.toFixed(1)} µs per frame on ${out.machine.cpu}`);
