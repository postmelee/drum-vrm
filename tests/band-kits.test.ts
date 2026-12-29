import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import * as THREE from 'three';
import { initSync } from '../src/wasm/drum_engine';
import { measureBackline, parseBackline } from '../src/band/backline';
import { applyKitModel, kitModels, type KitId } from '../src/band/kits';
import { DEFAULT_KIT } from '../src/kit-default';
import { solveKitGeometry } from '../src/kit-hardware';
import { cloneModel, disposeModel } from '../src/model-procedural';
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
      expect(source.hihat!.children.some((n) => n.userData.mechanismRole === 'hihatTop')).toBe(true);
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
    const fingerprints = new Set<string>(),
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
      return value;
    };
    const first = select('ludwig');
    select('gretsch');
    select('tama');
    expect(select('ludwig')).toBe(first);
    expect(fingerprints.size).toBe(3);
    expect(counts.size).toBe(3);
    expect(kit.tomHigh!.children.filter((n) => n.userData.hitResponseRole === 'shell')).toHaveLength(3);
  } finally {
    Object.values(kit).forEach(disposeModel);
  }
}, 20000);

it('rejects unsupported kits before touching the decoded library', () => {
  const shells = original.kick!.children.filter((n) => n.userData.hitResponseRole === 'shell');
  expect(() => applyKitModel(original, 'other' as KitId)).toThrow();
  expect(() => applyKitModel({ ...original, snare: undefined }, 'tama')).toThrow();
  expect(original.kick!.children.filter((n) => n.userData.hitResponseRole === 'shell')).toEqual(shells);
});
