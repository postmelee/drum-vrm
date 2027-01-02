import * as T from 'three';
import { dark, Hardware, silver, V } from './hardware';
import { machine, outline, plate, type Point } from './craft';

const steel = 0x929395,
  nickel = 0xbab8b5;
export const pegStep = Math.sqrt(((25.4 * 15) / 16) ** 2 - 7 ** 2);
const angle = Math.atan2(-7, pegStep);

// Ferrule, tapered shoulder and split shaft. Extruding the cheeks separately
// exposes both the slot and the axial bore, including on the rearward posts.
function shaft(h: Hardware, x: number, y: number, bass: boolean, turn: number) {
  const { disc, ring } = machine(h);
  const r = bass ? 5.55 : 3.08,
    lip = bass ? 9.2 : 5.45;
  disc(x, y, -9.88, lip + 0.36, 0.65, bass ? dark : 0x645f55);
  disc(x, y, -9.38, lip, 0.82, silver, 36, lip - 0.3);
  disc(x, y, -8.56, lip - 0.42, 1.04, silver, 36, r + 0.68);
  ring(x, y, -8.04, r + 0.61, 0.29);
  disc(x, y, -7.98, r + 0.28, 0.27, dark);
  disc(x, y, -5.28, r, 6.04, steel, 28, r - 0.12);
  disc(x, y, -2.07, r - 0.12, 0.58, silver, 28, r + 0.13);
  disc(x, y, -1.77, r, 0.08, 0x3b3835, 28);
  const gap = bass ? 1.45 : 0.75,
    tube = bass ? 1.94 : 1.07;
  const cheek = new T.Shape();
  const chord = Math.asin(gap / r),
    bore = Math.asin(gap / tube);
  cheek.absarc(0, 0, r, chord, Math.PI - chord, false);
  cheek.absarc(0, 0, tube, Math.PI - bore, bore, true);
  cheek.closePath();
  for (const sign of [0, Math.PI])
    h.add(
      plate(cheek, 1.32, 3.16, 0.14, 9)
        .rotateZ(turn + sign)
        .translate(x * 0.001, y * 0.001, 0),
      silver,
      'nickel',
    );
}

export function machineHead(h: Hardware, x: number, y: number, side: number, bass: boolean, i: number) {
  shaft(h, x, y, bass, i * 0.86);
  if (bass) {
    openGear(h, x, y, side, i);
    return;
  }
  const { block, disc, screw, rod } = machine(h);
  const dx = Math.cos(angle),
    dy = Math.sin(angle);
  const point = (a: number, b: number, z: number): Point => [x + a * dx - b * dy, y + b * dx + a * dy, z];
  // Nickel six-in-line stampings overlap at each shared mounting screw.
  block(x, y, -25.72, 23.74, 13.89, 1.27, nickel, 0.52, 'nickel', angle);
  block(x, y, -29.21, 17.55, 13.25, 7.31, silver, 1.78, 'nickel', angle);
  for (let k = -7; k <= 7; k++) {
    const [a, b, z] = point(0, k * 0.686, -32.83);
    block(a, b, z, 14.62, 0.29, 0.16, nickel, 0, 'nickel', angle);
  }
  const [a, b] = point(4.3, 0, -33);
  disc(a, b, -33, 1.15, 0.28, steel);
  disc(a, b, -33.17, 0.8, 0.19, dark);
  for (const sign of i === 1 ? [-1, 1] : [1]) {
    const [u, v] = point(sign * 11.90625, 0, 0);
    disc(u, v, -25.84, 3.64, 1.33, nickel);
    screw(u, v, -26.72, 2, -1);
  }
  const at = (d: number) => point(4.1, d, -29.2);
  rod(at(4), at(19.3), 1.83, steel);
  rod(at(6.28), at(7.55), 2.95, silver, 20, 2.15);
  rod(at(16.25), at(20.2), 1.97, silver, 20, 3.8);
  const key = new T.SphereGeometry(1, 26, 16);
  const p = key.getAttribute('position');
  for (let j = 0; j < p.count; j++) {
    const t = p.getY(j);
    p.setXYZ(j, 0.00865 * p.getX(j) * (1 - 0.12 * t), 0.00672 * t, 0.00278 * p.getZ(j) * (1 + 0.11 * t * t));
  }
  // Preserve analytic pole normals where the duplicated UV pole has no face.
  const normals = key.getAttribute('normal');
  for (let j = 0; j < p.count; j++) {
    const normal = V(
      p.getX(j) / 0.00865 ** 2,
      p.getY(j) / 0.00672 ** 2,
      p.getZ(j) / 0.00278 ** 2,
    ).normalize();
    normals.setXYZ(j, normal.x, normal.y, normal.z);
  }
  key
    .rotateX([0, 1.425, 0.43, -0.37, 1.21, -0.15, 0.78][i])
    .rotateZ(angle)
    .translate(...(at(23).map(v => v * 0.001) as Point));
  h.add(key, silver, 'nickel');
  // Parting seam through the crown of each oval metal button.
  const seam = new T.TorusGeometry(1, 0.016, 5, 40).scale(0.00864, 0.0067, 0.007);
  seam
    .rotateX([0, 1.425, 0.43, -0.37, 1.21, -0.15, 0.78][i])
    .rotateZ(angle)
    .translate(...(at(23).map(v => v * 0.001) as Point));
  h.add(seam, steel, 'nickel');
}

function openGear(h: Hardware, x: number, y: number, side: number, i: number) {
  const { rod, disc, screw, ring, block } = machine(h);
  // The open gear is concentric with the post. The worm and clover are on
  // the far side of that post, toward the tip of the crest.
  const base = outline(-13.8, 9.2, [
    [-13.8, -9.2],
    [-13.6, -11.1, -11.4, -11.5],
    [9, -15.6],
    [19.8, -15.6],
    [25.6, -11.6],
    [25.6, 11.6],
    [19.8, 15.6],
    [9, 15.6],
    [-11.4, 11.5],
    [-13.6, 11.1, -13.8, 9.2],
  ]);
  for (const [z, d, c] of [
    [-25, 0.95, dark],
    [-25.9, 1.33, nickel],
  ])
    h.add(plate(base, z, d, 0.39).translate(0.001 * x, 0.001 * y, 0), c, 'nickel');
  for (const sign of [-1, 1]) {
    screw(x - 10.7, y + sign * 8.4, -27.35, 2.14, -1);
    screw(x + 22.35, y + sign * 9.55, -27.35, 2.14, -1);
  }
  disc(x, y, -30.1, 9.95, 5.54, 0xac9d82, 36);
  for (let n = 0; n < 24; n++) {
    const t = (n * Math.PI) / 12;
    block(
      x + Math.cos(t) * 10.1,
      y + Math.sin(t) * 10.1,
      -30.12,
      2.16,
      1.68,
      5.27,
      0xb8ac91,
      0.23,
      'nickel',
      t,
    );
  }
  disc(x, y, -33.15, 8.8, 1.07, nickel, 34, 7.6);
  ring(x, y, -33.8, 6.75, 0.46, silver);
  disc(x, y, -34.56, 4.5, 2.02, silver, 24, 3.97);
  block(x, y, -35.6, 8.01, 1.06, 0.18, dark, 0, 'satin', i * 1.17);
  const at = (d: number): Point => [x + 13.42, y + side * d, -31.3];
  rod(at(-15.3), at(28.25), 2.38, steel);
  for (const s of [-1, 1]) {
    rod(at(7.8 * s), at(15.32 * s), 4.63, nickel, 20, 4.01);
    rod(at(6.5 * s), at(7.8 * s), 3.47, silver);
  }
  const helix = Array.from({ length: 65 }, (_, k) =>
    V(
      x + 13.42 + 3.11 * Math.cos((k * Math.PI) / 8),
      y - 6.5 + (13 * k) / 64,
      -31.3 + 3.11 * Math.sin((k * Math.PI) / 8),
    ).multiplyScalar(0.001),
  );
  h.add(new T.TubeGeometry(new T.CatmullRomCurve3(helix), 64, 0.0011, 6), silver, 'nickel');
  rod(at(18.1), at(28.2), 2.36, nickel, 14, 3.42);
  const clover = outline(-2, -1, [
    [-5, 7, -17, 4, -17, 14],
    [-17, 21, -12, 23, -8, 23],
    [-3, 29, 3, 29, 8, 23],
    [12, 23, 17, 21, 17, 14],
    [17, 4, 5, 7, 2, -1],
  ]);
  const key = plate(clover, 1.14, 2.28, 0.69);
  key
    .rotateX([0, -0.27, 0.57, 1.09, -0.12][i])
    .rotateZ(side < 0 ? Math.PI : 0)
    .translate(...(at(24).map(v => v * 0.001) as Point));
  h.add(key, silver, 'nickel');
  const [a, b] = at(26);
  disc(a, b, -34.42, 1.49, 1.46, silver, 16, 1.2);
}
