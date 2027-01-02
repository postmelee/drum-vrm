import { it, expect } from 'vitest';
import { planPushes } from '../scripts/audience/pushes.mjs';
import { contactVisits, traffic } from '../scripts/audience/traffic.mjs';
import type { Response } from '../src/band/crowd/drive';
import { listeners } from '../src/band/crowd/people';
import { withoutArmFit } from '../src/band/crowd/moments';
import { choreograph } from '../src/band/crowd/choreography';
import { applyPose, makeRig } from '../scripts/audience/floor-rig.mjs';
import { Vector3 } from 'three';
import { pathRate } from '../src/band/crowd/flow';

function pair() {
  const people = listeners(2).map((p, id) => ({
    ...p,
    x: id * 0.08,
    z: id ? 7.71 : 8.26,
    yaw: 0,
    scale: 1,
    period: 0.51,
    shift: 0.2,
    handed: 1,
    roll: 0,
    role: 'watch' as const,
  }));
  const zero = Array(100).fill(0);
  const hits = people.map(p => [
    {
      other: 1 - p.id,
      time: 2,
      speed: 2.3,
      nx: 0,
      nz: p.id ? -1 : 1,
      impulse: 90,
      mass: 76,
      vx: 0,
      vz: p.id ? 0.43 : -1.87,
      ox: 0,
      oz: p.id ? -1.87 : 0.43,
    },
  ]);
  const cues: Response = {
    impacts: hits,
    drive: zero.map(() => 0.6),
    beat: zero.map((_, i) => i / 10),
    open: zero,
    impact: zero,
    bursts: [],
    solos: [[], []],
    visits: [[], []],
  };
  const stride = pathRate * 5 + 1;
  const paths = new Int16Array(stride * 2 * people.length);
  for (const p of people)
    for (let i = 0; i < stride; i++) {
      const dt = Math.min(0.6, Math.max(-0.6, i / pathRate - 2));
      const rear = p.id ? (dt <= 0 ? 0.43 : -0.79) : dt <= 0 ? -1.87 : 0.31;
      paths[2 * (stride * p.id + i)] = Math.round(2000 * p.x);
      paths[2 * (stride * p.id + i) + 1] = Math.round(2000 * (p.z + dt * rear));
    }
  return { cues, paths, people, stride };
}

it('shows the same guard without either sleeve correction in the reference pane', () => {
  const { cues, people, paths } = pair();
  const guard = { start: 1, end: 1.4, angles: [52, 12, 94, 16, 2, -6] };
  const bend = Array.from({ length: 9 }, () => [2, -1, 7, 2, -2, 3, 0]);
  const fitted = { ...cues, cover: [[{ ...guard, bend }], [{ start: 1, end: 1.4, bend }], [], []] };
  const saved = structuredClone(fitted);
  const raw = withoutArmFit(fitted);
  expect(raw.cover).toEqual([[guard], [], [], []]);
  expect(raw.visits).toBe(cues.visits);
  const pose = (q: Response) => choreograph(people, q, paths)[0](1.2);
  const a = pose(raw),
    b = pose(fitted);
  expect(a.mark).toEqual(b.mark);
  for (const side of [0, 1]) expect(a.pose.arms[side]).not.toEqual(b.pose.arms[side]);
  expect(a.pose.arms[0]).toEqual(guard.angles);
  expect(a.pose.arms[1]).toEqual(pose(cues).pose.arms[1]);
  expect(a).toEqual(pose(withoutArmFit(fitted)));
  expect(fitted).toEqual(saved);
});

it('follows a reachable torso through contact and releases it after the step', () => {
  const { cues, paths, people, stride } = pair();
  const pushes = planPushes(people, cues, paths);
  expect(pushes.map(row => row.length)).toEqual([1, 0]);
  const hit = pushes[0][0];
  expect(hit.targets).toHaveLength(7);
  const evaluate = choreograph(people, { ...cues, pushes }, paths)[0];
  const expected = evaluate(2);
  const rig = makeRig();
  for (const index of [2, 3, 2]) {
    const { pose, mark } = evaluate(2 + (index - 2) * 0.04);
    expect(pose.push?.weight).toBeCloseTo(1);
    applyPose(rig, pose);
    const actual = rig.bones[hit.side ? 'RightHand' : 'LeftHand']
      .getWorldPosition(new Vector3())
      .applyAxisAngle(new Vector3(0, 1, 0), mark.yaw)
      .add(new Vector3(mark.x, 0, mark.z));
    expect(actual.distanceTo(new Vector3().fromArray(hit.targets[index]))).toBeLessThan(1e-6);
  }
  expect(evaluate(1.74).pose.push).toBeUndefined();
  expect(evaluate(2.32).pose.push).toBeUndefined();
  expect(evaluate(2)).toEqual(expected);
  // Space for an evasive step alone must not summon a long arm.
  for (let i = 0; i < stride; i++) paths[2 * (i + stride) + 1] -= 1900;
  expect(planPushes(people, cues, paths).flat()).toHaveLength(0);
});

it('counts a central contact once and distinguishes a completed crossing from an invitation', () => {
  const { cues, paths, people, stride } = pair();
  const invitation = { start: 1, end: 3, section: 0 };
  cues.visits = [[invitation], [invitation]];
  // Only one visitor crosses the rim. The other was there before the
  // opening, so the second visit must not count as an entry and exit.
  for (let i = 0; i < stride; i++) paths[2 * i] = Math.round((i / pathRate - 2) * 6000);
  const stats = traffic(people, cues, paths);
  expect(stats).toMatchObject({
    observedVisits: 2,
    observedVisitors: 2,
    completeCrossings: 1,
    returningVisitors: 1,
    impactPairs: 1,
    centralPairs: 1,
    centralWithTwoVisitors: 1,
    centralWithOneVisitor: 0,
  });
  // Force the second visitor to graze the outside without entering.
  for (let i = 0; i < stride; i++) paths[2 * (stride + i)] = 5500;
  expect(traffic(people, cues, paths)).toMatchObject({
    observedVisits: 1,
    observedVisitors: 1,
    completeCrossings: 1,
  });
});

it('follows the visitor through a second entry and keeps the strongest hit in the interval', () => {
  const { cues } = pair();
  cues.visits = [[], [{ start: 1, end: 4, section: 0 }]];
  // The second person makes two passes across the observation boundary.
  const path = (id: number, t: number) => ({
    x: id ? 3.4 * Math.abs(Math.cos(((t - 1) * 2 * Math.PI) / 3)) : 0,
    z: 7.95,
  });
  const hit = cues.impacts![1][0];
  cues.impacts![1] = [
    { ...hit, time: 0.99, impulse: 170 },
    { ...hit, time: 1.2, impulse: 64 },
    { ...hit, time: 1.75, impulse: 103 },
    { ...hit, time: 3.2, impulse: 103 },
    { ...hit, time: 4.01, impulse: 203 },
  ];
  const trips = contactVisits(cues, path);
  expect(trips).toHaveLength(1);
  expect(trips[0]).toMatchObject({ a: 1, b: 0, time: 1.75, around: [] });
  const { spans, events } = trips[0].trip;
  expect(events.map(e => e.time)).toEqual([1.2, 1.75, 3.2]);
  expect(spans).toHaveLength(2);
  for (const [start, end] of spans) {
    expect(path(1, start).x).toBeCloseTo(2.65, 4);
    expect(path(1, end).x).toBeCloseTo(2.65, 4);
    expect(path(1, (start + end) / 2).x).toBeLessThan(0.001);
  }
  expect(contactVisits({ ...cues, impacts: undefined }, path)).toEqual([]);
  expect(contactVisits(cues, () => ({ x: 0, z: 7.95 }))).toEqual([]);
  expect(contactVisits(cues, path)).toEqual(trips);
});

it('lists a shared impact once per qualifying visitor, with the tracked person first', () => {
  const { cues } = pair();
  const visit = { start: 1, end: 3, section: 0 };
  cues.visits = [[visit], [visit]];
  const trips = contactVisits(cues, (id, t) => ({ x: (t - 2) * (id ? 3 : -3), z: 7.95 }));
  expect(trips.map(row => [row.a, row.b, row.time])).toEqual([
    [0, 1, 2],
    [1, 0, 2],
  ]);
});
