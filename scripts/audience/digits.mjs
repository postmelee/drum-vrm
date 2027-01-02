import { blend } from './wardrobe-geometry.mjs';

// The open palm is the bind pose. The same web and finger rings are
// weighted in every outfit, so a catch never swaps a visible hand mesh.
export function digits(cord, skin, side, sign) {
  const hand = side + 'Hand',
    grip = side + 'Grip',
    tips = side + 'Tips',
    thumb = side + 'Thumb';
  const curl = x =>
    Math.abs(x) < 853 ? blend(hand, grip, (Math.abs(x) - 822) / 22) : blend(grip, tips, (Math.abs(x) - 860) / 19);
  function finger(points, width, rig) {
    cord(
      points.map(([x, y, z]) => [x * sign, y, z]),
      width,
      skin,
      rig,
      6,
    );
  }
  for (let i = 0; i < 4; i++) {
    const z = 30 - i * 20;
    const end = 913 + [0, 6, -1, -12][i];
    const spread = 3.5 - i * 2.7;
    finger(
      [
        [819, 1430, z],
        [842, 1430, z],
        [864, 1429, z + spread * 0.44],
        [876, 1428, z + spread * 0.6],
        [end - 6, 1424, z + spread],
        [end, 1425, z + spread],
      ],
      [11, 10.5, 9.9, 9, 8.1, 5.3],
      curl,
    );
  }
  finger(
    [
      [775, 1426, 20],
      [792, 1428, 39],
      [812, 1428, 54],
      [839, 1429, 64],
      [846, 1429, 65],
    ],
    [14, 14, 12.5, 10.5, 6.5],
    x => blend(hand, thumb, (Math.abs(x) - 774) / 28),
  );
}
