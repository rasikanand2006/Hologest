// Draws the 21 landmarks and the hand skeleton over a mirrored camera preview.

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const STYLE = {
  normal: { bone: 'rgba(111,227,255,0.9)', dot: '#e6f1ff' },
  hold: { bone: 'rgba(125,255,178,0.95)', dot: '#c9ffe0' }, // the pinching (holding) hand
  turn: { bone: 'rgba(255,176,77,0.95)', dot: '#ffe2bf' }, // the turning hand
};

function drawOne(ctx, w, h, raw, filtered, showRaw, style) {
  const P = (p) => [(1 - p.x) * w, p.y * h];
  if (raw && showRaw) {
    ctx.fillStyle = 'rgba(255,120,120,0.8)';
    for (const p of raw) {
      const [x, y] = P(p);
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }
  if (filtered) {
    ctx.strokeStyle = style.bone;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [a, b] of BONES) {
      const [x1, y1] = P(filtered[a]);
      const [x2, y2] = P(filtered[b]);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.fillStyle = style.dot;
    for (const p of filtered) {
      const [x, y] = P(p);
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** One hand (used by the Measure and Record tabs through the frame's main hand). */
export function drawHand(canvas, raw, filtered, { showRaw = true } = {}) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawOne(ctx, canvas.width, canvas.height, raw, filtered, showRaw, STYLE.normal);
}

/**
 * All tracked hands. While rotating, the holding hand is green and the turning hand orange.
 * @param {{side:string, present:boolean, raw:object[], lms:object[]}[]} hands
 * @param {string|null} anchor side of the holding hand, or null
 */
export function drawHands(canvas, hands, { showRaw = true, anchor = null } = {}) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const hnd of hands ?? []) {
    if (!hnd.present) continue;
    const style = !anchor ? STYLE.normal : hnd.side === anchor ? STYLE.hold : STYLE.turn;
    drawOne(ctx, canvas.width, canvas.height, hnd.raw, hnd.lms, showRaw, style);
  }
}
