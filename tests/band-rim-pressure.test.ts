import { describe, expect, it } from 'vitest';
import type { Trip } from '../src/band/crowd/admission';
import { solver } from '../src/band/crowd/contact';
import { listeners } from '../src/band/crowd/people';
import { rimPressure } from '../src/band/crowd/rim-pressure';

const dt = 1 / 36;
const shape = { cx: 0, cz: 7.8, rx: 3, rz: 2 };
const trip: Trip = {
  start: 0.5,
  end: 8,
  section: 0,
  angle: 0,
  x: 0,
  z: 0,
  bend: 0,
  speed: 2,
  pass: 3,
  reach: 1,
  exit: 0.1,
};

function row(n = 6) {
  const crowd: Parameters<typeof rimPressure>[0] = listeners(8)
    .slice(0, n)
    .map((p, i) => ({
      ...p,
      yaw: 0,
      scale: 1,
      radius: 0.28,
      mass: 62 + 5 * i,
      px: 0,
      pz: i ? 9.91 + (i - 1) * 0.559 : 9.29,
      vx: 0,
      vz: i ? 0 : 2,
      stagger: 0,
      planted: false,
      clearance: 0,
      trip: i ? undefined : { ...trip },
    }));
  const rim = rimPressure(crowd, dt);
  const momentum = () =>
    ['vx', 'vz'].map(key => crowd.reduce((m, p) => m + p.mass * (key === 'vx' ? p.vx : p.vz), 0));
  return { crowd, rim, momentum };
}
describe('the two-hand catch and the rear contact wave', () => {
  it('loads and releases the visitor, conserving pair momentum including friction', () => {
    const { crowd, rim, momentum } = row(2);
    const [v, g] = crowd;
    v.vx = 0.74;
    const initial = momentum();
    // Hold the separation fixed here to isolate the action/reaction law.
    for (let k = 0; k < 16; k++) {
      const vz = v.vz;
      rim.advance(1 + k * dt, shape, 1);
      expect(v.vz).toBeLessThanOrEqual(vz);
      momentum().forEach((m, i) => expect(m).toBeCloseTo(initial[i], 8));
    }
    const events = rim.finish();
    expect(events).toHaveLength(1);
    const e = events[0];
    expect(e.guard).toBe(1);
    expect(e.visitor).toBe(0);
    expect(e.time).toBeGreaterThan(e.start);
    expect(e.time).toBeLessThan(e.end);
    expect(g.vz).toBeGreaterThan(0);
    expect(v.vz).toBeLessThan(0);
    expect(g.vz * g.mass).toBeCloseTo(e.impulse, 8);
    expect(g.vx).toBeGreaterThan(0);
    expect(g.vx * g.mass).toBeLessThanOrEqual(0.29 * e.impulse);
    expect(v.rebound?.until).toBeGreaterThan(e.end);
    expect(e.relays).toEqual([]);
  });
  it('propagates only through real compression and never adds a second kick', () => {
    const { crowd, rim, momentum } = row();
    const solve = solver(crowd, rim.trace);
    const initial = momentum();
    for (let k = 0; k < 11; k++) {
      const t = 1 + k * dt;
      rim.advance(t, shape, 1);
      for (const p of crowd) {
        p.px += p.vx * dt;
        p.pz += p.vz * dt;
      }
      solve(t, 6);
    }
    momentum().forEach((m, i) => expect(m).toBeCloseTo(initial[i], 7));
    const [e] = rim.finish();
    expect(e.relays.map(r => r.depth)).toEqual([1, 2, 3]);
    e.relays.forEach((r, i) => {
      expect([r.from, r.to]).toEqual([1 + i, 2 + i]);
      expect(r.impulse).toBeLessThanOrEqual((i ? e.relays[i - 1].impulse * 0.86 : e.impulse) + 1e-7);
      expect(r.time).toBeGreaterThanOrEqual(r.hit);
      expect(r.time).toBeGreaterThan((i ? e.relays[i - 1].time : e.start) + 0.05);
    });
    expect(crowd[4].vz).toBeGreaterThan(0);
  });
  it('does not spend one impulse at both branches, trace a cycle or follow a transverse hit', () => {
    const { crowd: p, rim, momentum } = row();
    for (let k = 0; k < 10; k++) {
      rim.advance(1 + k * dt, shape, 1);
      const before = momentum();
      rim.trace(p[4], p[1], 1, 0, 1024);
      rim.trace(p[1], p[2], 0, -1, 10);
      rim.trace(p[3], p[1], 0, 1, 1024);
      rim.trace(p[1], p[3], 0, 1, 1024);
      rim.trace(p[0], p[2], 0, 1, 1024);
      expect(momentum()).toEqual(before);
    }
    const [e] = rim.finish();
    expect(e.relays.map(r => r.to).sort()).toEqual([2, 3]);
    expect(e.relays[0].time).toBeLessThan(e.relays[1].time);
    expect(e.relays.reduce((n, r) => n + r.impulse, 0)).toBeCloseTo(e.impulse, 8);
  });
  it.each(['closed', 'sideways', 'inward', 'slow', 'busy', 'pinned', 'blocked', 'stance', 'spectator'] as const)(
    'declines a %s approach',
    reason => {
      const { crowd: p, rim } = row(3);
      const [v, g, b] = p;
      if (reason === 'sideways') v.vx = 1.6;
      if (reason === 'slow') v.vz = 0.3;
      if (reason === 'inward') v.vz = -1.9;
      if (reason === 'busy') g.trip = { ...trip };
      if (reason === 'pinned') g.planted = true;
      if (reason === 'blocked') b.pz = v.pz - 0.61;
      if (reason === 'stance') v.clearance = 0.6;
      if (reason === 'spectator') delete v.trip;
      const before = p.map(b => [b.vx, b.vz]);
      for (let k = 0; k < 15; k++) rim.advance(1 + k * dt, shape, reason === 'closed' ? 0.4 : 1);
      expect(rim.finish()).toEqual([]);
      expect(p.map(b => [b.vx, b.vz])).toEqual(before);
    },
  );
});
