import { describe, expect, it } from 'vitest';
import { collide, solver, type Body } from '../src/band/crowd/contact';
import { hz, opening, type Response } from '../src/band/crowd/drive';
import { closeLoop, pathRate, pathReader, planPaths } from '../src/band/crowd/flow';
import { centerZ, listeners } from '../src/band/crowd/people';
import type { Contact } from '../src/band/crowd/turns';

function body(id: number, px: number, vx: number, mass = 75, vz = 0): Body {
  return { id, px, pz: centerZ, vx, vz, mass, radius: 0.28, clearance: 0, planted: false, stagger: 0 };
}

describe('shoulder contacts', () => {
  it('transfers momentum according to mass and dissipates normal and sliding energy', () => {
    const a = body(0, 0, 2.6, 64, 1.7),
      b = body(1, 0.55, -0.8, 93, -1.2);
    const momentum = (k: 'vx' | 'vz') => a.mass * a[k] + b.mass * b[k];
    const energy = () => [a, b].reduce((n, p) => n + 0.5 * p.mass * (p.vx ** 2 + p.vz ** 2), 0);
    const x = momentum('vx'),
      z = momentum('vz'),
      kinetic = energy();
    const log: Contact[][] = [[], []];
    const impulse = collide(a, b, -1, 0, 2.4, log);
    expect(momentum('vx')).toBeCloseTo(x, 10);
    expect(momentum('vz')).toBeCloseTo(z, 10);
    expect(energy()).toBeLessThan(kinetic);
    expect(a.mass * (2.6 - a.vx)).toBeCloseTo(impulse, 9);
    expect(b.mass * (b.vx + 0.8)).toBeCloseTo(impulse, 9);
    expect(a.vx).toBeLessThan(b.vx);
    expect(Math.abs(a.vz - b.vz)).toBeLessThan(2.9);
    expect(log[0][0]).toMatchObject({ time: 2.4, other: 1, nx: -1, vx: 2.6, ox: -0.8, impulse, mass: 64 });
    expect(log[1][0]).toMatchObject({ time: 2.4, other: 0, nx: 1, vx: -0.8, ox: 2.6, impulse, mass: 93 });
    // Separating bodies must not generate a second shove.
    expect(collide(a, b, -1, 0, 3.1, log)).toBe(0);
    expect(log.flat()).toHaveLength(2);
  });

  it('carries a shove into a third body and treats foot clearance as a sidestep', () => {
    const line = [body(0, 0, 2.75), body(1, 0.54, 0), body(2, 1.08, 0)];
    const log: Contact[][] = [[], [], []];
    solver(line)(0.5, 9, log);
    expect(line[2].vx).toBeGreaterThan(0.6);
    expect(line[2].stagger).toBeGreaterThan(0.5);
    expect(line.reduce((sum, p) => sum + p.vx, 0)).toBeCloseTo(2.75, 9);
    expect(log[1].map(e => e.other)).toEqual([0, 2]);
    const planted = { ...body(0, 0, 0), planted: true, clearance: 0.81 };
    const moving = body(1, 1, -1.9);
    const contacts: Contact[][] = [[], []];
    solver([planted, moving])(1, 3, contacts);
    expect(planted.px).toBe(0);
    expect(moving.px).toBeGreaterThan(1.3);
    expect(contacts.flat()).toHaveLength(0);
  });
});

function trial(level: number, loop = false) {
  const people = listeners(128);
  const drive = Array.from({ length: (loop ? 24 : 34) * hz }, (_, i) =>
    i / hz >= (loop ? 6 : 4) && i / hz < (loop ? 15 : 27) ? level : 0.1,
  );
  const beat = drive.map((_, i) => (2 * i) / hz);
  const q: Response = { drive, beat, impact: beat.map(b => Number(b % 1 === 0)), returnHome: loop, ...opening(drive) };
  const paths = planPaths(q, people);
  if (loop) closeLoop(paths, people, 16, 4);
  const at = pathReader(paths, people.length);
  const { visits, solos, impacts } = q;
  if (!visits || !solos || !impacts) throw Error('Missing floor plan');
  const active = (id: number, t: number) => visits[id].some(v => v.start <= t && t <= v.end);
  return { people, visits, solos, impacts, at, active };
}

type Point = { x: number; z: number };
const radius = ({ x, z }: Point) => Math.hypot(x / 2.65, (z - centerZ) / 2);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

describe('pit turnover', () => {
  it('admits more people at higher energy and returns moving volunteers to the rim', () => {
    const count = (level: number) => {
      const { people, visits, solos, at, active } = trial(level);
      const occupants = Array.from({ length: 80 }, (_, i) => people.filter(p => active(p.id, 5.5 + i * 0.25)).length);
      expect(Math.min(...occupants)).toBeGreaterThan(1);
      expect(Math.max(...occupants)).toBeLessThan(19);
      expect(Math.max(...occupants) - Math.min(...occupants)).toBeGreaterThan(3);
      expect(people.some(p => active(p.id, 0) || active(p.id, 33))).toBe(false);
      const returned = people.filter(({ id }) =>
        visits[id].some(v => {
          const path = Array.from({ length: Math.ceil((v.end - v.start) / 0.12) }, (_, i) =>
            radius(at(id, v.start + i * 0.12)),
          );
          return path[0] > 1 && Math.min(...path) < 0.84 && path[path.length - 1] > 1;
        }),
      );
      expect(returned.filter(p => !p.core).length).toBeGreaterThan(7);
      let gap = Infinity;
      for (const { id } of people)
        for (const solo of solos[id]) {
          expect(distance(at(id, solo.end + 1), solo)).toBeGreaterThan(0.3);
          for (let t = solo.start; t <= solo.end; t += 0.05) {
            const pos = at(id, t);
            expect(distance(pos, solo)).toBeLessThan(0.001);
            for (const p of people) if (p.id !== id) gap = Math.min(gap, distance(pos, at(p.id, t)));
          }
        }
      expect(solos.filter(s => s.length).length).toBeGreaterThan(4);
      expect(gap).toBeGreaterThan(1.18);
      return occupants.reduce((a, b) => a + b) / occupants.length;
    };
    const mid = count(0.59),
      peak = count(0.96);
    expect(mid).toBeLessThan(9);
    expect(peak).toBeGreaterThan(mid + 2);
  });

  it('records bilateral interior hits with sharp changes of velocity in the baked trajectories', () => {
    const { people, impacts: contacts, at, active } = trial(0.96);
    let crossings = 0,
      hits = 0,
      deflected = 0;
    for (const { id } of people)
      for (const e of contacts[id]) {
        if (id >= e.other) continue;
        const b = contacts[e.other].find(o => o.other === id && o.time === e.time);
        expect(b).toMatchObject({ impulse: e.impulse, speed: e.speed, nx: -e.nx, nz: -e.nz, vx: e.ox, vz: e.oz });
        const a1 = at(id, e.time),
          b1 = at(e.other, e.time);
        expect(distance(a1, b1)).toBeLessThan(0.75);
        if (radius({ x: (a1.x + b1.x) / 2, z: (a1.z + b1.z) / 2 }) >= 1) continue;
        if (active(id, e.time) && active(e.other, e.time)) crossings++;
        if (e.speed <= 1.65) continue;
        hits++;
        const normal = (t: number) => {
          const a = at(id, t),
            b = at(e.other, t);
          return (a.x - b.x) * e.nx + (a.z - b.z) * e.nz;
        };
        const dv = (normal(e.time - 0.12) + normal(e.time + 0.12) - 2 * normal(e.time)) / 0.12;
        if (dv > 0.8) deflected++;
      }
    expect(crossings).toBeGreaterThan(20);
    expect(hits).toBeGreaterThan(25);
    expect(deflected / hits).toBeGreaterThan(0.7);
  });

  it('keeps the approach to the silent loop seam walkable even when neighbours exchange places', () => {
    const { people, at } = trial(0.93, true);
    let fastest = 0,
      closest = Infinity;
    for (let i = 16 * pathRate; i <= 20 * pathRate; i++) {
      const t = i / pathRate;
      const pos = people.map(({ id }) => at(id, t));
      for (const [id, p] of pos.entries()) {
        fastest = Math.max(fastest, distance(p, at(id, t - 1 / pathRate)) * pathRate);
        for (let j = 0; j < id; j++) closest = Math.min(closest, distance(p, pos[j]));
      }
    }
    expect(fastest).toBeLessThan(3.05);
    expect(closest).toBeGreaterThan(0.45);
  });
});
