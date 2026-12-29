import * as T from 'three';
import { Hardware, V, silver, surface } from './hardware';
import { gaugeRadius, stringY } from './neck';
import { machine, plate, mesh, outline, m, decal, type Point } from './craft';

const nickel = 0xb2b5bb,
  black = 0x0c0a0b,
  warm = 0xf4f1e7;
const face = -14,
  rear = face - 32.5;

// Short lower horn, hooked upper horn, straight neck block and long
// asymmetric sweep into the treble cutaway. Each cubic is in bridge mm.
function silhouette() {
  return outline(-75, 0, [
    [-75, 81, -57, 144, 1, 162],
    [32, 172, 41, 164, 65, 150],
    [104, 127, 131, 117, 185, 118],
    [260, 118, 291, 133, 335, 150],
    [376, 166, 395, 172, 412, 164],
    [423, 160, 428, 147, 420, 138],
    [416, 132, 406, 116, 395, 116],
    [366, 125, 342, 117, 322, 93],
    [300, 69, 293, 47, 286, 26],
    [283, 24, 280, 22, 275, 21],
    [275, -35],
    [275, -66, 291, -86, 314, -92],
    [319, -93, 321, -105, 320, -116],
    [319, -136, 302, -135, 280, -126],
    [248, -109, 238, -104, 213, -107],
    [163, -109, 123, -178, 49, -177],
    [-48, -176, -75, -93, -75, 0],
  ]);
}
function jetglo(root: T.Group, h: Hardware) {
  const path = silhouette();
  const shell = plate(path, face, face - rear, 0.85, 22);
  const pos = shell.getAttribute('position'),
    uv = shell.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 0.08) / 0.515, (pos.getY(i) + 0.19) / 0.37);
  const lacquer = surface(512, 384, (u, v, c) => {
    const grain = v * 422 + 4 * Math.sin(u * 9 + v * 27) + Math.sin(22 * u);
    c.setHex(0x0c0b0c).multiplyScalar(1 + 0.044 * Math.cos(grain) + 0.035 * Math.sin(grain * 5.1));
  });
  mesh(
    root,
    'Jetglo · maple wings',
    shell,
    new T.MeshPhysicalMaterial({
      map: lacquer,
      metalness: 0.025,
      roughness: 0.235,
      clearcoat: 0.93,
      clearcoatRoughness: 0.12,
    }),
  );
  // The binding laps the upper edge of the rim only. A separate ribbon
  // leaves the back black and gives a true 1.7 mm wide border on the face.
  const curve = path.getPoints(26);
  curve.pop();
  const g = new T.BufferGeometry(),
    points: number[] = [],
    triangles: number[] = [];
  for (let i = 0; i < curve.length; i++) {
    const q = curve[i],
      t = curve[(i + 1) % curve.length]
        .clone()
        .sub(curve[(i - 1 + curve.length) % curve.length])
        .normalize();
    const n = new T.Vector2(-t.y, t.x);
    for (const [width, z] of [
      [-0.85, face - 0.35],
      [-0.85, face + 0.07],
      [0.57, face + 0.07],
      [1.02, face - 0.34],
      [1.02, face - 5.6],
      [-0.65, face - 5.6],
    ]) {
      points.push(m(q.x + n.x * width), m(q.y + n.y * width), m(z));
    }
    const base = i * 6,
      next = ((i + 1) % curve.length) * 6;
    for (let j = 0; j < 5; j++)
      triangles.push(base + j, next + j, base + j + 1, base + j + 1, next + j, next + j + 1);
  }
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setIndex(triangles);
  g.computeVertexNormals();
  h.add(g, 0xf8ecd1, 'trim');
  // Neck-through heel blended into the back.
  const heel = outline(225, 26, [
    [279, 26],
    [312, 26, 312, 17],
    [312, -17],
    [312, -26, 279, -26],
    [225, -26],
  ]);
  const back = plate(heel, -9, 37, 2.5);
  const p = back.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = T.MathUtils.smoothstep(p.getX(i), 0.26, 0.315);
    p.setZ(i, p.getZ(i) + (-0.009 - p.getZ(i)) * 0.62 * t);
  }
  back.computeVertexNormals();
  h.add(back, 0x121012, 'trim');
  return path;
}

function controlPanel(root: T.Group, h: Hardware) {
  const { block, disc, rod, ring, screw } = machine(h);
  const guard = outline(173, 54, [
    [173, 59, 176, 60, 182, 59],
    [212, 54, 238, 55, 257, 59],
    [265, 60, 267, 58, 265, 52],
    [261, 37, 261, 32, 261, 27],
    [261, -62],
    [261, -82, 254, -88, 230, -88],
    [192, -87, 177, -100, 149, -117],
    [103, -147, 84, -165, 47, -165],
    [1, -165, -32, -144, -32, -114],
    [-32, -86, -16, -80, 13, -80],
    [153, -80],
    [168, -80, 173, -78, 173, -66],
  ]);
  h.add(plate(guard, -10.94, 3.08, 0.32), warm, 'trim');
  for (const [x, y] of [
    [180, 51],
    [258, 51],
    [255, -75],
    [161, -98],
    [44, -158],
    [-24, -117],
    [82, -86],
  ])
    screw(x, y, -10.8, 2.05);
  // Neck pickup with four exposed pole pieces and a stepped chrome bezel.
  block(224, 0, -9.3, 29, 75, 4, nickel, 2.5);
  block(224, 0, -7.8, 25.5, 71, 3.5, black, 1.4, 'satin');
  block(224, 0, -6.8, 24, 67.5, 5, 0x201e21, 2.4, 'trim');
  for (const side of [-1, 1]) {
    block(224, side * 32, -5.05, 24, 3.5, 2.5, silver, 0.9);
    screw(224, side * 42, -10.7, 2.4);
  }
  for (let i = 1; i <= 4; i++) {
    const y = 1000 * stringY(4, i, 0.224, 0.845);
    disc(224, y, -4.05, 3.8, 0.95, 0x070709, 16, 3.45, 'trim');
    ring(224, y, -4.13, 3.35, 0.22, 0x594d44);
  }
  for (const [i, [x, y]] of [
    [8, -110],
    [53, -106],
    [39, -140],
    [86, -126],
  ].entries()) {
    disc(x, y, -10.5, 14.5, 1, 0x464345);
    disc(x, y, -8.9, 14.3, 2.4, black, 48, 13.8, 'trim');
    disc(x, y, -3.6, 12.85, 10, 0x121014, 7, 11.65, 'trim');
    for (let j = 0; j < 7; j++) {
      const a = (j * Math.PI * 2) / 7;
      block(x + Math.cos(a) * 10.2, y + Math.sin(a) * 10.2, -3.1, 3.9, 7.4, 9, 0x171619, 1, 'trim', a);
    }
    disc(x, y, 1.35, 10.7, 1.2, black, 42, 10, 'trim');
    disc(x, y, 2, 8.8, 0.4, 0xcdcdcf, 32);
    ring(x, y, 2.14, 8.5, 0.24);
    decal(root, 'Insert ' + (i + 1), x, y, 2.32, 14.5, 5, 0, ctx => {
      ctx.fillStyle = '#222025';
      ctx.textAlign = 'center';
      ctx.font = 'bold 97px sans-serif';
      ctx.fillText(i % 2 ? 'BASS' : 'TREBLE', 512, 117);
      ctx.fillText(i < 2 ? 'VOLUME' : 'TONE', 512, 224);
    });
    for (let k = 0; k < 11; k++) {
      const a = 0.42 + ((0.8 * k) / 10) * Math.PI * 2;
      block(x + Math.cos(a) * 13, y + Math.sin(a) * 13, -7.55, 1.4, 0.42, 0.12, warm, 0, 'trim', a);
    }
  }
  disc(122, -106, -10, 8.7, 1.24, 0xbeb9ab);
  disc(122, -106, -8.35, 7.6, 2, nickel, 6);
  disc(122, -106, -7.24, 5.9, 1, black);
  rod([122, -106, -7], [124, -110, 6], 2.1, silver);
  rod([123, -108, 1], [125, -113, 15], 4, black, 20, 5.7, 'trim');
  disc(125, -113, 15, 5.15, 1, 0x211c19, 20, 4.7, 'trim');
}
function treblePickup(h: Hardware) {
  const { block, screw } = machine(h);
  const rim = outline(77, 68, [
    [77, 74, 82, 74],
    [139, 74],
    [146, 74, 146, 67],
    [146, -67],
    [146, -74, 139, -74],
    [82, -74],
    [77, -74, 77, -68],
  ]);
  rim.holes.push(
    outline(94, -55, [
      [94, 55],
      [94, 58, 98, 58],
      [129, 58],
      [131, 58, 131, 55],
      [131, -55],
      [131, -58, 129, -58],
      [98, -58],
      [94, -58, 94, -55],
    ]),
  );
  h.add(plate(rim, -11.2, 2.85, 0.64), silver, 'nickel');
  block(112, 0, -10.9, 39, 117, 5, 0x17171b, 2, 'satin');
  // Formed steel bridge pickup cover arches over the speaking strings.
  const arch = outline(-53, -11.5, [
    [-53, 4],
    [-53, 10, -46, 10],
    [46, 10],
    [53, 10, 53, 4],
    [53, -11.5],
    [50, -11.5],
    [50, 4],
    [50, 7, 46, 7],
    [-46, 7],
    [-50, 7, -50, 4],
    [-50, -11.5],
  ]);
  const g = plate(arch, 129, 32, 0.75);
  // Positive cyclic permutation preserves winding.
  for (const key of ['position', 'normal']) {
    const a = g.getAttribute(key);
    for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getZ(i), a.getX(i), a.getY(i));
  }
  h.add(g, 0xe4e3e0, 'nickel');
  for (const side of [1, -1]) {
    screw(114, side * 64, -10.9, 3.8);
    for (const x of [84, 139]) screw(x, side * 48, -10.95, 1.95);
  }
}
function tailpiece(h: Hardware, scale: number) {
  const { disc, block, screw, rod } = machine(h);
  const casting = outline(-74, 28, [
    [6, 45],
    [24, 46],
    [32, 46, 32, 39],
    [32, -39],
    [32, -46, 24, -46],
    [6, -45],
    [-74, -28],
  ]);
  casting.holes.push(
    outline(-41, 30, [
      [10, 36],
      [10, -36],
      [-41, -30],
    ]),
  );
  h.add(plate(casting, -9.25, 5, 1.1), silver, 'nickel');
  block(-14, 0, -12.7, 53, 66, 3, black, 1, 'satin');
  const lip = outline(-74, 27, [
    [-45, 33],
    [-45, -33],
    [-74, -27],
  ]);
  h.add(plate(lip, -4.4, 7, 0.9), 0xb8bab9, 'nickel');
  block(0, 0, -8, 21, 77, 5.5, nickel, 1.4);
  block(20, 0, -8.3, 8, 67, 3.3, 0x252329, 1.3, 'satin');
  for (const side of [-1, 1]) {
    disc(21, side * 38, -7.4, 6, 5, nickel, 18);
    disc(21, side * 38, -4.5, 5.6, 1, 0xd9d7d1, 18);
    screw(-1, side * 36, -5, 2.6);
    for (let i = 0; i < 3; i++) block(-38 + i * 10, side * (34 + i * 1.4), -9, 5, 3, 1, black, 0.4, 'satin');
  }
  for (let i = 1; i <= 4; i++) {
    const y = 1000 * stringY(4, i, 0, scale),
      r = gaugeRadius(4, i, true) * 1000;
    const ty = y * 0.79;
    block(-43, ty, -4.75, 12, 9, 4, 0x161413, 1, 'satin');
    rod([-47, ty, -5.8], [-43, ty, -5.8], 3.4, 0xa47943, 16);
    rod([-43, ty, -5.8], [0, y, 0], r, 0xd8d6cf);
    rod([-33, ty + (y - ty) * 0.2, -7.6], [-2, y, -7.6], 1.55, nickel, 10);
    for (let j = 0; j < 10; j++) {
      h.add(
        new T.TorusGeometry(0.0021, 0.00039, 5, 12)
          .rotateY(Math.PI / 2)
          .translate(m(-25 + j * 1.55), m(ty * 0.4 + y * 0.6), -0.0076),
        silver,
        'nickel',
      );
    }
    block(0, y, -4.8, 8.3, 12.7, 6.2, 0xb5b3ac, 0.65);
    rod([0, y - 6, -3.6], [0, y + 6, -3.6], 3.05, 0xc4bfac, 16);
    block(20, y, -5.5, 6, 10, 2.3, 0x302d2b, 0.4, 'satin');
  }
}

function outputPlate(path: T.Shape, h: Hardware) {
  // Both output barrels follow the side wall. Plug the mono output.
  const { block, rod } = machine(h);
  const arc = path.getSpacedPoints(512);
  const first = arc.findIndex(p => p.x < -18 && p.y < -115);
  let jack = V(0, 0, 0);
  for (let i = 0; i < 21; i++) {
    const p = arc[first + i],
      t = arc[first + i + 1].clone().sub(p),
      length = t.length();
    t.normalize();
    const normal = new T.Vector2(-t.y, t.x),
      mid = p.clone().addScaledVector(t, length * 0.5);
    const point = (d: number, z = -30): Point => [mid.x + normal.x * d, mid.y + normal.y * d, z];
    block(...point(1), length + 0.24, 2, 24.6, silver, 0.14, 'nickel', Math.atan2(t.y, t.x));
    if (i === 1 || i === 19)
      for (const z of [-21, -39]) rod(point(1.8, z), point(2.68, z), 1.9, nickel, 12, 1.5);
    if (i !== 5 && i !== 15) continue;
    rod(point(1.3), point(3.3), 9, 0xa29d91);
    rod(point(3.3), point(6), 7.9, silver, 6);
    rod(point(6), point(6.2), 4.5, black);
    if (i === 15) continue;
    rod(point(6), point(25), 7.2, silver);
    rod(point(21), point(23), 7.45, 0x735738);
    rod(point(25), point(47), 6.9, 0x1c1919, 18, 4, 'satin');
    for (let j = 0; j < 5; j++) rod(point(27 + j * 3.4), point(28.6 + j * 3.4), 7 - 0.43 * j, black, 16);
    jack = V(...point(47)).multiplyScalar(0.001);
  }
  return jack;
}
export function rickenbacker(root: T.Group, h: Hardware, scale: number) {
  const path = jetglo(root, h);
  controlPanel(root, h);
  treblePickup(h);
  tailpiece(h, scale);
  const jack = outputPlate(path, h);
  const stud = (x: number, y: number, sign: number) => {
    const { rod } = machine(h);
    rod([x - 14 * sign, y, -30], [x, y, -30], 4.1, nickel);
    rod([x, y, -30], [x + 4 * sign, y, -30], 4.4, silver, 20, 7.4);
    rod([x + 4 * sign, y, -30], [x + 5 * sign, y, -30], 7.4, silver, 20, 7.25);
    return V(m(x), m(y), -0.03);
  };
  const strap: [T.Vector3, T.Vector3] = [stud(-82, 0, -1), stud(429, 140, 1)];
  return { jack, strap };
}
