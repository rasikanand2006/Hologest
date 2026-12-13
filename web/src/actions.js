// Maps stable gestures to actions in the 3D scene.
//   pinch       -> grab and move (or select a menu item if the cursor is on one)
//   swipe L / R -> rotate 90 degrees
//   spread      -> zoom in while held
//   fist        -> zoom out while held
//   open palm   -> release; held for 1.5 s resets the object
import { ACTIONS } from './config.js';
import { LM } from './features.js';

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
  }

  /**
   * @param {object} a
   * @param {Array|null} a.lms filtered landmarks (or null when no hand)
   * @param {{state:string,event:string|null,changed:boolean}} a.sm state machine output
   * @param {number} a.dt seconds since the previous frame
   * @param {number} a.heldMs how long the current state has been held
   * @returns {string} the action taken (for the log and the HUD)
   */
  update({ lms, sm, dt, heldMs }) {
    this.cursor = lms ? cursorFromLandmarks(lms) : null;
    this.menu?.hover(this.cursor);
    if (!this.enabled) {
      if (this.grabbing) this.release();
      return 'disabled';
    }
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

    if (sm.event === 'swipe_left') {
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
