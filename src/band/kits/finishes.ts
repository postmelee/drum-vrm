import * as THREE from 'three';
import type { KitId } from './index';

const tau = Math.PI * 2;
const { smoothstep, clamp } = THREE.MathUtils;

// Periodic horizontal noise lets each shell wrap across its seam. A fixed
// seed keeps the finish unchanged across seek, preparation and export.
function grain() {
  let seed = 17187;
  const field = Float32Array.from(
    { length: 256 * 256 },
    () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5,
  );
  return (u: number, v: number, rings: number, rows: number) => {
    const x = u * rings,
      y = v * rows;
    const i = Math.floor(x),
      j = Math.floor(y);
    const l = ((i % rings) + rings) % rings,
      r = (l + 1) % rings;
    const y0 = (j & 255) * 256,
      y1 = ((j + 1) & 255) * 256;
    const a = smoothstep(x - i, 0, 1),
      b = smoothstep(y - j, 0, 1);
    return (
      (field[y0 + l] * (1 - a) + field[y0 + r] * a) * (1 - b) +
      (field[y1 + l] * (1 - a) + field[y1 + r] * a) * b
    );
  };
}

const noise = grain();
type Pixel = (u: number, v: number) => [number, number, number, number?];

function texture(w: number, h: number, pixel: Pixel) {
  const bytes = new Uint8ClampedArray(w * h * 4);
  for (let j = 0, i = 0; j < h; j++) {
    for (let k = 0; k < w; k++) {
      const [r, g, b, a = 255] = pixel((k + 0.5) / w, (j + 0.5) / h);
      bytes[i++] = r;
      bytes[i++] = g;
      bytes[i++] = b;
      bytes[i++] = a;
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(bytes.buffer), w, h);
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

export function wrapFinish(id: KitId) {
  const map = texture(768, 256, (u, v) => {
    const w = v + 0.09 * noise(u, v, 5, 3) + 0.035 * noise(u, v, 14, 6) + 0.012 * noise(u, v, 30, 15);
    const n = 12 * noise(u, v, 238, 217);
    if (id === 'ludwig') {
      // Slips of smoke grey, ivory and graphite pearl in an irregular wrap.
      const wave = w + 0.032 * noise(u, w, 36, 9) + 0.011 * noise(u, w, 82, 25);
      const field = noise(u, wave, 17, 24) + 0.48 * noise(u, wave, 73, 57);
      const silk = Math.sin(385 * wave + 7 * noise(u, wave, 23, 12)) * 0.08;
      const pearl = smoothstep(field + silk, -0.078, 0.282);
      const p = 23 + 182 * pearl + 52 * noise(u, wave, 59, 37) + n;
      return [p * 0.98, p + 1, p + 6 - 11 * pearl];
    }
    if (id === 'gretsch') {
      // Natural grain under an amber-red stain. The broad growth lines
      // and the fine pores have different lengths and directions.
      const grain = w + 0.016 * noise(u, v, 4, 9);
      const streak = Math.pow((1 + Math.cos(grain * 220 + 4 * noise(u, v, 4, 5))) / 2, 6);
      const p = 23 * noise(u, grain, 7, 40) + 14 * noise(u, grain, 15, 164) + n - 11 * streak;
      return [183 + p, 78 + p * 0.86, 22 + p * 0.51];
    }
    const wave = w + 0.075 * noise(u, w, 13, 5) + 0.016 * noise(u, w, 25, 14);
    const blue = clamp(
      0.5 +
        noise(u, wave, 11, 17) +
        0.34 * noise(u, wave, 41, 55) +
        0.13 * Math.cos(183 * wave + 4 * noise(u, v, 7, 10)),
      0,
      1,
    );
    const p = blue * blue;
    return [7 + 52 * p + n, 38 + 130 * blue + n, 68 + 153 * blue + n];
  });
  const satin = id === 'gretsch';
  return new THREE.MeshPhysicalMaterial({
    name: id + '/wrap',
    map,
    vertexColors: true,
    roughness: satin ? 0.46 : 0.3,
    metalness: id === 'gretsch' ? 0 : 0.12,
    clearcoat: satin ? 0.22 : 0.9,
    clearcoatRoughness: satin ? 0.36 : 0.15,
  });
}

export const port = { x: -0.42, y: -0.39, radius: 0.216 };

// Reproject the pinned head triangles instead of placing another disc over
// the playing surface. Both membranes are batched in one library mesh.
export function coatHeads(mesh: THREE.Mesh, kit: KitId, kick: boolean, snare: boolean) {
  const p = mesh.geometry.getAttribute('position');
  const box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
  const center = box.getCenter(new THREE.Vector3()),
    radius = (box.max.x - box.min.x) / 2;
  const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const top = kick ? p.getZ(i) > center.z : p.getY(i) > center.y;
    const dy = kick ? p.getY(i) - center.y : p.getZ(i) - center.z;
    uv.setXY(i, 0.5 + (p.getX(i) - center.x) / (2 * radius), (top ? 0.75 : 0.25) + dy / (4 * radius));
  }
  mesh.geometry.setAttribute('uv', uv);
  const size = kick ? 512 : 256;
  const map = texture(size, size * 2, (u, v) => {
    const x = u * 2 - 1,
      y = ((v * 2) % 1) * 2 - 1,
      top = v > 0.5;
    const distance = Math.hypot(x, y);
    const edge = smoothstep(distance, 0.89, 1);
    const grain = noise(u, v, 250, 256);
    if (kick && top && kit === 'tama') {
      const dark = 35 - 11 * edge + 4 * grain;
      return [dark, dark + 1, dark + 5, Math.hypot(x - port.x, y - port.y) < port.radius ? 0 : 255];
    }
    if (kick && !top && distance < 0.165) {
      const rubber = distance > 0.15 ? 68 : 42 + 21 * grain;
      return [rubber, rubber, rubber];
    }
    const wear =
      !kick && top
        ? (1 - smoothstep(Math.hypot(x - 0.07, y + 0.025), 0, 0.56)) *
          (8 + 24 * noise(u, v, 19, 30) + Math.max(0, noise(u, v, 73, 127)) * 63)
        : 0;
    const dampener = Math.abs(distance - 0.864) < 0.01 ? 22 : 0;
    const p = (kit === 'tama' && !kick && !snare ? 176 : 233) + grain * 14 - edge * 53 - wear - dampener;
    return [p, p - 3, p - (kit === 'ludwig' ? 13 : 6)];
  });
  return new THREE.MeshStandardMaterial({
    name: kit + '/membranes',
    map,
    metalness: 0.01,
    roughness: kick ? 0.54 : 0.7,
    alphaTest: kick && kit === 'tama' ? 0.5 : 0,
  });
}

/** Keep the imported lathed profiles, contact radii and hi-hat separation.
 * UVs use the projection of each brass skin, including the rebased ride. */
export function bronze(mesh: THREE.Mesh) {
  const p = mesh.geometry.getAttribute('position');
  const box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
  const center = box.getCenter(new THREE.Vector3()),
    width = box.max.x - box.min.x;
  const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, 0.5 + (p.getX(i) - center.x) / width, 0.5 + (p.getZ(i) - center.z) / width);
  }
  mesh.geometry.setAttribute('uv', uv);
  const map = texture(512, 512, (u, v) => {
    const r = Math.hypot(u - 0.5, v - 0.5) * 2;
    const bell = 1 - smoothstep(r, 0.2, 0.28);
    const ring = Math.cos(r * 630) * 8 + Math.sin(r * 229) * 6;
    const hammer = noise(u, v, 69, 71) * 28 + noise(u, v, 119, 119) * 8;
    const gold = 214 + hammer + ring - 30 * bell + Math.sin(tau * r * 6.25) * 4;
    return [gold, gold * 0.747, gold * 0.413];
  });
  return new THREE.MeshStandardMaterial({
    name: 'Turned bronze',
    map,
    metalness: 0.77,
    roughness: 0.32,
    bumpMap: map,
    bumpScale: 0.045,
  });
}
