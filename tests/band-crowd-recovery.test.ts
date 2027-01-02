import { describe, expect, it } from 'vitest';
import { applyPose, makeRig } from '../scripts/audience/floor-rig.mjs';
import { choreograph } from '../src/band/crowd/choreography';
import { hz, type Response } from '../src/band/crowd/drive';
import { pathRate } from '../src/band/crowd/flow';
import { listeners } from '../src/band/crowd/people';
import type { Contact, Solo } from '../src/band/crowd/turns';

// Isolate a known impulse from the path solver. Facing the stage (+pi)
// means positive world X is local right, the actor's second leg.
function scene(event: Partial<Contact> = {}, speed = 0, solo?: Solo) {
  const p = {
    ...listeners(7)[6],
    id: 0,
    x: 0,
    z: 8,
    scale: 1,
    width: 0.14,
    yaw: 0,
    role: 'watch' as const,
    mood: 0.8,
    phase: 0,
    delay: 0.065,
    period: 0.48,
    shift: 0.43,
    roll: 0,
    handed: 1,
  };
  const drive = Array<number>(hz * 5).fill(0.22);
  const nx = event.nx ?? 1;
  const hit = {
    time: 2,
    other: 1,
    nx,
    nz: 0,
    speed: 2.4,
    impulse: 78,
    mass: 75,
    vx: 0,
    vz: 0,
    ox: 2.4 * nx,
    oz: 0,
    ...event,
  };
  const zero = drive.map(() => 0);
  const cues: Response = {
    drive,
    open: zero,
    impact: zero,
    beat: drive.map((_, i) => (2 * i) / hz),
    bursts: [],
    solos: [solo ? [solo] : []],
    impacts: [[hit]],
    visits: [speed ? [{ start: 1, end: 3.2, section: 0 }] : []],
  };
  const paths = new Int16Array((pathRate * 5 + 1) * 2);
  for (let i = 0; i <= pathRate * 5; i++) {
    const dt = Math.max(1, Math.min(i / pathRate, 3.2)) - 2;
    const vx = speed && dt > 0 ? speed + (hit.impulse * hit.nx) / hit.mass : speed;
    paths[2 * i] = Math.round(2000 * vx * dt);
    paths[2 * i + 1] = 16000;
  }
  return {
    plain: choreograph([p], { ...cues, impacts: undefined }, paths)[0],
    react: choreograph([p], cues, paths)[0],
    p,
  };
}

type Action = ReturnType<typeof choreograph>[number];
function world(action: Action, t: number) {
  const { mark: m, pose } = action(t);
  const c = Math.cos(m.yaw),
    s = Math.sin(m.yaw);
  return pose.feet.map(([x, h, z]) => ({ x: m.x + c * x + s * z, z: m.z - s * x + c * z, h }));
}

describe('shoulder impacts and balance', () => {
  it('braces, takes the shove at the shoulder before the head, then counters with the free arm', () => {
    const { plain, react } = scene();
    expect(react(1.5)).toEqual(plain(1.5));
    expect(react(1.94).pose.hip[1]).toBeLessThan(plain(1.94).pose.hip[1] - 0.03);
    expect(react(1.94).pose.arms[0][2]).toBeGreaterThan(plain(1.94).pose.arms[0][2] + 8);
    const drift = (t: number) => react(t).pose.head[2] - plain(t).pose.head[2];
    expect(react(2.03).pose.roll - plain(2.03).pose.roll).toBeGreaterThan(4);
    expect(Math.abs(drift(2.03))).toBeLessThan(4);
    expect(drift(2.12)).toBeGreaterThan(7);
    expect(react(2.24).pose.arms[1][1]).toBeGreaterThan(plain(2.24).pose.arms[1][1] + 25);
    expect(react(3.4)).toEqual(plain(3.4));
    const first = react(2.23);
    react(4);
    react(1.7);
    expect(react(2.23)).toEqual(first);
  });

  it('does not pre-empt a surprise hit from behind', () => {
    const rear = scene({ nx: 0, nz: -1, oz: -2.4 });
    const front = scene({ nx: 0, nz: 1, oz: 2.4 });
    expect(rear.react(1.96).pose.arms).toEqual(rear.plain(1.96).pose.arms);
    expect(rear.react(1.96).pose.hip).toEqual(rear.plain(1.96).pose.hip);
    expect(front.react(1.96).pose.arms).not.toEqual(front.plain(1.96).pose.arms);
    expect(rear.react(2.12).pose.hip[2]).toBeGreaterThan(rear.plain(2.12).pose.hip[2] + 0.03);
    expect(rear.react(2.12).pose.arms).not.toEqual(rear.plain(2.12).pose.arms);
  });

  it('uses the impulse per unit mass and the direction away from the other body', () => {
    function displacement(nx: number, mass: number) {
      const { plain, react } = scene({ nx, mass });
      return plain(2.12).pose.hip[0] - react(2.12).pose.hip[0];
    }
    const heavy = displacement(1, 120),
      light = displacement(1, 50);
    expect(heavy).toBeGreaterThan(0.02);
    expect(light).toBeGreaterThan(1.5 * heavy);
    expect(displacement(-1, 50)).toBeCloseTo(-light, 6);
    const { plain, react } = scene({ impulse: 0 });
    expect(react(2.14)).toEqual(plain(2.14));
  });

  it('places the outward recovery shoe, loads that knee, and steps back with no stance drift', () => {
    const { plain, react } = scene();
    expect(world(react, 2.02)).toEqual(world(plain, 2.02));
    const right = world(react, 2.72)[1];
    expect(right.x - world(plain, 2.72)[1].x).toBeGreaterThan(0.14);
    expect(right.h).toBe(0);
    expect(react(2.72).pose.hip[1]).toBeLessThan(plain(2.72).pose.hip[1] - 0.04);
    const other = scene({ nx: -1 });
    expect(world(other.react, 2.5)[0].x - world(other.plain, 2.5)[0].x).toBeLessThan(-0.14);
    expect(world(react, 3.45)).toEqual(world(plain, 3.45));
    verifyFeet(react);
  });

  it('drives a perimeter volunteer into a run with a flight phase and locked stance', () => {
    const { p, react } = scene({ impulse: 0 }, 2.8);
    expect(p.core).toBe(false);
    expect(react(2).run).toBeGreaterThan(0.95);
    expect(react(2).mark.yaw).toBeLessThan(Math.PI - 0.85);
    expect(react(2).pose.lean).toBeGreaterThan(20);
    expect(react(4).run).toBe(0);
    const flight = Array.from({ length: 120 }, (_, i) => world(react, 1.5 + i / 120)).some(pair =>
      pair.every(f => f.h > 0.003),
    );
    expect(flight).toBe(true);
    verifyFeet(react);
  });

  it('catches a running body when an opposing impulse reverses its path', () => {
    const { react, plain } = scene({ nx: -1, vx: 2.8, ox: -2.8, speed: 5.6, impulse: 252 }, 2.8);
    expect(react(1.7).run).toBeGreaterThan(0.9);
    expect(react(2.2).run).toBe(0);
    expect(react(2.7).mark.x).toBeLessThan(-0.35);
    expect(react(2.13).pose.hip[0]).toBeGreaterThan(plain(2.13).pose.hip[0] + 0.04);
    verifyFeet(react);
  });

  it('retains incoming and departing impacts across a mirrored, unwrapped turn', () => {
    const solo: Solo = {
      section: 0,
      start: 0.6,
      end: 4.4,
      arrive: 0.28,
      depart: 4.71,
      beats: 8,
      move: 'NY_Mosh',
      yaw: Math.PI,
      mirror: true,
      bend: 0,
      x: 0,
      z: 8,
    };
    for (const time of [0.63, 3.4, 4.18]) {
      const { plain, react } = scene({ time }, 0, solo);
      const a = react(time + 0.12).pose,
        b = plain(time + 0.12).pose;
      expect(a.hip[0] - b.hip[0]).toBeLessThan(-0.03);
      expect(Math.abs(a.yaw - b.yaw)).toBeLessThan(45);
      expect(a.arms).not.toEqual(b.arms);
    }
    const { plain } = scene({}, 0, solo);
    expect(plain(4.39).pose.hip[3]).toBeLessThan(-345);
    expect(plain(4.39).pose.feet[0][4]).toBeLessThan(-330);
  });
});

function verifyFeet(action: Action) {
  const rig = makeRig();
  let previous = world(action, 1.4),
    contacts = 0,
    slide = 0,
    worst = 0;
  for (let i = 1; i <= 240; i++) {
    const t = 1.4 + i / 120;
    const current = world(action, t);
    worst = Math.max(worst, applyPose(rig, action(t).pose).err);
    for (const [k, f] of current.entries()) {
      const before = previous[k];
      if (f.h === 0 && before.h === 0) {
        contacts++;
        slide = Math.max(slide, Math.hypot(f.x - before.x, f.z - before.z));
      }
    }
    previous = current;
  }
  expect(contacts).toBeGreaterThan(100);
  expect(slide).toBeLessThan(1e-6);
  expect(worst).toBeLessThan(1e-6);
}
