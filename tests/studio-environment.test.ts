import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { MToonMaterial } from '@pixiv/three-vrm';
import { disposeModel } from '../src/model-procedural';
import { DrumScene } from '../src/scene';
import { StudioFloor, StudioLights } from '../src/studio-environment';
import type { KitGeometry } from '../src/types';

function fixture() {
  const scene = new THREE.Scene(), grid = new THREE.GridHelper();
  const lights = new StudioLights(scene);
  const stage = Object.create(DrumScene.prototype) as DrumScene;
  Object.assign(stage, { scene, grid, lights, equipmentResult: null });
  const capture = () => scene.children.filter(node => node instanceof THREE.Light)
    .map(light => [light.color.getHex(), light.intensity, ...light.position.toArray()]);
  return { stage, scene, grid, capture };
}

function texture(floor: StudioFloor): THREE.DataTexture {
  const rug = floor.children.find(node => node instanceof THREE.Mesh && node.material.map) as THREE.Mesh;
  return (rug.material as THREE.MeshStandardMaterial).map as THREE.DataTexture;
}

describe('studio space', () => {
  it('saves static draws only while preparing, keeping camera, normal and export frames live', () => {
    const stage = Object.create(DrumScene.prototype) as DrumScene;
    const render = vi.fn();
    const controls = { update: vi.fn() };
    Object.assign(stage, { controls, renderer: { render, shadowMap: {enabled: false} }, nextPreview: 0,
      lights: new StudioLights(new THREE.Scene()), rig: {root: new THREE.Group()}, camera: new THREE.Camera() });
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1);
    try {
      stage.render(true);
      clock.mockReturnValue(100);
      stage.render(true);
      expect(render).toHaveBeenCalledTimes(1);
      clock.mockReturnValue(101);
      stage.render(true);
      expect(render).toHaveBeenCalledTimes(2);
      Object.assign(stage, { transition: {}, updateCameraTransition: () => Object.assign(stage, { transition: null }) });
      stage.render(true);
      expect(render).toHaveBeenCalledTimes(3);
      stage.render(true);
      stage.render();
      expect(render).toHaveBeenCalledTimes(5);
      Object.assign(stage, { exportMode: true });
      stage.render(true);
      stage.render(true);
      expect(render).toHaveBeenCalledTimes(7);
      expect(controls.update).toHaveBeenCalledTimes(6);
    } finally { clock.mockRestore(); }
  });

  it('confines the Studio key to lit skinned surfaces and follows live FBX switches', () => {
    const scene = new THREE.Scene(), lights = new StudioLights(scene);
    const root = new THREE.Group(), camera = new THREE.Camera(), map = { enabled: false };
    const key = scene.children.find(node => node instanceof THREE.DirectionalLight)!;
    const lit = new THREE.MeshPhongMaterial({ alphaTest: .5 });
    const actor = new THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>(new THREE.BufferGeometry(), lit);
    const unlit = new THREE.MeshBasicMaterial();
    const outline = new MToonMaterial(); outline.isOutline = true;
    const excluded = [
      new THREE.Mesh(new THREE.BufferGeometry(), lit),
      new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshPhongMaterial({ transparent: true })),
      new THREE.SkinnedMesh(new THREE.BufferGeometry(), [lit, new THREE.MeshPhongMaterial({ opacity: .4 })]),
      new THREE.SkinnedMesh(new THREE.BufferGeometry(), [new MToonMaterial(), outline]),
    ];
    root.add(actor, ...excluded);
    const draw = () => lights.prepareShadows(map, root, camera, false);
    draw();
    expect(map.enabled).toBe(false);
    lights.setSpace('studio'); draw();
    expect(map.enabled && key.castShadow && actor.castShadow && actor.receiveShadow).toBe(true);
    expect(excluded.every(mesh => !mesh.castShadow && !mesh.receiveShadow)).toBe(true);
    expect(key.shadow.mapSize.toArray()).toEqual([768, 768]);
    const softness = key.shadow.radius / key.shadow.mapSize.x;
    lights.setExportMode(true);
    expect(key.shadow.mapSize.toArray()).toEqual([1024, 1024]);
    expect(key.shadow.radius / key.shadow.mapSize.x).toBeCloseTo(softness);
    lights.setExportMode(false);
    expect(key.shadow.mapSize.toArray()).toEqual([768, 768]);
    actor.material = unlit;
    draw();
    expect(map.enabled || key.castShadow || actor.castShadow || actor.receiveShadow).toBe(false);
    actor.material = lit;
    draw();
    expect(map.enabled).toBe(true);
    lights.setLighting(0); draw();
    expect(map.enabled).toBe(false);
    lights.setLighting(1); draw();
    expect(map.enabled).toBe(true);
    lights.setSpace('clean'); draw();
    expect(map.enabled || actor.castShadow || actor.receiveShadow).toBe(false);
    lights.dispose(); disposeModel(root); unlit.dispose();
  });

  it('reuses stationary depth and refreshes it on poses, head-layer changes and model swaps', () => {
    const scene = new THREE.Scene(), lights = new StudioLights(scene);
    const root = new THREE.Group(), camera = new THREE.Camera(), map = { enabled: false };
    const key = scene.children.find(node => node instanceof THREE.DirectionalLight)!;
    const actor = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new MToonMaterial());
    const player = new THREE.SkinnedMesh(actor.geometry, actor.material);
    actor.layers.set(10); player.layers.set(9);
    root.add(actor, player);
    camera.layers.enable(10);
    lights.setSpace('studio');
    const target = new THREE.WebGLRenderTarget(1, 1);
    const dispose = vi.spyOn(target, 'dispose');
    key.shadow.map = target;
    const draw = (posed = false) => lights.prepareShadows(map, root, camera, posed);
    draw();
    expect(key.shadow.autoUpdate).toBe(false);
    expect(key.shadow.needsUpdate && actor.castShadow && !player.castShadow).toBe(true);
    camera.position.z += 1;
    draw();
    expect(key.shadow.needsUpdate).toBe(false);
    draw(true);
    expect(key.shadow.needsUpdate).toBe(true);
    camera.layers.disable(10); camera.layers.enable(9);
    draw();
    expect(key.shadow.needsUpdate && !actor.castShadow && player.castShadow).toBe(true);
    root.visible = false; draw();
    expect(map.enabled).toBe(false);
    root.visible = true; draw();
    expect(key.shadow.needsUpdate).toBe(true);
    lights.prepareShadows(map, new THREE.Group(), camera, true);
    expect(map.enabled || player.castShadow || key.castShadow).toBe(false);
    lights.dispose(); disposeModel(root);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('keeps the Clean light rig and the selected backdrop across repeated changes', () => {
    const { stage, scene, grid, capture } = fixture();
    stage.setSpace('clean');
    const initial = capture();
    expect(scene.children).toHaveLength(3);
    expect(initial.slice(1)).toEqual([[0xffffff, 3, -3, 5, 4], [0xffffff, 1.5, 4, 2, -2]]);
    stage.setBackground('#142238');
    const backdrop = scene.background;
    stage.setSpace('studio');
    expect(scene.background).toBe(backdrop);
    expect(capture()).not.toEqual(initial);
    expect(grid.position.y).toBeGreaterThan(-.002);
    const floor = scene.children.find(node => node instanceof StudioFloor)!;
    expect(floor.children).toHaveLength(2);
    const rug = texture(floor), version = rug.version;
    const release = vi.spyOn(rug, 'dispose');
    stage.setSpace('clean');
    expect(capture()).toEqual(initial);
    expect(grid.position.y).toBe(-.02);
    expect(floor.visible).toBe(false);
    stage.setBackground('#ffffff');
    stage.setSpace('studio');
    expect(floor.visible).toBe(true);
    expect(scene.children).toHaveLength(4);
    expect(scene.background).toEqual(new THREE.Color(0xffffff));
    expect(rug.version).toBe(version);
    stage.setSpace('clean');
    disposeModel(scene);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('gives each stage a distinct light rig and restores the Studio key', () => {
    const { stage, capture, scene } = fixture();
    stage.setSpace('studio');
    const studio = capture();
    stage.setSpace('concert');
    const concert = capture();
    stage.setSpace('cinematic');
    expect(capture()).not.toEqual(concert);
    expect(capture()).not.toEqual(studio);
    expect(concert).not.toEqual(studio);
    stage.setSpace('studio');
    expect(capture()).toEqual(studio);
    disposeModel(scene);
  });

  it('scales the current preset without compounding, recomputing the rug or affecting the background', () => {
    const { stage, scene, capture } = fixture();
    stage.setLighting(.5);
    stage.setSpace('studio');
    const dim = capture(), levels = () => capture().map(row => row[1]);
    const rug = texture(scene.children.find(node => node instanceof StudioFloor)!);
    const version = rug.version;
    stage.setLighting(.5);
    expect(capture()).toEqual(dim);
    stage.setLighting(3);
    levels().forEach((value, i) => expect(value).toBeCloseTo(dim[i][1] * 3));
    stage.setLighting(-1);
    expect(levels()).toEqual([0, 0, 0]);
    stage.setLighting(NaN);
    levels().forEach((value, i) => expect(value).toBeCloseTo(dim[i][1] * 2));
    expect(rug.version).toBe(version);
    expect(scene.background).toBeNull();
    disposeModel(scene);
  });

  it('bakes accepted hardware in display coordinates and clears old contacts deterministically', () => {
    const floor = new StudioFloor(), rug = texture(floor);
    const geometry: KitGeometry = {
      version: 1, unresolvedPieceIds: [], bodies: [], pedals: [],
      supports: [{ pieceId: 'stand', start: [.55,.25,.9], end: [.55,.015,.9], radius: .015 }],
    };
    const sample = (x: number, z: number) => {
      const { width, height, data } = rug.image;
      const u = Math.round((.5 + (x - floor.position.x) / 2.74) * width);
      const v = Math.round((.5 - (z - floor.position.z) / 2.27) * height);
      return data![(v * width + u) * 4];
    };
    floor.update(null);
    const left = sample(-.55, .9), right = sample(.55, .9);
    floor.visible = false;
    floor.update(geometry);
    expect(sample(-.55, .9)).toBe(left);
    floor.visible = true;
    floor.update(geometry);
    expect(sample(-.55, .9)).toBeLessThan(left);
    expect(sample(.55, .9)).toBe(right);
    const baked = rug.version;
    floor.update(geometry);
    expect(rug.version).toBe(baked);
    floor.update(null);
    expect(sample(-.55, .9)).toBe(left);
    disposeModel(floor);
  });
});

it('limits depth reuse to export and refreshes the next exact pose after a partial exposure', () => {
  const scene = new THREE.Scene(), lights = new StudioLights(scene);
  lights.setSpace('studio');
  const key = scene.children.find(node => node instanceof THREE.DirectionalLight)!;
  key.shadow.map = new THREE.WebGLRenderTarget(1, 1);
  const root = new THREE.Group();
  root.add(new THREE.SkinnedMesh(new THREE.BufferGeometry(), new MToonMaterial()));
  const stage = Object.create(DrumScene.prototype) as DrumScene;
  const depths: boolean[] = [];
  Object.assign(stage, {
    lights, rig: { root }, camera: new THREE.Camera(), exportMode: true,
    controls: { update: vi.fn() },
    renderer: { shadowMap: { enabled: false }, render: () => depths.push(key.shadow.needsUpdate) },
  });
  for (const reuse of [false, true, false, true, false, false, true]) {
    Object.assign(stage, { shadowDirty: true });
    stage.render(false, reuse);
  }
  // Cancel after the second draw. Even without a new pose a normal draw
  // must not keep the borrowed shadow. Preview also ignores reuse hints.
  Object.assign(stage, { exportMode: false });
  stage.render();
  Object.assign(stage, { shadowDirty: true });
  stage.render(false, true);
  stage.render();
  expect(depths).toEqual([true, false, true, false, true, true, false, true, true, false]);
  lights.dispose();
  disposeModel(root);
});
