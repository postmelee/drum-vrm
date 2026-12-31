import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { initSync } from '../src/wasm/drum_engine';
import * as THREE from 'three';
import { applyHitResponse, bindHitResponse, createContactResponseTrack, createHitResponseTrack, evaluateHitResponse, placeContactMarker, validateHitResponse } from '../src/hit-response';
import { measureInstrumentGeometry } from '../src/instrument-body';
import { KitHardwareLayer, solveKitGeometry } from '../src/kit-hardware';
import { KitMechanismLayer } from '../src/kit-mechanisms';
import { createPieceModel, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { DEFAULT_KIT, DrumScene, legacyPointToDisplay } from '../src/scene';
import { cymbalContacts, followCymbal } from '../src/cymbal-contact';
import { resolveContactEvent, shoulderOffset } from '../src/contact-events';
import type { ContactEvent, Hit, Instrument, KitPiece, PerformancePlan, Vec3 } from '../src/types';

beforeAll(() => initSync({ module: readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)) }));

const hit = (time: number, id = 0, instrument: Instrument = 'snare', velocity = 100): Hit => ({ id, time, tick: id, track: 0, channel: 9, note: 38, velocity, instrument, limb: 0, target: [0, 1, 0] });
const settings = { enabled: true, strength: .65 };
const rest = { scale: 1, tiltX: 0, tiltZ: 0 };
const strike = (piece: KitPiece, time: number, point: Vec3): ContactEvent => ({
  version: 1, id: String(time), sourceEventId: '1:1', hitId: 0, time, timeUs: time * 1e6,
  velocity: 127, limb: 0, toolPart: 'stickShoulder', role: 'primary', pieceId: piece.id, surfaceId: 'edge',
  frame: 'pieceReference', localPoint: point, localNormal: [0, 1, 0], mechanismOffset: [0, 0, 0], status: 'planned',
});

describe('absolute-time hit response', () => {
  it('carries a closed tick through another strike but never through a pedal cycle', () => {
    const motion = { travelMeters: .025, anchors: [
      { time: 0, opening: 0 }, { time: .022, opening: 0 }, { time: .035, opening: 1 }, { time: .05, opening: 0 },
    ] };
    const a = hit(0), b = hit(.02, 1), c = hit(.06, 2);
    const sample = (events: Hit[], t: number) => evaluateHitResponse(createHitResponseTrack(events, 'hihat', undefined, motion), t, settings);
    expect(Math.abs(sample([a], .02).tiltX)).toBeGreaterThan(0);
    expect(sample([a, b], .02)).toEqual(sample([a], .02));
    expect(sample([a, b], .05)).toEqual(rest);
    expect(sample([a, b, c], .07)).toEqual(sample([c], .07));
  });

  it('starts after impact, follows velocity, and returns to rest without a physics clock', () => {
    const strong = createHitResponseTrack([hit(1, 0, 'snare', 127)], 'snare');
    const soft = createHitResponseTrack([hit(1, 0, 'snare', 32)], 'snare');
    expect(evaluateHitResponse(strong, .99, settings)).toEqual(rest);
    expect(evaluateHitResponse(strong, 1, settings)).toEqual(rest);
    expect(evaluateHitResponse(strong, 1.045, settings).scale).toBeGreaterThan(evaluateHitResponse(soft, 1.045, settings).scale);
    expect(evaluateHitResponse(strong, 3, settings)).toEqual(rest);
    expect(evaluateHitResponse(strong, 1.045, { ...settings, enabled: false })).toEqual(rest);
    expect(evaluateHitResponse(strong, 1.045, { ...settings, strength: 0 })).toEqual(rest);
    expect(evaluateHitResponse(strong, 1.045, settings, true)).toEqual(rest);
  });
  it('gives identical seek/export samples and bounded response during dense repeated hits', () => {
    const hits = Array.from({ length: 2000 }, (_, index) => hit(index / 1000, index));
    const input = JSON.stringify(hits), track = createHitResponseTrack(hits, 'snare');
    const times = [0, .01, .5, 1.033333, 1.9, 3.6];
    const first = times.map(time => evaluateHitResponse(track, time, settings));
    [...times].reverse().forEach(time => {
      expect(evaluateHitResponse(track, time, settings)).toEqual(first[times.indexOf(time)]);
    });
    for (let frame = 0; frame < 120; frame++) {
      const sample = evaluateHitResponse(track, frame / 30, settings);
      expect(sample.scale).toBeGreaterThanOrEqual(1); expect(sample.scale).toBeLessThanOrEqual(1.02);
    }
    expect(JSON.stringify(hits)).toBe(input);
  });
  it('does not reset the previous response when a second hit starts', () => {
    const one = createHitResponseTrack([hit(0)], 'ride');
    const two = createHitResponseTrack([hit(0), hit(.08, 1)], 'ride');
    expect(evaluateHitResponse(two, .08, settings)).toEqual(evaluateHitResponse(one, .08, settings));
    const before = evaluateHitResponse(two, .08 - 1e-7, settings), after = evaluateHitResponse(two, .08 + 1e-7, settings);
    expect(Math.abs(before.tiltX - after.tiltX)).toBeLessThan(1e-6);
  });
  it('uses a small pulse for an unknown imported assembly, and validates strength', () => {
    const track = createHitResponseTrack([hit(0)], 'ride');
    const fallback = evaluateHitResponse(track, .045, settings, false, true);
    expect(fallback.scale).toBeGreaterThan(1); expect(fallback.scale).toBeLessThan(1.007);
    expect(fallback.tiltX).toBe(0); expect(fallback.tiltZ).toBe(0);
    expect(() => validateHitResponse({ enabled: true, strength: NaN })).toThrow();
    expect(() => validateHitResponse({ enabled: true, strength: 1.1 })).toThrow();
  });
});

describe('response pivots preserve targets and hardware', () => {
  it('dips about the measured mount and retains continuous displacement on a repeated hit', () => {
    const piece = structuredClone(DEFAULT_KIT.find(p => p.id === 'crash')!);
    const model = createPieceModel(piece, resolvePieceVisual('studio', 'crash'), 'studio', [piece], false);
    piece.geometry = measureInstrumentGeometry(model.root, piece, 'procedural');
    const binding = bindHitResponse(model.root, piece.position, false, piece);
    const { origin } = piece.geometry.surface.radialProfile!;
    const r = piece.geometry.surface.radius;
    const first = strike(piece, 0, [origin[0] + r, origin[1] - .044, origin[2]]);
    const other = strike(piece, .08, [origin[0], origin[1] - .044, origin[2] - r]);
    const track = createContactResponseTrack([other, first], 'crash', piece);
    const sample = (time: number) => evaluateHitResponse(track, time, settings);
    const a = sample(.04), b = sample(.11);
    expect(a.tiltX).toBeCloseTo(0, 12);
    expect(a.tiltZ).toBeLessThan(evaluateHitResponse(createContactResponseTrack([first], 'ride', piece), .04, settings).tiltZ);
    expect(b.tiltX).toBeLessThan(0);
    expect(Math.abs(b.tiltZ)).toBeGreaterThan(.001); // still carries energy from the first hit
    expect(sample(0).tiltZ).toBeCloseTo(0, 12);
    const residual = evaluateHitResponse(createContactResponseTrack([first], 'crash', piece), .08, settings);
    expect(Math.abs(residual.tiltZ)).toBeGreaterThan(.01);
    for (const t of [.08, .08 + 1e-7, .08 - 1e-7]) {
      const { tiltX, tiltZ } = sample(t);
      expect(tiltX).toBeCloseTo(residual.tiltX, 6);
      expect(tiltZ).toBeCloseTo(residual.tiltZ, 6);
    }
    expect(sample(.11)).toEqual(b);
    expect(evaluateHitResponse(track, .04, settings, true)).toEqual(rest);
    const center = model.cymbal!.getWorldPosition(new THREE.Vector3());
    const point = new THREE.Vector3(...piece.position).add(new THREE.Vector3(...first.localPoint));
    const local = model.cymbal!.worldToLocal(point.clone());
    applyHitResponse(binding, a, point.toArray());
    placeContactMarker(model.ring, model.root, point.toArray(), [0, 1, 0], binding);
    expect(model.cymbal!.getWorldPosition(new THREE.Vector3()).distanceTo(center)).toBeLessThan(1e-10);
    const moved = model.cymbal!.localToWorld(local);
    expect(moved.y).toBeLessThan(point.y);
    expect(model.ring.position.distanceTo(moved)).toBeCloseTo(.003, 10);
    disposeModel(model.root);
  });

  it.each(['stickShoulder', 'stickTip'] as const)('keeps the %s on a rocking upper plate through seek and paused toggles', toolPart => {
    const kit = structuredClone(DEFAULT_KIT), piece = kit.find(p => p.id === 'hihat')!;
    const model = createPieceModel(piece, resolvePieceVisual('studio', 'hihat'), 'studio', kit, false);
    piece.geometry = measureInstrumentGeometry(model.root, piece, 'procedural');
    const response = bindHitResponse(model.root, piece.position, false, piece);
    const { origin } = piece.geometry.surface.radialProfile!, r = piece.geometry.surface.radius;
    const hihatMotion = { travelMeters: .025, anchors: [{ time: 0, opening: 1 }] };
    const contacts = [0, .04].map(time => ({
      ...strike(piece, time, [origin[0], origin[1] - .044 + .025, origin[2] - r]),
      toolPart, mechanismOffset: [0, .025, 0] as Vec3,
    }));
    const plan: PerformancePlan = { schemaVersion: 2, tempoCount: 1, duration: 1, kit, hits: [], diagnostics: [], hihatMotion, contactEvents: contacts };
    const responseTrack = createContactResponseTrack(contacts, 'hihat', piece, hihatMotion);
    const visual = { ...model, contacts, response, responseTrack, id: piece.id };
    const tracks = cymbalContacts(plan, [visual]);
    // The stage model can have its own, offset mounting. The hands follow
    // the original plate, except for an imported part with no moving mount.
    const stage = Object.create(DrumScene.prototype) as DrumScene;
    const offset = response.origin.clone().addScalar(.05);
    Object.assign(stage, { plan, visuals: [{ ...visual, instrument: 'hihat', response: { ...response, origin: offset } }] });
    stage.followPerformanceKit();
    expect(Reflect.get(stage, 'cymbalTracks')).toEqual(tracks);
    stage.followPerformanceKit(['hihat']);
    expect(Reflect.get(stage, 'cymbalTracks')).toEqual([[], []]);
    // The pedal has already moved the pivot before the response is applied.
    response.pivot.position.y += .025;
    const target = new THREE.Vector3(...resolveContactEvent(contacts[1], kit)!.position);
    model.root.updateMatrixWorld(true);
    const local = model.cymbal!.worldToLocal(target.clone());
    const tip = target.clone();
    if (toolPart === 'stickShoulder') tip.add(new THREE.Vector3(...shoulderOffset([0, 0, 1], [0, 1, 0])!));
    const source = new Float32Array(77);
    source.set([...tip.clone().add(new THREE.Vector3(.1, .2, -.49)).toArray(),
      ...tip.clone().add(new THREE.Vector3(.14, -.05, -.46)).toArray(),
      ...tip.clone().add(new THREE.Vector3(0, 0, -.3)).toArray(), ...tip.toArray()]);
    source[60] = 1;
    const saved = source.slice();
    let pose: Float32Array = source;
    const rig = {
      applyPose: (p: Float32Array) => { pose = p; },
      getContactSamples: () => [{ limb: 0, actual: legacyPointToDisplay(pose.subarray(9)),
        shaftDirection: legacyPointToDisplay(new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion().fromArray(pose, 57)).toArray()) }],
    };
    const scene = Object.create(DrumScene.prototype) as DrumScene;
    const reducedMotion = { matches: false };
    Object.assign(scene, { rig, kit, plan, visuals: [visual], cymbalTracks: tracks, strokeMotions: [], swings: [], reducedMotion, hitResponse: settings });
    scene.applyPose(source, .04);
    const moved = model.cymbal!.localToWorld(local);
    const measured = scene.getImpactMeasurements()[0];
    expect(moved.distanceTo(target)).toBeGreaterThan(.001);
    expect(moved.distanceTo(new THREE.Vector3(...measured.planned))).toBeLessThan(1e-8);
    expect(measured.errorMeters).toBeLessThan(1e-6);
    expect(measured.shaftElevationDegrees).toBeCloseTo(0, 5);
    const length = (p: Float32Array, i: number) => new THREE.Vector3().fromArray(p, i).distanceTo(new THREE.Vector3().fromArray(p, i + 3));
    for (const i of [0, 3, 6]) expect(length(pose, i)).toBeCloseTo(length(source, i), 6);
    expect(pose.slice(12, 57)).toEqual(source.slice(12, 57));
    expect(pose.slice(61)).toEqual(source.slice(61));
    const corrected = pose.slice();
    for (const t of [1, .005, 0]) {
      scene.applyPose(source, t);
      expect(pose).toBe(source);
    }
    scene.applyPose(source, .04);
    expect(pose).toEqual(corrected);
    scene.setHitResponse({ ...settings, enabled: false });
    expect(pose).toBe(source);
    expect(scene.getImpactMeasurements()[0].planned).toEqual(target.toArray());
    reducedMotion.matches = true;
    scene.setHitResponse(settings);
    expect(pose).toBe(source);
    reducedMotion.matches = false;
    scene.setHitResponse(settings);
    expect(pose).toEqual(corrected);
    expect(source).toEqual(saved);
    // A nearby strike on another piece ends the same-hand correction early.
    const next = { ...contacts[1], pieceId: 'snare', time: .05 };
    const clipped = cymbalContacts({ ...plan, contactEvents: [...contacts, next] }, [visual]);
    expect(followCymbal(source, clipped, .048, .65)).toBe(source);
    expect(followCymbal(source, tracks, .048, .65)).not.toBe(source);
    disposeModel(model.root);
  });

  it('rocks only the top hat about its moving shaft and chokes the decay when the pedal shuts', () => {
    const kit = structuredClone(DEFAULT_KIT), piece = kit.find(p => p.id === 'hihat')!;
    const model = createPieceModel(piece, resolvePieceVisual('studio', 'hihat'), 'studio', kit, false);
    piece.geometry = measureInstrumentGeometry(model.root, piece, 'procedural');
    const binding = bindHitResponse(model.root, piece.position, false, piece);
    const hardware = new KitHardwareLayer(), geometry = solveKitGeometry(kit);
    hardware.setGeometry(kit, geometry);
    const mechanism = () => new KitMechanismLayer(hardware.root, [{ id: piece.id, root: model.root }], geometry);
    const lower = model.root.getObjectByName('HiHatBottom')!;
    const center = model.cymbal!.getWorldPosition(new THREE.Vector3()), bottom = lower.matrixWorld.clone();
    const { origin } = piece.geometry.surface.radialProfile!, r = piece.geometry.surface.radius;
    const hit = strike(piece, 0, [origin[0], origin[1] - .044 + .025, origin[2] - r]);
    hit.mechanismOffset = [0, .025, 0];
    const motion = { travelMeters: .025, anchors: [{ time: 0, opening: 1 }, { time: .04, opening: 1 }, { time: .06, opening: 0 }, { time: .12, opening: 1 }] };
    const track = createContactResponseTrack([hit], 'hihat', piece, motion);
    const open = evaluateHitResponse(track, .03, settings);
    const closed = evaluateHitResponse(createContactResponseTrack([hit], 'hihat', piece), .03, settings);
    expect(Math.abs(open.tiltX)).toBeGreaterThan(.01);
    const partial = evaluateHitResponse(track, .05, { enabled: true, strength: 1 });
    expect(Math.hypot(partial.tiltX, partial.tiltZ) * r).toBeLessThanOrEqual(.025 * .5 * .65);
    expect(Math.abs(closed.tiltX) * r).toBeLessThan(.00045);
    expect(Math.abs(closed.tiltX)).toBeGreaterThan(0);
    expect(evaluateHitResponse(track, .06, settings)).toEqual(rest);
    expect(evaluateHitResponse(track, .135, settings)).toEqual(rest);
    expect(evaluateHitResponse(track, .03, settings, false, true)).toEqual(rest);
    mechanism().apply(.03, 1);
    applyHitResponse(binding, open, piece.position);
    model.root.updateMatrixWorld(true);
    expect(lower.matrixWorld.elements).toEqual(bottom.elements);
    const topCenter = model.cymbal!.getWorldPosition(new THREE.Vector3());
    expect(topCenter.distanceTo(center.clone().add(new THREE.Vector3(0, .025, 0)))).toBeLessThan(1e-10);
    mechanism().apply(.06, 0); // rebind while open
    applyHitResponse(binding, rest);
    expect(model.cymbal!.getWorldPosition(new THREE.Vector3()).distanceTo(center)).toBeLessThan(1e-10);
    hardware.dispose(); disposeModel(model.root);
  });
  it('keeps every procedural playing contact and stationary hardware fixed', () => {
    for (const preset of ['studio', 'vintage', 'electronic'] as const) for (const instrument of ['kick', 'snare', 'tomHigh', 'hihat', 'crash', 'ride'] as Instrument[]) {
      const piece: KitPiece = { id: instrument, label: instrument, position: [.2, instrument === 'kick' ? .08 : 1, .6], radius: .23 };
      const model = createPieceModel(piece, resolvePieceVisual(preset, instrument), preset, [piece]);
      const binding = bindHitResponse(model.root, piece.position);
      expect(binding.fallback).toBe(false);
      model.root.updateMatrixWorld(true);
      const fixed = model.root.children.filter(node => node !== binding.pivot).map(node => ({ node, matrix: node.matrixWorld.clone() }));
      applyHitResponse(binding, evaluateHitResponse(createHitResponseTrack([hit(0)], instrument), .045, settings));
      model.root.updateMatrixWorld(true);
      expect(binding.pivot.localToWorld(new THREE.Vector3()).distanceTo(new THREE.Vector3(...piece.position))).toBeLessThan(1e-9);
      fixed.forEach(({ node, matrix }) => expect(node.matrixWorld.elements).toEqual(matrix.elements));
      expect(binding.pivot.scale.x).toBe(binding.pivot.scale.y);
      disposeModel(model.root);
    }
  });
  it('retains fitted imported geometry at rest and does not include the target marker', () => {
    const root = new THREE.Group(), fit = new THREE.Group(); fit.position.set(.2, .7, -.4); fit.rotation.y = .7; fit.scale.setScalar(.8);
    const model = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); fit.add(model); root.add(fit);
    const marker = new THREE.Mesh(new THREE.RingGeometry(), new THREE.MeshBasicMaterial()); marker.userData.hitResponseRole = 'marker'; root.add(marker);
    root.updateMatrixWorld(true); const before = model.matrixWorld.clone();
    const binding = bindHitResponse(root, [.2, 1.1, -.4], true); root.updateMatrixWorld(true);
    before.elements.forEach((value, index) => expect(model.matrixWorld.elements[index]).toBeCloseTo(value, 12));
    expect(marker.parent).toBe(root); expect(binding.fallback).toBe(true);
    applyHitResponse(binding, { scale: 1.005, tiltX: 0, tiltZ: 0 }); root.updateMatrixWorld(true);
    expect(binding.pivot.localToWorld(new THREE.Vector3()).toArray()).toEqual([.2, 1.1, -.4]);
    disposeModel(root);
  });
});
