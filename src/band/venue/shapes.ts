import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Point = [number, number, number];
export const v = (p: Point) => new THREE.Vector3(...p);
export const stageY = -0.24;

// Conservative cable obstacle. Includes the metal corner lips, front
// grips and five millimetres above the top of the woven rug.
export const drumPlatform = { halfWidth: 1.43, front: 1.5, back: -0.88, top: 0.005 } as const;

// Batch the unmoving steelwork into a few shadow/depth passes per finish.
// Tinting the vertices keeps dissimilar objects in the same material.
export class Batch {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(shape: THREE.BufferGeometry, center: Point, color: number, rotation?: THREE.Quaternion) {
    const geometry = shape.index ? shape.toNonIndexed() : shape;
    if (geometry !== shape) shape.dispose();
    if (rotation) geometry.applyQuaternion(rotation);
    geometry.translate(...center);
    const c = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(geometry);
  }

  box(center: Point, size: Point, color: number, rotation?: Point) {
    this.add(
      new THREE.BoxGeometry(...size),
      center,
      color,
      rotation && new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
    );
  }

  rod(a: Point, b: Point, radius: number, color: number, sides = 6, endRadius = radius) {
    const axis = v(b).sub(v(a));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
    this.add(
      new THREE.CylinderGeometry(endRadius, radius, axis.length(), sides),
      axis.multiplyScalar(0.5).add(v(a)).toArray(),
      color,
      q,
    );
  }

  place(local: Batch, centre: Point, yaw: number) {
    for (const part of local.parts) this.parts.push(part.rotateY(yaw).translate(...centre));
    local.parts.length = 0;
  }

  finish(root: THREE.Group, name: string, material: THREE.Material, shadow = false) {
    const merged = mergeGeometries(this.parts);
    this.parts.forEach(g => g.dispose());
    this.parts.length = 0;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = shadow;
    root.add(mesh);
    return mesh;
  }
}

export function grain(seed: number) {
  return () => {
    seed = Math.imul(1664525, seed) + 1013904223;
    return (seed >>> 0) / 4294967296;
  };
}

export function rgbMap(w: number, h: number, paint: (x: number, y: number) => Point) {
  const bytes = new Uint8ClampedArray(w * h * 4);
  let j = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y);
      bytes[j++] = r;
      bytes[j++] = g;
      bytes[j++] = b;
      bytes[j++] = 255;
    }
  const map = new THREE.DataTexture(new Uint8Array(bytes.buffer), w, h);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}
