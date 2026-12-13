// All tunable numbers in one place, so every value shown in the review can be traced here.

export const GESTURES = ['pinch', 'swipe_left', 'swipe_right', 'spread', 'fist', 'open_palm'];
export const HOLD_GESTURES = ['pinch', 'spread', 'fist', 'open_palm'];
export const SWIPE_GESTURES = ['swipe_left', 'swipe_right'];

export const GESTURE_LABELS = {
  pinch: 'Pinch',
  swipe_left: 'Swipe left',
  swipe_right: 'Swipe right',
  spread: 'Spread',
  fist: 'Fist',
  open_palm: 'Open palm',
  none: '—',
};

// Pipeline configurations compared for objective O2.
export const PIPELINE_CONFIGS = {
  baseline: { name: 'baseline', delegate: 'CPU', width: 1280, height: 720, numHands: 2 },
  optimised: { name: 'optimised', delegate: 'GPU', width: 640, height: 480, numHands: 1 },
  // Play mode: like 'optimised' but tracks two hands, for the two-hand rotation.
  // Not used for the O2 measurements, so those stay comparable with Review 1.
  interactive: { name: 'interactive', delegate: 'GPU', width: 640, height: 480, numHands: 2 },
};

// 1€ filter defaults (Casiez et al. 2012). Coordinates are MediaPipe-normalised (0..1),
// so beta is larger than the pixel-based values in the original paper.
// analysis/jitter.py sweeps these and writes the recommended pair to results/.
export const FILTER_DEFAULTS = { minCutoff: 1.2, beta: 8.0, dCutoff: 1.0 };

// Feature extraction
export const VELOCITY_LOOKBACK = 6; // frames (~200 ms at 30 FPS)
export const HISTORY_LENGTH = 12;

// Rule-based classifier thresholds (the O1 baseline). Distances are in palm sizes,
// velocities in palm sizes per second, angles in degrees.
export const RULES = {
  pinchDist: 0.35, // thumb tip to index tip
  pinchMinReach: 1.0, // index tip must be this far from the wrist (separates pinch from fist)
  extendRatio: 1.15, // tip-to-wrist / pip-to-wrist above this = finger extended
  swipeSpeed: 4.0, // horizontal wrist speed
  swipeDominance: 2.0, // |vx| must exceed this times |vy|
  spreadAngle: 10.0, // mean angle between neighbouring fingers
};

// State machine (stops accidental triggers)
export const STATE_MACHINE = { enterFrames: 3, exitFrames: 4, swipeFrames: 2, swipeCooldownMs: 700 };

// Scene actions
export const ACTIONS = {
  zoomRate: 0.9, // scale change per second (exponential)
  minScale: 0.4,
  maxScale: 2.5,
  resetHoldMs: 1500, // open palm held this long resets the object
  mlpMinConfidence: 0.6,
};

// Two-hand rotation: one hand pinches (holds the object), the other hand turns it.
export const ROTATE = {
  pinchEnter: 3, // frames of pinch before a hand counts as holding
  pinchExit: 4, // frames without pinch before it lets go
  degPerWidth: 720, // degrees per full camera width of hand movement (half the width = 360°)
  lockDist: 0.03, // hand movement (camera widths) before the axis is chosen
  lockRollDeg: 20, // wrist twist (degrees) that chooses the depth axis
  rollGain: 2, // object degrees per degree of wrist twist
  snapDeg: 15, // step size when "snap" is on
};
