// Measure mode: records the CSV files behind objectives O2 (speed) and O3 (steadiness).
//  - Latency test: per-stage timings for N seconds, for the baseline and the optimised pipeline.
//  - Jitter test: raw and filtered landmarks while the hand is held still (and while it moves,
//    to measure the lag the filter adds).
import { PIPELINE_CONFIGS } from '../config.js';
import { downloadText, rowsToCSV, stamp } from '../logger.js';

function landmarkCols(prefix, lms) {
  const o = {};
  lms.forEach((p, i) => {
    o[`${prefix}x${i}`] = p.x;
    o[`${prefix}y${i}`] = p.y;
    o[`${prefix}z${i}`] = p.z;
  });
  return o;
}

export default {
  title: 'Measure',
  busy: false,
  mount(el, app) {
    el.innerHTML = `
      <h3>Speed test (O2)</h3>
      <p>Keep one hand in view and move it naturally. Each run records every frame for the set time,
         then downloads a CSV. Save the files into <code>hologest/data/bench/</code>.</p>
      <label>Seconds per run <input type="number" id="dur" value="30" min="5" max="300" /></label>
      <button id="runBase">Run baseline</button><button id="runOpt">Run optimised</button>
      <button id="runBoth">Run both</button>
      <h3>Jitter test (O3)</h3>
      <p><b>Still:</b> rest your arm, hold an open hand still for 10 s.<br />
         <b>Moving:</b> move your open hand slowly left and right for 10 s.</p>
      <label>Hand distance label <select id="dist"><option>near (~40 cm)</option><option selected>mid (~60 cm)</option><option>far (~90 cm)</option></select></label>
      <button id="still">Record still hand</button><button id="move">Record moving hand</button>
      <h3>Log</h3>
      <div class="log" id="log"></div>`;
    const q = (s) => el.querySelector(s);
    const log = (m) => {
      q('#log').textContent += `${new Date().toLocaleTimeString()}  ${m}\n`;
      q('#log').scrollTop = 1e9;
    };
    this.log = log;
    const buttons = [...el.querySelectorAll('button')];
    const guard = (fn) => async () => {
      if (this.busy) return;
      if (!app.pipeline.cfg) {
        log('Start the camera first.');
        return;
      }
      this.busy = true;
      buttons.forEach((b) => (b.disabled = true));
      try {
        await fn();
      } catch (e) {
        log(`Error: ${e.message}`);
      } finally {
        this.busy = false;
        buttons.forEach((b) => (b.disabled = false));
        app.banner(null);
      }
    };

    const runLatency = async (name) => {
      const secs = Number(q('#dur').value) || 30;
      const p = app.pipeline;
      app.banner(`Preparing ${name} pipeline…`);
      const cfg = await p.configure(PIPELINE_CONFIGS[name]);
      await app.sleep(2000); // warm-up: first frames include shader/model start-up
      await app.countdown(`Speed test: ${name}`, 3);
      app.logger.start({
        config: cfg.name,
        delegate: cfg.delegate,
        width: cfg.width,
        height: cfg.height,
        num_hands: cfg.numHands,
        filter: p.filterOn ? 1 : 0,
        classifier: p.classifier,
        user_agent: navigator.userAgent.replace(/,/g, ' '),
      });
      for (let s = secs; s > 0; s--) {
        app.banner(`Recording ${name}`, `${s} s left · keep your hand in view`);
        await app.sleep(1000);
      }
      const n = app.logger.stop();
      downloadText(`latency_${name}_${stamp()}.csv`, app.logger.toCSV());
      log(`${name}: ${n} frames saved (${cfg.delegate}, ${cfg.width}x${cfg.height}).`);
    };

    q('#runBase').addEventListener('click', guard(() => runLatency('baseline')));
    q('#runOpt').addEventListener('click', guard(() => runLatency('optimised')));
    q('#runBoth').addEventListener(
      'click',
      guard(async () => {
        await runLatency('baseline');
        await runLatency('optimised');
      }),
    );

    const runJitter = (kind) =>
      guard(async () => {
        const p = app.pipeline;
        const rows = [];
        const dist = q('#dist').value.split(' ')[0];
        await app.countdown(kind === 'still' ? 'Hold your open hand still' : 'Move your hand slowly left and right', 3);
        const listener = (f) => {
          if (!f.raw) return;
          rows.push({
            kind,
            distance: dist,
            frame: f.frameId,
            t: f.t,
            width: f.width,
            height: f.height,
            delegate: p.cfg.delegate,
            min_cutoff: p.filter.params.minCutoff,
            beta: p.filter.params.beta,
            d_cutoff: p.filter.params.dCutoff,
            filter_on: p.filterOn ? 1 : 0,
            ...landmarkCols('raw_', f.raw),
            ...landmarkCols('flt_', f.filtered),
          });
        };
        p.listeners.add(listener);
        for (let s = 10; s > 0; s--) {
          app.banner(kind === 'still' ? 'Hold still…' : 'Keep moving slowly…', `${s} s left`);
          await app.sleep(1000);
        }
        p.listeners.delete(listener);
        if (rows.length < 100) log(`Warning: only ${rows.length} frames had a hand. Try again.`);
        downloadText(`jitter_${kind}_${dist}_${stamp()}.csv`, rowsToCSV(rows));
        log(`Jitter ${kind} (${dist}): ${rows.length} frames saved.`);
      });
    q('#still').addEventListener('click', runJitter('still'));
    q('#move').addEventListener('click', runJitter('move'));
  },
};
