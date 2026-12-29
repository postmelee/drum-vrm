import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { dark, Hardware, silver, V } from './hardware';
import { machine } from './craft';
import { gaugeRadius, stringY } from './neck';

const steel = 0xa4a5a5,
  bright = 0xe1e1dc,
  black = 0x151519;
// Share these edges with the guard cutouts and lacquer occlusion map.
export const ashtray = { end: -17.75, front: 69.8, halfWidth: 37.7 };
export const panel = { a: -69.15, b: 58.15, r: 16, y: -84.3 };
const mm = 0.001;
const point = (x: number, y: number, z: number) => V(x * mm, y * mm, z * mm).toArray();

function disc(
  h: Hardware,
  x: number,
  y: number,
  z: number,
  r: number,
  depth: number,
  color: number,
  top = r,
) {
  h.disc(
    x * mm,
    y * mm,
    z * mm,
    r * mm,
    depth * mm,
    color,
    color === black ? 'satin' : 'nickel',
    20,
    top * mm,
  );
}

// Rounded-end stampings, dimensioned in mm before unit conversion.
function stamping(
  h: Hardware,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  edge: number,
  color: number,
  angle = 0,
) {
  const r = width * 0.5 - edge,
    end = (height - width) * 0.5;
  const shape = new THREE.Shape();
  shape.absarc(0, end, r, 0, Math.PI, false);
  shape.absarc(0, -end, r, Math.PI, Math.PI * 2, false);
  shape.closePath();
  const plate = new THREE.ExtrudeGeometry(shape, {
    bevelSize: edge,
    bevelThickness: edge,
    bevelSegments: 3,
    depth: depth - 2 * edge,
    curveSegments: 8,
  });
  const g = toCreasedNormals(plate, 0.86);
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const face = p.getZ(i);
    if (face < -edge + 0.001) n.setXYZ(i, 0, 0, -1);
    if (face > depth - edge - 0.001) {
      // Lightly crowned metal stampings pick up a changing band of light
      // across their short axis. The black fibre plates remain flat.
      const k = color === black ? 0 : 1;
      const a = (k * p.getX(i) * 0.22) / width,
        b = (k * p.getY(i) * 0.084) / height;
      n.setXYZ(i, a, b, Math.sqrt(1 - a * a - b * b));
    }
  }
  g.rotateZ(angle)
    .translate(x, y, z + edge)
    .scale(mm, mm, mm);
  h.add(g, color, color === black ? 'trim' : 'nickel');
}

export function neckPickup(h: Hardware, x: number) {
  stamping(h, x, 0, -14, 15.9, 68, 2.65, 0.2, black);
  stamping(h, x, 0, -12, 14.2, 66, 8.75, 2.3, bright);
}

// Diamond knurl in geometry. Adjacent rows are staggered by half a tooth.
// Each facet catches a different reflection as the performer turns.
function knob(h: Hardware, x: number, y: number) {
  disc(h, x, y, -12.2, 9.9, 1.2, black);
  disc(h, x, y, -10.4, 9.35, 2.8, steel, 9.7);
  const vertices: number[] = [],
    teeth = 40,
    rows = 8;
  const p = (row: number, i: number, r: number) => {
    const a = (Math.PI * (i + (row % 2) * 0.5) * 2) / teeth;
    return point(x + r * Math.cos(a), y + r * Math.sin(a), -9.1 + 1.45 * row);
  };
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < teeth; i++) {
      const a = p(row, i, 9.52),
        b = p(row, i + 1, 9.52);
      const c = p(row + 1, i + (row % 2), 9.52);
      const d = p(row + 1, i + (row % 2) - 1, 9.52);
      const tip = p(row + 0.5, i, 9.91);
      vertices.push(...a, ...b, ...tip, ...b, ...c, ...tip, ...c, ...d, ...tip, ...d, ...a, ...tip);
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  shell.computeVertexNormals();
  h.add(shell, silver, 'nickel');
  const profile = [
    [9.7, 2.4],
    [9.7, 4.35],
    [9.64, 4.91],
    [9.29, 5.42],
    [8.8, 5.63],
    [7.6, 5.8],
    [5.25, 5.95],
    [1, 6.03],
    [0, 6.03],
  ];
  const crown = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    32,
  );
  h.add(
    crown
      .rotateX(Math.PI / 2)
      .translate(x, y, 0)
      .scale(mm, mm, mm),
    silver,
    'nickel',
  );
  const set = (r: number) => point(x + r * Math.cos(x), y - r * Math.abs(Math.sin(x)), -3.3);
  h.rod(set(9.42), set(10), 0.00215, steel, 'nickel', 14);
  h.rod(set(9.98), set(10.1), 0.00137, dark, 'satin', 6);
}

export function controls(h: Hardware) {
  const { a, b, r, y } = panel,
    { screw } = machine(h);
  const lever = 37.7;
  stamping(h, (a + b) / 2, y, -14, 2 * r, b - a + 2 * r, 1.28, 0.38, silver, Math.PI / 2);
  for (const x of [a - 10.45, b + 10.45, lever - 20.65, lever + 20.65]) screw(x, y, -12.76, 2.55);
  for (const x of [-62.1, -1.1]) knob(h, x, y);
  stamping(h, lever, y, -12.8, 2.45, 30, 0.42, 0.15, black, Math.PI / 2);
  // Three-way selector at centre. The dark top hat has a flared brim.
  h.add(new THREE.BoxGeometry(5, 1.5, 14).translate(lever, y, -6.6).scale(mm, mm, mm), steel, 'nickel');
  const profile = [
    [0, 0],
    [7.3, 0],
    [8.1, 0.5],
    [8.2, 1.5],
    [7.9, 2.1],
    [5.8, 2.4],
    [5.3, 3],
    [4.65, 10.4],
    [4.15, 11.0],
    [0, 11.2],
  ];
  const hat = new THREE.LatheGeometry(
    profile.map(([r, z]) => new THREE.Vector2(r, z)),
    24,
  );
  h.add(
    hat
      .rotateX(Math.PI / 2)
      .translate(lever, y, -1.8)
      .scale(mm, mm, mm),
    black,
    'trim',
  );
}

function bridgePickup(h: Hardware, scale: number) {
  const angle = -0.383,
    x = 43.8,
    { screw } = machine(h);
  stamping(h, x, 0, -12.9, 19.6, 72, 0.7, 0.28, black, angle);
  stamping(h, x, 0, -12.5, 15.7, 68, 6.9, 0.7, 0xbfb099, angle);
  stamping(h, x, 0, -6.1, 17.2, 70, 1.72, 0.32, black, angle);
  for (let i = 1; i <= 6; i++) {
    // Intersect the sloped bobbin axis with the actual taper of this course.
    const courseAt = (u: number) => stringY(6, i, u * mm, scale) / mm;
    const px = x - Math.tan(angle) * courseAt(x - Math.tan(angle) * courseAt(x));
    const y = courseAt(px);
    const lift = [0.56, 0.86, 1.18, 1.29, 0.32, 0.65][i - 1];
    disc(h, px, y, -4.48, 2.68, 0.3, 0x302d2b);
    disc(h, px, y, -4.38 + lift / 2, 2.41, lift, steel, 2.32);
  }
  for (const [px, py] of [
    [60, -6],
    [37, 28],
    [20, -19],
  ])
    screw(px, py, -12.65, 2.75);
}

// Model the spring, intonation screw and threaded steel barrel as separate
// surfaces. The paired strings share a saddle, with the crown at X = 0.
function saddle(h: Hardware, y: number, low: number, high: number) {
  // Ten revolutions between paired strings. The angular phase runs all
  // the way around the barrel, including the ends of the cut thread.
  const pitch = 1.06,
    height = 19.5 * pitch;
  const barrel = new THREE.CylinderGeometry(3.55, 3.55, height, 16, 78);
  const p = barrel.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = p.getY(i),
      w = p.getZ(i);
    const phase = (2 * Math.PI * v) / pitch - Math.atan2(u, w);
    const f = (3.42 + 0.13 * Math.cos(phase)) / 3.55;
    p.setXYZ(i, f * u, v, f * w);
  }
  barrel.computeVertexNormals();
  const z = -3.55 - (low + high) / 2;
  const tilt = Math.atan2(high - low, 10 * pitch);
  h.add(barrel.rotateX(tilt).translate(0, y, z).scale(mm, mm, mm), steel, 'nickel');
  for (const dy of [-8.45, 8.45]) {
    disc(h, 0, y + dy, -6.81, 1.36, 11.66, steel);
    disc(h, 0, y + dy, -0.81, 1.46, 0.56, silver);
    h.disc(...point(0, y + dy, -0.47), 0.00076, 0.00016, dark, 'satin', 6);
  }
  const wall = ashtray.end;
  h.rod(point(wall - 1, y, z), point(7, y, z), 0.00141, steel, 'nickel', 12);
  h.rod(point(wall - 2, y, z), point(wall + 1, y, z), 0.00243, bright, 'nickel', 14, 0.0029);
  for (const a of [0, Math.PI / 2])
    h.add(
      new THREE.BoxGeometry(0.25, 3.5, 0.6)
        .rotateX(a)
        .translate(wall - 2, y, z)
        .scale(mm, mm, mm),
      dark,
    );
  const coil = Array.from({ length: 81 }, (_, i) => {
    const angle = (i * Math.PI) / 8;
    return V(wall + 1.6 + i * 0.157, y + 2.35 * Math.sin(angle), z + 2.35 * Math.cos(angle));
  });
  h.add(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 64, 0.53, 5).scale(mm, mm, mm),
    silver,
    'nickel',
  );
}

export function bridge(h: Hardware, scale: number) {
  const { block, screw } = machine(h);
  const { end, front, halfWidth } = ashtray,
    width = 2 * halfWidth,
    length = front - end,
    x = (end + front) / 2;
  block(x, 0, -13.3, length, width, 1.4, silver, 0.6);
  block(end + 0.8, 0, -7, 1.6, width - 0.5, 12.3, silver, 0.6);
  for (const side of [-1, 1])
    block(x, (halfWidth - 0.75) * side, -8.89, length - 0.2, 1.5, 9.44, silver, 0.7);
  for (const y of [-25.2, -8.4, 8.4, 25.2]) screw(8.7, y, -12.64, 3.3);
  bridgePickup(h, scale);
  for (let i = 1; i <= 6; i++) {
    const y = stringY(6, i, 0, scale) / mm;
    const r = gaugeRadius(6, i, false);
    if (i % 2) saddle(h, y - 5.3, r / mm, gaugeRadius(6, i + 1, false) / mm);
    disc(h, -11.5, y, -12.66, 2.08, 0.25, black);
    const points = [point(0, y, 0)];
    for (const a of [0.23, 0.46, 0.68]) {
      const bend = 3.55 + r / mm;
      points.push(point(-bend * Math.sin(a), y, bend * (Math.cos(a) - 1)));
    }
    points.push(point(-11.5, y, -12.8));
    for (let j = 1; j < points.length; j++) h.rod(points[j - 1], points[j], r, bright);
    disc(h, -11.5, y, -58.7, 4.76, 0.74, silver);
    disc(h, -11.5, y, -59.12, 3.53, 0.23, 0x49413a);
    disc(h, -11.5, y, -59.3, 2.13, 0.22, 0xa27939);
    disc(h, -11.5, y, -59.46, 0.92, 0.2, black);
  }
}
