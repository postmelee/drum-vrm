import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createVenue, RISER_BOUNDS, STAGE_FLOOR } from '../src/band/venue';

function room() {
  const scene = new THREE.Scene();
  const renderer = { shadowMap: { enabled: false, type: THREE.BasicShadowMap } } as THREE.WebGLRenderer;
  const venue = createVenue(scene, renderer, [{ x: 0.14, z: 2.14 }]);
  return { scene, renderer, ...venue };
}

it('lights up the same stage at a fixed time after a seek and restores the host on disposal', () => {
  const { scene, renderer, update, dispose } = room();
  const snapshot = () => {
    const result: number[] = [];
    scene.traverse(node => {
      if (node instanceof THREE.Light) result.push(node.intensity, ...node.color.toArray());
      if (
        node instanceof THREE.Mesh &&
        node.material instanceof THREE.ShaderMaterial &&
        node.material.uniforms.levels
      ) {
        const { seconds, levels } = node.material.uniforms;
        result.push(seconds.value, ...levels.value.toArray());
      }
    });
    return result;
  };
  update(0.48, 1.2, 0.73, 0.04);
  const first = snapshot();
  expect(first.every(Number.isFinite)).toBe(true);
  update(75.25, 156, 1, 0.21);
  expect(snapshot()).not.toEqual(first);
  update(0.48, 1.2, 0.73, 0.04);
  expect(snapshot()).toEqual(first);
  dispose();
  expect(scene.children).toHaveLength(0);
  expect([scene.background, scene.fog, scene.environment]).toEqual([null, null, null]);
  expect(renderer.shadowMap).toMatchObject({ enabled: false, type: THREE.BasicShadowMap });
});

it('puts the skin and instrument shadows on the two calibrated stage planes', () => {
  const { scene, dispose } = room();
  for (const [name, height] of [
    ['Drum rug', 0],
    ['Lacquered timber', STAGE_FLOOR],
  ] as const) {
    const platform = scene.getObjectByName(name)!;
    expect(platform.receiveShadow).toBe(true);
    const bounds = new THREE.Box3().setFromObject(platform);
    expect(bounds.max.y).toBeCloseTo(height, 6);
    expect(bounds.min.y).toBeCloseTo(height, 6);
    if (name === 'Drum rug') {
      const { halfWidth, back, front, top } = RISER_BOUNDS;
      const obstacle = new THREE.Box3(
        new THREE.Vector3(-halfWidth, STAGE_FLOOR, back),
        new THREE.Vector3(halfWidth, top, front),
      );
      expect(obstacle.containsBox(bounds)).toBe(true);
    }
  }
  const sources: THREE.Light[] = [];
  scene.traverse(node => {
    if (node instanceof THREE.Light && node.castShadow) sources.push(node);
  });
  expect(sources).toHaveLength(1);
  dispose();
});
