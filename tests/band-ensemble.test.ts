import { expect, it } from 'vitest';
import { applyPose, makeRig } from '../scripts/audience/floor-rig.mjs';
import {
  combineMotion,
  layerJoints,
  upperRoutine,
  loopRoutine,
  parseMotion,
} from '../scripts/audience/motion-bank.mjs';
import { choreograph } from '../src/band/crowd/choreography';
import { hz, opening, type Response } from '../src/band/crowd/drive';
import { ensemble } from '../src/band/crowd/ensemble';
import { pathRate, pathReader, planPaths } from '../src/band/crowd/flow';
import { momentAt, moments } from '../src/band/crowd/moments';
import { listeners } from '../src/band/crowd/people';
import {
  passingGesture,
  phrasePhase,
  sampleClip,
  selectClip,
  type Accent,
  type ReferenceClip,
} from '../src/band/crowd/reference';
import type { Move, Solo } from '../src/band/crowd/turns';

// Synthetic angular sweeps with an asymmetric leg lift. No captured data.
function action(move: Move, upperOnly = false): ReferenceClip {
  const frames = Array.from({ length: 61 }, (_, index) => {
    const a = (index * Math.PI) / 30;
    const wave = Math.sin(a);
    const lift = !upperOnly && index > 15 && index < 45 ? -Math.cos(a) * 0.29 : 0;
    return [
      0,
      0.846 + 0.043 * wave,
      0,
      12 * wave,
      6,
      0,
      35 + 13 * wave,
      19 * wave,
      -17,
      53,
      8,
      7,
      66,
      83,
      12,
      6,
      0,
      0,
      -56 + 33 * wave,
      71,
      24,
      7,
      0,
      2,
      0.14,
      lift,
      0.025,
      0,
      16,
      0,
      0,
      -0.14,
      0,
      -0.025,
      0,
      -16,
      0,
      0,
    ];
  });
  return { name: move + (upperOnly ? 'Arms' : 'Step'), beats: 4, move, frames, seconds: 2, upperOnly };
}

it('accelerates different dancers independently without moving a support or reversing a step', () => {
  const clip = action('Windmill');
  clip.hand = [0, 1.18, 1.37, 0.29, -0.08];
  const solo: Solo = {
    start: 2,
    end: 6,
    arrive: 1.5,
    depart: 6.5,
    x: 0,
    z: 0,
    beats: 4,
    mirror: false,
    bend: 0,
    move: 'Windmill',
    yaw: 0,
    section: 0,
  };
  const p = listeners(1)[0];
  for (const handed of [-1, 1]) {
    const dancer = { ...p, handed, phase: handed === 1 ? 0 : Math.PI };
    let before = 0;
    for (let k = 0; k <= 1000; k++) {
      const phase = k / 1000;
      const at = phrasePhase(clip, solo, phase, dancer);
      expect(Math.abs(at - phase)).toBeLessThan(0.042);
      if (k) expect(Math.abs((at - before) * 1000 - 1)).toBeLessThan(0.227);
      if (phase <= 0.085 || phase >= 0.913 || (phase >= 0.475 && phase <= 0.809)) expect(at).toBe(phase);
      before = at;
    }
    expect((phrasePhase(clip, solo, 0.28, dancer) - 0.28) * handed).toBeGreaterThan(0.018);
  }
});
function floor(count: number, duration = 21) {
  const people = listeners(count);
  for (const p of people) {
    p.x = 1.37 * ((p.id % 8) - 3.5);
    p.z = 5.12 + Math.floor(p.id / 8) * 1.3;
    p.role = p.id % 9 ? 'bang' : 'watch';
    p.scale = 1;
  }
  const lane = Array(duration * hz).fill(1);
  const q: Response = {
    beat: lane.map((_, i) => (2 * i) / hz),
    open: lane,
    drive: lane,
    impact: lane,
    visits: people.map(() => []),
    solos: people.map(() => []),
    bursts: [{ start: 0, end: duration, peak: 1 }],
    reference: { version: 1, clips: [action('Rebound'), action('Windmill'), action('Slam', true)] },
  };
  const frames = 1 + duration * pathRate;
  const paths = new Int16Array(people.length * 2 * frames);
  function record() {
    for (const p of people)
      for (let k = 0; k < frames; k++)
        paths.set([Math.round(p.x * 2000), Math.round(p.z * 2000)], 2 * (p.id * frames + k));
  }
  const rows = (settings = q) => {
    const plan = ensemble(people, settings, paths)!;
    const path = pathReader(paths, count);
    return people.map(p => plan(p, t => ({ ...path(p.id, t), yaw: 0 })));
  };
  record();
  return { people, paths, q, record, rows };
}

it('preserves the timing of a partial observation and loops only the upper joints', () => {
  const input = action('Slam', true);
  input.frames.at(-1)![12] -= 48;
  const source = structuredClone(input);
  const layer = upperRoutine(input);
  const at = (s: number) => layer.pose((layer.beats * s) / layer.seconds);
  const first = at(0);
  expect(layer.upperOnly).toBe(true);
  expect(layer.recordedSeconds).toBe(input.seconds);
  expect(layer.seconds).toBeCloseTo(input.seconds + 0.36);
  expect(layer.sampleRate).toBe(240);
  expect(layerJoints).toHaveLength(19);
  expect(new Set(layerJoints).size).toBe(19);
  for (const name of layerJoints) expect(name).not.toMatch(/Hips|Leg|Foot|Toes/);
  for (const seconds of [0, 0.51, 1, 1.79, 2]) {
    const p = at(seconds),
      q = sampleClip(input, seconds / input.seconds);
    expect(p.arms[0][0]).toBeCloseTo(q.arms[0][0], 10);
    expect(p.arms[1][0]).toBeCloseTo(q.arms[1][0], 10);
    expect(p.yaw).toBeCloseTo(q.yaw, 10);
    expect(p.hip).toEqual(first.hip);
    expect(p.feet).toEqual(first.feet);
    expect(p.support).toBeUndefined();
  }
  expect(at(2.18).arms[0][0]).toBeCloseTo(first.arms[0][0] - 24);
  expect(layer.pose(layer.beats)).toEqual(first);
  for (const s of [0, input.seconds, layer.seconds]) {
    const near = at(s + (s === 0 ? 1 : -1) * 1e-5);
    expect(near.arms[0][0]).toBeCloseTo(at(s).arms[0][0], 4);
  }
  expect(input).toEqual(source);
  expect(() => upperRoutine(action('Slam'))).toThrow(/upper-body/);
});

it('fits a layer in hip space and preserves the original steps without sharing the support arm', () => {
  const foot = action('Slam'),
    upper = action('Rebound', true);
  const lower = loopRoutine(foot),
    arms = upperRoutine(upper);
  const pair = combineMotion(foot, upper);
  expect(pair.seconds).toBe(lower.seconds * pair.pair.steps);
  expect(Math.abs((pair.pair.gestures * arms.seconds) / pair.seconds - 1)).toBeLessThanOrEqual(0.15);
  expect(pair.pair.steps).toBeGreaterThan(1);
  const top = makeRig(),
    bottom = makeRig(),
    both = makeRig();
  for (const u of [0, 0.14, 0.47, 0.55, 0.85, 0.28, 0.14, 1]) {
    const beat = u * pair.beats,
      kp = u * pair.pair.gestures;
    const a = arms.pose((kp % 1) * arms.beats);
    const b = lower.pose(beat % lower.beats);
    const p = pair.pose(beat);
    expect(p.upperLocal).toBe(true);
    expect(p.feet).toEqual(b.feet);
    expect(p.hip).toEqual(b.hip);
    applyPose(top, a);
    applyPose(bottom, b);
    applyPose(both, p);
    for (const [name, bone] of Object.entries(both.bones)) {
      if (layerJoints.includes(name))
        expect(bone.quaternion.angleTo(top.bones[name].quaternion)).toBeLessThan(1e-6);
      else expect(bone.matrixWorld.elements).toEqual(bottom.bones[name].matrixWorld.elements);
    }
  }
  expect(pair.pose(pair.beats)).toEqual(pair.pose(0));
  expect(() => combineMotion({ ...foot, hand: [1, 0.3, 1, 0, 0.5] }, upper)).toThrow(/support/);
  expect(() => combineMotion(upper, foot)).toThrow(/step/);
  expect(() => combineMotion({ ...foot, seconds: 0 }, upper)).toThrow(/duration/);
});

it('allows a partial observation only as an upper-body gesture', () => {
  const arms = action('Slam', true),
    whole = action('Slam');
  const read = (clip: unknown) => parseMotion({ version: 1, clips: [clip] });
  const bank = read(arms);
  expect(bank.clips[0].upperOnly).toBe(true);
  const s: Solo = {
    move: 'Slam',
    beats: 4,
    start: 1,
    end: 3,
    arrive: 0.7,
    depart: 3.3,
    section: 0,
    yaw: 0,
    mirror: false,
    bend: 0,
    x: 0,
    z: 8,
  };
  expect(selectClip(bank, s)).toBeUndefined();
  expect(selectClip({ version: 1, clips: [...bank.clips, whole] }, s)).toBe(whole);
  expect(() => loopRoutine(bank.clips[0])).toThrow(/full-body/);
  for (const extra of [{ upperOnly: 1 }, { hand: [0, 0.71, 0.92, 0.02, 0.22] }, { frames: whole.frames }])
    expect(() => read({ ...arms, ...extra })).toThrow(/Invalid local/);
  const { people, q } = floor(1);
  const m: Accent = { start: 1, end: 3, side: 1, clip: arms, power: 1, passing: false };
  const rest = sampleClip(whole, 0),
    posed = structuredClone(rest);
  passingGesture(people[0], q, [], [m])!(posed, 1.5);
  expect(posed.feet).toEqual(rest.feet);
  expect(posed.hip).toEqual(rest.hip);
  expect(posed.arms).not.toEqual(rest.arms);
  expect(posed.lean).not.toBe(rest.lean);
});

it('preserves horizontal anchors and transfers weight before a compact stamp', () => {
  const { people, q } = floor(1);
  const whole = action('Slam');
  for (const sign of [1, -1]) {
    const m: Accent = { start: 0, end: 2, side: sign, clip: whole, power: 1, passing: false };
    const rest = sampleClip(whole, 0);
    const up = sign === 1 ? 0 : 1;
    const gesture = passingGesture(people[0], q, [], [m])!;
    const pose = structuredClone(rest);
    gesture(pose, 1);
    expect(pose.feet[1 - up]).toEqual(rest.feet[1 - up]);
    expect(pose.feet[up][1]).toBeGreaterThan(0.09);
    expect(pose.hip[0] * sign).toBeLessThan(-0.02);
    pose.feet[up][1] = 0;
    expect(pose.feet).toEqual(rest.feet);
    const air = structuredClone(rest);
    air.feet[1 - up][1] = 0.13;
    gesture(air, 1);
    expect(air.feet[up][1]).toBe(0);
  }
});

it('shortens only the blocked arm of a moving visitor and leaves the gait alone', () => {
  const { q, people, record, rows } = floor(2);
  Object.assign(people[0], { x: 0, z: 8 });
  Object.assign(people[1], { x: 0.54, z: 8 });
  record();
  const whole = action('Windmill');
  for (const frame of whole.frames) frame[6] = 58;
  q.reference!.clips = [whole];
  q.visits![0] = [{ start: 1, end: 5, section: 0 }];
  const clip = rows()[0][0],
    t = (clip.start + clip.end) * 0.5;
  const close = sampleClip(whole, 0),
    free = structuredClone(close);
  passingGesture(people[0], q, [], [clip])!(close, t);
  passingGesture(people[0], q, [], [{ ...clip, room: undefined }])!(free, t);
  expect(close.arms[0][1]).toBeLessThan(free.arms[0][1] - 38);
  expect(close.arms[0][2]).toBeGreaterThan(free.arms[0][2] + 16);
  expect(close.arms[1]).toEqual(free.arms[1]);
  expect(close.lean).toBeLessThan(free.lean - 9);
  expect(close.feet).toEqual(free.feet);
});

it('reserves the front, rear recipient and neighbours during a catch, with two distinct pickups around it', () => {
  const { people, record, q, rows } = floor(6, 7);
  for (const p of people) {
    p.x = p.id * 0.6;
    p.z = 8;
    q.visits![p.id] = [{ start: 0.1, end: 6.9, section: 0 }];
  }
  q.catches = [
    {
      visitor: 0,
      guard: 1,
      start: 3,
      end: 3.26,
      time: 3.12,
      nx: 1,
      nz: 0,
      speed: 1.8,
      cross: 0,
      impulse: 73,
      relays: [{ from: 1, to: 2, depth: 1, hit: 3, time: 3.08, impulse: 34, nx: 1, nz: 0 }],
    },
  ];
  record();
  const data = rows();
  for (const i of [0, 1, 2, 4]) {
    expect(data[i]).toHaveLength(2);
    const [first, last] = data[i];
    expect(first.end).toBeLessThan(2.32);
    expect(last.start).toBeGreaterThan(4.13);
    expect(first.clip.move).not.toBe(last.clip.move);
  }
  expect(data[5]).toHaveLength(1);
});

it('reserves lazy admissions before the first gesture, just as on a prepared floor', () => {
  const people = listeners(32);
  const drive = Array.from({ length: hz * 20 }, (_, i) => (i < 3 * hz || i >= 15 * hz ? 0.1 : 0.96));
  const q: Response = {
    drive,
    beat: drive.map((_, i) => (2 * i) / hz),
    impact: drive,
    ...opening(drive),
    reference: { version: 1, clips: [action('Rebound'), action('Slam')] },
  };
  const ready = structuredClone(q);
  const paths = planPaths(ready, people);
  const first = choreograph(people, q, paths);
  const planned = choreograph(people, ready, paths);
  const plan = ensemble(people, ready, paths)!;
  let visits = 0;
  for (const p of people) {
    const row = plan(p, t => planned[p.id](t).mark);
    for (const m of row) {
      const t = (m.start + m.end) / 2;
      if (m.passing) visits++;
      expect(first[p.id](t).pose).toEqual(planned[p.id](t).pose);
    }
  }
  expect(visits).toBeGreaterThan(0);
});

it('indexes the performed gestures on each person without rescheduling them on selection', () => {
  const duration = 21;
  const { people, q, paths, rows: plan } = floor(28, duration);
  q.visits![1] = [{ start: 1, end: 10, section: 0 }];
  const cast = choreograph(people, q, paths);
  const saved = structuredClone(q),
    before = paths.slice();
  const index = moments(people, q, paths, duration, cast);
  const expected = plan();
  for (const [id, row] of index.entries()) {
    expect(row.map(m => [m.kind, m.clip, m.start, m.end])).toEqual(
      expected[id].map(a => [a.passing ? 'visit' : 'crowd', a.clip.name, a.start, a.end]),
    );
    for (const [i, m] of row.entries()) {
      expect(momentAt(row, m.at)).toBe(i);
      expect(m.lo).toBeGreaterThanOrEqual(0);
      expect(m.hi).toBeLessThanOrEqual(duration);
    }
  }
  expect(index.flat().some(m => m.kind === 'visit')).toBe(true);
  expect(index.flat().some(m => m.kind === 'crowd')).toBe(true);
  expect(paths).toEqual(before);
  expect(q).toEqual(saved);
  const quiet = { ...q, reference: undefined };
  const empty = moments(people, quiet, paths, duration, choreograph(people, quiet, paths));
  expect(empty.flat()).toEqual([]);
  expect(momentAt(empty[0], 2)).toBe(-1);
});

it('distinguishes back supports from steps and follows the active encounter across overlapping reviews', () => {
  const { people, q, paths } = floor(4, 8);
  q.reference = undefined;
  const one = {
    start: 0.32,
    end: 0.53,
    time: 0.42,
    guard: 1,
    visitor: 0,
    nx: 1,
    nz: 0,
    impulse: 80,
    speed: 2,
    cross: 0,
  };
  const relay = { from: 1, to: 2, depth: 1, hit: 0.34, time: 0.38, impulse: 42, nx: 1, nz: 0 };
  q.catches = [
    {
      ...one,
      relays: [
        {
          ...relay,
          support: {
            side: 1,
            guard: 2,
            visitor: 1,
            start: 0.34,
            time: 0.44,
            end: 0.57,
            nx: 1,
            nz: 0,
            impulse: 42,
            pads: [null, { wrist: [0, 0, 0], rotation: [0, 0, 0, 1] }],
          },
        },
        { ...relay, from: 2, to: 3, time: 0.48, depth: 2 },
      ],
    },
    { ...one, start: 1.72, time: 1.86, end: 1.96, visitor: 1, guard: 0, relays: [] },
  ];
  const course = moments(people, q, paths, 8, []);
  expect(course.map(row => row[0].kind)).toEqual(['arrival', 'catch', 'support', 'step']);
  expect(course[2][0].at).toBe(0.57);
  expect(course[3][0].at).toBe(0.48);
  for (const row of course) expect(row[0]).toMatchObject({ lo: 0, hi: course[0][0].hi, number: 1 });
  expect(course[0][0].hi).toBeGreaterThan(1.72);
  expect(momentAt(course[1], 1.78)).toBe(1);
  expect(momentAt(course[1], 0.52)).toBe(0);
  expect(momentAt(course[1], 7.5)).toBe(-1);
});

it('shares different phrases during an opening and keeps spectators, quiet sections and seeks stable', () => {
  const { q, people, paths, rows: build } = floor(48);
  const active = choreograph(people, q, paths);
  const plan = ensemble(people, q, paths)!;
  const rows = people.map(p => plan(p, t => active[p.id](t).mark));
  expect(rows.filter(r => r.length > 0).length).toBeGreaterThan(24);
  for (const p of people.filter(p => p.role === 'watch')) expect(rows[p.id]).toHaveLength(0);
  const clips = rows.flat();
  const concurrent = clips.some(
    m =>
      new Set(clips.filter(c => c.start < m.start + 0.3 && c.end > m.start + 0.7).map(c => c.clip.move)).size >= 3,
  );
  expect(concurrent).toBe(true);
  const id = rows.findIndex(r => r.length);
  const t = (rows[id][0].start + rows[id][0].end) / 2;
  const pose = active[id](t).pose;
  active[id](t + 5.5);
  active[id](0.06);
  expect(active[id](t).pose).toEqual(pose);
  const cut = build({ ...q, open: q.open.map((value, i) => (i === 7 * hz ? 0 : value)) });
  expect(cut.flat().some(m => m.start < 7 && m.end > 7)).toBe(false);
  const silent = choreograph(people, { ...q, open: q.open.map(() => 0) }, paths);
  const plain = choreograph(people, { ...q, open: q.open.map(() => 0), reference: undefined }, paths);
  expect(silent[id](t).pose).toEqual(plain[id](t).pose);
  const repeat = choreograph(people, structuredClone(q), paths.slice());
  expect(repeat[id](t).pose).toEqual(pose);
});
