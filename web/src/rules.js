// Rule-based gesture classifier. This is the baseline for objective O1:
// fixed geometric thresholds, no training.
import { RULES } from './config.js';

/** @returns {string} one of the six gesture names, or 'none' */
export function classifyRules(f, r = RULES) {
  const fingers = f.ext[1] + f.ext[2] + f.ext[3] + f.ext[4];

  // Pinch first: when the user drags the object the hand moves fast, and that must not look like a swipe.
  if (f.pinch < r.pinchDist && f.reach > r.pinchMinReach) return 'pinch';

  if (fingers >= 3 && Math.abs(f.vx) > r.swipeSpeed && Math.abs(f.vx) > r.swipeDominance * Math.abs(f.vy)) {
    return f.vx > 0 ? 'swipe_right' : 'swipe_left';
  }

  if (fingers === 0) return 'fist';
  if (fingers === 4) return f.spread > r.spreadAngle ? 'spread' : 'open_palm';
  return 'none';
}
