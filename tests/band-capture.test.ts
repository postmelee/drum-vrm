import { dancerFrame, dancerPlan } from '../src/band/crowd/dancer-camera';
import { floorY } from '../src/band/crowd/room';

import { expect, it } from 'vitest';
import { Vector3, PerspectiveCamera } from 'three';
import { applyPose, makeRig } from '../scripts/audience/floor-rig.mjs';
import { parseMotion, loopRoutine } from '../scripts/audience/motion-bank.mjs';
import { choreograph } from '../src/band/crowd/choreography';
import { sampleClip, selectClip, referencePose, passingGesture, type ReferenceClip } from '../src/band/crowd/reference';
import { hz, type Response } from '../src/band/crowd/drive';
import { pathRate, pathReader } from '../src/band/crowd/flow';
import { listeners, bounds } from '../src/band/crowd/people';
import type { Solo } from '../src/band/crowd/turns';

// Synthetic pose rows only. The stance and arm travel are intentionally
// asymmetric so a mirrored pose or a stale bank can be distinguished.
function example(): ReferenceClip {
  const frames = Array.from({ length: 61 }, (_, i) => {
    const u = i / 60,
      y = 0.828 - 0.045 * Math.sin(Math.PI * u);
    return [
      0.015,
      y,
      0.002,
      0,
      9,
      0,
      15,
      4,
      8,
      10,
      18,
      -5,
      27 + u * 41,
      10,
      22 + u * 42,
      18,
      0,
      0,
      -11,
      21,
      67,
      14,
      4,
      2,
      0.168,
      0,
      0.031,
      0,
      10,
      0,
      0,
      -0.155,
      i < 40 ? 0 : 0.081 * Math.sin(((i - 40) * Math.PI) / 20),
      -0.048,
      0,
      -8,
      0,
      0,
    ];
  });
  return { name: 'Lean', move: 'Slam', beats: 4, seconds: 2, frames };
}
const solo: Solo = {
  section: 1,
  start: 1,
  end: 4,
  arrive: 0.73,
  depart: 4.21,
  beats: 4,
  move: 'Slam',
  yaw: Math.PI,
  mirror: false,
  bend: 0,
  x: 0,
  z: 8,
};
function scene(clip: ReferenceClip = example()) {
  const person = { ...listeners(1)[0], x: 0, z: 8, scale: 1 };
  const zero = Array(6 * hz).fill(0);
  const response: Response = {
    drive: zero,
    impact: zero,
    open: zero,
    beat: zero.map((_, i) => (2 * i) / hz),
    bursts: [],
    reference: { version: 1, clips: [clip] },
    solos: [[solo]],
  };
  const paths = new Int16Array((6 * pathRate + 1) * 2);
  for (let i = 1; i < paths.length; i += 2) paths[i] = 16000;
  return { person, response, paths };
}
it('rejects incomplete, non-finite, unreachable and ambiguous banks before baking', () => {
  const lean = example();
  const make = (c: unknown) => parseMotion({ version: 1, clips: [c] });
  expect(make({ ...lean, sourcePixels: 'private' }).clips[0]).toEqual(lean);
  for (const x of [
    { name: '../bad' },
    { move: 'toString' },
    { beats: 5 },
    { frames: lean.frames.slice(1) },
    { hand: [0, 1, 1.5, 2, 2] },
  ])
    expect(() => make({ ...lean, ...x })).toThrow(/Invalid local/);
  for (const [i, x] of [
    [11, Infinity],
    [25, -0.04],
    [24, 1.24],
    [16, NaN],
  ]) {
    const c = example();
    c.frames[1][i] = x;
    expect(() => make(c)).toThrow();
  }
  expect(() => parseMotion({ version: 1, clips: [lean, { ...lean, name: 'LEAN' }] })).toThrow(/name/);
});
it('rejects sliding flat ankles but permits the same travel while stepping', () => {
  for (const foot of [24, 31]) {
    const clip = example();
    const read = () => parseMotion({ version: 1, clips: [clip] });
    clip.frames[23][foot + 2] += 0.014;
    expect(read).toThrow(/sliding support at frame 23/);
    clip.frames[23][foot + 1] = 0.017;
    expect(read).not.toThrow();
  }
});
it('samples a planted interval with no overshoot and never mutates a source row', () => {
  const c = example(),
    copy = structuredClone(c);
  const rig = makeRig();
  for (let k = 0; k <= 480; k++) {
    const p = sampleClip(c, k / 480);
    expect(p.feet[0]).toEqual([0.168, 0, 0.031, 0, 10, 0, 0]);
    if (k <= 312) expect(p.feet[1][1]).toBe(0);
    expect(p.feet[1][1]).toBeGreaterThanOrEqual(0);
    expect(applyPose(rig, p).err).toBeLessThan(1e-6);
    p.arms[0][1] += 1;
  }
  expect(c).toEqual(copy);
});
it('matches beat counts, mirrors the supporting hand and is repeatable across seeks', () => {
  const c = example();
  c.hand = [0, 0.86, 1.14, 0.38, 0.15];
  const { person, response: q, paths } = scene(c);
  expect(selectClip(q.reference!, { ...solo, beats: 8 })).toBeUndefined();
  expect(referencePose(q, { ...solo, move: 'Windmill' }, 1)).toBeUndefined();
  const a = choreograph([person], q, paths)[0];
  const b = choreograph([person], { ...q, solos: [[{ ...solo, mirror: true }]] }, paths)[0];
  const p = a(2.5).pose,
    m = b(2.5).pose;
  expect(p).toEqual(sampleClip(c, 0.5));
  expect(m.support).toMatchObject({ side: 1, weight: 1, x: -0.38, z: 0.15 });
  expect(m.feet[1][0]).toBe(-p.feet[0][0]);
  expect(m.arms[0]).toEqual(p.arms[1]);
  a(4.33);
  a(0.01);
  expect(a(2.5).pose).toEqual(p);
  expect(a(1.1).pose.support).toBeUndefined();
});
it('uses arm timing for passing visitors without changing their path or stance', () => {
  const { person, response: q } = scene();
  q.visits = [[{ start: 1, end: 4, section: 1 }]];
  const f = passingGesture(person, q, []),
    base = sampleClip(example(), 0);
  const p = structuredClone(base);
  f!(p, 2.5);
  expect(p.feet).toEqual(base.feet);
  expect(p.hip.slice(0, 4)).toEqual(base.hip.slice(0, 4));
  expect(p.arms).not.toEqual(base.arms);
  expect(passingGesture(person, q, [solo])).toBeUndefined();
  const empty = structuredClone(base);
  f!(empty, 4.1);
  expect(empty).toEqual(base);
});
it('closes a standalone clip on the same world-space pose even with a full revolution', () => {
  const c = example();
  for (const [i, row] of c.frames.entries()) for (const k of [3, 8, 10, 28, 35]) row[k] += (360 * i) / 60;
  const curve = loopRoutine(c),
    rig = makeRig();
  function pose(t: number) {
    applyPose(rig, curve.pose(t));
    return Object.values(rig.bones).map(b => b.getWorldPosition(new Vector3()));
  }
  const first = pose(0),
    middle = pose(2),
    last = pose(4);
  expect(Math.max(...first.map((p, k) => p.distanceTo(last[k])))).toBeLessThan(1e-8);
  expect(Math.max(...first.map((p, k) => p.distanceTo(middle[k])))).toBeGreaterThan(0.2);
});

it('finds the high foot, clears a foreground neighbour and holds a full-body shot at its apex', () => {
  const c = example();
  c.frames.forEach((row, i) => {
    const h = Math.max(0, 1 - ((i - 17) / 11) ** 2);
    row[25] = h * 0.81;
    row[24] = 0.168;
    row[26] = h * 0.71 + 0.031;
  });
  const { response: q } = scene(c);
  const paths = new Int16Array((6 * pathRate + 1) * 4);
  for (let i = 0; i <= 6 * pathRate; i++) {
    paths[2 * i + 1] = 16000;
    paths[2 * (6 * pathRate + 1 + i) + 1] = 13800;
  }
  const events = dancerPlan(q, pathReader(paths, 2), 2);
  expect(events).toHaveLength(1);
  const [e] = events;
  expect(e.time).toBeCloseTo(solo.start + (17 / 60) * (solo.end - solo.start));
  expect(Math.abs(Math.sin(e.angle))).toBeGreaterThan(0.75);
  const cam = new PerspectiveCamera(32, 16 / 9, 0.025, 40);
  for (const dt of [-0.6, 0, 0.62]) {
    const shot = dancerFrame(events, e.time + dt);
    cam.position.copy(shot.eye);
    cam.lookAt(shot.aim);
    cam.fov = shot.fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    for (const pos of [
      [0, 0, 0.27],
      [0, 2, 0],
      [-0.18, 1, -0.8],
    ]) {
      const p = new Vector3(pos[0], floorY + pos[1], 8 + pos[2]).project(cam);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.94);
    }
  }
});
it('does not flip at a half-turn or depend on the order of camera evaluation', () => {
  const base = { id: 3, x: 1.8, z: 7.3, angle: 0.24, score: 2, side: 1, start: 2, end: 5, time: 4 };
  const shots = [base, { ...base, id: 7, x: -1.8, start: 8, end: 10, time: 9, angle: Math.PI + 0.24 }];
  const expected = dancerFrame(shots, 6.582);
  let prev = dancerFrame(shots, 0);
  for (let i = 1; i <= 720; i++) {
    const f = dancerFrame(shots, i / 60);
    expect(f.eye.distanceTo(prev.eye)).toBeLessThan(0.19);
    expect(Math.abs(f.eye.x)).toBeLessThanOrEqual(bounds.x);
    expect(f.eye.z).toBeGreaterThanOrEqual(bounds.front);
    expect(f.eye.z).toBeLessThanOrEqual(bounds.back);
    prev = f;
  }
  expect(dancerFrame(shots, 6.582)).toEqual(expected);
});
