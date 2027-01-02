import { checkPartSize, DRUM_PART_VERSION, projectPart, readPartSettings, type DrumPart } from '../drum-part';
import { msg } from '../i18n';
import { applyKitLayout, sameKitLayout } from '../kit-calibration';
import { choice, readPerformance, record, text } from '../performance-fields';
import { assertSameSource, sha256, textDigest } from '../performance-source';
import { readStickFit } from '../stick-fit';
import { parseProject } from '../project';
import { NativeHumanoidRigAdapter, NATIVE_RIG_ID } from '../rig-humanoid';
import type { PerformancePlan } from '../types';
import type * as Engine from '../wasm/drum_engine';
import type { PartSource } from './drum-import';

type Runtime = Pick<typeof Engine, 'Performance' | 'plan_midi'>;

// The stage sends only the identity of its last validated Rust evaluator.
// The uploaded file cannot supply this reference or a serialized evaluator.
export type AcceptedMotion = Pick<DrumPart, 'motionSha256' | 'motionMode' | 'profile' | 'plan'>;

function readDocument(json: string) {
  checkPartSize(new TextEncoder().encode(json).length);
  let value: unknown;
  try { value = JSON.parse(json); }
  catch { throw Error(msg('Cannot read the drum part JSON.', '드럼 파트 JSON을 읽을 수 없습니다.')); }
  const doc = record(value);
  if ('prepared' in doc || 'workerMemo' in doc)
    throw Error(msg('Choose a saved part or project.', '저장한 파트나 프로젝트를 선택하세요.'));
  if (doc.format === 'drum-vrm-project') {
    // Pure data validation only. No relinking, external files, video or editor.
    const project = parseProject(json);
    return { fields: projectPart(project), layout: project.kit, expected: undefined };
  }
  if (doc.format !== 'drum-vrm-part' || doc.schemaVersion !== DRUM_PART_VERSION)
    throw Error(msg('Select a .drumpart.json or .drumvrm.json file from Drum Studio.',
      'Drum Studio에서 저장한 .drumpart.json 또는 .drumvrm.json 파일을 선택하세요.'));
  const { plan, profile } = readPerformance(doc);
  const expected = text(doc.motionSha256);
  if (!/^[0-9a-f]{64}$/.test(expected))
    throw Error(msg('Export the drum part again.', '드럼 파트를 다시 내보내 주세요.'));
  const fields = {
    engineModuleSha256: doc.engineModuleSha256, midiSha256: doc.midiSha256, midiBytes: doc.midiBytes,
    motionMode: choice(doc.motionMode, ['shared', 'fitted']), plan, profile,
    ...readPartSettings(doc, plan),
  };
  return { fields, layout: plan.kit, expected };
}

/** Shared by the inline import worker and the offline packager. Rebuild the
 * saved plan exactly as EngineClient.restorePlan does, without an autofit. */
export async function convertDrumPart(
  json: string, source: PartSource, midi: Uint8Array<ArrayBuffer> | undefined, engine: Runtime,
  onRestore?: () => void, accepted?: AcceptedMotion,
) {
  if (!midi || !source.midiSha256 || !source.drumTracks?.length)
    throw Error(msg('Prepare the take again with the original MIDI.', '원본 MIDI로 합주를 다시 준비해 주세요.'));
  const { fields, expected, layout } = readDocument(json);
  const { plan, profile, motionMode, selection } = fields;
  if (fields.engineModuleSha256 !== source.wasm)
    throw Error(msg('Export the drum part with the same engine build as this take.',
      '이 합주와 같은 엔진 빌드에서 드럼 파트를 내보내 주세요.'));
  if (fields.midiSha256 !== source.midiSha256 || fields.midiBytes !== midi.byteLength ||
      plan.midiHash !== source.midiHash || await sha256(midi) !== source.midiSha256)
    throw Error(msg('The original MIDI differs. Use the same MIDI in both studios.',
      '원본 MIDI가 다릅니다. 두 스튜디오에서 같은 MIDI를 사용하세요.'));
  if (profile.id !== (motionMode === 'shared' ? NATIVE_RIG_ID : 'vrm1:' + source.models[0]))
    throw Error(msg('Use the same fitted drummer or export with Shared skeleton.',
      '같은 맞춤 드러머를 쓰거나 공통 스켈레톤으로 내보내 주세요.'));
  readStickFit(fields.stickFit, motionMode, source.models[0]);
  const { tracks } = selection;
  if (new Set(tracks).size !== tracks.length || tracks.some(t => !source.drumTracks!.includes(t)))
    throw Error(msg('Select only the drum tracks in this score.', '이 악보의 드럼 트랙만 선택해 주세요.'));
  assertSameSource(JSON.parse(engine.plan_midi(midi, JSON.stringify(selection))), plan);
  if (motionMode === 'shared') {
    const reference = new NativeHumanoidRigAdapter();
    try {
      const measured = reference.setCalibration(fields.calibration, layout);
      if (JSON.stringify(measured) !== JSON.stringify(profile))
        throw Error(msg('The calibrated drummer does not match the saved motion.',
          '보정한 드러머의 체형이 저장된 동작과 다릅니다.'));
    } finally { reference.dispose(); }
  }
  onRestore?.();
  const input = applyKitLayout(plan, layout);
  const rig = JSON.stringify(profile);
  // A project may write geometry keys in a different order than Rust.
  // All physical values must still match exactly, including nested geometry.
  if (accepted && motionMode === accepted.motionMode && rig === JSON.stringify(accepted.profile)
      && (!expected || expected === accepted.motionSha256) && sameKitLayout(input.kit, plan.kit, 0)
      && JSON.stringify(accepted.plan) === JSON.stringify(plan)) {
    const settings = readPartSettings(fields, accepted.plan);
    return { prepared: null, profile, motionMode, ...settings,
      motionSha256: accepted.motionSha256, digest: await textDigest(json) };
  }
  const perf = engine.Performance.from_json_with_profile(JSON.stringify(input), rig);
  try {
    const canonical: PerformancePlan = JSON.parse(perf.plan_json());
    if (plan.engineVersion !== canonical.engineVersion || plan.plannerVersion !== canonical.plannerVersion)
      throw Error(msg('The project uses a different engine version. Prepare the original MIDI again.',
        '프로젝트 엔진 버전이 다릅니다. 원본 MIDI를 다시 준비해 주세요.'));
    const prepared = perf.prepared_json();
    const motionSha256 = await textDigest(prepared);
    if (expected && motionSha256 !== expected)
      throw Error(msg('The rebuilt motion differs from the export. Check and export the part again.',
        '재현한 동작이 원본과 다릅니다. 연주를 확인하고 파트를 다시 내보내 주세요.'));
    const settings = readPartSettings(fields, canonical);
    return { prepared, profile, motionMode, ...settings, motionSha256, digest: await textDigest(json) };
  } finally { perf.free(); }
}

export type DrumTransfer = Awaited<ReturnType<typeof convertDrumPart>>;
