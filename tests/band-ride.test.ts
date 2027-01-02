import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { calibrateLibraryRide } from '../src/band/ride';
import { measureBackline, parseBackline } from '../src/band/backline';
import { buildLibraryKit } from '../src/model-library';
import { createMeasuredInstrumentBody } from '../src/instrument-body';
import { disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { initSync, kit_geometry, OpeningPlayer, plan_midi } from '../src/wasm/drum_engine';
import type { PerformancePlan } from '../src/types';

// Use the licensed GLB and the actual source adapter without decoding textures.
async function libraryFixture() {
  const bytes = readFileSync(new URL('../public/models/innerscene-drum-kit.glb', import.meta.url));
  const length = bytes.readUInt32LE(12);
  const source = JSON.parse(bytes.toString('utf8', 20, 20 + length));
  source.images = [];
  source.textures = [];
  source.materials = source.materials.map(({ name }: { name: string }) => ({ name }));
  bytes.fill(32, 20, 20 + length);
  Buffer.from(JSON.stringify(source)).copy(bytes, 20);
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
  const decoded = await new GLTFLoader().parseAsync(data, '');
  const control = buildLibraryKit(decoded.scene, 'library');
  const before = vertices(control.ride!);
  Object.values(control).forEach(disposeModel);
  // CLI and browser both pass through the band-specific decoder.
  return { before, library: await parseBackline(data) };
}

function vertices(source: THREE.Group) {
  source.updateMatrixWorld(true);
  const points: THREE.Vector3[] = [];
  for (const mesh of source.children) {
    if (!(mesh instanceof THREE.Mesh) || mesh.userData.hitResponseRole !== 'surface') continue;
    const attr = mesh.geometry.getAttribute('position');
    for (let i = 0; i < attr.count; i++)
      points.push(new THREE.Vector3().fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld));
  }
  return points;
}

// Independent GM bell, outer and inner probes on channel 10.
function probes(): PerformancePlan {
  const events = [53, 51, 59].flatMap(note => [96, 0x99, note, 90, 24, 0x89, note, 0]);
  const midi = Uint8Array.from([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    0,
    96,
    77,
    84,
    114,
    107,
    0,
    0,
    0,
    events.length + 4,
    ...events,
    0,
    255,
    47,
    0,
  ]);
  return JSON.parse(plan_midi(midi, JSON.stringify({ tracks: [0], channel: 9, mappingProfile: 'gm' })));
}

it('uses the same curved bronze surface for WASM assignment and the rendered library mesh', async () => {
  initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) });
  const { before, library } = await libraryFixture();
  const rig = new NativeHumanoidRigAdapter();
  try {
    const source = library.ride!;
    expect(source.children.some(node => node.userData.radialProfile)).toBe(true);
    expect(calibrateLibraryRide(source)).toBe(false);
    const after = vertices(source);
    expect(after.length).toBe(before.length);
    expect(Math.max(...after.map((p, i) => p.distanceTo(before[i])))).toBeLessThan(1e-6);
    const plan = probes();
    plan.kit.find(piece => piece.id === 'tomHigh')!.position[1] += 0.01;
    measureBackline(plan.kit, library);
    const ride = plan.kit.find(piece => piece.id === 'ride')!;
    const radial = ride.geometry!.surface.radialProfile!;
    expect(radial.bellRadius).toBeCloseTo(0.068, 5);
    expect(radial.points.at(-1)![0]).toBeCloseTo(0.254, 5);
    expect(radial.points.at(-1)![1]).toBeCloseTo(-0.04154, 5);
    for (const radius of [0.254, 0.2794]) {
      ride.radius = radius;
      const physical = JSON.parse(kit_geometry(JSON.stringify(plan.kit)));
      expect(physical.unresolvedPieceIds).toEqual([]);
      const player = new OpeningPlayer(JSON.stringify(plan), JSON.stringify(rig.getProfile()));
      const body = createMeasuredInstrumentBody(
        ride,
        resolvePieceVisual('library', 'ride'),
        'library',
        plan.kit,
        source,
      );
      try {
        expect(body.geometry).toEqual(ride.geometry);
        const fitted: PerformancePlan = JSON.parse(player.plan_json());
        expect(fitted.hits.map(h => h.articulation)).toEqual(['bell', 'outer', 'inner']);
        expect(fitted.hits.map(h => h.timeUs)).toEqual(plan.hits.map(h => h.timeUs));
        body.root.updateWorldMatrix(true, true);
        const surfaces: THREE.Mesh[] = [];
        body.root.traverse(o => {
          if (o instanceof THREE.Mesh && o.userData.hitResponseRole === 'surface') surfaces.push(o);
        });
        for (const hit of fitted.hits) {
          expect(hit.limb).not.toBeNull();
          const target = new THREE.Vector3(...hit.target);
          const ray = new THREE.Raycaster(
            target.clone().add(new THREE.Vector3(0, 0.15, 0)),
            new THREE.Vector3(0, -1, 0),
          );
          expect(ray.intersectObjects(surfaces)[0].point.distanceTo(target)).toBeLessThan(0.00015);
        }
      } finally {
        player.free();
        disposeModel(body.root);
      }
    }
  } finally {
    rig.dispose();
    Object.values(library).forEach(disposeModel);
  }
});

it('leaves unfamiliar, incomplete and authored surfaces alone', () => {
  expect(calibrateLibraryRide(undefined)).toBe(false);
  const group = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.254, 0.254, 0.001, 16));
  plate.userData.hitResponseRole = 'surface';
  group.add(plate);
  expect(calibrateLibraryRide(group)).toBe(false);
  group.name = 'library/ride';
  group.userData.asset = 'library';
  expect(calibrateLibraryRide(group)).toBe(false);
  plate.userData.radialProfile = [
    [0, 0],
    [0.254, -0.003],
  ];
  expect(calibrateLibraryRide(group)).toBe(false);
  expect(plate.userData.radialProfile).toEqual([
    [0, 0],
    [0.254, -0.003],
  ]);
  expect(plate.position.toArray()).toEqual([0, 0, 0]);
  disposeModel(group);
});
