import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KIT, NATIVE_REFERENCE_SEAT } from '../src/kit-default';
import { applyKitHardwarePreset, orientClampSupport } from '../src/kit-layout-presets';
import { HardwareHistory, prepareHardwareChange, type HardwareSnapshot } from '../src/hardware-change';
import type { KitFitProposal, KitPiece, RigProfile } from '../src/types';

function snapshot(): HardwareSnapshot {
  const seat = { ...NATIVE_REFERENCE_SEAT, seatHeight: .76 };
  const baseline = structuredClone(DEFAULT_KIT), kit = structuredClone(DEFAULT_KIT);
  kit[0].position[0] += .025;
  return { kit, seat, baseline, undoFit: { seat: { ...NATIVE_REFERENCE_SEAT }, kit: baseline },
    proposal: null, state: 'current', details: 'previous checks', calibrationMessage: '' };
}
const profile = { id: 'test' } as RigProfile;
const proposed = (kit: readonly KitPiece[]): KitFitProposal => ({
  kit: structuredClone([...kit]), complete: true, scale: 1, translation: [0,0,0], pieceAdjustments: [], unreachablePieceIds: [],
});

describe('one-step hardware history', () => {
  it('owns the exact previous setup until successful restoration, including the previous undo-fit reference', () => {
    const current = snapshot(), original = structuredClone(current);
    const history = new HardwareHistory();
    history.remember(current);
    current.seat.seatHeight = .81;
    current.kit[0].position[0] += .02;
    current.undoFit!.kit[0].radius = .12;
    const restored = history.restore('floor-legs')!;
    expect(restored).toEqual(original);
    expect(history.restore('suspended-floor')).toBeNull();
    restored.kit[0].radius = .1;
    expect(history.restore()).toEqual(original);
    history.adjusted();
    expect(history.includesEdits).toBe(true);
    expect(history.restore('floor-legs')).toBeNull();
    expect(history.restore()).toEqual(original);
    history.remember(current);
    expect(history.restore()).toEqual(current);
    expect(history.includesEdits).toBe(false);
    history.clear();
    expect(history.restore()).toBeNull();
  });

  it('fits from the accepted seat and targets without accumulating adjustments in the manual reference', async () => {
    const current = snapshot(), original = structuredClone(current);
    const measure = vi.fn(() => profile);
    const next = await prepareHardwareChange(current, 'suspended-floor', kit => kit, measure,
      async (_, kit) => ({ ...proposed(kit), seatOffset: [0,.02,0] }));
    expect(measure).toHaveBeenCalledWith(current.seat, applyKitHardwarePreset(current.kit, 'suspended-floor'));
    expect(next.seat.seatHeight).toBeCloseTo(.78);
    expect(next.kit).toEqual(applyKitHardwarePreset(current.kit, 'suspended-floor'));
    expect(next.baseline).toEqual(applyKitHardwarePreset(current.baseline, 'suspended-floor'));
    expect(current).toEqual(original);
  });

  it('does not accept incomplete fits, a lost clamp, or an aborted fit', async () => {
    const current = snapshot(), original = structuredClone(current);
    for (const result of [proposed(current.kit), { ...proposed(current.kit), complete: false }, null]) {
      await expect(prepareHardwareChange(current, 'suspended-floor', kit => kit, () => profile, async () => {
        if (!result) throw new DOMException('cancel', 'AbortError');
        return result;
      })).rejects.toThrow();
      expect(current).toEqual(original);
    }
  });
});

describe('suspended floor tom', () => {
  it('respects authored orientations and does not turn an unrelated support or widen a failed search', () => {
    const kit = applyKitHardwarePreset(DEFAULT_KIT, 'suspended-floor');
    const always = vi.fn(() => ['ride']);
    expect(orientClampSupport(kit, always)).toBe(kit);
    expect(always).toHaveBeenCalledTimes(25);
    expect(orientClampSupport(kit, () => ['ride','snare'])).toBe(kit);
    expect(orientClampSupport(kit, () => [])).toBe(kit);
    kit.find(p => p.id === 'ride')!.standRotation = .6;
    expect(orientClampSupport(kit, always)).toBe(kit);
    expect(orientClampSupport(DEFAULT_KIT, always)).toBe(DEFAULT_KIT);
    expect(always).toHaveBeenCalledTimes(25);
  });
});
