// Play mode: free use of the system, with live settings for the filter and the classifier,
// two-hand rotation, exact angles, mouse control and opening your own 3D / CAD models.
import { ACTIONS, FILTER_DEFAULTS, PIPELINE_CONFIGS, ROTATE } from '../config.js';
import { ACCEPT } from '../models/loadModel.js';
import { setUpAxis } from '../models/normalize.js';
import { RotateSession } from '../rotation.js';

export default {
  title: 'Play',
  mount(el, app) {
    const p = app.pipeline;
    el.innerHTML = `
      <h3>Gestures</h3>
      <ul>
        <li><b>Pinch</b> (thumb + index touch): grab and move. Pinch on a menu button to pick a shape.</li>
        <li><b>Swipe left / right</b> (open hand, quick sideways move): rotate 90°.</li>
        <li><b>Spread</b> (fingers wide apart): zoom in while held.</li>
        <li><b>Fist</b>: zoom out while held.</li>
        <li><b>Open palm</b> (fingers together): release. Hold 1.5 s to reset.</li>
        <li><b>Two hands — rotate 360°</b>: pinch with one hand to hold the object, then move the other hand:
          sideways = turn around the vertical axis, up/down = tilt, twist the wrist = roll. Let go and pinch again to keep turning.</li>
      </ul>
      <h3>Model</h3>
      <input type="file" id="file" accept="${ACCEPT}" multiple hidden />
      <button id="open">Open model…</button>
      <div class="row"><button id="sStl">Sample STL</button><button id="sStep">Sample STEP</button></div>
      <p class="hint">STL, OBJ (+MTL), GLB/GLTF, PLY, 3MF, FBX, STEP, IGES, BREP. Or drop files on the stage.
        For a GLTF or OBJ with extra files, select them all. SolidWorks/CATIA/Fusion: export to STEP first.</p>
      <div class="row">
        <label>Style <select id="style"><option value="holo">Hologram</option><option value="solid">Solid (own colours)</option></select></label>
        <label>Up axis <select id="up"><option value="y">Y up</option><option value="z">Z up</option></select></label>
      </div>
      <p id="modelInfo" class="hint"></p>
      <h3>Rotation</h3>
      <label><input type="checkbox" id="two" checked /> Two-hand rotation</label>
      <div class="row">
        <label>Mode <select id="rmode"><option value="axis">One axis at a time</option><option value="free">Free (all axes)</option></select></label>
        <label>Main hand <select id="mainHand"><option value="right">Right</option><option value="left">Left</option></select></label>
      </div>
      <label>Speed: <b id="gainv"></b>° per half camera width<input type="range" id="gain" min="90" max="720" step="15" /></label>
      <label><input type="checkbox" id="snap" /> Snap to ${ROTATE.snapDeg}°</label>
      <div class="angles">
        <label>X° <input type="number" id="ax" step="1" /></label>
        <label>Y° <input type="number" id="ay" step="1" /></label>
        <label>Z° <input type="number" id="az" step="1" /></label>
      </div>
      <button id="setAng">Set angles</button><button id="reset">Reset object</button>
      <p class="hint">Mouse: drag on the stage to rotate · Shift + drag to move · wheel to zoom.</p>
      <h3>Pipeline</h3>
      <label>Configuration
        <select id="cfg">
          <option value="interactive">Interactive: GPU, 640×480, 2 hands</option>
          <option value="optimised">Optimised: GPU, 640×480, 1 hand</option>
          <option value="baseline">Baseline: CPU, 1280×720, 2 hands</option>
        </select>
      </label>
      <label>Classifier
        <select id="clf">
          <option value="rules">Rule-based (baseline)</option>
          <option value="mlp">Trained MLP</option>
        </select>
      </label>
      <p id="mlpNote"></p>
      <h3>1€ filter</h3>
      <label><input type="checkbox" id="fon" checked /> Filter on</label>
      <label>min cutoff: <b id="mcv"></b> Hz<input type="range" id="mc" min="0.1" max="6" step="0.1" /></label>
      <label>beta: <b id="bv"></b><input type="range" id="b" min="0" max="40" step="0.5" /></label>
      <button id="fdef">Defaults</button>
      <label><input type="checkbox" id="raw" /> Show raw points (red)</label>`;
    const q = (s) => el.querySelector(s);

    q('#cfg').value = p.cfg?.name ?? 'interactive';
    q('#cfg').addEventListener('change', async (e) => {
      if (!p.cfg) return;
      app.status('Switching configuration…');
      const cfg = await p.configure(PIPELINE_CONFIGS[e.target.value]);
      app.status(`Configuration ${cfg.name}: ${cfg.delegate}, ${cfg.width}x${cfg.height}, ${cfg.numHands} hand(s)`);
    });

    const clf = q('#clf');
    const refreshMlp = () => {
      clf.querySelector('[value=mlp]').disabled = !p.mlp;
      q('#mlpNote').textContent = p.mlp
        ? `MLP loaded: ${p.mlp.classes.length} classes${p.mlp.meta.loso_macro_f1 ? `, LOSO macro-F1 ${(p.mlp.meta.loso_macro_f1 * 100).toFixed(1)}%` : ''}.`
        : 'No trained MLP yet. Record data, run analysis/train.py, then reload.';
      clf.value = p.classifier;
    };
    refreshMlp();
    this.refreshMlp = refreshMlp;
    clf.addEventListener('change', () => {
      p.classifier = clf.value;
      p.sm.reset();
    });

    const sync = () => {
      q('#mc').value = p.filter.params.minCutoff;
      q('#b').value = p.filter.params.beta;
      q('#mcv').textContent = Number(p.filter.params.minCutoff).toFixed(1);
      q('#bv').textContent = Number(p.filter.params.beta).toFixed(1);
    };
    sync();
    q('#fon').checked = p.filterOn;
    q('#fon').addEventListener('change', (e) => {
      p.filterOn = e.target.checked;
      p.filter.reset();
    });
    q('#mc').addEventListener('input', (e) => {
      p.filter.setParams({ minCutoff: Number(e.target.value) });
      sync();
    });
    q('#b').addEventListener('input', (e) => {
      p.filter.setParams({ beta: Number(e.target.value) });
      sync();
    });
    q('#fdef').addEventListener('click', () => {
      p.filter.setParams(FILTER_DEFAULTS);
      sync();
    });
    q('#raw').checked = app.showRaw;
    q('#raw').addEventListener('change', (e) => (app.showRaw = e.target.checked));
    q('#reset').addEventListener('click', () => app.scene.resetPose());

    // ---- model ----
    const c = app.controller;
    const showInfo = () => {
      const m = app.model;
      const shown = m && app.scene.holo.shape === `model:${m.name}`;
      q('#modelInfo').textContent = m
        ? `${m.name} · ${m.format} · ${m.triangles.toLocaleString()} triangles · ${m.dims.x.toFixed(1)} × ${m.dims.y.toFixed(1)} × ${m.dims.z.toFixed(1)} (file units) · opened in ${m.ms.toFixed(0)} ms${shown ? '' : ' (pick it in the menu to show it)'}`
        : 'No model opened yet: the built-in shapes are shown.';
      q('#up').value = app.scene.models.get(`model:${m?.name}`)?.object.userData.upAxis ?? 'y';
      q('#up').disabled = !m;
    };
    app.onModel = showInfo;
    showInfo();
    q('#open').addEventListener('click', () => q('#file').click());
    q('#file').addEventListener('change', async (e) => {
      if (e.target.files.length) await app.loadModel(e.target.files).catch(() => {});
      e.target.value = '';
    });
    const base = import.meta.env.BASE_URL;
    q('#sStl').addEventListener('click', () => app.loadModel(`${base}samples/plate.stl`, 'plate.stl').catch(() => {}));
    q('#sStep').addEventListener('click', () => app.loadModel(`${base}samples/bracket.step`, 'bracket.step').catch(() => {}));
    q('#style').value = app.scene.holo.style;
    q('#style').addEventListener('change', (e) => app.scene.setStyle(e.target.value));
    q('#up').addEventListener('change', (e) => {
      const m = app.model && app.scene.models.get(`model:${app.model.name}`);
      if (!m) return;
      setUpAxis(m.object, e.target.value);
      app.model.upAxis = e.target.value;
      app.model.dims = m.object.userData.dims;
      showInfo();
    });

    // ---- rotation settings ----
    q('#two').checked = c.twoHand;
    q('#two').addEventListener('change', (e) => (c.twoHand = e.target.checked));
    q('#rmode').value = c.rotateMode;
    q('#rmode').addEventListener('change', (e) => (c.rotateMode = e.target.value));
    q('#mainHand').value = p.mainHand;
    q('#mainHand').addEventListener('change', (e) => (p.mainHand = e.target.value));
    const gain = () => (c.degPerWidth ?? ROTATE.degPerWidth) / 2;
    q('#gain').value = gain();
    q('#gainv').textContent = gain();
    q('#gain').addEventListener('input', (e) => {
      c.degPerWidth = Number(e.target.value) * 2;
      q('#gainv').textContent = e.target.value;
    });
    q('#snap').checked = c.snap > 0;
    q('#snap').addEventListener('change', (e) => (c.snap = e.target.checked ? ROTATE.snapDeg : 0));
    // the boxes show the live angles, except while the user is typing new ones (until "Set angles")
    let editing = false;
    const fillAngles = () => {
      if (editing) return;
      const a = app.scene.rotationDeg();
      for (const k of ['x', 'y', 'z']) q(`#a${k}`).value = a[k].toFixed(0);
    };
    fillAngles();
    this.timer = setInterval(fillAngles, 250);
    for (const k of ['x', 'y', 'z']) q(`#a${k}`).addEventListener('input', () => (editing = true));
    const setAngles = () => {
      app.scene.setRotationDeg(Number(q('#ax').value) || 0, Number(q('#ay').value) || 0, Number(q('#az').value) || 0);
      editing = false;
    };
    q('#setAng').addEventListener('click', setAngles);
    for (const k of ['x', 'y', 'z']) q(`#a${k}`).addEventListener('keydown', (e) => e.key === 'Enter' && setAngles());

    // ---- mouse: drag = rotate (same rules as the hand), shift + drag = move, wheel = zoom ----
    const canvas = app.scene.renderer.domElement;
    let drag = null;
    const rel = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, aspect: r.width / r.height };
    };
    const onDown = (e) => {
      if (e.button !== 0) return;
      const m = rel(e);
      if (e.shiftKey) {
        drag = { move: true, offset: app.scene.goal.pos.clone().sub(app.scene.screenToWorld(m.x, m.y)) };
      } else {
        drag = { session: new RotateSession(app.scene.goal.quat, { mode: c.rotateMode, axes: c.rotateAxes, snap: c.snap, aspect: m.aspect, ...(c.degPerWidth ? { degPerWidth: c.degPerWidth } : {}) }) };
        drag.session.update(m);
      }
      app.scene.setGrab(true);
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e) => {
      if (!drag) return;
      const m = rel(e);
      if (drag.move) app.scene.moveTo(app.scene.screenToWorld(m.x, m.y).add(drag.offset));
      else {
        app.scene.setRotation(drag.session.update(m));
        app.scene.showAxis(c.rotateMode === 'axis' ? drag.session.axis : null);
        app.status(`Mouse rotate · ${drag.session.describe()}`);
      }
    };
    const onUp = () => {
      if (!drag) return;
      drag = null;
      app.scene.setGrab(false);
      app.scene.showAxis(null);
    };
    const onWheel = (e) => {
      e.preventDefault();
      app.scene.zoomBy(Math.exp(-e.deltaY * 0.0015), ACTIONS.minScale, ACTIONS.maxScale);
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    this.cleanup = () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      clearInterval(this.timer);
      if (app.onModel === showInfo) app.onModel = null;
    };
  },
  onStart() {
    this.refreshMlp?.();
  },
  leave() {
    this.cleanup?.();
  },
};
