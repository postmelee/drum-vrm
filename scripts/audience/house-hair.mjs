import { blend } from './wardrobe-geometry.mjs';

const head = 'Head';
const ink = 0x231a20;
const { sin, cos } = Math;

// The lower contour rises from the nape to the temples, clearing the brow.
// A separate crown profile gives each cut its own silhouette in back light.
function crop({ loft }, color, fullness, roughness, lean = 0) {
  const f = fullness;
  loft(
    [
      [1590, 80, 76, 9, 0, 0.55],
      [1617, 84, 97, -2, 0, 0.83],
      [1647, 85 + f * 0.4, 102 + f * 0.4, -6],
      [1697, 85 + f, 100 + f, -4],
      [1730 + f, 75 + f, 86 + f, -6],
      [1757 + f, 50 + f, 58 + f, -8],
      [1770 + f, 23, 30, -9],
    ],
    color,
    head,
    {
      n: 16,
      map: (x, y, z, a, i) => {
        const edge = Math.max(0, cos(a)) * 84 + Math.min(0, cos(a)) * 35;
        const tuft = roughness * sin(7 * a + i * 0.3);
        const lift = [1, 0.85, 0.58, 0.23, 0.06, 0, 0][i];
        return [x + i * lean + tuft * sin(a), y + lift * edge + tuft, z + tuft * cos(a)];
      },
    },
  );
}

function layer({ cord }, hair, locks, yTop, yEnd, volume, profile) {
  // Tip weights blend with the neck, so the ends do not swing through the
  // shirt when a dancer tucks the chin. No extra joints in the audience rig.
  const fit = (_, y) => blend('Neck', head, (y - 1470) / 166);
  for (let i = 0; i < locks; i++) {
    const angle = Math.PI + (i / (locks - 1) - 0.5) * 3.98;
    const wave = 9 * sin(i * 3.41);
    const length = yEnd + wave * 2 + 21 * cos(angle);
    const point = (y, r, turn) => [r * sin(angle + turn), y, (r + 15) * cos(angle + turn) - 10];
    cord(
      [
        point(yTop, 76, -0.1),
        point(1651, 91, 0),
        point(1580, 94, 0.03),
        point(length, 87 + wave * 0.35, 0.03 + wave / 62),
      ],
      [volume * 0.82, volume, volume * 0.95, profile],
      hair,
      fit,
      5,
    );
  }
}

function hairstyle(shop, look) {
  const { loft, cord, oval, fabric } = shop;
  const { name, hair, cap, accent } = look;
  if (name === 'Shaved') return;
  if (name === 'Reverse') {
    crop(shop, hair, 0, 1);
    fabric('cap', () => {
      loft(
        [
          [1658, 95, 112, -4, 0, 0.77],
          [1671, 98, 115, -3],
          [1723, 95, 108, -5],
          [1756, 79, 91, -7],
          [1782, 44, 52, -6],
          [1789, 19, 21, -7],
        ],
        cap,
        head,
        { n: 14, map: (x, y, z) => [x, y + 0.12 * z, z] },
      );
      loft(
        [
          [1641, 81, 60, -115],
          [1645, 87, 62, -116],
          [1651, 85, 62, -116],
        ],
        cap,
        head,
        { n: 12, map: (x, y, z) => [x, y - 0.0016 * x * x + 0.17 * (z + 106), z] },
      );
    });
    cord(
      [
        [-45, 1674, 87],
        [-25, 1663, 94],
        [0, 1663, 97],
        [25, 1663, 94],
        [45, 1674, 87],
      ],
      6,
      0x2c282a,
      head,
      4,
    );
    return;
  }
  if (name === 'Bob') {
    crop(shop, hair, 15, 3, 1);
    layer(shop, hair, 13, 1721, 1518, 27, 16);
    for (const s of [-1, 1]) {
      cord(
        [
          [5 * s, 1742, 63],
          [63 * s, 1702, 63],
          [84 * s, 1624, 44],
          [88 * s, 1534, 42],
        ],
        [24, 24, 15, 6],
        hair,
        head,
        6,
      );
    }
    return;
  }
  if (name === 'Twists') {
    crop(shop, hair, 12, 8);
    layer(shop, hair, 15, 1728, 1530, 15, 11);
    for (let i = -2; i <= 2; i++) {
      const x = i * 29;
      cord(
        [
          [x, 1746, 52],
          [x - 13, 1716, 91 - Math.abs(i) * 9],
          [x + 6, 1663 + 12 * cos(i * 2), 94 - Math.abs(i) * 7],
        ],
        [18, 15, 11],
        hair,
        head,
        5,
      );
    }
    return;
  }
  if (name === 'Pony' || name === 'Knot') {
    crop(shop, hair, 8, 2);
    if (name === 'Pony') {
      const attach = (_, y) => blend('UpperChest', head, (y - 1380) / 320);
      cord(
        [
          [0, 1690, -78],
          [3, 1690, -121],
          [7, 1660, -147],
          [18, 1565, -166],
          [9, 1485, -167],
          [-9, 1418, -144],
        ],
        [26, 24, 42, 41, 34, 10],
        hair,
        attach,
        8,
      );
      cord(
        [
          [0, 1692, -106],
          [2, 1692, -119],
        ],
        30,
        accent,
        head,
        8,
      );
    } else {
      oval([0, 1767, -69], [60, 57, 53], hair, head, 9, 5);
      cord(
        [
          [-8, 1717, -73],
          [0, 1731, -78],
        ],
        45,
        accent,
        head,
        8,
      );
      for (const s of [-1, 1]) {
        cord(
          [
            [75 * s, 1674, 36],
            [77 * s, 1604, 37],
            [69 * s, 1543, 44],
          ],
          [8, 6, 3],
          hair,
          head,
          4,
        );
      }
    }
    return;
  }
  if (name === 'Crest') {
    crop(shop, hair, 0, 1);
    for (let i = 0; i < 7; i++) {
      const a = 1.09 - i * 0.417;
      const point = (r, y) => [9 + i * 2, 1674 + r * cos(a) + y, r * sin(a) - 4];
      cord([point(80, 0), point(116, 4), point(132 + 6 * sin(i), 13)], [25, 21, 9], accent, head, 6);
    }
    return;
  }
  if (name === 'Shag') {
    crop(shop, hair, 15, 6, -1.7);
    layer(shop, hair, 10, 1728, 1552, 24, 5);
    for (const i of [-1, 0, 1, 2, 3]) {
      const x = i * 23 - 15;
      cord(
        [
          [x + 12, 1746, 50],
          [x + 20, 1706, 89 - Math.abs(i) * 7],
          [x - 20, 1657 + 8 * cos(i), 95 - Math.abs(x - 20) * 0.24],
        ],
        [20, 23, 3],
        hair,
        head,
        5,
      );
    }
    return;
  }
  crop(shop, hair, name === 'Crew' ? 10 : 1, name === 'Crew' ? 7 : 1);
  if (name === 'Crew') {
    for (const i of [-2, -1, 0, 1, 2]) {
      const x = 28 * i;
      cord(
        [
          [x, 1719, 32],
          [x, 1754, 57],
          [x + 8, 1786 - 4 * i * i, 41],
        ],
        [23, 20, 5],
        hair,
        head,
        5,
      );
    }
  }
}

export function houseHead(shop, style) {
  const { loft, oval, cord } = shop;
  const { skin, name, slim, broad } = style;
  const beard = name === 'Shaved';
  const neck = broad ? 56 : slim ? 43 : 50;
  loft(
    [
      [1439, neck + 7, 58, 0, 0, 0.65],
      [1509, neck, 47],
      [1579, neck, 54, 10, 0, 0.58],
    ],
    skin,
    (_, y) => (y > 1515 ? blend('Neck', head, (y - 1515) / 63) : blend('UpperChest', 'Neck', (y - 1440) / 70)),
    { n: 9 },
  );
  // Slightly tapered temples, independent ear lobes and sculpted chin.
  loft(
    [
      [1530, slim ? 20 : 29, 34, 55, 0, beard ? 0.22 : 0.8],
      [1556, slim ? 48 : 59, 65, 29, 0, beard ? 0.22 : 1],
      [1579, slim ? 60 : 68, 74, 20, 0, beard ? 0.58 : 1],
      [1615, 79, 90, 4],
      [1643, 80, 92, 0, 0, 0.87],
      [1672, 80, 93, -2],
      [1710, 76, 89, -5],
      [1736, 65, 75, -7],
      [1758, 45, 51, -7],
      [1767, 16, 20, -7],
    ],
    skin,
    head,
    { n: 12 },
  );
  for (const s of [-1, 1]) {
    oval([78 * s, 1600, 0], [14, 23, 16], skin, head, 6, 3);
    if (slim || name === 'Fade') oval([80 * s, 1578, 8], [5, 7, 5], 0xc1b8a9, head, 4, 2);
    oval([32 * s, 1624, 81], [17, 9, 8], 0xeee1d1, head, 6, 3);
    oval([32 * s, 1623, 86], [8, 8, 5], ink, head, 5, 3);
    cord(
      [
        [16 * s, 1643, 88],
        [37 * s, 1648, 82],
        [53 * s, 1645, 65],
      ],
      [3, slim ? 3.7 : 5, 1],
      ink,
      head,
      4,
    );
  }
  loft(
    [
      [1588, 9, 7, 95, 0, 0.75],
      [1597, 12, 10, 99],
      [1634, 5, 4, 90],
    ],
    skin,
    head,
    { n: 6 },
  );
  cord(
    [
      [-19, 1571, 91],
      [1, 1567, 95],
      [19, 1572, 91],
    ],
    [1, 3.2, 1],
    0x532c31,
    head,
    5,
  );
  hairstyle(shop, style);
}
