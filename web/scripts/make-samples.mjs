// Makes the two sample models in public/samples/ (our own, so there is no licence question):
//   plate.stl    a mounting plate with four holes and a slot (mesh, binary STL)
//   bracket.step an L-bracket with a chamfer, as an exact B-rep solid with a colour (STEP AP214)
// Usage: node scripts/make-samples.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'samples');
mkdirSync(out, { recursive: true });

// ---------------------------------------------------------------- STL: plate with holes and a slot (mm)
{
  const w = 80;
  const h = 50;
  const r = 6;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  for (const [x, y] of [[-30, -17], [30, -17], [-30, 17], [30, 17]]) {
    const hole = new THREE.Path();
    hole.absarc(x, y, 3.5, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const slot = new THREE.Path();
  slot.moveTo(-12, -4);
  slot.lineTo(12, -4);
  slot.absarc(12, 0, 4, -Math.PI / 2, Math.PI / 2, false);
  slot.lineTo(-12, 4);
  slot.absarc(-12, 0, 4, Math.PI / 2, (3 * Math.PI) / 2, false);
  shape.holes.push(slot);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 6, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelSegments: 2, curveSegments: 24 });
  const dv = new STLExporter().parse(new THREE.Mesh(geo), { binary: true });
  writeFileSync(join(out, 'plate.stl'), new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
  console.log('wrote samples/plate.stl', geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3, 'triangles');
}

// ---------------------------------------------------------------- STEP: L-bracket prism (mm)
{
  // profile in the XY plane, counter-clockwise; extruded along Z
  const P = [[0, 0], [60, 0], [60, 8], [16, 8], [8, 16], [8, 50], [0, 50]];
  const H = 30;
  const n = P.length;
  const lines = [];
  let id = 0;
  const e = (txt) => {
    lines.push(`#${++id}=${txt};`);
    return `#${id}`;
  };
  const f = (x) => (Number.isInteger(x) ? `${x}.` : `${x}`);
  const pt = (x, y, z) => e(`CARTESIAN_POINT('',(${f(x)},${f(y)},${f(z)}))`);
  const dir = (x, y, z) => e(`DIRECTION('',(${f(x)},${f(y)},${f(z)}))`);

  const appCtx = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${appCtx})`);
  const prodCtx = e(`PRODUCT_CONTEXT('',${appCtx},'mechanical')`);
  const prod = e(`PRODUCT('bracket','HoloGest sample bracket','',(${prodCtx}))`);
  const pdf = e(`PRODUCT_DEFINITION_FORMATION('','',${prod})`);
  const pdCtx = e(`PRODUCT_DEFINITION_CONTEXT('part definition',${appCtx},'design')`);
  const pd = e(`PRODUCT_DEFINITION('design','',${pdf},${pdCtx})`);
  const pds = e(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
  const lu = e('(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))');
  const au = e('(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))');
  const su = e('(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())');
  const unc = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${lu},'distance_accuracy_value','confusion accuracy')`);
  const ctx = e(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${lu},${au},${su}))REPRESENTATION_CONTEXT('Context3D','3D Context'))`);

  // vertices
  const vb = P.map(([x, y]) => e(`VERTEX_POINT('',${pt(x, y, 0)})`));
  const vt = P.map(([x, y]) => e(`VERTEX_POINT('',${pt(x, y, H)})`));
  const edge = (a, b, va, vb2) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const d = dir((b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len);
    const line = e(`LINE('',${pt(...a)},${e(`VECTOR('',${d},${f(len)})`)})`);
    return e(`EDGE_CURVE('',${va},${vb2},${line},.T.)`);
  };
  const B = [];
  const T = [];
  const V = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    B.push(edge([...P[i], 0], [...P[j], 0], vb[i], vb[j]));
    T.push(edge([...P[i], H], [...P[j], H], vt[i], vt[j]));
    V.push(edge([...P[i], 0], [...P[i], H], vb[i], vt[i]));
  }
  const oe = (edg, same) => e(`ORIENTED_EDGE('',*,*,${edg},${same ? '.T.' : '.F.'})`);
  const face = (oriented, origin, normal, ref) => {
    const loop = e(`EDGE_LOOP('',(${oriented.join(',')}))`);
    const bound = e(`FACE_OUTER_BOUND('',${loop},.T.)`);
    const plane = e(`PLANE('',${e(`AXIS2_PLACEMENT_3D('',${pt(...origin)},${dir(...normal)},${dir(...ref)})`)})`);
    return e(`ADVANCED_FACE('',(${bound}),${plane},.T.)`);
  };
  const faces = [];
  faces.push(face(T.map((t) => oe(t, true)), [...P[0], H], [0, 0, 1], [1, 0, 0])); // top
  faces.push(face([...B].reverse().map((b) => oe(b, false)), [...P[0], 0], [0, 0, -1], [1, 0, 0])); // bottom
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = P[j][0] - P[i][0];
    const dy = P[j][1] - P[i][1];
    const len = Math.hypot(dx, dy);
    faces.push(face([oe(B[i], true), oe(V[j], true), oe(T[i], false), oe(V[i], false)], [...P[i], 0], [dy / len, -dx / len, 0], [dx / len, dy / len, 0]));
  }
  const shell = e(`CLOSED_SHELL('',(${faces.join(',')}))`);
  const solid = e(`MANIFOLD_SOLID_BREP('bracket',${shell})`);
  const origin = e(`AXIS2_PLACEMENT_3D('',${pt(0, 0, 0)},${dir(0, 0, 1)},${dir(1, 0, 0)})`);
  const rep = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('bracket',(${origin},${solid}),${ctx})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);
  // colour of the solid (light steel blue), to show that CAD colours are kept
  const col = e("COLOUR_RGB('',0.55,0.68,0.85)");
  const fasc = e(`FILL_AREA_STYLE_COLOUR('',${col})`);
  const fas = e(`FILL_AREA_STYLE('',(${fasc}))`);
  const ssfa = e(`SURFACE_STYLE_FILL_AREA(${fas})`);
  const sss = e(`SURFACE_SIDE_STYLE('',(${ssfa}))`);
  const ssu = e(`SURFACE_STYLE_USAGE(.BOTH.,${sss})`);
  const psa = e(`PRESENTATION_STYLE_ASSIGNMENT((${ssu}))`);
  const si = e(`STYLED_ITEM('color',(${psa}),${solid})`);
  e(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${si}),${ctx})`);

  const step = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('HoloGest sample part: L-bracket'),'2;1');",
    "FILE_NAME('bracket.step','2026-12-13T00:00:00',('HoloGest'),('HoloGest'),'make-samples.mjs','HoloGest','');",
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    'ENDSEC;',
    'DATA;',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;',
    '',
  ].join('\n');
  writeFileSync(join(out, 'bracket.step'), step);
  console.log('wrote samples/bracket.step', id, 'entities');
}
