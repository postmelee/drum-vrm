import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { fitGestureRoom, fitIdleRoom, fitIdleReach } from '../scripts/audience/gesture-room.mjs';
import { inspectSleeves } from '../scripts/audience/sleeve-surface.mjs';
import { outfit } from '../scripts/audience/live-assets.mjs';
import { choreograph } from '../src/band/crowd/choreography';
import { hz, type Response } from '../src/band/crowd/drive';
import { pathRate } from '../src/band/crowd/flow';
import { gestureRoom, idleHz, idleRoom, type GestureRoom, type IdleRoom } from '../src/band/crowd/gesture-room';
import { listeners } from '../src/band/crowd/people';
import type { Pose } from '../scripts/audience/floor-rig.mjs';

function scene(xs = [0]) {
  const people = listeners(xs.length);
  const count = 1 + 7 * pathRate;
  const paths = new Int16Array(2 * count * xs.length);
  for (const p of people) {
    Object.assign(p, { x: xs[p.id], z: 8, scale: 1, style: 7 });
    for (let k = 0; k < count; k++) {
      const i = 2 * (count * p.id + k);
      paths[i] = Math.round(2000 * p.x);
      paths[i + 1] = 16000;
    }
  }
  // A deliberately narrow, asymmetric guard with no source motion data.
  const pose: Pose = {
    hip: [0, 0.93, 0, 0, 0, 0],
    lean: 8,
    roll: 0,
    yaw: 0,
    head: [10, 0, 0],
    arms: [
      [2, 4, 79, 25, 0, 0],
      [6, 3, 65, 27, 0, 0],
    ],
    feet: [
      [0.13, 0, 0, 0, 0, 0, 0],
      [-0.13, 0, 0, 0, 0, 0, 0],
    ],
  };
  const frame = [
    ...pose.hip,
    pose.lean,
    pose.roll,
    pose.yaw,
    ...pose.head,
    ...pose.arms.flat(),
    ...pose.feet.flat(),
  ];
  const clip = { name: 'Fold', move: 'Slam' as const, beats: 4 as const, seconds: 2.5, frames: [frame, frame] };
  const drive = new Array<number>(7 * hz).fill(0.14);
  const cues: Response = {
    drive,
    beat: drive.map((_, k) => (2 * k) / hz),
    open: drive.map(() => 0),
    impact: drive.map(() => 0),
    bursts: [],
    solos: people.map(() => []),
    visits: people.map(p => (p.id ? [] : [{ start: 1, end: 5, section: 0 }])),
    reference: { version: 1, clips: [clip] },
  };
  return { people, cues, paths, pose };
}

describe('captured crowd arm clearance', () => {
  it('clears the dressed sleeve during a free phrase with identical steps, body and seek results', () => {
    const { people, cues, paths } = scene();
    const before = choreograph(people, cues, paths);
    const plan = fitGestureRoom(people, cues, paths, outfit);
    expect(plan[0].flat().length).toBeGreaterThan(0);
    const packed: GestureRoom[] = JSON.parse(JSON.stringify(plan));
    const after = choreograph(people, { ...cues, gestureRoom: packed }, paths);
    const probe = { guard: 0, visitor: 1, start: 0, end: 0, pads: [null, null] };
    const inspect = [before, after].map(acts => inspectSleeves(people, acts));
    const hits = [0, 0];
    for (let i = 0; i <= 60; i++) {
      const t = 1.5 + i / 20;
      const p = before[0](t);
      const f = after[0](t);
      expect(f.pose.feet).toEqual(p.pose.feet);
      expect(f.pose.hip).toEqual(p.pose.hip);
      expect(f.pose.head).toEqual(p.pose.head);
      expect(f.pose.lean).toEqual(p.pose.lean);
      expect(f.mark).toEqual(p.mark);
      expect(f.gaits).toEqual(p.gaits);
      for (let j = 0; j < 2; j++) hits[j] += inspect[j](probe, t).hits.length;
    }
    expect(hits[0]).toBeGreaterThan(30);
    expect(hits[1]).toBeLessThan(0.55 * hits[0]);
    const first = after[0](2.435);
    expect(after[0](5.8)).toEqual(before[0](5.8));
    expect(after[0](2.435)).toEqual(first);
    expect(after[0](2.435, true)).toEqual(before[0](2.435, true));
    expect(fitGestureRoom(people, { ...cues, gestureRoom: packed }, paths, outfit)).toEqual(plan);
    expect(fitGestureRoom(people, { ...cues, reference: undefined }, paths, outfit)).toEqual([]);
  });

  it('reserves individual face guards and the full approach and release of nearby pressure chains', () => {
    const { people, cues, paths } = scene([0, 1.82, 2.38]);
    cues.guards = [[[1.1, 4.8]], [], [], [], [], []];
    const one = fitGestureRoom(people, cues, paths, outfit);
    expect(one[0][0]).toHaveLength(0);
    expect(one[0][1].length).toBeGreaterThan(0);
    cues.yields = [
      {
        guard: 1,
        visitor: 2,
        start: 2.45,
        time: 2.47,
        end: 2.86,
        speed: 1.2,
        cross: 0,
        impulse: 21,
        nx: -1,
        nz: 0,
        relays: [],
      },
    ];
    expect(fitGestureRoom(people, cues, paths, outfit)[0]).toEqual([[], []]);
  });

  it('respects longer easing lobes used to bridge neighbouring catches', () => {
    const { people, cues, paths } = scene();
    cues.withdrawals = [
      [
        {
          release: 2.7,
          turnAt: 2.81,
          turn: [0, 0, 0],
          arms: [null, null],
          swings: [
            { at: 2, direction: -1, join: 0.2, width: 0.2, tail: 1.6, knots: [null, null] },
            { at: 3.1, direction: 1, join: 0.2, width: 0.3, tail: 1.65, knots: [null, null] },
          ],
        },
      ],
    ];
    expect(fitGestureRoom(people, cues, paths, outfit)[0]).toEqual([[], []]);
  });

  it('meets the return ramp at full weight and continuous velocity even between close holds', () => {
    const { pose } = scene();
    const start = 1.012;
    for (const seconds of [0.281, 0.31, 0.359, 0.36, 0.47]) {
      const arc = { start, end: start + seconds, offsets: Array(12).fill([90, 120, 70, 180, -30]).flat() };
      const plan: GestureRoom = [[arc], []];
      function angle(t: number) {
        const current = structuredClone(pose);
        gestureRoom(current, t, plan);
        return current.arms[0][1] - pose.arms[0][1];
      }
      const middle = start + seconds / 2;
      const dt = 1e-6;
      expect(angle(middle)).toBeCloseTo(12, 8);
      for (const t of [start, middle, arc.end]) {
        const incoming = (angle(t) - angle(t - dt)) / dt;
        const outgoing = (angle(t + dt) - angle(t)) / dt;
        expect(Math.abs(outgoing - incoming)).toBeLessThan(0.005);
      }
    }
  });

  it('keeps a loaded or planted arm unchanged and eases to zero at each protected endpoint', () => {
    const { pose } = scene();
    const arc = { start: 1.015, end: 1.837, offsets: Array(18).fill([90, 120, 70, 180, -30]).flat() };
    const plan: GestureRoom = [[arc], []];
    const palm = { open: 1, weight: 1, lock: 1, target: new Vector3(), orientation: new Quaternion() };
    for (const hold of [
      { support: { side: 0, weight: 1, x: 0, z: 0.3 } },
      { push: { side: 0, weight: 0.5, x: 0, y: 1.2, z: 0.4 } },
      { palms: [palm] },
    ]) {
      const p = { ...structuredClone(pose), ...hold };
      gestureRoom(p, 1.4, plan);
      expect(p.arms).toEqual(pose.arms);
      expect(p.shoulders).toBeUndefined();
    }
    const at = (t: number) => {
      const p = structuredClone(pose);
      gestureRoom(p, t, plan);
      expect(p.arms[1]).toEqual(pose.arms[1]);
      return p.arms[0][1] - pose.arms[0][1];
    };
    expect(at(1.4)).toBeCloseTo(12, 8);
    for (const t of [arc.start, arc.end]) {
      expect(at(t)).toBe(0);
      expect(Math.abs(at(t - 0.00001)) + Math.abs(at(t + 0.00001))).toBeLessThan(1e-6);
    }
  });
});

describe('ordinary crowd arm clearance', () => {
  it('interpolates an isolated low-gain stroke without disturbing loaded arms or the rest of the body', () => {
    const { pose } = scene();
    const plan: IdleRoom = [[[12, 160, 10, 20, 160, 10, 20, 160, 10, 20]], []];
    const at = (tick: number, overrides: Partial<Pose> = {}) => {
      const frame = { ...structuredClone(pose), ...overrides };
      idleRoom(frame, tick / idleHz, plan);
      return frame;
    };
    for (const tick of [9, 10, 16, 18]) expect(at(tick)).toEqual(pose);
    const mid = at(13);
    expect(mid.arms[0][1] - pose.arms[0][1]).toBeCloseTo(16);
    expect(mid.arms[1]).toEqual(pose.arms[1]);
    expect({ ...mid, arms: pose.arms }).toEqual(pose);
    expect(at(13, { shoulders: [[2, 0]] }).arms).toEqual(pose.arms);
    expect(at(13)).toEqual(mid);
    for (const tick of [10.001, 15.999]) expect(at(tick).arms[0][1]).toBeCloseTo(pose.arms[0][1], 7);
  });

  it.each([-1, 1])('lets a moving neighbour on side %i take elbow room and gives it back after the pass', side => {
    const { people, cues, paths } = scene([0, side * 1.8]);
    cues.visits = [[], []];
    cues.reference = undefined;
    people[0].style = 4;
    const count = 1 + 7 * pathRate;
    for (let k = 0; k < count; k++) {
      const far = Math.min(1, Math.max(0, Math.abs(k / pathRate - 3.5) - 0.8));
      paths[2 * (count + k)] = Math.round(2000 * side * (0.62 + 1.18 * far));
    }
    const idleRoom = fitIdleRoom(people, cues, paths, outfit);
    const before = choreograph(people, cues, paths);
    const after = choreograph(people, { ...cues, idleRoom }, paths);
    const check = [before, after].map(actors => inspectSleeves(people, actors));
    const close = side < 0 ? 0 : 1;
    let initial = 0,
      adjusted = 0;
    for (let k = 0; k < 7 * 8; k++) {
      const t = k / 8;
      const a = before[0](t).pose.arms;
      const b = after[0](t).pose.arms;
      if (Math.abs(t - 3.5) <= 0.8) {
        expect(b[close]).toEqual(a[close]);
        expect(b[1 - close][1]).toBeGreaterThan(a[1 - close][1]);
      }
      if (Math.abs(t - 3.5) >= 2.7) expect(b[close][1]).toBeGreaterThan(a[close][1]);
      const [oldHits, hits] = check.map(
        test => test({ guard: 0, visitor: 1, start: 0, end: 7, pads: [false, false] }, t).hits,
      );
      initial += oldHits.filter(h => h.self).length;
      adjusted += hits.filter(h => h.self).length;
      for (const h of hits) {
        if (!h.self) expect(oldHits.some(q => q.other === h.other && q.side === h.side)).toBe(true);
      }
    }
    expect(initial).toBeGreaterThan(0);
    expect(adjusted).toBeLessThan(initial / 2);
  });

  it('leaves the whole fitted reference phrase and both ramps unchanged by the idle correction', () => {
    const { people, cues, paths } = scene();
    const fitted = { ...cues, gestureRoom: fitGestureRoom(people, cues, paths, outfit) };
    const idleRoom = fitIdleRoom(people, fitted, paths, outfit);
    const before = choreograph(people, fitted, paths)[0];
    const idleReach = fitIdleReach(people, { ...fitted, idleRoom }, paths, outfit);
    const after = choreograph(people, { ...fitted, idleRoom, idleReach }, paths)[0];
    const free = fitted.gestureRoom[0].flat();
    expect(free.length).toBeGreaterThan(0);
    for (const { start, end } of free) {
      for (let k = 0; k <= 60; k++) {
        const t = start + ((end - start) * k) / 60;
        expect(after(t)).toEqual(before(t));
      }
    }
    expect(idleRoom[0].flat().length).toBeGreaterThan(0);
  });

  it('reserves a tucked arm while the other one can dance and reproduces the packed plan after seeking', () => {
    const { people, cues, paths } = scene();
    cues.reference = undefined;
    cues.visits = [[]];
    cues.guards = [[[2, 3]], []];
    const before = choreograph(people, cues, paths);
    const plan = fitIdleRoom(people, cues, paths, outfit);
    expect(plan[0].flat().length).toBeGreaterThan(0);
    const ready = { ...cues, idleRoom: JSON.parse(JSON.stringify(plan)) as IdleRoom[] };
    const after = choreograph(people, ready, paths);
    let changed = 0;
    for (let k = 0; k < 7 * 30; k++) {
      const t = k / 30,
        a = before[0](t),
        b = after[0](t);
      if (t >= 1.51 && t <= 3.58) expect(b.pose.arms[0]).toEqual(a.pose.arms[0]);
      if (a.pose.arms[1][1] !== b.pose.arms[1][1]) changed++;
      expect({ ...b, pose: { ...b.pose, arms: a.pose.arms } }).toEqual(a);
    }
    expect(changed).toBeGreaterThan(30);
    const frame = after[0](1.2);
    after[0](5.1);
    expect(after[0](1.2)).toEqual(frame);
    expect(after[0](1.2, true)).toEqual(before[0](1.2, true));
    expect(fitIdleRoom(people, ready, paths, outfit)).toEqual(plan);
  });
});

describe('second-pass wrist and clavicle fit', () => {
  it('closes both ends of a shoulder lead smoothly and leaves a loaded pose intact', () => {
    const { pose } = scene();
    const knot = [88, 34, -57, 103, -125];
    const plan: IdleRoom = [[[12, ...knot, ...knot, ...knot]], []];
    const frame = (tick: number, extra: Partial<Pose> = {}) => {
      const p = { ...structuredClone(pose), ...extra };
      idleRoom(p, tick / idleHz, undefined, plan);
      return p;
    };
    for (const t of [9, 10, 16, 17]) expect(frame(t)).toEqual(pose);
    for (const t of [10.001, 15.999]) expect(frame(t).shoulders?.[0]?.[0]).toBeCloseTo(0, 7);
    const active = frame(13);
    expect(active.shoulders?.[0]?.[0]).toBeCloseTo(-12.5);
    expect(active.arms[1]).toEqual(pose.arms[1]);
    for (let j = 0; j < 4; j++) expect(active.arms[0][j] - pose.arms[0][j]).toBeCloseTo(knot[j] / 10);
    expect(frame(13, { shoulders: [[2, 0]] })).toEqual({ ...pose, shoulders: [[2, 0]] });
    expect(frame(13)).toEqual(active);
  });

  it.each([-1, 1])('keeps the far arm free when a dancer passes on side %i', side => {
    const { people, cues, paths } = scene([0, side * 1.8]);
    cues.visits = [[], []];
    cues.reference = undefined;
    const count = 1 + 7 * pathRate;
    for (let k = 0; k < count; k++) {
      const far = Math.min(1, Math.max(0, Math.abs(k / pathRate - 3.5) - 0.8));
      paths[2 * (count + k)] = Math.round(2000 * side * (0.672 + 1.18 * far));
    }
    const first = { ...cues, idleRoom: fitIdleRoom(people, cues, paths, outfit) };
    const ready = { ...first, idleReach: fitIdleReach(people, first, paths, outfit) };
    const acts = [first, ready].map(q => choreograph(people, q, paths));
    const check = acts.map(actors => inspectSleeves(people, actors));
    const near = side < 0 ? 0 : 1;
    let before = 0,
      after = 0,
      blocked = 0,
      free = 0;
    const hits = [0, 0];
    for (let k = 0; k < 7 * 12; k++) {
      const t = k / 12;
      const shoulders = acts[1][0](t).pose.shoulders;
      if (Math.abs(t - 3.5) <= 0.8) {
        if (!shoulders?.[near]) blocked++;
        if (shoulders?.[1 - near]) free++;
      } else if (shoulders?.[near]) {
        if (t < 3.5) before++;
        else after++;
      }
      for (const [i, inspect] of check.entries()) {
        for (const guard of [0, 1]) {
          const pair = { guard, visitor: 1 - guard, start: 0, end: 7, pads: [false, false] };
          for (const h of inspect(pair, t).hits) {
            expect(h.self).toBe(true);
            if (guard === 0) hits[i]++;
          }
        }
      }
    }
    expect(Math.min(before, after, blocked, free)).toBeGreaterThan(0);
    expect(hits[1]).toBeLessThan(hits[0] / 2);
  });

  it('routes the near and far elbows without replacing a shirt crossing with a neighbour crossing', () => {
    const { people, cues, paths } = scene([0, 0.69]);
    people[0].style = 8;
    people[1].style = 5;
    cues.visits = [[], []];
    cues.reference = undefined;
    const count = 1 + 7 * pathRate;
    for (let k = 0; k < count; k++) {
      const far = Math.min(1, Math.max(0, Math.abs(k / pathRate - 3.5) - 0.8));
      paths[2 * (count + k)] = Math.round(2000 * (0.69 + 0.82 * far));
    }
    const first = { ...cues, idleRoom: fitIdleRoom(people, cues, paths, outfit) };
    const ready = { ...first, idleReach: fitIdleReach(people, first, paths, outfit) };
    const checks = [first, ready].map(q => inspectSleeves(people, choreograph(people, q, paths)));
    const own = [0, 0];
    for (let k = 162; k <= 258; k++) {
      for (const guard of [0, 1]) {
        const pair = { guard, visitor: 1 - guard, start: 0, end: 7, pads: [false, false] };
        const [a, b] = checks.map(f => f(pair, k / 60).hits);
        for (const [i, hits] of [a, b].entries())
          for (const hit of hits) {
            expect(hit.self).toBe(true);
            own[i]++;
          }
        for (const hit of b) expect(a.some(x => x.side === hit.side)).toBe(true);
      }
    }
    expect(own[0]).toBeGreaterThan(0);
    expect(own[1]).toBeLessThan(own[0] / 2);
  });

  it('replays the same wrist fit after seeking without borrowing space from a guarded arm', () => {
    const { people, cues, paths } = scene();
    cues.reference = undefined;
    cues.visits = [[]];
    cues.guards = [[[2, 3]], []];
    const first = { ...cues, idleRoom: fitIdleRoom(people, cues, paths, outfit) };
    const plan = fitIdleReach(people, first, paths, outfit);
    const ready = { ...first, idleReach: JSON.parse(JSON.stringify(plan)) as IdleRoom[] };
    const before = choreograph(people, first, paths)[0];
    const after = choreograph(people, ready, paths)[0];
    let leads = 0;
    for (let k = 0; k < 7 * 30; k++) {
      const t = k / 30;
      const a = before(t).pose,
        b = after(t).pose;
      if (b.shoulders?.[1]) leads++;
      if (t >= 1.51 && t <= 3.58) {
        expect(b.arms[0]).toEqual(a.arms[0]);
        expect(b.shoulders?.[0]).toEqual(a.shoulders?.[0]);
      }
      expect(b.hip).toEqual(a.hip);
      expect(b.feet).toEqual(a.feet);
    }
    expect(leads).toBeGreaterThan(0);
    const frame = after(1.3);
    after(5.4);
    expect(after(1.3)).toEqual(frame);
    expect(after(1.3, true)).toEqual(before(1.3, true));
    expect(fitIdleRoom(people, ready, paths, outfit)).toEqual(first.idleRoom);
    expect(fitIdleReach(people, ready, paths, outfit)).toEqual(plan);
  });
});
