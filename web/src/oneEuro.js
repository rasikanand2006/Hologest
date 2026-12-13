// 1€ filter: a low-pass filter whose cutoff rises with speed.
// G. Casiez, N. Roussel, D. Vogel, "1 € filter", CHI 2012 (paper [20] in our survey).
// Slow hand -> low cutoff -> less jitter. Fast hand -> high cutoff -> less lag.

function smoothingFactor(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export class OneEuroFilter {
  constructor({ minCutoff = 1.0, beta = 0.0, dCutoff = 1.0 } = {}) {
    this.setParams({ minCutoff, beta, dCutoff });
    this.reset();
  }

  setParams({ minCutoff, beta, dCutoff }) {
    if (minCutoff !== undefined) this.minCutoff = minCutoff;
    if (beta !== undefined) this.beta = beta;
    if (dCutoff !== undefined) this.dCutoff = dCutoff;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }

  /** @param {number} x raw value  @param {number} t time in seconds */
  filter(x, t) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.tPrev = t;
      return x;
    }
    const dt = t - this.tPrev;
    if (dt <= 0) return this.xPrev;
    const dx = (x - this.xPrev) / dt;
    const aD = smoothingFactor(this.dCutoff, dt);
    const dxHat = this.dxPrev + aD * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = smoothingFactor(cutoff, dt);
    const xHat = this.xPrev + a * (x - this.xPrev);
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = t;
    return xHat;
  }
}

/** One 1€ filter per coordinate of the 21 hand landmarks (63 filters). */
export class LandmarkFilter {
  constructor(params) {
    this.params = { ...params };
    this.filters = Array.from({ length: 63 }, () => new OneEuroFilter(this.params));
  }

  setParams(params) {
    Object.assign(this.params, params);
    for (const f of this.filters) f.setParams(params);
  }

  reset() {
    for (const f of this.filters) f.reset();
  }

  /** @param {{x:number,y:number,z:number}[]} landmarks  @param {number} t seconds */
  filter(landmarks, t) {
    return landmarks.map((p, i) => ({
      x: this.filters[i * 3].filter(p.x, t),
      y: this.filters[i * 3 + 1].filter(p.y, t),
      z: this.filters[i * 3 + 2].filter(p.z, t),
    }));
  }
}
