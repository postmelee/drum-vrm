import * as THREE from 'three';
import { KitFinishes } from './kit-finishes';
import type { KitGeometry } from './types';

export const SPACE_PRESETS = ['clean', 'studio', 'concert', 'cinematic'] as const;
export type SpacePreset = typeof SPACE_PRESETS[number];
export const STUDIO_SKY_INTENSITY = 1.25;
export const CLEAN_SKY_INTENSITY = 2.2;

// A Three shadow pass renders every visible group of a casting mesh. Reject
// mixed groups too, so a transparent card or an MToon outline cannot stamp
// an opaque silhouette over skin. Depth materials retain alpha-tested cutouts.
function casts(material: THREE.Material): boolean {
  if (!material.visible || material.transparent || material.opacity < 1) return false;
  const toon = material as THREE.Material & { isMToonMaterial?: boolean; isOutline?: boolean };
  return (toon.isMToonMaterial === true && !toon.isOutline) ||
    material instanceof THREE.MeshPhongMaterial || material instanceof THREE.MeshLambertMaterial ||
    material instanceof THREE.MeshStandardMaterial;
}

/** All looks reuse the same light types so kit and avatar shaders stay warm. */
export class StudioLights {
  readonly finishes = new KitFinishes();
  private readonly sky = new THREE.HemisphereLight(0xffffff, 0x8c929a);
  private readonly key = new THREE.DirectionalLight();
  private readonly fill = new THREE.DirectionalLight();
  private level = 1;
  private space: SpacePreset = 'clean';
  private performer?: THREE.Group;
  private readonly skins: THREE.SkinnedMesh[] = [];

  constructor(scene: THREE.Scene) {
    scene.add(this.sky, this.key, this.fill);
    // Fixed, seated bounds in the key's projection. Orbiting the camera does
    // not move the texel grid. Three allocates the PCF map on first use.
    const shadow = this.key.shadow;
    Object.assign(shadow.camera, { left: -1.18, right: 1.18, bottom: -.46, top: 1.90, near: 2, far: 7 });
    shadow.camera.updateProjectionMatrix();
    this.setExportMode(false);
    shadow.intensity = .42;
    shadow.normalBias = .0025;
    shadow.bias = -.00015;
    shadow.autoUpdate = false;
    this.setSpace('clean');
  }

  // Reserve full resolution for encoding. Keep the filter footprint in
  // world units unchanged across the two texel densities.
  setExportMode(enabled: boolean): void {
    const size = enabled ? 1024 : 768;
    const shadow = this.key.shadow;
    shadow.mapSize.set(size, size);
    shadow.radius = 2.3 * size / 1024;
  }

  setSpace(space: SpacePreset): void {
    this.space = space;
    const studio = space !== 'clean';
    this.sky.groundColor.set(studio ? 0xb1a7ac : 0x8c929a);
    this.key.color.set(studio ? 0xfff6ec : 0xffffff);
    this.fill.color.set(studio ? 0xc5daff : 0xffffff);
    if (studio) {
      this.key.position.set(3.2, 2.6, 2.4);
      this.fill.position.set(-2, 1.4, -2);
    } else {
      this.key.position.set(-3, 5, 4);
      this.fill.position.set(4, 2, -2);
    }
    if (space === 'concert') {
      this.key.color.set(0xffc6a1);
      this.fill.color.set(0x709aff);
      this.key.position.set(3, 2.9, 2);
      this.fill.position.set(-2, 1.1, -3);
    } else if (space === 'cinematic') {
      this.key.color.set(0xffdfb8);
      this.fill.color.set(0xa3dfed);
      this.key.position.set(-3.4, 2, 1.9);
      this.fill.position.set(2, 1.8, -2.6);
    }
    this.setLighting(this.level);
  }

  setLighting(level: number): void {
    this.level = Number.isFinite(level) ? THREE.MathUtils.clamp(level, 0, 1.5) : 1;
    const studio = this.space !== 'clean';
    this.sky.intensity = this.level * (studio ? STUDIO_SKY_INTENSITY : CLEAN_SKY_INTENSITY);
    const [key, fill, reflection] = {
      clean: [3, 1.5, 0], studio: [1.85, 1.15, 1],
      concert: [2.15, 2.8, 1.1], cinematic: [1.75, .85, .74],
    }[this.space];
    this.key.intensity = this.level * key;
    this.fill.intensity = this.level * fill;
    this.finishes.setLevel(this.level * reflection);
  }

  /** Reuse depth on stationary frames. Recheck the small set of skin meshes
   * for live FBX material switches and first-person layer changes. */
  prepareShadows(map: { enabled: boolean }, root: THREE.Group, camera: THREE.Camera, poseChanged: boolean): void {
    const performer = this.space !== 'clean' && this.level > 0 && root.visible ? root : undefined;
    let dirty = poseChanged;
    if (performer !== this.performer) {
      for (const skin of this.skins) skin.castShadow = skin.receiveShadow = false;
      this.skins.length = 0;
      this.performer = performer;
      performer?.traverse(node => {
        if (node instanceof THREE.SkinnedMesh) this.skins.push(node);
      });
      dirty = true;
    }
    let enabled = false;
    for (const skin of this.skins) {
      const material = skin.material;
      const active = skin.visible && skin.layers.test(camera.layers) &&
        (Array.isArray(material) ? material.length > 0 && material.every(casts) : casts(material));
      if (skin.castShadow !== active) dirty = true;
      skin.castShadow = skin.receiveShadow = active;
      enabled ||= active;
    }
    map.enabled = this.key.castShadow = enabled;
    this.key.shadow.needsUpdate = enabled && (dirty || !this.key.shadow.map);
  }

  dispose(): void {
    this.skins.length = 0;
    this.performer = undefined;
    this.finishes.dispose();
    this.key.dispose();
  }
}

// In display coordinates. The plane's +V edge faces -Z.
const WIDTH = 2.74, DEPTH = 2.27, X = -.08, Z = .48;
const W = 768, H = 640;

/** A woven border and deterministic grain, without an image dependency. */
function weave(pixels: Uint8Array): void {
  let seed = 98;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = Math.min(x, W - 1 - x), dy = Math.min(y, H - 1 - y);
    const edge = Math.min(dx, dy), along = Math.max(dx, dy);
    const diamond = along > 31 && Math.abs(edge - 28) + Math.abs(along % 12 - 6) <= 4;
    const color = diamond || edge >= 13 && edge <= 15 || edge === 36 ? 0xb99568
      : edge === 20 || edge === 41 ? 0x817a63 : edge < 5 ? 0x1a3035 : 0x364a51;
    seed = Math.imul(seed, 1664525) + 1013904223;
    const grain = (seed >>> 28) - 7;
    const i = (y * W + x) * 4;
    pixels[i] = (color >> 16) + grain;
    pixels[i + 1] = ((color >> 8) & 255) + grain;
    pixels[i + 2] = (color & 255) + grain;
    pixels[i + 3] = 255;
  }
}

/** Bake soft contact darkening from the accepted equipment, outside the frame loop.
 * The legacy kit's X axis is mirrored in the display, just like its hardware. */
function groundKit(pixels: Uint8Array, kit: KitGeometry): void {
  function shade(x: number, z: number, rx: number, rz: number, strength: number): void {
    const u = (.5 + (-x - X) / WIDTH) * W, v = (.5 - (z - Z) / DEPTH) * H;
    const a = rx * W / WIDTH, b = rz * H / DEPTH;
    for (let j = Math.max(0, Math.ceil(v - b)); j <= Math.min(H - 1, v + b); j++) {
      for (let i = Math.max(0, Math.ceil(u - a)); i <= Math.min(W - 1, u + a); i++) {
        const falloff = Math.max(0, 1 - ((i - u) / a) ** 2 - ((j - v) / b) ** 2);
        const light = 1 - strength * falloff ** 2;
        const offset = (j * W + i) * 4;
        for (let k = 0; k < 3; k++) pixels[offset + k] *= light;
      }
    }
  }
  for (const { center: [x,y,z], halfExtents: [w,h,d] } of kit.bodies) {
    const spread = .12 + y * .24;
    shade(x + y * .1, z - y * .07, w + spread, d + spread, .52 / (1 + 2 * y));
    if (y - h < .05) shade(x, z, w, d * 1.55, .65);
  }
  for (const { kind, center: [x,,z] } of kit.pedals) {
    if (kind === 'base') shade(x, z, .17, .24, .55);
  }
  for (const { start, end, radius } of kit.supports) {
    // Project just the low sections of the legs towards the cool side of the rug.
    if (Math.min(start[1], end[1]) > .23) continue;
    const steps = Math.ceil(Math.hypot(start[0] - end[0], start[2] - end[2]) / .012);
    for (let i = 0; i < steps; i++) {
      const y = THREE.MathUtils.lerp(start[1], end[1], i / steps);
      if (y > .23) continue;
      const x = THREE.MathUtils.lerp(start[0], end[0], i / steps) + .48 * y;
      const z = THREE.MathUtils.lerp(start[2], end[2], i / steps) - .34 * y;
      const penumbra = radius + .01 + .18 * y;
      shade(x, z, penumbra, penumbra, .18 * (1 - y / .23));
    }
    for (const [x,y,z] of [start, end]) {
      if (y <= radius + .008) shade(x, z, .057, .05, .5);
    }
  }
}

/** Fade into the selected background without fogging the performer or the kit. */
function createFloor() {
  const geometry = new THREE.PlaneGeometry(16, 16, 40, 40);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const r = Math.hypot(x, y);
    const pool = 1 - THREE.MathUtils.smoothstep(r, 1, 3.8);
    const warm = Math.exp(-.56 * ((x - 1) ** 2 + (y - 1.6) ** 2));
    colors.set([.46 + pool * .54 + warm, .46 + pool * .54 + .28 * warm, .56 + pool * .44,
      1 - THREE.MathUtils.smoothstep(r, 1.7, 7.5)], i * 4);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const floor = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0x2a364d, vertexColors: true, roughness: 1, transparent: true, depthWrite: false,
  }));
  floor.position.y = -.007;
  floor.renderOrder = -1;
  return floor;
}

/** Created on first use. All GPU resources belong to the scene's disposeModel pass. */
export class StudioFloor extends THREE.Group {
  private readonly pixels = new Uint8Array(W * H * 4);
  private readonly texture = new THREE.DataTexture(this.pixels, W, H);
  private readonly floor = createFloor();
  private previous?: KitGeometry | null;

  constructor() {
    super();
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.anisotropy = 4;
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, DEPTH),
      new THREE.MeshStandardMaterial({ map: this.texture, roughness: 1 }));
    rug.rotation.x = this.floor.rotation.x = -Math.PI / 2;
    rug.position.y = -.002;
    this.position.set(X, 0, Z);
    this.add(this.floor, rug);
  }

  setBackground(color: THREE.Color): void {
    this.floor.material.color.setHex(0x2a364d).lerp(color, .18);
  }

  update(kit: KitGeometry | null): void {
    if (!this.visible || kit === this.previous) return;
    weave(this.pixels);
    if (kit) groundKit(this.pixels, kit);
    this.texture.needsUpdate = true;
    this.previous = kit;
  }
}
