// Maps stable gestures to actions in the 3D scene.
//   pinch       -> grab and move (or select a menu item if the cursor is on one)
//   swipe L / R -> rotate 90 degrees
//   spread      -> zoom in while held
//   fist        -> zoom out while held
//   open palm   -> release; held for 1.5 s resets the object
// Two hands:
//   pinch with one hand (hold) + move the other hand -> free 360° rotation about an axis
import { ACTIONS } from './config.js';
import { LM } from './features.js';
import { palmCentre } from './hands.js';
import { handRoll, RotateSession } from './rotation.js';

/** Cursor on the stage (0..1) from filtered landmarks: midpoint of thumb and index tips, mirrored. */
export function cursorFromLandmarks(lms, gain = 1.5) {
  const x = 1 - (lms[LM.THUMB_TIP].x + lms[LM.INDEX_TIP].x) / 2;
  const y = (lms[LM.THUMB_TIP].y + lms[LM.INDEX_TIP].y) / 2;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  return { x: clamp(0.5 + (x - 0.5) * gain), y: clamp(0.5 + (y - 0.5) * gain) };
}

export class ActionController {
  constructor(scene, menu) {
    this.scene = scene;
    this.menu = menu;
    this.enabled = true;
    this.grabbing = false;
    this.offset = null;
    this.resetDone = false;
    this.cursor = null;
    // two-hand rotation
    this.twoHand = true;
    this.rotateMode = 'axis'; // or 'free'
    this.rotateAxes = ['x', 'y', 'z']; // the study allows only ['y']
    this.snap = 0; // degrees, 0 = off
    this.degPerWidth = undefined; // undefined = ROTATE.degPerWidth from config.js
    this.session = null;
    this.anchor = null; // 'left' | 'right': the holding hand
    this.rotateText = '';
  }

  /**
   * Two-hand rotation. Returns the action name while rotating, or null when not rotating.
   * @param {import('./hands.js').HandTracker} hands
   */
  updateTwoHand(hands, aspect) {
    const L = hands?.slots.left;
    const R = hands?.slots.right;
    const both = L?.present && R?.present;
    if (!this.twoHand || !both) return this.endRotate();

    // keep the same holding hand while it still pinches; otherwise pick the hand that pinches
    if (!(this.anchor && hands.slots[this.anchor].pinching)) {
      const pinching = [L, R].filter((s) => s.pinching);
      if (pinching.length === 0) return this.endRotate();
      this.endRotate();
      this.anchor = pinching[0].side;
    }
    const turner = hands.slots[this.anchor === 'left' ? 'right' : 'left'];
    if (!this.session) {
      if (this.grabbing) this.release();
      this.scene.setGrab(true);
      this.session = new RotateSession(this.scene.goal.quat, {
        mode: this.rotateMode,
        axes: this.rotateAxes,
        snap: this.snap,
        aspect,
        ...(this.degPerWidth ? { degPerWidth: this.degPerWidth } : {}),
      });
    }
    const c = palmCentre(turner.lms);
    this.scene.setRotation(this.session.update({ x: c.x, y: c.y, roll: handRoll(turner.lms, aspect) }));
    this.scene.showAxis(this.rotateMode === 'axis' ? this.session.axis : null);
    this.rotateText = this.session.describe();
    return this.session.axis ? `rotate_${this.session.axis}` : 'rotate_hold';
  }

  endRotate() {
    if (this.session) {
      this.session = null;
      this.quietUntil = performance.now() + 500; // the turning hand may still be moving: no swipe right after
      this.scene.setGrab(false);
      this.scene.showAxis(null);
    }
    this.anchor = null;
    this.rotateText = '';
    return null;
  }

  /**
   * @param {object} a
   * @param {Array|null} a.lms filtered landmarks (or null when no hand)
   * @param {{state:string,event:string|null,changed:boolean}} a.sm state machine output
   * @param {number} a.dt seconds since the previous frame
   * @param {number} a.heldMs how long the current state has been held
   * @returns {string} the action taken (for the log and the HUD)
   */
  update({ lms, sm, dt, heldMs, hands = null, aspect = 4 / 3 }) {
    this.cursor = lms ? cursorFromLandmarks(lms) : null;
    this.menu?.hover(this.cursor);
    if (!this.enabled) {
      if (this.grabbing) this.release();
      this.endRotate();
      return 'disabled';
    }
    const rot = this.updateTwoHand(hands, aspect);
    if (rot) return rot; // one-hand gestures pause while the object is being turned
    let action = 'idle';

    if (sm.changed) {
      if (this.grabbing && sm.state !== 'pinch') this.release();
      if (sm.state === 'pinch' && this.cursor) {
        const item = this.menu?.hit(this.cursor);
        if (item) {
          this.menu.select(item);
          action = `select_${item}`;
        } else {
          const w = this.scene.screenToWorld(this.cursor.x, this.cursor.y);
          this.offset = this.scene.goal.pos.clone().sub(w);
          this.grabbing = true;
          this.scene.setGrab(true);
          action = 'grab';
        }
      }
      if (sm.state !== 'open_palm') this.resetDone = false;
    }

    if (this.grabbing && sm.state === 'pinch' && this.cursor) {
      const w = this.scene.screenToWorld(this.cursor.x, this.cursor.y);
      this.scene.moveTo(w.add(this.offset));
      action = 'move';
    }

    const quiet = performance.now() < (this.quietUntil ?? 0);
    if (quiet) {
      // ignore swipes just after a two-hand rotation
    } else if (sm.event === 'swipe_left') {
      this.scene.rotateBy(-Math.PI / 2);
      action = 'rotate_left';
    } else if (sm.event === 'swipe_right') {
      this.scene.rotateBy(Math.PI / 2);
      action = 'rotate_right';
    }

    if (sm.state === 'spread') {
      this.scene.zoomBy(Math.exp(ACTIONS.zoomRate * dt), ACTIONS.minScale, ACTIONS.maxScale);
      action = 'zoom_in';
    } else if (sm.state === 'fist') {
      this.scene.zoomBy(Math.exp(-ACTIONS.zoomRate * dt), ACTIONS.minScale, ACTIONS.maxScale);
      action = 'zoom_out';
    } else if (sm.state === 'open_palm') {
      action = 'release';
      if (!this.resetDone && heldMs >= ACTIONS.resetHoldMs) {
        this.scene.resetPose();
        this.resetDone = true;
        action = 'reset';
      }
    }
    return action;
  }

  release() {
    this.grabbing = false;
    this.offset = null;
    this.scene.setGrab(false);
  }
}
