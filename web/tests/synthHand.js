// Builds simple synthetic hands (21 landmarks, image coordinates 0..1) for unit tests.
// Palm faces the camera, fingers point up (y decreases upwards, as in images).

const MCP = {
  index: { x: 0.45, y: 0.62 },
  middle: { x: 0.49, y: 0.62 },
  ring: { x: 0.53, y: 0.625 },
  pinky: { x: 0.57, y: 0.635 },
};
const ORDER = ['index', 'middle', 'ring', 'pinky'];

/**
 * @param {object} o
 * @param {string[]} o.curled fingers that are curled
 * @param {number} o.spreadDeg angle between neighbouring fingers
 * @param {boolean} o.pinch thumb tip touches index tip
 * @param {number} o.dx shift the whole hand in x (image units)
 */
export function synthHand({ curled = [], spreadDeg = 4, pinch = false, dx = 0, dy = 0 } = {}) {
  const p = new Array(21);
  p[0] = { x: 0.5, y: 0.8, z: 0 };
  // thumb, extended to the left (image x smaller)
  p[1] = { x: 0.44, y: 0.76, z: -0.01 };
  p[2] = { x: 0.4, y: 0.72, z: -0.02 };
  p[3] = { x: 0.37, y: 0.68, z: -0.025 };
  p[4] = { x: 0.34, y: 0.64, z: -0.03 };

  ORDER.forEach((name, i) => {
    const base = 5 + i * 4;
    const m = MCP[name];
    const ang = ((i - 1.5) * spreadDeg * Math.PI) / 180;
    const ux = Math.sin(ang);
    const uy = -Math.cos(ang);
    p[base] = { x: m.x, y: m.y, z: 0 };
    if (curled.includes(name)) {
      p[base + 1] = { x: m.x + ux * 0.05, y: m.y + uy * 0.05, z: -0.02 };
      p[base + 2] = { x: m.x + ux * 0.04, y: m.y + 0.0, z: -0.03 };
      p[base + 3] = { x: m.x, y: m.y + 0.03, z: -0.02 };
    } else {
      p[base + 1] = { x: m.x + ux * 0.07, y: m.y + uy * 0.07, z: -0.005 };
      p[base + 2] = { x: m.x + ux * 0.115, y: m.y + uy * 0.115, z: -0.01 };
      p[base + 3] = { x: m.x + ux * 0.15, y: m.y + uy * 0.15, z: -0.015 };
    }
  });

  if (curled.length === 4) {
    // thumb folded across the curled fingers
    p[3] = { x: 0.43, y: 0.7, z: -0.03 };
    p[4] = { x: 0.47, y: 0.67, z: -0.035 };
  }
  if (pinch) {
    p[4] = { x: p[8].x + 0.01, y: p[8].y + 0.01, z: p[8].z };
    p[3] = { x: p[8].x - 0.02, y: p[8].y + 0.05, z: -0.02 };
  }
  return p.map((q) => ({ x: q.x + dx, y: q.y + dy, z: q.z }));
}

/** A sequence of frames of one pose moving at vx (image units per second). */
export function synthSequence(opts, { frames = 12, fps = 30, vx = 0, vy = 0 } = {}) {
  return Array.from({ length: frames }, (_, k) => {
    const t = k / fps;
    return { t, lms: synthHand({ ...opts, dx: (opts.dx || 0) + vx * t, dy: vy * t }) };
  });
}
