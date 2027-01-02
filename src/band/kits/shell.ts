import * as THREE from 'three';
import { badge, kickType } from './lettering';
import { Form, steel, black, shadow, brass } from './forming';
import { hoops, tension } from './tension';
import { kickMounts, rackMount } from './mounts';
import { port } from './finishes';
import type { KitId } from './index';

export type Drum = 'kick' | 'snare' | 'tomHigh' | 'tomMid' | 'tomLow';

const rad = Math.PI / 2,
  tau = Math.PI * 2;

// Each shell wall has a single continuous UV seam. The moulded shell
// uses a two-sided transparent surface and a polished return at each edge.
function drumWrap(
  g: Form,
  id: KitId,
  r: number,
  h: number,
  count: number,
  kick: boolean,
  snare: boolean,
  bay: number,
) {
  if (id === 'pearl') {
    const depth = kick || snare ? 7 : 6;
    for (const d of [1, -1]) {
      const edge = g.rim(
        [
          [r, h - 1.8],
          [r - depth / 2, h - 0.15],
          [r - depth, h - 2],
          [r - depth, h - 9],
        ],
        0xffffff,
        'wrap',
      );
      if (d === -1) edge.rotateX(Math.PI);
    }
    if (snare) {
      // Floating chassis supports the shell below the bearing edge.
      g.rim([
        [r - 2, -h + 9],
        [r + 5, -h + 9],
        [r + 5, -h + 12],
        [r + 3, -h + 14],
        [r + 3, -h + 25],
        [r + 6, -h + 26],
        [r + 6, -h + 29],
        [r + 4, -h + 30],
        [r - 2, -h + 30],
        [r - 2, -h + 9],
      ]);
      g.rim(
        [
          [r + 4, -h + 30],
          [r + 4, -h + 31.3],
        ],
        black,
        'enamel',
      );
    }
  } else {
    const linings = { gretsch: 0x9ea0a2, tama: 0x855638, ludwig: 0xd9a263, yamaha: 0x492e23, dw: 0x874927 };
    // A continuous, circumferential grain darkens near the bearing
    // edges. Inward normals catch light transmitted by clear membranes.
    const points: [number, number][] = [[r, h]];
    for (let row = 0; row <= 24; row++) points.push([r - 6, (h - 3) * (1 - row / 12)]);
    points.push([r, -h]);
    const wall = g.rim(points, linings[id], 'enamel');
    const pos = wall.getAttribute('position'),
      tint = wall.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      const theta = Math.atan2(pos.getX(i), pos.getZ(i)),
        y = pos.getY(i);
      const edge = Math.abs(y / h);
      const grain =
        id === 'gretsch'
          ? 0
          : 0.095 * Math.sin(0.48 * y + Math.sin(3 * theta)) + 0.045 * Math.sin(0.13 * y + 13 * theta);
      const shade = 0.82 + grain - 0.5 * Math.pow(edge, 4);
      tint.setXYZ(i, shade * tint.getX(i), shade * tint.getY(i), shade * tint.getZ(i));
    }
  }
  const shell = new THREE.CylinderGeometry(r, r, 2 * h, 120, 16, true);
  g.add(shell, 0xffffff, 'wrap');
  const color = shell.getAttribute('color'),
    uv = shell.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i);
    const along = Math.abs(2 * v - 1);
    const a = Math.sin((u * tau - bay) * count * 0.5);
    const central = (id === 'gretsch' && !kick) || (id === 'dw' && snare);
    const area = central ? 1 - along : id === 'yamaha' ? 1 : 0.1 + 0.9 * along;
    const shade = 1 - 0.42 * Math.pow(along, 10) - 0.25 * Math.pow(1 - a * a, 10) * area;
    color.setXYZ(i, shade, shade, shade);
    uv.setX(i, u + (r % 13) * 0.041);
  }
}

function snareBed(g: Form, id: KitId, r: number, h: number, mount: number) {
  const floating = id === 'pearl',
    drawer = id === 'dw';
  const webbing = floating ? 0x58585c : 0xc1b59f;
  for (const side of [1, -1]) {
    g.angle = side > 0 ? 0 : Math.PI;
    const throwOff = side === 1;
    const y = floating ? 24 - h : -19;
    const mounting = floating ? y : throwOff ? 0 : -11;
    const height = floating ? 18 : throwOff ? 60 : 35;
    g.pad(0, mounting, r + 1, 33, height + 2, 3.6, 1.7, black, 'enamel');
    g.pad(0, mounting, r + 6, 31, height, 10, 3);
    g.pad(0, y, r + 11, 41, 13, 6, 1.6);
    for (const x of [-12, 12]) g.face(x, y, r + 15, 3.45, 2, shadow, 6);
    // The side rails straddle the strap. The two locking screws sit on
    // the same lug shoulder stations as the calibrated shell, preserving
    // the extreme points in the slightly tilted playing frame.
    for (const sign of [-1, 1]) {
      g.pad(sign * 13, 0, r + 8, 6, 2 * mount - 6, 7, 2);
      g.pad(0, sign * (mount - 5), r + 8, 30, 7, 5, 2);
      g.face(sign * 13, sign * (mount - 5), r + 13, 5, 6, steel, 12);
    }
    if (throwOff) {
      // Ribbed tension dial, slide and pivoted throw-off lever. The DW
      // paddle folds down across the face rather than extending to one side.
      g.pad(0, (y + 26) / 2, r + 9, drawer ? 22 : 14, 26 - y, 9, 3);
      g.post(31, r + 9.7, 6, 11, steel, 20);
      for (let j = -2; j <= 2; j++) g.post(31 + j * 1.7, r + 9.7, 6.15, 0.43, shadow, 20);
      if (drawer) {
        g.pad(0, 11, r + 13.6, 30, 22, 3.4, 1.6, black, 'enamel');
        g.pad(0, 12, r + 15.1, 26, 15, 1.7, 0.8);
        g.pad(0, 14, r + 15.9, 17, 1, 0.14, 0, shadow);
      } else {
        g.pad(-11, 15, r + 13, 33, 7, 5, 2, shadow);
        g.face(0, 15, r + 15, 4.9, 2, steel, 12);
        g.pad(-27, 15, r + 13.3, 13, 10, 4.8, 2.3);
      }
    } else {
      g.pad(0, y + 9, r + 10, 23, 9, 6, 1.8, shadow);
      g.pad(0, y + 10, r + 13, drawer ? 31 : 20, 5, 5, 1.5);
      if (drawer)
        for (let j = -2; j <= 2; j++) g.face(j * 5, y + 10, r + 15.55, 0.97, 0.42, black, 8, 'enamel');
    }
    // The strap turns through the gate to the end plate under the head.
    g.pad(0, (y - h - 1) / 2, r + 10, 17, h + y + 1, 1, 0, webbing, 'enamel');
    g.pad(0, -h - 1, r, 17, 1, 21, 0, webbing, 'enamel');
    g.pad(0, -h - 1, r - 15, 44, 2.6, 16, 1, shadow);
    g.pad(0, -h - 2.4, r - 20, 43, 1.3, 3, 0.6, steel);
    for (const x of [-15, 15])
      g.add(new THREE.CylinderGeometry(1.8, 1.8, 1, 8).translate(x, -h - 2.6, r - 12), brass);
  }
  g.angle = 0;
  for (let i = -9.5; i <= 9.5; i++) {
    const x = i * 2.04;
    g.add(
      new THREE.CylinderGeometry(0.55, 0.55, 2 * r - 38, 6).rotateX(rad).translate(x, -h - 0.89, 0),
      0xc3aa83,
    );
  }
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
  const bay = rack && id === 'gretsch' && drum === 'tomHigh' ? -rad : rad;
  drumWrap(g, id, r, h, count, kick, snare, bay);
  hoops(g, id, kick, snare, r, h, H);
  for (let i = 0; i < count; i++) {
    g.angle = bay + (i * tau) / count;
    if (rack && id === 'gretsch' && Math.abs(Math.cos(g.angle)) > 0.9) g.shallow = r;
    tension(g, id, r, h, H, kick, snare, mount);
    g.shallow = 0;
  }
  g.angle = 0;
  if (kick) {
    kickDetails(g, id, r, h);
    kickMounts(g, id, r, h, H);
  }
  if (snare) snareBed(g, id, r, h, mount);
  if (rack) rackMount(g, id, drum === 'tomHigh', r, h, mount);
  const five = count === 5;
  if (five) g.angle = drum === 'tomHigh' ? Math.PI / 10 : -Math.PI / 10;
  else g.angle = kick ? Math.PI + Math.PI / 5 : snare ? Math.PI / 5 : drum === 'tomLow' ? Math.PI / 8 : 0;
  badge(g, id, r);
  g.angle += five ? (2 * tau) / 5 : Math.PI;
  g.bezel(
    0,
    r,
    [
      [5.7, -0.2],
      [5.7, 2.3],
      [5.3, 3.25],
      [4.1, 3.25],
      [3.7, 2],
      [3.7, 0.5],
    ],
    id === 'ludwig' || id === 'gretsch' ? brass : steel,
  );
  if (id === 'pearl') g.face(0, 0, r - 5, 5.6, 5, shadow, 12);
  g.face(0, 0, r + 0.6, 3.7, 0.45, black, 24, 'enamel');
  return g.finish(id, kick, center, wrap);
}
