import { describe, expect, it } from 'vitest';
import { planSteps } from '../scripts/audience/tread.mjs';
import { guardFaces } from '../scripts/audience/guard.mjs';
import { hz, opening, type Response } from '../src/band/crowd/drive';
import { pathRate, closeLoop, pathReader, planPaths } from '../src/band/crowd/flow';
import { listeners } from '../src/band/crowd/people';
import { choreograph } from '../src/band/crowd/choreography';

function pulse(length: number, level: number): Response {
  const drive = Array<number>(length * hz).fill(level);
  return {
    drive,
    open: drive.map(() => 0),
    beat: drive.map((_, k) => (2 * k) / hz),
    impact: drive.slice(),
    bursts: [],
  };
}

function pair() {
  const people = listeners(6).slice(4);
  const paths = new Int16Array(2 * (pathRate * 11 + 1) * people.length);
  for (const [id, p] of people.entries()) {
    const x = id ? 0.209 : -0.209;
    Object.assign(p, { id, x, z: 5, scale: 1, width: 0.154, roll: 0, yaw: 0 });
    for (let k = 0; k <= pathRate * 11; k++) {
      paths[(id * (pathRate * 11 + 1) + k) * 2] = Math.round(x * 2000);
      paths[(id * (pathRate * 11 + 1) + k) * 2 + 1] = 10000;
    }
  }
  return { people, paths };
}

describe('predictive contacts', () => {
  it('makes room before planting and keeps each stance fixed across a planning boundary', () => {
    const { people, paths } = pair(),
      cues = pulse(11, 0);
    const raw = choreograph(people, cues, paths);
    const sites = planSteps(people, cues, paths);
    expect(sites.flatMap(row => Object.keys(row)).length).toBeGreaterThan(0);
    const fixed = choreograph(people, { ...cues, sites }, paths);
    function positions(actions: ReturnType<typeof choreograph>, t: number) {
      return actions.map((sample, id) => {
        const { mark, pose } = sample(t);
        const [x, h, z] = pose.feet[1 - id];
        const c = Math.cos(mark.yaw),
          s = Math.sin(mark.yaw);
        return { x: mark.x + x * c + z * s, z: mark.z + z * c - x * s, h };
      });
    }
    function gap([a, b]: ReturnType<typeof positions>) {
      return Math.hypot(a.x - b.x, a.z - b.z);
    }
    expect(gap(positions(raw, 9))).toBeLessThan(0.12);
    let worst = 1,
      slide = 0;
    let prev = positions(fixed, 8.5);
    for (let k = 1; k <= 120; k++) {
      const now = positions(fixed, 8.5 + k / 120);
      worst = Math.min(worst, gap(now));
      for (const [i, pt] of now.entries()) {
        const p = prev[i];
        if (pt.h === 0 && p.h === 0) slide = Math.max(slide, Math.hypot(pt.x - p.x, pt.z - p.z));
      }
      prev = now;
    }
    expect(worst).toBeGreaterThan(0.13);
    expect(slide).toBeLessThan(1e-6);
    const first = positions(fixed, 9.02);
    positions(fixed, 5);
    expect(positions(fixed, 9.02)).toEqual(first);
  });
  it('tucks the correct forearm ahead of a close approach and releases it without altering either foot', () => {
    const { people, paths } = pair(),
      cues = pulse(5, 0.93);
    const guards = guardFaces(people, cues, paths);
    expect(guards).toHaveLength(4);
    expect(guards).toEqual(guardFaces(people, cues, paths));
    const plain = choreograph(people, cues, paths)[0];
    const guarded = choreograph(people, { ...cues, guards: [[[2, 2.4]], [], [], []] }, paths)[0];
    expect(guarded(1)).toEqual(plain(1));
    expect(guarded(1.76).pose.arms[0]).not.toEqual(plain(1.76).pose.arms[0]);
    const pose = guarded(2.2).pose;
    expect(pose.arms[0]).toEqual([8, 8, 98, 34, 2, -8]);
    expect(pose.arms[1]).toEqual(plain(2.2).pose.arms[1]);
    expect(pose.feet).toEqual(plain(2.2).pose.feet);
    expect(guarded(3.1)).toEqual(plain(3.1));
  });
  it('closes group paths before leg IK and preserves the end of each loop across padding', () => {
    const beats = pulse(24, 0.16);
    const drive = beats.drive.map((v, k) => (k >= hz * 6 && k < hz * 15 ? 0.93 : v));
    const cues = { ...beats, drive, returnHome: true, ...opening(drive) };
    const people = listeners(30);
    const stroll = planPaths(cues, people);
    const duration = 16,
      pad = 4;
    closeLoop(stroll, people, duration, pad);
    const sample = pathReader(stroll, people.length);
    const actions = choreograph(people, cues, stroll);
    for (const p of people) {
      expect(actions[p.id](pad).solo).toBeUndefined();
      expect(actions[p.id](pad + duration).solo).toBeUndefined();
      for (const t of [pad - 1, pad, pad + 0.4, pad + 1]) {
        const a = sample(p.id, t),
          b = sample(p.id, t + duration);
        expect(b.x).toBeCloseTo(a.x, 8);
        expect(b.z).toBeCloseTo(a.z, 8);
      }
    }
  });
});
