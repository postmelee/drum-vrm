import { workshop, blend } from './wardrobe-geometry.mjs';
import { portrait } from './wardrobe-head.mjs';

const palettes = [
  {
    shirt: 0x34333b,
    pants: 0xae8c65,
    hat: 0xede2cd,
    accent: 0xe3784c,
    skin: 0xe3aa84,
    shade: 0xae6a58,
    shoes: 0x31313e,
    sole: 0xe7dfce,
  },
  {
    shirt: 0x243448,
    pants: 0x537291,
    hat: 0x232434,
    accent: 0x68d7c0,
    skin: 0xa26549,
    shade: 0x643832,
    shoes: 0x242737,
    sole: 0xd1ced2,
  },
];

function shoe({ loft, cord }, { shoes, sole, accent }, side, s) {
  const foot = side + 'Foot';
  const outline = (x, y, z) => {
    const t = (z + 78) / 273;
    const edge = 1 - (z < 0 ? 0.1 : 0);
    return [s * (101 + x * edge + 4 * Math.sin(t * Math.PI)), y, z];
  };
  const opts = { n: 16, map: outline, flip: s < 0 };
  loft(
    [
      [0, 53, 136.5, 58.5, 0, 0.6],
      [3, 56, 136.5, 58.5],
      [9, 56, 136.5, 58.5],
    ],
    0x2b2330,
    foot,
    opts,
  );
  loft(
    [
      [8, 55, 135, 58.5, 0, 0.7],
      [10, 56, 136.5, 58.5],
      [29, 56, 136.5, 58.5],
      [33, 54, 135, 58.5, 0, 0.87],
    ],
    sole,
    foot,
    opts,
  );
  loft(
    [
      [32, 54, 134, 58.5],
      [48, 54, 132, 58.5],
      [62, 52, 124, 54],
      [69, 50, 111, 46],
      [84, 48, 88, 24],
      [114, 47, 66, 2],
      [122, 45, 59],
      [128, 43, 52, 0, 0, 0.6],
    ],
    shoes,
    foot,
    opts,
  );
  for (const f of [-1, 1]) {
    cord(
      [
        [49 * f, 60, 99],
        [52 * f, 56, 60],
        [46 * f, 72, 16],
        [39 * f, 84, -33],
      ].map(p => outline(...p)),
      [4, 6, 6, 3],
      sole,
      foot,
    );
  }
  cord(
    [
      [0, 45, -74],
      [0, 78, -65],
      [0, 107, -64],
    ].map(p => outline(...p)),
    7,
    accent,
    foot,
    4,
  );
  for (let i = 0; i < 4; i++) {
    const y = 76 + 8 * i,
      z = 146 - 17 * i;
    cord(
      [
        [-27, y - 9, z],
        [0, y, z + 1],
        [27, y - 9, z],
      ].map(p => outline(...p)),
      2.8,
      sole,
      foot,
    );
  }
}

function leg({ loft, fabric, count, triangle }, { pants, variant }, side, s) {
  const thigh = side + 'UpperLeg',
    shin = side + 'LowerLeg';
  const joint = (_, y) => (y < 740 ? blend(shin, thigh, (y - 443) / 164) : blend(thigh, 'Hips', (y - 726) / 190));
  const crease = (x, y, z, a, i) => {
    const degree = y < 190 ? 6 : y < 744 ? 11 : 2;
    const fold = Math.sin(3 * a + y / 55) * 0.035;
    return [s * (101 + x * (1 + fold)), y + degree * Math.sin(a + i * 0.25), z * (1 + fold)];
  };
  const cuff = count();
  let rim;
  fabric('pants', () => {
    loft(
      [
        [98, 59, 66, 12, 0, 0.59],
        [106, 62, 70, 15],
        [120, 64, 75, 17],
        [141, 71, 82, 13],
        [157, 64, 71, 10, 0, 0.7],
        [175, 74, 84, 11],
        [203, 70, 83, 2, 0, 0.88],
        [231, 69, 82, 1, 0, 0.68],
        [255, 74, 87, 1],
        [330, 78, 87, -5],
        [395, 80, 93, -6],
        [447, 80, 91, -8, 0, 0.83],
        [475, 85, 96, 2],
        [507, 80, 86, 5, 0, 0.74],
        [541, 88, 92, 9],
        [584, 85, 90, 7],
        [651, 89, 99, 4],
        [743, 95, 104, 5],
        [785, 95, 108, 0, 0],
        [824, 95, 109, 0, 0],
      ],
      pants,
      joint,
      { n: 12, map: crease, flip: s < 0, cap: false },
    );
    rim = count() - 12;
    for (let j = 1; j < 11; j++) triangle(cuff, cuff + j + 1, cuff + j, s < 0);
    if (!variant) {
      // Bellows pocket on each thigh with a layered flap.
      const pocket = (x, y, z) => [s * (179 + x), y + 0.09 * z, z + 5];
      loft(
        [
          [621, 12, 49, 0, 0, 0.64],
          [632, 24, 66],
          [721, 28, 68, 0, 0, 0.78],
          [744, 23, 63],
        ],
        pants,
        thigh,
        { map: pocket, flip: s < 0, n: 8 },
      );
      loft(
        [
          [710, 32, 60, 0, 0, 0.72],
          [715, 33, 66],
          [751, 27, 66],
        ],
        pants,
        thigh,
        { map: pocket, flip: s < 0, n: 8 },
      );
    }
  });
  return rim;
}

// Stitch the leg contours to one waistband. Ten edges of each leg continue
// into the waist. The remaining two turn under the saddle between the legs.
function trousers(shop, palette) {
  const { vertex, triangle, fabric, count } = shop;
  const left = leg(shop, palette, 'Left', 1);
  const right = leg(shop, palette, 'Right', -1);
  fabric('pants', () => {
    const { pants } = palette;
    const base = count();
    for (const [y, w, d, wt] of [
      [872, 191, 124, 0.36],
      [922, 196, 132, 0.19],
      [962, 185, 130, 0.035],
      [987, 179, 125, 0],
      [1021, 165, 117, 0],
    ]) {
      for (let j = 0; j < 20; j++) {
        const a = (j * Math.PI) / 10,
          side = j <= 10 ? 'Left' : 'Right',
          x = Math.sin(a);
        const q = wt * Math.min(1, Math.abs(x) * 1.6);
        const index = vertex([w * x, y, d * Math.cos(a) - 4], pants, { Hips: 1 - q, [side + 'UpperLeg']: q });
        if (index >= base + 20) {
          const next = j === 19 ? index - 19 : index + 1;
          triangle(index - 20, next - 20, next);
          triangle(index - 20, next, index);
        }
      }
    }
    const belt = count() - 20;
    for (let j = 1; j < 19; j++) triangle(belt, belt + j, belt + j + 1);
    const crotch = vertex([0, 858, 0], pants, 'Hips', 0.8);
    for (const start of [left, right]) {
      const reverse = start === right;
      const waist = k => {
        if (k === 9) return crotch;
        const column = (k + 2) % 12;
        return base + (reverse ? (20 - column) % 20 : column);
      };
      for (let k = 0; k < 12; k++) {
        const next = (k + 1) % 12;
        triangle(start + k, start + next, waist(next), reverse);
        triangle(start + k, waist(next), waist(k), reverse);
      }
    }
  });
}

function arm({ loft, fabric, cord }, { skin, shirt, accent }, side, s) {
  const upper = side + 'UpperArm',
    lower = side + 'LowerArm',
    hand = side + 'Hand';
  const across = (x, y, z) => [s * y, 1430 - x, z];
  const options = { map: across, flip: s < 0 };
  const rig = x => {
    const pos = Math.abs(x);
    if (pos < 158) return blend('UpperChest', side + 'Shoulder', (pos - 92) / 66);
    if (pos < 357) return blend(side + 'Shoulder', upper, (pos - 158) / 103);
    if (pos < 655) return blend(upper, lower, (pos - 434) / 122);
    return blend(lower, hand, (pos - 719) / 74);
  };
  loft(
    [
      [308, 45, 41, 0, 0, 0.63],
      [366, 52, 47, 0, 0, 0.68],
      [401, 50, 46],
      [453, 41, 40],
      [484, 39, 38],
      [500, 39, 38],
      [530, 43, 40],
      [577, 43, 39],
      [653, 34, 34],
      [719, 27, 31],
      [752, 23, 32],
      [784, 26, 41],
      [812, 27, 44],
      [839, 21, 43],
      [847, 19, 38],
    ],
    skin,
    rig,
    { ...options, n: 10 },
  );
  fabric('shirt', () => {
    loft(
      [
        [100, 58, 85],
        [158, 78, 102, 0, 8],
        [195, 84, 102, 0, 12],
        [219, 87, 98, 0, 14],
        [238, 84, 93, 0, 14, 0.79],
        [252, 82, 92, 0, 13],
        [307, 76, 87, 0, 7],
        [331, 75, 84, 0, 5, 0.72],
        [350, 79, 88, 0, 6],
        [365, 77, 84, 0, 6],
        [371, 77, 86, 0, 6, 0.73],
        [379, 78, 86, 0, 6],
        [382, 77, 84, 0, 6],
      ],
      shirt,
      rig,
      options,
    );
  });
  if (s === 1) {
    loft(
      [
        [689, 31, 34],
        [691, 33, 36],
        [714, 32, 36],
        [716, 30, 35],
      ],
      accent,
      lower,
      { ...options, n: 9 },
    );
  }
  // Slightly cupped, with four separate bent fingers and opposed thumb.
  for (let i = 0; i < 4; i++) {
    const z = 31 - i * 20,
      tip = 866 + [0, 4, 0, -8][i];
    cord(
      [
        [820, 1436, z],
        [844, 1436, z],
        [tip, 1414, z],
        [tip - 3, 1391, z],
        [tip - 25, 1380, z],
        [tip - 36, 1382, z],
      ].map(([x, y, z]) => [s * x, y, z]),
      [11, 11, 10, 10, 9, 6],
      skin,
      hand,
      6,
    );
  }
  cord(
    [
      [s * 782, 1421, 20],
      [s * 811, 1407, 40],
      [s * 834, 1399, 44],
      [s * 847, 1393, 31],
    ],
    [18, 15, 13, 9],
    skin,
    hand,
    7,
  );
}

function torso({ fabric, loft, cord }, { shirt, accent, sole, variant }) {
  const spine = (_, y) =>
    y < 1060
      ? blend('Hips', 'Spine', (y - 930) / 130)
      : y < 1210
        ? blend('Spine', 'Chest', (y - 1060) / 150)
        : blend('Chest', 'UpperChest', (y - 1210) / 145);
  fabric('shirt', () => {
    loft(
      [
        [977, 208, 157, 3, 0, 0.72],
        [983, 210, 159, 3],
        [997, 213, 160, 2],
        [1002, 211, 156, 0, 0, 0.7],
        [1012, 212, 157],
        [1035, 210, 151, 2],
        [1057, 203, 145, 1, 0, 0.72],
        [1072, 206, 143],
        [1110, 192, 129],
        [1170, 196, 127, 3],
        [1200, 208, 127, 2],
        [1250, 208, 127, 2],
        [1300, 208, 127, 2],
        [1350, 208, 127, 2],
        [1400, 208, 127, 2],
        [1430, 209, 115],
        [1460, 195, 100],
        [1488, 147, 83],
        [1498, 91, 74, -2],
      ],
      shirt,
      spine,
      {
        n: 24,
        map: (x, y, z, a) => {
          const fold = y < 1200 ? (1200 - y) / 270 : 0;
          return [x, y + fold * 7 * Math.sin(4 * a), z + fold * 8 * Math.sin(5 * a + y / 100)];
        },
      },
    );
    loft(
      [
        [1487, 91, 75, -2, 0, 0.62],
        [1497, 96, 78, -2],
        [1505, 90, 72, -2],
        [1508, 70, 65, -2],
      ],
      shirt,
      'UpperChest',
      {
        n: 16,
        map: (x, y, z, a) => [x, y - 12 * Math.cos(a), z],
      },
    );
  });
  // Screen print follows the chest. Back print reads from the stage.
  for (const front of [-1, 1]) {
    const point = (x, y) => [x, y, 2 + front * 128 * Math.sqrt(1 - (x / 208) ** 2)];
    const ink = front > 0 ? sole : accent;
    const orbit = (r, start, end, k) =>
      Array.from({ length: k + 1 }, (_, i) => {
        const a = start + ((end - start) * i) / k;
        return point(r * Math.cos(a), 1304 + r * Math.sin(a));
      });
    cord(orbit(78, 0.28, 3.01, 11), 4, ink, spine, 4);
    cord(orbit(78, 3.45, 5.84, 11), 4, ink, spine, 4);
    for (let i = -2; i <= 2; i++) {
      const x = 21 * i,
        h = (variant ? [16, 32, 57, 23, 17] : [14, 42, 59, 35, 14])[2 + front * i];
      cord([point(x - 8, 1304 - h), point(x + 8, 1304 + h)], 8, i === 0 ? accent : ink, spine, 6);
    }
  }
}

/** Add one complete fan to the supplied T pose, in a single draw call. */
export function dress(root, bones, variant = 0) {
  const style = variant % 2;
  const palette = { ...palettes[style], variant: style };
  const shop = workshop(bones);
  trousers(shop, palette);
  torso(shop, palette);
  for (const s of [-1, 1]) {
    const side = s > 0 ? 'Left' : 'Right';
    arm(shop, palette, side, s);
    shoe(shop, palette, side, s);
  }
  portrait(shop, palette);
  const mesh = shop.attach(root, style ? 'Denim' : 'Canvas');
  mesh.userData.baseColors = [palette.shirt, palette.pants, palette.hat];
  return mesh;
}
