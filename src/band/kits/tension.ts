import { Form, steel, black, shadow, type Punch } from './forming';
import type { KitId } from './index';

const dieCast = (id: KitId, snare: boolean) => id === 'gretsch' || id === 'tama' || (id === 'pearl' && snare);
const flange = (id: KitId, snare: boolean) => {
  if (dieCast(id, snare)) return 4;
  if (id === 'dw') return 3;
  if (id === 'pearl' || (id === 'yamaha' && !snare)) return 1.6;
  return 2.3;
};

// Traverse from the lower flange, up the external face, back under the
// rolled lip. The outer bead and axial limits belong to the shared body.
function hoopProfile(id: KitId, snare: boolean, outer: number): Punch[] {
  const thickness = flange(id, snare);
  const fold = -8 - thickness;
  if (dieCast(id, snare))
    return [
      [0, fold],
      [9, fold],
      [9, -8.5],
      [8.5, -8],
      [5.4, -8],
      [5, -2],
      [9, 1.6],
      [7.6, 4.4],
      [6.5, outer],
      [-0.6, outer],
      [-0.6, outer - 1.4],
      [0, fold],
    ];
  if (id === 'dw')
    return [
      [0, fold],
      [9, fold],
      [9, -8.6],
      [8.5, -8],
      [4, -8],
      [3.5, -7],
      [3.5, -2],
      [7.7, -0.6],
      [9, 1.6],
      [8, outer - 1.5],
      [6.5, outer],
      [5.2, outer],
      [4, outer - 1.4],
      [4, 1.2],
      [0.4, -0.5],
      [0, fold],
    ];
  return [
    [0, fold],
    [9, fold],
    [9, -8],
    [4, -8],
    [thickness, -6],
    [thickness, -3],
    [7.9, -0.9],
    [9, 1.6],
    [8.1, 3.8],
    [6.5, outer],
    [6.5 - thickness, outer],
    [7.9 - thickness, 2.8],
    [8.6 - thickness, 1.3],
    [7.3 - thickness, 0.3],
    [-0.2, -1.9],
    [0, fold],
  ];
}

export function hoops(g: Form, id: KitId, kick: boolean, snare: boolean, r: number, h: number, H: number) {
  const acrylic = id === 'pearl' && kick;
  const trim = id === 'tama' ? 0x102745 : id === 'yamaha' ? 0x121216 : id === 'dw' ? 0xc99464 : 0x251b13;
  const lip = H - h - (kick ? 1.4 : 0);
  const section: Punch[] = kick
    ? [
        [-1, -23],
        [8, -23],
        [8.95, -22],
        [8.95, lip - 0.8],
        [8, lip],
        [-1, lip],
        [-2, lip - 1],
        [-2, -22],
        [-1, -23],
      ]
    : hoopProfile(id, snare, lip);
  const contour = section.map(([x, y]): Punch => [r + x, h + y]);
  for (const side of [1, -1]) {
    if (snare && side === -1) {
      // Leave two gates for the straps through the resonant hoop.
      const gap = 12 / r;
      for (const end of [0, Math.PI]) {
        g.rim(contour, steel, 'chrome', end + gap, Math.PI - 2 * gap).rotateX(Math.PI);
        g.angle = end;
        g.pad(0, -h + 7, r + 3, 28, 4, 6, 1.4);
        g.pad(0, -H + 1.1, r + 4.75, 28, 2.2, 3.5);
        for (const dx of [-12.6, 12.6]) g.pad(dx, -h, r + 3, 3.5, 11, 6, 1);
        g.angle = 0;
      }
    } else {
      const rolled = g.rim(
        contour,
        acrylic ? 0xffffff : kick ? trim : steel,
        kick ? (acrylic ? 'wrap' : 'enamel') : 'chrome',
      );
      if (side < 0) rolled.rotateX(Math.PI);
    }
    const collar = g.rim(
      [
        [r, h - 14],
        [r + 3, h - 14],
        [r + 3, h - 9],
        [r, h - 9],
      ],
      shadow,
    );
    if (side < 0) collar.rotateX(Math.PI);
    if (kick && !acrylic) {
      // Stained hoop with an exposed wooden edge and matching outer inlay.
      const inlay = g.rim(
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
        inlay.rotateX(Math.PI);
        edge.rotateX(Math.PI);
      }
    }
  }
}

// The long Yamaha casting is suspended between two shoulders. A continuous
// ridge narrows in the middle, leaving daylight above the lacquer.
function highTension(g: Form, r: number, span: number, kick: boolean) {
  const half = kick ? 11 : 9;
  const flare = Math.min(span * 0.64, 32);
  const cap: [number, number, number][] = [
    [span - flare, half * 0.62, 7.6],
    [span - flare * 0.62, half * 0.74, 9],
    [span - 8, half, 11.8],
    [span - 3, half, 12],
    [span, half * 0.84, 11],
  ];
  const lower = cap.map(([y, w, depth]): [number, number, number] => [-y, w, depth]).reverse();
  g.casing(r + 4, 0, 1, [...lower, ...cap]);
  for (const d of [-1, 1]) {
    const y = d * (span - flare * 0.5);
    g.pad(0, y, r + 0.7, half * 2 + 0.6, flare + 1, 2.8, 1.3, black, 'enamel');
    g.pad(0, y, r + 4, half * 2 - 0.5, flare, 5, 2);
    g.post(d * span, r + 10, 5.7, 5, shadow, 12);
    g.post(d * (span + 2.5), r + 10, 4.9, 3);
  }
}

function turret(g: Form, r: number, y: number, radius: number) {
  // The shoulder, rolled rim and recessed cap are continuous lathed
  // surfaces, with the two swivels entering at the poles on a snare.
  g.face(0, y, r + 0.4, radius + 1, 3.2, black, 28, 'enamel');
  g.bezel(
    y,
    r,
    [
      [radius, 1],
      [radius, 3.8],
      [radius - 0.7, 4.5],
      [radius - 2.2, 4.6],
      [radius - 2.2, 5.6],
      [radius - 1.5, 6.2],
      [radius - 1.5, 12.8],
      [radius - 2.4, 14.1],
      [radius - 3.2, 14.6],
      [radius - 4.6, 14.6],
      [radius - 5, 13.8],
      [radius - 5.6, 13.8],
      [radius - 6.1, 14.8],
      [radius - 7.3, 15.2],
      [0, 15.2],
    ],
    steel,
    28,
  );
}

function crbl(g: Form, r: number, y: number, d: number, kick: boolean) {
  const length = kick ? 26 : 19;
  g.pad(0, y, r + 0.5, 17, 2 * length + 1, 2.7, 1.2, black, 'enamel');
  const tail = kick ? 10 : 8;
  g.casing(r + 1.2, y, d, [
    [-length, 3, 4],
    [-length + 2, tail * 0.79, 8],
    [-length + 6, tail, 10],
    [-2, tail * 0.87, 10.8],
    [length - 8, tail, 14.1],
    [length - 3, tail, 14.8],
    [length, tail * 0.72, 12],
  ]);
  // Rubber isolation pads, shanks, cup washers and bolt heads show
  // through the two walls of the acrylic shell.
  const inner = r - (kick ? 7 : 6);
  for (const end of [-1, 1]) {
    const seat = y + end * (length - 6);
    g.face(0, seat, r - 2, 2.3, 12, shadow, 8);
    g.face(0, seat, inner - 0.45, 6, 1.4, shadow, 12);
    g.face(0, seat, inner - 2.4, 4, 3, steel, 6);
    g.face(0, seat, inner - 3.95, 1.8, 0.3, black, 6, 'enamel');
  }
}

function floatingPost(g: Form, r: number, h: number) {
  // The drum floats on a lower chassis. No screws enter the shell.
  const z = r + 10;
  const half = h - 25;
  g.post(0, z, 4.2, 2 * half, steel, 12);
  for (const side of [-1, 1]) {
    g.post(side * (half - 7), z, 5, 6, shadow, 12);
    g.post(side * (half - 3), z, 6, 6, steel, 12);
  }
  g.pad(0, -half + 3, r + 6, 13, 16, 10, 2);
}

function splitLug(g: Form, id: KitId, r: number, y: number, d: number, kick: boolean) {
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
}

function claw(g: Form, id: KitId, r: number, h: number, H: number, d: number) {
  const width = id === 'ludwig' ? 18 : id === 'dw' ? 28 : id === 'yamaha' ? 21 : 24;
  const y = d * (h - 6.8);
  // A formed saddle gripping the wood or acrylic edge. The ears carry the
  // load, leaving the drum-key head exposed in the middle.
  g.pad(0, d * (H - 1.25), r + 5.7, width, 2.5, 13.8, 1.1);
  if (id === 'pearl' || id === 'dw') {
    g.pad(0, d * (H - 2.65), r + 4, width + 0.6, 1.6, 12, 0.65, black, 'enamel');
    g.pad(0, y, r + 9.2, width, 19, 1.9, 0.8, black, 'enamel');
  }
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - 2.6);
    g.pad(x, y, r + 11, 5.2, 21.5, 4.5, 1.6);
    if (id === 'ludwig') g.pad(x, d * (h - 3), r + 13, 2.3, 13, 3, 1.1);
  }
  g.pad(0, d * (h - 16.3), r + 10.5, width - 1.2, 5.8, 7, 2.4);
  if (id === 'yamaha' || id === 'tama') {
    g.pad(0, d * (h + 0.7), r + 11.9, width - 3, 4.8, 3.3, 1.5);
  }
}

function rod(
  g: Form,
  id: KitId,
  r: number,
  h: number,
  H: number,
  d: number,
  start: number,
  kick: boolean,
  snare: boolean,
) {
  const end = h - (kick ? 13 : 8),
    z = r + 10;
  const gap = end - start;
  g.post(d * (start + gap / 2), z, 2.28, gap + 0.4);
  const pitch = id === 'dw' ? 0.72 : 1.35;
  const rings = Math.min(id === 'dw' ? 7 : 4, Math.floor(gap / pitch));
  for (let i = 0; i < rings; i++) g.post(d * (start + (i + 0.5) * pitch), z, 2.54, pitch * 0.44, shadow, 8);
  if (kick) claw(g, id, r, h, H, d);
  else {
    const stock = flange(id, snare);
    g.pad(0, d * (end - stock / 2), r + 8.1, 16, stock, 14.4, stock * 0.37);
    if (dieCast(id, snare)) {
      for (const x of [-6, 6]) g.pad(x, d * (h - 6), r + 6, 2.6, 8, 7, 1);
    }
  }
  g.post(d * end, z, 5.25, 1.9, black, 16);
  g.post(d * (end + 1.6), z, 5.25, 1.25, steel, 16);
  g.post(d * (end + 3.2), z, 4.3, 2, shadow, 12);
  g.post(d * (end + 6.7), z, 4.02, 5.6, steel, 4);
}

export function tension(
  g: Form,
  id: KitId,
  r: number,
  h: number,
  H: number,
  kick: boolean,
  snare: boolean,
  mount: number,
) {
  const floating = id === 'pearl' && snare;
  const center = (id === 'gretsch' && !kick) || (id === 'dw' && snare);
  const height = kick ? 26 : 19;
  const reach = kick ? h - 37 : mount + 2;
  if (id === 'yamaha') highTension(g, r, reach, kick);
  if (floating) floatingPost(g, r, h);
  if (center) {
    if (id === 'dw') turret(g, r, 0, 19);
    else splitLug(g, id, r, 0, 1, false);
  }
  for (const d of [-1, 1]) {
    const y = d * (reach - height);
    if (!center && !floating && id !== 'yamaha') {
      if (id === 'dw') turret(g, r, y, kick ? 21 : 17.5);
      else if (id === 'pearl') crbl(g, r, y, d, kick);
      else splitLug(g, id, r, y, d, kick);
    }
    // Interior cup washers and hex fasteners remain visible through
    // clear resonant heads. The floating snare has no drilled lug holes.
    if (!floating && id !== 'pearl') {
      const span = id === 'dw' ? 9 : id === 'yamaha' ? 8 : height - 6;
      const foot = id === 'yamaha' ? d * (reach - 16) : y;
      const holes = center ? [d * span] : [foot - span, foot + span];
      for (const hole of holes) {
        g.face(0, hole, r - 6.6, 5.9, 1.65, shadow, 12);
        g.face(0, hole, r - 8.65, 3.95, 3, steel, 6);
        g.face(0, hole, r - 10.25, 1.66, 0.3, black, 6, 'enamel');
      }
    }
    // Lock sleeves sit at the lug shoulder station on the long rods.
    if (center && id === 'gretsch') {
      g.post(d * (mount - 2), r + 10, 6, 4, steel, 12);
      g.post(d * (mount - 5), r + 10, 4.5, 2, shadow, 6);
    }
    const seat = floating ? h - 25 : center ? height : reach;
    if (!floating && id !== 'yamaha') {
      const depth = id === 'dw' && kick ? 12 : 7;
      g.post(d * (seat - depth / 2), r + 10, 5.2, depth + 1, shadow, 12);
      g.post(d * (seat - 0.6), r + 10, 6, 3.4, steel, 12);
      g.post(d * (seat + 2), r + 10, 4.3, 3.5);
    }
    rod(g, id, r, h, H, d, seat + (floating ? 0 : 3.6), kick, snare);
  }
}
