import * as T from 'three';
import type { KitId } from './index';
import { cymbalPrint } from './cymbal-print';

export const bronzeFamilies = {
  ludwig: 'Zildjian A',
  gretsch: 'Zildjian K',
  tama: 'Meinl Classics Custom Dark',
  yamaha: 'Paiste 2002',
  dw: 'Sabian HHX Complex',
  pearl: 'Meinl Byzance Dual',
} as const satisfies Record<KitId, string>;

// Project the actual lathed profile in the source frame. In particular the
// ride is already centred. Never rebase or displace the measured triangles.
export function projectBronze(mesh: T.Mesh, kind: 'crash' | 'ride' | 'hihat') {
  const p = mesh.geometry.getAttribute('position');
  const b = new T.Box3().setFromBufferAttribute(p as T.BufferAttribute);
  const { x, z } = b.getCenter(new T.Vector3());
  const width = b.max.x - b.min.x;
  const uv = new T.BufferAttribute(new Float32Array(p.count * 2), 2);
  const angle = kind === 'hihat' ? -0.31 : kind === 'ride' ? 0.38 : 0;
  const c = Math.cos(angle) / width,
    s = Math.sin(angle) / width;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) - x,
      v = p.getZ(i) - z;
    uv.setXY(i, 0.5 + c * u - s * v, 0.5 + c * v + s * u);
  }
  mesh.geometry.setAttribute('uv', uv);
}

const size = 768;
function texture(data: Uint8ClampedArray, color = false) {
  const map = new T.DataTexture(new Uint8Array(data.buffer), size, size);
  if (color) map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// Lay down discrete shallow oval impressions. The displacement derivatives
// drive reflections as the camera moves, independently of the oxidized pits.
function hammering(id: KitId, random: () => number) {
  const pits = new Float32Array(size * size);
  const fine = id === 'yamaha' || id === 'ludwig';
  const step = fine ? 10 : id === 'gretsch' ? 17 : 21;
  for (let r = 24; r < size * 0.52; r += step * 0.78) {
    const n = Math.round((2 * Math.PI * r) / step);
    const phase = random();
    for (let k = 0; k < n; k++) {
      const a = ((k + phase + random() * 0.37) * Math.PI * 2) / n;
      const radius = r + (random() - 0.5) * step * 0.72;
      const cx = size / 2 + radius * Math.cos(a),
        cy = size / 2 + radius * Math.sin(a);
      const rx = step * (0.26 + random() * 0.43),
        ry = rx * (0.65 + 0.45 * random());
      const depth = (0.35 + 0.65 * random()) * (fine ? 0.33 : 1);
      for (let y = Math.max(0, Math.ceil(cy - ry)); y <= Math.min(size - 1, cy + ry); y++) {
        for (let x = Math.max(0, Math.ceil(cx - rx)); x <= Math.min(size - 1, cx + rx); x++) {
          const bowl = 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2;
          if (bowl > 0) pits[y * size + x] += depth * bowl * bowl;
        }
      }
    }
  }
  return pits;
}

export function bronze(id: KitId) {
  let seed = 229;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const pits = hammering(id, random),
    ink = cymbalPrint(id, size);
  const base = new Uint8ClampedArray(size * size * 4),
    normal = new Uint8ClampedArray(base.length),
    packed = new Uint8ClampedArray(base.length);
  const dark = id === 'tama',
    dual = id === 'pearl',
    red = id === 'yamaha';
  const tint = red ? [177, 24, 10] : dark || dual ? [239, 193, 105] : [25, 22, 17];
  const { smoothstep } = T.MathUtils;
  for (let i = 0; i < pits.length; i++) {
    const x = (((i % size) + 0.5) * 2) / size - 1,
      z = ((Math.floor(i / size) + 0.5) * 2) / size - 1;
    const r = Math.sqrt(x * x + z * z);
    const bell = 1 - smoothstep(r, 0.231, 0.248);
    const pit = pits[i],
      grain = random() - 0.5;
    const raw = dual ? 1 - smoothstep(r + 0.008 * pit, 0.659, 0.666) : id === 'dw' ? bell : 0;
    const broad = Math.sin(37 * r) + Math.sin(96 * r);
    const cut = Math.sin(774 * r + 0.7 * broad + pit * 3);
    const rings = 0.38 * Math.cos(191 * r) + cut + 0.26 * broad;
    const stripes = dark
      ? smoothstep(Math.cos(164 * r + pit * 1.92 + Math.sin(48 * r) * 1.1) + grain * 0.19, 0.66, 0.93) *
        (1 - bell)
      : 0;
    const patina =
      raw * (0.46 + 0.07 * Math.sin(x * 58) * Math.sin(z * 43) + 0.08 * Math.cos(x * 127 + z * 82)) +
      (dark ? 0.735 * (1 - 0.81 * stripes) : 0);
    const edge = smoothstep(r, 0.979, 1);
    const aged = id === 'gretsch' || id === 'dw';
    const metal =
      (aged ? 205 : red ? 229 : 222) -
      bell * 13 +
      rings * (dark ? 13 : 9) +
      grain * (13 + 36 * raw) +
      edge * 17 -
      pit * (32 + 43 * raw);
    const b = metal * (1 - patina);
    const mark = ink[i] / 255;
    const g = b * (red ? 0.672 : dual ? 0.827 : aged ? 0.798 : 0.756);
    const blue = b * (red ? 0.387 : dual ? 0.524 : aged ? 0.494 : 0.417);
    const j = i * 4;
    base[j] = b * (1 - mark) + tint[0] * mark;
    base[j + 1] = (g - raw * 9) * (1 - mark) + tint[1] * mark;
    base[j + 2] = (blue - raw * 7) * (1 - mark) + tint[2] * mark;
    const rough =
      (aged ? 0.34 : dual ? 0.229 : 0.282) + 0.205 * patina + 0.057 * pit + grain * 0.048 + 0.023 * rings;
    packed[j] = 255;
    packed[j + 1] = 255 * (rough * (1 - mark) + 0.52 * mark);
    packed[j + 2] = 255 * ((0.83 - patina * 0.15) * (1 - mark) + 0.08 * mark);
    const lathe = ((0.066 * cut + 0.013 * rings) * (1 - raw * 0.94)) / Math.max(0.09, r);
    const d = 0.36 + 0.23 * raw;
    const u = (pits[i + 1] - pits[i - 1] || 0) * d + x * lathe + grain * 0.026;
    const v = (pits[i + size] - pits[i - size] || 0) * d + z * lathe + grain * 0.026;
    const length = 127 / Math.sqrt(1 + u * u + v * v);
    normal[j] = 128 + u * length;
    normal[j + 1] = 128 - v * length;
    normal[j + 2] = 128 + length;
    base[j + 3] = normal[j + 3] = packed[j + 3] = 255;
  }
  const orm = texture(packed);
  return new T.MeshStandardMaterial({
    name: bronzeFamilies[id],
    map: texture(base, true),
    metalness: 1,
    roughness: 1,
    metalnessMap: orm,
    roughnessMap: orm,
    normalMap: texture(normal),
    // These contact meshes have no tangents. Match GLTFLoader's normal Y sign.
    normalScale: new T.Vector2(1, -1),
  });
}
