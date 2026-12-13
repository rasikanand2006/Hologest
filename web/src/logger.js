// Records the time of every pipeline stage with performance.now(), one row per video frame.
// Exported as CSV for analysis/latency.py.

export const STAGES = ['t_capture', 't_callback', 't_detect_end', 't_filter_end', 't_classify_end', 't_apply_end', 't_render'];

export class StageLogger {
  constructor(maxRows = 50000) {
    this.maxRows = maxRows;
    this.rows = [];
    this.recording = false;
    this.meta = {};
  }

  start(meta = {}) {
    this.rows = [];
    this.meta = meta;
    this.recording = true;
  }

  stop() {
    this.recording = false;
    return this.rows.length;
  }

  add(row) {
    if (!this.recording) return;
    if (this.rows.length >= this.maxRows) this.rows.shift();
    this.rows.push({ ...this.meta, ...row });
  }

  toCSV() {
    return rowsToCSV(this.rows);
  }
}

export function rowsToCSV(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4);
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}

export function downloadText(filename, text, type = 'text/csv') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

/** Running median of the last n values, for the on-screen display. */
export class RollingStat {
  constructor(n = 90) {
    this.n = n;
    this.v = [];
  }
  push(x) {
    this.v.push(x);
    if (this.v.length > this.n) this.v.shift();
  }
  median() {
    if (!this.v.length) return NaN;
    const s = [...this.v].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  }
}
