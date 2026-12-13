import { Euler, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { angleDelta, handRoll, RotateSession, snapDeg } from '../src/rotation.js';
import { synthHand } from './synthHand.js';

const DEG = Math.PI / 180;
const opts = { degPerWidth: 720, lockDist: 0.03, lockRollDeg: 20, rollGain: 2, aspect: 1 };

/** Angle (degrees) by which q turns the vector v about axis a. */
function turned(q, axis) {
  const v = axis === 'y' ? new Vector3(0, 0, 1) : axis === 'x' ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const w = v.clone().applyQuaternion(q);
  if (axis === 'y') return Math.atan2(w.x, w.z) / DEG;
  if (axis === 'x') return Math.atan2(w.z, w.y) / DEG;
  return Math.atan2(w.y, w.x) / DEG;
}

describe('angle helpers', () => {
  it('angleDelta takes the short way across ±180°', () => {
    expect(angleDelta(170 * DEG, -170 * DEG) / DEG).toBeCloseTo(20, 9);
    expect(angleDelta(-170 * DEG, 170 * DEG) / DEG).toBeCloseTo(-20, 9);
    expect(angleDelta(0, Math.PI) / DEG).toBeCloseTo(180, 9);
  });

  it('snapDeg rounds to the step, or leaves the angle when off', () => {
    expect(snapDeg(37, 15)).toBe(30);
    expect(snapDeg(38, 15)).toBe(45);
    expect(snapDeg(37.4, 0)).toBe(37.4);
  });

  it('handRoll follows a twist of the hand in the image', () => {
    const h = synthHand({});
    const r0 = handRoll(h, 1);
    // turn the whole hand 30° about the wrist in the image plane
    const w = h[0];
    const a = 30 * DEG;
    const rot = h.map((p) => ({
      x: w.x + (p.x - w.x) * Math.cos(a) - (p.y - w.y) * Math.sin(a),
      y: w.y + (p.x - w.x) * Math.sin(a) + (p.y - w.y) * Math.cos(a),
      z: p.z,
    }));
    // the preview is mirrored, so a turn in the raw image is the opposite turn as the user sees it
    expect(angleDelta(r0, handRoll(rot, 1)) / DEG).toBeCloseTo(-30, 6);
  });
});

describe('RotateSession (axis lock)', () => {
  it('does nothing until the hand has moved far enough to choose an axis', () => {
    const s = new RotateSession(new Quaternion(), opts);
    s.update({ x: 0.5, y: 0.5, roll: 0 });
    const q = s.update({ x: 0.51, y: 0.5, roll: 0 });
    expect(s.axis).toBe(null);
    expect(q.angleTo(new Quaternion())).toBeCloseTo(0, 9);
  });

  it('sideways movement turns about Y; half the width is 360°', () => {
    const s = new RotateSession(new Quaternion(), opts);
    s.update({ x: 0.25, y: 0.5, roll: 0 });
    s.update({ x: 0.3, y: 0.51, roll: 0 });
    expect(s.axis).toBe('y');
    s.update({ x: 0.375, y: 0.52, roll: 0 }); // 0.125 width -> 90°
    expect(s.angles.y).toBeCloseTo(90, 6);
    expect(s.angles.x).toBe(0); // locked: the small vertical drift is ignored
    expect(turned(s.quaternion(), 'y')).toBeCloseTo(90, 6);
    s.update({ x: 0.75, y: 0.5, roll: 0 }); // half the width
    expect(s.angles.y).toBeCloseTo(360, 6);
    expect(s.describe()).toBe('Y-axis 360°');
  });

  it('keeps counting past 360° (no wrap-around of the angle)', () => {
    const s = new RotateSession(new Quaternion(), { ...opts, degPerWidth: 1440 });
    s.update({ x: 0.1, y: 0.5 });
    s.update({ x: 0.4, y: 0.5 });
    expect(s.angles.y).toBeCloseTo(432, 6);
  });

  it('up/down tilts about X, and the axis stays locked after it is chosen', () => {
    const s = new RotateSession(new Quaternion(), opts);
    s.update({ x: 0.5, y: 0.4 });
    s.update({ x: 0.5, y: 0.45 });
    expect(s.axis).toBe('x');
    s.update({ x: 0.7, y: 0.4625 }); // big sideways move later is ignored
    expect(s.angles.x).toBeCloseTo(45, 6);
    expect(s.angles.y).toBe(0);
    expect(turned(s.quaternion(), 'x')).toBeCloseTo(45, 6);
  });

  it('a wrist twist turns about Z, also across the ±180° jump', () => {
    const s = new RotateSession(new Quaternion(), opts);
    s.update({ x: 0.5, y: 0.5, roll: 170 * DEG });
    s.update({ x: 0.5, y: 0.5, roll: -160 * DEG }); // +30° twist, across the jump
    expect(s.axis).toBe('z');
    expect(s.angles.z).toBeCloseTo(-60, 6); // clockwise in the image -> clockwise for the user (rollGain 2)
  });

  it('only allows the axes it is given (the study allows only Y)', () => {
    const s = new RotateSession(new Quaternion(), { ...opts, axes: ['y'] });
    s.update({ x: 0.5, y: 0.3 });
    s.update({ x: 0.51, y: 0.5 });
    s.update({ x: 0.55, y: 0.5 });
    expect(s.axis).toBe('y');
  });

  it('snaps the angle when snapping is on', () => {
    const s = new RotateSession(new Quaternion(), { ...opts, snap: 15 });
    s.update({ x: 0.5, y: 0.5 });
    s.update({ x: 0.5 + 37 / 720, y: 0.5 });
    expect(s.angles.y).toBe(30);
  });

  it('continues from where the last grab ended (ratchet)', () => {
    let q = new Quaternion();
    for (let i = 0; i < 3; i++) {
      const s = new RotateSession(q, opts);
      s.update({ x: 0.3, y: 0.5 });
      q = s.update({ x: 0.425, y: 0.5 }); // +90° each grab
    }
    expect(turned(q, 'y')).toBeCloseTo(-90, 6); // 270° == -90°
  });

  it('turns about the fixed scene axes, whatever the object rotation already is', () => {
    const start = new Quaternion().setFromEuler(new Euler(0.4, 0.9, -0.3));
    const s = new RotateSession(start, opts);
    s.update({ x: 0.3, y: 0.5 });
    const q = s.update({ x: 0.425, y: 0.5 });
    const delta = q.clone().multiply(start.clone().invert()); // q = delta * start
    expect(turned(delta, 'y')).toBeCloseTo(90, 6);
  });
});

describe('RotateSession (free)', () => {
  it('uses all three movements at once', () => {
    const s = new RotateSession(new Quaternion(), { ...opts, mode: 'free' });
    s.update({ x: 0.5, y: 0.5, roll: 0 });
    s.update({ x: 0.5 + 10 / 720, y: 0.5 + 20 / 720, roll: -5 * DEG });
    expect(s.angles.y).toBeCloseTo(10, 6);
    expect(s.angles.x).toBeCloseTo(20, 6);
    expect(s.angles.z).toBeCloseTo(10, 6);
  });
});
