// The per-frame pipeline: webcam frame -> MediaPipe -> 1€ filter -> classifier -> state machine -> actions.
// It runs once per new video frame (requestVideoFrameCallback). The render loop in main.js draws the
// scene and stamps the render time, so each logged row covers the full path from frame to screen update.
import { startCamera } from './capture.js';
import { ACTIONS, FILTER_DEFAULTS, HISTORY_LENGTH } from './config.js';
import { computeFeatures, toHandSpace, toVector } from './features.js';
import { LandmarkFilter } from './oneEuro.js';
import { classifyRules } from './rules.js';
import { GestureStateMachine } from './stateMachine.js';
import { createTracker } from './tracker.js';

export class Pipeline {
  constructor({ video, controller }) {
    this.video = video;
    this.controller = controller;
    this.filter = new LandmarkFilter(FILTER_DEFAULTS);
    this.filterOn = true;
    this.sm = new GestureStateMachine();
    this.classifier = 'rules'; // or 'mlp'
    this.mlp = null;
    this.history = [];
    this.listeners = new Set();
    this.pending = null;
    this.frameId = 0;
    this.lastT = null;
    this.fps = 0;
    this.running = false;
    this.last = null; // latest frame result, for the HUD
  }

  /** (Re)start camera and tracker with a pipeline configuration from config.js. */
  async configure(cfg) {
    this.running = false;
    this.tracker?.landmarker.close();
    this.tracker = null;
    const cam = await startCamera(this.video, cfg);
    this.tracker = await createTracker(cfg);
    this.cfg = { ...cfg, delegate: this.tracker.delegate, width: cam.width, height: cam.height, camFps: cam.fps, camera: cam.label };
    this.aspect = cam.width / cam.height;
    this.reset();
    this.running = true;
    this.video.requestVideoFrameCallback(this.onFrame);
    return this.cfg;
  }

  reset() {
    this.filter.reset();
    this.sm.reset();
    this.history = [];
    this.lastT = null;
  }

  onFrame = (now, meta) => {
    if (!this.running || !this.tracker) return;
    const tCb = performance.now();
    const tCap = typeof meta?.captureTime === 'number' ? meta.captureTime : null;

    let result;
    try {
      result = this.tracker.landmarker.detectForVideo(this.video, tCb);
    } catch (err) {
      console.error(err);
      this.video.requestVideoFrameCallback(this.onFrame);
      return;
    }
    const tDet = performance.now();

    const raw = result.landmarks?.[0] ?? null;
    const handedness = result.handedness?.[0]?.[0]?.categoryName ?? '';
    let filtered = null;
    if (raw) filtered = this.filterOn ? this.filter.filter(raw, tCb / 1000) : raw;
    else this.filter.reset();
    const tFil = performance.now();

    let label = 'none';
    let prob = null;
    let feats = null;
    if (filtered) {
      this.history.push({ t: tCb / 1000, p: toHandSpace(filtered, this.aspect) });
      if (this.history.length > HISTORY_LENGTH) this.history.shift();
      feats = computeFeatures(this.history);
      if (this.classifier === 'mlp' && this.mlp) {
        const r = this.mlp.predict(toVector(feats));
        prob = r.prob;
        label = r.prob >= ACTIONS.mlpMinConfidence ? r.label : 'none';
      } else {
        label = classifyRules(feats);
      }
    } else {
      this.history = [];
    }
    const sm = this.sm.update(label, tCb);
    const tCls = performance.now();

    const dt = this.lastT === null ? 1 / 30 : Math.min((tCb - this.lastT) / 1000, 0.2);
    if (this.lastT !== null) this.fps = 0.9 * this.fps + 0.1 * (1000 / Math.max(1, tCb - this.lastT));
    this.lastT = tCb;
    const action = this.controller.update({ lms: filtered, sm, dt, heldMs: this.sm.heldFor(tCb) });
    const tApp = performance.now();

    const frame = {
      frameId: this.frameId++,
      t: tCb,
      raw,
      filtered,
      handedness,
      feats,
      label,
      prob,
      sm,
      action,
      width: this.cfg.width,
      height: this.cfg.height,
    };
    for (const fn of this.listeners) fn(frame);
    this.last = frame;

    this.pending = {
      frame: frame.frameId,
      hand: raw ? 1 : 0,
      label,
      state: sm.state,
      action,
      t_capture: tCap,
      t_callback: tCb,
      t_detect_end: tDet,
      t_filter_end: tFil,
      t_classify_end: tCls,
      t_apply_end: tApp,
    };
    this.video.requestVideoFrameCallback(this.onFrame);
  };

  /** Called by the render loop right after the scene is drawn. */
  takePending() {
    const p = this.pending;
    this.pending = null;
    return p;
  }
}
