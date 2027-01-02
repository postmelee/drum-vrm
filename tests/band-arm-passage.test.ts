import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { applyPose, makeRig, type Pose } from '../scripts/audience/floor-rig.mjs';
import { outfit } from '../scripts/audience/live-assets.mjs';
import { envelopes, clearance } from '../scripts/audience/cloth-envelope.mjs';
import { inspectSleeves } from '../scripts/audience/sleeve-surface.mjs';
import { fitPassage, finishExit } from '../scripts/audience/sleeve-passage.mjs';
import { listeners } from '../src/band/crowd/people.ts';
import { coverArm, coverWeight, coverClock, type Cover } from '../src/band/crowd/neighbours.ts';
import {
  arcAt,
  arcPose,
  entryWeight,
  entryPose,
  splitElbowArc,
  turnAside,
  type ArmPath,
  type Withdrawal,
} from '../src/band/crowd/withdrawal.ts';

function ready(): Pose {
  return {
    hip: [0, 0.898, 0, 0, 0, 0],
    head: [0, 0, 0],
    lean: 0,
    roll: 0,
    yaw: 0,
    feet: [
      [0.17, 0, 0.105, 0, 8, 4],
      [-0.17, 0, -0.105, 0, -8, -4],
    ],
    arms: [
      [64, 14, 94, 19, -1, 2],
      [64, 14, 94, 19, -1, 2],
    ],
  };
}
const spare = (): ArmPath => ({ loaded: false, delay: 0, settle: 0.6, guard: ready().arms[0] });

// The moving elbow travels into the gap left by another person's guard.
// Keep only this pair of empty hands in the fixture.
function pair(spacing: number) {
  const shell = envelopes(outfit);
  const people = listeners()
    .slice(0, 2)
    .map((p, id) => ({ ...p, style: id, scale: 1 }));
  const p = people[0],
    h = { guard: 0, visitor: 2, start: 0.8, time: 0.89, end: 1, pads: [null, null] };
  const arm = spare(),
    r: Withdrawal = { turnAt: 1.17, turn: [0, 0, 0], release: 1, arms: [arm, spare()] };
  const cover: Cover = { start: 1.03, end: 1.61, angles: ready().arms[1] };
  const locate = (id: number) => ({ x: spacing * id, z: 0, yaw: 0 });
  const acts = people.map(({ id }) => (t: number) => {
    const pose = ready();
    if (!id) {
      pose.arms[0][1] += 14 * Math.exp(-(((t - 1.34) / 0.115) ** 2));
      if (arm.bow) arcPose(pose, 0, arcAt(t - h.end, arm.bow), t - r.turnAt);
    } else coverArm(pose, 1, t, cover);
    return { pose, mark: locate(id) };
  });
  const frame = (dt: number) => ({ obs: [shell(people[1], acts[1](h.end + dt))] });
  const ctx = {
    p,
    h,
    r,
    acts,
    people,
    locate,
    frame,
    shell,
    cues: { cover: [[], [], [], [cover]], withdrawals: [[r], []] },
    reaches: () => true,
    anchorOK: () => true,
  };
  function space(t: number) {
    const [a, b] = people.map(q => shell(q, acts[q.id](t)));
    return Math.min(
      ...[
        clearance(a, 0, b, 0.05),
        clearance(a, 0, a, 0.05, false, true),
        clearance(b, 1, b, 0.05, false, true),
      ].map(x => x?.gap ?? 0.05),
    );
  }
  return { ctx, space, cover, arm };
}
describe('Two arms sharing the return to the beat', () => {
  it('clears the posed short sleeves together only while the corridor is narrow', () => {
    const { ctx, space, arm, cover } = pair(0.66);
    const surface = inspectSleeves(ctx.people, ctx.acts);
    expect(surface(ctx.h, 1.34).hits).toContainEqual(
      expect.objectContaining({ from: 'LeftUpperArm', to: 'RightUpperArm', other: 1 }),
    );
    expect(space(1.34)).toBeLessThan(-0.02);
    const other = ctx.acts.map((act, i) => act(1.34).pose.arms[1 - i]);
    fitPassage(ctx, [ctx]);
    for (const curve of [arm.bow, cover.bend]) expect(curve?.flat().some(x => Math.abs(x) > 0.1)).toBe(true);
    expect(ctx.acts.map((act, i) => act(1.34).pose.arms[1 - i])).toEqual(other);
    expect(surface(ctx.h, 1.34).hits).toHaveLength(0);
    const samples = Array.from({ length: 301 }, (_, i) => space(0.8 + i / 240));
    expect(Math.min(...samples)).toBeGreaterThan(0.001);
    const snapshot = ctx.acts.map(a => a(1.31));
    for (const a of ctx.acts) {
      a(2.1);
      a(0.6);
    }
    expect(ctx.acts.map(a => a(1.31))).toEqual(snapshot);
    const open = pair(0.84);
    fitPassage(open.ctx, [open.ctx]);
    expect(open.arm.bow).toBeUndefined();
    expect(open.cover.bend).toBeUndefined();
  }, 20000);

  it('keeps both sleeves clear when the next reach starts during the previous recovery', () => {
    const { ctx, space } = pair(0.66);
    // Mimic two composed gestures reaching their narrowest point between
    // the two release clocks. Reuse the identical cloth for measurement.
    const base = ctx.acts.slice();
    const curves = ctx.cues.cover;
    ctx.acts.splice(
      0,
      2,
      ...base.map((act, id) => (time: number) => {
        const frame = act(time);
        for (const c of curves[2 * id + id]) if (!c.angles) coverArm(frame.pose, id, time, c);
        return frame;
      }),
    );
    const stroke = (at: number): NonNullable<Withdrawal['swings']> => [
      { direction: -1, at: at - 1, width: 0.49, tail: 0.36, join: 0.183, knots: [null, null] },
      { direction: 1, at, width: 0.6, tail: 0.36, join: 0.22, knots: [null, null] },
    ];
    ctx.r.swings = stroke(1.02);
    const other = { p: ctx.people[1], h: { ...ctx.h, guard: 1 }, r: { ...ctx.r, swings: stroke(1.065) } };
    const snapshot = structuredClone([ctx.r, other.r]);
    const before = ctx.acts.map(act => [act(0.78), act(1.96)]);
    expect(space(1.34)).toBeLessThan(-0.02);
    finishExit(ctx, [ctx, other]);
    expect([ctx.r, other.r]).toEqual(snapshot);
    expect(curves[0].some(c => !c.angles && c.bend)).toBe(true);
    expect(curves[3].some(c => !c.angles && c.bend)).toBe(true);
    const samples = Array.from({ length: 289 }, (_, i) => space(1.04 + i / 480));
    expect(Math.min(...samples)).toBeGreaterThan(0);
    expect(ctx.acts.map(act => [act(0.78), act(1.96)])).toEqual(before);
  }, 20000);

  it('keeps the surface still until the last palm releases and both soles still throughout a weight shift', () => {
    const a = spare();
    a.bow = Array.from({ length: 9 }, () => [...Array(11).fill(0), 6, -3, 2, 0.017, -0.013]);
    const row: Withdrawal = { release: 1, turnAt: 1.15, turn: [0, 0, 0], arms: [a, null] };
    const fine = splitElbowArc(splitElbowArc(a.bow));
    const rig = makeRig();
    const plants = (pose: Pose) => {
      applyPose(rig, pose);
      return ['LeftFoot', 'LeftToes', 'RightFoot', 'RightToes'].map(name =>
        rig.bones[name].getWorldPosition(new Vector3()),
      );
    };
    const initial = ready(),
      feet = plants(initial);
    for (const t of [1.44, 0.98, 1.15, 1.19, 1.93, 1.44, 2.04, 2.35]) {
      const pose = ready();
      pose.hip = initial.hip;
      turnAside(pose, t, [row]);
      expect(initial.hip).toEqual(ready().hip);
      if (t <= row.turnAt || t >= 2.04) expect(pose.hip).toEqual(initial.hip);
      if (t === 1.44) {
        expect(pose.hip[0]).toBeCloseTo(0.017, 10);
        expect(pose.hip[2]).toBeCloseTo(-0.013, 10);
        expect(pose.yaw).toBeCloseTo(6, 10);
      }
      plants(pose).forEach((v, i) => expect(v.distanceTo(feet[i])).toBeLessThan(1e-9));
      const base = arcAt(t - 1, a.bow);
      expect(base).toHaveLength(16);
      arcAt(t - 1, fine).forEach((n, i) => expect(n).toBeCloseTo(base[i], 11));
    }
    const support = ready();
    support.support = { side: 0, weight: 1, x: 0.3, z: 0.4 };
    const saved = structuredClone(support);
    turnAside(support, 1.44, [row]);
    expect(support).toEqual(saved);
  });

  it('yields from a moving shoulder without freezing the beat or taking over a busy arm', () => {
    const arm: Cover = {
      start: 2,
      end: 2,
      bend: Array.from({ length: 9 }, () => [1.6, -0.85, 0.1, -0.32, 0.07, -0.44, 0.08]),
    };
    const samples = [2.06, 1.61, 1.86, 2.45, 2, 2.06];
    const results = samples.map(t => {
      const frame = ready();
      frame.arms[1][0] += 20 * Math.sin(18 * t);
      const prior = structuredClone(frame);
      coverArm(frame, 1, t, arm);
      if (t < 1.696 || t > 2.35) expect(frame).toEqual(prior);
      const weight = coverWeight(t, arm);
      const expected = arcAt(coverClock(t, arm), arm.bend!);
      expect(frame.arms[1][0] - prior.arms[1][0]).toBeCloseTo(weight * expected[0], 10);
      expect(frame.shoulders?.[1]?.[0] ?? 0).toBeCloseTo(weight * expected[5], 10);
      expect(frame.arms[0]).toEqual(prior.arms[0]);
      expect(frame.feet).toEqual(prior.feet);
      return frame;
    });
    expect(results[0]).toEqual(results.at(-1));
    const planted = ready();
    planted.support = { side: 1, weight: 1, x: 0.15, z: 0.4 };
    const shoving = ready();
    shoving.push = { side: 1, weight: 0.68, x: 0, y: 1, z: 0.28 };
    for (const p of [planted, shoving]) {
      const before = structuredClone(p);
      coverArm(p, 1, 2, arm);
      expect(p).toEqual(before);
    }
  });

  it('uses the actual approach and cover clocks without dragging a loaded arm', () => {
    const shift = [12, -5, 7, 2, -4, 1, -3];
    const cover: Cover = {
      start: 2,
      end: 2.7,
      angles: ready().arms[0],
      bend: Array.from({ length: 9 }, () => shift.slice()),
    };
    for (const dt of [-0.85, -0.76, -0.21, -0.02, 0, 0.017]) {
      const p = ready();
      entryPose(p, 0, dt, shift);
      expect(p.arms[0][0]).toBeCloseTo(64 + 12 * entryWeight(dt), 12);
      if (dt >= 0 || dt <= -0.85) expect(p.arms).toEqual(ready().arms);
    }
    for (const t of [1.69, 1.78, 2.49, 2.97, 3.08]) {
      const a = ready(),
        b = ready();
      coverArm(a, 0, t, cover);
      coverArm(b, 0, t, { ...cover, bend: undefined });
      expect(a.arms[0][0] - b.arms[0][0]).toBeCloseTo(
        coverWeight(t, cover) * arcAt(coverClock(t, cover), cover.bend!)[0],
        10,
      );
      const c = ready();
      c.push = { side: 0, weight: 1, x: 0, y: 1, z: 0 };
      coverArm(c, 0, t, cover);
      expect(c.arms).toEqual(ready().arms);
      expect(c.shoulders).toBeUndefined();
    }
  });
});
