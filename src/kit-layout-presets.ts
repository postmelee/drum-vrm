import { validateKitLayout } from './kit-calibration';
import type { KitPiece } from './types';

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

/** Pick a mounting orientation before asking Rust to fit the entire kit.
 * Only try the existing phase grid on an unpinned, newly loaded tripod.
 * Rust remains the authority for both the support and the complete fit. */
export function orientClampSupport(kit: KitPiece[], unresolved: (layout: KitPiece[]) => readonly string[]) {
  const floor = kit.find(piece => piece.id === 'tomLow');
  if (floor?.mount?.kind !== 'standClamp') return kit;
  const support = kit.find(piece => piece.id === floor.mount!.supportPieceId);
  if (!support || support.standRotation !== undefined) return kit;
  const rejected = unresolved(kit);
  if (!rejected.length || rejected.some(id => id !== support.id && id !== floor.id)) return kit;
  for (let i = 0; i < 24; i++) {
    const step = i % 2 ? (i + 1) / 2 : -i / 2;
    const candidate = kit.map(piece => piece === support ? { ...piece, standRotation: step * Math.PI / 12 } : piece);
    if (!unresolved(candidate).length) return candidate;
  }
  return kit;
}
