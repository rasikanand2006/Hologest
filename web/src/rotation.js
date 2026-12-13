// Free 360° rotation. A "session" starts when the user holds the object (pinch with one hand, or
// mouse button down) and ends when they let go. The angle comes from how far the turning hand has
// moved since the session started (not summed frame by frame, so it does not drift):
//   left / right  -> around the vertical axis (Y)
//   up / down     -> around the horizontal axis (X)
//   wrist twist   -> around the depth axis (Z)
// In 'axis' mode the first clear direction of movement picks one axis, which stays fixed until the
// user lets go. Letting go and grabbing again continues from the current angle (ratchet), so the
// object can be turned as far as the user likes. Pure logic: tested in tests/rotation.test.js.
import { Quaternion, Vector3 } from 'three';
import { ROTATE } from './config.js';
import { LM } from './features.js';

export const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
const DEG = Math.PI / 180;

/** Angle of the knuckle line (index base -> little-finger base) in the mirrored view, radians. */
export function handRoll(lms, aspect = 4 / 3) {
  const a = lms[LM.INDEX_MCP];
  const b = lms[LM.PINKY_MCP];
  // mirror x and scale it so both directions use the same units
  return Math.atan2(b.y - a.y, ((1 - b.x) - (1 - a.x)) * aspect);
}

/** Smallest signed difference cur - prev, in (-π, π]. */
export function angleDelta(prev, cur) {
  let d = (cur - prev) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

export function snapDeg(deg, step) {
  return step > 0 ? Math.round(deg / step) * step : deg;
}

export class RotateSession {
  /**
   * @param {Quaternion} startQuat object rotation when the user grabbed it
   * @param {object} o
   * @param {'axis'|'free'} o.mode
   * @param {string[]} o.axes axes the user may turn around (the study allows only ['y'])
   * @param {number} o.snap snap step in degrees (0 = off)
   * @param {number} o.aspect camera width / height
   */
  constructor(startQuat, { mode = 'axis', axes = ['x', 'y', 'z'], snap = 0, aspect = 4 / 3, ...rest } = {}) {
    this.q0 = startQuat.clone();
    this.o = { ...ROTATE, ...rest, mode, axes, snap, aspect };
    this.start = null;
    this.axis = null; // chosen axis in 'axis' mode
    this.angles = { x: 0, y: 0, z: 0 }; // degrees in this session
  }

  /**
   * @param {{x:number, y:number, roll?:number}} pt turning-hand position (mirrored, 0..1) and wrist roll (rad)
   * @returns {Quaternion} the new object rotation
   */
  update(pt) {
    const o = this.o;
    if (!this.start) {
      this.start = { x: pt.x, y: pt.y };
      this.roll = 0;
      this.lastRoll = pt.roll ?? 0;
      return this.q0.clone();
    }
    if (pt.roll !== undefined) {
      this.roll += angleDelta(this.lastRoll, pt.roll);
      this.lastRoll = pt.roll;
    }
    const dx = pt.x - this.start.x;
    const dy = (pt.y - this.start.y) / o.aspect; // same units as dx (camera widths)
    const amounts = {
      y: dx * o.degPerWidth,
      x: dy * o.degPerWidth,
      z: (-this.roll / DEG) * o.rollGain, // clockwise twist -> clockwise turn as the user sees it
    };

    if (o.mode === 'axis') {
      if (!this.axis) {
        const score = {
          y: Math.abs(dx) / o.lockDist,
          x: Math.abs(dy) / o.lockDist,
          z: Math.abs(this.roll / DEG) / o.lockRollDeg,
        };
        const best = o.axes.reduce((b, a) => (score[a] > score[b] ? a : b), o.axes[0]);
        if (score[best] >= 1) this.axis = best;
      }
      this.angles = { x: 0, y: 0, z: 0 };
      if (this.axis) this.angles[this.axis] = snapDeg(amounts[this.axis], o.snap);
    } else {
      for (const a of ['x', 'y', 'z']) this.angles[a] = o.axes.includes(a) ? snapDeg(amounts[a], o.snap) : 0;
    }
    return this.quaternion();
  }

  /** Rotations are about the fixed scene axes (as seen by the user), applied on top of q0. */
  quaternion() {
    const q = this.q0.clone();
    for (const a of ['y', 'x', 'z']) {
      if (this.angles[a]) q.premultiply(new Quaternion().setFromAxisAngle(AXES[a], this.angles[a] * DEG));
    }
    return q;
  }

  /** Text for the display, e.g. 'Y-axis 137°'. */
  describe() {
    if (this.o.mode === 'axis') return this.axis ? `${this.axis.toUpperCase()}-axis ${this.angles[this.axis].toFixed(0)}°` : 'choose an axis…';
    return ['x', 'y', 'z'].map((a) => `${a.toUpperCase()} ${this.angles[a].toFixed(0)}°`).join('  ');
  }
}
