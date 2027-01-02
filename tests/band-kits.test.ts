import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import * as THREE from 'three';
import { initSync } from '../src/wasm/drum_engine';
import { measureBackline, parseBackline } from '../src/band/backline';
import { applyKitModel, kitModels, type KitId } from '../src/band/kits';
import { bronzeFamilies } from '../src/band/kits/alloy';
import { DEFAULT_KIT } from '../src/kit-default';
import { bindHitResponse } from '../src/hit-response';
import { createMeasuredInstrumentBody } from '../src/instrument-body';
import { KitMechanismLayer } from '../src/kit-mechanisms';
import { solveKitGeometry } from '../src/kit-hardware';
import { cloneModel, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import type { LibraryKit } from '../src/model-library';

let original: LibraryKit;

// Decode the pinned contact and support triangles without browser images.
beforeAll(async () => {
  initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) });
  const bytes = readFileSync(new URL('../public/models/innerscene-drum-kit.glb', import.meta.url));
  const length = bytes.readUInt32LE(12);
  const source = JSON.parse(bytes.toString('utf8', 20, 20 + length));
  source.images = [];
  source.textures = [];
  source.materials = source.materials.map(({ name }: { name: string }) => ({ name }));
  bytes.fill(32, 20, 20 + length);
  bytes.write(JSON.stringify(source), 20);
  original = await parseBackline(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
});
afterAll(() => Object.values(original).forEach(disposeModel));

function fresh(): LibraryKit {
  return Object.fromEntries(Object.entries(original).map(([id, group]) => [id, cloneModel(group)]));
}

function measured(library: LibraryKit) {
  const kit = structuredClone(DEFAULT_KIT);
  kit.find((p) => p.id === 'tomHigh')!.position[1] += 0.01;
  measureBackline(kit, library);
  return kit;
}

// Measure both skins at the outer radius, independent of the mounting hole,
// profile metadata, material, plate thickness and the transform of the pivot.
function hatSection(plate: THREE.Mesh) {
  plate.updateWorldMatrix(true, false);
  const center = new THREE.Box3().setFromObject(plate, true).getCenter(new THREE.Vector3());
  const p = plate.geometry.getAttribute('position');
  const rim = new THREE.Box3();
  const bell = new THREE.Box3();
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(plate.matrixWorld);
    const r = Math.hypot(v.x - center.x, v.z - center.z);
    if (r > 0.177) rim.expandByPoint(v);
    if (r < 0.008) bell.expandByPoint(v);
  }
  expect(rim.isEmpty() || bell.isEmpty()).toBe(false);
  return { rim, bell };
}

it('faces the Innerscene hats rim to rim and moves only the upper plate and its lathe lines', () => {
  const layout = measured(original);
  const hat = layout.find((p) => p.id === 'hihat')!;
  const { root } = createMeasuredInstrumentBody(
    hat,
    resolvePieceVisual('library', hat.id),
    'library',
    layout,
    original.hihat,
  );
  try {
    const upper = root.getObjectByName('hihat/upperSurface/brass') as THREE.Mesh;
    const lower = root.getObjectByName('hihat/surface/brass') as THREE.Mesh;
    const a = hatSection(upper);
    const b = hatSection(lower);
    expect(a.bell.min.y - a.rim.max.y).toBeGreaterThan(0.035);
    expect(b.rim.min.y - b.bell.max.y).toBeGreaterThan(0.035);
    expect(a.rim.min.y - b.rim.max.y).toBeCloseTo(0.002, 6);
    const upperLines = root.getObjectByName('hihat/upperSurface/music_copper')!;
    const lowerLines = root.getObjectByName('hihat/surface/music_copper')!;
    const lineBox = (node: THREE.Object3D) => new THREE.Box3().setFromObject(node, true);
    const topLines = lineBox(upperLines);
    const bottomLines = lineBox(lowerLines);
    expect(topLines.min.y).toBeGreaterThan(a.rim.max.y);
    expect(bottomLines.max.y).toBeLessThan(b.rim.min.y);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(...hat.position).add(new THREE.Vector3(0, 0.2, 0)),
      new THREE.Vector3(0, -1, 0),
    );
    // The reference ray can hit a raised lathe line before the bronze.
    const bronze = ray.intersectObject(upper)[0].point.y;
    expect(ray.intersectObjects([upper, upperLines])[0].point.y).toBeCloseTo(hat.position[1], 6);
    bindHitResponse(root, hat.position, false, hat);
    const layer = new KitMechanismLayer(
      new THREE.Group(),
      [{ id: hat.id, root }],
      solveKitGeometry(layout),
    );
    expect(layer.hasMovableHihat).toBe(true);
    for (const opening of [1, 0.4, 0, 1, 0]) {
      const travel = opening * 0.025;
      layer.apply(0, opening);
      const moved = hatSection(upper);
      const fixed = hatSection(lower);
      expect(moved.rim.min.y - fixed.rim.max.y).toBeCloseTo(0.002 + travel, 6);
      expect(fixed.bell.min.y).toBeCloseTo(b.bell.min.y, 7);
      expect(lineBox(upperLines).max.y).toBeCloseTo(topLines.max.y + travel, 7);
      expect(lineBox(lowerLines).min.y).toBeCloseTo(bottomLines.min.y, 7);
      expect(ray.intersectObjects([upper, upperLines])[0].point.y).toBeCloseTo(hat.position[1] + travel, 6);
      expect(ray.intersectObject(upper)[0].point.y).toBeCloseTo(bronze + travel, 6);
    }
  } finally {
    disposeModel(root);
  }
});

it.each(kitModels)(
  'keeps the calibrated bodies, surfaces, ride profile, hat and routed pedals on $name',
  ({ id }) => {
    const source = fresh();
    try {
      const before = measured(source);
      const retained = Object.values(source).flatMap((group) =>
        group.children.filter((node) => node.userData.hitResponseRole !== 'shell'),
      );
      applyKitModel(source, id);
      const after = measured(source);
      for (const body of before) {
        const other = after.find((p) => p.id === body.id)!;
        expect(other.position).toEqual(body.position);
        if (!body.geometry) continue;
        const a = body.geometry,
          b = other.geometry!;
        expect(b.surface.motion).toEqual(a.surface.motion);
        expect(b.surface.radialProfile).toEqual(a.surface.radialProfile);
        const values = (g: typeof a) => [
          ...g.body.center,
          ...g.body.halfExtents,
          ...(g.body.rotation ?? []),
          ...g.surface.center,
          ...g.surface.normal,
          g.surface.radius,
        ];
        const A = values(a),
          B = values(b);
        expect(B).toHaveLength(A.length);
        expect(Math.max(...A.map((x, i) => Math.abs(x - B[i]))), body.id).toBeLessThan(1e-6);
      }
      const solved = solveKitGeometry(after);
      expect(solved.unresolvedPieceIds).toEqual([]);
      expect(solved.mechanisms?.map((m) => m.kind)).toContain('kick');
      const nodes = Object.values(source).flatMap((group) => group.children);
      for (const node of retained) expect(nodes).toContain(node);
      const plates = source.hihat!.children;
      for (const role of ['hihatTop', 'hihatBottom']) {
        const parts = plates.filter((n) => n.userData.mechanismRole === role);
        expect(parts).toHaveLength(2);
        const section = hatSection(parts.find((n) => n.name.endsWith('/brass')) as THREE.Mesh);
        const height = section.bell.min.y - section.rim.min.y;
        expect(role === 'hihatTop' ? height : -height).toBeGreaterThan(0.035);
      }
      expect(source.ride!.children.some((n) => n.userData.radialProfile)).toBe(true);
      for (const part of ['kick', 'tomHigh', 'tomMid', 'tomLow', 'snare'] as const) {
        const group = source[part]!,
          layers = group.children.filter((n) => n.userData.hitResponseRole === 'shell');
        expect(layers).toHaveLength(3);
        expect(layers.map((n) => n.name)).toEqual(['wrap', 'chrome', 'enamel'].map((k) => id + '/' + k));
        const uv = (layers[0] as THREE.Mesh).geometry.getAttribute('uv');
        expect(uv.count).toBeGreaterThan(0);
        for (const mesh of layers) {
          const geo = (mesh as THREE.Mesh).geometry;
          expect(geo.index?.count).toBeGreaterThan(0);
          for (const key of ['position', 'normal', 'color'])
            expect(geo.getAttribute(key).array.every(Number.isFinite)).toBe(true);
        }
      }
      const cymbals = nodes.filter(
        (n): n is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> =>
          n instanceof THREE.Mesh && n.name.endsWith('/brass') && n.userData.hitResponseRole === 'surface',
      );
      expect(cymbals).toHaveLength(4);
      for (const { material, geometry } of cymbals) {
        expect(material.name).toBe(bronzeFamilies[id]);
        expect(material.map!.colorSpace).toBe(THREE.SRGBColorSpace);
        expect(material.normalMap!.colorSpace).toBe(THREE.NoColorSpace);
        expect(material.normalScale.toArray()).toEqual([1, -1]);
        expect(material.roughnessMap).toBe(material.metalnessMap);
        const uv = geometry.getAttribute('uv');
        expect(uv.count).toBe(geometry.getAttribute('position').count);
        expect(uv.array.every((n) => n >= -1e-6 && n <= 1.000001)).toBe(true);
      }
      const wrap = source.tomHigh!.getObjectByName(id + '/wrap') as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshPhysicalMaterial
      >;
      expect(wrap.material.transparent).toBe(id === 'pearl');
      expect(wrap.material.depthWrite).toBe(id !== 'pearl');
      if (id === 'pearl') expect(wrap.material.side).toBe(THREE.DoubleSide);
      const head = source.kick!.children.find((n) => n.userData.hitResponseRole === 'surface') as THREE.Mesh;
      const material = head.material as THREE.MeshStandardMaterial;
      expect(material.alphaTest > 0).toBe(id === 'tama');
    } finally {
      Object.values(source).forEach(disposeModel);
    }
  },
  20000,
);

it('changes actual fittings between models and can restore the original finish without duplication', () => {
  const kit = fresh();
  try {
    const patinas = new Set<string>(),
      fingerprints = new Set<string>(),
      counts = new Set<number>();
    const select = (id: KitId) => {
      applyKitModel(kit, id);
      const shell = kit.tomHigh!.children.find((n) => n.name === id + '/wrap') as THREE.Mesh;
      const chrome = kit.tomHigh!.children.find((n) => n.name === id + '/chrome') as THREE.Mesh;
      applyKitModel(kit, id);
      expect(kit.tomHigh!.children).toContain(shell);
      counts.add(chrome.geometry.index!.count);
      const tex = (shell.material as THREE.MeshStandardMaterial).map as THREE.DataTexture;
      const value = Array.from(tex.image.data!.slice(0, 160)).join(',');
      fingerprints.add(value);
      const plate = kit.ride!.getObjectByName('ride/surface/brass') as THREE.Mesh;
      const material = plate.material as THREE.MeshStandardMaterial;
      expect(material.name).toBe(bronzeFamilies[id]);
      const bytes = (material.map as THREE.DataTexture).image.data!;
      const sample = Array.from({ length: 128 }, (_, i) => bytes[Math.floor(bytes.length / 2) + 4 * i]).join(
        ',',
      );
      patinas.add(sample);
      return value + ' / ' + sample;
    };
    const first = select('ludwig');
    const originalMap = (
      kit.ride!.getObjectByName('ride/surface/brass') as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshStandardMaterial
      >
    ).material.map!;
    let releases = 0;
    originalMap.addEventListener('dispose', () => releases++);
    for (const { id } of kitModels.slice(1)) select(id);
    expect(releases).toBe(1);
    expect(select('ludwig')).toBe(first);
    expect(fingerprints.size).toBe(kitModels.length);
    expect(counts.size).toBe(kitModels.length);
    expect(patinas.size).toBe(kitModels.length);
    expect(kit.tomHigh!.children.filter((n) => n.userData.hitResponseRole === 'shell')).toHaveLength(3);
  } finally {
    Object.values(kit).forEach(disposeModel);
  }
}, 20000);

it('clones packed metal and roughness images as one owned texture for glTF export', () => {
  const kit = fresh();
  applyKitModel(kit, 'pearl');
  const display = cloneModel(kit.ride!);
  try {
    const material = (root: THREE.Group) =>
      (root.getObjectByName('ride/surface/brass') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const owned = material(display),
      source = material(kit.ride!);
    expect(owned.roughnessMap).toBeInstanceOf(THREE.DataTexture);
    expect(owned.roughnessMap).toBe(owned.metalnessMap);
    expect(owned.roughnessMap).not.toBe(source.roughnessMap);
    expect(owned.roughnessMap!.image).toBe(source.roughnessMap!.image);
  } finally {
    disposeModel(display);
    Object.values(kit).forEach(disposeModel);
  }
});

it('rejects unsupported kits before touching the decoded library', () => {
  const shells = original.kick!.children.filter((n) => n.userData.hitResponseRole === 'shell');
  expect(() => applyKitModel(original, 'other' as KitId)).toThrow();
  expect(() => applyKitModel({ ...original, snare: undefined }, 'tama')).toThrow();
  expect(original.kick!.children.filter((n) => n.userData.hitResponseRole === 'shell')).toEqual(shells);
});
