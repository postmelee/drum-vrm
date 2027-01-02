import * as THREE from 'three';
import { black, brass, Form, shadow, steel, type Punch } from './forming';
import type { KitId } from './index';
import { forks, monogram, pen, type Outline, type Print } from './transfers';
import { curve, plateDetails } from './plates';

// Original outlines shared between the shell plate and the resonant head.
const path = (x: number, y: number) => new THREE.Path().moveTo(x, y);

function star(print: Print) {
  // Fan of rays inside the leaning rectangular seal.
  const border: Punch[] = [
    [0, 0],
    [13, 0],
    [13, 18],
    [0, 18],
  ];
  print(border, [
    [0.65, 0.65],
    [12.35, 0.65],
    [12.35, 17.35],
    [0.65, 17.35],
  ]);
  for (let i = 0; i < 19; i++) {
    const point = (u: number): Punch => {
      const a = (u * Math.PI * 2) / 19,
        x = Math.cos(a),
        y = Math.sin(a);
      const d = Math.min(6.5 / Math.abs(x), 9 / Math.abs(y));
      return [6.5 + d * x, 9 + d * y];
    };
    print([[6.5, 9], point(i), point(i + 0.52)]);
  }
  print([
    [14, 18],
    [29, 18],
    [29, 13],
    [27.5, 13],
    [26.5, 16.5],
    [24, 16.5],
    [24, 1.4],
    [26, 1],
    [26, 0],
    [17, 0],
    [17, 1],
    [19, 1.4],
    [19, 16.5],
    [16.5, 16.5],
    [15.5, 13],
    [14, 13],
  ]);
  for (const d of [24, 61]) {
    const a: Punch[] = [
      [0, 0],
      [0, 1],
      [1.5, 1.4],
      [6.6, 18],
      [10.8, 18],
      [16.1, 1.4],
      [17.6, 1],
      [17.6, 0],
      [9.5, 0],
      [9.5, 1],
      [11, 1.4],
      [10, 5],
      [4.6, 5],
      [3.5, 1.4],
      [5, 1],
      [5, 0],
    ];
    print(
      a.map(([x, y]) => [x + d, y]),
      [
        [d + 5.1, 6.65],
        [d + 9.6, 6.65],
        [d + 7.3, 14.7],
      ],
    );
  }
  print([
    [41, 0],
    [41, 1],
    [42.6, 1.4],
    [42.6, 16.5],
    [41, 17],
    [41, 18],
    [48.5, 18],
    [51.4, 7.2],
    [54.8, 18],
    [61.3, 18],
    [61.3, 17],
    [60, 16.5],
    [60, 1.4],
    [61.4, 1],
    [61.4, 0],
    [54, 0],
    [54, 1],
    [55.5, 1.4],
    [55.5, 14.5],
    [50.9, 0],
    [48.9, 0],
    [44.6, 14.7],
    [44.6, 1.4],
    [46.1, 1],
    [46.1, 0],
  ]);
}

function bassDrum(print: Print) {
  // Offset Gretsch G, with a drum hoop, two spurs and a cymbal above.
  const arc = (from: number, to: number) => {
    const ring: Punch[] = [];
    for (const radius of [21, 20]) {
      for (let i = 0; i <= 24; i++) {
        const a = from + ((to - from) * (radius === 21 ? i : 24 - i)) / 24;
        ring.push([23 + radius * Math.cos(a), 28 + radius * Math.sin(a)]);
      }
    }
    print(ring);
  };
  arc(0.27, 4.29);
  arc(4.64, 5.72);
  print([
    [0, 8],
    [8, 14],
    [9.3, 13.2],
  ]);
  print([
    [46, 7.5],
    [37.7, 13.1],
    [38.9, 14.2],
  ]);
  print([
    [22.5, 48],
    [22.5, 66],
    [23.6, 66],
    [23.6, 48],
  ]);
  print([
    [8, 63.4],
    [18, 64],
    [23.1, 65.6],
    [28, 64],
    [38, 63.4],
    [23.1, 62.8],
  ]);
  for (const x of [14, 27])
    print([
      [x, 50.5],
      [x, 53.2],
      [x + 6, 53.2],
      [x + 6, 50.5],
    ]);
  print(
    path(35, 33)
      .bezierCurveTo(27.5, 42, 13, 36, 14, 27)
      .quadraticCurveTo(15, 21, 24.6, 22.7)
      .lineTo(28, 29)
      .lineTo(33, 29)
      .lineTo(18.5, 0)
      .lineTo(13.7, 0)
      .lineTo(22.1, 17.4)
      .bezierCurveTo(12, 16, 7, 22.6, 9.9, 30.8)
      .bezierCurveTo(13, 42, 30, 47.3, 37.1, 37.4),
  );
  const skew = (x: number, pts: Punch[]) => pts.map(([a, b]): Punch => [x + a + 0.46 * b, b + 18]);
  const letter = (x: number, pts: Punch[], hole?: Punch[]) =>
    print(skew(x, pts), hole ? skew(x, hole) : undefined);
  letter(
    30,
    [
      [0, 0],
      [0, 10],
      [6, 10],
      [8, 8],
      [8, 5.8],
      [5.7, 4],
      [8, 0],
      [4.7, 0],
      [2.8, 4],
      [2.8, 0],
    ],
    [
      [2.8, 5.9],
      [4.8, 5.9],
      [4.8, 8],
      [2.8, 8],
    ],
  );
  letter(39, [
    [0, 0],
    [0, 10],
    [6.5, 10],
    [6.5, 8],
    [2.7, 8],
    [2.7, 6.3],
    [6, 6.3],
    [6, 4],
    [2.7, 4],
    [2.7, 2],
    [6.5, 2],
    [6.5, 0],
  ]);
  letter(47, [
    [0, 0],
    [0, 11.8],
    [-8, 11.8],
    [-8, 14],
    [20, 14],
    [20, 11.8],
    [3.3, 11.8],
    [3.3, 0],
  ]);
  letter(52, [
    [7, 10],
    [7, 7.5],
    [3.3, 7.5],
    [7, 3.5],
    [7, 1.5],
    [5.5, 0],
    [0, 0],
    [0, 2.3],
    [4, 2.3],
    [0, 6.4],
    [0, 8.8],
    [1.3, 10],
  ]);
  letter(61, [
    [7, 10],
    [7, 7.6],
    [3, 7.6],
    [3, 2.5],
    [7, 2.5],
    [7, 0],
    [2, 0],
    [0, 2],
    [0, 8],
    [2, 10],
  ]);
  letter(70, [
    [0, 0],
    [0, 10],
    [2.8, 10],
    [2.8, 6],
    [5.5, 6],
    [5.5, 14],
    [8.2, 14],
    [8.2, 0],
    [5.5, 0],
    [5.5, 3.9],
    [2.8, 3.9],
    [2.8, 0],
  ]);
}

function script(print: Print) {
  print(
    path(36, 19)
      .bezierCurveTo(45, 19, 41, 29, 33, 29)
      .bezierCurveTo(28, 29, 24, 21, 20, 9)
      .bezierCurveTo(1, 16, -5, 0, 6, 0)
      .quadraticCurveTo(15, -1, 20.8, 4.5)
      .quadraticCurveTo(25, -0.1, 32, 0)
      .lineTo(48, 0)
      .lineTo(48, 4)
      .lineTo(32, 4)
      .quadraticCurveTo(27, 4, 23.5, 7)
      .bezierCurveTo(26, 13, 29, 25, 33, 25)
      .quadraticCurveTo(36, 25, 36, 20)
      .bezierCurveTo(31, 23, 30, 19, 36, 19),
    path(15.8, 6.1).bezierCurveTo(6, 8, 1, 4, 8, 3.5).quadraticCurveTo(13, 3.5, 15.8, 6.1),
  );
  print(
    path(33, 12)
      .lineTo(33, 8)
      .bezierCurveTo(33, 4, 38, 4, 41, 6)
      .lineTo(44, 5)
      .lineTo(46, 6)
      .lineTo(46, 18)
      .lineTo(42, 18)
      .lineTo(42, 9)
      .quadraticCurveTo(38, 6, 38, 10)
      .lineTo(38, 12),
  );
  print(
    path(33, 12)
      .lineTo(33, 14)
      .quadraticCurveTo(33, 16, 31, 14)
      .lineTo(31, 17)
      .quadraticCurveTo(38, 20, 38, 16)
      .lineTo(38, 12),
  );
  const bowl = (x: number, d: boolean) =>
    print(
      path(x + 8, 17)
        .bezierCurveTo(x, 22, x - 3, 6, x + 4, 5.5)
        .lineTo(x + 8, 6.2)
        .lineTo(x + 9, 5.5)
        .lineTo(x + 12, 5.5)
        .lineTo(x + 12, d ? 25 : 18)
        .lineTo(x + 8, d ? 25 : 18),
      path(x + 8, 14.8).bezierCurveTo(x + 4, 18, x + 3, 6, x + 8, 9),
    );
  bowl(47, true);
  print(
    path(61, 18)
      .lineTo(65, 18)
      .lineTo(65, 10)
      .quadraticCurveTo(65, 6, 67.5, 9)
      .lineTo(67.5, 16)
      .lineTo(71, 16)
      .lineTo(71, 10)
      .quadraticCurveTo(71, 6, 73.8, 9)
      .lineTo(73.8, 18)
      .lineTo(77.8, 18)
      .lineTo(77.8, 9)
      .quadraticCurveTo(77, 3.6, 69.4, 6.5)
      .quadraticCurveTo(61, 3.5, 61, 9),
  );
  print([
    [79.5, 5.5],
    [79.5, 18],
    [83.4, 18],
    [83.4, 5.5],
  ]);
  print(new THREE.Path().absarc(81.4, 22, 2.35, 0, 2 * Math.PI, false));
  bowl(84, false);
  print(
    path(92, 6)
      .quadraticCurveTo(92, 4, 89, 4)
      .lineTo(79, 4)
      .lineTo(79, 0)
      .lineTo(89, 0)
      .quadraticCurveTo(96, 0, 96, 6),
  );
  print(
    path(52, 5)
      .lineTo(54, 5)
      .lineTo(54, 2)
      .quadraticCurveTo(56, 0.5, 58, 2)
      .lineTo(58, 5)
      .lineTo(60, 5)
      .lineTo(60, 2)
      .bezierCurveTo(60, -1, 52, -1, 52, 2),
  );
  print([
    [69, 5],
    [69, 3.7],
    [64, 3.7],
    [69, 1.5],
    [69, 0],
    [62, 0],
    [62, 1.4],
    [66.5, 1.4],
    [62, 3.6],
    [62, 5],
  ]);
  print(
    [
      [70, 0],
      [72.5, 5],
      [75, 5],
      [78, 0],
      [76, 0],
      [75.5, 1],
      [72.5, 1],
      [72, 0],
    ],
    [
      [73, 2],
      [75, 2],
      [74, 3.9],
    ],
  );
}

// Width, centre line, and baseline stretch in each drawing's own units.
const designs = {
  ludwig: { draw: script, width: 96, centre: 14, slant: 0.095, head: 0.75, level: 0.69 },
  gretsch: { draw: bassDrum, width: 84, centre: 33, slant: 0, head: 0.53, level: 0.34 },
  tama: { draw: star, width: 78, centre: 9, slant: 0.14, head: 0.785, level: 0.68 },
  yamaha: { draw: forks, width: 91.6, centre: 10, slant: 0, head: 0.84, level: 0.68 },
  dw: { draw: monogram, width: 101, centre: 29, slant: 0, head: 0.47, level: 0.71 },
  pearl: { draw: pen, width: 98, centre: 21, slant: 0, head: 0.665, level: 0.68 },
};

function ink(
  g: Form,
  id: KitId,
  width: number,
  x0: number,
  y0: number,
  z: number,
  color: number,
  onHead = false,
  radius = 0,
) {
  const mark = designs[id],
    scale = width / mark.width;
  // The library's shell frame is left handed at the front.
  const map = (x: number, y: number) =>
    new THREE.Vector2(
      x0 + width / 2 - (x + mark.slant * (y - mark.centre)) * scale,
      y0 + (y - mark.centre) * scale,
    );
  const outline = (p: Outline) =>
    Array.isArray(p) ? p.map(([x, y]) => map(x, y)) : p.getPoints(8).map(v => map(v.x, v.y));
  mark.draw((body, hole, reverse) => {
    const shape = new THREE.Shape(outline(body));
    if (hole) shape.holes.push(new THREE.Path(outline(hole)));
    const letter = new THREE.ShapeGeometry(shape).translate(0, 0, z + (reverse ? 0.11 : 0));
    if (onHead) letter.rotateX(-Math.PI / 2);
    else if (radius) curve(letter, radius);
    g.add(letter, reverse ? 0xfcfbf6 : color, 'enamel');
  });
}

export function kickType(g: Form, id: KitId, r: number, h: number) {
  const { head, level } = designs[id];
  const color = id === 'tama' || id === 'dw' ? 0xf8f9f8 : black;
  ink(g, id, r * head, id === 'gretsch' ? r * 0.37 : 0, r * level, h + 0.2, color, true);
  if (id === 'dw') ink(g, id, r * 0.075, 0, -r * 0.86, h + 0.2, color, true);
}

export function badge(g: Form, id: KitId, r: number) {
  if (id === 'dw' || id === 'yamaha' || id === 'pearl') {
    plateDetails(g, id, r);
    const [width, y] = id === 'dw' ? [33, 1.5] : id === 'yamaha' ? [33.7, 5] : [30, 5.1];
    ink(g, id, width, 0, y, r + 2.88, black, false, r);
    return;
  }
  if (id === 'gretsch') {
    g.face(0, 0, r + 0.4, 18.6, 3.2, shadow, 48);
    g.face(0, 0, r + 2.0, 18.2, 1.1, brass, 48);
    g.face(0, 0, r + 2.6, 16.3, 0.4, black, 48);
    g.face(0, 0, r + 2.86, 15.6, 0.35, brass, 48);
    for (let i = 0; i < 38; i++) {
      const a = (2 * Math.PI * i) / 38;
      g.face(13.8 * Math.sin(a), 13.8 * Math.cos(a), r + 3.05, 0.48, 0.18, black, 6);
    }
    ink(g, id, 16.9, 0, 4.8, r + 3.14, black);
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
    ink(g, id, 23, 0, 1.1, r + 2.91, brass);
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
    ink(g, id, 31, 0, 3.1, r + 2.82, steel);
    for (const side of [-1, 1]) g.face(side * 19, 1.5, r + 2.7, 1.2, 0.7, steel, 10);
  }
  const y = id === 'ludwig' ? -9 : -5.3;
  g.face(0, y, r + 3.1, 3.8, 0.9, id === 'tama' ? steel : brass, 24);
  g.face(0, y, r + 3.61, 2.45, 0.31, black, 24, 'enamel');
}
