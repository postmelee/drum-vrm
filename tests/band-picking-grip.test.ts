import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { alignGrip, bridgeRoll, pickFinger, pickingCurl } from '../src/band/picking-arm';

describe('side grip on a plectrum', () => {
  it('keeps a rigid grasp through a free stroke and a loaded heel at the bridge', () => {
    const original = new Vector3(-0.047, 0.072, 0.038);
    const rest = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1.61);
    const pick = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.06);
    const local = original.clone().applyQuaternion(rest.clone().invert());
    const contact = rest.clone().invert().multiply(pick);
    for (const mute of [0, 0.2, 0.5, 0.88, 1]) {
      const offset = original.clone(),
        hand = rest.clone(),
        plate = pick.clone();
      alignGrip(offset, hand, plate, mute);
      expect(offset.z).toBeCloseTo(original.z, 10);
      expect(offset.distanceTo(local.clone().applyQuaternion(hand))).toBeLessThan(1e-9);
      expect(hand.clone().invert().multiply(plate).angleTo(contact)).toBeLessThan(1e-6);
      if (mute === 1) expect(offset.toArray()).toEqual(original.toArray());
      else expect(offset.x).toBeGreaterThan(original.x);
    }
  });
  it('unloads the high side of a muted return without reversing the wrist', () => {
    expect(bridgeRoll(0, 0.0412)).toBe(0);
    expect(bridgeRoll(0.011, 0.0412)).toBeLessThan(-bridgeRoll(-0.011, 0.0412));
    let previous = -Infinity;
    for (let mm = -40; mm <= 40; mm++) {
      const angle = bridgeRoll(mm / 1000, 0.0412);
      expect(angle).toBeGreaterThanOrEqual(previous);
      expect(Math.abs(angle)).toBeLessThan(0.48);
      previous = angle;
    }
  });
  it('curls the index under the thumb while keeping both pads on the blade', () => {
    for (const scale of [0.86, 1, 1.18]) {
      const centre = new Vector3(0, 0.023, 0);
      const thumb: [number, number] = [0.038 * scale, 0.024 * scale];
      const index: [number, number] = [0.028 * scale, 0.017 * scale];
      let previous: Vector3 | undefined;
      for (let i = 0; i <= 80; i++) {
        const mute = i / 80;
        const a = new Vector3(-0.02, 0.048, -0.015)
          .lerp(new Vector3(-0.01, 0.035, -0.004), mute)
          .multiplyScalar(scale)
          .add(centre);
        const b = new Vector3(0.009, 0.024, 0.023)
          .lerp(new Vector3(-0.012, -0.003, 0.032), mute)
          .multiplyScalar(scale)
          .add(centre);
        const pad = pickFinger(0, a, thumb, 0.019 * scale, mute);
        const side = pickFinger(1, b, index, 0.014 * scale, mute);
        expect(pad.target.z).toBeLessThan(0);
        expect(side.target.z).toBeGreaterThan(0);
        expect(Math.hypot(pad.target.x - side.target.x, pad.target.y - side.target.y)).toBeLessThan(0.004);
        for (const [chain, base, lengths] of [
          [pad, a, thumb],
          [side, b, index],
        ] as const) {
          expect(base.distanceTo(chain.middle)).toBeCloseTo(lengths[0], 8);
          expect(chain.middle.distanceTo(chain.last)).toBeCloseTo(lengths[1], 8);
          const contact = chain.last.clone().addScaledVector(chain.direction, chain.bearing);
          expect(contact.distanceTo(chain.target)).toBeLessThan(1e-8);
        }
        expect(side.bearing).toBeLessThan(0.011 * scale);
        const proximal = side.middle.clone().sub(b);
        const middle = side.last.clone().sub(side.middle);
        expect(proximal.angleTo(middle)).toBeGreaterThan(Math.PI / 3);
        expect(Math.abs(side.direction.z)).toBeLessThan(0.5);
        if (previous) expect(previous.angleTo(side.direction)).toBeLessThan(0.05);
        previous = side.direction;
      }
    }
  });

  it('keeps the thumb crossing a folded index as the heel rolls onto the bridge', () => {
    // Exercise the actual side-on approach. Distances are relative to
    // the blade's grip centre so changing hand size keeps the same pick.
    const centre = new Vector3(0, 0.021, 0);
    for (const scale of [0.86, 1, 1.18]) {
      let prior: Vector3[] | undefined;
      for (let i = 0; i <= 80; i++) {
        const mute = i / 80;
        const thumb = new Vector3(-0.056, 0.022, -0.036)
          .lerp(new Vector3(-0.053, -0.009, -0.029), mute)
          .multiplyScalar(scale)
          .add(centre);
        const index = new Vector3(-0.011, 0.037, -0.009)
          .lerp(new Vector3(-0.028, 0.026, 0.004), mute)
          .multiplyScalar(scale)
          .add(centre);
        const top = pickFinger(0, thumb, [0.039 * scale, 0.024 * scale], 0.019 * scale, mute);
        const back = pickFinger(1, index, [0.028 * scale, 0.017 * scale], 0.014 * scale, mute);
        // Thumb extends across the blade, index folds toward its tip.
        const ends = [top, back].map((c, j) =>
          c.last.clone().addScaledVector(c.direction, (j ? 0.014 : 0.019) * scale),
        );
        expect(ends[0].x).toBeGreaterThan(0.004 * scale);
        expect(ends[1].x).toBeLessThan(-0.001 * scale);
        expect(Math.abs(ends[0].y - ends[1].y)).toBeLessThan(0.004);
        expect(ends[0].z).toBeLessThan(0);
        expect(ends[1].z).toBeGreaterThan(0.001);
        expect(top.target.y).toBeGreaterThan(back.target.y);
        for (const [j, c] of [top, back].entries()) {
          const contact = c.last.clone().addScaledVector(c.direction, c.bearing);
          expect(contact.distanceTo(c.target)).toBeLessThan(1e-8);
          if (prior) expect(prior[j].angleTo(c.direction)).toBeLessThan(0.05);
        }
        prior = [top.direction, back.direction];
      }
    }
  });

  it('relaxes the spare fingers in a cascade that opens away from muted strings', () => {
    const rad = Math.PI / 180;
    for (const pressure of [0, 0.5, 1])
      for (const force of [0, 1]) {
        let previous: Vector3[][] | undefined;
        for (let step = 0; step <= 40; step++) {
          const fingers = [2, 3, 4].map(i => pickingCurl(i, pressure, force, step / 40));
          let last = 0;
          for (const [i, f] of fingers.entries()) {
            const [a, b, c] = f;
            const bend = a.angleTo(b);
            expect(bend).toBeGreaterThan(last + rad);
            expect(bend).toBeLessThan(78 * rad);
            expect(b.angleTo(c)).toBeLessThan(bend);
            expect(a.y).toBeLessThan(0);
            last = bend;
            for (const [j, d] of f.entries()) {
              expect(d.length()).toBeCloseTo(1, 8);
              if (previous) {
                expect(d.angleTo(previous[i][j])).toBeLessThan(1.5 * rad);
                expect(d.z).toBeGreaterThan(previous[i][j].z);
              }
            }
          }
          previous = fingers;
        }
      }
  });

  it('preserves an unreachable target for diagnostics without extending the finger', () => {
    const base = new Vector3(-0.14, 0, 0);
    const result = pickFinger(1, base, [0.03, 0.017], 0.014, 0);
    const contact = result.last.clone().addScaledVector(result.direction, result.bearing);
    expect(contact.distanceTo(base)).toBeLessThan(0.061);
    expect(contact.distanceTo(result.target)).toBeGreaterThan(0.07);
  });
});
