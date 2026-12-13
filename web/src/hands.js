// Keeps track of up to two hands: each hand gets a fixed slot ('left' or 'right', as the user sees
// them), its own 1€ filter, its own feature history and its own steady pinch check.
// Pure logic (no DOM), so it is unit-tested in tests/hands.test.js.
import { HISTORY_LENGTH, ROTATE } from './config.js';
import { computeFeatures, LM, toHandSpace } from './features.js';
import { LandmarkFilter } from './oneEuro.js';
import { classifyRules } from './rules.js';

/**
 * MediaPipe labels handedness as if the image were mirrored (selfie view). Our video is not
 * mirrored, so its 'Left' is the user's right hand.
 */
export function userSide(label) {
  if (label === 'Left') return 'right';
  if (label === 'Right') return 'left';
  return null;
}

/** Centre of the palm in mirrored image coordinates (x to the user's right, y down), 0..1. */
export function palmCentre(lms) {
  const ids = [LM.WRIST, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.PINKY_MCP];
  let x = 0;
  let y = 0;
  for (const i of ids) {
    x += 1 - lms[i].x;
    y += lms[i].y;
  }
  return { x: x / ids.length, y: y / ids.length };
}

class HandSlot {
  constructor(side, params) {
    this.side = side;
    this.filter = new LandmarkFilter(params);
    this.reset();
  }

  reset() {
    this.filter.reset();
    this.present = false;
    this.raw = null;
    this.lms = null;
    this.label = '';
    this.history = [];
    this.feats = null;
    this.pinchCount = 0;
    this.missCount = 0;
    this.pinching = false;
  }
}

export class HandTracker {
  constructor(params, opts = {}) {
    this.params = { ...params };
    this.opts = { ...ROTATE, ...opts };
    this.slots = { left: new HandSlot('left', this.params), right: new HandSlot('right', this.params) };
  }

  setParams(p) {
    Object.assign(this.params, p);
    for (const s of this.list()) s.filter.setParams(p);
  }

  reset() {
    for (const s of this.list()) s.reset();
  }

  list() {
    return [this.slots.left, this.slots.right];
  }

  present() {
    return this.list().filter((s) => s.present);
  }

  /**
   * Put each detected hand in a slot. Two hands with different labels go by label. Otherwise each
   * hand goes to the slot whose last wrist position is nearest, so a wrong label for one frame
   * does not make the hands swap.
   * @param {{raw:object[], label:string}[]} dets
   */
  assign(dets) {
    const out = { left: null, right: null };
    if (dets.length === 2 && userSide(dets[0].label) && userSide(dets[1].label) && userSide(dets[0].label) !== userSide(dets[1].label)) {
      for (const d of dets) out[userSide(d.label)] = d;
      return out;
    }
    if (dets.length === 2) {
      // same or missing labels: the hand further to the user's right goes in the right slot
      const [a, b] = dets;
      const right = palmCentre(a.raw).x >= palmCentre(b.raw).x ? a : b;
      out.right = right;
      out.left = right === a ? b : a;
      return out;
    }
    if (dets.length === 1) {
      const d = dets[0];
      const c = palmCentre(d.raw);
      const near = (s) => (s.present && s.raw ? Math.hypot(palmCentre(s.raw).x - c.x, palmCentre(s.raw).y - c.y) : Infinity);
      const dl = near(this.slots.left);
      const dr = near(this.slots.right);
      let side;
      if (dl !== Infinity || dr !== Infinity) side = dl <= dr ? 'left' : 'right'; // keep following the same hand
      else side = userSide(d.label) ?? (c.x >= 0.5 ? 'right' : 'left');
      out[side] = d;
    }
    return out;
  }

  /** Step 1: assign and filter. t in seconds. */
  track(dets, t, filterOn = true) {
    const a = this.assign(dets.slice(0, 2));
    for (const side of ['left', 'right']) {
      const s = this.slots[side];
      const d = a[side];
      if (!d) {
        if (s.present) s.reset();
        continue;
      }
      s.present = true;
      s.raw = d.raw;
      s.label = d.label;
      s.lms = filterOn ? s.filter.filter(d.raw, t) : d.raw;
    }
  }

  /** Step 2: features and the steady pinch check for every present hand. */
  features(t, aspect) {
    for (const s of this.present()) {
      s.history.push({ t, p: toHandSpace(s.lms, aspect) });
      if (s.history.length > HISTORY_LENGTH) s.history.shift();
      s.feats = computeFeatures(s.history);
      const pinch = classifyRules(s.feats) === 'pinch';
      if (pinch) {
        s.pinchCount++;
        s.missCount = 0;
        if (s.pinchCount >= this.opts.pinchEnter) s.pinching = true;
      } else {
        s.pinchCount = 0;
        if (s.pinching && ++s.missCount >= this.opts.pinchExit) {
          s.pinching = false;
          s.missCount = 0;
        }
      }
    }
  }

  /** The hand that drives the one-hand gestures: the preferred one when both are visible. */
  main(preferred = 'right') {
    const p = this.present();
    if (p.length === 0) return null;
    if (p.length === 1) return p[0];
    return this.slots[preferred] ?? p[0];
  }
}
