// Play mode: free use of the system, with live settings for the filter and the classifier.
import { FILTER_DEFAULTS, PIPELINE_CONFIGS } from '../config.js';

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
      </ul>
      <h3>Pipeline</h3>
      <label>Configuration
        <select id="cfg">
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
      <label><input type="checkbox" id="raw" /> Show raw points (red)</label>
      <h3>Object</h3>
      <button id="reset">Reset object</button>`;
    const q = (s) => el.querySelector(s);

    q('#cfg').value = p.cfg?.name ?? 'optimised';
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
  },
  onStart() {
    this.refreshMlp?.();
  },
};
