import * as T from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Hardware, silver, dark } from './hardware';

/** The drawing plane uses millimetres from the bridge, facing the audience.
 * Only the machining operations use mm. All returned buffers use metres. */
export type Point = [number, number, number];
export const m = (x: number) => x * 0.001;
const metre = ([x, y, z]: Point): Point => [m(x), m(y), m(z)];
export function outline(x: number, y: number, spans: number[][]) {
  const s = new T.Shape();
  s.moveTo(x, y);
  for (const row of spans) {
    const [a, b, c, d, e, f] = row;
    if (row.length === 2) s.lineTo(a, b);
    else if (row.length === 4) s.quadraticCurveTo(a, b, c, d);
    else s.bezierCurveTo(a, b, c, d, e, f);
  }
  s.closePath();
  return s;
}

export function plate(s: T.Shape, z: number, depth: number, bevel = 0.35, steps = 14) {
  const g = new T.ExtrudeGeometry(s, {
    depth: depth - 2 * bevel,
    curveSegments: steps,
    bevelEnabled: bevel > 0,
    bevelSegments: 3,
    bevelThickness: bevel,
    bevelSize: bevel,
  });
  const smooth = toCreasedNormals(g, 0.74);
  // A fan across a flat cap must not interpolate the normals on the rim.
  const normals = smooth.getAttribute('normal'),
    p = smooth.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const depthHere = p.getZ(i);
    if (Math.abs(depthHere - depth + bevel) < 1e-5) normals.setXYZ(i, 0, 0, 1);
    if (Math.abs(depthHere + bevel) < 1e-5) normals.setXYZ(i, 0, 0, -1);
  }
  return smooth.translate(0, 0, z - depth + bevel).scale(0.001, 0.001, 0.001);
}

export function mesh(root: T.Group, name: string, geometry: T.BufferGeometry, material: T.Material) {
  const part = new T.Mesh(geometry, material);
  part.name = name;
  part.castShadow = part.receiveShadow = true;
  root.add(part);
  return part;
}

export function machine(h: Hardware) {
  type Kind = Parameters<Hardware['add']>[2];
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    l: number,
    d: number,
    color = silver,
    edge = 0.35,
    kind: Kind = 'nickel',
    angle = 0,
  ) => h.box(m(x), m(y), m(z), m(w), m(l), m(d), color, kind, m(edge), angle);
  const rod = (a: Point, b: Point, r: number, c = silver, sides = 16, endR = r, f: Kind = 'nickel') =>
    h.rod(metre(a), metre(b), m(r), c, f, sides, m(endR));
  const disc = (
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
    c = silver,
    n = 24,
    r2 = r,
    f: Kind = 'nickel',
  ) => h.disc(m(x), m(y), m(z), m(r), m(d), c, f, n, m(r2));
  const ring = (x: number, y: number, z: number, r: number, tube: number, c = silver) =>
    h.add(new T.TorusGeometry(m(r), m(tube), 6, 32).translate(m(x), m(y), m(z)), c, 'nickel');
  function screw(x: number, y: number, z: number, r = 2.2, side = 1) {
    const theta = x * 1.47 + y * 0.83;
    disc(x, y, z, r * 1.12, 0.16, 0x534f4e);
    disc(x, y, z + side * 0.41, r, 0.8, silver, 12, r * 0.87);
    for (let i = 0; i < 2; i++)
      block(x, y, z + side * 0.83, r * 1.5, 0.46, 0.11, dark, 0, 'satin', theta + (i * Math.PI) / 2);
  }
  return { block, rod, disc, ring, screw };
}

// Live text, drawn locally. The label uses installed typefaces and never a
// downloaded decal. The hardware itself is identical in headless inspections.
export function decal(
  root: T.Group,
  name: string,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  angle: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  if (typeof document === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  draw(ctx);
  const map = new T.CanvasTexture(canvas);
  map.anisotropy = 8;
  map.colorSpace = T.SRGBColorSpace;
  const label = mesh(
    root,
    name,
    new T.PlaneGeometry(m(width), m(height)),
    new T.MeshStandardMaterial({ map, roughness: 0.36, transparent: true, depthWrite: false }),
  );
  label.castShadow = false;
  label.position.set(m(x), m(y), m(z));
  label.rotation.z = angle;
  return label;
}
