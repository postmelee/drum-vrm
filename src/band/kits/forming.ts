import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { KitId } from './index';

export type Punch = [number, number];
type Finish = 'chrome' | 'enamel' | 'wrap';

export const steel = 0xe2e4e8,
  shadow = 0x65606a,
  black = 0x181821,
  brass = 0xe8b765;

/** All tooling is specified in millimetres. Each lug's local Z points
 * outwards, local X is tangent and Y is the shell axis. */
export class Form {
  private readonly parts: Record<Finish, THREE.BufferGeometry[]> = { chrome: [], enamel: [], wrap: [] };
  angle = 0;
  // Reduced standoff for the two rack fittings nearest the midline in
  // the five-lug pattern. The head, wall and profile stay unchanged.
  shallow = 0;

  add(g: THREE.BufferGeometry, tint: number = steel, finish: Finish = 'chrome') {
    const n = g.getAttribute('position').count;
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    const color = new THREE.Color(tint),
      attr = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    for (let i = 0; i < n; i++) attr.setXYZ(i, color.r, color.g, color.b);
    g.setAttribute('color', attr);
    if (finish !== 'wrap') g.deleteAttribute('uv');
    if (this.shallow) g.scale(1, 1, 0.78).translate(0, 0, this.shallow * 0.22);
    this.parts[finish].push(g.rotateY(this.angle));
    return g;
  }

  pad(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    radius = 0,
    tint = steel,
    finish: Finish = 'chrome',
  ) {
    const shape = radius ? new RoundedBoxGeometry(w, h, d, 1, radius) : new THREE.BoxGeometry(w, h, d);
    this.add(shape.translate(x, y, z), tint, finish);
  }

  post(y: number, z: number, r: number, h: number, tint = steel, sides = 10) {
    this.add(new THREE.CylinderGeometry(r, r, h, sides).translate(0, y, z), tint);
  }

  face(
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
    tint = steel,
    sides = 16,
    finish: Finish = 'chrome',
  ) {
    this.add(
      new THREE.CylinderGeometry(r, r, d, sides).rotateX(Math.PI / 2).translate(x, y, z),
      tint,
      finish,
    );
  }

  // A turned part with its axis normal to the shell. Profile pairs
  // are the radius and the distance from the mounting face.
  bezel(y: number, z: number, profile: Punch[], tint = steel, slices = 24) {
    const points = profile.map(([radius, depth]) => new THREE.Vector2(radius, depth));
    this.add(new THREE.LatheGeometry(points, slices).rotateX(Math.PI / 2).translate(0, y, z), tint);
  }

  rim(profile: Punch[], tint = steel, finish: Finish = 'chrome', angle = 0, arc = 2 * Math.PI) {
    const pts = profile.map(([x, y]) => new THREE.Vector2(x, y));
    return this.add(
      new THREE.LatheGeometry(pts, arc === 2 * Math.PI ? 128 : Math.ceil(arc * 16), angle, arc),
      tint,
      finish,
    );
  }

  stamp(points: Punch[], z: number, depth: number, tint: number, bevel = 0.5) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.closePath();
    this.add(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: bevel > 0,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 1,
      }).translate(0, 0, z),
      tint,
    );
  }

  /** Polished edges and shoulders follow a different section at each
   * station of the casting. The hidden back sinks into its rubber gasket. */
  casing(r: number, y: number, direction: number, rows: [number, number, number][]) {
    const points: number[] = [],
      indices: number[] = [];
    const slices = 10;
    rows.forEach(([dy, half, height], i) => {
      for (let j = 0; j <= slices; j++) {
        const a = Math.PI * (j / slices - 0.5);
        points.push(Math.sin(a) * half, y + direction * dy, r + Math.cos(a) * height);
        if (i > 0 && j > 0) {
          const v = i * (slices + 1) + j,
            b = v - slices - 1;
          if (direction === 1) indices.push(b - 1, b, v - 1, b, v, v - 1);
          else indices.push(b - 1, v - 1, b, b, v - 1, v);
        }
      }
    });
    // Close the two ends with a crease at the parting line. Reusing
    // the outer vertices here would soften the reflection over that edge.
    for (const first of [true, false]) {
      const offset = first ? 0 : (rows.length - 1) * (slices + 1);
      const base = points.length / 3;
      for (let j = 0; j <= slices; j++) {
        const k = (offset + j) * 3;
        points.push(points[k], points[k + 1], points[k + 2]);
        if (j >= 2) {
          if (first === (direction === 1)) indices.push(base, base + j, base + j - 1);
          else indices.push(base, base + j - 1, base + j);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    this.add(g);
  }

  finish(id: KitId, kick: boolean, center: THREE.Vector3, wrap: THREE.Material) {
    const meshes: THREE.Mesh[] = [];
    for (const key of ['wrap', 'chrome', 'enamel'] as const) {
      const batch = this.parts[key];
      const merged = mergeGeometries(batch, false);
      batch.forEach(p => p.dispose());
      const material =
        key === 'wrap'
          ? wrap
          : new THREE.MeshStandardMaterial({
              name: id + '/' + key,
              vertexColors: true,
              metalness: key === 'chrome' ? 0.83 : 0.1,
              roughness: key === 'chrome' ? 0.195 : 0.43,
            });
      if (kick) merged.rotateX(Math.PI / 2);
      merged.scale(0.001, 0.001, 0.001).translate(center.x, center.y, center.z);
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = material.name;
      mesh.userData.hitResponseRole = 'shell';
      mesh.receiveShadow = true;
      // The transparent acrylic must not cast an opaque cylinder shadow.
      mesh.castShadow = key !== 'wrap' || !wrap.transparent;
      meshes.push(mesh);
    }
    return meshes;
  }
}
