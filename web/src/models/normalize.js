// Makes any loaded model fit the scene: centred on its middle (so it turns about its centre),
// scaled so its largest side is `size` units, and turned so that "up" in the file is up on screen.
// Structure: wrapper (scale) > orient (up-axis turn + centring) > the loaded object (left untouched).
import { Box3, Group, Vector3 } from 'three';
import { countTriangles } from './count.js';

export function normalizeModel(object, { upAxis = 'y', size = 2 } = {}) {
  const orient = new Group();
  orient.add(object);
  const wrapper = new Group();
  wrapper.add(orient);
  wrapper.userData.orient = orient;
  wrapper.userData.size = size;
  setUpAxis(wrapper, upAxis);
  return wrapper;
}

/** Change which axis of the file points up ('y' or 'z'), and fit the model again. */
export function setUpAxis(wrapper, upAxis) {
  const orient = wrapper.userData.orient;
  orient.position.set(0, 0, 0);
  orient.rotation.set(upAxis === 'z' ? -Math.PI / 2 : 0, 0, 0);
  wrapper.scale.setScalar(1);
  wrapper.updateMatrixWorld(true);
  // box in wrapper space (wrapper is the root here, so world space = wrapper space)
  const box = new Box3().setFromObject(orient, true);
  const centre = box.getCenter(new Vector3());
  const dims = box.getSize(new Vector3());
  const largest = Math.max(dims.x, dims.y, dims.z) || 1;
  orient.position.sub(centre);
  wrapper.scale.setScalar(wrapper.userData.size / largest);
  wrapper.updateMatrixWorld(true);
  wrapper.userData.upAxis = upAxis;
  wrapper.userData.dims = dims; // size in the file's own units (after the up-axis turn)
  wrapper.userData.triangles = countTriangles(wrapper);
  return wrapper;
}
