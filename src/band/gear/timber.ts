import * as T from 'three';
import { surface } from './hardware';

export type BoardFinish = 'rosewood' | 'maple-gloss' | 'rosewood-gloss';

// Relative roughnesses for raw pores, sealed maple and conversion-varnished
// bass boards. Lighting and tone mapping stay common to all three.
export function boardFinish(finish: BoardFinish) {
  const bare = finish === 'rosewood',
    maple = finish === 'maple-gloss';
  const w = 1024,
    h = 192;
  const relief = new Uint8Array(w * h * 4);
  const map = surface(w, h, (u, v, c) => {
    const wave = v * 93 + Math.sin(7 * u + v * 5) + 0.42 * Math.sin(23 * u + v * 30);
    const fibre = Math.sin(wave * 5.7 + 0.4 * Math.sin(89 * u));
    const streak = Math.sin(wave * 1.57) + 0.63 * Math.sin(wave * 4) + 0.59 * Math.cos(wave * 2.8);
    const pores = Math.pow(fibre * Math.cos(u * 108 + wave * 0.83), 6);
    const grain =
      0.65 * Math.sin(2.42 * wave + 0.37 * Math.cos(17 * u + 40 * v)) + 0.35 * Math.sin(27 * wave + u * 19);
    const value = maple
      ? 1 + 0.055 * streak + 0.053 * grain - 0.05 * pores
      : 1 + 0.165 * streak + 0.12 * grain - 0.51 * pores;
    c.setHex(maple ? 0xe0a658 : bare ? 0x36211c : 0x854328).multiplyScalar(value);
    const n = (((v * h) | 0) * w + ((u * w) | 0)) * 4;
    relief[n] = Math.round(210 - 135 * pores + 24 * grain);
    relief[n + 1] = Math.round(218 + 28 * pores - 8 * grain);
    relief[n + 2] = relief[n + 3] = 255;
  });
  const detail = new T.DataTexture(relief, w, h);
  detail.generateMipmaps = true;
  detail.magFilter = T.LinearFilter;
  detail.minFilter = T.LinearMipmapLinearFilter;
  detail.anisotropy = 4;
  detail.needsUpdate = true;
  const material = new T.MeshPhysicalMaterial({
    // G and B share one packed texture for glTF. Wood is dielectric.
    map,
    metalness: 0,
    metalnessMap: detail,
    roughnessMap: detail,
    roughness: bare ? 0.81 : maple ? 0.29 : 0.37,
    bumpMap: detail,
    bumpScale: bare ? 0.000096 : 0.000008,
    clearcoat: bare ? 0 : maple ? 0.89 : 0.75,
    clearcoatRoughness: maple ? 0.135 : 0.2,
    specularIntensity: bare ? 0.55 : 0.96,
  });
  material.name = finish;
  return material;
}

export function neckFinish(bass: boolean) {
  const material = new T.MeshPhysicalMaterial({
    color: bass ? 0x100e11 : 0xffffff,
    roughness: bass ? 0.21 : 0.29,
    clearcoat: 0.83,
    clearcoatRoughness: 0.17,
  });
  material.name = bass ? 'Jetglo' : 'Honey maple';
  if (!bass) {
    material.map = surface(768, 288, (u, v, c) => {
      const grain = v * 181 + Math.sin(6 * u + v * 12) * 1.07 + 0.19 * Math.sin(57 * v + 15 * u);
      const vein = 0.057 * Math.sin(161 * grain + Math.sin(u * 37));
      const streak = 0.049 * Math.sin(grain * 2.7) + 0.027 * Math.sin(grain * 7.4 + u * 14) + vein;
      const ray = 0.074 * Math.cos(45 * u + 5 * Math.sin(v * 8) + v * 12) * Math.sin(31 * u + v * 17);
      c.setHex(0xc8974c).multiplyScalar(1 + streak + ray + 0.09 * Math.cos(52 * v + u * 6));
    });
    material.map.wrapS = material.map.wrapT = T.RepeatWrapping;
  }
  return material;
}

// Keep the grain continuous through the nut even when the head curves.
export function grainUV(g: T.BufferGeometry, dx = 0) {
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++)
    uv.setXY(i, (p.getX(i) + dx) * 2.4 + 0.361, 0.56 + p.getY(i) * 7.8 + p.getZ(i) * 1.7);
  return g;
}
