import { blend } from './wardrobe-geometry.mjs';

const torso = (_, y) =>
  y < 1060
    ? blend('Hips', 'Spine', (y - 930) / 130)
    : y < 1210
      ? blend('Spine', 'Chest', (y - 1060) / 150)
      : blend('Chest', 'UpperChest', (y - 1210) / 145);

function arm({ loft, cord, oval, fabric }, { skin, shirt, accent, top, broad, slim, name }, side, sign) {
  const shoulder = side + 'Shoulder',
    upper = side + 'UpperArm';
  const lower = side + 'LowerArm',
    hand = side + 'Hand';
  const rig = x => {
    const radius = Math.abs(x);
    if (radius < 158) return blend('UpperChest', shoulder, (radius - 92) / 66);
    if (radius < 357) return blend(shoulder, upper, (radius - 158) / 103);
    if (radius < 655) return blend(upper, lower, (radius - 434) / 122);
    return blend(lower, hand, (radius - 719) / 74);
  };
  const fit = broad ? 1.1 : slim ? 0.86 : 1;
  const across = (x, y, z) => {
    const r = y < 630 ? fit : 1;
    return [y * sign, 1430 - r * x, z * r];
  };
  const opts = { map: across, flip: sign < 0, n: 8 };
  const tank = top === 'tank',
    hood = top === 'hood';
  const deltoid = tank
    ? [
        [99, 43, 62],
        [153, 59, 73],
        [197, 66, 74, 0, 3],
        [234, 62, 67, 0, 8],
        [286, 53, 52],
      ]
    : [];
  loft(
    [
      ...(hood
        ? []
        : [
            ...deltoid,
            [321, 52, 45, 0, 0, tank ? 1 : 0.7],
            [399, 49, 45],
            [483, 40, 38],
            [505, 40, 38],
            [563, 44, 40],
            [651, 33, 34],
          ]),
      [699, 29, 30],
      [751, 23, 32],
      [791, 25, 42],
      [828, 26, 42],
      [848, 18, 38],
    ],
    skin,
    rig,
    opts,
  );
  if (!tank) {
    const cuff = hood
      ? [
          [426, 66, 63],
          [481, 59, 59, 0, 0, 0.75],
          [506, 66, 66],
          [603, 54, 54],
          [646, 52, 56],
          [669, 56, 59],
          [686, 38, 42, 0, 0, 0.63],
          [717, 36, 41],
        ]
      : [
          [339, 76, 82, 0, 7, 0.72],
          [356, 77, 85, 0, 6],
          [378, 75, 84, 0, 6],
        ];
    fabric('shirt', () => {
      // Retain the cap of the sleeve when a full overhead swing folds
      // the upper-arm rings across the clavicle.
      oval([sign * 183, 1430, 0], [70 * fit, 64 * fit, 74 * fit], shirt, shoulder);
      loft(
        [
          [105, 53, 78],
          [170, 73, 99, 0, 4],
          [215, 82, 98, 0, 12],
          [250, 79, 92, 0, 11, 0.87],
          [308, 75, 84, 0, 8],
          ...cuff,
        ],
        shirt,
        rig,
        opts,
      );
    });
  }
  if (sign === 1 && !hood)
    loft(
      [
        [690, 33, 35],
        [715, 31, 35],
      ],
      accent,
      lower,
      opts,
    );
  if ((name === 'Shaved' || name === 'Crest') && sign === -1) {
    for (const x of [354, 382])
      loft(
        [
          [x, 52, 48],
          [x + 12, 52, 48],
        ],
        0x392e34,
        upper,
        opts,
      );
  }
  for (let i = 0; i < 4; i++) {
    const z = 30 - i * 20,
      tip = 866 + [0, 4, 0, -8][i];
    cord(
      [
        [sign * 825, 1436, z],
        [sign * tip, 1420, z],
        [sign * (tip - 5), 1389, z],
        [sign * (tip - 33), 1380, z],
      ],
      [12, 11, 10, 7],
      skin,
      hand,
      4,
    );
  }
  cord(
    [
      [sign * 783, 1420, 20],
      [sign * 815, 1405, 45],
      [sign * 844, 1393, 32],
    ],
    [17, 14, 10],
    skin,
    hand,
    5,
  );
}

function hood({ loft, cord, fabric }, { shirt, accent }) {
  fabric('shirt', () =>
    loft(
      [
        [1271, 44, 20, -132, 0, 0.65],
        [1305, 91, 39, -136],
        [1378, 131, 62, -136],
        [1419, 127, 58, -123, 0, 0.7],
        [1450, 151, 65, -109],
        [1497, 136, 74, -71],
        [1525, 99, 60, -55, 0, 0.78],
      ],
      shirt,
      torso,
      { n: 12, map: (x, y, z, a) => [x, y + 12 * Math.sin(a), z] },
    ),
  );
  for (const s of [-1, 1]) {
    cord(
      [
        [51 * s, 1480, 75],
        [57 * s, 1422, 126],
        [63 * s, 1374, 133],
        [68 * s, 1332 + 17 * s, 134],
      ],
      4,
      accent,
      torso,
      4,
    );
  }
}

// Restrained marks are independent of the shirt dye. The points follow a
// faceted cylinder so they stay just above the fitted cloth in a bowed pose.
function printTop({ cord }, { name, print, accent }, width, depth) {
  const point = (x, y) => {
    const a = Math.asin(x / width),
      step = Math.PI / 8;
    const start = step * Math.floor(a / step),
      end = start + step;
    const f = (x / width - Math.sin(start)) / (Math.sin(end) - Math.sin(start));
    return [x, 1300 + y, -depth * ((1 - f) * Math.cos(start) + f * Math.cos(end))];
  };
  const stroke = (points, r) =>
    cord(
      points.map(p => point(...p)),
      r,
      accent,
      torso,
      4,
    );
  const front = (points, radius, color) => {
    const trace = points.map(([x, y]) => {
      const [px, py, pz] = point(x, y);
      return [px, py, -pz];
    });
    cord(trace, radius, color, torso, 4);
  };
  if (name === 'Fade' || name === 'Shag') {
    for (const x of [52, 68, 84])
      front(
        [
          [x, 31],
          [x + 9, 54],
        ],
        5,
        accent,
      );
  }
  if (name === 'Twists') {
    // Screen-printed sunrise with a dark horizon.
    front(
      Array.from({ length: 10 }, (_, i) => {
        const a = (i * Math.PI) / 9;
        return [65 * Math.cos(a), 65 * Math.sin(a) + 7];
      }),
      16,
      0xa95242,
    );
    for (let j = 0; j < 3; j++) {
      const x = 83 - 12 * j,
        y = -12 - j * 18;
      front(
        [
          [-x, y],
          [0, y],
          [x, y],
        ],
        6,
        0x302e38,
      );
    }
  }
  if (print === 'split') {
    for (const s of [-1, 1])
      stroke(
        [
          [s * 79, s * 54],
          [s * 15, s * 63],
          [-s * 65, -s * 43],
        ],
        7,
      );
  } else if (print === 'orbit') {
    stroke(
      Array.from({ length: 14 }, (_, i) => [76 * Math.cos(0.5 + i * 0.41), 76 * Math.sin(0.5 + i * 0.41)]),
      5,
    );
    stroke(
      [
        [-48, -20],
        [0, 3],
        [87, 42],
      ],
      6,
    );
  } else if (print === 'line') {
    for (const x of [-53, -28, 0, 28, 53])
      stroke(
        [
          [x - 8, 28],
          [x + 8, 62],
        ],
        6,
      );
  } else if (print === 'bars') {
    for (let i = 0; i < 3; i++)
      stroke(
        [
          [-63, i * 33 - 25],
          [0, i * 33 - 9],
          [63, i * 33 + 7],
        ],
        7,
      );
  } else if (print === 'spark') {
    stroke(
      [
        [36, 74],
        [1, 36],
        [-36, -4],
        [0, 1],
        [31, 5],
        [0, -36],
        [-30, -76],
      ],
      [3, 9, 11, 8, 11, 8, 3],
    );
  }
}

export function houseTop(shop, look) {
  const { loft, fabric } = shop;
  const { shirt, top, slim, broad } = look;
  const tank = top === 'tank',
    hoodie = top === 'hood';
  const w = tank ? (slim ? 160 : 174) : broad ? 218 : slim ? 188 : 207;
  const d = hoodie ? 132 : slim ? 121 : 127;
  const waist = tank ? (slim ? 149 : 172) : slim ? 162 : 192;
  const hem = slim && tank ? 1.02 : 1;
  const ease = tank ? (slim ? 14 : 7) : slim ? 5 : 0;
  fabric('shirt', () => {
    loft(
      [
        [976 * hem, 199 - ease, 144, 2, 0, 0.72],
        [993 * hem, 205 - ease, 148, 2],
        [1023 * hem, 200 - ease * 1.4, 146, 1, 0, 0.77],
        [1045 * hem, 201 - ease * 2.2, 137],
        [1073 * hem, 193 - ease * 2.5, 130, 0, 0, 0.83],
        [1118, waist, d - 6],
        [1196, w, d],
        [1254, w, d],
        [1312, w, d],
        [1364, w, d],
        [1403, tank ? w * 0.93 : w, d],
        [1440, tank ? w * 0.83 : w, 109],
        [1478, w * (tank ? 0.76 : 0.84), 87],
        [1496, 92, 74],
      ],
      shirt,
      torso,
      {
        n: 16,
        map: (x, y, z, a) => {
          const fold = Math.max(0, (1196 - y) / 210);
          const crease = fold * Math.sin(a * 3 + y / 34);
          return [x + 5 * crease, y + fold * 6 * Math.cos(a * 4) + crease * 9, z + fold * 7 * Math.sin(5 * a + y / 79)];
        },
      },
    );
    const width = hoodie ? 120 : 90;
    loft(
      [
        [1477, width, 78, 0, 0, 0.7],
        [1499, width + 5, 82],
        [hoodie ? 1526 : 1507, width - 14, 69],
      ],
      shirt,
      'UpperChest',
      {
        n: 12,
        map: (x, y, z, a) => [x, y - 14 * Math.cos(a), z],
      },
    );
  });
  if (hoodie) hood(shop, look);
  printTop(shop, look, w, d);
  arm(shop, look, 'Left', 1);
  arm(shop, look, 'Right', -1);
}
