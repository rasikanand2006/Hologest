// Copies the MediaPipe WASM runtime into public/ and downloads the hand model.
// Runs automatically after `npm install` (see package.json "postinstall").
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSrc = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const wasmDst = join(root, 'public', 'mediapipe', 'wasm');
const modelDst = join(root, 'public', 'models', 'hand_landmarker.task');
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

mkdirSync(wasmDst, { recursive: true });
cpSync(wasmSrc, wasmDst, { recursive: true });
console.log('MediaPipe WASM copied to public/mediapipe/wasm');

// OpenCascade (occt-import-js) for STEP / IGES / BREP files; loaded only when such a file is opened.
const occtSrc = join(root, 'node_modules', 'occt-import-js', 'dist');
const occtDst = join(root, 'public', 'occt');
mkdirSync(occtDst, { recursive: true });
for (const f of ['occt-import-js.js', 'occt-import-js.wasm', 'license.occt-import-js.txt', 'license.occt.txt']) {
  cpSync(join(occtSrc, f), join(occtDst, f));
}
console.log('OpenCascade CAD reader copied to public/occt');

// Draco decoder for compressed glTF models
cpSync(join(root, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'draco', 'gltf'), join(root, 'public', 'draco'), { recursive: true });
console.log('Draco decoder copied to public/draco');

if (!existsSync(modelDst)) {
  mkdirSync(dirname(modelDst), { recursive: true });
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Model download failed: ${res.status}`);
  writeFileSync(modelDst, Buffer.from(await res.arrayBuffer()));
  console.log('Hand landmarker model downloaded to public/models');
} else {
  console.log('Hand landmarker model already present');
}
