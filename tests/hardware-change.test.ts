import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KIT, NATIVE_REFERENCE_SEAT } from '../src/kit-default';
import { applyKitHardwarePreset, mountFit } from '../src/kit-layout-presets';
import { HardwareHistory, layoutDeltas, prepareHardwareChange, type HardwareSnapshot } from '../src/hardware-change';
import type { KitFitProposal, KitPiece, PerformancePlan, RigProfile } from '../src/types';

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

describe('mount fit input and review', () => {
  it('prefers moving the less played surface and only sends the tie break with the prior setup', () => {
    const plan = (...pieces: string[]) => ({ hits: pieces.map(pieceId => ({pieceId})) } as PerformancePlan);
    expect(mountFit(DEFAULT_KIT, null).preferRide).toBe(false);
    expect(mountFit(DEFAULT_KIT, plan('tomLow','ride')).preferRide).toBe(false);
    expect(mountFit(DEFAULT_KIT, plan('ride','tomLow','ride')).preferRide).toBe(false);
    expect(mountFit(DEFAULT_KIT, plan('snare','tomLow','ride','tomLow'))).toEqual({
      preferRide: true, previousKitJson: JSON.stringify(DEFAULT_KIT),
    });
  });

  it('reports seat depth, resized shells and unplayed instruments independently of support changes', () => {
    const initial = snapshot(), next = structuredClone(initial);
    next.kit = applyKitHardwarePreset(next.kit, 'suspended-floor');
    const ride = next.kit.find(p => p.id === 'ride')!;
    ride.standRotation = Math.PI / 12;
    expect(layoutDeltas(initial, next)).toEqual([]);
    ride.position[0] += .005;
    next.seat.seatForward -= .08;
    next.kit.find(p => p.id === 'snare')!.radius -= .01;
    const delta = layoutDeltas(initial, next);
    expect(delta).toHaveLength(3);
    expect(delta[0].piece).toBeNull();
    expect(delta[0].position[2]).toBeCloseTo(-.08);
    expect(delta.find(d => d.piece?.id === 'ride')!.position[0]).toBeCloseTo(.005);
    expect(delta.find(d => d.piece?.id === 'snare')!.radius).toBeCloseTo(-.01);
  });
});
