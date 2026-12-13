// Turns MediaPipe landmarks into features that do not depend on where the hand is,
// how far it is from the camera, or which way the image is mirrored.
// analysis/common.py has the same code in Python; tests check that both give equal output.
import { VELOCITY_LOOKBACK } from './config.js';

export const LM = {
  WRIST: 0,
  THUMB_CMC: 1, THUMB_MCP: 2, THUMB_IP: 3, THUMB_TIP: 4,
  INDEX_MCP: 5, INDEX_PIP: 6, INDEX_DIP: 7, INDEX_TIP: 8,
  MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_DIP: 11, MIDDLE_TIP: 12,
  RING_MCP: 13, RING_PIP: 14, RING_DIP: 15, RING_TIP: 16,
  PINKY_MCP: 17, PINKY_PIP: 18, PINKY_DIP: 19, PINKY_TIP: 20,
};

// [mcp, pip, tip] for index, middle, ring, pinky
const FINGERS = [
  [5, 6, 8],
  [9, 10, 12],
  [13, 14, 16],
  [17, 18, 20],
];

export const FEATURE_LENGTH = 63 + 2 + 5 + 2;

/**
 * Mirror x (so "right" means the user's right, as on the mirrored preview) and scale x and z by
 * the frame aspect ratio, so that distances are equal in both directions.
 */
export function toHandSpace(landmarks, aspect) {
  return landmarks.map((p) => ({ x: (1 - p.x) * aspect, y: p.y, z: p.z * aspect }));
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function palmSize(p) {
  return Math.hypot(p[LM.MIDDLE_MCP].x - p[LM.WRIST].x, p[LM.MIDDLE_MCP].y - p[LM.WRIST].y) || 1e-6;
}

function angleDeg(ax, ay, bx, by) {
  const dot = ax * bx + ay * by;
  const n = Math.hypot(ax, ay) * Math.hypot(bx, by) || 1e-9;
  return (Math.acos(Math.max(-1, Math.min(1, dot / n))) * 180) / Math.PI;
}

/** Features of one frame (no motion). p = landmarks in hand space. */
export function poseFeatures(p, extendRatio = 1.15) {
  const s = palmSize(p);
  const w = p[LM.WRIST];
  const pose = [];
  for (const q of p) pose.push((q.x - w.x) / s, (q.y - w.y) / s, (q.z - w.z) / s);

  const ext = [0, 0, 0, 0, 0];
  // thumb: tip further from the pinky base than the thumb MCP is
  ext[0] = dist(p[LM.THUMB_TIP], p[LM.PINKY_MCP]) > extendRatio * dist(p[LM.THUMB_MCP], p[LM.PINKY_MCP]) ? 1 : 0;
  FINGERS.forEach(([, pip, tip], i) => {
    ext[i + 1] = dist(p[tip], w) > extendRatio * dist(p[pip], w) ? 1 : 0;
  });

  const pinch = dist(p[LM.THUMB_TIP], p[LM.INDEX_TIP]) / s;
  const reach = dist(p[LM.INDEX_TIP], w) / s;

  const dirs = FINGERS.map(([mcp, , tip]) => [p[tip].x - p[mcp].x, p[tip].y - p[mcp].y]);
  let spread = 0;
  for (let i = 0; i < 3; i++) spread += angleDeg(dirs[i][0], dirs[i][1], dirs[i + 1][0], dirs[i + 1][1]);
  spread /= 3;

  return { s, pose, ext, pinch, reach, spread };
}

/**
 * Features of the latest frame in a history of frames.
 * history: [{ t: seconds, p: landmarks in hand space }], oldest first.
 */
export function computeFeatures(history, { lookback = VELOCITY_LOOKBACK, extendRatio = 1.15 } = {}) {
  const cur = history[history.length - 1];
  const f = poseFeatures(cur.p, extendRatio);
  let vx = 0;
  let vy = 0;
  const j = history.length - 1 - lookback;
  if (j >= 0) {
    const old = history[j];
    const dt = cur.t - old.t;
    if (dt > 0) {
      const sMean = (f.s + palmSize(old.p)) / 2;
      vx = (cur.p[LM.WRIST].x - old.p[LM.WRIST].x) / dt / sMean;
      vy = (cur.p[LM.WRIST].y - old.p[LM.WRIST].y) / dt / sMean;
    }
  }
  return { ...f, vx, vy };
}

/** Flat numeric vector for the MLP (length FEATURE_LENGTH). */
export function toVector(f) {
  return [...f.pose, f.vx, f.vy, ...f.ext, f.pinch, f.spread / 45];
}
