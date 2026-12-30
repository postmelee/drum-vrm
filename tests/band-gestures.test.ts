import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { distalPole, frettingForearm } from '../src/band/human';
import { wristSweep } from '../src/band/picking-arm';
import { fretting, pickLane } from '../src/band/motion';
import { phrasing } from '../src/band/phrasing';
import { solveBentChain } from '../src/rig-humanoid';
import type { HandFrame, StringNote, TabPart } from '../src/band/model';

const stop = (string: number, finger: number, fret: number, extra: Partial<StringNote> = {}): StringNote => ({
  string,
  finger,
  fret,
  dead: false,
  palm: false,
  tie: false,
  legato: false,
  vibrato: false,
  hammer: false,
  bend: [],
  slide: 0,
  into: 0,
  ...extra,
});
const frame = (time: number, notes: StringNote[], pick = 1): HandFrame => ({
  time,
  beat: time * 2,
  end: time + 0.5,
  position: 4,
  notes,
  pick,
});
const part = (...frames: HandFrame[]): TabPart => ({
  name: 'exercise',
  kind: 'guitar',
  strings: 6,
  capo: 0,
  tuning: [40, 45, 50, 55, 59, 64],
  track: 1,
  frames,
  warnings: [],
});
const six = [stop(1, 1, 4), stop(2, 3, 6), stop(3, 4, 6), stop(4, 2, 5), stop(5, 1, 4), stop(6, 1, 4)];
const pose = (p: TabPart, t: number) => fretting(p, 0.648, t, 0.045);

describe('fretting hand continuity', () => {
  it('lets a long silence unload the fingers and return from the nut before a fresh entry', () => {
    const a = frame(0, [stop(2, 1, 2, { slide: 4 }), stop(3, 3, 4, { slide: 4 })]);
    const b = frame(5, [stop(3, 2, 7)]);
    const p = part(a, b);
    const idle = pose(p, 2);
    expect(idle.center).toBeLessThan(pose(p, 0.499).center - 0.08);
    expect(idle.fingers.every((f) => !f.load && !f.pressed && f.tip.z > 0.01)).toBe(true);
    expect(idle.contacts).toEqual([]);
    expect(pose(p, 4.99999).center).toBeCloseTo(pose(p, 5).center, 5);
    expect(pose(p, 5).contacts).toEqual(pose(part(b), 5).contacts);
    expect(pose(p, 2)).toEqual(idle);
  });
  it('does not lift spare fingers or a common stop on a repeated grip', () => {
    const p = part(frame(0, [six[0]]), frame(0.5, [six[0]]));
    const start = pose(p, 0);
    for (const t of [0.42, 0.46, 0.48, 0.5]) {
      const s = pose(p, t);
      expect(s.heldStrings).toEqual([1]);
      s.fingers.forEach((f, i) => expect(f.tip.distanceTo(start.fingers[i].tip)).toBeLessThan(1e-9));
    }
  });
  it('leaves a guide near its string and gives a crossing finger more clearance', () => {
    const a = frame(0, [stop(2, 2, 5)]);
    const guide = part(a, frame(0.5, [stop(2, 2, 6)]));
    const over = part(a, frame(0.5, [stop(5, 2, 6)]));
    const z = (p: TabPart) => pose(p, 0.46).fingers[1].tip.z;
    expect(z(guide)).toBeGreaterThan(0.006);
    expect(z(guide)).toBeLessThan(0.009);
    expect(z(over)).toBeGreaterThan(z(guide) + 0.004);
  });
  it('prepares a chord in playing order before the leading edge of the strum', () => {
    for (const direction of [1, -1]) {
      const p = part(frame(0, [stop(1, -1, 0)]), frame(0.5, [stop(1, 1, 4), stop(6, 4, 5)], direction));
      const early = pose(p, 0.432).fingers;
      expect((early[0].progress - early[3].progress) * direction).toBeGreaterThan(0);
      const landed = pose(p, 0.468);
      expect(landed.contacts.map((c) => c.landingFinger)).toEqual([1, 4]);
      expect(landed.contacts.every((c) => c.amplitude === 0 && c.load === 1)).toBe(true);
      expect(p.frames[1].time).toBe(0.5);
    }
  });
  it('rotates a barre continuously even as a distal stop is lifted', () => {
    const p = part(frame(0, six), frame(0.5, [six[0]]));
    const samples = Array.from({ length: 61 }, (_, i) => pose(p, i / 120));
    expect(samples[0].bearing.flat).toBe(1);
    expect(samples.at(-1)!.bearing.flat).toBe(0);
    for (const [i, g] of samples.entries()) {
      expect(g.heldStrings).toContain(1);
      if (i) expect(Math.abs(g.bearing.flat - samples[i - 1].bearing.flat)).toBeLessThan(0.1);
    }
  });
  it('transports a half-turn of forearm twist without reversing at the quaternion seam', () => {
    const axis = new Vector3(1, 0, 0),
      neutral = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.31);
    const pose = (angle: number) =>
      frettingForearm(
        neutral,
        neutral.clone().multiply(new Quaternion().setFromAxisAngle(axis, angle)),
        axis,
      );
    const a = pose(Math.PI - 0.002),
      b = pose(Math.PI + 0.002);
    expect(a.angleTo(b)).toBeLessThan(0.005);
    expect(axis.clone().applyQuaternion(a).distanceTo(axis.clone().applyQuaternion(neutral))).toBeLessThan(
      1e-9,
    );
    expect(b.angleTo(pose(-Math.PI + 0.002))).toBeLessThan(1e-7);
  });
  it('keeps the distal joint on the same side of the finger plane through a deep curl', () => {
    const base = new Vector3(),
      pole = new Vector3(0.02, 0.25, 1);
    let previous: Vector3 | undefined;
    for (let i = 0; i < 80; i++) {
      const target = new Vector3(0.001, 0.009 + i * 0.0002, -0.025 + i * 0.0003);
      const span = Math.sqrt(0.016 ** 2 + 0.013 ** 2 + 2 * 0.016 * 0.013 * Math.cos(0.76));
      const middle = solveBentChain(base, target, [0.027, span], pole);
      const end = solveBentChain(middle, target, [0.016, 0.013], distalPole(base, middle, target, pole));
      const m = end.clone().sub(middle),
        d = target.clone().sub(end);
      expect(m.angleTo(d)).toBeCloseTo(0.76, 6);
      expect(middle.clone().cross(m).dot(m.clone().cross(d))).toBeGreaterThan(0);
      if (previous) expect(previous.angleTo(d)).toBeLessThan(0.06);
      previous = d;
    }
  });
});

describe('picked rhythm and body phrasing', () => {
  it.each([0.5, 0.8])('keeps silent up and down returns in an eight-slot rhythm at %f s/beat', (beat) => {
    const direction = [1, 0, 1, -1, 0, -1, 1, -1];
    const p = part(
      ...direction.flatMap((pick, i) =>
        pick
          ? [
              {
                ...frame((i * beat) / 2, six, pick),
                beat: i / 2,
                end: ((i + (direction[i + 1] === 0 ? 2 : 1)) * beat) / 2,
              },
            ]
          : [],
      ),
    );
    const lane = pickLane(p, 0.648);
    for (const [i, pick] of direction.entries()) {
      const t = (i * beat) / 2,
        delta = lane(t - 0.01).tip.y - lane(t + 0.01).tip.y;
      expect(delta * (i % 2 ? -1 : 1)).toBeGreaterThan(0.001);
      if (pick) expect(lane(t).tip.z).toBeLessThan(0);
      else expect(lane(t).tip.z).toBeGreaterThan(0.005);
    }
    expect(p.frames).toHaveLength(6);
  });
  it('keeps the heel engaged and returns over the strings between muted downstrokes', () => {
    const p = part(...[0, 0.125, 0.25].map((t) => frame(t, [stop(1, 1, 4, { palm: true })])));
    const lane = pickLane(p, 0.648);
    for (const t of [0, 0.125]) {
      expect(lane(t).mute).toBe(1);
      expect(lane(t - 0.01).tip.y).toBeGreaterThan(lane(t + 0.01).tip.y);
      expect(lane(t + 0.0625).tip.z).toBeGreaterThan(0.005);
      expect(lane(t + 0.0625).mute).toBe(1);
    }
  });
  it('uses the wrist for a short stroke, sharing longer travel with the arm', () => {
    const short = pickLane(part(frame(1, [six[0]])), 0.648),
      wide = pickLane(part(frame(1, six)), 0.648);
    const a = short(0.984),
      b = wide(0.984);
    expect(a.stroke / a.swing).toBeGreaterThan(0.85);
    expect(b.stroke / b.swing).toBeLessThan(0.6);
    const lever = new Vector3(0.05, -0.041, -0.073);
    const rotated = lever.clone().applyQuaternion(wristSweep(lever, a.stroke, 0));
    expect(rotated.length()).toBeCloseTo(lever.length(), 9);
    expect(rotated.y - lever.y).toBeCloseTo(a.stroke, 3);
    expect(short(0.984)).toEqual(a);
  });
  it('looks ahead to a position change, settles through rests and reproduces a seek', () => {
    const a = frame(0, [six[0]]),
      b = frame(0.5, [six[1]]),
      c = frame(1, [six[2]]);
    const follow = phrasing(part(a, b, { ...c, position: 11 }, frame(4, six)), 0.75);
    const still = phrasing(part(a, b, c, frame(4, six)), 0.75);
    const before = follow(0.85, 1.7, 1);
    expect(before.glance).toBeGreaterThan(still(0.85, 1.7, 1).glance);
    expect(before.lean).toBeLessThan(-0.3);
    expect(follow(2.9, 5.8, 0)).toMatchObject({ balance: 0, drive: 0, stress: 0 });
    follow(50, 100, 0);
    expect(follow(0.85, 1.7, 1)).toEqual(before);
    expect(follow(1.09, 2.18, 1).stress).not.toBe(follow(4.09, 8.18, 1).stress);
  });
});
