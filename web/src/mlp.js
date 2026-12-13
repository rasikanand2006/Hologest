// Small multilayer perceptron, trained offline in Python (analysis/train.py) and run here.
// Weights file: { classes, mean, scale, layers: [{ W: [nIn][nOut], b: [nOut] }] }
// Hidden layers use ReLU, the output uses softmax (same as scikit-learn MLPClassifier).

export class MLPClassifier {
  constructor(model) {
    this.classes = model.classes;
    this.mean = Float64Array.from(model.mean);
    this.scale = Float64Array.from(model.scale);
    this.layers = model.layers.map(({ W, b }) => ({
      nIn: W.length,
      nOut: b.length,
      W: Float64Array.from(W.flat()),
      b: Float64Array.from(b),
    }));
    this.meta = model.meta ?? {};
  }

  /** @returns {{label:string, prob:number, probs:Float64Array}} */
  predict(x) {
    let a = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) a[i] = (x[i] - this.mean[i]) / (this.scale[i] || 1);
    this.layers.forEach((L, li) => {
      const out = new Float64Array(L.nOut);
      for (let j = 0; j < L.nOut; j++) out[j] = L.b[j];
      for (let i = 0; i < L.nIn; i++) {
        const ai = a[i];
        if (ai === 0) continue;
        const row = i * L.nOut;
        for (let j = 0; j < L.nOut; j++) out[j] += ai * L.W[row + j];
      }
      if (li < this.layers.length - 1) for (let j = 0; j < L.nOut; j++) out[j] = Math.max(0, out[j]);
      a = out;
    });
    let m = -Infinity;
    for (const v of a) m = Math.max(m, v);
    let sum = 0;
    for (let j = 0; j < a.length; j++) sum += a[j] = Math.exp(a[j] - m);
    let best = 0;
    for (let j = 0; j < a.length; j++) {
      a[j] /= sum;
      if (a[j] > a[best]) best = j;
    }
    return { label: this.classes[best], prob: a[best], probs: a };
  }
}

export async function loadMLP(url = `${import.meta.env.BASE_URL}models/gesture_mlp.json`) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return new MLPClassifier(await res.json());
  } catch {
    return null;
  }
}
