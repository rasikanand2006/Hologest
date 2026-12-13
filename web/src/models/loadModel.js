// Opens 3D / CAD model files in the browser. Nothing is uploaded: files are read from disk locally.
//   Mesh formats  : STL, OBJ (+MTL), GLB / GLTF (+BIN, textures, Draco, meshopt), PLY, 3MF, FBX
//   CAD formats   : STEP / STP, IGES / IGS, BREP (OpenCascade, in a Web Worker)
// Native files of SolidWorks, CATIA, Fusion 360 or Inventor cannot be read in a browser; export them
// to STEP (best: keeps exact shapes and colours) or STL first.
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LoadingManager, Mesh, MeshStandardMaterial, Uint32BufferAttribute } from 'three';
import { normalizeModel } from './normalize.js';
import { occtFormat } from './occtPack.js';

export const MODEL_EXTENSIONS = ['stl', 'obj', 'glb', 'gltf', 'ply', '3mf', 'fbx', 'step', 'stp', 'iges', 'igs', 'brep', 'brp'];
// files that come with a model but are not a model themselves
const HELPER_EXTENSIONS = ['mtl', 'bin', 'png', 'jpg', 'jpeg', 'webp', 'ktx2', 'tga', 'bmp'];
export const ACCEPT = [...MODEL_EXTENSIONS, ...HELPER_EXTENSIONS].map((e) => `.${e}`).join(',');

// Most CAD tools and 3D printers use Z as "up"; glTF, OBJ, FBX and PLY normally use Y.
const Z_UP = ['stl', '3mf', 'step', 'stp', 'iges', 'igs', 'brep', 'brp'];

export const ext = (name) => (name.split('.').pop() ?? '').toLowerCase();

/** Which loader a file needs: 'stl' | 'obj' | 'gltf' | 'ply' | '3mf' | 'fbx' | 'occt' | null. */
export function detectFormat(name) {
  const e = ext(name);
  if (occtFormat(e)) return 'occt';
  if (e === 'glb' || e === 'gltf') return 'gltf';
  return ['stl', 'obj', 'ply', '3mf', 'fbx'].includes(e) ? e : null;
}

export function defaultUpAxis(name) {
  return Z_UP.includes(ext(name)) ? 'z' : 'y';
}

/** Of several dropped files (e.g. model.gltf + model.bin + textures), the one to open. */
export function pickMainFile(files) {
  const order = ['gltf', 'glb', 'obj', 'fbx', 'step', 'stp', 'iges', 'igs', 'brep', 'brp', '3mf', 'stl', 'ply'];
  const models = [...files].filter((f) => detectFormat(f.name));
  models.sort((a, b) => order.indexOf(ext(a.name)) - order.indexOf(ext(b.name)));
  return models[0] ?? null;
}

const defaultMaterial = (vertexColors = false) =>
  new MeshStandardMaterial({ color: vertexColors ? 0xffffff : 0xb8c4cf, metalness: 0.15, roughness: 0.55, vertexColors, side: DoubleSide });

// OpenCascade gives colours in linear RGB, which is three.js's working colour space
const colourMaterial = (rgb) =>
  new MeshStandardMaterial({ color: rgb ? new Color().setRGB(rgb[0], rgb[1], rgb[2]) : 0xb8c4cf, metalness: 0.15, roughness: 0.55, side: DoubleSide });

/** Three.js object from packed OpenCascade meshes (see occtPack.js). Keeps the CAD colours. */
export function occtToObject(meshes, name = '') {
  const root = new Group();
  root.name = name;
  for (const m of meshes) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(m.position, 3));
    g.setIndex(new Uint32BufferAttribute(m.index, 1));
    if (m.normal) g.setAttribute('normal', new Float32BufferAttribute(m.normal, 3));
    else g.computeVertexNormals();
    let material;
    const coloured = m.faces.filter((f) => f.color);
    if (coloured.length) {
      // faces with their own colour: one material per colour, as geometry groups
      const mats = [colourMaterial(m.color)];
      const key = new Map();
      for (const f of m.faces) {
        let idx = 0;
        if (f.color) {
          const k = f.color.join(',');
          if (!key.has(k)) {
            key.set(k, mats.length);
            mats.push(colourMaterial(f.color));
          }
          idx = key.get(k);
        }
        g.addGroup(f.first * 3, (f.last - f.first + 1) * 3, idx);
      }
      material = mats;
    } else {
      material = colourMaterial(m.color);
    }
    const mesh = new Mesh(g, material);
    mesh.name = m.name;
    root.add(mesh);
  }
  return root;
}

// ---------------------------------------------------------------- OpenCascade worker
let worker = null;
let nextId = 0;
const waiting = new Map();

function occtBase() {
  return new URL(`${import.meta.env?.BASE_URL ?? './'}occt/`, document.baseURI).href;
}

function readCad(format, buffer) {
  if (!worker) {
    worker = new Worker(new URL('./occtWorker.js', import.meta.url));
    worker.onmessage = (ev) => {
      const w = waiting.get(ev.data.id);
      waiting.delete(ev.data.id);
      if (ev.data.ok) w?.resolve(ev.data.meshes);
      else w?.reject(new Error(ev.data.error));
    };
    worker.onerror = (e) => {
      for (const w of waiting.values()) w.reject(new Error(`CAD reader failed to start: ${e.message ?? 'unknown error'}`));
      waiting.clear();
      worker = null;
    };
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, base: occtBase(), format, buffer }, [buffer]);
  });
}

// ---------------------------------------------------------------- parsing
/**
 * Parse one model file. Loaders are imported only when needed, to keep the app quick to start.
 * @param {string} name file name (for the format)
 * @param {ArrayBuffer} buffer file contents
 * @param {LoadingManager} [manager] resolves files the model refers to (MTL, BIN, textures)
 */
export async function parseModel(name, buffer, manager = new LoadingManager()) {
  const format = detectFormat(name);
  const text = () => new TextDecoder().decode(buffer);
  switch (format) {
    case 'stl': {
      const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
      const g = new STLLoader().parse(buffer);
      if (!g.attributes.normal) g.computeVertexNormals();
      return new Mesh(g, defaultMaterial(!!g.attributes.color));
    }
    case 'ply': {
      const { PLYLoader } = await import('three/examples/jsm/loaders/PLYLoader.js');
      const g = new PLYLoader().parse(buffer);
      if (!g.attributes.normal) g.computeVertexNormals();
      return new Mesh(g, defaultMaterial(!!g.attributes.color));
    }
    case 'obj': {
      const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
      const loader = new OBJLoader(manager);
      const src = text();
      const mtlName = src.match(/^mtllib\s+(.+)$/m)?.[1]?.trim();
      if (mtlName && manager.has?.(mtlName)) {
        const { MTLLoader } = await import('three/examples/jsm/loaders/MTLLoader.js');
        const mats = await new MTLLoader(manager).loadAsync(mtlName);
        mats.preload();
        loader.setMaterials(mats);
      }
      const obj = loader.parse(src);
      if (!mtlName || !manager.has?.(mtlName)) obj.traverse((m) => m.isMesh && (m.material = defaultMaterial()));
      return obj;
    }
    case 'gltf': {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const { DRACOLoader } = await import('three/examples/jsm/loaders/DRACOLoader.js');
      const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
      const loader = new GLTFLoader(manager);
      const draco = new DRACOLoader();
      draco.setDecoderPath(new URL(`${import.meta.env?.BASE_URL ?? './'}draco/`, document.baseURI).href);
      loader.setDRACOLoader(draco);
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(buffer, '');
      draco.dispose();
      return gltf.scene;
    }
    case '3mf': {
      const { ThreeMFLoader } = await import('three/examples/jsm/loaders/3MFLoader.js');
      return new ThreeMFLoader(manager).parse(buffer);
    }
    case 'fbx': {
      const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
      return new FBXLoader(manager).parse(buffer, '');
    }
    case 'occt':
      return occtToObject(await readCad(occtFormat(ext(name)), buffer), name);
    default:
      throw new Error(`"${name}" is not a supported model file. Use ${MODEL_EXTENSIONS.join(', ')}.`);
  }
}

/** A LoadingManager that finds files the model refers to among the files the user picked. */
export function managerFor(files) {
  const urls = new Map();
  for (const f of files) urls.set(f.name.toLowerCase(), URL.createObjectURL(f));
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;
    const base = decodeURIComponent(url).split(/[\\/]/).pop().toLowerCase();
    return urls.get(base) ?? url;
  });
  manager.has = (name) => urls.has(name.split(/[\\/]/).pop().toLowerCase());
  manager.revoke = () => {
    for (const u of urls.values()) URL.revokeObjectURL(u);
  };
  return manager;
}

/**
 * Open the model among `files` (a FileList or File[]), fit it to the scene.
 * @returns {Promise<{object: Group, info: {name:string, format:string, triangles:number, ms:number, upAxis:string, dims:object}}>}
 */
export async function loadModelFiles(files) {
  const list = [...files];
  const main = pickMainFile(list);
  if (!main) throw new Error(`No model file found. Supported: ${MODEL_EXTENSIONS.join(', ')}.`);
  const t0 = performance.now();
  const manager = managerFor(list);
  try {
    const raw = await parseModel(main.name, await main.arrayBuffer(), manager);
    const upAxis = defaultUpAxis(main.name);
    const object = normalizeModel(raw, { upAxis });
    const info = {
      name: main.name,
      format: ext(main.name).toUpperCase(),
      triangles: object.userData.triangles,
      ms: performance.now() - t0,
      upAxis,
      dims: object.userData.dims,
    };
    return { object, info };
  } finally {
    // textures are uploaded when first drawn, so keep the blob URLs a little longer
    setTimeout(() => manager.revoke(), 30000);
  }
}

/** Open a model from a URL (used for the bundled samples). */
export async function loadModelUrl(url, name = url.split('/').pop()) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not fetch ${url}: ${res.status}`);
  const blob = await res.blob();
  return loadModelFiles([new File([blob], name)]);
}
