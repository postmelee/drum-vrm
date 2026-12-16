import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { DEFAULT_KIT, NATIVE_REFERENCE_SEAT } from '../src/kit-default';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { sharedModelSeat } from '../src/rig-seat';

function shortBody() {
  const reference = new NativeHumanoidRigAdapter();
  const source = reference.getProfile(), body = reference.getProfile();
  reference.dispose();
  body.bodyGeometry!.source = 'mesh-estimate';
  for (const limb of [0, 1]) {
    body.roots[limb][1] -= .15;
    body.lengths[limb] = [.20, .21];
    body.roots[limb + 2] = [limb ? .08 : -.08, .72, .14];
    body.lengths[limb + 2] = [.38, .38];
    body.gripOffsets[limb + 2] = [0, -.025, 0];
    body.tipOffsets[limb + 2] = [0, 0, .12];
  }
  const seat = { ...NATIVE_REFERENCE_SEAT }, kit = structuredClone(DEFAULT_KIT);
  const soles = [.12, .12] as const;
  return { seat, source, body, kit, soles };
}

it('trades some forward advance for height without editing calibration or accumulating movement', () => {
  const f = shortBody(), before = structuredClone(f);
  const { seat, source, body, kit, soles } = f;
  const first = sharedModelSeat(seat, source, body, kit, soles);
  expect(first.seatHeight).toBeCloseTo(.7975, 9);
  expect(first.seatForward).toBeCloseTo(.20, 9);
  expect(f).toEqual(before);
  for (const p of [...body.roots, body.pelvis]) {
    p[1] += first.seatHeight - seat.seatHeight;
    p[2] += first.seatForward - seat.seatForward;
  }
  const again = sharedModelSeat(seat, source, body, kit, soles);
  expect(again.seatHeight).toBeCloseTo(first.seatHeight, 12);
  expect(again.seatForward).toBeCloseTo(first.seatForward, 12);
});

it('keeps the original advance for unknown pedal locations, fallback geometry and a tight leg', () => {
  const { seat, source, body, kit, soles } = shortBody();
  const previous = sharedModelSeat(seat, source, body);
  expect(previous.seatForward).toBeCloseTo(.22, 9);
  expect(previous.seatHeight).toBe(seat.seatHeight);
  expect(sharedModelSeat(seat, source, body, kit.filter(p => p.id !== 'kick'), soles)).toEqual(previous);
  body.bodyGeometry!.source = 'skeleton-fallback';
  expect(sharedModelSeat(seat, source, body, kit, soles)).toEqual(previous);
  body.bodyGeometry!.source = 'mesh-estimate';
  for (const limb of [2, 3]) {
    const short = structuredClone(body);
    short.lengths[limb] = [.30, .31];
    expect(sharedModelSeat(seat, source, short, kit, soles)).toEqual(previous);
  }
});

it('scales both seat changes with sole depth and protects both knees through the board arc', () => {
  const { seat, source, body, kit, soles } = shortBody();
  body.lengths[3] = [.33, .326];
  const final = sharedModelSeat(seat, source, body, kit, soles);
  expect(final.seatHeight).toBeGreaterThan(seat.seatHeight);
  expect(final.seatHeight).toBeLessThan(.7975);
  expect(final.seatForward).toBeGreaterThan(.20);
  expect(final.seatForward).toBeLessThan(.22);
  expect(sharedModelSeat(seat, source, body, kit).seatHeight).toBe(seat.seatHeight);
  for (const limb of [2, 3]) {
    const piece = kit.find(p => p.id === (limb === 2 ? 'pedalHat' : 'kick'))!;
    const forward = new Vector3(...(piece.pedalForward ?? [0, 0, 1]));
    const hip = new Vector3(...body.roots[limb]).sub(new Vector3(...body.pelvis))
      .add(new Vector3(0, final.seatHeight, final.seatForward));
    const [a, b] = body.lengths[limb];
    for (let i = 0; i <= 18; i++) {
      const pitch = -.01 * i;
      const ankle = new Vector3(...piece.position)
        .addScaledVector(forward, -.13 + .132 * Math.sin(pitch) + .01 * Math.cos(pitch));
      ankle.y += -.012 + .132 * Math.cos(pitch) - .01 * Math.sin(pitch);
      expect(ankle.distanceTo(hip)).toBeLessThan(.97 * (a + b));
    }
  }
});
