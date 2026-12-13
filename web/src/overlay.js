// Draws the 21 landmarks and the hand skeleton over a mirrored camera preview.

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

export function drawHand(canvas, raw, filtered, { showRaw = true } = {}) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const P = (p) => [(1 - p.x) * w, p.y * h];

  if (raw && showRaw) {
    ctx.fillStyle = 'rgba(255,120,120,0.8)';
    for (const p of raw) {
      const [x, y] = P(p);
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  }
  if (filtered) {
    ctx.strokeStyle = 'rgba(111,227,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const [a, b] of BONES) {
      const [x1, y1] = P(filtered[a]);
      const [x2, y2] = P(filtered[b]);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.fillStyle = '#e6f1ff';
    for (const p of filtered) {
      const [x, y] = P(p);
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
