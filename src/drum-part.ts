import { readStickFit, type StickFit } from './stick-fit';
import { validEnding } from './ending';
import { validateHitResponse, type HitResponseSettings } from './hit-response';
import { msg } from './i18n';
import { validateKitLayout } from './kit-calibration';
import { bool, choice, readCalibration, readEdits, readSelection, record } from './performance-fields';
import type { Correction, Move } from './performance-analysis';
import type { DrumProject, MotionMode } from './project';
import type { HumanoidCalibration } from './rig-humanoid';
import type { StrokeEdit } from './stroke-analysis';
import { strokeMotions } from './stroke-motion';
import { validTempo } from './tempo-sync';
import type { SyncPoints } from './two-point-sync';
import type { PerformancePlan, PieceId, RigProfile, Selection } from './types';
import type { DrumScene } from './scene';

// Persist the same plan contract as a project. The engine's worker transfer,
// model, recording, file names and camera state never belong in this file.
export const MAX_DRUM_PART_BYTES = 32 * 1024 * 1024;
export const DRUM_PART_VERSION = 1;

export interface DrumPart {
  format: 'drum-vrm-part';
  schemaVersion: 1;
  engineModuleSha256: string;
  midiSha256: string;
  midiBytes: number;
  plan: PerformancePlan;
  motionSha256: string;
  selection: Selection;
  motionMode: MotionMode;
  profile: RigProfile;
  calibration: HumanoidCalibration;
  hitResponse: HitResponseSettings;
  gestures: boolean;
  fixedCymbals?: PieceId[];
  stickFit?: StickFit;
  strokeEdits?: StrokeEdit[];
  correction?: Correction;
  // Only ending validation uses the source tempo. Never feed it to the band clock.
  ending?: { tempo: SyncPoints; moves: Move[] };
}

export function checkPartSize(bytes: number) {
  if (bytes > MAX_DRUM_PART_BYTES)
    throw Error(msg('Drum parts may be up to 32 MiB.', '드럼 파트는 32 MiB까지 지원합니다.'));
}

/** Validate edits against the canonical plan they will control. */
export function readPartSettings(doc: Record<string, unknown>, plan: PerformancePlan) {
  validateKitLayout(plan.kit);
  const selection = readSelection(doc.selection, plan);
  const stickFit = readStickFit(doc.stickFit, doc.motionMode);
  const { strokeEdits, correction } = readEdits(doc, plan);
  const calibration = readCalibration(doc.calibration);
  const { enabled, strength } = validateHitResponse(record(doc.hitResponse) as unknown as HitResponseSettings);
  const hitResponse = { enabled, strength };
  const gestures = bool(doc.gestures);
  const fixed = doc.fixedCymbals ?? [];
  if (!Array.isArray(fixed) || fixed.length > 4 || new Set(fixed).size !== fixed.length)
    throw Error(msg('Invalid cymbal mounts.', '심벌 마운트 설정이 잘못되었습니다.'));
  const fixedCymbals = fixed.map(id => choice(id, ['hihat', 'crash', 'crashRight', 'ride']));
  if (fixedCymbals.some(id => !plan.kit.some(piece => piece.id === id)))
    throw Error(msg('Invalid cymbal mounts.', '심벌 마운트 설정이 잘못되었습니다.'));
  let ending: DrumPart['ending'];
  if (doc.ending !== undefined) {
    const { tempo, moves } = record(doc.ending);
    if (!validTempo(tempo, plan.duration) || !validEnding(moves, tempo, plan.hits.at(-1)?.time ?? NaN))
      throw Error(msg('Invalid ending corrections.', '엔딩 보정 값이 잘못되었습니다.'));
    ending = {
      tempo: tempo.map(({ midi, video }) => ({ midi, video })) as SyncPoints,
      moves: moves.map(({ id, at, hand, target, strength }) => ({ id, at, hand, target, strength })),
    };
  }
  return { selection, calibration, hitResponse, gestures, strokeEdits, correction, ending, fixedCymbals, stickFit };
}

type PartInput = Pick<DrumProject, 'rig' | 'motionMode' | 'stickFit' | 'profile' | 'calibration' | 'selection' |
  'plan' | 'assets' | 'engineModuleSha256' | 'correction' | 'hitResponse' | 'strokeEdits'> & {
  view: Pick<DrumProject['view'], 'gestures'>;
  appearance?: DrumProject['appearance'];
  audio: Pick<DrumProject['audio'], 'tempo' | 'ending'>;
};

export function projectPart(project: PartInput): Omit<DrumPart, 'motionSha256'> {
  const midi = project.assets.find(asset => asset.kind === 'midi');
  if (!midi || !/^[a-f0-9]{64}$/.test(midi.sha256))
    throw Error(msg('Prepare a MIDI performance first.', '먼저 MIDI 연주를 준비해 주세요.'));
  const motionMode = project.rig === 'native' ? 'shared' : project.motionMode ?? 'fitted';
  if (project.rig === 'fbx' && motionMode === 'fitted')
    throw Error(msg('Switch to shared motion before exporting an FBX performance.',
      'FBX 연주는 공통 스켈레톤으로 변경한 후 내보내 주세요.'));
  const { tempo, ending } = project.audio;
  const settings = readPartSettings({
    motionMode,
    stickFit: readStickFit(project.stickFit, motionMode, project.assets.find(a => a.kind === 'vrm')?.sha256 ?? ''),
    selection: project.selection,
    calibration: project.calibration,
    hitResponse: project.hitResponse,
    gestures: project.view.gestures ?? false,
    fixedCymbals: project.appearance?.pieces
      .filter(p => p.settings.source === 'imported' && ['hihat', 'crash', 'crashRight', 'ride'].includes(p.id))
      .map(p => p.id),
    strokeEdits: project.strokeEdits,
    correction: project.correction,
    ending: ending?.length ? { tempo, moves: ending } : undefined,
  }, project.plan);
  return {
    format: 'drum-vrm-part',
    schemaVersion: DRUM_PART_VERSION,
    engineModuleSha256: project.engineModuleSha256,
    midiSha256: midi.sha256,
    midiBytes: midi.bytes,
    plan: project.plan,
    motionMode,
    profile: project.profile,
    ...settings,
  };
}

export function serializeDrumPart(project: PartInput, motionSha256: string) {
  if (!/^[a-f0-9]{64}$/.test(motionSha256))
    throw Error(msg('Finish preparing this performance first.', '현재 연주 준비를 먼저 완료해 주세요.'));
  const part: DrumPart = { ...projectPart(project), motionSha256 };
  const json = JSON.stringify(part);
  checkPartSize(new TextEncoder().encode(json).length);
  return json;
}

/** Both editors feed the same stroke, pedal, accent and ending corrections
 * through DrumScene. The source plan and note times stay immutable. */
export function applyDrumEdits(
  scene: Pick<DrumScene, 'strokeMotions' | 'setCorrections'>,
  plan: PerformancePlan | null,
  edits: StrokeEdit[],
  correction: Correction,
  ending: Move[],
) {
  scene.strokeMotions = plan ? strokeMotions(plan, edits) : [];
  scene.setCorrections(plan, { ...correction, moves: [...correction.moves, ...ending] });
}
