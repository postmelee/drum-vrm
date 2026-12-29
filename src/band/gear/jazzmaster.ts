import * as THREE from 'three';
import { machine, outline, decal } from './craft';
import { dark, Hardware, plug, silver, V } from './hardware';
import { back, front, sunburst, tortoise } from './jazz-finish';
import { leadDials } from './jazz-dials';
import { gaugeRadius, neckBounds, stringY } from './neck';

const cream = 0xf7e6bf,
  steel = 0x8f8c89,
  black = 0x19171b;
const face = front + 2.5;

// Work in millimetres, down to thread and screw-slot sizes. The parent
// Hardware still batches this together with the neck and the headstock.
class Parts extends Hardware {
  private readonly target: Hardware;
  private readonly cross: ReturnType<typeof machine>['screw'];

  constructor(target: Hardware) {
    super();
    this.target = target;
    this.cross = machine(target).screw;
  }

  override add(g: THREE.BufferGeometry, color: number, finish?: Parameters<Hardware['add']>[2]) {
    this.target.add(g.scale(0.001, 0.001, 0.001), color, finish);
  }

  phillips(x: number, y: number, z: number, radius = 2.58, side = 1) {
    this.cross(x, y, z, radius * 0.9, side);
  }
}

function scratchplate(root: THREE.Group, h: Parts, heel: number) {
  const s = outline(-11, 33, [
    [-11, 48, -6, 51, 12, 51],
    [45, 51, 58, 51, 67, 55],
    [121, 78, 187, 101, 226, 102],
    [244, 102, 248, 95, 238, 83],
    [225, 68, 213, 52, 220, 34],
    [221, 31, 220, 30, 217, 29],
    [heel - 2, 29],
    [heel - 2, -29],
    [181, -29],
    [168, -57, 166, -68, 175, -92],
    [191, -133, 135, -134, 89, -116],
    [57, -103, 43, -97, 14, -101],
    [-19, -106, -48, -133, -76, -147],
    [-89, -154, -93, -139, -76, -114],
    [-59, -88, -11, -65, -11, -48],
  ]);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.46,
    bevelThickness: 1.02,
    bevelSize: 1.9,
    bevelSegments: 6,
    curveSegments: 11,
  }).translate(0, 0, front + 1.02);
  h.add(g, cream, 'trim');
  const points = g.getAttribute('position'),
    colors = g.getAttribute('color');
  // Thin dark lamination between the two light layers of the bevel.
  const retained: number[] = [];
  const stripe = new THREE.Color(0x2c1716);
  for (let i = 0; i < points.count; i += 3) {
    const dz = ((points.getZ(i) + points.getZ(i + 1) + points.getZ(i + 2)) * 1000) / 3 - front;
    // The mottled sheet supplies the top cap. Keeping the underlying
    // light-colored face as well can cause flicker at room distances.
    if (dz > 2.499) continue;
    retained.push(i, i + 1, i + 2);
    if (dz > 1.84 && dz < 2.37)
      for (let k = i; k < i + 3; k++) colors.setXYZ(k, stripe.r, stripe.g, stripe.b);
  }
  g.setIndex(retained);
  tortoise(root, s);
  // Thirteen guard screws and two screws for the wheel bracket.
  for (const [x, y] of [
    [234, 93],
    [214, 37],
    [188, 56],
    [163, 81],
    [118, 53],
    [90, 58],
    [12, 46],
    [161, -55],
    [172, -110],
    [97, -112],
    [12, -97],
    [-9, -56],
    [-35, -118],
    [-58, -98],
    [-78, -142],
  ])
    h.phillips(x, y, face);
}

function pickups(h: Parts, scale: number, heel: number) {
  for (const x of [43, Math.min(147, heel - 21.7)]) {
    h.box(x, 0, face + 1.0, 43.6, 95, 2.5, 0x341b13, 'satin', 1.19);
    for (const s of [-1, 1])
      for (const y of [-20.8, 20.8]) {
        const ear = x + 20.7 * s;
        h.disc(ear, y, face + 1.5, 5.9, 2.9, 0xd0bc9e, 'trim', 18, 5.6);
        h.phillips(ear + 1.8 * s, y, face + 3, 2.3);
      }
    h.box(x, 0, face + 2.6, 42, 94, 8.4, cream, 'trim', 3.9);
    for (let i = 1; i <= 6; i++) {
      const y = stringY(6, i, x / 1000, scale) * 1000;
      h.disc(x, y, face + 6.8, 2.81, 0.23, 0x9a7654, 'satin', 16);
      h.disc(x, y, face + 7, 2.54, 0.46, 0x6b6258, 'nickel', 20, 2.45);
    }
  }
}

function bridge(h: Parts, scale: number) {
  const base = -9.85;
  h.box(0, 0, base, 19, 85, 2, steel, 'nickel', 0.92);
  h.box(0, 0, base + 1.15, 16, 64, 0.6, 0x574e4a, 'nickel', 0.22);
  for (const x of [-9, 9]) h.box(x, 0, -7.3, 1.55, 79, 6.2, silver, 'nickel', 0.6);
  for (const y of [-36.55, 36.55]) {
    h.disc(0, y, face, 5.1, 1.04, dark, 'satin');
    h.disc(0, y, -7.4, 4.3, 8, silver, 'nickel', 20, 3.5);
    h.disc(0, y, -3.3, 1.65, 0.25, dark, 'satin', 6);
  }
  for (let i = 1; i <= 6; i++) {
    const y = stringY(6, i, 0, scale) * 1000;
    const gauge = gaugeRadius(6, i, false) * 1000;
    const z = -3.28 - gauge;
    // Individually scalloped barrels with a deeper central groove.
    h.rod([0, y - 5, z], [0, y + 5, z], 3.28, steel, 'nickel', 20);
    for (let j = -5; j <= 5; j++)
      if (j) h.rod([0, y + j * 0.89 - 0.23, z], [0, y + j * 0.89 + 0.23, z], 3.54, silver, 'nickel', 12);
    for (const dy of [-3.7, 3.7]) h.disc(0, y + dy, z + 3.49, 0.73, 0.13, black, 'satin', 6);
    h.rod([-10.8, y, -6.3], [3, y, -6.3], 1.18, steel);
    h.rod([-10.7, y, -6.3], [-9.6, y, -6.3], 2.07, silver);
    for (let j = 0; j < 5; j++) h.rod([-8 + j, y, -6.3], [-7.5 + j, y, -6.3], 2, silver, 'nickel', 10);
    h.rod([-124, y, -5.65], [0, y, 0], gauge, 0xe2e0d4, 'nickel', 8);
  }
}

function vibrato(root: THREE.Group, h: Parts, scale: number) {
  const plate = new THREE.Shape();
  plate.moveTo(-45, 0);
  plate.bezierCurveTo(-45, 35, -69, 48, -111, 48);
  plate.bezierCurveTo(-134, 48, -134, 46, -134, 0);
  plate.bezierCurveTo(-134, -46, -134, -48, -111, -48);
  plate.bezierCurveTo(-69, -48, -45, -35, -45, 0);
  const g = new THREE.ExtrudeGeometry(plate, {
    depth: 1.1,
    bevelSize: 0.57,
    bevelThickness: 0.49,
    curveSegments: 14,
    bevelSegments: 2,
  }).translate(0, 0, front + 0.49);
  h.add(g, 0xb2b3b6, 'nickel');
  const lid = front + 2.08;
  for (const [x, y] of [
    [-54, 17],
    [-54, -17],
    [-100, 42],
    [-100, -42],
    [-125, 40],
    [-125, -40],
    [-110, 28],
    [-110, 0],
    [-110, -28],
    [-74, 0],
  ])
    h.phillips(x, y, lid, 3.25);
  h.box(-118, 0, lid, 15, 68, 1.1, 0x2b2b2e, 'satin', 0.5);
  h.box(-124, 0, lid + 2.1, 6, 65, 9.4, silver, 'nickel', 2.32);
  for (let i = 1; i <= 6; i++) {
    const y = stringY(6, i, 0, scale) * 1000;
    h.disc(-120.5, y, lid + 1.3, 1.9, 1.7, 0x252128, 'satin', 10);
    h.rod([-124, y, -5.65], [-121, y, -9.5], gaugeRadius(6, i, false) * 1000, silver);
  }
  decal(root, 'Tremolo stamp', -90, 0, lid + 0.17, 39, 9.6, -Math.PI * 0.5, c => {
    c.font = 'italic bold 184px Georgia, serif';
    c.textAlign = 'center';
    c.fillStyle = '#4b4949';
    c.fillText('Fender', 512, 169, 840);
    c.font = 'bold 54px sans-serif';
    c.fillText('PAT. # 2,972,923', 512, 241);
  });
  // Lock button, arm collet and bent push-in rod. Park the grip near the
  // lead controls so a full downstroke has room to travel past high E.
  h.box(-58, 0, lid, 18, 12, 0.42, 0x3c3a3d, 'satin', 0.18);
  h.disc(-55, 0, lid + 1.2, 5.7, 2.5, 0x7f7e7c, 'nickel', 24);
  h.disc(-55, 0, lid + 3.2, 6.1, 1.8, silver, 'nickel', 24, 5.3);
  h.disc(-76, -23, lid + 0.5, 8.7, 1.2, 0x24222a, 'satin', 26);
  h.disc(-76, -23, lid + 2.9, 7.65, 5.35, silver, 'nickel', 24, 6.65);
  h.disc(-76, -23, lid + 5.5, 4.3, 0.55, 0x514d4d);
  const points = [
    [-76, -23, -7],
    [-76, -23, 8],
    [-71, -27, 14],
    [-50, -40, 18],
    [1, -64, 18],
    [35, -72, 15],
    [76, -74, 11],
  ];
  const arm = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => V(x, y, z)));
  h.add(new THREE.TubeGeometry(arm, 38, 2.45, 10), silver, 'nickel');
  const end = arm.getPoint(1);
  const direction = arm.getTangent(1);
  const grip = new THREE.LatheGeometry(
    [
      [0, -18],
      [3.9, -18],
      [4.6, -17],
      [4.84, -14],
      [5.15, -4],
      [5.15, 10],
      [4.74, 14],
      [4.3, 15.6],
      [3, 17],
      [1.42, 17.65],
      [0, 17.85],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    16,
  );
  // At each point on the rotation axis, only one face of the quad
  // spans an area. Remove the coincident face at both ends.
  const stride = (grip.parameters.points.length - 1) * 6;
  grip.setIndex(Array.from(grip.index!.array).filter((_, i) => i % stride >= 3 && i % stride < stride - 3));
  grip.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), direction));
  h.add(grip.translate(...end.addScaledVector(direction, 16).toArray()), cream, 'trim');
}

function controls(h: Parts) {
  leadDials(h, face, cream);
  // Three-way lead pickup selector.
  const x = 143,
    y = -112;
  h.disc(x, y, face + 0.74, 8.8, 1.52, steel, 'nickel', 28);
  h.disc(x, y, face + 2.3, 7.8, 2.1, silver, 'nickel', 6);
  h.disc(x, y, face + 3.41, 4.6, 0.37, dark);
  h.rod([x, y, face + 3.5], [x - 4, y, face + 11], 1.8, silver);
  h.rod([x - 4, y, face + 11], [x - 9, y, face + 21.6], 3.05, cream, 'trim', 16, 4.23);
  h.add(new THREE.SphereGeometry(4.23, 14, 8).translate(x - 9, y, face + 21.6), cream, 'trim');
  // Rhythm circuit and its two serrated thumb wheels.
  h.box(215, 79, face, 18.2, 9.3, 0.72, black, 'satin', 0.3);
  h.box(219, 79, face + 2.55, 8.34, 8.21, 5.85, 0x272427, 'trim', 0.93);
  for (const s of [-1, 1]) h.phillips(215, 79 + s * 14.25, face);
  for (const center of [130, 174]) {
    h.box(center, 69, face, 21, 8, 0.72, black, 'satin', 0.31);
    h.rod([center, 66.2, face - 7.9], [center, 71.8, face - 7.9], 11.95, 0x343033, 'satin', 34);
    for (let i = -9; i <= 9; i++) {
      const x = center + 12 * Math.sin(i * 0.079);
      const z = face - 7.9 + 12 * Math.cos(i * 0.079);
      h.rod([x, 66.1, z], [x, 71.9, z], 0.33, black, 'trim', 5);
    }
  }
}

function mounting(h: Parts, heel: number) {
  h.box((heel + 265) / 2, 0, -20.5, 265 - heel, 53.1, 22.4, 0xda9c5b, 'trim', 3.1);
  h.box(226, 0, back - 0.64, 64, 50.5, 1.8, silver, 'nickel', 0.88);
  for (const x of [200.6, 251.4]) for (const y of [-19, 19]) h.phillips(x, y, back - 1.61, 4.4, -1);

  function strapButton(x: number, y: number, dx: number, dy: number) {
    const v = (offset: number): [number, number, number] => [x + dx * offset, y + dy * offset, -36];
    h.rod(v(-2.1), v(0.6), 6.5, black, 'satin', 20);
    h.rod(v(0.6), v(2.1), 6.2, silver, 'nickel', 20, 4);
    h.rod(v(2.1), v(7.6), 4, silver, 'nickel', 20, 3.65);
    h.rod(v(7.6), v(10.8), 3.65, silver, 'nickel', 20, 7.45);
    h.rod(v(10.8), v(11.7), 7.45, silver, 'nickel', 20, 6.8);
    h.rod(v(11.7), v(11.98), 3.3, steel, 'nickel', 16);
    return V(...v(5)).multiplyScalar(0.001);
  }
  const strap: [THREE.Vector3, THREE.Vector3] = [
    strapButton(-174, 0, -0.99, 0.14),
    strapButton(296, 117, 1, 0),
  ];
  return strap;
}

export function jazzmaster(root: THREE.Group, hardware: Hardware, scale: number, frets: number) {
  const h = new Parts(hardware);
  const heel = neckBounds(scale, 6, frets, false).start * 1000;
  sunburst(root);
  scratchplate(root, h, heel);
  pickups(h, scale, heel);
  bridge(h, scale);
  vibrato(root, h, scale);
  controls(h);
  const strap = mounting(h, heel);
  const jack = plug(hardware, -0.067, -0.131, face / 1000);
  return { jack, strap };
}
