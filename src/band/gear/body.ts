import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { dark, gold, Hardware, ivory, plug, silver, surface, V } from './hardware';
import { gaugeRadius, stringY } from './neck';

const front = -0.014;
// Original outlines in the bridge frame. First and last vertices coincide at
// the strap button. Each sextuple is a cubic Bézier span in millimetres.
function outline(x: number, y: number, spans: number[][]) {
  const s = new THREE.Shape();
  s.moveTo(x * 0.001, y * 0.001);
  for (const [a, b, c, d, e, f] of spans)
    s.bezierCurveTo(a * 0.001, b * 0.001, c * 0.001, d * 0.001, e * 0.001, f * 0.001);
  return s;
}

function blank(bass: boolean, offset: boolean) {
  if (bass)
    return outline(-126, 0, [
      [-125, 125, -62, 177, 43, 159],
      [94, 150, 100, 100, 159, 103],
      [216, 106, 316, 147, 376, 98],
      [403, 75, 367, 71, 343, 74],
      [289, 80, 267, 64, 269, 30],
      [269, 2, 269, 4, 266, -30],
      [259, -86, 305, -64, 308, -94],
      [309, -123, 244, -143, 190, -112],
      [120, -70, 96, -156, 18, -163],
      [-84, -172, -128, -114, -126, 0],
    ]);
  if (offset)
    return outline(-155, 0, [
      [-159, 87, -100, 157, 3, 156],
      [54, 155, 77, 95, 157, 112],
      [206, 123, 249, 120, 269, 98],
      [285, 80, 267, 71, 246, 77],
      [190, 92, 165, 63, 173, 28],
      [173, 12, 174, -14, 172, -28],
      [173, -67, 210, -56, 218, -80],
      [228, -121, 147, -146, 98, -128],
      [42, -109, 15, -167, -62, -143],
      [-123, -124, -151, -81, -155, 0],
    ]);
  return outline(-155, 0, [
    [-155, 115, -66, 176, 28, 145],
    [73, 130, 88, 91, 137, 109],
    [210, 136, 244, 123, 264, 89],
    [275, 70, 260, 69, 245, 74],
    [191, 92, 164, 67, 175, 28],
    [177, 10, 174, -10, 170, -27],
    [151, -59, 175, -83, 211, -85],
    [242, -88, 218, -122, 168, -119],
    [133, -116, 114, -91, 80, -112],
    [30, -142, -32, -180, -104, -124],
    [-137, -99, -155, -46, -155, 0],
  ]);
}

function guard(bass: boolean, offset: boolean) {
  if (bass)
    return outline(38, 66, [
      [164, 85, 179, 66, 237, 91],
      [260, 101, 284, 103, 305, 94],
      [272, 87, 244, 58, 246, 15],
      [246, -46, 221, -95, 179, -83],
      [99, -60, 54, -114, -29, -114],
      [-78, -112, -44, -77, 12, -60],
      [63, -44, 5, 27, 38, 66],
    ]);
  if (offset)
    return outline(18, 64, [
      [69, 46, 116, 92, 174, 94],
      [196, 95, 203, 93, 211, 91],
      [167, 79, 154, 61, 155, 16],
      [156, -44, 153, -67, 192, -91],
      [160, -126, 146, -101, 109, -103],
      [54, -109, 19, -123, -58, -109],
      [-91, -101, -52, -60, -11, -50],
      [58, -36, -7, 30, 18, 64],
    ]);
  return outline(16, -51, [
    [41, -37, 94, -42, 139, -41],
    [151, -42, 146, -65, 176, -92],
    [134, -87, 89, -79, 32, -84],
    [9, -84, -2, -64, 16, -51],
  ]);
}

function lacquer(root: THREE.Group, h: Hardware, bass: boolean, offset: boolean) {
  const shape = blank(bass, offset);
  const bevel = bass || offset ? 0.008 : 0.005;
  const shell = new THREE.ExtrudeGeometry(shape, {
    depth: 0.044 - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 12,
  }).translate(0, 0, front - 0.044 + bevel);
  const geometry = toCreasedNormals(shell.scale(1000, 1000, 1000), 0.62).scale(0.001, 0.001, 0.001);
  const pale = new THREE.Color(bass ? 0xffbf59 : offset ? 0x8eddda : 0xcd2a42);
  const deep = new THREE.Color(bass ? 0x44131b : offset ? 0x258cba : 0x650e21);
  const rim = new THREE.Color(0x1d1018);
  const map = surface(512, 256, (u, v, c) => {
    const x = u * 0.64 - 0.25,
      y = v * 0.36 - 0.18;
    const d = Math.hypot((x - 0.025) / 0.2, y / 0.168);
    const wave = y * 290 + 5 * Math.sin(x * 11 + y * 23) + Math.sin(24 * x - y * 7);
    const grain = Math.sin(wave) + 0.55 * Math.sin(4 * wave + x * 19);
    c.copy(pale).lerp(deep, THREE.MathUtils.smoothstep(d, 0.28, 1.0) * (bass ? 0.92 : 0.56));
    if (bass) c.lerp(rim, THREE.MathUtils.smoothstep(d, 0.77, 1.1)).multiplyScalar(1 + 0.1 * grain);
    else if (!offset) c.multiplyScalar(1 + 0.05 * grain);
  });
  const pos = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 0.25) / 0.64, (pos.getY(i) + 0.18) / 0.36);
  const body = new THREE.Mesh(
    geometry,
    new THREE.MeshPhysicalMaterial({
      map,
      metalness: 0.09,
      roughness: 0.28,
      clearcoat: 0.63,
      clearcoatRoughness: 0.21,
    }),
  );
  body.name = 'Lacquer';
  body.castShadow = body.receiveShadow = true;
  root.add(body);
  if (!offset && !bass) {
    const points = shape
      .getPoints(11)
      .slice(0, -1)
      .map(p => V(p.x, p.y, front));
    const curve = new THREE.CatmullRomCurve3(points, true);
    h.add(new THREE.TubeGeometry(curve, points.length * 2, 0.00135, 5, true), ivory, 'trim');
  }
  const plate = guard(bass, offset);
  const edge = new THREE.ExtrudeGeometry(plate, {
    depth: 0.0013,
    bevelThickness: 0.0006,
    bevelSize: 0.0009,
    bevelSegments: 1,
    curveSegments: 8,
  }).translate(0, 0, front + 0.0005);
  h.add(edge, offset ? ivory : bass ? 0x201b23 : 0xffebc7, 'trim');
  const screws = bass
    ? [
        [0.044, 0.053],
        [0.232, 0.063],
        [0.222, -0.056],
        [0.15, -0.067],
        [0.025, -0.091],
      ]
    : offset
      ? [
          [0.026, 0.046],
          [0.135, 0.069],
          [0.09, -0.091],
          [0.165, -0.092],
          [-0.042, -0.097],
        ]
      : [
          [0.023, -0.066],
          [0.095, -0.063],
          [0.135, -0.057],
        ];
  for (const [x, y] of screws) h.screw(x, y, front + 0.0025);
}

function bridge(h: Hardware, count: number, scale: number, bass: boolean, offset: boolean) {
  const span = 2 * stringY(count, 1, 0, scale),
    width = span + 0.024;
  if (bass || offset) {
    h.box(-0.016, 0, front + 0.001, 0.044, width, 0.004, silver, 'nickel', 0.002);
    h.box(-0.036, 0, -0.008, 0.006, width, 0.011, silver, 'nickel', 0.001);
    for (const side of [-1, 1]) h.screw(-0.012, side * (width / 2 - 0.004), front + 0.0035);
  } else {
    for (const x of [0, -0.045]) {
      h.box(x, 0, -0.008, x ? 0.014 : 0.012, width, 0.009, silver, 'nickel', 0.003);
      for (const side of [-1, 1]) {
        const y = side * (width / 2 - 0.004);
        h.disc(x, y, -0.009, 0.005, 0.011, 0x70665f);
        h.screw(x, y, -0.003, 0.004);
      }
    }
  }
  for (let i = 1; i <= count; i++) {
    const y = stringY(count, i, 0, scale);
    const tail = bass || offset ? -0.035 : -0.044;
    const radius = gaugeRadius(count, i, bass);
    h.rod([tail, y, -0.004], [0, y, 0], radius, silver);
    h.box(-0.002, y, -0.005, 0.014, bass ? 0.014 : 0.0082, 0.008, 0x878282, 'nickel', 0.001);
    const saddle = -0.0018 - radius;
    h.rod([0, y - 0.003, saddle], [0, y + 0.003, saddle], 0.0018, gold, 'nickel', 8);
    if (bass || offset) {
      h.rod([-0.039, y, -0.009], [-0.008, y, -0.009], 0.0013, silver);
      for (let j = 0; j < 5; j++)
        h.rod([-0.031 + j * 0.004, y, -0.009], [-0.029 + j * 0.004, y, -0.009], 0.0026, 0x827d82);
    }
  }
}

function pickups(h: Hardware, count: number, scale: number, bass: boolean, offset: boolean, frets: number) {
  const positions = bass ? [0.071, 0.095] : offset ? [0.037, 0.135] : [0.036, 0.137];
  const heel = scale * 2 ** (-frets / 12) - 0.009;
  const limit = heel - (bass ? 0.018 : 0.024);
  const pair = count > 1 && limit - positions[0] >= (bass ? 0.022 : 0.048);
  for (const [i, center] of positions.entries()) {
    if (i && !pair) continue;
    const x = Math.min(center, limit);
    const strings = Array.from({ length: count }, (_, n) => n + 1).filter(
      k => !bass || !pair || Number(k <= Math.ceil(count / 2)) === i,
    );
    const first = stringY(count, strings[0], x, scale);
    const last = stringY(count, strings.at(-1)!, x, scale);
    const mid = (first + last) / 2,
      height = first - last + (bass ? 0.022 : 0.017);
    const w = bass ? 0.025 : offset ? 0.032 : 0.039;
    h.box(x, mid, -0.01, w + 0.006, height + 0.012, 0.008, bass ? dark : offset ? ivory : 0xefddb7, 'trim', 0.003);
    h.box(
      x,
      mid,
      -0.0067,
      w,
      height,
      0.006,
      offset || bass ? 0x15141a : silver,
      offset || bass ? 'trim' : 'nickel',
      0.002,
    );
    if (!offset && !bass) {
      h.box(x, mid, -0.00355, 0.0016, height - 0.002, 0.0005, 0x5c5554);
    }
    for (const k of strings) {
      const y = stringY(count, k, x, scale);
      if (bass) {
        for (const side of [-1, 1]) h.disc(x, y + side * 0.0037, -0.0036, 0.0026, 0.001, silver, 'nickel', 10);
      } else h.screw(x + (offset ? 0 : i ? 0.008 : -0.008), y, -0.0034, 0.0023);
    }
    for (const side of [-1, 1]) h.screw(x, mid + side * (height / 2 + 0.003), -0.0059);
  }
}

function electronics(h: Hardware, bass: boolean, offset: boolean) {
  const knobs = bass
    ? [
        [0.073, -0.081],
        [0.034, -0.09],
        [-0.004, -0.095],
      ]
    : offset
      ? [
          [0.061, -0.073],
          [0.014, -0.079],
        ]
      : [
          [-0.011, -0.073],
          [-0.055, -0.065],
          [0.007, -0.111],
          [-0.037, -0.104],
        ];
  for (const [i, [x, y]] of knobs.entries()) {
    const axis = 1.51 + Math.sin(2 * i + 0.3);
    h.disc(x, y, -0.008, 0.012, 0.012, bass || !offset ? 0x201c20 : ivory, 'trim', 20, 0.009);
    h.disc(x, y, -0.0017, 0.008, 0.001, offset ? silver : gold, 'nickel', 20);
    h.box(
      x + Math.cos(axis) * 0.005,
      y + Math.sin(axis) * 0.005,
      -0.001,
      0.006,
      0.0013,
      0.0007,
      dark,
      'satin',
      0,
      axis,
    );
  }
  if (!bass) {
    const x = offset ? 0.111 : 0.08,
      y = offset ? -0.074 : 0.082;
    h.disc(x, y, -0.011, 0.011, 0.006, dark, 'trim');
    h.disc(x, y, -0.007, 0.006, 0.003, silver, 'nickel', 6);
    h.rod([x, y, -0.006], [x - 0.006, y, 0.006], 0.0018, silver);
    h.rod([x - 0.006, y, 0.006], [x - 0.01, y, 0.014], 0.003, ivory, 'trim', 12, 0.0039);
  }
  const x = bass ? -0.067 : -0.094,
    y = offset ? -0.078 : -0.094;
  h.disc(x, y, front + 0.001, 0.0165, 0.0021, bass || offset ? silver : ivory, 'trim', 22);
  h.screw(x, y + 0.0137, front + 0.0024, 0.0016);
  h.screw(x, y - 0.0137, front + 0.0024, 0.0016);
  return plug(h, x, y, front + 0.0021);
}

export function addBody(
  root: THREE.Group,
  h: Hardware,
  bass: boolean,
  offset: boolean,
  count: number,
  scale: number,
  frets: number,
) {
  lacquer(root, h, bass, offset);
  bridge(h, count, scale, bass, offset);
  pickups(h, count, scale, bass, offset, frets);
  const jack = electronics(h, bass, offset);
  const anchor = (x: number, y: number, sign: number) => {
    const z = -0.035;
    h.rod([x - 0.013 * sign, y, z], [x, y, z], 0.004, silver);
    h.rod([x, y, z], [x + 0.004 * sign, y, z], 0.004, silver, 'nickel', 14, 0.008);
    return V(x, y, z);
  };
  const strap: [THREE.Vector3, THREE.Vector3] = [
    anchor(bass ? -0.14 : -0.168, 0, -1),
    anchor(bass ? 0.397 : offset ? 0.288 : 0.276, bass ? 0.088 : 0.086, 1),
  ];
  return { jack, strap };
}
