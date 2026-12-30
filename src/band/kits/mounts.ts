import { Form, steel, black, shadow } from './forming';
import type { KitId } from './index';

const rad = Math.PI / 2;

// The mast, bent arms, clamps, floor legs and pedal stay with the routed
// supports. Only the hardware attached to the shell is stamped here.
export function kickMounts(g: Form, id: KitId, r: number, h: number, H: number) {
  for (const top of [false, true]) {
    g.angle = top ? Math.PI : 0;
    const y = top ? 0.35 * H : 18 - h;
    const width = top ? 72 : 48;
    g.pad(0, y, r + 1, width, 46, 6, 2.2, black, 'enamel');
    g.pad(0, y, r + 6, width - 2, 44, 9, 3.5, shadow);
    if (top) {
      g.pad(0, y, r + 13, 50, 35, 12, 4);
      g.bezel(y, r, [
        [17, 16],
        [17, 21],
        [15, 23],
        [15, 25.5],
        [14, 26],
        [11, 26],
        [11, 19],
        [10, 18],
      ]);
      g.face(0, y, r + 19.3, 11, 1, black, 24, 'enamel');
    } else {
      g.pad(0, y, r + 15, 38, 36, 13, 3.5);
      g.pad(0, y, r + 22, 32, 28, 8, 2.2, black, 'enamel');
      for (const x of [-9, 0, 9]) g.pad(x, y, r + 25.4, 2, 22, 1, 0.45, shadow);
    }
    for (const x of [-1, 1])
      for (const d of [-1, 1]) {
        const dx = x * (width / 2 - 6);
        const dy = y + d * 14;
        g.face(dx, dy, r + 10.8, 3.8, 3, steel, 6);
        if (id === 'pearl') g.face(dx, dy, r - 9.2, 5.2, 6, shadow, 8);
      }
  }
  // Spur receivers face the two lower supports of the calibrated kick.
  for (const side of [-1, 1]) {
    g.angle = side * 1.01;
    const y = H * 0.35;
    g.pad(0, y, r + 0.6, 46, 61, 4, 1.7, black, 'enamel');
    g.pad(0, y, r + 4, 42, 58, 7, 3.1);
    g.face(0, y, r + 9, 18, 7, shadow, 24);
    g.bezel(y, r, [
      [17, 11],
      [17, 15],
      [15, 16],
      [10, 16],
      [8, 18],
      [5, 18],
    ]);
    g.face(0, y, r + 19, 5.5, 5, steel, 6);
    g.pad(0, y, r + 22, 29, 6, 4, 1.8);
    for (const s of [-1, 1]) {
      g.face(0, y + s * 23, r + 8, 4, 3, shadow, 6);
      if (id === 'pearl') g.face(0, y + s * 23, r - 9.2, 6, 5.5, steel, 8);
    }
  }
  g.angle = 0;
}

function suspension(g: Form, id: KitId, r: number, h: number, center: number) {
  const dw = id === 'dw',
    pearl = id === 'pearl';
  const half = Math.PI / 3;
  const pole = pearl ? h - 16 : dw ? (h - 1.4) * 0.76 - 17 : h - 28;
  const inner = dw ? 1.9 : 3;
  // DW suspension joins the lug centres. Pearl has an isolated ear on
  // each of four tension rods and a support above and below the receiver.
  for (const side of pearl ? [1, -1] : [1]) {
    const y = side * pole;
    g.angle = 0;
    g.rim(
      [
        [r + inner, y - 7],
        [r + 7, y - 7],
        [r + 7, y + 7],
        [r + inner, y + 7],
        [r + inner, y - 7],
      ],
      steel,
      'chrome',
      center - half,
      2 * half,
    );
    g.rim(
      [
        [r + 7.2, y - 4.5],
        [r + 7.2, y + 4.5],
      ],
      shadow,
      'chrome',
      center - half,
      2 * half,
    );
    for (const end of [-1, 1]) {
      g.angle = center + end * half;
      if (dw) {
        g.face(0, y, r + 3.2, 21, 5.3, black, 24, 'enamel');
        g.face(0, y, r + 5.9, 20, 2, steel, 24);
      } else {
        g.pad(0, y, r + 8, 15, 8, 11, 2);
        const seat = pearl ? y : y + 9;
        g.post(seat, r + 10, 6, 10, black, 14);
        g.post(seat + side * 4.5, r + 10, 6.5, 1.7, steel, 14);
      }
      g.angle = center + end * 0.095;
      g.pad(0, y / 2, r + 6, 9, Math.abs(y) + 5, 6, 2.4);
      g.face(0, y, r + 10, 4.1, 3.1, shadow, 6);
    }
  }
}

export function rackMount(g: Form, id: KitId, high: boolean, r: number, h: number, mount: number) {
  const center = high ? rad : -rad;
  if (id === 'tama' || id === 'dw' || id === 'pearl') suspension(g, id, r, h, center);
  g.angle = center;
  if (id === 'gretsch') {
    g.pad(0, 0, r + 6.8, 37, 47, 15, 5);
    g.pad(0, 0, r + 6, 12, 2 * mount - 6, 14, 3);
    for (const end of [-1, 1]) g.face(0, end * (mount - 5), r + 13, 5, 6, steel, 12);
  } else if (id === 'yamaha') {
    // Two isolated shell fasteners flank the central high-tension bridge.
    for (const sign of [-1, 1]) {
      g.angle = center + sign * 0.205;
      g.face(0, h * 0.43, r + 2, 9.5, 6, black, 16, 'enamel');
      g.pad(0, h * 0.215, r + 5, 14, h * 0.43 + 12, 7, 3);
      g.face(0, h * 0.43, r + 9.2, 5.3, 6, steel, 6);
    }
    g.angle = center;
    g.pad(0, 0, r + 6, 2 * r * 0.205 + 9, 20, 7, 3);
    g.pad(0, 0, r + 11.5, 33, 29, 8, 2.8);
  } else {
    g.pad(0, 0, r + 6.6, 38, 34, 13, 4);
    g.pad(0, 0, r + 12, 32, 25, 6, 2.4);
  }
  g.pad(0, 0, r + 14, 22, 23, 4, 1.5, shadow);
  for (const dx of [-11, 11]) g.face(dx, 0, r + 14, 3.5, 4, steel, 6);
  g.angle = 0;
}
