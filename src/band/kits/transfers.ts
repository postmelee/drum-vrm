import * as THREE from 'three';
import type { Punch } from './forming';

// Hand-drawn impressions, in local coordinates from the lower left.
// Reuse these contours on the larger, flat kick head and on the curved badge.
export type Outline = Punch[] | THREE.Path;
export type Print = (body: Outline, hole?: Outline, reverse?: boolean) => void;

const path = (x: number, y: number) => new THREE.Path().moveTo(x, y);
const circle = (r: number) => new THREE.Path().absarc(10, 10, r, 0, Math.PI * 2, false);

export function forks(print: Print) {
  print(circle(10), circle(9.35));
  print(circle(8.7));
  // Three identical forks crossed at the centre. The inner arms join below the handle.
  for (let i = 0; i < 3; i++) {
    const angle = (i * 2 * Math.PI) / 3;
    const turn = (x: number, y: number): Punch => [
      10 + x * Math.cos(angle) - y * Math.sin(angle),
      10 + x * Math.sin(angle) + y * Math.cos(angle),
    ];
    print(
      [
        turn(0, 7.95),
        turn(0.97, 6.15),
        turn(0.43, 6.15),
        turn(0.43, 4.5),
        turn(1.95, 3.55),
        turn(1.95, -6.8),
        turn(1.04, -6.8),
        turn(1.04, 3.0),
        turn(0, 3.68),
        turn(-1.04, 3),
        turn(-1.04, -6.8),
        turn(-1.95, -6.8),
        turn(-1.95, 3.55),
        turn(-0.43, 4.5),
        turn(-0.43, 6.15),
        turn(-0.97, 6.15),
      ],
      undefined,
      true,
    );
  }
  const cap = (x: number) => {
    print(
      [
        [x, 2],
        [x + 3.25, 18],
        [x + 7.55, 18],
        [x + 10.8, 2],
        [x + 7.56, 2],
        [x + 7, 5.6],
        [x + 3.8, 5.6],
        [x + 3.23, 2],
      ],
      [
        [x + 4.27, 8.25],
        [x + 5.4, 15.27],
        [x + 6.53, 8.25],
      ],
    );
  };
  print([
    [21, 18],
    [24.5, 18],
    [26.6, 11.6],
    [28.7, 18],
    [32.2, 18],
    [28.35, 7.9],
    [28.35, 2],
    [24.85, 2],
    [24.85, 7.9],
  ]);
  cap(31);
  print([
    [43, 2],
    [43, 18],
    [47.4, 18],
    [49.5, 8.1],
    [51.6, 18],
    [56, 18],
    [56, 2],
    [53.1, 2],
    [53.1, 12.7],
    [50.85, 2],
    [48.15, 2],
    [45.9, 12.7],
    [45.9, 2],
  ]);
  cap(57.2);
  print([
    [69.2, 2],
    [69.2, 18],
    [72.5, 18],
    [72.5, 11.9],
    [76.3, 11.9],
    [76.3, 18],
    [79.6, 18],
    [79.6, 2],
    [76.3, 2],
    [76.3, 9],
    [72.5, 9],
    [72.5, 2],
  ]);
  cap(80.8);
}

// Lowercase counters are open to a fine vertical cut in the ascender.
function loop(x: number, y: number, scale: number) {
  const s = scale;
  return path(x + 42 * s, y + 56 * s)
    .lineTo(x + 42 * s, y + 21 * s)
    .bezierCurveTo(x + 42 * s, y + 9 * s, x + 33 * s, y, x + 21 * s, y)
    .bezierCurveTo(x + 9 * s, y, x, y + 9 * s, x, y + 21 * s)
    .bezierCurveTo(x, y + 34 * s, x + 11 * s, y + 44 * s, x + 25 * s, y + 41 * s)
    .lineTo(x + 25 * s, y + 25.5 * s)
    .bezierCurveTo(x + 16 * s, y + 30 * s, x + 13 * s, y + 16 * s, x + 21 * s, y + 16 * s)
    .quadraticCurveTo(x + 26.5 * s, y + 16 * s, x + 26.5 * s, y + 22 * s)
    .lineTo(x + 26.5 * s, y + 56 * s);
}

export function monogram(print: Print) {
  print(loop(0, 0, 1));
  print(
    path(45, 41)
      .lineTo(60, 41)
      .lineTo(60, 18)
      .bezierCurveTo(60, 13, 65, 13, 65, 18)
      .bezierCurveTo(65, 30, 80, 30, 80, 18)
      .bezierCurveTo(80, 13, 85, 13, 85, 18)
      .lineTo(85, 41)
      .lineTo(100, 41)
      .lineTo(100, 16)
      .bezierCurveTo(100, 1, 84, -5, 72.5, 4)
      .bezierCurveTo(61, -5, 45, 1, 45, 16),
  );
  print(loop(45, 44, 0.285));
  print(
    path(59, 44)
      .lineTo(59, 50)
      .quadraticCurveTo(59, 56, 65, 56)
      .lineTo(65, 52)
      .quadraticCurveTo(63, 52, 63, 50)
      .lineTo(63, 44),
  );
  print(
    path(66, 56)
      .lineTo(66, 49)
      .bezierCurveTo(66, 42, 77, 42, 77, 49)
      .lineTo(77, 56)
      .lineTo(73, 56)
      .lineTo(73, 49)
      .bezierCurveTo(73, 47, 70, 47, 70, 49)
      .lineTo(70, 56),
  );
  print(
    path(79, 44)
      .lineTo(79, 51)
      .bezierCurveTo(79, 56, 84, 57, 86.5, 55)
      .bezierCurveTo(89, 57, 94, 56, 94, 51)
      .lineTo(94, 44)
      .lineTo(90, 44)
      .lineTo(90, 51)
      .bezierCurveTo(90, 53, 88.4, 53, 88.4, 51)
      .lineTo(88.4, 44)
      .lineTo(84.6, 44)
      .lineTo(84.6, 51)
      .bezierCurveTo(84.6, 53, 83, 53, 83, 51)
      .lineTo(83, 44),
  );
  print(
    path(95.4, 44)
      .lineTo(95.4, 48)
      .bezierCurveTo(98, 48, 94, 56, 101, 56)
      .lineTo(101, 52)
      .bezierCurveTo(99, 52, 102, 44, 95.4, 44),
  );
}

export function pen(print: Print) {
  // The main flourish meets the baseline under the tail of the P.
  print(
    path(0, 5)
      .bezierCurveTo(1, -2, 14, 0, 17, 9)
      .lineTo(27, 38)
      .lineTo(34, 38)
      .lineTo(27.3, 18)
      .bezierCurveTo(41, 19, 48, 41, 34, 41)
      .bezierCurveTo(19, 41, 11, 26, 16, 27)
      .quadraticCurveTo(20, 27, 22, 34)
      .lineTo(23, 34)
      .bezierCurveTo(21, 24, 11, 22, 14, 30)
      .bezierCurveTo(17, 38, 26, 43, 35, 43)
      .bezierCurveTo(58, 43, 48, 16, 26.7, 16)
      .lineTo(24, 9)
      .bezierCurveTo(20, -2, 1, -3, 0, 5),
  );
  print(
    path(49.4, 10)
      .bezierCurveTo(47, 4, 34, 4, 34, 10)
      .bezierCurveTo(34, 17, 41, 20, 46, 19)
      .bezierCurveTo(54, 17, 48, 11, 40, 11)
      .bezierCurveTo(38, 4, 46, 7, 48, 10),
    path(40.5, 12).bezierCurveTo(41.5, 18, 46, 20, 45, 16.5).quadraticCurveTo(44, 13, 40.5, 12),
  );
  print(
    path(62, 18)
      .lineTo(62.5, 19)
      .lineTo(68, 19)
      .lineTo(64.3, 8.6)
      .quadraticCurveTo(64, 6.3, 68, 8.5)
      .lineTo(68, 7)
      .quadraticCurveTo(62, 4.5, 59.3, 7)
      .bezierCurveTo(53, 4, 47.5, 7, 50.3, 13.7)
      .quadraticCurveTo(53.8, 21.2, 62, 18),
    path(61.5, 16.5).bezierCurveTo(59.8, 20, 55.6, 13.6, 55.4, 9).quadraticCurveTo(55.5, 6, 58.7, 8.5),
  );
  print(
    path(67, 6)
      .lineTo(71.5, 19)
      .lineTo(77, 19)
      .lineTo(76.4, 17.1)
      .bezierCurveTo(81, 21, 86, 19, 83, 13)
      .lineTo(78, 13)
      .quadraticCurveTo(80.4, 20, 76, 15.2)
      .lineTo(73, 6),
  );
  print(
    path(92, 38)
      .lineTo(98, 38)
      .lineTo(88.5, 9)
      .quadraticCurveTo(88, 6, 94, 9)
      .lineTo(94, 7.3)
      .quadraticCurveTo(81, 3.3, 82.6, 10),
  );
  // Split the long underline so its badge impression follows the shell radius.
  for (let x = 24; x < 96; x += 8)
    print([
      [x + (x === 24 ? 2 : 0), 3.8],
      [x + 8, 3.8],
      [x + 8, 0.5],
      [x, 0.5],
    ]);
}
