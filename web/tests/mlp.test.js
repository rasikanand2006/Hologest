import { describe, expect, it } from 'vitest';
import { MLPClassifier } from '../src/mlp.js';
import { susScore } from '../src/modes/study.js';

describe('MLPClassifier', () => {
  // 2 inputs -> 2 hidden (ReLU) -> 2 classes, weights chosen by hand
  const model = {
    classes: ['a', 'b'],
    mean: [1, 1],
    scale: [2, 2],
    layers: [
      { W: [[1, -1], [0, 1]], b: [0, 0] },
      { W: [[2, 0], [0, 2]], b: [0, 0.5] },
    ],
  };
  const mlp = new MLPClassifier(model);

  it('standardises, applies ReLU and softmax', () => {
    // x = [5, 1] -> z = [2, 0] -> hidden = [2, max(0,-2)=0] -> out = [4, 0.5]
    const r = mlp.predict([5, 1]);
    expect(r.label).toBe('a');
    const e = Math.exp(4 - 4);
    const f = Math.exp(0.5 - 4);
    expect(r.prob).toBeCloseTo(e / (e + f), 10);
    expect(r.probs[0] + r.probs[1]).toBeCloseTo(1, 12);
  });

  it('picks the other class when the input changes', () => {
    // x = [1, 5] -> z = [0, 2] -> hidden = [0, 2] -> out = [0, 4.5]
    expect(mlp.predict([1, 5]).label).toBe('b');
  });
});

describe('SUS score', () => {
  it('best possible answers give 100', () => expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100));
  it('worst possible answers give 0', () => expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0));
  it('all neutral gives 50', () => expect(susScore(Array(10).fill(3))).toBe(50));
});
