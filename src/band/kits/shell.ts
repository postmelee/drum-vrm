import * as THREE from 'three';
import { badge, kickType } from './lettering';
import { Form, steel, black, shadow, brass, type Punch } from './forming';
import { port } from './finishes';
import type { KitId } from './index';

export type Drum = 'kick' | 'snare' | 'tomHigh' | 'tomMid' | 'tomLow';

const rad = Math.PI / 2,
  tau = Math.PI * 2;

// The separate lining is visible through the port and between the bearing
// edge and hoop. The outer wrap has occlusion at each collar and lug foot.
function drumWrap(g: Form, id: KitId, r: number, h: number, count: number) {
  const maple = id === 'gretsch' ? 0x9ea0a2 : id === 'tama' ? 0x855638 : 0xd9a263;
  g.rim(
    [
      [r, h],
      [r - 6, h - 3],
      [r - 6, -h + 3],
      [r, -h],
    ],
    maple,
    'enamel',
  );
  const shell = new THREE.CylinderGeometry(r, r, 2 * h, 120, 14, true);
  g.add(shell, 0xffffff, 'wrap');
  const color = shell.getAttribute('color'),
    uv = shell.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i);
    const a = Math.sin((u - 0.25) * count * Math.PI);
    const shade =
      1 -
      0.42 * Math.pow(Math.abs(2 * v - 1), 10) -
      0.23 * Math.pow(1 - a * a, 10) * (0.5 + 0.5 * Math.abs(2 * v - 1));
    color.setXYZ(i, shade, shade, shade);
    uv.setX(i, u + (r % 13) * 0.041);
  }
}

// Section coordinates run from shell wall to rolled lip. A 2.3 mm folded
// flange, a wider die casting, and a timber kick hoop have different edges.
function hoops(g: Form, id: KitId, kick: boolean, r: number, h: number, H: number) {
  // The timber stops below the metal claw to leave a clean wood reveal.
  const outer = H - h - (kick ? 1.4 : 0);
  const section: Punch[] = kick
    ? [
        [-1, -23],
        [8, -23],
        [8.95, -22],
        [8.95, outer - 0.8],
        [8, outer],
        [-1, outer],
        [-2, outer - 1],
        [-2, -22],
        [-1, -23],
      ]
    : id === 'ludwig'
      ? [
          [0, -10],
          [9, -10],
          [9, -7.7],
          [4, -7.7],
          [2, -5],
          [2, -3],
          [8, -1],
          [9, 1.6],
          [8.2, 3.6],
          [6.5, outer],
          [4.5, outer],
          [-0.3, outer - 1],
          [-0.3, -5],
          [0, -10],
        ]
      : [
          [0, -12],
          [9, -12],
          [9, -8],
          [5.4, -8],
          [5, -2],
          [9, 1.6],
          [7.6, 4.4],
          [6.5, outer],
          [-0.6, outer],
          [-0.6, outer - 1.4],
          [0, -12],
        ];
  for (const side of [1, -1]) {
    const contour = section.map(([x, y]): Punch => [r + x, h + y]);
    const trim = kick ? (id === 'tama' ? 0x102745 : 0x1d1510) : steel;
    const lip = g.rim(contour, trim, kick ? 'enamel' : 'chrome');
    const collar = g.rim(
      [
        [r, -14 + h],
        [r + 3, h - 14],
        [r + 3, h - 10],
        [r, h - 10],
      ],
      shadow,
    );
    if (side < 0) {
      lip.rotateX(Math.PI);
      collar.rotateX(Math.PI);
    }
    if (kick) {
      const wood = g.rim(
        [
          [r + 9.12, h - 17],
          [r + 9.12, h - 2],
        ],
        0xffffff,
        'wrap',
      );
      const edge = g.rim(
        [
          [r - 1.7, H - 2],
          [r - 1.15, H - 1.18],
          [r - 0.1, H - 1.18],
          [r + 0.2, H - 1.6],
        ],
        0xd6a96d,
        'enamel',
      );
      if (side < 0) {
        wood.rotateX(Math.PI);
        edge.rotateX(Math.PI);
      }
    }
  }
}

function lug(g: Form, id: KitId, r: number, y: number, d: number, kick: boolean) {
  const height = kick ? 26 : 19;
  g.pad(0, y, r + 0.45, 18, 2 * height + 1, 2.5, 1.1, black, 'enamel');
  const rows: [number, number, number][] =
    id === 'tama'
      ? [
          [-1, 0.6, 1],
          [-0.91, 4, 7],
          [-0.4, 6.5, 11],
          [0.5, 9.5, 15],
          [0.82, 9, 16],
          [1, 7.5, 13],
        ]
      : id === 'ludwig'
        ? [
            [-1, 5, 2],
            [-0.91, 8, 8],
            [-0.62, 9, 11],
            [-0.5, 9, 14.6],
            [0.72, 9, 14.6],
            [0.92, 7.5, 14],
            [1, 7.5, 11],
          ]
        : [
            [-1, 6, 5],
            [-0.84, 9.5, 11],
            [-0.63, 10, 16],
            [0.68, 10, 16],
            [0.82, 10, 14],
            [1, 6, 11],
          ];
  g.casing(
    r,
    y,
    d,
    rows.map(([t, w, z]) => [t * height, w, z]),
  );
  if (id === 'ludwig') {
    for (const dx of [-4, 0, 4])
      g.pad(dx, y + d * height * 0.13, r + (dx ? 13.1 : 15), 2.4, height * 1.21, 2, 0.7);
  }
  if (id === 'gretsch') {
    g.pad(0, y, r + 15.65, 5.2, height * 1.39, 0.6, 0.25, shadow);
    g.pad(0, y, r + 15.96, 1.2, height * 1.39, 0.08, 0, steel);
  }
  g.post(y + d * (height - 2), r + 10, 4.4, 10, shadow);
  g.post(y + d * (height + 1), r + 10, 3.87, 6);
}

function rod(g: Form, id: KitId, r: number, h: number, H: number, d: number, start: number, kick: boolean) {
  const end = h - (kick ? 13 : 8),
    z = r + 10;
  g.post((d * (start + end)) / 2, z, 2.28, end - start);
  for (let i = 0; i < 3; i++) g.post(d * (start + i * 1.55), z, 2.57, 0.69, shadow);
  if (kick) {
    // The plated claw turns over both edges of the wood hoop.
    g.pad(0, d * (h - 5), r + 10.9, id === 'ludwig' ? 18 : 25, 20, 3.9, 1.5);
    g.pad(0, d * (H - 1.25), r + 6.1, id === 'ludwig' ? 18 : 25, 2.5, 14, 1.1);
    g.pad(0, d * (h - 5), r + 13.8, 6.9, 19, 3.7, 1.7);
    if (id === 'ludwig') g.pad(0, d * (H - 2.8), r + 10.5, 29, 3.4, 3.9, 1.55, steel);
  } else {
    g.pad(0, d * (h - 9.4), r + 8.1, 15.8, id === 'ludwig' ? 2.3 : 4.2, 14.4, 1.15);
    if (id !== 'ludwig') {
      for (const x of [-6, 6]) g.pad(x, d * (h - 6), r + 6, 2.6, 8, 7, 1);
    }
  }
  g.post(d * end, z, 5.25, 1.9, black, 16);
  g.post(d * (end + 1.6), z, 5.25, 1.25, steel, 16);
  g.post(d * (end + 3.2), z, 4.3, 2, shadow, 12);
  g.post(d * (end + 6.7), z, 4.02, 5.6, steel, 4);
}

function snareBed(g: Form, r: number, h: number, mount: number) {
  for (const side of [1, -1]) {
    g.angle = side > 0 ? 0 : Math.PI;
    g.pad(0, -3, r + 5, 37, 65, 11, 3);
    g.pad(0, 0, r + 7, 22, 2 * mount - 9, 12, 2);
    for (const end of [-1, 1]) g.face(0, end * (mount - 5), r + 14, 5, 4, steel, 12);
    g.pad(0, -18, r + 11, 39, 13, 6, 1);
    for (const dx of [-12, 12]) g.face(dx, -18, r + 15, 3.5, 2, shadow, 6);
    g.pad(0, -0.5 * (h + 24), r + 10, 17, h - 22, 1, 0, 0xb4a68b, 'enamel');
    if (side === 1) {
      g.pad(0, 10, r + 11, 12, 34, 9, 3);
      g.post(30, r + 9.7, 6, 11, steel, 16);
      g.pad(-11, 15, r + 13, 33, 7, 5, 2, shadow);
    }
    g.angle = 0;
  }
  for (let i = -9.5; i <= 9.5; i++) {
    const x = i * 2.04;
    g.add(
      new THREE.CylinderGeometry(0.55, 0.55, 2 * r - 11, 5).rotateX(Math.PI / 2).translate(x, -h - 0.89, 0),
      0xa69a86,
    );
  }
  for (const side of [-1, 1]) g.pad(0, -h - 1, side * (r - 14), 44, 2.6, 17, 1, shadow);
}

function kickDetails(g: Form, id: KitId, r: number, h: number) {
  kickType(g, id, r, h);
  if (id === 'tama') {
    const x = r * port.x,
      z = -r * port.y;
    const lip = r * port.radius;
    g.add(new THREE.TorusGeometry(lip, 2.7, 8, 64).rotateX(-Math.PI / 2).translate(x, h + 0.5, z), shadow);
    g.rim(
      [
        [lip, h],
        [lip, h - 41],
      ],
      black,
      'enamel',
    ).translate(x, 0, z);
    g.add(new THREE.CylinderGeometry(lip, lip, 2, 64).translate(x, h - 40, z), 0x08080b, 'enamel');
  }
  // Receiver and clamp at the top and underside of the kick, respectively.
  for (const t of [0, Math.PI]) {
    g.angle = t;
    const y = t === 0 ? 17 - h : 0;
    g.pad(0, y, r + 5.5, 67, 44, 15, 5, shadow);
    g.pad(0, y, r + 14, 50, 35, 12, 3);
    g.face(0, y, r + 22, 16, 8, steel, 24);
    g.face(0, y, r + 25.93, 11, 0.14, black, 24, 'enamel');
    for (const dx of [-25, 25]) for (const dy of [-15, 15]) g.face(dx, y + dy, r + 13, 3.4, 3, steel, 6);
  }
  g.angle = 0;
}

function bracket(g: Form, id: KitId, drum: Drum, r: number, h: number, mount: number) {
  const high = drum === 'tomHigh',
    y = h - 32;
  // A separate plated suspension arc and cushioned ears behind the rack tom.
  if (id === 'tama') {
    const center = high ? rad : 3 * rad;
    g.rim(
      [
        [r + 2.5, y - 8],
        [r + 6, y - 7],
        [r + 6, y + 6],
        [r + 2.5, y + 8],
        [r + 2.5, y - 8],
      ],
      steel,
      'chrome',
      center - 1.1,
      2.2,
    );
    for (const side of [-1, 1]) {
      g.angle = center + side * 1.04;
      g.pad(0, y + 8, r + 6, 13, 25, 7, 2);
      g.post(y + 20, r + 7, 5.3, 8, black);
    }
  }
  g.angle = high ? rad : 3 * rad;
  // In the five-lug pattern the receiver occupies the bay opposite a lug.
  if (id === 'gretsch') {
    g.pad(0, 0, r + 6.8, 37, 47, 15, 5);
    g.pad(0, 0, r + 6, 12, 2 * mount - 6, 14, 3);
    for (const end of [-1, 1]) g.face(0, end * (mount - 5), r + 13, 5, 6, steel, 12);
    g.pad(0, 0, r + 14, 22, 35, 4, 1.5, shadow);
    for (const dx of [-11, 11]) g.face(dx, 0, r + 14, 3.5, 4, steel, 6);
  }
  if (id === 'tama') {
    g.pad(0, y, r + 7, 34, 17, 13, 3, shadow);
    g.pad(0, y, r + 13, 26, 10, 5, 2);
  }
  g.angle = 0;
}

export function shell(id: KitId, drum: Drum, skin: THREE.Mesh, wrap: THREE.Material) {
  const g = new Form();
  const kick = drum === 'kick',
    snare = drum === 'snare';
  const rack = drum === 'tomHigh' || drum === 'tomMid';
  const box = new THREE.Box3().setFromBufferAttribute(
    skin.geometry.getAttribute('position') as THREE.BufferAttribute,
  );
  const center = box.getCenter(new THREE.Vector3());
  const r = (box.max.x - box.min.x) * 500;
  const h = kick ? (box.max.z - box.min.z) * 500 : (box.max.y - box.min.y) * 500;
  // Match the shell envelope of the pinned library. Its hoops stand
  // 5.93 mm proud of the outer membrane and its lug shoulders are at 76%
  // of the halfway depth, allowing 1.4 mm beyond the bearing edge.
  const H = h + 5.93,
    mount = (h - 1.4) * 0.76;
  const count = kick || snare ? 10 : rack ? (id === 'gretsch' ? 5 : 6) : 8;
  drumWrap(g, id, r, h, count);
  hoops(g, id, kick, r, h, H);
  for (let i = 0; i < count; i++) {
    const bay = rack && id === 'gretsch' && drum === 'tomHigh' ? -rad : rad;
    g.angle = bay + (i * tau) / count;
    if (rack && id === 'gretsch' && Math.abs(Math.cos(g.angle)) > 0.9) g.shallow = r;
    const single = id === 'gretsch' && !kick;
    if (single) lug(g, id, r, 0, 1, false);
    const offset = single ? 0 : kick ? h - 63 : mount - 17;
    for (const d of [-1, 1]) {
      if (!single) lug(g, id, r, d * offset, d, kick);
      else if (d < 0) g.post(-18, r + 10, 4.4, 10);
      rod(g, id, r, h, H, d, offset + (kick ? 29 : 22), kick);
      if (!kick) g.post(d * (mount - 2), r + 10, 6, 4, steel, 12);
    }
    g.shallow = 0;
  }
  g.angle = 0;
  if (kick) kickDetails(g, id, r, h);
  if (snare) snareBed(g, r, h, mount);
  if (rack) bracket(g, id, drum, r, h, mount);
  const five = count === 5;
  if (five) g.angle = drum === 'tomHigh' ? Math.PI / 10 : -Math.PI / 10;
  else g.angle = kick ? Math.PI + Math.PI / 5 : snare ? Math.PI / 5 : drum === 'tomLow' ? Math.PI / 8 : 0;
  badge(g, id, r);
  g.angle += five ? (2 * tau) / 5 : Math.PI;
  g.face(0, 0, r + 1.5, 5.7, 3.5, brass, 24);
  g.face(0, 0, r + 3.36, 3.7, 0.45, black, 24, 'enamel');
  return g.finish(id, kick, center, wrap);
}
