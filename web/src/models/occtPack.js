// Turns the result of occt-import-js (OpenCascade) into compact typed arrays.
// Shared by the browser worker and the Node tests; no three.js here, so the worker stays small.

export function packOcctResult(result) {
  if (!result?.success) throw new Error('OpenCascade could not read this file (is it a valid STEP/IGES/BREP file?)');
  const meshes = result.meshes.map((m) => ({
    name: m.name ?? '',
    color: m.color ?? null,
    faces: (m.brep_faces ?? []).map((f) => ({ first: f.first, last: f.last, color: f.color ?? null })),
    position: Float32Array.from(m.attributes.position.array),
    normal: m.attributes.normal ? Float32Array.from(m.attributes.normal.array) : null,
    index: Uint32Array.from(m.index.array),
  }));
  if (meshes.length === 0) throw new Error('The file has no solid or surface geometry to show');
  return meshes;
}

/** occt-import-js format name for a file extension, or null. */
export function occtFormat(ext) {
  return { step: 'step', stp: 'step', iges: 'iges', igs: 'iges', brep: 'brep', brp: 'brep' }[ext] ?? null;
}
