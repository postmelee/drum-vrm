import * as THREE from 'three';
import { mesh, outline } from './craft';
import { surface } from './hardware';

// Body-local millimetres. Y is the bass side, the plane of the open
// strings is Z = 0 and the frame origin lies on the saddle centres.
export const front = -14;
export const back = front - 44.5;

function silhouette() {
  const path = outline(-174, 0, [
    [-163, 81, -133, 171, -42, 171],
    [31, 171, 63, 112, 130, 114],
    [176, 115, 216, 139, 257, 139],
    [283, 139, 296, 131, 296, 117],
    [296, 97, 249, 86, 249, 46],
    [249, 33, 253, 28, 264, 27],
    [265.5, 18, 265.5, -17, 264, -26],
    [190, -26, 189, -26, 184, -65],
    [183, -85, 202, -103, 192, -119],
    [172, -153, 119, -146, 82, -128],
    [42, -109, 18, -111, -21, -138],
    [-100, -194, -182, -184, -181, -72],
    [-181, -48, -178, -24, -174, 0],
  ]);
  return path.getSpacedPoints(204).slice(0, -1);
}

// Lift out the rear belly scallop and shave down the front forearm slope.
// An indexed rounded rim carries these cuts continuously onto the sides.
function carve(x: number, y: number, top: boolean) {
  if (top) {
    const reach = THREE.MathUtils.smoothstep(0.74 * y - 0.67 * x, 88, 180);
    // Leave a level seat for the metal vibrato plate at the tail.
    return -11 * reach * THREE.MathUtils.smoothstep(y, 49, 99);
  }
  const d = ((x - 105) / 147) ** 2 + ((y - 161) / 109) ** 2;
  return 17 * (1 - THREE.MathUtils.smoothstep(d, 0, 1));
}

function carvedBlank(edge: THREE.Vector2[]) {
  const position: number[] = [],
    normal: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const N = edge.length;
  const normals = edge.map((_, i) => {
    const d = edge[(i + 1) % N]
      .clone()
      .sub(edge[(i + N - 1) % N])
      .normalize();
    return new THREE.Vector2(-d.y, d.x);
  });
  const inset = edge.map(
    p => 1.1 + 10.8 * THREE.MathUtils.smoothstep(Math.max(Math.abs(p.y) - 32, 198 - p.x), 0, 48),
  );
  function vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, top: boolean) {
    const dz = carve(x, y, top);
    const dx = (carve(x + 0.1, y, top) - dz) * 10;
    const dy = (carve(x, y + 0.1, top) - dz) * 10;
    const n = new THREE.Vector3(nx - nz * dx, ny - nz * dy, nz).normalize();
    const i = position.length / 3;
    position.push(x * 0.001, y * 0.001, (z + dz) * 0.001);
    normal.push(n.x, n.y, n.z);
    uv.push((x + 188) / 492, (y + 180) / 360);
    return i;
  }
  const rounds = 6;
  for (let row = 0; row <= rounds * 2 + 1; row++) {
    const top = row <= rounds;
    const angle = ((top ? rounds - row : row - rounds - 1) * Math.PI) / (2 * rounds);
    const cosine = Math.cos(angle),
      sine = Math.sin(angle);
    edge.forEach((p, i) => {
      const n = normals[i],
        radius = inset[i];
      const q = p.clone().addScaledVector(n, -radius * (1 - cosine));
      const z = top ? front - radius * (1 - sine) : back + radius * (1 - sine);
      const j = vertex(q.x, q.y, z, n.x * cosine, n.y * cosine, top ? sine : -sine, top);
      if (row === 0) return;
      const k = row * N + ((i + 1) % N);
      indices.push(j - N, k - N, j, k - N, k, j);
    });
  }

  // Recursively bisect long edges, sharing each midpoint. A simple cap
  // triangle can otherwise bridge the whole concavity of the belly cut.
  const cap = edge.map((p, i) => p.clone().addScaledVector(normals[i], -inset[i]));
  const midpoints = new Map<string, number>();
  const reverse = (2 * rounds + 1) * N;
  function refine(a: number, b: number, c: number) {
    const ab = cap[a].distanceToSquared(cap[b]),
      bc = cap[b].distanceToSquared(cap[c]),
      ca = cap[c].distanceToSquared(cap[a]);
    if (Math.max(ab, bc, ca) <= 20 ** 2) {
      const index = (v: number, rear: boolean) =>
        v < N ? v + (rear ? reverse : 0) : reverse + N + 2 * (v - N) + Number(rear);
      indices.push(
        index(a, false),
        index(b, false),
        index(c, false),
        index(a, true),
        index(c, true),
        index(b, true),
      );
      return;
    }
    if (bc > ab && bc >= ca) [a, b, c] = [b, c, a];
    else if (ca > ab && ca > bc) [a, b, c] = [c, a, b];
    const key = Math.min(a, b) + '/' + Math.max(a, b);
    let m = midpoints.get(key);
    if (m === undefined) {
      const p = cap[a].clone().lerp(cap[b], 0.5);
      m = cap.push(p) - 1;
      midpoints.set(key, m);
      vertex(p.x, p.y, front, 0, 0, 1, true);
      vertex(p.x, p.y, back, 0, 0, -1, false);
    }
    refine(a, m, c);
    refine(m, b, c);
  }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(cap, [])) refine(a, b, c);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  return g;
}

function hash(x: number, y: number) {
  let n = Math.imul(x, 1779033703) ^ Math.imul(y, 1013904223);
  n = Math.imul(n ^ (n >>> 17), 0x7feb352d);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
}
function noise(x: number, y: number) {
  const a = Math.floor(x),
    b = Math.floor(y);
  const dx = THREE.MathUtils.smoothstep(x - a, 0, 1),
    dy = THREE.MathUtils.smoothstep(y - b, 0, 1);
  const lerp = THREE.MathUtils.lerp;
  return lerp(lerp(hash(a, b), hash(a + 1, b), dx), lerp(hash(a, b + 1), hash(a + 1, b + 1), dx), dy);
}

// Distance to the hand-shaped edge, sampled on a 4 mm grid. The two
// offset waists and both horns get their own dark border.
function edgeDistance(edge: THREE.Vector2[]) {
  const width = 124,
    height = 91,
    distances = new Float32Array(width * height);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      let d = Infinity;
      for (const p of edge) d = Math.min(d, (i * 4 - 188 - p.x) ** 2 + (j * 4 - 180 - p.y) ** 2);
      distances[j * width + i] = Math.sqrt(d);
    }
  return (u: number, v: number) => {
    const x = u * (width - 1),
      y = v * (height - 1);
    const i = Math.floor(x),
      j = Math.floor(y),
      k = j * width + i;
    const lerp = THREE.MathUtils.lerp;
    return lerp(
      lerp(distances[k], distances[k + 1], x - i),
      lerp(distances[k + width], distances[k + width + 1], x - i),
      y - j,
    );
  };
}

export function sunburst(root: THREE.Group) {
  const edge = silhouette(),
    distance = edgeDistance(edge);
  const amber = new THREE.Color(0xdb943d),
    red = new THREE.Color(0x871912),
    black = new THREE.Color(0x130b0d);
  const map = surface(768, 512, (u, v, c) => {
    const d = distance(u, v) + 7 * noise(u * 6, v * 5) - 3;
    const wave = v * 210 + 2.4 * noise(4 * u, 7 * v) + 0.4 * noise(u * 9, v * 21);
    const rings = noise(u * 4, wave) + 0.49 * noise(u * 13, v * 336);
    c.copy(black).lerp(red, THREE.MathUtils.smoothstep(d, 18, 49));
    c.lerp(amber, THREE.MathUtils.smoothstep(d, 41, 86));
    c.multiplyScalar(1 + 0.22 * (rings - 0.7) + 0.29 * (noise(5 * u, v * 25) - 0.5));
  });
  mesh(
    root,
    'Jazzmaster · Three-color sunburst',
    carvedBlank(edge),
    new THREE.MeshPhysicalMaterial({
      map,
      roughness: 0.26,
      clearcoat: 0.6,
      clearcoatRoughness: 0.24,
    }),
  );
}

export function tortoise(root: THREE.Group, shape: THREE.Shape) {
  const g = new THREE.ShapeGeometry(shape, 11);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++)
    g.getAttribute('uv').setXY(i, (p.getX(i) + 100) / 360, (p.getY(i) + 160) / 280);
  g.translate(0, 0, front + 2.5).scale(0.001, 0.001, 0.001);
  const base = new THREE.Color(0x260f12),
    resin = new THREE.Color(0x712119),
    ochre = new THREE.Color(0xbf5b23),
    chips = new THREE.Color(0xf1c17b);
  const map = surface(640, 512, (u, v, c) => {
    const x = u * 37 + 1.8 * noise(u * 15, v * 12) + 0.27 * noise(u * 84, v * 60);
    const y = v * 32 + 1.6 * noise(v * 17, u * 18) + 0.3 * noise(v * 68, u * 89);
    const cloud = 0.54 * noise(x, y) + 0.29 * noise(x * 2.3, y * 2.9) + 0.17 * noise(7 * x, 8 * y);
    c.copy(base).lerp(resin, THREE.MathUtils.smoothstep(cloud, 0.32, 0.65));
    c.lerp(ochre, THREE.MathUtils.smoothstep(cloud, 0.62, 0.78));
    c.lerp(chips, THREE.MathUtils.smoothstep(cloud, 0.73, 0.87));
    c.multiplyScalar(0.55 + 0.5 * noise(u * 10, v * 7));
  });
  mesh(
    root,
    'Jazzmaster · Mottled tortoiseshell',
    g,
    new THREE.MeshStandardMaterial({ map, roughness: 0.32 }),
  );
}
