// Bake only the original Studio Groove and reference skeleton. No local model
// or uploaded song is needed by the preview server.
import { initSync, Performance } from '../src/wasm/drum_engine';
import { sourceForPlanning } from '../src/engine-worker-actions';
import { DEFAULT_KIT } from '../src/kit-default';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { createMeasuredInstrumentBody } from '../src/instrument-body';
import { canonicalPieceId, disposeModel, resolvePieceVisual } from '../src/model-procedural';
import { loadDemo } from '../src/demo-catalog';
import { RIG_POSE_FLOATS, type PerformancePlan, type Selection } from '../src/types';
import { songAtOutput } from '../src/studio-time';
import { synthesizePcm } from '../src/audio';
import { planningSettings } from '../src/engine';

async function prepare(wasm: Uint8Array<ArrayBuffer>) {
  initSync({ module: wasm });
  const rig = new NativeHumanoidRigAdapter();
  const profile = rig.getProfile();
  rig.dispose();
  const layout = structuredClone(DEFAULT_KIT);
  for (const piece of layout) {
    if (canonicalPieceId(piece.id) !== piece.id) continue;
    const body = createMeasuredInstrumentBody(piece, resolvePieceVisual('studio', piece.id), 'studio', layout);
    piece.geometry = body.geometry;
    disposeModel(body.root);
  }
  layout.find(p => p.id === 'openHat')!.geometry = structuredClone(layout.find(p => p.id === 'hihat')!.geometry);
  const demo = await loadDemo('studio');
  const bytes = demo.bytes;
  const selection: Selection = { tracks: [1], channel: null, ...demo.selection };
  const plan = sourceForPlanning({ kind: 'plan', bytes, selection, profile, layout });
  const evaluator = Performance.from_json_with_profile(JSON.stringify(plan), JSON.stringify(profile));
  return { evaluator, profile, snapshot: () => ({
    settings: planningSettings(selection, profile, layout), bytes: [...bytes],
    midiHash: plan.midiHash, prepared: evaluator.prepared_json(),
  }) };
}

export async function studioGroove(wasm: Uint8Array<ArrayBuffer>) {
  const { evaluator, snapshot } = await prepare(wasm);
  try { return snapshot(); } finally { evaluator.free(); }
}

export async function bake(wasm: Uint8Array<ArrayBuffer>) {
  const { evaluator, profile, snapshot } = await prepare(wasm);
  try {
    const performance: PerformancePlan = JSON.parse(evaluator.plan_json());
    const audio = synthesizePcm(performance);
    const fps = 60;
    const frames = Math.ceil(audio.duration * fps);
    const poses = new Float32Array(frames * RIG_POSE_FLOATS);
    for (let frame = 0; frame < frames; ++frame) {
      const pose = evaluator.evaluate_rig_at(songAtOutput(frame / fps));
      if (pose.length !== RIG_POSE_FLOATS || !pose.every(Number.isFinite)) throw Error('Invalid demo pose');
      poses.set(pose, frame * RIG_POSE_FLOATS);
    }
    return {
      poses, audio, fps, plan: performance, profile,
      studio: snapshot(),
    };
  } finally { evaluator.free(); }
}
