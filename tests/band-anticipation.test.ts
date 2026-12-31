import { expect, describe, it } from 'vitest';
import { Vector3, Quaternion } from 'three';
import { armEnvelope } from '../src/band/crowd/choreography';
import { moves, type Pose } from '../scripts/audience/floor-rig.mjs';
import {
  swingArms,
  swingBasis,
  swingWeight,
  extendedGuard,
  easingWeights,
  type Swing,
} from '../src/band/crowd/swing';
import { coverArm } from '../src/band/crowd/neighbours';
import { drawIn, preparation, reachSeconds, earlyBasis, type Withdrawal } from '../src/band/crowd/withdrawal';

describe('blending overlapping guards and raised arms', () => {
  it('keeps both endpoints and every dominant gesture without overshooting', () => {
    for (let i = 0; i <= 100; i++) {
      const a = i / 100;
      expect(armEnvelope(a, 0)).toBe(a);
      expect(armEnvelope(1, a)).toBe(1);
      let prev = a;
      for (let j = 1; j <= 100; j++) {
        const b = j / 100,
          w = armEnvelope(a, b);
        if (!Number.isFinite(w) || w < prev - 1e-10 || w < Math.max(a, b) || w > 1 || w !== armEnvelope(b, a))
          throw Error('invalid blend at ' + [a, b, w]);
        prev = w;
      }
    }
    expect(armEnvelope(0.12, 0.39)).toBe(0.39);
  });
  it('joins a receding guard to a rising elbow with continuous velocity', () => {
    const value = (t: number) => armEnvelope(0.18 - 2 * t, 0.18 + 3 * t);
    const h = 0.000001,
      left = (value(0) - value(-h)) / h,
      right = (value(h) - value(0)) / h;
    expect(Math.abs(left - right)).toBeLessThan(0.0001);
    expect(value(0)).toBeGreaterThan(0.18);
    expect(value(0)).toBeLessThan(0.22);
  });
});

function reach(): Withdrawal {
  return {
    touch: 3,
    release: 3.26,
    turnAt: 3.26,
    turn: [0, 0, 0],
    arms: [
      {
        delay: 0.02,
        settle: 0.53,
        loaded: true,
        guard: [32, 14, 114, -3, 1, 3],
        entry: {
          ready: [43, 21, 111, 9, 0, 0],
          shoulder: [4, 1],
          gather: [-0.013, -0.091, 0.15, 23],
          avoid: [8, 16, -8].map(t => [0, 0, t, 0, 0, 0, 0]),
          bow: Array.from({ length: 9 }, () => [0, 0, 2, 0, 3, 1, -4, 5, 0.03, 0.02, 0]),
        },
      },
      null,
    ],
  };
}
const angles = [0, 8, 118, 25, 0, 2];
const bend = Array.from({ length: 9 }, () => [1, 0, 11, 0, 0, 2, -1]);
const pad = () => ({
  weight: 1,
  open: 1,
  lock: 1,
  target: new Vector3(0.15, 1.4, 0.27),
  orientation: new Quaternion(),
});
const shove = { side: 0, weight: 1, x: 0, y: 1, z: 0.4 };
const planted = { side: 1, weight: 1, x: 0.2, z: 0.4 };
const pose = (): Pose => moves.Rebound(0.32);

describe('opening a lane for two consecutive catches', () => {
  it('returns to the original path with no endpoint velocity and stays inside the control envelope', () => {
    for (const t of [-preparation, -reachSeconds]) {
      expect(earlyBasis(t)).toEqual([0, 0, 0]);
      const eps = 1e-6;
      for (const s of [-eps, eps]) for (const v of earlyBasis(t + s)) expect(Math.abs(v / s)).toBeLessThan(0.0002);
    }
    for (let n = 0; n <= 120; n++) {
      const w = earlyBasis(-preparation + (n / 120) * (preparation - reachSeconds));
      expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
      expect(w[0] + w[1] + w[2]).toBeLessThanOrEqual(1 + 1e-12);
    }
  });
  it('keeps the earlier detour independent of the next hand seat and replay order', () => {
    const plan = reach(),
      direct = reach();
    delete direct.arms[0]!.entry!.avoid;
    const original = JSON.stringify(plan);
    function at(dt: number, path: Withdrawal) {
      const p = pose();
      if (dt > -0.25) p.palms = [pad()];
      drawIn(p, 3 + dt, [path]);
      return p;
    }
    const mid = -(preparation + reachSeconds) / 2;
    const first = at(mid, plan);
    expect(first.arms[0][2] - at(mid, direct).arms[0][2]).toBeCloseTo(8, 10);
    for (const dt of [0, -0.19, -0.55, -0.28, -1, -0.54, -0.03]) {
      const p = at(dt, plan);
      if (dt > -reachSeconds || dt < -preparation) expect(p).toEqual(at(dt, direct));
      expect(p.arms[1]).toEqual(pose().arms[1]);
      expect(p.feet).toEqual(pose().feet);
      if (p.palms) expect(p.palms[0]).toMatchObject(pad());
    }
    expect(at(0, plan)).toEqual({ ...pose(), palms: [pad()] });
    const open = at(-0.19, plan);
    expect(open.palms![0]!.gather![0]).toBeCloseTo(0.017, 10);
    expect(open.palms![0]!.route?.[1]).toBeCloseTo(28, 10);
    expect(open.shoulders![0]![0]).toBeCloseTo(5, 10);
    expect(at(mid, plan)).toEqual(first);
    expect(JSON.stringify(plan)).toBe(original);
  });
  it('does not deflect a planted, pushing or loaded neighbour to clear another sleeve', () => {
    const request = { start: 2, end: 3, angles, bend };
    const p = pose();
    coverArm(p, 0, 2.5, request);
    expect(p.arms[0][2]).toBeCloseTo(129, 10);
    expect(p.arms[1]).toEqual(pose().arms[1]);
    for (const change of [{ support: planted }, { push: shove }, { palms: [pad()] }]) {
      const a = Object.assign(pose(), change);
      const expected = Object.assign(pose(), change);
      coverArm(a, 0, 2.5, request);
      if (a.support) drawIn(a, 2.55, [reach()]);
      expect(a).toEqual(expected);
    }
    for (const t of [1.69, 3.36]) {
      const a = pose();
      coverArm(a, 0, t, request);
      expect(a).toEqual(pose());
    }
  });
});

describe('rejoining the pit after a support chain', () => {
  const take: Swing = {
    at: 4,
    direction: 1,
    join: 0.2,
    width: 0.75,
    tail: 0.375,
    turn: [14, 6, 8],
    knots: [Array.from({ length: 7 }, (_, i) => [50 + i, 25, 96, 18, 0, 1, 4, 1]), null],
    bends: [Array.from({ length: 4 }, () => [-12, 3, 80, 6, -4, 1, 2]), null],
  };
  it('bounds all four taper weights and both spline ends', () => {
    for (let k = 0; k <= 100; k++) {
      const u = k / 100,
        b = swingBasis(u, 7);
      expect(b.reduce((x, y) => x + y)).toBeCloseTo(1, 12);
      expect(Math.min(...b)).toBeGreaterThanOrEqual(0);
      const e = easingWeights(u);
      expect(Math.min(...e)).toBeGreaterThanOrEqual(0);
      expect(e.reduce((x, y) => x + y)).toBeLessThanOrEqual(1 + 1e-12);
    }
    expect(swingBasis(-1, 7)).toEqual(swingBasis(0, 7));
    expect(swingBasis(3, 7)).toEqual(swingBasis(1, 7));
    const eps = 1e-6;
    for (const s of [eps, 1 - eps]) expect(Math.max(...easingWeights(s)) / eps).toBeLessThan(0.0001);
    for (const x of [eps, take.width + take.tail - eps]) expect(swingWeight(x, take) / eps).toBeLessThan(0.0001);
  });

  it('folds earlier or waits for the last shoulder and reserves the complete return, in either direction', () => {
    const backwards: Swing = { ...take, turn: undefined, at: 4, width: 0.55, tail: 0.4, direction: -1 };
    const forward: Swing = { ...backwards, direction: 1 };
    const prior = [
      { lo: 3.36, hi: 3.7 },
      { lo: 2.93, hi: 3.1 },
    ];
    const next = prior.map(({ lo, hi }) => ({ lo: 8 - hi, hi: 8 - lo }));
    const width = extendedGuard(backwards, prior, 8, []);
    expect(width).toBeCloseTo(1.11);
    expect(extendedGuard(forward, next, 8, [])).toBeCloseTo(width!);
    // Even a reservation during the very end of the fade blocks an extension.
    expect(extendedGuard(backwards, prior, 8, [{ start: 2, end: 2.5 }])).toBeUndefined();
    expect(extendedGuard(forward, next, 8, [{ start: 5.5, end: 6 }])).toBeUndefined();
    expect(extendedGuard(forward, next, 8, [{ start: 5.52, end: 6 }])).toBeCloseTo(width!);
    expect(extendedGuard(forward, next, 5.5, [])).toBeUndefined();
    expect(extendedGuard({ ...backwards, turn: [2, 0, 0] }, prior, 8, [])).toBeUndefined();
    expect(extendedGuard(backwards, [], 8, [])).toBeUndefined();
    expect(extendedGuard(backwards, [{ lo: 1.35, hi: 3.4 }], 8, [])).toBeUndefined();
    expect(extendedGuard(backwards, [{ lo: 3.55, hi: 3.8 }], 8, [])).toBeUndefined();
    expect(backwards.width).toBe(0.55);
  });

  it('folds a high elbow on the way back to the beat and preserves a planted hand', () => {
    const read = (s: Swing, offset: number, change: Partial<Pose> = {}) => {
      const a = Object.assign(pose(), change);
      swingArms(a, take.at + s.direction * offset, s);
      return a;
    };
    const before = JSON.stringify(take);
    const mid = take.width + take.tail / 2;
    const a = read(take, mid);
    expect(a.arms[0][2]).toBeGreaterThan(read({ ...take, bends: undefined }, mid).arms[0][2]);
    expect(a.arms[0][2]).toBeLessThanOrEqual(144);
    expect(a.arms[1]).toEqual(pose().arms[1]);
    expect(a.feet).toEqual(pose().feet);
    expect(a.yaw).toBeCloseTo(pose().yaw + 7, 12);
    for (const x of [-0.1, 0, take.width + take.tail, 2]) expect(read(take, x)).toEqual(pose());
    for (const change of [{ palms: [pad()] }, { support: planted }])
      expect(read(take, mid, change)).toEqual(Object.assign(pose(), change));
    expect(read({ ...take, direction: -1 }, mid)).toEqual(a);
    expect(read(take, mid)).toEqual(a);
    expect(JSON.stringify(take)).toEqual(before);
  });
});
