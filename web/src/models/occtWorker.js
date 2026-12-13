// Web Worker that reads STEP / IGES / BREP files with OpenCascade (occt-import-js, WebAssembly),
// so the page does not freeze while a large CAD file is turned into triangles.
// The ~7 MB WASM is loaded the first time a CAD file is opened, from public/occt/.
import { packOcctResult } from './occtPack.js';

let occtPromise = null;

self.onmessage = async (ev) => {
  const { id, base, format, buffer } = ev.data;
  try {
    if (!occtPromise) {
      self.importScripts(`${base}occt-import-js.js`);
      occtPromise = self.occtimportjs({ locateFile: (path) => `${base}${path}` });
    }
    const occt = await occtPromise;
    const meshes = packOcctResult(occt.ReadFile(format, new Uint8Array(buffer), null));
    const transfer = meshes.flatMap((m) => [m.position.buffer, m.index.buffer, ...(m.normal ? [m.normal.buffer] : [])]);
    self.postMessage({ id, ok: true, meshes }, transfer);
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message ?? err) });
  }
};
