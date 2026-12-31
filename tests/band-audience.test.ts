import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createAudience, floorCuts } from '../src/band/audience';
import { listeners } from '../src/band/crowd/people';
import { opening, hz } from '../src/band/crowd/drive';
import { planPaths } from '../src/band/crowd/flow';
import { makeRig } from '../scripts/audience/floor-rig.mjs';
import { direct, type Shot } from '../src/band/director';
import { lineup } from '../src/band/lineup';

function testDancer() {
  const { bones } = makeRig();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.1, 0, 0], 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([0.02, 0.02, 0.02, 0.1, 0.2, 0.3], 3));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  mesh.userData.baseColors = [0x887766, 0x676767, 0x111111];
  mesh.userData.wardrobe = { shirt: [[0, 1]], pants: [], cap: [] };
  mesh.bind(new THREE.Skeleton(Object.values(bones)));
  return mesh;
}

it('batches 228 independent joint palettes, garment dyes and contact shadows through hidden cuts and reverse seeks', () => {
  const scene = new THREE.Scene();
  const models = Array.from({ length: 12 }, testDancer);
  const source = models[0].geometry.attributes.color.array.slice();
  scene.fog = new THREE.Fog(0x101016, 3.2, 20);
  const fog = scene.fog;
  const drive = Array(hz * 2).fill(0.27);
  const cues = { drive, impact: drive, beat: drive.map((_, i) => i / 10), ...opening(drive) };
  const paths = planPaths(cues, listeners());
  const { people, draw } = createAudience(scene, models, cues, paths);
  draw(-0.25, true, true);
  expect(scene.fog.near).toBeGreaterThan(fog.near);
  expect(scene.fog.far).toBeGreaterThan(fog.far);
  const batches: THREE.InstancedMesh[] = [];
  scene.traverse(n => {
    if (n instanceof THREE.InstancedMesh) batches.push(n);
  });
  const skins = batches.filter(b => b.geometry.hasAttribute('dancer'));
  const shadows = batches.find(b => !b.geometry.hasAttribute('dancer'))!;
  expect(skins).toHaveLength(12);
  expect(skins.reduce((n, m) => n + m.count, 0)).toBe(people.length);
  expect(shadows.count).toBe(people.length * 9);
  const ids = skins.flatMap(mesh => Array.from(mesh.geometry.attributes.dancer.array));
  expect(new Set(ids).size).toBe(people.length);
  expect(new Set(skins.flatMap(mesh => Array.from(mesh.geometry.attributes.topDye.array))).size).toBeGreaterThan(20);
  expect(models[0].geometry.attributes.color.array).toEqual(source);
  expect([...models[0].geometry.attributes.fabric.array]).toEqual([1, 0]);
  // Shader injection must resolve to GLSL. Catch an accidental matrix
  // or material object substituted in place of a shader chunk.
  const mat = skins[0].material as THREE.MeshStandardMaterial;
  const shader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  mat.onBeforeCompile(shader as Parameters<typeof mat.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
  expect(shader.vertexShader).toContain('texelFetch(jointPalette');
  expect(shader.vertexShader).toContain('skin * vec4(transformed');
  expect(shader.vertexShader + shader.fragmentShader).not.toContain('[object Object]');
  const tex = (shader.uniforms as { jointPalette: { value: THREE.DataTexture } }).jointPalette.value;
  expect(tex.image.width).toBe(28 * 4);
  expect(tex.image.height).toBe(people.length);
  const state = () => [...tex.image.data!, ...shadows.instanceMatrix.array, ...skins[0].instanceMatrix.array];
  const first = state();
  expect(first.every(Number.isFinite)).toBe(true);
  expect(new Set(people.map(p => tex.image.data![p.id * 28 * 16 + 13])).size).toBeGreaterThan(210);
  draw(57.4, false);
  expect(scene.children).toHaveLength(0);
  expect(scene.fog).toBe(fog);
  draw(0.75, true);
  expect(scene.fog).toBe(fog);
  expect(state().some((v, i) => v !== first[i])).toBe(true);
  draw(-0.25, true);
  expect(state().every((v, i) => v === first[i])).toBe(true);
  draw(-0.25, false);
  draw(-0.25, true);
  expect(scene.children).toHaveLength(1);
  expect(state().every((v, i) => v === first[i])).toBe(true);
});

it('carries the camera smoothly over the edit grid while the first opening crosses a bar', () => {
  const shots = Array.from(
    { length: 8 },
    (_, i): Shot => ({ time: i * 4, end: i * 4 + 4, lens: 'drums', player: 0, side: i % 2 ? 1 : -1 }),
  );
  const markers = shots.map(s => s.time);
  const cues = { drive: [], beat: [], impact: [], open: [], bursts: [{ start: 9, end: 21, peak: 0.93 }] };
  floorCuts(shots, cues, {
    sync: [
      { midi: 0, video: 1 },
      { midi: 29, video: 30 },
    ],
  });
  expect(shots.map(s => s.time)).toEqual(markers);
  expect(shots.slice(1, 3).map(s => s.lens)).toEqual(['pit', 'pit']);
  expect(shots.some(s => s.lens === 'rail')).toBe(true);
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.025, 40);
  const sample = (t: number) => {
    direct(camera, shots, [], undefined, t, undefined, undefined, true);
    return camera.position.clone();
  };
  expect(sample(8 - 1e-5).distanceTo(sample(8))).toBeLessThan(0.0001);
  expect(sample(8).distanceTo(sample(10))).toBeGreaterThan(0.1);
});

it('frames the band above the pit and preserves the original no-audience edit', () => {
  const c = new THREE.PerspectiveCamera(32, 16 / 9, 0.025, 40);
  const { front, placements } = lineup(3, true);
  const project = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(c);
  for (const lens of ['wide', 'room'] as const) {
    for (const side of [-1, 1]) {
      const shots: Shot[] = [{ time: 0, end: 4, player: 0, lens, side }];
      for (const t of [0, 2, 4]) {
        direct(c, shots, [], undefined, t, undefined, undefined, true);
        c.updateMatrixWorld();
        // Lower front edge of the roof in venue/hardware.ts.
        for (let x = -5.85; x <= 5.85; x += 0.1) {
          const lip = project(x, 3.9, 4.775);
          if (Math.abs(lip.x) < 1) expect(lip.y).toBeGreaterThan(1);
        }
        for (const { x, z } of [front, ...placements, { x: 0, z: 0.3 }]) {
          const head = project(x, 1.5, z);
          expect(Math.abs(head.x)).toBeLessThan(0.9);
          expect(head.y).toBeGreaterThan(0.3);
          expect(head.y).toBeLessThan(0.91);
        }
        // The stage views include the front of the crowd. Pit coverage is
        // tested separately with the elevated and reverse cameras.
        for (const { x, z } of listeners().filter(p => p.z < 5.5 && Math.abs(p.x) < 2.2)) {
          const head = project(x, 0.8, z);
          expect(Math.abs(head.x)).toBeLessThan(0.9);
          expect(Math.abs(head.y)).toBeLessThan(0.91);
        }
      }
      direct(c, shots, [], undefined, 2);
      expect(c.position.z).toBe(lens === 'room' ? 7.06 : 8.63);
    }
  }
});
