import { describe, expect, it } from 'vitest';
import { LandmarkFilter, OneEuroFilter } from '../src/oneEuro.js';

// deterministic pseudo-random noise
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296 - 0.5;
  };
}

describe('OneEuroFilter', () => {
  it('returns the first value unchanged', () => {
    const f = new OneEuroFilter({ minCutoff: 1, beta: 0 });
    expect(f.filter(0.42, 0)).toBe(0.42);
  });

  it('keeps a constant signal constant', () => {
    const f = new OneEuroFilter({ minCutoff: 1, beta: 1 });
    let y;
    for (let k = 0; k < 60; k++) y = f.filter(0.5, k / 30);
    expect(y).toBeCloseTo(0.5, 12);
  });

  it('reduces jitter on a still signal with noise', () => {
    const noise = rng(7);
    const f = new OneEuroFilter({ minCutoff: 1, beta: 0 });
    const raw = [];
    const out = [];
    for (let k = 0; k < 300; k++) {
      const x = 0.5 + 0.004 * noise();
      raw.push(x);
      out.push(f.filter(x, k / 30));
    }
    const sd = (a) => {
      const m = a.reduce((p, c) => p + c, 0) / a.length;
      return Math.sqrt(a.reduce((p, c) => p + (c - m) ** 2, 0) / a.length);
    };
    expect(sd(out.slice(30))).toBeLessThan(0.5 * sd(raw.slice(30)));
  });

  it('follows a moving signal more closely when beta is larger', () => {
    const lagOf = (beta) => {
      const f = new OneEuroFilter({ minCutoff: 1, beta });
      let err = 0;
      for (let k = 0; k < 60; k++) {
        const x = k / 30; // moves 1 unit per second
        err = Math.abs(f.filter(x, k / 30) - x);
      }
      return err;
    };
    expect(lagOf(10)).toBeLessThan(lagOf(0));
  });

  it('ignores repeated timestamps', () => {
    const f = new OneEuroFilter();
    f.filter(1, 0);
    expect(f.filter(5, 0)).toBe(1);
  });
});

describe('LandmarkFilter', () => {
  it('filters 21 points and resets', () => {
    const lf = new LandmarkFilter({ minCutoff: 1, beta: 0, dCutoff: 1 });
    const pts = Array.from({ length: 21 }, (_, i) => ({ x: i / 21, y: 0.5, z: 0 }));
    const a = lf.filter(pts, 0);
    expect(a).toHaveLength(21);
    expect(a[3]).toEqual(pts[3]);
    const moved = pts.map((p) => ({ ...p, x: p.x + 0.1 }));
    const b = lf.filter(moved, 1 / 30);
    expect(b[3].x).toBeGreaterThan(pts[3].x);
    expect(b[3].x).toBeLessThan(moved[3].x);
    lf.reset();
    expect(lf.filter(moved, 2)[3]).toEqual(moved[3]);
  });
});
