import { describe, expect, it } from 'vitest';
import { applyPose, makeRig } from '../scripts/audience/floor-rig.mjs';
import { hz, opening, response, sample, type Response } from '../src/band/crowd/drive';
import { pathReader, planPaths, pitShape } from '../src/band/crowd/flow';
import { listeners, roles, bounds } from '../src/band/crowd/people';
import { choreograph } from '../src/band/crowd/choreography';
import { rounds, soloAt } from '../src/band/crowd/turns';

const arrangement: Parameters<typeof response>[1] = {
  parts: [],
  ppq: 480,
  sync: [
    { midi: 0, video: 0.5 },
    { midi: 20, video: 20.5 },
  ],
  tempoMap: [{ tick: 0, time: 0, microsecondsPerQuarter: 500000 }],
};
function exercise(end = 15): Response {
  const drive = Array.from({ length: hz * (end + 7) }, (_, i) => (i >= 4 * hz && i < end * hz ? 0.96 : 0.1));
  const beat = drive.map((_, i) => (i * 2) / hz);
  return { drive, beat, impact: beat.map(b => Number(b % 1 === 0)), ...opening(drive) };
}

describe('floor response to a new arrangement', () => {
  it('keeps a silent recording and empty parts quiet and follows the recording clock for attacks', () => {
    const silence = new Float32Array(16000 * 3);
    const s = response(silence, arrangement, []);
    expect(Math.max(...s.drive, ...s.open, ...s.impact)).toBe(0);
    expect(s.bursts).toEqual([]);
    expect(() => response(new Float32Array(0), arrangement, [])).toThrow(/nonempty/);
    const kick = response(silence, arrangement, [{ time: 1, instrument: 'kick', velocity: 127 }]);
    expect(kick.impact.indexOf(1)).toBe(1.5 * hz);
    expect(sample(kick.beat, 1.5)).toBeCloseTo(2);
    expect(kick.bursts).toEqual([]);
  });
  it('holds a steady noise floor but responds to a rare sustained rise above it', () => {
    let seed = 71;
    const pcm = Float32Array.from({ length: 16000 * 90 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 2 ** 32 - 0.5) * 0.012;
    });
    const steady = response(pcm, arrangement, []);
    expect(steady.bursts).toHaveLength(0);
    expect(Math.max(...steady.open)).toBe(0);
    // The changed region occupies less than 8% of the recording.
    for (let i = 16000 * 39; i < 16000 * 43; i++) pcm[i] *= 24;
    const q = response(pcm, arrangement, []);
    expect(q.bursts).toHaveLength(1);
    expect(sample(q.open, 41)).toBeGreaterThan(0.65);
    expect(sample(q.open, 32)).toBe(0);
    expect(sample(q.open, 51)).toBe(0);
  });
  it('finds sustained changes in PCM without any score events and filters short dropouts', () => {
    // Deterministic broadband test noise. No notes or recorded samples.
    let seed = 222;
    const pcm = Float32Array.from({ length: 16000 * 20 }, (_, i) => {
      const t = i / 16000;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 2 ** 32 - 0.5) * (t >= 4 && t < 14 && (t < 7 || t > 7.36) ? 0.4 : 0.003);
    });
    const q = response(pcm, arrangement, []);
    expect(q.bursts).toHaveLength(1);
    expect(sample(q.open, 8)).toBeGreaterThan(0.72);
    expect(sample(q.open, 1)).toBe(0);
    expect(sample(q.open, 19)).toBe(0);
    const pulse = Array.from({ length: hz * 7 }, (_, i) => Number(i >= 2 * hz && i < 2.4 * hz));
    expect(opening(pulse).bursts).toEqual([]);
  });
  it('joins brief lulls and keeps separate breakdowns separate', () => {
    const drive = Array.from({ length: hz * 32 }, (_, i) => {
      const t = i / hz;
      return t < 3 || (t >= 9 && t < 11) || (t >= 16 && t < 23) || t > 29 ? 0.07 : 0.9;
    });
    const { bursts, open } = opening(drive);
    expect(bursts).toHaveLength(2);
    expect(sample(open, 10)).toBeGreaterThan(0.7);
    expect(sample(open, 21)).toBe(0);
    expect(Math.max(...open.slice(1).map((v, i) => Math.abs(v - open[i])))).toBeLessThan(0.05);
  });
});

describe('crowd motion', () => {
  it('packs a seeded house and brings spectators back to the middle after the last phrase', () => {
    const people = listeners(),
      q = exercise();
    expect(people).toEqual(listeners());
    expect(people).toHaveLength(228);
    expect(new Set(people.map(p => p.delay)).size).toBe(people.length);
    expect(new Set(people.map(p => p.role))).toEqual(new Set(roles));
    expect(new Set(people.map(p => p.style)).size).toBe(12);
    const data = planPaths(q, people);
    const at = pathReader(data, people.length);
    const snapshot = (t: number) => people.map(p => at(p.id, t));
    function occupied(t: number) {
      const shape = pitShape(t);
      return snapshot(t).filter(({ x, z }) => Math.hypot((x - shape.cx) / shape.rx, (z - shape.cz) / shape.rz) < 0.82)
        .length;
    }
    expect(occupied(0)).toBeGreaterThan(29);
    const moving = Array.from({ length: 9 }, (_, i) => occupied(6 + i));
    expect(Math.max(...moving)).toBeLessThan(occupied(0) * 0.4);
    expect(Math.max(...moving) - Math.min(...moving)).toBeGreaterThan(3);
    expect(occupied(21)).toBeGreaterThan(29);
    expect(snapshot(10).filter(p => p.z < 5.5).length).toBeGreaterThan(18);
    expect(snapshot(0)).toEqual(snapshot(-4));
    expect(() => pathReader(new Int16Array(5), people.length)).toThrow(/trajectory/);
    let min = Infinity,
      topSpeed = 0,
      worst = 0;
    for (let i = 0; i < 22 * 12; i++) {
      const t = i / 12,
        now = snapshot(t);
      for (const [id, p] of now.entries()) {
        const prev = at(id, t - 1 / 12);
        topSpeed = Math.max(topSpeed, Math.hypot(p.x - prev.x, p.z - prev.z) * 12);
        worst = Math.max(worst, Math.abs(p.x) - bounds.x, p.z - bounds.back, bounds.front - p.z);
        for (let k = 0; k < id; k++) min = Math.min(min, (p.x - now[k].x) ** 2 + (p.z - now[k].z) ** 2);
      }
    }
    expect(worst).toBeLessThan(0.001);
    expect(Math.sqrt(min)).toBeGreaterThan(0.45);
    expect(topSpeed).toBeLessThan(3.05);
  });

  it('stages staggered solos and anchored footfalls without advancing the clock on reverse scrubs', () => {
    const people = listeners(32),
      q = exercise(35);
    // Asking about a turn before baking must make the same admission
    // decisions as the subsequent complete pass.
    const moves = people.map(p => rounds(q, p));
    const paths = planPaths(q, people);
    expect(q.solos).toEqual(moves);
    const dancers = people.filter(p => moves[p.id].length);
    expect(dancers.length).toBeGreaterThan(4);
    expect(dancers.some(p => !p.core)).toBe(true);
    const phrases = moves.flat();
    expect(new Set(phrases.map(s => s.start)).size).toBe(phrases.length);
    expect(new Set(phrases.map(s => s.move)).size).toBe(7);
    const acts = choreograph(people, q, paths);
    const sample = (t: number) => acts.map(act => act(t));
    const original = sample(6);
    sample(19);
    sample(-5);
    expect(sample(6)).toEqual(original);
    const rig = makeRig();
    let err = 0,
      pitch = 0,
      air = 0,
      stills = 0,
      skate = 0;
    const prev = new Map<number, { x: number; z: number }>();
    for (let i = 0; i < (q.drive.length / hz) * 30; i++) {
      const t = i / 30;
      for (const { id: j } of dancers) {
        const { pose, mark } = acts[j](t);
        const result = applyPose(rig, pose);
        const a = soloAt(moves[j], t);
        if (a && a.start + 0.2 < t && t < a.end - 0.2) {
          const next = acts[j](t + 0.01).mark;
          if (Math.hypot(mark.x - next.x, mark.z - next.z) < 0.0001) stills++;
        }
        pitch = Math.max(pitch, pose.lean);
        err = Math.max(err, result.err);
        air = Math.max(air, Math.min(...pose.feet.map(f => f[1])));
        for (let foot = 0; foot < 2; foot++) {
          const f = pose.feet[foot],
            index = 2 * j + foot;
          if (f[1] > 1e-8 || Math.abs(f[3]) > 1e-8) {
            prev.delete(index);
            continue;
          }
          const s = people[j].scale * Math.sin(mark.yaw),
            c = people[j].scale * Math.cos(mark.yaw);
          const x = mark.x + c * f[0] + s * f[2],
            z = mark.z - s * f[0] + c * f[2];
          const before = prev.get(index);
          if (before) skate = Math.max(skate, Math.hypot(x - before.x, z - before.z));
          prev.set(index, { x, z });
        }
      }
    }
    expect(stills).toBeGreaterThan(500);
    expect(err).toBeLessThan(1e-5);
    expect(pitch).toBeGreaterThan(70);
    expect(air).toBeGreaterThan(0.19);
    expect(skate).toBeLessThan(0.001);
  });
});
