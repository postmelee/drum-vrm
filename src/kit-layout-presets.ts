import { validateKitLayout } from './kit-calibration';
import type { KitPiece, PerformancePlan } from './types';

/** Physical support choice, independent of shell appearance or accepted fit. */
export type KitHardwarePresetId = 'floor-legs' | 'suspended-floor';

export function kitHardwarePreset(kit: readonly KitPiece[]): KitHardwarePresetId | 'custom' {
  const mount = kit.find(piece => piece.id === 'tomLow')?.mount;
  return !mount ? 'floor-legs' : mount.kind === 'standClamp' && mount.supportPieceId === 'ride' ? 'suspended-floor' : 'custom';
}

export function applyKitHardwarePreset(kit: readonly KitPiece[], preset: KitHardwarePresetId): KitPiece[] {
  if (preset !== 'floor-legs' && preset !== 'suspended-floor') throw new Error('Unknown hardware layout');
  const next = validateKitLayout(kit), floor = next.find(piece => piece.id === 'tomLow')!;
  if (preset === 'suspended-floor') {
    floor.mount = {kind: 'standClamp', supportPieceId: 'ride'};
    delete floor.standRotation;
  }
  else delete floor.mount;
  return validateKitLayout(next);
}

/** Only the active arrangement guides ties. Send no score or file to
 * the fit worker. Rust validates each actual physical alternative. */
export interface MountFit {
  previousKitJson: string;
  preferRide: boolean;
}

export function mountFit(kit: readonly KitPiece[], plan: PerformancePlan | null): MountFit {
  let floor = 0, ride = 0;
  for (const hit of plan?.hits ?? []) {
    if (hit.pieceId === 'tomLow') floor++;
    if (hit.pieceId === 'ride') ride++;
  }
  return { previousKitJson: JSON.stringify(kit), preferRide: ride < floor };
}
