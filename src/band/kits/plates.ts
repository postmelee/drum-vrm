import * as THREE from 'three';
import { Form, black, steel, type Punch } from './forming';
import { glyphs } from './glyphs';
import type { KitId } from './index';

// The plates, impressions and lettering meet on one cylindrical surface.
// Local X is distance along the circumference, not a chord.
export function curve(geometry: THREE.BufferGeometry, r: number) {
  const p = geometry.getAttribute('position');
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / r,
      z = p.getZ(i),
      s = Math.sin(a),
      c = Math.cos(a),
      nx = normals.getX(i),
      nz = normals.getZ(i);
    p.setXYZ(i, z * s, p.getY(i), z * c);
    normals.setXYZ(i, nx * c + nz * s, normals.getY(i), nz * c - nx * s);
  }
}

function plate(
  g: Form,
  r: number,
  id: KitId,
  w: number,
  h: number,
  z: number,
  depth: number,
  tint: number,
  low = -1,
  high = 1,
) {
  const curved = id === 'yamaha';
  const body = new THREE.BoxGeometry(2, 2, 1, 32, curved ? 6 : 1);
  const p = body.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = low + (high - low) * (p.getY(i) + 1) * 0.5;
    // Slightly truncate the oval at both poles to retain side normals.
    const t = u * Math.PI * 0.4995;
    const x = curved ? u * (0.955 + 0.045 * v * v) : Math.sin(t);
    const y = curved ? v * (1 - 0.23 * u * u) : v * Math.cos(t);
    p.setXYZ(i, w * 0.5 * x, h * 0.5 * y, r + z + depth * (p.getZ(i) - 0.5));
  }
  body.computeVertexNormals();
  curve(body, r);
  g.add(body, tint, tint === steel ? 'chrome' : 'enamel');
}

function fastener(g: Form, r: number, x: number, y: number, dark = false) {
  const previous = g.angle;
  g.angle += x / r;
  g.face(0, y, r + 2.86, 3.48, 0.42, dark ? black : steel, 18);
  g.face(0, y, r + 3.34, 2.9, 0.73, dark ? 0x333239 : steel, 18);
  if (dark) {
    g.pad(0, y, r + 3.77, 0.65, 3.15, 0.18, 0, black, 'enamel');
    g.pad(0, y, r + 3.77, 3.15, 0.65, 0.18, 0, black, 'enamel');
  } else g.face(0, y, r + 3.74, 1.36, 0.15, black, 6, 'enamel');
  g.angle = previous;
}

// Shared strokes and the engraved apostrophe use a 6 × 10 grid from the top left.
const apostrophe = [[3, 0, 2, 3]];
function caption(
  g: Form,
  r: number,
  label: string,
  w: number,
  y: number,
  h: number,
  color = black,
  x = 0,
  arc = 0,
) {
  const points: number[] = [],
    indices: number[] = [];
  const step = w / (label.length * 9 - 3);
  const vertex = (a: number, b: number) => {
    const dx = a * step - w / 2;
    points.push(x - dx, y + ((b - 5) * h) / 10 + arc * ((2 * dx) / w) ** 2, r + 2.84);
  };
  for (let i = 0; i < label.length; i++) {
    const char = label[i];
    if (char === ' ') continue;
    for (const line of char === "'" ? apostrophe : glyphs[char]) {
      for (let j = 0; j < line.length - 2; j += 2) {
        const a = i * 9 + line[j],
          b = 10 - line[j + 1],
          u = line[j + 2] - line[j],
          v = line[j + 1] - line[j + 3];
        const scale = 0.83 / Math.hypot(u, v),
          dx = u * scale,
          dy = v * scale;
        const start = points.length / 3;
        vertex(a + dy - 0.35 * dx, b - dx - 0.35 * dy);
        vertex(a - dy - 0.35 * dx, b + dx - 0.35 * dy);
        vertex(a + u + dy + 0.35 * dx, b + v - dx + 0.35 * dy);
        vertex(a + u - dy + 0.35 * dx, b + v + dx + 0.35 * dy);
        indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  curve(geo, r);
  g.add(geo, color, 'enamel');
}

function laurels(g: Form, r: number) {
  const leaf = (angle: number, lean: number, offset: number) => {
    const tip = angle + lean;
    const x = 20.3 * Math.sin(angle),
      y = 20.3 * Math.cos(angle);
    const points: Punch[] = [
      [0, 0],
      [0.56, 1.1],
      [0, 2.2],
      [-0.56, 1.1],
    ];
    const face = new THREE.Shape(
      points.map(
        ([a, b]) =>
          new THREE.Vector2(
            x + a * Math.cos(tip) + b * Math.sin(tip),
            y - a * Math.sin(tip) + b * Math.cos(tip) + offset,
          ),
      ),
    );
    const leaf = new THREE.ShapeGeometry(face).translate(0, 0, r + 2.85);
    curve(leaf, r);
    g.add(leaf, black, 'enamel');
  };
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      for (const lean of [0.91, 2.22]) leaf(sign * i * 0.078, sign * lean, -1.1);
    }
    for (let i = 0; i < 5; i++) {
      for (const lean of [0.91, 2.22]) leaf(sign * (1.79 + i * 0.078), sign * lean, 0);
    }
  }
}

export function plateDetails(g: Form, id: KitId, r: number) {
  if (id === 'dw') {
    plate(g, r, id, 50, 50, 1.95, 2.25, steel);
    plate(g, r, id, 48.7, 48.7, 2.2, 0.4, black);
    plate(g, r, id, 47.1, 47.1, 2.49, 0.45, steel);
    laurels(g, r);
    caption(g, r, 'CALIFORNIA USA', 27, -11.4, 1.4);
    caption(g, r, "COLLECTOR'S SERIES", 29.5, -15, 1.98);
    for (const side of [-1, 1]) fastener(g, r, 20.5 * side, 0);
  } else if (id === 'yamaha') {
    plate(g, r, id, 54, 34, 1.45, 1.65, black);
    plate(g, r, id, 51.2, 31.6, 1.91, 0.78, steel);
    plate(g, r, id, 50.2, 30.7, 2.13, 0.34, black);
    plate(g, r, id, 49, 29.68, 2.45, 0.43, steel);
    plate(g, r, id, 49.1, 30, 2.66, 0.34, black, -0.28, -0.005);
    caption(g, r, 'HANDCRAFTED', 27, 12.2, 1.4, black, 0, -1.9);
    caption(g, r, 'MODEL', 11, -2.1, 1.95, steel, 10);
    caption(g, r, 'SER NO', 12, -2.1, 1.95, steel, -10);
    caption(g, r, 'RECORDING CUSTOM', 26, -11.45, 1.52, black, 0, 1.35);
    for (const x of [-21.7, 21.7]) for (const y of [-8.6, 8.6]) fastener(g, r, x, y, true);
  } else if (id === 'pearl') {
    plate(g, r, id, 65, 32, 1.86, 2.08, black);
    plate(g, r, id, 63.5, 30.3, 2.12, 0.42, steel);
    plate(g, r, id, 62.2, 29.35, 2.31, 0.34, black);
    plate(g, r, id, 61, 28.25, 2.48, 0.35, 0xfffae7);
    plate(g, r, id, 61, 28.25, 2.67, 0.3, 0x423e44, -0.77, -0.12);
    caption(g, r, 'CRYSTAL BEAT', 39, -6.52, 3.72, 0xfffae7, 0, 1.55);
    for (const side of [-1, 1]) fastener(g, r, 27.5 * side, 0, true);
  }
}
