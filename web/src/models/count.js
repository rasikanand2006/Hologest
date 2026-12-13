/** Number of triangles in all meshes under `obj`. */
export function countTriangles(obj) {
  let n = 0;
  obj.traverse((m) => {
    if (m.isMesh && m.geometry) {
      const g = m.geometry;
      n += (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3;
    }
  });
  return Math.round(n);
}
