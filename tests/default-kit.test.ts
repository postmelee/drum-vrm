import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { initSync, plan_midi } from '../src/wasm/drum_engine';
import { DEFAULT_KIT } from '../src/kit-default';
import { createMeasuredInstrumentBody } from '../src/instrument-body';
import { disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { solveKitGeometry } from '../src/kit-hardware';
import { validateKitLayout } from '../src/kit-calibration';
import { makePostureDemo } from '../src/demo';

beforeAll(() => initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) }));

it('uses the same default physical kit in Rust plans and the browser', () => {
  const plan = JSON.parse(plan_midi(makePostureDemo(), JSON.stringify({tracks:[1],channel:0,mappingProfile:'logicDkdGm',countInNote75:true})));
  expect(plan.kit).toEqual(DEFAULT_KIT);
  const height = (id: string) => DEFAULT_KIT.find(piece => piece.id === id)!.position[1];
  expect(height('hihat') - height('snare')).toBeCloseTo(0.13, 8);
  expect(height('openHat')).toBe(height('hihat'));
});

it('starts the measured studio kit without body, approach or generated support collisions', () => {
  const kit = structuredClone(DEFAULT_KIT);
  for (const piece of kit) {
    if (piece.id === 'openHat' || piece.id === 'pedalHat') continue;
    const built = createMeasuredInstrumentBody(piece, resolvePieceVisual('studio', piece.id), 'studio', kit);
    piece.geometry = built.geometry; disposeModel(built.root);
  }
  kit.find(piece => piece.id === 'openHat')!.geometry = structuredClone(kit.find(piece => piece.id === 'hihat')!.geometry);
  expect(solveKitGeometry(kit).unresolvedPieceIds).toEqual([]);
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
