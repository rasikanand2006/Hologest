import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3, BoxGeometry, Mesh, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { countTriangles } from '../src/models/count.js';
import { defaultUpAxis, detectFormat, occtToObject, parseModel, pickMainFile } from '../src/models/loadModel.js';
import { normalizeModel, setUpAxis } from '../src/models/normalize.js';
import { occtFormat, packOcctResult } from '../src/models/occtPack.js';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const buf = (p) => {
  const b = readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

describe('file formats', () => {
  it('detects the loader from the extension', () => {
    expect(detectFormat('Part.STEP')).toBe('occt');
    expect(detectFormat('a.stp')).toBe('occt');
    expect(detectFormat('a.igs')).toBe('occt');
    expect(detectFormat('a.glb')).toBe('gltf');
    expect(detectFormat('a.stl')).toBe('stl');
    expect(detectFormat('a.3mf')).toBe('3mf');
    expect(detectFormat('a.mtl')).toBe(null);
    expect(detectFormat('a.sldprt')).toBe(null);
    expect(occtFormat('igs')).toBe('iges');
  });

  it('picks the model among helper files', () => {
    const files = [{ name: 'tex.png' }, { name: 'car.bin' }, { name: 'car.gltf' }];
    expect(pickMainFile(files).name).toBe('car.gltf');
    expect(pickMainFile([{ name: 'a.mtl' }, { name: 'a.obj' }]).name).toBe('a.obj');
    expect(pickMainFile([{ name: 'readme.txt' }])).toBe(null);
  });

  it('CAD and print formats are Z-up, others Y-up', () => {
    expect(defaultUpAxis('a.step')).toBe('z');
    expect(defaultUpAxis('a.stl')).toBe('z');
    expect(defaultUpAxis('a.glb')).toBe('y');
  });
});

describe('normalizeModel', () => {
  it('centres the model and scales its largest side to 2', () => {
    const mesh = new Mesh(new BoxGeometry(10, 4, 2));
    mesh.position.set(100, 50, -20);
    const w = normalizeModel(mesh, { upAxis: 'y' });
    const box = new Box3().setFromObject(w);
    const c = box.getCenter(new Vector3());
    const s = box.getSize(new Vector3());
    expect(c.length()).toBeCloseTo(0, 6);
    expect(s.x).toBeCloseTo(2, 6);
    expect(s.y).toBeCloseTo(0.8, 6);
    expect(w.userData.triangles).toBe(12);
    expect(mesh.position.x).toBe(100); // the loaded object itself is not changed
  });

  it('Z-up turns the file’s Z axis to point up, and can be changed back', () => {
    const w = normalizeModel(new Mesh(new BoxGeometry(2, 2, 10)), { upAxis: 'z' });
    let s = new Box3().setFromObject(w).getSize(new Vector3());
    expect(s.y).toBeCloseTo(2, 6); // the long Z side is now vertical
    setUpAxis(w, 'y');
    s = new Box3().setFromObject(w).getSize(new Vector3());
    expect(s.z).toBeCloseTo(2, 6);
    expect(new Box3().setFromObject(w).getCenter(new Vector3()).length()).toBeCloseTo(0, 6);
  });
});

describe('mesh loaders (Node)', () => {
  it('reads the sample STL', async () => {
    const obj = await parseModel('plate.stl', buf(join(web, 'public', 'samples', 'plate.stl')));
    expect(countTriangles(obj)).toBeGreaterThan(1000);
  });

  it('reads an OBJ', async () => {
    const src = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 2 3\nf 1 2 4\n';
    const obj = await parseModel('t.obj', new TextEncoder().encode(src).buffer);
    expect(countTriangles(obj)).toBe(2);
  });

  it('rejects unknown files with a clear message', async () => {
    await expect(parseModel('part.sldprt', new ArrayBuffer(4))).rejects.toThrow(/not a supported/);
  });
});

describe('CAD files through OpenCascade (occt-import-js)', () => {
  let occt;
  beforeAll(async () => {
    occt = await createRequire(import.meta.url)('occt-import-js')();
  }, 60000);

  it('reads our sample STEP bracket with its colour', () => {
    const meshes = packOcctResult(occt.ReadFile('step', new Uint8Array(buf(join(web, 'public', 'samples', 'bracket.step'))), null));
    const obj = occtToObject(meshes, 'bracket.step');
    expect(countTriangles(obj)).toBeGreaterThan(10);
    const m = obj.children[0].material;
    const c = Array.isArray(m) ? m[0].color : m.color;
    expect(c.b).toBeGreaterThan(c.r); // light steel blue
    const w = normalizeModel(obj, { upAxis: 'z' });
    expect(w.userData.dims.x).toBeCloseTo(60, 3); // millimetres from the file
  });

  const iges = join(web, 'node_modules', 'occt-import-js', 'test', 'testfiles', 'cube-10x10mm', 'Cube 10x10.igs');
  it.skipIf(!existsSync(iges))('reads an IGES file', () => {
    const meshes = packOcctResult(occt.ReadFile('iges', new Uint8Array(buf(iges)), null));
    expect(countTriangles(occtToObject(meshes))).toBe(12);
  });

  it('gives a clear error for a broken file', () => {
    expect(() => packOcctResult(occt.ReadFile('step', new TextEncoder().encode('not a step file'), null))).toThrow(/could not read/);
  });
});
