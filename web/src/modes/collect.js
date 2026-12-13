// Record data mode: guided recording of the six gestures for training and testing the classifier.
// Each clip is 1.5 s of raw landmarks with a label, subject id and lighting condition.
// No video is stored, only the 21 hand points per frame.
import { GESTURES, GESTURE_LABELS } from '../config.js';
import { downloadText, rowsToCSV, stamp } from '../logger.js';

const HOW = {
  pinch: 'Touch thumb and index tips together and hold',
  swipe_left: 'Open hand: swipe quickly to YOUR LEFT',
  swipe_right: 'Open hand: swipe quickly to YOUR RIGHT',
  spread: 'Open hand with fingers spread wide apart, hold',
  fist: 'Close your hand into a fist, hold',
  open_palm: 'Flat open hand, fingers together, hold',
};

const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export default {
  title: 'Record data',
  mount(el, app) {
    el.innerHTML = `
      <h3>Who and where</h3>
      <label>Participant ID (no names, e.g. P01) <input type="text" id="sid" value="P01" /></label>
      <label>Lighting
        <select id="light"><option value="bright">Bright (daylight / all lights on)</option>
        <option value="normal" selected>Normal room light</option><option value="dim">Dim (one lamp)</option></select>
      </label>
      <label>Repeats per gesture <input type="number" id="reps" value="10" min="1" max="50" /></label>
      <p>Plan: 6 gestures × 10 repeats × 3 lightings = 180 clips per person (about 12 minutes in total).
         The order is shuffled. Ask the person for consent first.</p>
      <label><input type="checkbox" id="consent" /> This person agreed to have their hand points recorded</label>
      <button id="go">Start recording</button><button id="stop" disabled>Stop and save</button>
      <h3>Progress</h3>
      <div class="log" id="log"></div>`;
    const q = (s) => el.querySelector(s);
    const log = (m) => {
      q('#log').textContent += `${m}\n`;
      q('#log').scrollTop = 1e9;
    };
    let stopRequested = false;
    let rows = [];
    let meta = null;

    const save = () => {
      if (!rows.length) return;
      downloadText(`gestures_${meta.subject}_${meta.lighting}_${stamp()}.csv`, rowsToCSV(rows));
      log(`Saved ${rows.length} frames. Put the file in hologest/data/gestures/.`);
      rows = [];
    };

    q('#stop').addEventListener('click', () => {
      stopRequested = true;
    });

    q('#go').addEventListener('click', async () => {
      const p = app.pipeline;
      if (!p.cfg) return log('Start the camera first.');
      if (!q('#consent').checked) return log('Tick the consent box first.');
      const subject = q('#sid').value.trim().replace(/[^A-Za-z0-9_-]/g, '') || 'P00';
      meta = { subject, lighting: q('#light').value };
      const reps = Number(q('#reps').value) || 10;
      const plan = [];
      for (let r = 0; r < reps; r++) plan.push(...shuffle([...GESTURES]));
      stopRequested = false;
      rows = [];
      q('#go').disabled = true;
      q('#stop').disabled = false;
      app.controller.enabled = false; // the scene must not react while recording
      let clip = 0;
      let missed = 0;
      try {
        await app.countdown(`Recording ${subject} · ${meta.lighting}`, 3);
        for (const label of plan) {
          if (stopRequested) break;
          app.banner(`Next: ${GESTURE_LABELS[label]}`, `${HOW[label]} · clip ${clip + 1}/${plan.length}`);
          await app.sleep(1100);
          const clipRows = [];
          const listener = (f) => {
            if (!f.raw) return;
            const r = { subject, lighting: meta.lighting, label, clip, frame: f.frameId, t: f.t, width: f.width, height: f.height, handedness: f.handedness };
            f.raw.forEach((pt, i) => {
              r[`x${i}`] = pt.x;
              r[`y${i}`] = pt.y;
              r[`z${i}`] = pt.z;
            });
            clipRows.push(r);
          };
          p.listeners.add(listener);
          app.banner(`● ${GESTURE_LABELS[label]}`, 'recording…');
          await app.sleep(1500);
          p.listeners.delete(listener);
          if (clipRows.length < 20) {
            missed++;
            log(`clip ${clip}: ${label} — hand not seen (${clipRows.length} frames), skipped`);
          } else rows.push(...clipRows);
          clip++;
          if (clip % 12 === 0) log(`${clip}/${plan.length} clips done`);
        }
      } finally {
        p.listeners.clear();
        app.controller.enabled = true;
        app.banner(null);
        q('#go').disabled = false;
        q('#stop').disabled = true;
        log(`Finished: ${clip} clips, ${missed} skipped.`);
        save();
      }
    });
  },
};
