import * as THREE from 'three';
import type { KitId } from './index';
import { screenPrint } from './glyphs';

const { smoothstep } = THREE.MathUtils;

// A cyclic grid across U keeps grain and metallic chips seamless at the join.
// Hash by location, never by animation time or the order of kit selections.
function grain() {
  let seed = 17187;
  const field = Float32Array.from(
    { length: 512 * 256 },
    () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5,
  );
  return (u: number, v: number, rings: number, rows: number) => {
    const x = u * rings,
      y = v * rows;
    const i = Math.floor(x),
      j = Math.floor(y);
    const l = ((i % rings) + rings) % rings,
      r = (l + 1) % rings;
    const y0 = (j & 255) * 512,
      y1 = ((j + 1) & 255) * 512;
    const a = smoothstep(x - i, 0, 1),
      b = smoothstep(y - j, 0, 1);
    return (
      (field[y0 + l] * (1 - a) + field[y0 + r] * a) * (1 - b) +
      (field[y1 + l] * (1 - a) + field[y1 + r] * a) * b
    );
  };
}

const noise = grain();
function hash(i: number, j: number) {
  const x = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  const y = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((y ^ (y >>> 16)) >>> 0) / 4294967296;
}

// Base colour in sRGB bytes. Roughness, metalness and opacity in [0,1].
// nx and ny are the tangent-space slopes under a smooth outer coating.
type Layer = [
  r: number,
  g: number,
  b: number,
  roughness: number,
  metal?: number,
  alpha?: number,
  nx?: number,
  ny?: number,
];

function surface(
  w: number,
  h: number,
  sample: (u: number, v: number, grit: number) => Layer,
  textured = false,
) {
  const color = new Uint8ClampedArray(w * h * 4);
  const finish = new Uint8ClampedArray(color.length);
  const normals = textured ? new Uint8ClampedArray(color.length) : null;
  for (let j = 0, i = 0; j < h; j++) {
    for (let k = 0; k < w; k++, i += 4) {
      const [r, g, b, rough, metal = 0, alpha = 1, nx = 0, ny = 0] = sample(
        (k + 0.5) / w,
        (j + 0.5) / h,
        hash(k, j) - 0.5,
      );
      color[i] = r;
      color[i + 1] = g;
      color[i + 2] = b;
      color[i + 3] = alpha * 255;
      finish[i] = finish[i + 3] = 255;
      finish[i + 1] = rough * 255;
      finish[i + 2] = metal * 255;
      if (normals) {
        const scale = 127.5 / Math.sqrt(1 + nx * nx + ny * ny);
        normals[i] = 127.5 + nx * scale;
        normals[i + 1] = 127.5 - ny * scale;
        normals[i + 2] = 127.5 + scale;
        normals[i + 3] = 255;
      }
    }
  }
  function map(bytes: Uint8ClampedArray, srgb = false) {
    const t = new THREE.DataTexture(new Uint8Array(bytes.buffer), w, h);
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  }
  // glTF expects G and B in the same texture. Match GLTFLoader's normal Y
  // convention for the lathed, tangent-free meshes in this kit.
  const packed = map(finish);
  return {
    map: map(color, true),
    roughnessMap: packed,
    metalnessMap: packed,
    normalMap: normals && map(normals),
    normalScale: new THREE.Vector2(1, -1),
  };
}

// Each sliver of Broken Glass gets its own specular direction and tint.
// Use the closest jittered centre, including neighbours across the joint.
function brokenGlass(u: number, v: number, grit: number): Layer {
  const columns = 416,
    x = u * columns,
    y = v * 104;
  let cell = 0,
    best = Infinity;
  for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
    for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
      const id = ((i + columns) % columns) + (j + 1) * columns;
      const dx = x - i - hash(id, 1),
        dy = y - j - hash(id, 2);
      const dist = dx * dx + dy * dy;
      if (dist < best) {
        best = dist;
        cell = id;
      }
    }
  }
  const silver = hash(cell, 3),
    hue = hash(cell, 4) - 0.5;
  const p = 78 + 170 * Math.sqrt(silver) + 52 * grit;
  return [
    p + 9 * hue,
    p - 2,
    p - 6 - 15 * hue,
    0.18 + 0.23 * hash(cell, 5),
    0.28 + 0.6 * silver,
    1,
    hash(cell, 6) - 0.5,
    hash(cell, 7) - 0.5,
  ];
}

function paint(id: KitId, u: number, v: number, grit: number): Layer {
  if (id === 'dw') return brokenGlass(u, v, grit);
  if (id === 'pearl') {
    // Transparent wall, denser orange at its machined bearing edges.
    const edge = smoothstep(Math.abs(v * 2 - 1), 0.91, 1);
    return [255 - 27 * edge, 105 - 40 * edge, 3, 0.135 + grit * 0.024, 0, 0.45 + 0.38 * edge];
  }
  if (id === 'yamaha') {
    // Solid Black. A very slight change of polish under the gloss.
    const polish = noise(u, v, 33, 12) + 0.3 * grit;
    return [12 + grit, 12 + grit, 15 + grit, 0.23 + 0.05 * polish];
  }

  const w = v + 0.07 * noise(u, v, 5, 3) + 0.03 * noise(u, v, 14, 6) + 0.009 * noise(u, v, 30, 15);
  const fine = noise(u, w, 83, 139);
  if (id === 'gretsch') {
    // Long growth rings with short pores in the open satin finish.
    const grain = w + 0.012 * noise(u, w, 5, 12);
    const ring = grain * 178 + 4 * noise(u, v, 4, 5);
    const latewood = ((1 + Math.cos(ring)) / 2) ** 7;
    const pore = smoothstep(fine + 0.12 * grit, 0.245, 0.5);
    const p =
      34 * noise(u, grain, 8, 28) + 18 * noise(u, grain, 20, 164) + 5 * grit - 16 * latewood - 17 * pore;
    return [
      178 + p,
      72 + p * 0.79,
      19 + p * 0.48,
      0.46 + 0.18 * pore - 0.04 * latewood,
      0,
      1,
      0.01 * grit,
      0.026 * fine - 0.032 * pore,
    ];
  }
  if (id === 'ludwig') {
    // Thin oyster strata over black. The graphite, smoky grey and ivory
    // sheets reflect at different angles under a single glossy wrap.
    const wave = w + 0.037 * noise(u, w, 34, 8) + 0.013 * noise(u, w, 69, 17);
    const silk = Math.sin(440 * wave + 7 * noise(u, wave, 29, 16));
    const field = noise(u, wave, 16, 23) + 0.44 * noise(u, wave, 65, 50) + 0.09 * silk;
    const foil = smoothstep(field, -0.19, 0.26);
    const white = smoothstep(field + 0.1 * fine, 0.09, 0.26);
    const p = 21 + 86 * foil + 91 * white + 42 * fine + 9 * grit;
    return [
      p,
      p + 1,
      p + 5 - 15 * white,
      0.37 - 0.13 * foil,
      0.08 + 0.23 * foil,
      1,
      0.045 * fine,
      0.092 * silk * foil,
    ];
  }
  const wave = w + 0.088 * noise(u, w, 13, 5) + 0.014 * noise(u, w, 28, 13);
  const layer = noise(u, wave, 12, 17) + 0.32 * noise(u, wave, 41, 55);
  const curl = Math.sin(188 * wave + 4 * noise(u, v, 7, 10));
  const blue = smoothstep(layer + 0.106 * curl, -0.56, 0.53);
  const glint = 16 * fine + 6 * grit;
  return [
    6 + 53 * blue ** 2 + glint,
    27 + 143 * blue + glint,
    57 + 163 * blue + glint,
    0.36 - 0.12 * blue,
    0.09 + 0.19 * blue,
    1,
    0.064 * fine,
    0.068 * curl,
  ];
}

export function wrapFinish(id: KitId) {
  const satin = id === 'gretsch',
    acrylic = id === 'pearl',
    plain = acrylic || id === 'yamaha';
  const w = plain ? 512 : 1280;
  return new THREE.MeshPhysicalMaterial({
    name: id + '/wrap',
    ...surface(w, w / 4, (u, v, grit) => paint(id, u, v, grit), !plain),
    vertexColors: true,
    roughness: 1,
    metalness: 1,
    clearcoat: satin ? 0.25 : id === 'yamaha' ? 0.56 : 0.9,
    clearcoatRoughness: satin ? 0.36 : plain ? 0.11 : 0.15,
    side: acrylic ? THREE.DoubleSide : THREE.FrontSide,
    transparent: acrylic,
    depthWrite: !acrylic,
  });
}

export const port = { x: -0.42, y: -0.39, radius: 0.216 };

// A pair of loose strike clusters. Scale the print of the stick tip in
// millimetres, so the floor tom does not inherit a scaled-up snare texture.
function strikeWear(size: number, radius: number, snare: boolean) {
  const marks = new Float32Array(size * size);
  const seed = Math.round(radius * 1000);
  for (let n = 0; n < (snare ? 210 : 84); n++) {
    const side = n % 2 ? 1 : -1;
    const angle = hash(n, seed) * Math.PI * 2;
    const distance = Math.pow(hash(n, seed + 1), 1.4) * 0.17;
    const x = size * (0.5 + 0.035 * side + distance * Math.cos(angle));
    const y = size * (0.5 - 0.018 * side + distance * Math.sin(angle));
    const r = ((2.2 + 3.8 * hash(n, seed + 2)) * size) / (2000 * radius);
    for (let j = Math.ceil(y - r); j < y + r; j++) {
      for (let i = Math.ceil(x - r); i < x + r; i++) {
        const d = ((j - y) ** 2 + (i - x) ** 2) / (r * r);
        if (d < 1) marks[j * size + i] += (1 - d) ** 2;
      }
    }
  }
  return (u: number, v: number) => Math.min(1, marks[Math.floor(v * size) * size + Math.floor(u * size)]);
}

function kickFront(kit: KitId, x: number, y: number, radius: number, shade: number): Layer {
  const r = Math.sqrt(x * x + y * y);
  if (kit === 'dw') {
    // Six half-inch vents at two, three, four and the opposite hours.
    const ax = Math.abs(x),
      ay = Math.abs(y);
    const d = Math.min(Math.hypot(ax - 0.86, ay), Math.hypot(ax - 0.86 * Math.sqrt(0.75), ay - 0.43));
    const vent = d - 0.00635 / radius;
    const p = 19 + 0.35 * shade + (Math.abs(vent) < 0.004 ? 37 : 0);
    return [p, p, p + 2, 0.275, 0, smoothstep(vent, -0.002, 0.002)];
  }
  if (kit === 'tama') {
    const p = 28 + 0.36 * shade;
    return [p, p + 1, p + 5, 0.35, 0, Math.hypot(x - port.x, y - port.y) < port.radius ? 0 : 1];
  }
  if (kit === 'pearl') return clearFilm(r, 0.14, shade, 0);
  const ring = kit === 'yamaha' && r > 0.84 ? (r < 0.849 ? 33 : 9) : 0;
  const p = 228 + shade - ring;
  return [p, p - 3, p - (kit === 'ludwig' ? 14 : 6), kit === 'yamaha' ? 0.36 : 0.54];
}

function clearFilm(r: number, opacity: number, shade: number, wear: number): Layer {
  const collar = smoothstep(r, 0.935, 0.985);
  const p = 197 + shade + 9 * wear;
  return [p, p + 2, p + 5, 0.22 + 0.18 * wear, 0, opacity + 0.083 * wear + 0.31 * collar];
}

// The small manufacturer's print belongs on the batter, above the strike
// area. Composite pigment over clear film in straight alpha for GLB export.
function batterPrint(id: KitId, map: THREE.DataTexture) {
  const { ink, path, arc, label } = screenPrint(map.image.width);
  if (id === 'tama') {
    const oval: number[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i * Math.PI) / 20;
      oval.push(384 + 65 * Math.cos(a), 63 + 20 * Math.sin(a));
    }
    path(3.9, ...oval);
    label('EVANS', 55, 99, 16, 4.2);
  } else if (id === 'dw') {
    arc(363, 49, 10, 8, 0, Math.PI * 2);
    path(8, 373, 29, 373, 49);
    path(8, 383, 40, 383, 55, 389, 59, 397, 53, 406, 59, 412, 55, 412, 40);
  } else if (id === 'yamaha') {
    path(
      3,
      349,
      59,
      345,
      42,
      357,
      48,
      363,
      38,
      372,
      44,
      384,
      34,
      396,
      44,
      405,
      38,
      411,
      48,
      423,
      42,
      419,
      59,
    );
    label('REMO', 57, 81, 17, 4);
    path(3, 351, 80, 417, 80);
  } else {
    const name = id.toUpperCase();
    label(name, 53, 17 * name.length, 18, 3.8);
    path(3, 346, 79, 422, 79);
  }
  const bytes = map.image.data!;
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i]) continue;
    const j = (i + ink.length) * 4,
      tint = ink[i] / 255;
    const alpha = tint + ((1 - tint) * bytes[j + 3]) / 255;
    for (let k = j; k < j + 3; k++) bytes[k] += Math.round(((32 - bytes[k]) * tint) / alpha);
    bytes[j + 3] = Math.round(alpha * 255);
  }
}

// Project the two pinned membrane surfaces into separate halves of the
// atlas. Preserve both faces and all original contact and response data.
export function coatHeads(mesh: THREE.Mesh, kit: KitId, kick: boolean, snare: boolean) {
  const p = mesh.geometry.getAttribute('position');
  const box = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute);
  const center = box.getCenter(new THREE.Vector3()),
    radius = (box.max.x - box.min.x) / 2;
  const clearBatter = !snare && (kit === 'tama' || kit === 'pearl' || kit === 'dw');
  const normal = mesh.geometry.getAttribute('normal');
  const uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const top = kick ? p.getZ(i) > center.z : p.getY(i) > center.y;
    // The inside of a coated film has neither the strike marks nor ink.
    if (!kick && top && !clearBatter && normal.getY(i) < 0) {
      uv.setXY(i, 0.8, 0.75);
      continue;
    }
    const dy = kick ? p.getY(i) - center.y : p.getZ(i) - center.z;
    uv.setXY(i, 0.5 + (p.getX(i) - center.x) / (2 * radius), (top ? 0.75 : 0.25) + dy / (4 * radius));
  }
  mesh.geometry.setAttribute('uv', uv);
  // The two films share a draw. Paint the opaque side before blending the
  // other side, preserving the original triangles and winding. For clear
  // toms the lower film goes first so the stick-side printing stays sharp.
  const index = mesh.geometry.index;
  const solidTop = !clearBatter || (kick && kit !== 'pearl');
  if (index) {
    const first: number[] = [],
      last: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      const layer = uv.getY(a) > 0.5 === solidTop ? first : last;
      layer.push(a, index.getX(i + 1), index.getX(i + 2));
    }
    index.set(first);
    index.set(last, first.length);
    index.needsUpdate = true;
  }
  const size = kick ? 512 : snare ? 384 : 320;
  const strikes = kick ? null : strikeWear(size, radius, snare);
  const maps = surface(size, size * 2, (u, v, grit) => {
    const x = u * 2 - 1,
      y = ((v * 2) % 1) * 2 - 1,
      top = v > 0.5;
    const r = Math.sqrt(x * x + y * y);
    const shade = 6 * grit - 47 * smoothstep(r, 0.895, 1);
    if (kick && top) return kickFront(kit, x, y, radius, shade);
    if (kick) {
      // Woven reinforcement with a polished centre under the beater.
      const patch = (r * radius) / 0.03175;
      if (patch < 1) {
        const felt = 1 - smoothstep(patch, 0.06, 0.73);
        const p = patch > 0.93 ? 88 : 42 + 41 * felt + 30 * grit + 8 * Math.sin(775 * x);
        return [p, p - 1, p - 3, 0.78 - 0.29 * felt];
      }
    }
    if (!kick && !top) return clearFilm(r, 0.16, shade, 0);

    const wear = strikes ? strikes(u, 2 * v - 1) : 0;
    const cloud = (1 - smoothstep(r, 0, 0.45)) * (0.16 + 0.24 * noise(u + radius, v, 27, 42));
    const scuff = Math.min(1, cloud + 0.72 * wear);
    // DW's single-ply film has an opaque coated perimeter.
    const coatedEdge = kit === 'dw' && r > (kick ? 0.865 : 0.815);
    if (clearBatter && !coatedEdge) return clearFilm(r, kit === 'pearl' ? 0.19 : 0.24, shade, scuff);
    const ring = kick && !coatedEdge && Math.abs(r - 0.852) < 0.006 ? 22 : 0;
    const p = 228 + shade + grit * 11 - scuff * 63 - ring;
    return [p, p - 3, p - (kit === 'ludwig' ? 12 : 6), 0.72 + grit * 0.12 - 0.29 * scuff];
  });
  if (!kick) batterPrint(kit, maps.map);
  const crystalSnare = snare && kit === 'pearl';
  const transparent = !crystalSnare && (!kick || clearBatter);
  mesh.castShadow = !transparent;
  mesh.receiveShadow = true;
  return new THREE.MeshStandardMaterial({
    name: kit + '/membranes',
    ...maps,
    metalness: 0,
    roughness: 1,
    transparent,
    // The coated snare top must occlude the far acrylic wall.
    depthWrite: solidTop,
    alphaTest: crystalSnare ? 0.185 : kick && kit === 'tama' ? 0.04 : 0,
  });
}
