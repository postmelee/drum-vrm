import { workshop, blend } from './wardrobe-geometry.mjs';
import { houseHead } from './house-hair.mjs';
import { houseTop } from './house-attire.mjs';

// The house uses the exact same bind pose as the two featured dancers.
// Dimensions below are millimetres. Fit changes alter the cloth, never the rig.
const looks = [
  // Name, top, bottoms, back print, fit, skin, hair, shirt, pants, accent, headwear.
  ['Fade', 'tee', 'shorts', 'split', 'broad', 0xad6948, 0x211c20, 0x303039, 0x727060, 0xe5d9bc],
  ['Shag', 'tee', 'jeans', 'orbit', 'regular', 0xd0936d, 0x51302b, 0x49434b, 0x435974, 0xd09774],
  ['Knot', 'tank', 'cargo', 'line', 'slim', 0x814838, 0x241b23, 0xbcb1a1, 0x484d40, 0x9e4538],
  ['Bob', 'hood', 'jeans', 'plain', 'slim', 0xe8ad8b, 0xba8758, 0x713f43, 0x363844, 0xc5beb6],
  ['Shaved', 'tank', 'shorts', 'plain', 'broad', 0xc9895d, 0x3b2825, 0x3d4144, 0x594437, 0xc1b9ab],
  ['Pony', 'tee', 'jeans', 'bars', 'slim', 0xe2ad84, 0x62312a, 0x28313d, 0x5c7186, 0xb2beac],
  ['Twists', 'tee', 'cargo', 'plain', 'regular', 0x834936, 0x211a1f, 0x776959, 0x48433c, 0xe2ca94],
  ['Crew', 'hood', 'shorts', 'plain', 'broad', 0xe3ac86, 0x734330, 0x333844, 0x43414a, 0xd5a36e],
  ['Reverse', 'tee', 'cargo', 'line', 'regular', 0xbb7654, 0x281d20, 0x394641, 0x95836b, 0xe8c361, 0x9a4d39],
  ['Crest', 'tank', 'jeans', 'spark', 'slim', 0xd69972, 0x33212b, 0x312d3b, 0x34333e, 0xba6260],
].map(([name, top, cut, print, build, skin, hair, shirt, pants, accent, cap = 0x303038]) => ({
  name,
  top,
  cut,
  print,
  skin,
  hair,
  shirt,
  pants,
  accent,
  cap,
  slim: build === 'slim',
  broad: build === 'broad',
}));

export const houseStyles = looks.map(style => style.name);

function trainer({ loft, cord }, { name, slim, accent }, side, sign) {
  const bone = side + 'Foot';
  const pale = name === 'Bob' || name === 'Crew' || name === 'Twists';
  const rubber = pale ? 0x312e36 : 0xd4cec2;
  const upper = pale ? 0xddd6c4 : 0x2c2933;
  const map = (x, y, z) => [101 * sign + x * (z < 0 ? 0.9 : 1) * (slim ? 0.94 : 1), y, z];
  // Keep both the toe and heel pivots at sole height, including narrow shoes.
  loft(
    [
      [0, 52, 136.5, 58.5, 0, 0.5],
      [6, 56, 136.5, 58.5],
      [27, 56, 136.5, 58.5],
      [31, 53, 133, 58.5],
    ],
    rubber,
    bone,
    { n: 10, map },
  );
  loft(
    [
      [29, 53, 133, 58],
      [54, 53, 132, 58],
      [68, 50, 114, 46],
      [88, 46, 80, 16],
      [125, 46, 60, 1, 0, 0.87],
    ],
    upper,
    bone,
    { n: 10, map },
  );
  cord(
    [
      [0, 39, -73],
      [0, 69, -68],
      [0, 109, -61],
    ].map(p => map(...p)),
    6,
    accent,
    bone,
    4,
  );
  cord(
    [
      [44 * sign, 68, 104],
      [52 * sign, 56, 58],
      [44 * sign, 79, 10],
    ].map(p => map(...p)),
    [4, 6, 4],
    rubber,
    bone,
    4,
  );
  for (const i of [0, 1]) {
    cord(
      [
        [-25, 72 + 10 * i, 125 - 19 * i],
        [0, 81 + 10 * i, 125 - 19 * i],
        [25, 72 + 10 * i, 125 - 19 * i],
      ].map(p => map(...p)),
      3,
      rubber,
      bone,
      3,
    );
  }
}

function half({ count, loft, triangle, fabric }, { cut, pants, skin, slim, accent }, side, sign) {
  const thigh = side + 'UpperLeg',
    shin = side + 'LowerLeg';
  const joint = (_, y) => (y < 740 ? blend(shin, thigh, (y - 443) / 164) : blend(thigh, 'Hips', (y - 726) / 190));
  const center = (x, y, z) => [101 * sign + x, y, z];
  const shorts = cut === 'shorts',
    cargo = cut === 'cargo';
  if (shorts) {
    loft(
      [
        [218, 39, 43],
        [316, 54, 60, -7],
        [399, 62, 67, -3],
        [464, 54, 54],
        [512, 58, 59, 7],
        [547, 60, 64, 7],
        [605, 66, 76, 1, 0, 0.7],
      ],
      skin,
      joint,
      { n: 9, map: center },
    );
    loft(
      [
        [98, 41, 51],
        [161, 43, 52],
        [224, 46, 55, -1],
        [255, 50, 57, -3],
      ],
      0xe6e0d5,
      shin,
      { n: 10, map: center },
    );
    loft(
      [
        [224, 48, 57, -1],
        [236, 51, 59, -2],
      ],
      accent,
      shin,
      { n: 10, map: center },
    );
  }
  const legs = shorts
    ? [
        [546, 92, 91, 6, 0, 0.65],
        [555, 95, 94, 5],
        [605, 94, 99],
      ]
    : [
        [98, 58, 68, 12, 0, 0.62],
        [140, 70, 84, 7],
        [158, 63, 73, 9, 0, 0.65],
        [177, 70, 78, 7],
        [238, 66, 81],
        [362, 77, 86, -4],
        [469, 82, 91, 5],
        [500, 78, 86, 7, 0, 0.74],
        [540, 84, 92, 6],
        [589, 84, 90, 4],
      ];
  const scale = cargo ? 1 : slim ? 0.87 : 0.95;
  const map = (x, y, z, a, i) => {
    const k = y < 744 ? 1 + 0.029 * Math.cos(a * 3 + i) : 1;
    return [sign * (101 + x * k * scale), y + (y < 744 ? 6 : 2) * Math.sin(a + i * 0.25), z * k * scale];
  };
  let rim;
  fabric('pants', () => {
    const bottom = count();
    loft([...legs, [663, 88, 98, 4], [743, 95, 105, 5], [787, 95, 108], [824, 95, 109]], pants, joint, {
      n: 12,
      map,
      flip: sign < 0,
      cap: false,
    });
    rim = count() - 12;
    for (let k = 1; k < 11; k++) triangle(bottom, bottom + k + 1, bottom + k, sign < 0);
    if (cargo) {
      loft(
        [
          [617, 17, 58, 0, 0, 0.7],
          [644, 22, 68],
          [708, 26, 63, 0, 0, 0.78],
          [714, 32, 69],
          [747, 26, 68],
        ],
        pants,
        thigh,
        { n: 7, map: (x, y, z) => [sign * (179 + x), y + 0.09 * z, z], flip: sign < 0 },
      );
    }
  });
  return rim;
}

// Join both leg openings to a continuous waist. Inner edges turn under
// the saddle, outer edges blend into the hips as the leg rises.
function lowerBody(shop, look) {
  const { vertex, triangle, fabric, count } = shop;
  const left = half(shop, look, 'Left', 1),
    right = half(shop, look, 'Right', -1);
  fabric('pants', () => {
    const first = count();
    for (const [y, w, d, wt] of [
      [872, 191, 124, 0.36],
      [922, 196, 132, 0.19],
      [962, 183, 130, 0.035],
      [1021, 163, 117, 0],
    ]) {
      for (let j = 0; j < 20; j++) {
        const a = (j * Math.PI) / 10,
          side = j <= 10 ? 'Left' : 'Right',
          x = Math.sin(a);
        const q = wt * Math.min(1, Math.abs(x) * 1.6);
        const index = vertex([w * x, y, d * Math.cos(a) - 4], look.pants, { Hips: 1 - q, [side + 'UpperLeg']: q });
        if (index >= first + 20) {
          const next = j === 19 ? index - 19 : index + 1;
          triangle(index - 20, next - 20, next);
          triangle(index - 20, next, index);
        }
      }
    }
    const belt = count() - 20;
    for (let j = 1; j < 19; j++) triangle(belt, belt + j, belt + j + 1);
    const crotch = vertex([0, 858, 0], look.pants, 'Hips', 0.8);
    for (const start of [left, right]) {
      const flip = start === right;
      const waist = k => {
        if (k === 9) return crotch;
        const column = (k + 2) % 12;
        return first + (flip ? (20 - column) % 20 : column);
      };
      for (let k = 0; k < 12; k++) {
        const next = (k + 1) % 12;
        triangle(start + k, start + next, waist(next), flip);
        triangle(start + k, waist(next), waist(k), flip);
      }
    }
  });
}

export function dressHouse(root, bones, index) {
  const style = looks[index];
  if (!Number.isInteger(index) || !style) throw RangeError('Unknown house style');
  const mesh = workshop(bones);
  lowerBody(mesh, style);
  trainer(mesh, style, 'Left', 1);
  trainer(mesh, style, 'Right', -1);
  houseTop(mesh, style);
  houseHead(mesh, style);
  const dressed = mesh.attach(root, style.name);
  dressed.userData.baseColors = [style.shirt, style.pants, style.cap];
  return dressed;
}
