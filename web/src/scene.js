// Three.js "holographic" scene: a glowing, see-through object above a projector ring.
// The look copies a holographic display (like the tabletop in [16]) without special hardware.
import * as THREE from 'three';

const holoVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    vPos = position;
    gl_Position = projectionMatrix * mv;
  }
`;

const holoFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uGlow;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vPos;
  void main() {
    float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.0);
    float scan = 0.5 + 0.5 * sin(vPos.y * 28.0 - uTime * 3.0);
    float flicker = 0.94 + 0.06 * sin(uTime * 17.0);
    vec3 col = uColor * (0.18 + 1.3 * fres + 0.12 * scan) * uGlow * flicker;
    float alpha = clamp((0.12 + 0.85 * fres + 0.08 * scan) * uGlow, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

const COLORS = { normal: new THREE.Color(0x46d9ff), grab: new THREE.Color(0x7dffb2), target: new THREE.Color(0xff5fd2) };

function makeGeometry(name) {
  switch (name) {
    case 'knot':
      return new THREE.TorusKnotGeometry(0.75, 0.24, 160, 20);
    case 'cube':
      return new THREE.BoxGeometry(1.3, 1.3, 1.3, 4, 4, 4);
    case 'arrow': {
      // asymmetric shape, so a rotation is easy to see (used in the study task)
      const shape = new THREE.Shape();
      shape.moveTo(-0.9, -0.25);
      shape.lineTo(0.2, -0.25);
      shape.lineTo(0.2, -0.6);
      shape.lineTo(0.95, 0);
      shape.lineTo(0.2, 0.6);
      shape.lineTo(0.2, 0.25);
      shape.lineTo(-0.9, 0.25);
      shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05 });
      g.center();
      g.rotateX(-Math.PI / 2); // lies flat, points along +x; yaw rotations are clearly visible
      return g;
    }
    default:
      return new THREE.IcosahedronGeometry(1, 1);
  }
}

class Hologram extends THREE.Group {
  constructor(color, opacityScale = 1) {
    super();
    this.uniforms = {
      uColor: { value: color.clone() },
      uTime: { value: 0 },
      uGlow: { value: opacityScale },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: holoVertex,
      fragmentShader: holoFragment,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lineMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.35 * opacityScale, blending: THREE.AdditiveBlending });
    this.setShape('ico');
  }

  setShape(name) {
    this.shape = name;
    this.clear();
    const geo = makeGeometry(name);
    this.add(new THREE.Mesh(geo, this.material));
    this.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), this.lineMaterial));
  }
}

export class HoloScene {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x05070d, 0.06);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    this.camera.position.set(0, 0.6, 6);
    this.camera.lookAt(0, 0, 0);

    this.holo = new Hologram(COLORS.normal);
    this.scene.add(this.holo);
    this.target = new Hologram(COLORS.target, 0.45);
    this.target.visible = false;
    this.scene.add(this.target);

    this.addProjector();
    this.addParticles();

    // pose state: actions set targets, update() eases towards them
    this.goal = { pos: new THREE.Vector3(), rotY: 0, scale: 1 };
    this.grabbed = false;
    this.clock = new THREE.Clock();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.raycaster = new THREE.Raycaster();

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
  }

  addProjector() {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.2, 1.32, 96),
      new THREE.MeshBasicMaterial({ color: 0x46d9ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -1.9;
    this.scene.add(ring);
    const inner = new THREE.Mesh(
      new THREE.CircleGeometry(1.2, 96),
      new THREE.MeshBasicMaterial({ color: 0x0b3550, transparent: true, opacity: 0.5 }),
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = -1.91;
    this.scene.add(inner);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.25, 3.8, 64, 1, true),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: 'varying float vY; void main(){ float a = 0.10*(1.0-(vY+1.9)/3.8); gl_FragColor = vec4(0.27,0.85,1.0,a);}',
      }),
    );
    this.scene.add(beam);
    const grid = new THREE.PolarGridHelper(4, 16, 8, 64, 0x0f3a55, 0x0f3a55);
    grid.position.y = -1.92;
    this.scene.add(grid);
  }

  addParticles() {
    const n = 400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(Math.random()) * 1.2;
      const a = Math.random() * Math.PI * 2;
      pos.set([Math.cos(a) * r, -1.9 + Math.random() * 3.8, Math.sin(a) * r], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.particles = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0x6fe3ff, size: 0.025, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.scene.add(this.particles);
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Screen point (0..1, 0..1 from top-left) to a point on the z=0 plane. */
  screenToWorld(sx, sy) {
    this.raycaster.setFromCamera(new THREE.Vector2(sx * 2 - 1, -(sy * 2 - 1)), this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.plane, out) ?? out.set(0, 0, 0);
  }

  setShape(name) {
    this.holo.setShape(name);
  }

  setGrab(on) {
    this.grabbed = on;
    this.holo.uniforms.uColor.value.copy(on ? COLORS.grab : COLORS.normal);
    this.holo.lineMaterial.color.copy(on ? COLORS.grab : COLORS.normal);
  }

  rotateBy(rad) {
    this.goal.rotY += rad;
  }

  zoomBy(factor, min, max) {
    this.goal.scale = THREE.MathUtils.clamp(this.goal.scale * factor, min, max);
  }

  moveTo(v) {
    this.goal.pos.set(THREE.MathUtils.clamp(v.x, -2.6, 2.6), THREE.MathUtils.clamp(v.y, -1.5, 1.8), 0);
  }

  resetPose() {
    this.goal.pos.set(0, 0, 0);
    this.goal.rotY = 0;
    this.goal.scale = 1;
  }

  /** Pose of the object as the user sees it now (for the study task). */
  pose() {
    return { pos: this.holo.position.clone(), rotY: this.holo.rotation.y, scale: this.holo.scale.x };
  }

  setTarget(t) {
    if (!t) {
      this.target.visible = false;
      return;
    }
    this.target.setShape(this.holo.shape);
    this.target.visible = true;
    this.target.position.copy(t.pos);
    this.target.rotation.y = t.rotY;
    this.target.scale.setScalar(t.scale);
  }

  /** Ease the object towards its goal pose and render one frame. */
  render() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const t = this.clock.elapsedTime;
    const k = 1 - Math.exp(-dt * 14); // fast easing; position follows the hand closely
    const kr = 1 - Math.exp(-dt * 8);
    this.holo.position.lerp(this.goal.pos, k);
    this.holo.rotation.y += (this.goal.rotY - this.holo.rotation.y) * kr;
    const s = this.holo.scale.x + (this.goal.scale - this.holo.scale.x) * k;
    this.holo.scale.setScalar(s);
    if (!this.grabbed) this.holo.rotation.x = Math.sin(t * 0.6) * 0.06; // gentle idle float
    this.holo.uniforms.uTime.value = t;
    this.target.uniforms.uTime.value = t;
    this.particles.rotation.y = t * 0.05;
    this.renderer.render(this.scene, this.camera);
  }
}
