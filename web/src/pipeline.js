// The per-frame pipeline: webcam frame -> MediaPipe -> 1€ filter -> classifier -> state machine -> actions.
// It runs once per new video frame (requestVideoFrameCallback). The render loop in main.js draws the
// scene and stamps the render time, so each logged row covers the full path from frame to screen update.
import { startCamera } from './capture.js';
import { ACTIONS, FILTER_DEFAULTS } from './config.js';
import { toVector } from './features.js';
import { HandTracker } from './hands.js';
import { classifyRules } from './rules.js';
import { GestureStateMachine } from './stateMachine.js';
import { createTracker } from './tracker.js';

export class Pipeline {
  constructor({ video, controller }) {
    this.video = video;
    this.controller = controller;
    // one 1€ filter + feature history per hand; `filter` keeps the old name for the settings panels
    this.hands = new HandTracker(FILTER_DEFAULTS);
    this.filter = this.hands;
    this.filterOn = true;
    this.mainHand = 'right'; // which hand drives the one-hand gestures when both are visible
    this.sm = new GestureStateMachine();
    this.classifier = 'rules'; // or 'mlp'
    this.mlp = null;
    this.mainSide = null;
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
    this.hands.reset();
    this.sm.reset();
    this.mainSide = null;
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

    const dets = (result.landmarks ?? []).map((lms, i) => ({ raw: lms, label: result.handedness?.[i]?.[0]?.categoryName ?? '' }));
    this.hands.track(dets, tCb / 1000, this.filterOn);
    const tFil = performance.now();

    this.hands.features(tCb / 1000, this.aspect);
    const main = this.hands.main(this.mainHand);
    if ((main?.side ?? null) !== this.mainSide) {
      this.sm.reset(); // a different hand now drives the gestures
      this.mainSide = main?.side ?? null;
    }
    const raw = main?.raw ?? null;
    const handedness = main?.label ?? '';
    const filtered = main?.lms ?? null;
    const feats = main?.feats ?? null;
    let label = 'none';
    let prob = null;
    if (feats) {
      if (this.classifier === 'mlp' && this.mlp) {
        const r = this.mlp.predict(toVector(feats));
        prob = r.prob;
        label = r.prob >= ACTIONS.mlpMinConfidence ? r.label : 'none';
      } else {
        label = classifyRules(feats);
      }
    }
    const sm = this.sm.update(label, tCb);
    const tCls = performance.now();

    const dt = this.lastT === null ? 1 / 30 : Math.min((tCb - this.lastT) / 1000, 0.2);
    if (this.lastT !== null) this.fps = 0.9 * this.fps + 0.1 * (1000 / Math.max(1, tCb - this.lastT));
    this.lastT = tCb;
    const action = this.controller.update({ lms: filtered, sm, dt, heldMs: this.sm.heldFor(tCb), hands: this.hands, aspect: this.aspect });
    const tApp = performance.now();

    const frame = {
      frameId: this.frameId++,
      t: tCb,
      raw,
      filtered,
      handedness,
      mainSide: this.mainSide,
      hands: this.hands.list().map((s) => ({ side: s.side, present: s.present, raw: s.raw, lms: s.lms, pinching: s.pinching })),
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
      hands: dets.length,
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
