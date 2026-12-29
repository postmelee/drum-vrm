import * as THREE from 'three';
import { black, brass, Form, shadow, steel, type Punch } from './forming';
import type { KitId } from './index';

// Original outlines, shared between the shell plate and the resonant head.
// No downloaded typeface, raster artwork, browser font or canvas dependence.
type Print = (body: Punch[], hole?: Punch[]) => void;

function blocks(print: Print) {
  print([
    [0, 16],
    [18, 16],
    [18, 12],
    [12, 12],
    [12, 0],
    [5, 0],
    [5, 12],
    [0, 12],
  ]);
  for (const d of [13, 53]) {
    const letter: Punch[] = [
      [0, 0],
      [6, 16],
      [15, 16],
      [21, 0],
      [14, 0],
      [13, 3],
      [8, 3],
      [7, 0],
    ];
    const hole: Punch[] = [
      [9, 6],
      [10.5, 11],
      [12, 6],
    ];
    const move = ([x, y]: Punch): Punch => [x + d, y];
    print(letter.map(move), hole.map(move));
  }
  print([
    [33, 0],
    [33, 16],
    [41, 16],
    [44, 9],
    [47, 16],
    [54, 16],
    [54, 0],
    [48, 0],
    [48, 9],
    [45, 0],
    [42, 0],
    [39, 9],
    [39, 0],
  ]);
}

function condensed(print: Print) {
  print([
    [10, 9],
    [10, 0],
    [2, 0],
    [0, 2],
    [0, 14],
    [2, 16],
    [10, 16],
    [10, 13],
    [3.6, 13],
    [3.6, 3],
    [6.5, 3],
    [6.5, 6],
    [5, 6],
    [5, 9],
  ]);
  print(
    [
      [12, 0],
      [12, 16],
      [20, 16],
      [22, 14],
      [22, 8],
      [20, 6],
      [23, 0],
      [19, 0],
      [16, 6],
      [15.5, 6],
      [15.5, 0],
    ],
    [
      [15.5, 9],
      [18.5, 9],
      [18.5, 13],
      [15.5, 13],
    ],
  );
  print([
    [24, 0],
    [24, 16],
    [33, 16],
    [33, 13],
    [27.5, 13],
    [27.5, 9.5],
    [32, 9.5],
    [32, 6.5],
    [27.5, 6.5],
    [27.5, 3],
    [33, 3],
    [33, 0],
  ]);
  print([
    [34, 16],
    [45, 16],
    [45, 13],
    [41.5, 13],
    [41.5, 0],
    [37.5, 0],
    [37.5, 13],
    [34, 13],
  ]);
  print([
    [56, 16],
    [56, 13],
    [49.5, 13],
    [49.5, 10],
    [54, 10],
    [56, 8],
    [56, 2],
    [54, 0],
    [46, 0],
    [46, 3],
    [52.5, 3],
    [52.5, 6.5],
    [48, 6.5],
    [46, 8.5],
    [46, 14],
    [48, 16],
  ]);
  print([
    [68, 16],
    [68, 13],
    [61.5, 13],
    [61.5, 3],
    [68, 3],
    [68, 0],
    [60, 0],
    [58, 2],
    [58, 14],
    [60, 16],
  ]);
  print([
    [70, 0],
    [70, 16],
    [73.5, 16],
    [73.5, 9.5],
    [77, 9.5],
    [77, 16],
    [80.5, 16],
    [80.5, 0],
    [77, 0],
    [77, 6.5],
    [73.5, 6.5],
    [73.5, 0],
  ]);
  for (const i of [-1, 0, 1]) {
    const x = 40 + 10 * i;
    print(
      [
        [x - 4, 22],
        [x - 2, 25],
        [x + 2, 25],
        [x + 4, 22],
        [x + 2, 19],
        [x - 2, 19],
      ],
      [
        [x - 2, 22],
        [x - 1, 23.5],
        [x + 1, 23.5],
        [x + 2, 22],
        [x + 1, 20.5],
        [x - 1, 20.5],
      ],
    );
  }
}

function script(print: Print) {
  print([
    [0, 18],
    [8, 18],
    [8, 16.5],
    [6, 16],
    [6, 3],
    [14, 3],
    [15, 5],
    [16, 5],
    [16, 0],
    [0, 0],
    [0, 1.5],
    [2, 2],
    [2, 16],
    [0, 16.5],
  ]);
  print([
    [16, 12],
    [20, 12],
    [20, 4],
    [21, 3],
    [23, 3],
    [24, 4],
    [24, 12],
    [28, 12],
    [28, 0],
    [24, 0],
    [24, 1.5],
    [22, 0],
    [19, 0],
    [16, 2],
  ]);
  const bowl: Punch[] = [
    [39, 11],
    [39, 12],
    [43, 12],
    [43, 0],
    [39, 0],
    [39, 1.5],
    [37, 0],
    [33, 0],
    [30, 2.7],
    [30, 9],
    [33, 12],
    [37, 12],
  ];
  const eye: Punch[] = [
    [34, 8],
    [34, 4],
    [35, 3],
    [38, 3],
    [39, 4],
    [39, 8],
    [38, 9],
    [35, 9],
  ];
  print(bowl, eye);
  print([
    [39, 12],
    [39, 18],
    [43, 18],
    [43, 12],
  ]);
  print([
    [44, 12],
    [48, 12],
    [50, 4],
    [52, 12],
    [56, 12],
    [58, 4],
    [60, 12],
    [64, 12],
    [60, 0],
    [55.9, 0],
    [54, 7],
    [52, 0],
    [48, 0],
  ]);
  print([
    [65, 0],
    [65, 12],
    [69, 12],
    [69, 0],
  ]);
  print([
    [65, 14],
    [65, 18],
    [69, 18],
    [69, 14],
  ]);
  const shift = ([x, y]: Punch): Punch => [x + 41, y];
  print(bowl.map(shift), eye.map(shift));
  print([
    [80, 0],
    [84, 0],
    [83, -3],
    [80, -5],
    [73, -5],
    [71, -3],
    [72, -1],
    [75, -2.2],
    [78, -2.2],
    [80, -1],
  ]);
}

function ink(
  g: Form,
  id: KitId,
  width: number,
  x0: number,
  y0: number,
  z: number,
  color: number,
  onHead = false,
) {
  const scale = width / (id === 'tama' ? 74 : id === 'gretsch' ? 81 : 84);
  const italic = id === 'ludwig' ? 0.16 : 0;
  const path = (points: Punch[]) =>
    points.map(
      ([x, y]) => new THREE.Vector2(x0 + width / 2 - (x + italic * (y - 8)) * scale, y0 + (y - 8) * scale),
    );
  const letters = id === 'gretsch' ? condensed : id === 'ludwig' ? script : blocks;
  letters((body, hole) => {
    const shape = new THREE.Shape(path(body));
    if (hole) shape.holes.push(new THREE.Path(path(hole)));
    const letter = new THREE.ShapeGeometry(shape).translate(0, 0, z);
    if (onHead) letter.rotateX(-Math.PI / 2);
    g.add(letter, color, 'enamel');
  });
}

export function kickType(g: Form, id: KitId, r: number, h: number) {
  const off = id === 'gretsch';
  ink(
    g,
    id,
    r * (off ? 0.62 : 0.91),
    off ? r * 0.4 : 0,
    r * (off ? 0.48 : 0.62),
    h + 0.16,
    id === 'tama' ? 0xf8f9f8 : black,
    true,
  );
}

export function badge(g: Form, id: KitId, r: number) {
  if (id === 'gretsch') {
    g.face(0, 0, r + 0.4, 18.6, 3.2, shadow, 48);
    g.face(0, 0, r + 2.0, 18.2, 1.1, brass, 48);
    g.face(0, 0, r + 2.6, 16.3, 0.4, black, 48);
    g.face(0, 0, r + 2.86, 15.6, 0.35, brass, 48);
    for (let i = 0; i < 38; i++) {
      const a = (2 * Math.PI * i) / 38;
      g.face(13.8 * Math.sin(a), 13.8 * Math.cos(a), r + 3.05, 0.48, 0.18, black, 6);
    }
    ink(g, id, 22, 0, 5.3, r + 3.14, black);
  } else if (id === 'ludwig') {
    g.stamp(
      [
        [-10, -16],
        [10, -16],
        [12, -7],
        [16, -7],
        [16, 5],
        [13, 5],
        [17, 16],
        [-17, 16],
        [-13, 5],
        [-16, 5],
        [-16, -7],
        [-12, -7],
      ],
      r - 1,
      3,
      brass,
    );
    g.pad(0, 1.1, r + 2.61, 30, 8, 0.3, 0, black, 'enamel');
    ink(g, id, 26, 0, 1.1, r + 2.91, brass);
    g.pad(0, 10, r + 2.6, 17, 2.6, 0.29, 0, 0xf1d392);
    for (let i = -3; i <= 3; i++) g.pad(i * 1.72, 10, r + 2.8, 0.78, 1.7, 0.15, 0, shadow);
  } else {
    g.stamp(
      [
        [-25, -5],
        [-22, 8],
        [0, 13],
        [22, 8],
        [25, -5],
        [0, -13],
      ],
      r - 3,
      5,
      steel,
    );
    g.stamp(
      [
        [-23, -4],
        [-21, 7],
        [0, 11],
        [21, 7],
        [23, -4],
        [0, -11],
      ],
      r + 2.37,
      0.24,
      black,
      0.08,
    );
    ink(g, id, 26, 0, 3.1, r + 2.82, steel);
    for (const side of [-1, 1]) g.face(side * 19, 1.5, r + 2.7, 1.2, 0.7, steel, 10);
  }
  const y = id === 'ludwig' ? -9 : -5.3;
  g.face(0, y, r + 3.1, 3.8, 0.9, id === 'tama' ? steel : brass, 24);
  g.face(0, y, r + 3.61, 2.45, 0.31, black, 24, 'enamel');
}
