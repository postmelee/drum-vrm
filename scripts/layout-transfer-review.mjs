// Compare two local engines using the measured kits and profiles in studio saves.
// Usage and input format: docs/verification/layout-transfer-matrix.md
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import * as demos from '../src/demo.ts';
import { reviewStudy, preservesArrangement } from './lib/review-studies.mjs';
import { motionValidity } from './lib/review-motion-metrics.mjs';
import {
  assertSameScore, comparePlans, screenTransfers, screenChanges, transferMotion, impactSteps, maxFrameStepMm, impactClearance, wristTrack, wristDifference,
} from './lib/review-transfers.mjs';

const [beforePath, afterPath, file, ...extra] = process.argv.slice(2);
if (!file || extra.length) throw Error('Usage: node scripts/layout-transfer-review.mjs <before-wasm-dir> <after-wasm-dir> <matrix.json>');
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const local = path => resolve(dirname(file), path);
const matrix = json(file);
const idOf = entry => typeof entry === 'string' ? entry : entry?.id;
for (const key of ['studies', 'setups']) {
  const ids = matrix[key]?.map(idOf);
  assert(ids?.length && ids.every(id => typeof id === 'string' && id.trim()) && new Set(ids).size === ids.length,
    'Expected unique, nonempty ' + key);
}

if (matrix.impactSteps !== undefined) {
  assert.equal(typeof matrix.impactSteps, 'boolean', 'Expected a boolean impactSteps flag');
}
if (matrix.wristSensitivity !== undefined) {
  assert.equal(typeof matrix.wristSensitivity, 'boolean', 'Expected a boolean wristSensitivity flag');
  if (matrix.wristSensitivity) {
    assert(Array.isArray(matrix.models) && matrix.models.length, 'Wrist sensitivity needs shared models');
  }
}

if (matrix.probes !== undefined) {
  assert(matrix.models && matrix.probes && typeof matrix.probes === 'object' && !Array.isArray(matrix.probes),
    'Probes need a model list and a map of study IDs to times');
  for (const [id, times] of Object.entries(matrix.probes)) {
    assert(matrix.studies.some(s => idOf(s) === id), 'Unknown probe study ' + id);
    assert(Array.isArray(times) && times.length && times.every(Number.isFinite), 'Expected probe times in seconds');
  }
}

async function engine(directory) {
  const wasm = await import(pathToFileURL(resolve(directory, 'drum_engine.js')));
  const module = readFileSync(resolve(directory, 'drum_engine_bg.wasm'));
  wasm.initSync({ module });
  return { wasm, hash: sha256(module) };
}

function loadStudy(entry, wasm) {
  if (typeof entry === 'string') return reviewStudy(entry, demos, wasm);
  const { id, midi, selection } = entry;
  assert(typeof midi === 'string' && selection && typeof selection === 'object', 'Missing MIDI or selection for ' + id);
  const bytes = readFileSync(local(midi));
  const source = JSON.parse(wasm.plan_midi(bytes, JSON.stringify(selection)));
  assert(source.hits.length > 0, 'No arranged hits in ' + id);
  return { id, bytes, selection, source };
}

function run(wasm, study, setup, reference, shared, track) {
  const { kit, profile } = setup;
  const targets = new Map(kit.map(p => [p.id, p.position]));
  assert.equal(targets.size, kit.length, 'Duplicate kit piece');
  const hits = study.source.hits.map(hit => {
    const target = targets.get(hit.pieceId);
    assert(target, 'Missing target ' + hit.pieceId);
    return { ...hit, target };
  });
  const input = { ...study.source, kit, hits };
  const player = wasm.Performance.from_json_with_profile(JSON.stringify(input), JSON.stringify(profile));
  try {
    const plan = JSON.parse(player.plan_json());
    assert.deepEqual(plan.kit, kit, 'Planner changed the requested layout');
    assert(preservesArrangement(study, plan), 'Arrangement changed for ' + study.id);
    assertSameScore(study.source, plan);
    const { transfers, belowThreshold } = screenTransfers(plan.hits, reference?.summary.transfers);
    const events = [...transfers, ...belowThreshold];
    const replay = wasm.Performance.from_prepared_json(player.prepared_json(), plan.midiHash, JSON.stringify(profile));
    const poses = new Map();
    const at = time => {
      if (!poses.has(time)) poses.set(time, player.evaluate_rig_at(time));
      return poses.get(time);
    };
    let steps;
    try {
      assert.deepEqual(JSON.parse(replay.plan_json()), plan);
      for (const hit of plan.hits) at(hit.time);
      for (const event of events) at((event.start + event.end) / 2);
      if (matrix.impactSteps) steps = impactSteps(plan.hits, at);
      for (const time of [...poses.keys()].sort((a, b) => b - a)) {
        assert.deepEqual(replay.evaluate_rig_at(time), poses.get(time), 'Pose changed on reverse replay');
      }
    } finally {
      replay.free();
    }
    const measure = event => ({
      ...event, ...transferMotion(player, event), maxFrameStepMm: maxFrameStepMm(player, event),
    });
    const summary = {
      planner: plan.plannerVersion, hits: plan.hits.length, contacts: plan.contactEvents.length,
      unassigned: plan.hits.filter(hit => hit.limb == null).length, replayed: poses.size,
      blockers: motionValidity(plan).blockingDiagnostics.map(d => d.code),
      impacts: impactClearance(player, plan.hits), impactSteps: steps,
      transfers: transfers.map(measure), belowThreshold: belowThreshold.map(measure),
    };
    if (shared) {
      const times = Object.hasOwn(matrix.probes ?? {}, study.id) ? matrix.probes[study.id] : [];
      summary.models = shared.measure(player, plan, setup, events, times, matrix.wristSensitivity);
    }
    return { plan, summary, wrists: track ? wristTrack(player, plan) : undefined };
  } finally {
    player.free();
  }
}

const setups = matrix.setups.map(({ id, project }) => {
  const { kit, profile, motionMode, calibration, hitResponse, appearance } = json(local(project));
  assert(kit && profile, 'Expected a measured setup in ' + id);
  return { id, kit, profile, motionMode, calibration, hitResponse, appearance };
});
const before = await engine(beforePath), after = await engine(afterPath);
for (const { id, kit } of setups) {
  for (const { wasm } of [before, after]) {
    const { unresolvedPieceIds } = JSON.parse(wasm.kit_geometry(JSON.stringify(kit)));
    assert.deepEqual(unresolvedPieceIds, [], 'Unresolved hardware in ' + id + ': ' + unresolvedPieceIds);
  }
}
const report = {
  engines: [before.hash, after.hash],
  setups: setups.map(({ id, kit, profile, motionMode }) => ({
    id, motionMode, kitHash: sha256(JSON.stringify(kit)), profileHash: sha256(JSON.stringify(profile)),
  })),
  studies: [],
};
const sameBody = setups.map(s => isDeepStrictEqual(s.profile, setups[0].profile));
const compareLayouts = sameBody.slice(1).some(Boolean);
const shared = matrix.models
  ? await (await import('./lib/review-shared-transfers.mjs')).openSharedReview(matrix.models)
  : null;
try {
  for (const entry of matrix.studies) {
    const a = loadStudy(entry, before.wasm), b = loadStudy(entry, after.wasm);
    assert.equal(sha256(a.bytes), sha256(b.bytes));
    assert.deepEqual(a.selection, b.selection);
    const rows = [];
    let baseline;
    for (const [index, setup] of setups.entries()) {
      const sameProfile = sameBody[index];
      const track = compareLayouts && sameProfile;
      const reference = sameProfile ? baseline : undefined;
      const old = run(before.wasm, a, setup, reference?.old, shared, track);
      const current = run(after.wasm, b, setup, reference?.current, shared, track);
      const row = {
        setup: setup.id, before: old.summary, after: current.summary,
        comparison: comparePlans(old.plan, current.plan),
        screenChanges: screenChanges(old.summary.transfers, current.summary.transfers),
      };
      // A different profile changes the question. Never pool a body change
      // with a layout edit or treat the shared reference as a measured VRM.
      if (!baseline) baseline = { old, current };
      else if (sameProfile) {
        row.fromFirst = {
          before: comparePlans(baseline.old.plan, old.plan),
          screenBefore: screenChanges(baseline.old.summary.transfers, old.summary.transfers),
          after: comparePlans(baseline.current.plan, current.plan),
          screenAfter: screenChanges(baseline.current.summary.transfers, current.summary.transfers),
          wristsBefore: wristDifference(baseline.old.wrists, old.wrists),
          wristsAfter: wristDifference(baseline.current.wrists, current.wrists),
        };
      }
      rows.push(row);
    }
    report.studies.push({ id: a.id, sha256: sha256(a.bytes), selection: a.selection, rows });
  }
} finally {
  await shared?.close();
}
console.log(JSON.stringify(report, null, 2));
