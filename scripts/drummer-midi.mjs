// Reproducible public performance checks. See docs/research/drummer-midi.md.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { inspectedClearancePassed, MOTION_BLOCKERS } from '../src/review-clearance.ts';

// Groove MIDI Dataset v1.0.0, Google LLC, CC BY 4.0. Complete files and
// independent counts of positive-velocity note-ons before interpretation.
const quick = [
  ['drummer1/session2/166_afrocuban-rhumba_110_fill_4-4.mid', 11],
  ['drummer7/session3/31_hiphop_67_fill_4-4.mid', 40],
  ['drummer1/session1/60_jazz_125_fill_4-4.mid', 20],
  ['drummer1/session2/34_punk_128_beat_4-4.mid', 75],
  ['drummer3/session1/5_rock_105_beat_4-4.mid', 132],
  ['drummer7/eval_session/2_funk-groove2_105_beat_4-4.mid', 254],
  ['drummer1/eval_session/7_pop-groove7_138_beat_4-4.mid', 210],
  ['drummer8/eval_session/7_pop-groove7_138_beat_4-4.mid', 197],
];
const full = [['drummer5/session1/8_latin-venezuelan-merengue_162_beat_5-8.mid', 1641]];
// Freedoom v0.13.0. Whole arrangements, one GM drum track in each.
// Store only input identities here. Credits and retrieval instructions are in docs/research.
const songs = [
  ['d_dm25.mid', 1260, 4, '36114b22c4bd9882a44814388f538ce452f2833c1a270c508362a6ce9a6f48fe'],
  ['d_e4m6.mid', 677, 2, 'c9c1409062221a4784b27607f804c406200b362fbe54dc822937d05690fd728e'],
  ['d_dm06.mid', 978, 8, 'b5c36856d742fef76077553bc1c29b01daa3969ffaf156a6099c53f06f41a48c'],
];
const [path, suite, engine = 'src/wasm'] = process.argv.slice(2);
if (!path || !['quick', 'full', 'songs'].includes(suite) || process.argv.length > 5) {
  throw Error('Usage: node scripts/drummer-midi.mjs <GMD zip> quick|full [wasm-directory] or <Freedoom musics directory> songs [wasm-directory]');
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const archiveSha256 = suite === 'songs' ? undefined : hash(readFileSync(path));
if (suite !== 'songs') assert.equal(archiveSha256, '651cbc524ffb891be1a3e46d89dc82a1cecb09a57c748c7b45b844c4841dcc1e');
const wasm = await import(pathToFileURL(resolve(engine, 'drum_engine.js')));
const binary = readFileSync(resolve(engine, 'drum_engine_bg.wasm'));
wasm.initSync({ module: binary });
const selection = { channel: 9, mappingProfile: suite === 'songs' ? 'gm' : 'logicDkdGm', countInNote75: false, hihatPolicy: 'literal' };

// Match the measured native Studio reference used in tests/demo.test.ts.
async function nativeSetup(kit) {
  const vite = await createServer({
    configFile: false, cacheDir: resolve('.local/drummer-midi-vite'), logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom',
  });
  try {
    const [native, bodies, models, automaticFit] = await Promise.all(
      ['rig-humanoid', 'instrument-body', 'model-procedural', 'automatic-fit'].map(name => vite.ssrLoadModule(`/src/${name}.ts`)));
    const rig = new native.NativeHumanoidRigAdapter();
    try {
      for (const piece of kit) {
        if (['openHat', 'pedalHat'].includes(piece.id)) continue;
        const built = bodies.createMeasuredInstrumentBody(piece, models.resolvePieceVisual('studio', piece.id), 'studio', kit);
        try { piece.geometry = built.geometry; } finally { models.disposeModel(built.root); }
      }
      kit.find(p => p.id === 'openHat').geometry = structuredClone(kit.find(p => p.id === 'hihat').geometry);
      const seat = rig.getCalibration(), profile = rig.setCalibration(seat, kit);
      const proposal = JSON.parse(wasm.fit_kit(JSON.stringify(profile), JSON.stringify(kit)));
      assert.equal(proposal.complete, true, 'Incomplete reference layout');
      const fitted = automaticFit.fittedCalibration(seat, { kit: proposal.kit, proposal, applied: true, message: '' });
      return { kit: proposal.kit, profile: rig.setCalibration(fitted, proposal.kit) };
    } finally { rig.dispose(); }
  } finally { await vite.close(); }
}

const hz = 120, dt = 15 / 3840;
function sample(run, plan) {
  const gaps = Object.fromEntries(['toolPair', 'toolEquipment', 'upperBodyCore'].map(key =>
    [key, { intersections: 0, minimumMeters: Infinity, minimumTime: null }]));
  const first = -Math.round(plan.preRoll * hz), last = Math.ceil((plan.duration + plan.tail) * hz);
  for (let tick = first; tick <= last; tick++) {
    const time = tick / hz, inspection = JSON.parse(run.inspect_pose_at(time));
    for (const [key, gap] of Object.entries(gaps)) {
      const value = inspection[key + 'ClearanceMeters'];
      assert(Number.isFinite(value));
      if (!inspectedClearancePassed(value)) gap.intersections++;
      if (value < gap.minimumMeters) Object.assign(gap, { minimumMeters: value, minimumTime: time });
    }
  }
  // Absolute vector change in velocity around each assigned hand impact.
  const changes = { elbow: [], wrist: [] };
  for (const { time, limb } of plan.hits) {
    if (limb !== 0 && limb !== 1) continue;
    const [before, at, after] = [time - dt, time, time + dt].map(t => run.evaluate_rig_at(t));
    for (const [joint, offset] of [['elbow', 3], ['wrist', 6]]) {
      const i = 12 * limb + offset;
      const value = Math.hypot(...[i, i + 1, i + 2].map(k => before[k] + after[k] - 2 * at[k])) / dt;
      assert(Number.isFinite(value));
      changes[joint].push({ value, time, limb });
    }
  }
  const summarize = values => {
    values.sort((a, b) => a.value - b.value);
    return { count: values.length, p95: values[Math.ceil(values.length * .95) - 1].value, peak: values.at(-1) };
  };
  return { samples: last - first + 1, gaps, elbowDeltaV: summarize(changes.elbow), wristDeltaV: summarize(changes.wrist) };
}

function review(file, noteOns, bytes, source, setup) {
  const input = structuredClone(source);
  input.kit = setup.kit;
  for (const hit of input.hits) hit.target = [...input.kit.find(p => p.id === hit.pieceId).position];
  const start = performance.now();
  const run = wasm.Performance.from_json_with_profile(JSON.stringify(input), JSON.stringify(setup.profile));
  const prepareMs = performance.now() - start;
  try {
    const plan = JSON.parse(run.plan_json());
    assert.deepEqual(plan.sourceEvents, source.sourceEvents);
    const notes = plan.sourceEvents.filter(e => e.message.kind === 'noteOn' && e.message.velocity > 0);
    assert.equal(notes.length, noteOns);
    assert.deepEqual(plan.hits.map(h => [h.sourceEventId, h.tick, h.timeUs, h.note, h.velocity]),
      notes.map(e => [e.id, e.tick, e.timeUs, e.message.key, e.message.velocity]));
    for (const hit of plan.hits) assert(Math.abs(hit.time - hit.timeUs / 1e6) < 1e-9);
    const diagnostics = {};
    for (const { code } of plan.diagnostics) diagnostics[code] = (diagnostics[code] ?? 0) + 1;
    return {
      file, midiSha256: hash(bytes), plannerVersion: plan.plannerVersion, duration: plan.duration, prepareMs, noteOns,
      softSnare: plan.hits.filter(h => [38, 40].includes(h.note) && h.velocity < 45).length,
      sideStick: plan.hits.filter(h => h.note === 37).length,
      cc4: plan.sourceEvents.filter(e => e.message.kind === 'controller' && e.message.controller === 4).length,
      unassigned: plan.hits.filter(h => h.limb == null).length,
      assignmentSha256: hash(JSON.stringify(plan.hits.map(h => h.limb))),
      blockers: plan.diagnostics.filter(d => MOTION_BLOCKERS.has(d.code)).length, diagnostics,
      diagnosticDetails: plan.diagnostics,
      ...sample(run, plan),
    };
  } finally { run.free(); }
}
const results = [];
let setup;
for (const [file, noteOns, track = 0, expected] of { quick, full, songs }[suite]) {
  const bytes = suite === 'songs' ? readFileSync(resolve(path, file))
    : execFileSync('unzip', ['-p', resolve(path), 'groove/' + file]);
  if (expected) assert.equal(hash(bytes), expected, file);
  const source = JSON.parse(wasm.plan_midi(bytes, JSON.stringify({ ...selection, tracks: [track] })));
  setup ??= await nativeSetup(structuredClone(source.kit));
  results.push({ track, ...review(file, noteOns, bytes, source, setup) });
}
console.log(JSON.stringify({
  suite, archiveSha256, runnerSha256: hash(readFileSync(new URL(import.meta.url))),
  wasmSha256: hash(binary), setupSha256: hash(JSON.stringify(setup)),
  selection, hz, deltaVHalfWindow: dt, results,
}, null, 2));
