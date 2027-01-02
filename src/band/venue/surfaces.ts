import * as THREE from 'three';
import { grain, rgbMap, stageY, type Point } from './shapes';

// The varnish is worn along the grain. The scratches catch the
// raking back light from either side.
function timber() {
  const random = grain(207);
  const width = 1024,
    height = 512,
    pitch = 64;
  const planks = Array.from({ length: height / pitch }, () => ({
    seam: Math.floor(random() * width),
    variation: random() * 12,
    phase: random() * 16,
  }));
  const scratches = new Float32Array(width * height);
  for (let n = 0; n < 3600; n++) {
    const start = random() * width,
      row = random() * height;
    const angle = (random() - 0.5) * (n < 100 ? 1.9 : 0.21);
    const size = 4 + random() ** 2 * 130,
      value = n < 100 ? 23 : 10;
    for (let j = 0; j < size; j++) {
      const i = (Math.floor(row + angle * j + height) % height) * width + (Math.floor(start + j) % width);
      scratches[i] += value * Math.sin((Math.PI * j) / size);
    }
  }
  const map = rgbMap(width, height, (x, y) => {
    const board = planks[Math.floor(y / pitch)];
    const edge = Math.min(y % pitch, pitch - 1 - (y % pitch)),
      seam = Math.abs(x - board.seam);
    const u = (x * 2 * Math.PI) / width,
      wave = Math.cos(3 * u + board.phase);
    const figure = Math.sin(y * 1.3 + wave + 0.25 * Math.sin(y * 0.4 - u));
    const grain = Math.cos(2 * y + 3 * Math.sin(u) + 0.6 * wave);
    const rivet = (seam - 8) ** 2 + (edge - 9) ** 2 < 4;
    const value =
      edge < 1 || seam < 1 || rivet
        ? 13
        : (edge === 1 ? 55 : 39 + board.variation) +
          3 * figure +
          2.5 * grain +
          10 * random() +
          scratches[y * width + x];
    return [value * 1.15, value, value * 0.93];
  });
  map.repeat.set(3, 4);
  return new THREE.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.013,
    color: 0xddd4d0,
    roughness: 0.61,
    metalness: 0.06,
  });
}

function deck(root: THREE.Group, material: THREE.Material, name: string, center: Point, size: [number, number]) {
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
  plane.name = name;
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(...center);
  plane.receiveShadow = true;
  root.add(plane);
}

export function decking(root: THREE.Group) {
  deck(root, timber(), 'Lacquered timber', [0, stageY, 0.55], [11.6, 7.3]);
  // Woven charcoal rug with two faded borders on the drum platform.
  const random = grain(372);
  const rug = rgbMap(768, 640, (x, y) => {
    const edge = Math.min(x, 767 - x, y, 639 - y);
    const trim = edge < 7 || (edge > 12 && edge < 17) || (edge > 27 && edge < 30);
    const weave = 8 * random() + ((x + y) % 3 === 1 ? 5 : -2);
    return trim ? [106 + weave, 79 + weave, 66 + weave] : [31 + weave, 34 + weave, 38 + weave];
  });
  deck(root, new THREE.MeshStandardMaterial({ map: rug, roughness: 0.96 }), 'Drum rug', [0, 0, 0.3], [2.82, 2.32]);
}

// Gathered velvet. Narrow folds continue through the larger, slightly
// twisted gathers. Incoming wall washes are baked into vertex colors.
export function curtain(root: THREE.Group) {
  const geometry = new THREE.PlaneGeometry(12.2, 4.45, 480, 32);
  const pos = geometry.attributes.position;
  const fabric = new Float32Array(3 * pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i) + 1.88;
    const w = x + 0.021 * Math.cos(3 * x - y) + 0.036 * Math.sin(5 * x + 0.4 * y);
    const small = Math.sin(37 * w + Math.sin(9 * x + 0.8 * y));
    const fold = Math.sin(13 * w + 0.14 * y + 0.52 * Math.sin(4 * w));
    pos.setXYZ(i, x, y, -2.12 + 0.095 * fold + 0.022 * small + 0.08 * Math.sin(x * 4.2 + y * 0.46));
    const depth = 0.08 + 0.92 * (0.5 + 0.5 * fold) ** 1.28;
    const wash = Math.exp(-0.9 * (Math.abs(x) - 2.85) ** 2 - 0.46 * (y - 0.1) ** 2);
    const blue = Math.exp(-0.25 * x * x - 0.29 * (y - 1.5) ** 2);
    const paint = new THREE.Color(0x211c27)
      .add(new THREE.Color(0x215777).multiplyScalar(blue))
      .add(new THREE.Color(0x9e4823).multiplyScalar(wash))
      .multiplyScalar(depth * (1 + 0.2 * small));
    paint.toArray(fabric, 3 * i);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(fabric, 3));
  geometry.computeVertexNormals();
  const random = grain(73);
  const threads = rgbMap(256, 256, (x, y) => {
    const shine = 218 + 19 * random() + 10 * Math.sin(x * 2.4) + 6 * Math.cos(y * 2);
    return [shine, shine, shine];
  });
  threads.repeat.set(12, 4);
  const cloth = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, map: threads, roughness: 1 }),
  );
  cloth.name = 'Gathered house curtain';
  root.add(cloth);
}

// A compact high-dynamic-range light card map gives chrome, shells and
// lacquer their practical reflections. No room capture or texture download.
export function reflectionCards() {
  const width = 256,
    height = 128;
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = x / width,
        v = y / height;
      const sky = new THREE.Color(v < 0.5 ? 0x231a15 : 0x141d2d);
      if ((x % 32 < 3 && v > 0.35 && v < 0.69) || (v > 0.68 && v < 0.7 && u < 0.51)) {
        sky.set(u < 0.48 ? 0xffb77a : 0x7bc3ff).multiplyScalar(v > 0.5 ? 2.1 : 0.36);
      }
      if (v > 0.71 && v < 0.85 && u > 0.6 && u < 0.8) sky.setRGB(1.45, 1.36, 1.28);
      const i = 4 * (y * width + x);
      sky.toArray(data, i);
      data[i + 3] = 1;
    }
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.needsUpdate = true;
  return map;
}
