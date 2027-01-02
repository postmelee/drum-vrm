import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { clearStrings, seatGrip } from '../src/band/grip-clearance';
import { pickExposure, pickFinger } from '../src/band/pick-grip';
import { solveBentChain } from '../src/rig-humanoid';
import {
  alignForearm,
  alignGrip,
  bridgeBearing,
  bridgeRoll,
  pickingCurl,
} from '../src/band/picking-arm';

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
  it('shares the bass return with the arm while preserving the grip about the pick tip', () => {
    const middle = new Vector3(-0.065, 0, 0),
      lengths: [number, number] = [0.22, 0.215];
    const pole = new Vector3(-1.09, 0.22, 0.36);
    for (const along of [0.064, 0.13])
      for (const lift of [0, 0.01, 0.025]) {
        const shoulder = new Vector3(0.355 - along, 0.225, -0.1 - lift);
        const offset = new Vector3(-0.04, 0.073, 0.066);
        const hand = new Quaternion().setFromUnitVectors(
          middle.clone().normalize(),
          new Vector3(0.14, -0.99, 0.04).normalize(),
        );
        const blade = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1.65);
        const local = () => offset.clone().applyQuaternion(hand.clone().invert());
        const relative = () => hand.clone().invert().multiply(blade);
        const bend = () => {
          const elbow = solveBentChain(shoulder, offset.clone(), lengths, pole);
          return middle.clone().applyQuaternion(hand).angleTo(offset.clone().sub(elbow));
        };
        const reach = local(),
          grasp = relative(),
          before = bend();
        const original = offset.clone();
        alignForearm(offset, hand, blade, middle, shoulder, lengths, pole, 0);
        expect(offset.distanceTo(original)).toBeLessThan(1e-9);
        alignForearm(offset, hand, blade, middle, shoulder, lengths, pole, 0.59);
        expect(bend()).toBeLessThan(before * 0.75);
        expect(local().distanceTo(reach)).toBeLessThan(1e-9);
        expect(relative().angleTo(grasp)).toBeLessThan(1e-6);
      }
  });
  it('rocks off the saddle without changing the free grip or moving the loaded centre', () => {
    for (const height of [0.0019, 0.0027]) {
      const home = bridgeBearing(0, 0, height, 1);
      expect(home.bearing.z).toBeCloseTo(height, 9);
      let previous = home;
      for (let i = 1; i <= 50; i++) {
        const next = bridgeBearing(0, 0, height, 1 - i / 50);
        expect(next.bearing.z).toBeGreaterThan(previous.bearing.z);
        expect(next.bearing.distanceTo(previous.bearing)).toBeLessThan(0.0002);
        expect(next.roll.angleTo(previous.roll)).toBeLessThan(0.005);
        previous = next;
      }
      const delta = previous.bearing.z - home.bearing.z;
      expect(delta).toBeGreaterThan(0.005);
      expect(delta).toBeLessThan(0.007);
      for (const arc of [-0.022, -0.004, 0, 0.014, 0.024])
        for (const lift of [0, 0.003, 0.008, 0.014]) {
          const { bearing, roll } = bridgeBearing(arc, lift, height, 0);
          // The lifted posture keeps its heel offset rigid in pick space.
          expect(bearing.applyQuaternion(roll.invert()).distanceTo(home.bearing)).toBeLessThan(1e-8);
        }
    }
  });
  it('adds heel clearance on the return only after the pick leaves the strings', () => {
    const height = 0.00194;
    // Measure the absolute heel lift, including the translation of the pick tip.
    const heel = (lift: number) => bridgeBearing(0.012, lift, height, 1).bearing.z + lift - height;
    expect(heel(0)).toBeCloseTo(0, 9);
    expect(heel(0.0018)).toBeCloseTo(0.0018 * 0.11, 9);
    expect(heel(0.0052)).toBeGreaterThan(0.00125);
    for (let i = 0; i < 80; i++) {
      const lift = i / 10000;
      const step = heel(lift + 0.0001) - heel(lift);
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThan(0.00005);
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
        const pad = pickFinger(0, a, thumb, 0.019 * scale);
        const side = pickFinger(1, b, index, 0.014 * scale);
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
        const top = pickFinger(0, thumb, [0.039 * scale, 0.024 * scale], 0.019 * scale);
        const back = pickFinger(1, index, [0.028 * scale, 0.017 * scale], 0.014 * scale);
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

  it('fans the little finger at its base and frees the middle from the curled index', () => {
    const flex = (v: Vector3) => (Math.atan2(-v.y, -v.x) * 180) / Math.PI;
    for (let step = 0; step <= 20; step++) {
      const bridge = step / 20;
      const [middle, ring, little] = [2, 3, 4].map(i => pickingCurl(i, 0.35, 0.35, bridge));
      expect(little[0].z).toBeLessThan(ring[0].z - 0.18);
      expect(Math.abs(little[1].z - ring[1].z)).toBeLessThan(0.03);
      expect(little[1].z).toBeCloseTo(little[2].z, 9);
      expect(flex(middle[0])).toBeLessThan(flex(ring[0]) - 3);
      expect(flex(little[0])).toBeLessThan(flex(ring[0]));
    }
  });

  it('lifts a low fingertip while keeping the pick and loaded heel on the same axis', () => {
    const plate = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.3);
    const local = (x: number, y: number, z: number) =>
      new Vector3(x, y, z).applyQuaternion(plate.clone().invert());
    const heel = local(-0.041, 0.002, 0.0035);
    const shapes = Array.from({ length: 6 }, (_, i) => [local(-0.016, -0.029, i % 2 ? 0 : 0.002)]);
    const point = (p: Vector3, turn: Quaternion) => p.clone().applyQuaternion(plate).applyQuaternion(turn);
    const loaded = clearStrings(shapes, plate, heel, 1, 1, 0.0024);
    expect(point(heel, loaded).distanceTo(point(heel, new Quaternion()))).toBeLessThan(1e-8);
    expect(point(shapes[5][0], loaded).z).toBeGreaterThan(0.0024);
    expect(clearStrings(shapes, plate, heel, 1, 1, -0.003).angleTo(new Quaternion())).toBeLessThan(1e-7);
    for (const b of [0, 0.1, 0.5, 0.72, 1]) {
      const first = clearStrings(shapes, plate, heel, b, 0.23, 0.0024);
      clearStrings(shapes, plate, heel, 0.83, 1, 0.0024);
      expect(first.angleTo(clearStrings(shapes, plate, heel, b, 0.23, 0.0024))).toBeLessThan(1e-7);
    }
  });

  it('preserves an unreachable target for diagnostics without extending the finger', () => {
    const base = new Vector3(-0.14, 0, 0);
    const result = pickFinger(1, base, [0.03, 0.017], 0.014);
    const contact = result.last.clone().addScaledVector(result.direction, result.bearing);
    expect(contact.distanceTo(base)).toBeLessThan(0.061);
    expect(contact.distanceTo(result.target)).toBeGreaterThan(0.07);
  });
});

describe('pick seating across hand sizes', () => {
  it('reserves the narrow exposed end of a real pick and keeps a finite pinch on its wide section', () => {
    expect(pickExposure(0.013, 0.0091)).toBe(0);
    expect(pickExposure(0.011, 0.006)).toBeCloseTo(0.003, 9);
    expect(pickExposure(0.002, 0.012)).toBeCloseTo(0.0038, 9);
  });

  it('lifts the thumb and curled fingers together with no pick-tip translation', () => {
    const held = [new Vector3(0.023, 0.024, -0.0004)];
    const curled = [new Vector3(0.024, -0.028, 0.001)];
    const shapes = Array.from({ length: 6 }, () => curled);
    const plate = new Quaternion();
    const scratch: Vector3[] = [];
    const place = (bridge: number) => {
      const turn = new Quaternion();
      seatGrip(plate, turn, bridge, 0.0024, held, shapes, 0.42, scratch);
      return turn;
    };
    const free = place(0);
    for (const pt of [...held, ...curled])
      expect(pt.clone().applyQuaternion(free).z).toBeGreaterThan(0.0024);
    expect(place(1).angleTo(plate)).toBeLessThanOrEqual(0.018001);
    // Neither a second pose nor the previous scratch length can leak back through a seek.
    const raised = new Quaternion();
    seatGrip(plate, raised, 0, -0.1, held, shapes, 0.42, scratch);
    expect(raised.angleTo(plate)).toBe(0);
    expect(place(0).angleTo(free)).toBeLessThan(1e-7);
    expect(place(0).angleTo(plate)).toBeGreaterThan(0.018);
  });
});
