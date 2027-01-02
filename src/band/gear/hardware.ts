import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Kind = 'guitar' | 'bass';
type Finish = 'nickel' | 'satin' | 'trim' | 'lamp';
type XYZ = [number, number, number];
const Y = new THREE.Vector3(0, 1, 0);
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const ivory = 0xffefcc,
  dark = 0x16141b,
  silver = 0xc8c9ce,
  gold = 0xe6bc7b;

function hardwareFinish(finish: Finish) {
  if (finish === 'lamp') return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const [metalness, roughness] = { nickel: [0.54, 0.24], satin: [0.05, 0.62], trim: [0.18, 0.32] }[finish];
  return new THREE.MeshStandardMaterial({ vertexColors: true, metalness, roughness });
}

/** Rigid hardware is batched per finish. Even the screws and tuner gears move
 * with their parent in one transform, without a mesh per string or fret. */
export class Hardware {
  private readonly parts = new Map<Finish, THREE.BufferGeometry[]>();

  add(g: THREE.BufferGeometry, color: number, finish: Finish = 'satin') {
    const count = g.getAttribute('position').count;
    const c = new THREE.Color(color),
      colors = new Float32Array(3 * count);
    for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
    let group = this.parts.get(finish);
    if (!group) this.parts.set(finish, (group = []));
    group.push(g);
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    finish: Finish = 'satin',
    radius = 0,
    angle = 0,
  ) {
    const g = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d);
    this.add(g.rotateZ(angle).translate(x, y, z), color, finish);
  }

  rod(start: XYZ, end: XYZ, r: number, color: number, finish: Finish = 'nickel', sides = 10, endR = r) {
    const a = V(...start),
      b = V(...end);
    const g = new THREE.CylinderGeometry(endR, r, a.distanceTo(b), sides);
    const q = new THREE.Quaternion().setFromUnitVectors(Y, b.sub(a).normalize());
    this.add(g.applyQuaternion(q).translate(...a.lerp(V(...end), 0.5).toArray()), color, finish);
  }

  disc(
    x: number,
    y: number,
    z: number,
    radius: number,
    depth: number,
    color: number,
    finish: Finish = 'nickel',
    sides = 16,
    top = radius,
  ) {
    this.rod([x, y, z - depth / 2], [x, y, z + depth / 2], radius, color, finish, sides, top);
  }

  screw(x: number, y: number, z: number, r = 0.002) {
    this.disc(x, y, z, r, r * 0.5, silver, 'nickel', 8, 0.82 * r);
    this.box(x, y, z + 0.27 * r, r * 1.36, r * 0.28, r * 0.12, dark, 'satin', 0, 1.7 + x * 51);
  }

  attach(root: THREE.Group) {
    for (const [finish, parts] of this.parts) {
      const geometry = mergeGeometries(parts);
      const mesh = new THREE.Mesh(geometry, hardwareFinish(finish));
      mesh.name = finish;
      mesh.receiveShadow = mesh.castShadow = finish !== 'lamp';
      root.add(mesh);
      parts.forEach(g => g.dispose());
    }
    this.parts.clear();
  }
}

/** Artwork and finish textures generated locally from UVs, with filtered mip
 * levels for wide shots. No browser canvas, external image or font needed. */
export function surface(w: number, h: number, paint: (x: number, y: number, c: THREE.Color) => void) {
  const pixels = new Uint8Array(w * h * 4),
    color = new THREE.Color();
  for (let y = 0, offset = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      paint(x / w, y / h, color);
      color.convertLinearToSRGB();
      for (const value of [color.r, color.g, color.b])
        pixels[offset++] = THREE.MathUtils.clamp(value * 255, 0, 255);
      pixels[offset++] = 255;
    }
  const texture = new THREE.DataTexture(pixels, w, h);
  texture.generateMipmaps = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** A right-angle 1/4-inch plug. Return the actual cable exit, not the socket
 * centre, so even a close camera sees the strain relief attached. */
export function plug(h: Hardware, x: number, y: number, z: number) {
  h.disc(x, y, z + 0.0008, 0.011, 0.0016, 0x776d60);
  h.disc(x, y, z + 0.0028, 0.0091, 0.003, silver, 'nickel', 6);
  h.disc(x, y, z + 0.0045, 0.006, 0.001, dark);
  h.disc(x, y, z + 0.011, 0.0072, 0.012, silver);
  h.disc(x, y, z + 0.0178, 0.0062, 0.002, 0x514d46);
  const stem = z + 0.011;
  h.rod([x, y, stem], [x, y - 0.018, stem], 0.0072, silver);
  h.rod([x, y - 0.018, stem], [x, y - 0.021, stem], 0.0074, gold);
  h.rod([x, y - 0.021, stem], [x, y - 0.037, stem], 0.0068, 0x272834, 'satin', 12, 0.004);
  for (let i = 0; i < 4; i++) {
    const dy = 0.023 + i * 0.0032;
    h.rod([x, y - dy, stem], [x, y - dy - 0.0013, stem], 0.0069 - 0.00052 * i, 0x101018, 'satin');
  }
  return V(x, y - 0.037, stem);
}
