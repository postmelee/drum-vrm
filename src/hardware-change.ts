import { applyKitHardwarePreset, kitHardwarePreset, type KitHardwarePresetId } from './kit-layout-presets';
import { fittedCalibration, prepareAutomaticFit } from './automatic-fit';
import { msg } from './i18n';
import type { HumanoidCalibration } from './rig-humanoid';
import type { KitFitProposal, KitPiece, RigProfile } from './types';

export interface DrumSetup { seat: HumanoidCalibration; kit: KitPiece[] }
export interface HardwareSnapshot extends DrumSetup {
  baseline: KitPiece[];
  undoFit: DrumSetup | null;
  proposal: KitFitProposal | null;
  state: string;
  details: string;
  calibrationMessage: string;
}

// A support edit never replaces an asset. The scene retains ownership of the
// visuals and files. Replacing those dimensions retires the snapshot.
export class HardwareHistory {
  private previous: HardwareSnapshot | null = null;
  private edited = false;
  get available() { return !!this.previous; }
  get includesEdits() { return this.available && this.edited; }
  remember(snapshot: HardwareSnapshot) {
    this.previous = structuredClone(snapshot);
    this.edited = false;
  }
  adjusted() { if (this.previous) this.edited = true; }
  clear() { this.previous = null; this.edited = false; }

  // Explicit undo includes subsequent manual edits. Reselecting a mount must
  // never implicitly discard a change to the seat, palm, pedals or targets.
  restore(preset?: KitHardwarePresetId) {
    if (!this.previous || (preset && (this.edited || kitHardwarePreset(this.previous.kit) !== preset))) return null;
    return structuredClone(this.previous);
  }
}

export async function prepareHardwareChange(
  previous: HardwareSnapshot, preset: KitHardwarePresetId,
  measure: (kit: KitPiece[]) => KitPiece[],
  profile: (seat: HumanoidCalibration, kit: KitPiece[]) => RigProfile,
  fit: (profile: RigProfile, kit: readonly KitPiece[]) => Promise<KitFitProposal>,
) {
  // Fit from the accepted seat and measured kit. The manual reference used by
  // subsequent explicit fits is separate and never learns a fitted translation.
  const requested = measure(applyKitHardwarePreset(previous.kit, preset));
  const result = await prepareAutomaticFit(profile(previous.seat, requested), requested, previous.kit, fit, { requireComplete: true });
  const kit = measure(result.kit);
  if (kitHardwarePreset(kit) !== preset) throw new Error(msg('Hardware layout was not applied. The previous setup is restored.', '하드웨어 배치를 적용하지 못했습니다. 이전 설정으로 복원합니다.'));
  return {
    seat: fittedCalibration(previous.seat, result), kit, result,
    baseline: applyKitHardwarePreset(previous.baseline, preset),
  };
}
