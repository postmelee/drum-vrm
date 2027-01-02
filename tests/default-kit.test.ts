import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { initSync, plan_midi, Performance, fit_hardware, fit_kit } from '../src/wasm/drum_engine';
import { applyKitHardwarePreset } from '../src/kit-layout-presets';
import { DEFAULT_KIT } from '../src/kit-default';
import { createMeasuredInstrumentBody } from '../src/instrument-body';
import { disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { solveKitGeometry } from '../src/kit-hardware';
import { applyKitLayout, validateKitLayout } from '../src/kit-calibration';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import type { KitFitProposal, KitPiece, PerformancePlan } from '../src/types';
import { makePostureDemo } from '../src/demo';

beforeAll(() => initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) }));

it('uses the same default physical kit in Rust plans and the browser', () => {
  const plan = JSON.parse(plan_midi(makePostureDemo(), JSON.stringify({tracks:[1],channel:0,mappingProfile:'logicDkdGm',countInNote75:true})));
  expect(plan.kit).toEqual(DEFAULT_KIT);
  const height = (id: string) => DEFAULT_KIT.find(piece => piece.id === id)!.position[1];
  expect(height('hihat') - height('snare')).toBeCloseTo(0.13, 8);
  expect(height('openHat')).toBe(height('hihat'));
});

function measuredStudioKit() {
  const kit = structuredClone(DEFAULT_KIT);
  for (const piece of kit) {
    if (piece.id === 'openHat' || piece.id === 'pedalHat') continue;
    const built = createMeasuredInstrumentBody(piece, resolvePieceVisual('studio', piece.id), 'studio', kit);
    piece.geometry = built.geometry; disposeModel(built.root);
  }
  kit.find(piece => piece.id === 'openHat')!.geometry = structuredClone(kit.find(piece => piece.id === 'hihat')!.geometry);
  return kit;
}

it('starts the measured studio kit without body, approach or generated support collisions', () => {
  expect(solveKitGeometry(measuredStudioKit()).unresolvedPieceIds).toEqual([]);
});

function mount(kit: KitPiece[], preferRide: boolean, priorClear = true) {
  const rig = new NativeHumanoidRigAdapter();
  try {
    const profile = rig.setCalibration(rig.getCalibration(), kit);
    return JSON.parse(fit_hardware(JSON.stringify(profile), JSON.stringify(kit), preferRide, priorClear)) as KitFitProposal;
  } finally { rig.dispose(); }
}

it('resolves the reference clamp through Rust without moving any target or changing a pinned stand', () => {
  const kit = applyKitHardwarePreset(measuredStudioKit(), 'suspended-floor');
  const result = mount(kit, true);
  expect(result.complete).toBe(true);
  expect(solveKitGeometry(result.kit).unresolvedPieceIds).toEqual([]);
  expect(result.kit.map(p => p.position)).toEqual(DEFAULT_KIT.map(p => p.position));
  expect(result.seatOffset).toEqual([0,0,0]);
  expect(result.pieceAdjustments).toEqual([]);
  const ride = kit.find(p => p.id === 'ride')!;
  expect(ride.standRotation).toBeUndefined();
  ride.standRotation = Math.PI/12;
  const pinned = mount(kit, false);
  expect(pinned.kit.find(p => p.id === 'ride')!.standRotation).toBe(ride.standRotation);
  expect(pinned.searchCandidates).toBe(0);
});

it('keeps the raised head, seated body and pedals while moving a single support surface', () => {
  const kit = applyKitHardwarePreset(measuredStudioKit(), 'suspended-floor');
  kit.find(p => p.id === 'tomLow')!.position[1] += .02;
  const original = structuredClone(kit);
  for (const [preferRide, id, x] of [[true, 'ride', .005], [false, 'tomLow', -.005]] as const) {
    const result = mount(kit, preferRide);
    expect(result.complete).toBe(true);
    expect(result.seatOffset).toEqual([0,0,0]);
    expect(result.pieceAdjustments).toEqual([{ pieceId: id, translation: [x,0,0] }]);
    expect(result.searchCandidates).toBeLessThanOrEqual(24 + 16 * (1 + 24));
    expect(solveKitGeometry(result.kit).unresolvedPieceIds).toEqual([]);
    for (const p of result.kit) {
      const expected = [...kit.find(k => k.id === p.id)!.position];
      if (p.id === id) expected[0] += x;
      expect(p.position).toEqual(expected);
    }
    expect(kit).toEqual(original);
  }
}, 30000);

it('tries a 10 mm alternative from the original position and handles returning to floor legs', () => {
  const legs = measuredStudioKit();
  legs.find(p => p.id === 'ride')!.position[2] = .68;
  expect(solveKitGeometry(legs).unresolvedPieceIds).toEqual([]);
  const hung = mount(applyKitHardwarePreset(legs, 'suspended-floor'), true);
  expect(hung.complete).toBe(true);
  expect(hung.seatOffset).toEqual([0,0,0]);
  expect(hung.pieceAdjustments).toEqual([{pieceId:'ride',translation:[0,0,.01]}]);
  expect(hung.kit.find(p => p.id === 'ride')!.position[2]).toBeCloseTo(.69);
  expect(hung.searchCandidates).toBeLessThanOrEqual(24 + 16 * (1 + 24));

  // A later manual edit makes the reverse request a fresh fit, not undo.
  const adjusted = applyKitHardwarePreset(measuredStudioKit(), 'suspended-floor');
  const ride = adjusted.find(p => p.id === 'ride')!;
  ride.position[2] = .53;
  ride.standRotation = Math.PI/12;
  expect(solveKitGeometry(adjusted).unresolvedPieceIds).toEqual([]);
  const result = mount(applyKitHardwarePreset(adjusted, 'floor-legs'), true);
  expect(result.complete).toBe(true);
  expect(result.pieceAdjustments).toEqual([{pieceId:'ride',translation:[0,0,.005]}]);
  expect(result.kit.find(p => p.id === 'ride')!.standRotation).toBe(ride.standRotation);
  expect(result.kit.find(p => p.id === 'tomLow')!.mount).toBeUndefined();
  expect(solveKitGeometry(result.kit).unresolvedPieceIds).toEqual([]);
}, 30000);

it('limits the smaller seat-preserving search to mount edits with a clear starting assembly', () => {
  const kit = applyKitHardwarePreset(measuredStudioKit(), 'suspended-floor');
  const ride = kit.find(p => p.id === 'ride')!;
  ride.position[2] = .53;
  const result = mount(kit, true);
  expect(result.complete).toBe(true);
  expect(result.seatOffset).toEqual([0,0,0]);
  expect(result.pieceAdjustments).toEqual([{pieceId:'ride',translation:[0,0,.005]}]);
  const unresolved = mount(kit, true, false);
  expect(unresolved.seatOffset).toEqual([0,0,-.08]);
  const rig = new NativeHumanoidRigAdapter();
  try {
    ride.standRotation = Math.PI/12;
    const profile = rig.setCalibration(rig.getCalibration(), kit);
    const ordinary = JSON.parse(fit_kit(JSON.stringify(profile), JSON.stringify(kit)));
    expect(ordinary.seatOffset).toEqual(unresolved.seatOffset);
    expect(ordinary.pieceAdjustments).toEqual([]);
  } finally { rig.dispose(); }
}, 30000);

it('keeps the ride bell and outer bow within right-hand reach after leaning on the measured kit', () => {
  const kit = measuredStudioKit(), ride = kit.find(piece => piece.id === 'ride')!;
  const surface = ride.geometry!.surface.radialProfile!;
  const track = [60, 0x99, 53, 95, 18, 0x89, 53, 0, 60, 0x99, 51, 95, 18, 0x89, 51, 0, 1, 0xff, 47, 0];
  const midi = Uint8Array.of(77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,track.length,...track);
  const raw = JSON.parse(plan_midi(midi, JSON.stringify({ tracks: [0], channel: 9, mappingProfile: 'gm' })));
  const rig = new NativeHumanoidRigAdapter();
  const profile = rig.setCalibration(rig.getCalibration(), kit);
  const motion = Performance.from_json_with_profile(JSON.stringify(applyKitLayout(raw, kit)), JSON.stringify(profile));
  try {
    const { hits } = JSON.parse(motion.plan_json()) as PerformancePlan;
    expect(hits.map(h => [h.timeUs, h.articulation, h.limb])).toEqual([[312500, 'bell', 1], [718750, 'outer', 1]]);
    const origin = new Vector3(...ride.position).add(new Vector3(...surface.origin));
    const inverse = new Quaternion(...surface.rotation).invert();
    // A short-arm geometric screen. Full rig tests also need wrist orientation,
    // contact while the cymbal moves and the intervening path.
    const shoulder = new Vector3(.16, 1.11, .27);
    for (const [index, hit] of hits.entries()) {
      const point = new Vector3(...hit.target);
      expect(point.distanceTo(shoulder)).toBeLessThan(.72);
      const local = point.sub(origin).applyQuaternion(inverse);
      expect(Math.hypot(local.x, local.z)).toBeCloseTo(ride.radius * [0.18, 0.64][index], 8);
      expect(local.z).toBeLessThan(0);
    }
  } finally {
    motion.free();
    rig.dispose();
  }
});

it('measures the upper acoustic hoop independently of the tilted head bounds', () => {
  const kit = structuredClone(DEFAULT_KIT);
  const snare = kit.find(piece => piece.id === 'snare')!;
  const measure = (preset: 'studio' | 'electronic') => {
    const body = createMeasuredInstrumentBody(snare, resolvePieceVisual(preset, 'snare', { tilt: 14, rotation: 23, scale: .94 }), preset, kit);
    disposeModel(body.root);
    return body.geometry;
  };
  expect(measure('electronic').hoop).toBeUndefined();
  const geometry = snare.geometry = measure('studio');
  const hoop = geometry.hoop!;
  expect(hoop.radius).toBeCloseTo(snare.radius * .94, 8);
  expect(hoop.radius - hoop.tubeRadius).toBeCloseTo(geometry.surface.radius, 6);
  hoop.center.forEach((x, i) => expect(x).toBeCloseTo(-.003 * geometry.surface.normal[i], 8));
  expect(validateKitLayout(kit)).toEqual(kit);
  snare.radius *= .95;
  expect(measure('studio')).toEqual(geometry);
  geometry.source = 'mesh-bounds';
  expect(() => validateKitLayout(kit)).toThrow();
  geometry.source = 'procedural';
  hoop.center[1] += .01;
  expect(() => validateKitLayout(kit)).toThrow();
});
