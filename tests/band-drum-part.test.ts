import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { readStickFit, verifyStickFit } from '../src/stick-fit';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { applyDrumEdits, checkPartSize, MAX_DRUM_PART_BYTES, serializeDrumPart } from '../src/drum-part';
import { openDrumPart, type PartSource } from '../src/band/drum-import';
import { convertDrumPart } from '../src/band/part-conversion';
import { sha256, textDigest } from '../src/performance-source';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import type { PerformancePlan, Selection } from '../src/types';
import * as engine from '../src/wasm/drum_engine';
import { WASM_SHORT_PLAN_MS } from './wasm-integration';

// Independently authored four-hit drum exercise. Nonadjacent hits leave room
// to insert a stroke and force one hand without changing either clock.
const track = [0, 0x99, 38, 94, 24, 0x89, 38, 0,
  0x87, 40, 0x99, 38, 88, 24, 0x89, 38, 0,
  0x87, 40, 0x99, 36, 96, 24, 0x89, 36, 0,
  0x87, 40, 0x99, 38, 90, 24, 0x89, 38, 0, 0x87, 40, 0xff, 47, 0];
const midi = new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,0,0,0,track.length,...track]);
let json: string, source: PartSource, plan: PerformancePlan;
const times = [-0.25, 0, 0.15, 0.972, 1, 2, 2.9, 3, 3.12];
let poses: Float32Array[];

beforeAll(async () => {
  const wasm = new Uint8Array(readFileSync(new URL('../src/wasm/drum_engine_bg.wasm', import.meta.url)));
  engine.initSync({ module: wasm });
  const rig = new NativeHumanoidRigAdapter();
  const selection: Selection = {
    tracks: [0], channel: 9, mappingProfile: 'gm', countInNote75: false,
    hihatOpenness: 0.35, hihatPolicy: 'literal',
  };
  const unedited: PerformancePlan = JSON.parse(engine.plan_midi(midi, JSON.stringify(selection)));
  selection.omittedSourceEventIds = [unedited.hits[2].sourceEventId!];
  selection.handOverrides = { [unedited.hits[1].sourceEventId!]: 1 };
  const calibration = { ...rig.getCalibration(), seatHeight: 0.785 };
  const profile = rig.setCalibration(calibration, unedited.kit);
  const perf = engine.Performance.from_json_with_profile(
    engine.plan_midi(midi, JSON.stringify(selection)), JSON.stringify(profile),
  );
  try {
    plan = JSON.parse(perf.plan_json());
    poses = times.map(t => perf.evaluate_rig_at(t));
    const id = plan.hits[0].sourceEventId!;
    const midiSha256 = await sha256(midi);
    source = { midiSha256, drumTracks: [0], midiHash: plan.midiHash!, models: ['f'.repeat(64)], wasm: await sha256(wasm) };
    const doc = {
      plan, profile, calibration, selection, engineModuleSha256: source.wasm, rig: 'native' as const,
      assets: [{ kind: 'midi' as const, name: 'private-input.mid', sha256: midiSha256, bytes: midi.length }],
      strokeEdits: [{ id, choice: 'flam' as const, gap: 48, strength: 76 }],
      correction: { accents: [{ id, value: 33, bounce: -9 }], moves: [] },
      view: { gestures: false, theme: 'dark' }, hitResponse: { enabled: true, strength: 0.45 },
      audio: { ending: undefined, offsetSeconds: 0.625 }, camera: { name: 'solo-camera' },
    };
    json = serializeDrumPart(doc, await textDigest(perf.prepared_json()));
  } finally { perf.free(); rig.dispose(); }
}, WASM_SHORT_PLAN_MS);

describe('portable drum performance', () => {
  it('transfers the installed motion, hand change, omission, calibrated kit and presentation controls', async () => {
    expect(json).not.toMatch(/private-input|solo-camera|offsetSeconds|"assets"|"view"|prepared|workerMemo/);
    const saved = JSON.parse(json);
    expect(saved.plan).toEqual(plan);
    const transfer = await convertDrumPart(json, source, midi, engine);
    expect(transfer.motionSha256).toBe(saved.motionSha256);
    expect(transfer.digest).toBe(await textDigest(json));
    await expect(openDrumPart({ ...transfer, prepared: '{}' }, source, engine)).rejects.toThrow();
    const part = await openDrumPart(transfer, source, engine);
    try {
      expect(part.plan).toEqual(plan);
      expect(part.plan.hits).toHaveLength(3);
      expect(part.plan.hits[1].limb).toBe(1);
      expect(part.calibration.seatHeight).toBe(0.785);
      expect(part.selection.hihatOpenness).toBe(0.35);
      expect(part.gestures).toBe(false);
      expect(part.hitResponse.strength).toBe(0.45);
      for (const i of [8,4,1,6,0,2,3,5,7,8,0,4])
        expect(part.perf.evaluate_rig_at(times[i])).toEqual(poses[i]);
      const scene = { setCorrections: vi.fn(), strokeMotions: [] };
      applyDrumEdits(scene, part.plan, part.strokeEdits!, part.correction!, []);
      expect(scene.strokeMotions).toMatchObject([{ gap: 48, strength: 76, choice: 'flam' }]);
      expect(scene.setCorrections).toHaveBeenCalledWith(plan, {
        moves: [], accents: [{ id: plan.hits[0].sourceEventId, value: 33, bounce: -9 }],
      });
    } finally { part.perf.free(); }
  });

  it('reads an existing solo project without following any model or recording references', async () => {
    const saved = JSON.parse(json);
    const project = {
      format: 'drum-vrm-project', schemaVersion: 1,
      engineModuleSha256: source.wasm, rig: 'native',
      assets: [{ kind: 'midi', name: 'private-input.mid', sha256: source.midiSha256, bytes: midi.length },
        { kind: 'drumPart', pieceId: 'hihat', name: 'owner.glb', sha256: 'd'.repeat(64), bytes: 128 }],
      view: { theme: 'dark', background: '#000000', skeleton: true, model: true, character: true, timelineZoom: 1 },
      camera: { view: 'stage', position: [1, 1, 2], target: [0, 1, 1], fov: 38, near: .02 },
      audio: { source: 'synthesized', offsetSeconds: .625, volume: .7 },
      outputTime: 1, plan, kit: plan.kit, profile: saved.profile, selection: saved.selection,
      calibration: saved.calibration, strokeEdits: saved.strokeEdits, correction: saved.correction,
      hitResponse: saved.hitResponse, appearance: {
        preset: 'studio', pieces: plan.kit.filter(p => !['openHat', 'pedalHat'].includes(p.id)).map(p => ({
          id: p.id, settings: { finish: '#111111', model: 'standard', scale: 1, rotation: 0,
            source: p.id === 'hihat' ? 'imported' : 'procedural' },
        })),
      },
    };
    const result = await convertDrumPart(JSON.stringify(project), source, midi, engine);
    expect(result.motionSha256).toBe(saved.motionSha256);
    expect(result.fixedCymbals).toEqual(['hihat']);
    const rekeyed = project.kit.map(piece => Object.fromEntries(Object.entries(piece).reverse()));
    const accepted = { plan, profile: saved.profile, motionMode: result.motionMode, motionSha256: result.motionSha256 };
    const reopen = () => convertDrumPart(JSON.stringify({ ...project, kit: rekeyed }),
      source, midi, engine, undefined, accepted);
    expect((await reopen()).prepared).toBeNull();
    // Even a sub-nanometre difference allowed during project relinking must
    // not be treated as the exact same physical layout by the reuse check.
    rekeyed[0].radius += 1e-12;
    expect((await reopen()).prepared).toEqual(expect.any(String));
    expect(result.gestures).toBe(false);
    const vrm = source.models[0];
    const stickFit = await verifyStickFit('vrm1:' + vrm, [], 0);
    const adjusted = { ...project, stickFit, motionMode: 'shared', rig: 'vrm',
      assets: [...project.assets, { kind: 'vrm', name: 'owner.vrm', sha256: vrm, bytes: 32 }] };
    expect((await convertDrumPart(JSON.stringify(adjusted), source, midi, engine)).stickFit).toEqual(stickFit);
    await expect(convertDrumPart(JSON.stringify({ ...project, stickFit }), source, midi, engine)).rejects.toThrow();
    expect(result.strokeEdits).toEqual(saved.strokeEdits);
    expect(JSON.stringify(result)).not.toMatch(/owner\.glb|private-input|offsetSeconds|"assets"|"camera"/);
    await expect(convertDrumPart(JSON.stringify({ ...project, kit: [] }), source, midi, engine)).rejects.toThrow();
  }, WASM_SHORT_PLAN_MS);

  it('reuses only an identical installed motion and reapplies all presentation edits', async () => {
    const prior = await convertDrumPart(json, source, midi, engine);
    const installed = await openDrumPart(prior, source, engine);
    const document = JSON.parse(json);
    document.correction.accents[0].value = 46;
    document.hitResponse.strength = 0.7;
    document.gestures = true;
    const changed = JSON.stringify(document);
    const rebuild = vi.spyOn(engine.Performance, 'from_json_with_profile');
    const restore = vi.spyOn(engine.Performance, 'from_prepared_json');
    try {
      const next = await convertDrumPart(changed, source, midi, engine, undefined, installed);
      expect(next.prepared).toBeNull();
      await expect(openDrumPart(next, source, engine)).rejects.toThrow();
      await expect(openDrumPart({ ...next, motionSha256: '0'.repeat(64) }, source, engine, installed)).rejects.toThrow();
      const updated = await openDrumPart(next, source, engine, installed);
      expect(updated.perf).toBe(installed.perf);
      expect(updated.correction?.accents[0].value).toBe(46);
      expect(restore).not.toHaveBeenCalled();
      expect(rebuild).not.toHaveBeenCalled();
      expect(next.motionSha256).toBe(prior.motionSha256);
      expect(next.digest).not.toBe(prior.digest);
      expect(next.correction?.accents[0].value).toBe(46);
      expect(next.hitResponse.strength).toBe(.7);
      expect(next.gestures).toBe(true);
      const other = { ...installed, motionSha256: '0'.repeat(64) };
      expect((await convertDrumPart(changed, source, midi, engine, undefined, other)).digest).toBe(next.digest);
      expect(rebuild).toHaveBeenCalledOnce();
      document.plan.hits[0].time += .15;
      await convertDrumPart(JSON.stringify(document), source, midi, engine, undefined, installed).catch(() => {});
      expect(rebuild).toHaveBeenCalledTimes(2);
      await expect(convertDrumPart(JSON.stringify({ ...document, prepared: prior.prepared }),
        source, midi, engine, undefined, installed)).rejects.toThrow();
    } finally { rebuild.mockRestore(); restore.mockRestore(); installed.perf.free(); }
  }, WASM_SHORT_PLAN_MS);

  it('replays only verified free-flight paths for the accepted VRM', async () => {
    const axis = new Vector3(.6, 0, .8);
    const turn = { hand: 0, pivot: 1, axis, angle: .08, start: .2, enter: .3, exit: .31, end: .41 };
    const vrm = source.models[0], model = 'vrm1:' + vrm;
    const stickFit = await verifyStickFit(model, [turn], 0);
    const file = { ...JSON.parse(json), stickFit };
    const converted = await convertDrumPart(JSON.stringify(file), source, midi, engine);
    expect(converted.stickFit).toEqual(stickFit);
    expect(Object.keys(converted.stickFit!).sort()).toEqual(['pathsSha256', 'vrmSha256']);
    await expect(verifyStickFit(model, [{ ...turn, axis: axis.clone() }], 0, stickFit)).resolves.toEqual(stickFit);
    await expect(verifyStickFit(model, [{ ...turn, hand: 1 }], 0, stickFit)).rejects.toThrow();
    await expect(verifyStickFit(model, [{ ...turn, pinTip: true }], 0, stickFit)).rejects.toThrow();
    await expect(verifyStickFit(model, [turn], 1, stickFit)).rejects.toThrow();
    await expect(convertDrumPart(JSON.stringify(file), { ...source, models: ['0'.repeat(64)] }, midi, engine)).rejects.toThrow();
    expect(() => readStickFit(stickFit, 'fitted', vrm)).toThrow();
    expect(() => readStickFit({ ...stickFit, pathsSha256: 'bad' }, 'shared', vrm)).toThrow();
    expect(readStickFit(undefined, 'shared')).toBeUndefined();
  }, WASM_SHORT_PLAN_MS);

  it('keeps the score-time ending and excludes recording and camera metadata', async () => {
    const saved = JSON.parse(json);
    saved.ending = {
      tempo: [{ midi: 0, video: .25 }, { midi: 3, video: 3.25 }],
      moves: [{ id: 'ending-3400000', hand: 3, target: 'kick', strength: 80, at: 3.4 }],
    };
    const transfer = await convertDrumPart(JSON.stringify(saved), source, midi, engine);
    expect(transfer.ending).toEqual(saved.ending);
    const scene = { setCorrections: vi.fn(), strokeMotions: [] };
    applyDrumEdits(scene, plan, transfer.strokeEdits!, transfer.correction!, transfer.ending!.moves);
    expect(scene.setCorrections).toHaveBeenCalledWith(plan, { ...saved.correction, moves: saved.ending.moves });
    expect(transfer.motionSha256).toBe(saved.motionSha256);
    expect(plan.hits.at(-1)?.time).toBe(3);
  }, WASM_SHORT_PLAN_MS);

  it('rejects other songs, rigs, engines, track sets and stale takes', async () => {
    const bytes = midi.slice();
    bytes[25] ^= 1;
    for (const variant of [
      { midiSha256: '0'.repeat(64) }, { midiHash: 'different' }, { wasm: 'other-engine' },
      { drumTracks: [1] }, { drumTracks: undefined },
    ]) await expect(convertDrumPart(json, { ...source, ...variant }, midi, engine)).rejects.toThrow();
    await expect(convertDrumPart(json, source, bytes, engine)).rejects.toThrow();
    await expect(convertDrumPart(json, source, undefined, engine)).rejects.toThrow();
    expect(() => checkPartSize(MAX_DRUM_PART_BYTES + 1)).toThrow();
  });

  it('requires a versioned plan, repeatable motion, consistent interpretation and safe corrections', async () => {
    const base = JSON.parse(json);
    const changed = [
      { format: 'drum-vrm-project' }, { schemaVersion: 2 }, { motionMode: 'fitted' },
      { plan: undefined }, { plan: { ...base.plan, schemaVersion: -1 } },
      { motionSha256: '0'.repeat(64) }, { motionSha256: undefined },
      { prepared: '{}' }, { workerMemo: '{}' }, { midiBytes: midi.length + 1 }, { gestures: 1 },
      { selection: { ...base.selection, channel: 1 } }, { selection: { ...base.selection, handOverrides: {} } },
      { hitResponse: { enabled: true, strength: 2 } }, { calibration: { ...base.calibration, seatForward: 1 } },
      { strokeEdits: [{ ...base.strokeEdits[0], gap: -8 }] },
      { correction: { moves: [], accents: [{ id: 'unknown', value: 18, bounce: 0 }] } },
      { ending: { moves: [], tempo: [] } }, { fixedCymbals: ['kick'] }, { fixedCymbals: ['ride', 'ride'] },
      { calibration: { ...base.calibration, seatHeight: .68 } },
      { selection: { ...base.selection, tracks: [0, 0] } },
    ];
    for (const edit of changed)
      await expect(convertDrumPart(JSON.stringify({ ...base, ...edit }), source, midi, engine)).rejects.toThrow();
    await expect(convertDrumPart('[', source, midi, engine)).rejects.toThrow();
  });
});
