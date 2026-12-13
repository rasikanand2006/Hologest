// Turns noisy per-frame labels into stable gestures.
// Hold gestures (pinch, spread, fist, open palm) must be seen for `enterFrames` frames in a row
// to start and must be missing for `exitFrames` frames to end (hysteresis).
// Swipes fire one event and then wait `swipeCooldownMs` before the next.
import { HOLD_GESTURES, STATE_MACHINE, SWIPE_GESTURES } from './config.js';

export class GestureStateMachine {
  constructor(opts = {}) {
    this.opts = { ...STATE_MACHINE, ...opts };
    this.reset();
  }

  reset() {
    this.state = 'none';
    this.candidate = 'none';
    this.count = 0;
    this.miss = 0;
    this.lastSwipeMs = -Infinity;
    this.since = 0;
  }

  /**
   * @param {string} label per-frame label ('none' if no hand or unknown)
   * @param {number} tMs time in milliseconds
   * @returns {{state:string, event:string|null, changed:boolean}}
   */
  update(label, tMs) {
    const o = this.opts;
    if (label === this.candidate) this.count++;
    else {
      this.candidate = label;
      this.count = 1;
    }

    let event = null;
    const prev = this.state;

    if (SWIPE_GESTURES.includes(label)) {
      if (this.state !== 'pinch' && this.count >= o.swipeFrames && tMs - this.lastSwipeMs >= o.swipeCooldownMs) {
        event = label;
        this.lastSwipeMs = tMs;
      }
    }

    if (label === this.state) {
      this.miss = 0;
    } else if (this.state !== 'none') {
      this.miss++;
      if (this.miss >= o.exitFrames) {
        this.state = 'none';
        this.miss = 0;
      }
    }

    const inCooldown = tMs - this.lastSwipeMs < o.swipeCooldownMs;
    // A new hold gesture can only start once the old one has ended.
    if (
      this.state === 'none' &&
      HOLD_GESTURES.includes(label) &&
      this.count >= o.enterFrames &&
      !(inCooldown && label !== 'pinch')
    ) {
      this.state = label;
      this.miss = 0;
    }

    const changed = prev !== this.state;
    if (changed) this.since = tMs;
    return { state: this.state, event, changed };
  }

  /** How long the current state has been held, in ms. */
  heldFor(tMs) {
    return this.state === 'none' ? 0 : tMs - this.since;
  }
}
