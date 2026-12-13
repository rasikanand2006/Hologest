// MediaPipe HandLandmarker (Tasks Vision): palm detector + 21-point landmark model, as in [1].
// Runs in the browser through WebAssembly, on the GPU (WebGL) when possible.
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const BASE = import.meta.env.BASE_URL;
let filesetPromise = null;

export async function createTracker({ delegate = 'GPU', numHands = 1 } = {}) {
  filesetPromise ??= FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`);
  const fileset = await filesetPromise;
  const make = (d) =>
    HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${BASE}models/hand_landmarker.task`, delegate: d },
      runningMode: 'VIDEO',
      numHands,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  try {
    const landmarker = await make(delegate);
    return { landmarker, delegate, numHands };
  } catch (err) {
    if (delegate === 'GPU') {
      console.warn('GPU delegate failed, falling back to CPU', err);
      return { landmarker: await make('CPU'), delegate: 'CPU', numHands };
    }
    throw err;
  }
}
