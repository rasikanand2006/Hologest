import './style.css';
import { ActionController } from './actions.js';
import { GESTURE_LABELS, PIPELINE_CONFIGS } from './config.js';
import { RollingStat, StageLogger } from './logger.js';
import { HoloMenu } from './menu.js';
import { loadMLP } from './mlp.js';
import { loadModelFiles, loadModelUrl } from './models/loadModel.js';
import { drawHands } from './overlay.js';
import { Pipeline } from './pipeline.js';
import { HoloScene } from './scene.js';
import benchMode from './modes/bench.js';
import collectMode from './modes/collect.js';
import playMode from './modes/play.js';
import studyMode from './modes/study.js';

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const video = $('#video');
const overlay = $('#overlay');
const cursorEl = $('#cursor');
const hud = $('#hud');

const scene = new HoloScene(stage);
const menu = new HoloMenu(stage, [['ico', 'Icosahedron'], ['knot', 'Torus knot'], ['cube', 'Cube']], (id) => scene.setShape(id));
menu.select('ico');
const controller = new ActionController(scene, menu);
const pipeline = new Pipeline({ video, controller });
const logger = new StageLogger();
const pipeMs = new RollingStat(90);

const app = {
  scene,
  menu,
  controller,
  pipeline,
  logger,
  showRaw: true,
  status(msg) {
    $('#status').textContent = msg;
  },
  banner(msg, small = '') {
    const b = $('#banner');
    if (!msg) {
      b.hidden = true;
      return;
    }
    b.hidden = false;
    b.innerHTML = `${msg}${small ? `<small>${small}</small>` : ''}`;
  },
  model: null, // info of the loaded model
  /** Open a model from files (FileList / File[]) or a URL; shows it and adds it to the menu. */
  async loadModel(src, name) {
    app.banner('Opening model…', typeof src === 'string' ? name ?? src : [...src].map((f) => f.name).join(', '));
    try {
      const { object, info } = typeof src === 'string' ? await loadModelUrl(src, name) : await loadModelFiles(src);
      const id = `model:${info.name}`;
      scene.addModel(id, object, info);
      menu.setModelItem(id, info.name);
      menu.select(id);
      scene.resetPose();
      app.model = info;
      app.status(`Opened ${info.name}: ${info.format}, ${info.triangles.toLocaleString()} triangles, ${info.ms.toFixed(0)} ms` +
        (info.triangles > 2e6 ? ' · very large model: the frame rate may drop' : ''));
      app.onModel?.(info);
      return info;
    } catch (err) {
      console.error(err);
      app.status(`Could not open the model: ${err.message}`);
      throw err;
    } finally {
      app.banner(null);
    }
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  async countdown(text, seconds = 3) {
    for (let s = seconds; s > 0; s--) {
      app.banner(text, `starting in ${s}…`);
      await app.sleep(1000);
    }
  },
};

// ---- modes (tabs) ----
const modes = [playMode, benchMode, collectMode, studyMode];
let current = null;
const panel = $('#panel');
for (const m of modes) {
  const b = document.createElement('button');
  b.textContent = m.title;
  b.addEventListener('click', () => switchMode(m));
  m.tab = b;
  $('#tabs').appendChild(b);
}
function switchMode(m) {
  if (current === m) return;
  current?.leave?.(app);
  for (const x of modes) x.tab.classList.toggle('active', x === m);
  panel.innerHTML = '';
  current = m;
  m.mount(panel, app);
}
switchMode(playMode);

// ---- render loop: draw scene, then stamp the render time for the frame that was just applied ----
function renderLoop() {
  scene.render();
  const row = pipeline.takePending();
  if (row) {
    row.t_render = performance.now();
    pipeMs.push(row.t_render - row.t_callback);
    logger.add(row);
  }
  updateHud();
  requestAnimationFrame(renderLoop);
}

function updateHud() {
  const f = pipeline.last;
  if (!f) return;
  overlay.width = overlay.clientWidth;
  overlay.height = overlay.clientHeight;
  drawHands(overlay, f.hands, { showRaw: app.showRaw, anchor: controller.session ? controller.anchor : null });
  const c = controller.cursor;
  cursorEl.hidden = !c;
  if (c) {
    cursorEl.style.left = `${c.x * 100}%`;
    cursorEl.style.top = `${c.y * 100}%`;
    cursorEl.classList.toggle('pinch', f.sm.state === 'pinch');
  }
  const cfg = pipeline.cfg;
  const nHands = f.hands.filter((h) => h.present).length;
  const handTxt = f.hands.filter((h) => h.present).map((h) => `${h.side[0].toUpperCase()}${h.pinching ? ' pinch' : ''}`).join(', ');
  const ang = scene.rotationDeg();
  const m = app.model && scene.holo.shape?.startsWith('model:') ? app.model : null;
  hud.innerHTML =
    `<span class="big">${controller.session ? `Rotate · ${controller.rotateText}` : GESTURE_LABELS[f.sm.state] ?? f.sm.state}</span>\n` +
    `hands        ${nHands}${handTxt ? ` (${handTxt})` : ''}\n` +
    `frame label  ${f.label}${f.prob !== null ? ` (${(f.prob * 100).toFixed(0)}%)` : ''}\n` +
    `action       ${f.action}\n` +
    `FPS          ${pipeline.fps.toFixed(1)}\n` +
    `pipeline     ${pipeMs.median().toFixed(1)} ms (median)\n` +
    `classifier   ${pipeline.classifier}   filter ${pipeline.filterOn ? 'on' : 'off'}\n` +
    `config       ${cfg.name} · ${cfg.delegate} · ${cfg.width}x${cfg.height}\n` +
    `rotation     X ${ang.x.toFixed(0)}°  Y ${ang.y.toFixed(0)}°  Z ${ang.z.toFixed(0)}°` +
    (m ? `\nmodel        ${m.name} · ${m.triangles.toLocaleString()} tris` : '');
}

// ---- start ----
$('#startBtn').addEventListener('click', async () => {
  $('#startBtn').disabled = true;
  $('#startErr').textContent = '';
  try {
    app.status('Loading hand model…');
    const cfg = await pipeline.configure(PIPELINE_CONFIGS.interactive);
    pipeline.mlp = await loadMLP();
    $('#start').hidden = true;
    app.status(`Camera: ${cfg.camera || 'webcam'} · ${cfg.width}x${cfg.height} · tracker on ${cfg.delegate}` +
      (pipeline.mlp ? ' · trained MLP loaded' : ' · no trained MLP yet (rules only)'));
    current?.onStart?.(app);
  } catch (err) {
    console.error(err);
    $('#startErr').textContent = `Could not start: ${err.message}. Allow camera access and use Chrome on localhost.`;
    $('#startBtn').disabled = false;
  }
});

// ---- drop model files anywhere on the stage ----
stage.addEventListener('dragover', (e) => {
  e.preventDefault();
  stage.classList.add('drop');
});
stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
stage.addEventListener('drop', (e) => {
  e.preventDefault();
  stage.classList.remove('drop');
  if (e.dataTransfer?.files?.length) app.loadModel(e.dataTransfer.files).catch(() => {});
});

requestAnimationFrame(renderLoop);
window.hologest = app; // handy in the browser console
