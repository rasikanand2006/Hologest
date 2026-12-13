// User study mode (objective O4): the same docking task with gestures and with a mouse,
// then the System Usability Scale (SUS) questionnaire.
// Task: move, rotate and resize the arrow until it matches the pink target, and hold it there for 0.5 s.
import * as THREE from 'three';
import { ACTIONS } from '../config.js';
import { downloadText, rowsToCSV, stamp } from '../logger.js';

const SUS_ITEMS = [
  'I think that I would like to use this system frequently.',
  'I found the system unnecessarily complex.',
  'I thought the system was easy to use.',
  'I think that I would need the support of a technical person to be able to use this system.',
  'I found the various functions in this system were well integrated.',
  'I thought there was too much inconsistency in this system.',
  'I would imagine that most people would learn to use this system very quickly.',
  'I found the system very cumbersome to use.',
  'I felt very confident using the system.',
  'I needed to learn a lot of things before I could get going with this system.',
];

/** Standard SUS score (Brooke 1996): odd items (score-1), even items (5-score), sum × 2.5. */
export function susScore(answers) {
  let s = 0;
  answers.forEach((a, i) => (s += i % 2 === 0 ? a - 1 : 5 - a));
  return s * 2.5;
}

export const TOL = { pos: 0.35, rot: 0.3, scale: 0.15, holdMs: 500, timeoutMs: 60000 };

function randomTarget() {
  const rots = [Math.PI / 2, -Math.PI / 2, Math.PI];
  const scales = [0.6, 1.6];
  return {
    pos: new THREE.Vector3((Math.random() * 2 - 1) * 1.6, -0.5 + Math.random() * 1.2, 0),
    rotY: rots[Math.floor(Math.random() * rots.length)],
    scale: scales[Math.floor(Math.random() * scales.length)],
  };
}

function angleDiff(a, b) {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
}

export default {
  title: 'User study',
  mount(el, app) {
    el.innerHTML = `
      <h3>Docking task</h3>
      <p>Match the cyan arrow to the pink target: position, rotation and size. Hold the match for 0.5 s.
         Each person does both conditions (swap the order for every second person) and then the SUS form.</p>
      <label>Participant ID <input type="text" id="pid" value="U01" /></label>
      <label>Condition <select id="cond"><option value="gesture">Gestures</option><option value="mouse">Mouse</option></select></label>
      <label>Trials <input type="number" id="ntr" value="5" min="1" max="20" /></label>
      <p id="mouseHelp" hidden>Mouse: drag to move · wheel to zoom · Q / E (or buttons) to rotate.</p>
      <div class="row"><button id="rotL" hidden>⟲ Rotate</button><button id="rotR" hidden>Rotate ⟳</button></div>
      <button id="go">Start trials</button><button id="abort" disabled>Stop</button>
      <h3>Results</h3>
      <div class="log" id="log"></div>
      <h3>SUS questionnaire (after both conditions)</h3>
      <form id="sus"></form>
      <button id="susSave">Save SUS</button>
      <p id="susOut"></p>`;
    const q = (s) => el.querySelector(s);
    const log = (m) => {
      q('#log').textContent += `${m}\n`;
      q('#log').scrollTop = 1e9;
    };

    // SUS form
    q('#sus').innerHTML = SUS_ITEMS.map(
      (t, i) => `<div class="sus-q"><span>${i + 1}. ${t}</span><div>
        <span>Strongly disagree</span>${[1, 2, 3, 4, 5].map((v) => `<label style="display:inline"><input type="radio" name="q${i}" value="${v}" />${v}</label>`).join('')}<span>Strongly agree</span></div></div>`,
    ).join('');
    q('#susSave').addEventListener('click', () => {
      const answers = SUS_ITEMS.map((_, i) => Number(q(`input[name=q${i}]:checked`)?.value));
      if (answers.some((a) => !a)) {
        q('#susOut').textContent = 'Please answer all 10 items.';
        return;
      }
      const score = susScore(answers);
      const row = { participant: q('#pid').value.trim(), ...Object.fromEntries(answers.map((a, i) => [`q${i + 1}`, a])), sus: score };
      downloadText(`sus_${row.participant}_${stamp()}.csv`, rowsToCSV([row]));
      q('#susOut').textContent = `SUS = ${score.toFixed(1)}. Saved; put the file in hologest/data/study/.`;
      q('#sus').reset();
    });

    // mouse controls (mouse condition only)
    const canvas = app.scene.renderer.domElement;
    let dragging = false;
    let dragOffset = null;
    const toStage = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
    const onDown = (e) => {
      if (!this.mouseOn) return;
      dragging = true;
      dragOffset = app.scene.goal.pos.clone().sub(app.scene.screenToWorld(...toStage(e)));
      app.scene.setGrab(true);
    };
    const onMove = (e) => {
      if (this.mouseOn && dragging) app.scene.moveTo(app.scene.screenToWorld(...toStage(e)).add(dragOffset));
    };
    const onUp = () => {
      if (dragging) app.scene.setGrab(false);
      dragging = false;
    };
    const onWheel = (e) => {
      if (!this.mouseOn) return;
      e.preventDefault();
      app.scene.zoomBy(Math.exp(-e.deltaY * 0.0015), ACTIONS.minScale, ACTIONS.maxScale);
    };
    const onKey = (e) => {
      if (!this.mouseOn) return;
      if (e.key === 'q' || e.key === 'Q') app.scene.rotateBy(-Math.PI / 2);
      if (e.key === 'e' || e.key === 'E') app.scene.rotateBy(Math.PI / 2);
    };
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    q('#rotL').addEventListener('click', () => app.scene.rotateBy(-Math.PI / 2));
    q('#rotR').addEventListener('click', () => app.scene.rotateBy(Math.PI / 2));
    this.cleanup = () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };

    const setCondition = (cond) => {
      this.mouseOn = cond === 'mouse';
      app.controller.enabled = cond === 'gesture';
      q('#mouseHelp').hidden = !this.mouseOn;
      q('#rotL').hidden = q('#rotR').hidden = !this.mouseOn;
    };
    q('#cond').addEventListener('change', (e) => setCondition(e.target.value));
    setCondition(q('#cond').value);
    this.prevShape = app.scene.holo.shape;
    app.scene.setShape('arrow');
    // the docking task only checks rotation about the vertical axis, so two-hand rotation is
    // limited to that axis here; the O4 protocol stays as planned in Review 1
    this.prevAxes = app.controller.rotateAxes;
    app.controller.rotateAxes = ['y'];

    let abort = false;
    q('#abort').addEventListener('click', () => (abort = true));
    q('#go').addEventListener('click', async () => {
      const cond = q('#cond').value;
      if (cond === 'gesture' && !app.pipeline.cfg) return log('Start the camera first.');
      const pid = q('#pid').value.trim().replace(/[^A-Za-z0-9_-]/g, '') || 'U00';
      const n = Number(q('#ntr').value) || 5;
      setCondition(cond);
      abort = false;
      q('#go').disabled = true;
      q('#abort').disabled = false;
      const rows = [];
      try {
        for (let i = 0; i < n && !abort; i++) {
          app.scene.resetPose();
          const target = randomTarget();
          app.scene.setTarget(target);
          await app.countdown(`Trial ${i + 1}/${n} · ${cond}`, 2);
          app.banner(null);
          const t0 = performance.now();
          let okSince = null;
          let success = false;
          while (!abort) {
            await app.sleep(50);
            const now = performance.now();
            const ps = app.scene.pose();
            const ok =
              ps.pos.distanceTo(target.pos) < TOL.pos &&
              angleDiff(ps.rotY, target.rotY) < TOL.rot &&
              Math.abs(ps.scale / target.scale - 1) < TOL.scale;
            if (ok) okSince ??= now;
            else okSince = null;
            if (okSince !== null && now - okSince >= TOL.holdMs) {
              success = true;
              break;
            }
            if (now - t0 > TOL.timeoutMs) break;
          }
          const time = performance.now() - t0;
          rows.push({
            participant: pid,
            condition: cond,
            trial: i + 1,
            success: success ? 1 : 0,
            time_ms: Math.round(time),
            target_x: target.pos.x,
            target_y: target.pos.y,
            target_rot: target.rotY,
            target_scale: target.scale,
            classifier: app.pipeline.classifier,
          });
          log(`${cond} trial ${i + 1}: ${success ? 'success' : 'timeout'} in ${(time / 1000).toFixed(1)} s`);
          app.banner(success ? '✓ Matched' : '✗ Time out');
          await app.sleep(900);
        }
      } finally {
        app.scene.setTarget(null);
        app.banner(null);
        q('#go').disabled = false;
        q('#abort').disabled = true;
        if (rows.length) {
          downloadText(`study_${pid}_${cond}_${stamp()}.csv`, rowsToCSV(rows));
          log(`Saved ${rows.length} trials. Put the file in hologest/data/study/.`);
        }
      }
    });
  },
  leave(app) {
    this.cleanup?.();
    this.mouseOn = false;
    app.controller.enabled = true;
    app.scene.setTarget(null);
    if (this.prevAxes) app.controller.rotateAxes = this.prevAxes;
    if (this.prevShape) app.scene.setShape(this.prevShape);
  },
};
