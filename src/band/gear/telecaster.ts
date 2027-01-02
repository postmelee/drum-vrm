import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Hardware, silver, surface, V } from './hardware';
import { mesh, machine } from './craft';
import { bridge, controls, neckPickup, ashtray, panel } from './tele-metal';

// Visual end of the 21-fret board. The scale still starts at the saddle.
export const teleHeel = 0.1785;

// The profile is in mm, measured from the string contact on the bridge.
// The treble cutaway reaches the pocket, only the bass shoulder is continuous.
function outline() {
  const s = new THREE.Shape();
  s.moveTo(-137.25, -10);
  s.bezierCurveTo(-137.25, 80, -114, 140.55, -50, 140.55);
  s.bezierCurveTo(13, 140.55, 49, 98.45, 105.3, 98.45);
  s.bezierCurveTo(142, 98.45, 161, 122.85, 200.7, 122.85);
  s.bezierCurveTo(228, 122.85, 249.25, 109, 249.25, 86.5);
  s.bezierCurveTo(249.25, 66, 229.6, 49, 235, 35.5);
  s.quadraticCurveTo(237, 30.5, 237, 27);
  s.lineTo(237, -25.4);
  s.quadraticCurveTo(237, -26.5, 236, -26.5);
  s.lineTo(197.3, -26.5);
  s.bezierCurveTo(187.5, -26.5, 181, -37.5, 181, -51);
  s.bezierCurveTo(181, -63, 185.5, -71.5, 193, -75.2);
  s.bezierCurveTo(205, -81.1, 221, -87.75, 233.5, -91.1);
  s.bezierCurveTo(241, -93.1, 245.85, -98.5, 245.85, -106.4);
  s.bezierCurveTo(245.85, -114.1, 240.5, -119.8, 232.8, -121.6);
  s.bezierCurveTo(224.9, -123.45, 216, -126.15, 206.2, -126.15);
  s.bezierCurveTo(171, -126.15, 146, -101.75, 105.3, -101.75);
  s.bezierCurveTo(70, -101.75, 30, -148.35, -45.5, -148.35);
  s.quadraticCurveTo(-62, -148.35, -71, -144.25);
  s.lineTo(-98.6, -131.55); // Flat under the recessed jack cup.
  s.bezierCurveTo(-128, -118, -133.1, -88, -135.3, -60);
  s.quadraticCurveTo(-137.25, -35, -137.25, -10);
  return s;
}

// The stage shadow map resolves several millimetres per texel. Bake the
// narrow, stationary occlusion around flush parts into the front lacquer.
// The right third of the map holds the back and rim, clear of those shadows.
function paint(guard: THREE.Shape) {
  const width = 1024,
    height = 640,
    pixels = 1.6;
  const shade = new Float32Array(width * height);
  const stamp = (x: number, y: number, radius = 4) => {
    const u = (x + 170) * pixels,
      v = (y + 200) * pixels;
    for (let i = Math.ceil(u - radius); i <= u + radius; i++)
      for (let j = Math.ceil(v - radius); j <= v + radius; j++) {
        const d = ((i - u) ** 2 + (j - v) ** 2) / radius ** 2;
        const offset = i + j * width;
        if (d < 1) shade[offset] = Math.max(shade[offset], (1 - d) ** 3);
      }
  };
  for (const p of guard.getSpacedPoints(1400)) stamp(p.x, p.y);
  const { end, front, halfWidth } = ashtray;
  for (let x = end; x <= front; x += 0.5) {
    stamp(x, halfWidth, 6);
    stamp(x, -halfWidth, 6);
  }
  for (let y = -halfWidth; y <= halfWidth; y += 0.5) {
    stamp(end, y, 6);
    stamp(front, y, 4);
  }
  const { a, b, r, y } = panel;
  for (let x = a; x <= b; x += 0.5) {
    stamp(x, y + r);
    stamp(x, y - r);
  }
  for (let i = 0; i < 200; i++) {
    const angle = (Math.PI * i) / 100;
    stamp((i > 50 && i < 150 ? a : b) + r * Math.cos(angle), y + r * Math.sin(angle));
  }
  let state = 62075;
  return surface(width, height, (u, v, c) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    const flake = state / 0x100000000;
    const x = u < 0.66 ? u * 640 - 170 : (u - 0.66) * 1280 - 170;
    const radius = Math.hypot((x - 27) / 210, (v - 0.5) * 2.42);
    const edge = 1 - 0.17 * THREE.MathUtils.smoothstep(radius, 0.57, 1.04);
    const contact = 1 - 0.56 * shade[Math.round(u * width) + Math.round(v * height) * width];
    const tint = 0.68 + 0.43 * THREE.MathUtils.smoothstep(v, 0.14, 0.82);
    c.setScalar(tint * edge * contact * (0.885 + 0.115 * flake));
  });
}

function doubleBoundBody(root: THREE.Group, guard: THREE.Shape) {
  const gauge = 44.45,
    roll = 1.35,
    side = gauge - 2 * roll;
  const shell = new THREE.ExtrudeGeometry(outline(), {
    depth: side,
    steps: 3,
    bevelSize: 1.35,
    bevelThickness: roll,
    bevelSegments: 4,
    curveSegments: 16,
  });
  // Move the first/last step just below each lip to form a continuous
  // 5.8 mm side binding with a narrow reveal on both faces. No overlay mesh.
  const p = shell.getAttribute('position'),
    uv = shell.getAttribute('uv');
  const red = new THREE.Color(0xb70c24),
    ivory = new THREE.Color(0xfff9e6);
  const colors = new Float32Array(3 * p.count);
  for (let i = 0; i < p.count; i += 3) {
    const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const binding = z > -roll + 0.001 && z < side + roll - 0.001 && (z < side / 3 || z > (2 * side) / 3);
    for (let j = i; j < i + 3; j++) {
      const h = p.getZ(j);
      if (h > 0.01 && h < side - 0.01) p.setZ(j, h < side / 2 ? 4.45 : side - 4.45);
      const x = p.getX(j),
        y = p.getY(j);
      // Give the sidewall a nonzero depth in UV to keep the metallic
      // flecks from stretching into lines across the rim.
      const wrap = z >= 0 && z <= side ? p.getZ(j) - side / 2 : 0;
      const u = z > side ? (x + 170) / 640 : (x + 170 + 0.36 * wrap) / 1280 + 0.66;
      uv.setXY(j, u, (y + 200 - 0.68 * wrap) / 400);
      (binding ? ivory : red).toArray(colors, 3 * j);
    }
  }
  shell.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const map = paint(guard);
  const g = toCreasedNormals(shell, 0.68);
  // The lip shares positions with the end of each large planar triangle.
  // Use a single shallow optical crown on each face. Its continuous
  // gradient keeps the reflected lamps from splitting along triangle edges.
  const n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    if (z < -roll + 0.001 || z > side + roll - 0.001) {
      const a = (p.getX(i) - 46) * 0.00019,
        b = p.getY(i) * 0.000235;
      n.setXYZ(i, a, b, Math.sqrt(1 - a * a - b * b) * (z < 0 ? -1 : 1));
    }
  }
  g.translate(0, 0, -14 - side - roll).scale(0.001, 0.001, 0.001);
  const finish = new THREE.MeshPhysicalMaterial({
    map,
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.31,
    clearcoat: 0.66,
    clearcoatRoughness: 0.26,
    specularIntensity: 0.49,
  });
  mesh(root, 'TL62B • Candy Apple Red', g, finish);
}

function guard(h: Hardware, heel: number, pickup: number) {
  const s = new THREE.Shape();
  s.moveTo(heel - 1, 29);
  s.lineTo(217, 29);
  s.quadraticCurveTo(222.5, 29, 218.5, 34);
  s.bezierCurveTo(209, 45.8, 196, 54.5, 184, 60);
  s.bezierCurveTo(157, 72.4, 126, 75.4, 105.3, 75.4);
  s.bezierCurveTo(90, 75.4, 77, 72.5, 64, 70);
  s.quadraticCurveTo(60, 69.2, 60, 64);
  const edge = ashtray.halfWidth + 2.2;
  s.lineTo(60, edge);
  s.lineTo(ashtray.front + 2.3, edge);
  s.lineTo(ashtray.front + 2.3, -edge);
  s.lineTo(60, -edge);
  s.lineTo(panel.b, panel.y + panel.r + 1.55);
  s.absarc(panel.b, panel.y, panel.r + 1.55, Math.PI / 2, -Math.PI / 2, true);
  s.bezierCurveTo(54, -101.55, 53.8, -113.8, 61.5, -111.4);
  s.bezierCurveTo(74, -107.5, 88, -96, 105.3, -96);
  s.bezierCurveTo(146, -96, 171, -120.3, 206.2, -120.3);
  s.bezierCurveTo(215, -120.3, 223.7, -117.6, 231.4, -115.8);
  s.bezierCurveTo(236.5, -114.6, 240, -111.3, 240, -106.4);
  s.bezierCurveTo(240, -101.7, 237.2, -98, 231.9, -96.6);
  s.bezierCurveTo(219, -93.2, 202, -86.8, 190.1, -80.2);
  s.bezierCurveTo(181, -75.2, 175, -64.5, 175, -51);
  s.quadraticCurveTo(175, -44, 177.5, -34);
  s.lineTo(heel - 1, -29);
  s.closePath();
  const cut = new THREE.Path();
  cut.absarc(pickup, 26, 8.2, 0, Math.PI, false);
  cut.absarc(pickup, -26, 8.2, Math.PI, Math.PI * 2, false);
  cut.closePath();
  s.holes.push(cut);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelThickness: 1,
    bevelSize: 1.05,
    bevelSegments: 3,
    curveSegments: 10,
  });
  h.add(g, 0xdddcd1, 'trim');
  const pos = g.getAttribute('position'),
    tint = g.getAttribute('color');
  // A black centre ply is exposed on the 45-degree chamfer.
  for (let j = 0; j < pos.count; j += 3) {
    const z = (pos.getZ(j) + pos.getZ(j + 1) + pos.getZ(j + 2)) / 3;
    if (z > 0.1 && z < 0.98) for (let k = j; k < j + 3; k++) tint.setXYZ(k, 0.011, 0.012, 0.013);
  }
  g.translate(0, 0, -13).scale(0.001, 0.001, 0.001);
  const { screw } = machine(h);
  for (const [x, y] of [
    [66, 64.6],
    [144.1, 65],
    [210.5, 34.3],
    [171.7, -34.4],
    [231.7, -106.4],
    [164.1, -104.9],
    [64.3, -105.3],
    [64.3, -54.3],
  ])
    screw(x, y, -11.79, 2.45);
  return s;
}

function pocket(h: Hardware, heel: number) {
  const heelEnd = 237.8;
  const { block, screw } = machine(h);
  block((heel + heelEnd) / 2, 0, -19.2, heelEnd - heel, 55.6, 20, 0xd7a060, 2.5, 'trim');
  block(206.5, 0, -58.75, 64, 51, 1, 0x27221e, 0.4, 'trim');
  block(206.5, 0, -59.84, 63.5, 50.5, 1.8, silver, 0.75);
  for (const x of [181.1, 231.9]) for (const y of [-19.05, 19.05]) screw(x, y, -60.71, 4.1, -1);
}

// Side socket, straight 1/4-inch plug and a flexible ribbed strain relief.
// All distances lie on the outward normal of the machined lower-bout flat.
function jack(h: Hardware) {
  const normal = V(-12.7, -27.6, 0).normalize();
  const at = (mm: number) => V(-0.0848, -0.1379, -0.0362).addScaledVector(normal, mm / 1000);
  const sleeve = (a: number, b: number, r: number, color: number, end = r, sides = 24) =>
    h.rod(
      at(a).toArray(),
      at(b).toArray(),
      r / 1000,
      color,
      color === silver ? 'nickel' : 'satin',
      sides,
      end / 1000,
    );
  // Rolled chrome rim around a shadowed recess. The straight plug retains
  // a visible gap to the lip even when viewed along the body edge.
  sleeve(0.8, 1.7, 12.7, silver);
  sleeve(1.7, 1.95, 11.55, 0x17161c);
  const rim = new THREE.TorusGeometry(0.0118, 0.00089, 8, 32);
  h.add(
    rim
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), normal))
      .translate(...at(1.95).toArray()),
    silver,
    'nickel',
  );
  sleeve(1.95, 3.75, 8.9, silver, 8.6, 6);
  sleeve(3.75, 6, 6.2, 0x17161c);
  sleeve(6, 30, 7.2, silver);
  for (const a of [9, 11, 27, 29]) sleeve(a, a + 0.6, 7.25, 0x554f48);
  sleeve(30, 35, 7.2, silver, 6);
  sleeve(35, 52, 6, 0x292731, 3.95);
  for (let i = 0; i < 5; i++) {
    const a = 36 + i * 2.5;
    sleeve(a, a + 1, 6.35 - i * 0.3, 0x15151a);
  }
  return at(52);
}

function button(h: Hardware, x: number, y: number, dx: number, dy: number) {
  const at = (d: number) => V((x + dx * d) / 1000, (y + dy * d) / 1000, -0.0362);
  h.rod(at(0).toArray(), at(2.6).toArray(), 0.007, 0x28201d, 'satin', 18);
  h.rod(at(2.6).toArray(), at(7).toArray(), 0.0065, silver, 'nickel', 18, 0.0038);
  h.rod(at(7).toArray(), at(10.5).toArray(), 0.0038, silver, 'nickel', 18, 0.007);
  h.rod(at(10.5).toArray(), at(11.5).toArray(), 0.007, silver, 'nickel', 18, 0.0068);
  h.rod(at(11.5).toArray(), at(12).toArray(), 0.0024, 0x584f48);
  return at(7);
}

export function telecaster(root: THREE.Group, h: Hardware, scale: number, _frets: number) {
  const heel = teleHeel * 1000;
  const pickup = 157.4;
  const plate = guard(h, heel, pickup);
  doubleBoundBody(root, plate);
  neckPickup(h, pickup);
  pocket(h, heel);
  bridge(h, scale);
  controls(h);
  const strap: [THREE.Vector3, THREE.Vector3] = [
    button(h, -137.25, -1, -1, 0),
    button(h, 247.2, 72, 0.947, -0.321),
  ];
  return { jack: jack(h), strap };
}
