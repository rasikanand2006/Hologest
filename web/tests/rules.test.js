import { describe, expect, it } from 'vitest';
import { computeFeatures, FEATURE_LENGTH, toHandSpace, toVector } from '../src/features.js';
import { classifyRules } from '../src/rules.js';
import { synthHand, synthSequence } from './synthHand.js';

const ASPECT = 1;
const still = (opts) => computeFeatures([{ t: 0, p: toHandSpace(synthHand(opts), ASPECT) }]);
const moving = (opts, vx, vy = 0) =>
  computeFeatures(synthSequence(opts, { vx, vy }).map((f) => ({ t: f.t, p: toHandSpace(f.lms, ASPECT) })));

describe('features', () => {
  it('has the documented length', () => {
    expect(toVector(still({}))).toHaveLength(FEATURE_LENGTH);
  });

  it('does not change when the hand moves or gets bigger', () => {
    const a = still({});
    const b = still({ dx: 0.1 });
    a.pose.forEach((v, i) => expect(b.pose[i]).toBeCloseTo(v, 9));
    const big = computeFeatures([
      { t: 0, p: toHandSpace(synthHand({}).map((q) => ({ x: q.x * 1.5, y: q.y * 1.5, z: q.z * 1.5 })), ASPECT) },
    ]);
    expect(big.pinch).toBeCloseTo(a.pinch, 9);
    expect(big.spread).toBeCloseTo(a.spread, 9);
  });

  it('marks extended and curled fingers', () => {
    expect(still({}).ext.slice(1)).toEqual([1, 1, 1, 1]);
    expect(still({ curled: ['index', 'middle', 'ring', 'pinky'] }).ext.slice(1)).toEqual([0, 0, 0, 0]);
  });

  it('measures speed in palm sizes per second, mirrored', () => {
    // hand moves to smaller image x = to the user's right on the mirrored preview
    const f = moving({}, -1.0);
    expect(f.vx).toBeGreaterThan(4);
    expect(Math.abs(f.vy)).toBeLessThan(0.5);
  });
});

describe('rule classifier', () => {
  it('open palm: fingers together', () => expect(classifyRules(still({ spreadDeg: 3 }))).toBe('open_palm'));
  it('spread: fingers apart', () => expect(classifyRules(still({ spreadDeg: 18 }))).toBe('spread'));
  it('fist', () => expect(classifyRules(still({ curled: ['index', 'middle', 'ring', 'pinky'] }))).toBe('fist'));
  it('pinch', () => expect(classifyRules(still({ pinch: true }))).toBe('pinch'));
  it('swipe right (user view)', () => expect(classifyRules(moving({}, -1.0))).toBe('swipe_right'));
  it('swipe left (user view)', () => expect(classifyRules(moving({}, 1.0))).toBe('swipe_left'));
  it('slow movement is not a swipe', () => expect(classifyRules(moving({}, 0.2))).toBe('open_palm'));
  it('vertical movement is not a swipe', () => expect(classifyRules(moving({}, 0.6, 1.2))).not.toMatch(/swipe/));
  it('fast pinch drag stays a pinch', () => expect(classifyRules(moving({ pinch: true }, 1.0))).toBe('pinch'));
  it('two fingers up is none', () => expect(classifyRules(still({ curled: ['ring', 'pinky'] }))).toBe('none'));
});
