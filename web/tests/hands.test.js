import { Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { ActionController } from '../src/actions.js';
import { FILTER_DEFAULTS } from '../src/config.js';
import { HandTracker, palmCentre, userSide } from '../src/hands.js';
import { synthHand } from './synthHand.js';

// In the raw (not mirrored) image the user's right hand is on the LEFT (small x).
const rightHand = (o = {}) => synthHand({ ...o, dx: (o.dx ?? 0) - 0.25 });
const leftHand = (o = {}) => synthHand({ ...o, dx: (o.dx ?? 0) + 0.25 });

function step(tr, dets, t) {
  tr.track(dets, t, true);
  tr.features(t, 4 / 3);
}

describe('HandTracker', () => {
  it('maps MediaPipe labels to the user’s side (the video is not mirrored)', () => {
    expect(userSide('Left')).toBe('right');
    expect(userSide('Right')).toBe('left');
    expect(userSide('')).toBe(null);
  });

  it('puts two hands in slots by label', () => {
    const tr = new HandTracker(FILTER_DEFAULTS);
    step(tr, [{ raw: leftHand(), label: 'Right' }, { raw: rightHand(), label: 'Left' }], 0);
    expect(palmCentre(tr.slots.right.lms).x).toBeGreaterThan(palmCentre(tr.slots.left.lms).x);
    expect(tr.present()).toHaveLength(2);
  });

  it('without usable labels, the hand on the user’s right goes in the right slot', () => {
    const tr = new HandTracker(FILTER_DEFAULTS);
    step(tr, [{ raw: leftHand(), label: '' }, { raw: rightHand(), label: '' }], 0);
    expect(palmCentre(tr.slots.right.raw).x).toBeGreaterThan(0.5);
  });

  it('keeps following one hand even if its label flips for a frame', () => {
    const tr = new HandTracker(FILTER_DEFAULTS);
    step(tr, [{ raw: rightHand(), label: 'Left' }], 0);
    expect(tr.slots.right.present).toBe(true);
    step(tr, [{ raw: rightHand({ dx: 0.01 }), label: 'Right' }], 1 / 30); // wrong label
    expect(tr.slots.right.present).toBe(true);
    expect(tr.slots.left.present).toBe(false);
  });

  it('a pinch counts as holding only after 3 frames, and lets go after 4 without', () => {
    const tr = new HandTracker(FILTER_DEFAULTS);
    let t = 0;
    const f = (pinch) => step(tr, [{ raw: rightHand({ pinch }), label: 'Left' }], (t += 1 / 30));
    f(true);
    f(true);
    expect(tr.slots.right.pinching).toBe(false);
    f(true);
    expect(tr.slots.right.pinching).toBe(true);
    for (let i = 0; i < 3; i++) f(false);
    expect(tr.slots.right.pinching).toBe(true);
    for (let i = 0; i < 8; i++) f(false); // the 1€ filter needs a few frames to open the fingers
    expect(tr.slots.right.pinching).toBe(false);
  });

  it('main hand: the only hand, or the preferred one when both are visible', () => {
    const tr = new HandTracker(FILTER_DEFAULTS);
    step(tr, [{ raw: leftHand(), label: 'Right' }], 0);
    expect(tr.main('right').side).toBe('left');
    step(tr, [{ raw: leftHand(), label: 'Right' }, { raw: rightHand(), label: 'Left' }], 1 / 30);
    expect(tr.main('right').side).toBe('right');
    expect(tr.main('left').side).toBe('left');
    step(tr, [], 2 / 30);
    expect(tr.main('right')).toBe(null);
  });
});

describe('two-hand rotation in the ActionController', () => {
  function fakeScene() {
    return {
      goal: { quat: new Quaternion() },
      grab: false,
      axis: null,
      setGrab(v) {
        this.grab = v;
      },
      setRotation(q) {
        this.goal.quat.copy(q);
      },
      showAxis(a) {
        this.axis = a;
      },
    };
  }
  const sm = { state: 'none', event: null, changed: false };

  function run(frames) {
    const scene = fakeScene();
    const c = new ActionController(scene, null);
    const tr = new HandTracker(FILTER_DEFAULTS);
    let t = 0;
    const actions = [];
    for (const dets of frames) {
      t += 1 / 30;
      step(tr, dets, t);
      actions.push(c.update({ lms: null, sm, dt: 1 / 30, heldMs: 0, hands: tr, aspect: 4 / 3 }));
    }
    return { scene, c, actions };
  }

  it('left hand holds (pinch), right hand moves sideways -> turns about Y', () => {
    const frames = [];
    for (let i = 0; i < 40; i++) {
      // right hand moves to the user's right = smaller raw x
      frames.push([{ raw: leftHand({ pinch: true }), label: 'Right' }, { raw: rightHand({ dx: -0.004 * i }), label: 'Left' }]);
    }
    const { scene, c, actions } = run(frames);
    expect(c.anchor).toBe('left');
    expect(c.session.axis).toBe('y');
    expect(actions.at(-1)).toBe('rotate_y');
    expect(scene.axis).toBe('y');
    expect(scene.grab).toBe(true);
    expect(c.session.angles.y).toBeGreaterThan(30); // moved right -> positive turn
  });

  it('nothing happens with two open hands, and the session ends when the pinch ends', () => {
    const open = [{ raw: leftHand(), label: 'Right' }, { raw: rightHand(), label: 'Left' }];
    const { c, actions } = run([open, open, open, open]);
    expect(c.session).toBe(null);
    expect(actions.every((a) => !a.startsWith('rotate'))).toBe(true);

    const frames = [];
    for (let i = 0; i < 10; i++) frames.push([{ raw: leftHand({ pinch: true }), label: 'Right' }, { raw: rightHand(), label: 'Left' }]);
    for (let i = 0; i < 15; i++) frames.push(open);
    const r = run(frames);
    expect(r.c.session).toBe(null);
    expect(r.scene.grab).toBe(false);
  });

  it('can be switched off', () => {
    const scene = fakeScene();
    const c = new ActionController(scene, null);
    c.twoHand = false;
    const tr = new HandTracker(FILTER_DEFAULTS);
    for (let i = 0; i < 10; i++) {
      step(tr, [{ raw: leftHand({ pinch: true }), label: 'Right' }, { raw: rightHand({ dx: -0.01 * i }), label: 'Left' }], i / 30);
      c.updateTwoHand(tr, 4 / 3);
    }
    expect(c.session).toBe(null);
  });
});
