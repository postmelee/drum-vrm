import * as THREE from 'three';

type Surface = 'bronze' | 'chrome' | 'lacquer' | 'coating' | 'resonant';
const surfaces = new WeakMap<THREE.MeshStandardMaterial, Surface>();

// Only the procedural builders opt in. Imported assets can use identical colors
// and material names without acquiring our maps.
export function markFinish(material: THREE.MeshStandardMaterial, role: Surface) {
  surfaces.set(material, role);
}

// Linear color and tangent-space data. The lathe's V axis runs from bell to
// edge, so the fine tool marks follow the bow even on a tilted cymbal.
function grain(width: number, height: number, pixel: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 4);
  }
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), width, height);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function makeGrain() {
  let seed = 388;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const grey = (v: number) => [v, v, v, 255];
  return {
    rings: grain(4, 1024, (_, y) => grey(218 + 23 * Math.sin(y * .59) + 12 * random())),
    grooves: grain(128, 1024, (_, y) => [126 + 4 * random(), 121 + 15 * Math.sin(y * .59) + 14 * random(), 255, 255]),
    coating: grain(256, 256, (x, y) => {
      const radius = Math.hypot(x - 127.5, y - 127.5) / 128;
      const edge = THREE.MathUtils.smoothstep(radius, .86, 1);
      return grey(224 + random() * 27 - edge * 58);
    }),
  };
}

// A fixed, prefiltered softbox rig. No external HDR asset, per-frame cube
// capture or global scene.environment affecting the performer's materials.
export function softboxMap(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(.125, .134, .178);
  const plane = new THREE.PlaneGeometry();
  const cards: THREE.MeshBasicMaterial[] = [];
  function panel(x: number, y: number, z: number, w: number, h: number, power: number, tint = 0xffffff) {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide });
    cards.push(material);
    const card = new THREE.Mesh(plane, material);
    card.scale.set(w, h, 1);
    card.position.set(x, y, z);
    card.lookAt(0, 0, 0);
    room.add(card);
  }
  panel(-3, 3, -3, 1.4, 5, 6, 0xffefd8);
  panel(3, 2, -3, 2.6, 1.2, 5);
  panel(-3, 1, 3, 1.5, 5, 5, 0xe4edff);
  panel(3, .6, 2, 1, 5, 4);
  panel(0, 4, .8, 4, 1, 4.2);
  panel(-1, -2, -4, 4, .6, 2);
  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromScene(room, .012, .1, 50, { size: 128 });
  } finally {
    generator.dispose();
    plane.dispose();
    cards.forEach(card => card.dispose());
  }
}

const finishes = {
  bronze:    { metalness: .92, roughness: .245, reflection: .85 },
  chrome:    { metalness: .94, roughness: .205, reflection: .95 },
  lacquer:   { metalness: .08, roughness: .26, reflection: .26 },
  coating:   { metalness: .02, roughness: .67, reflection: .16 },
  resonant:  { metalness: .04, roughness: .38, reflection: .24 },
};

/** Per scene. Detach the shared textures before the kit's recursive disposal. */
export class KitFinishes {
  private target?: THREE.WebGLRenderTarget;
  private maps?: ReturnType<typeof makeGrain>;
  private readonly originals = new Map<THREE.MeshStandardMaterial, {
    color: THREE.Color; metalness: number; roughness: number;
    envMapIntensity: number; normalScale: THREE.Vector2;
  }>();
  private level = 0;

  constructor(private readonly build = softboxMap) {}

  bind(renderer: THREE.WebGLRenderer, root: THREE.Object3D) {
    root.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        const role = surfaces.get(material);
        if (!role || this.originals.has(material)) continue;
        this.target ??= this.build(renderer);
        this.maps ??= makeGrain();
        this.originals.set(material, {
          color: material.color.clone(), metalness: material.metalness, roughness: material.roughness,
          envMapIntensity: material.envMapIntensity, normalScale: material.normalScale.clone(),
        });
        const finish = finishes[role];
        material.metalness = finish.metalness;
        material.roughness = finish.roughness;
        material.envMap = this.target.texture;
        material.envMapIntensity = finish.reflection * this.level;
        if (role === 'bronze') {
          material.color.multiplyScalar(1.32);
          material.map = this.maps.rings;
          material.normalMap = this.maps.grooves;
          material.normalScale.set(.4, .52);
        } else if (role === 'coating') material.map = this.maps.coating;
        material.needsUpdate = true;
      }
    });
  }

  setLevel(level: number) {
    this.level = level;
    for (const material of this.originals.keys()) {
      material.envMapIntensity = finishes[surfaces.get(material)!].reflection * level;
    }
  }

  detach() {
    for (const [material, original] of this.originals) {
      material.color.copy(original.color);
      material.normalScale.copy(original.normalScale);
      material.metalness = original.metalness;
      material.roughness = original.roughness;
      material.envMapIntensity = original.envMapIntensity;
      material.map = material.normalMap = material.envMap = null;
      material.needsUpdate = true;
    }
    this.originals.clear();
  }

  dispose() {
    this.detach();
    this.target?.dispose();
    if (this.maps) Object.values(this.maps).forEach(texture => texture.dispose());
  }
}
