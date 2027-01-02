import { describe, expect, it } from 'vitest';
import { applyPose } from '../scripts/audience/floor-rig.mjs';
import { clearance, envelopes } from '../scripts/audience/cloth-envelope.mjs';
import { distal, inspectBakedSleeves, inspectSleeves } from '../scripts/audience/sleeve-surface.mjs';
import { fitCatches } from '../scripts/audience/back-contact.mjs';
import { planWithdrawals } from '../scripts/audience/withdrawals.mjs';
import { outfit } from '../scripts/audience/live-assets.mjs';
import { listeners } from '../src/band/crowd/people.ts';
import { choreograph } from '../src/band/crowd/choreography.ts';
import { hz, type Response } from '../src/band/crowd/drive.ts';
import { pathRate } from '../src/band/crowd/flow.ts';
import type { Catch } from '../src/band/crowd/rim-pressure.ts';

describe('sleeve surface checks', () => {
  const people = [0, 1].map(id => ({ id, style: 3, scale: 1 }));
  const h = { guard: 0, visitor: 1, pads: [true, false], start: 0, end: 1 };
  const neutral = [0, 24, 110, 17, 0, 14];
  const person = (x: number, right = neutral, left = neutral) => ({
    mark: { x, z: 0, yaw: 0 },
    pose: {
      hip: [0, 0.929, 0, 0, 0, 0],
      lean: 0,
      roll: 0,
      yaw: 0,
      head: [0, 0, 0],
      feet: [
        [0.11, 0, 0, 0, 0],
        [-0.11, 0, 0, 0, 0],
      ],
      arms: [left, right],
    },
  });
  it('includes both Float32 rings of a short sleeve in the fit and in the independent skin test', () => {
    const personInTee = { ...listeners(1)[0], style: 0, scale: 1 };
    const x = outfit(0).mesh.geometry.attributes.position;
    const distance = Array.from({ length: x.count }, (_, i) => Math.abs(x.getX(i)));
    for (const mm of [356, 378]) {
      const coordinate = Math.fround(mm / 1000);
      expect(distance).toContain(coordinate);
      expect(coordinate).toBeGreaterThanOrEqual(distal);
    }
    expect(Math.fround(0.378)).toBeLessThan(0.378);
    const frame = person(0, neutral.slice(), neutral.slice());
    const test = inspectSleeves([personInTee], [() => frame]);
    const dress = envelopes(outfit);
    // At 24° the full hem meets the shirt. At 32° the outside
    // ring has cleared, but the inside of the band still crosses.
    for (const out of [24, 32, 40, 32]) {
      for (const a of frame.pose.arms) a[1] = out;
      const skin = dress(personInTee, frame);
      const { hits } = test(h, 1.5);
      if (out === 40) {
        expect(hits).toEqual([]);
        continue;
      }
      expect(hits).toMatchObject([
        { side: 0, self: true, from: 'LeftUpperArm' },
        { side: 1, self: true, from: 'RightUpperArm' },
      ]);
      for (const side of [0, 1]) {
        expect(clearance(skin, side, skin, 0, false, true)?.gap).toBeLessThan(0);
        expect(clearance(skin, side, skin, 0)).toBeUndefined();
      }
    }
  });

  it('detects short sleeves on the chest, crossed arms and a hand passing through the head', () => {
    // Keep the other listener well outside the reach of either arm.
    let both = [0, 13, 110, 17, 0, 14];
    const inspect = inspectSleeves(people, [() => person(0, both, both), () => person(-3)]);
    expect(inspect(h, 1.5).hits).toMatchObject([
      { side: 0, self: true, from: 'LeftUpperArm', to: 'Chest' },
      { side: 1, self: true, from: 'RightUpperArm', to: 'Chest' },
    ]);
    // Clear the inside of the hem before testing the other hand and head.
    both = [43, 4, 55, 20, 0, -11];
    expect(inspect(h, 1.6).hits).toMatchObject([
      { side: 0, self: true, to: 'RightHand' },
      { side: 1, self: true, to: 'LeftHand' },
    ]);
    both = [72, -12, 130, 20, 0, -11];
    expect(inspect(h, 1.7).hits).toMatchObject([{ self: true, from: 'LeftThumb', to: 'Head' }]);
    both = neutral;
    expect(inspect(h, 1.8).hits).toEqual([]);
  });
  it('tests a spare forearm against a second copy of its outfit and its own shirt after a seek', () => {
    const inspect = inspectSleeves(people, [
      t => person(0, t > 2 ? [0, -18, 125, 30, 0, -8] : neutral),
      t => person(t < 1.3 ? -0.6 : -3),
    ]);
    const first = inspect(h, 1.2);
    expect(first.hits).toMatchObject([{ side: 1, loaded: false, other: 1, self: false, from: 'RightLowerArm' }]);
    expect(first.hits[0].point.every(Number.isFinite)).toBe(true);
    expect(inspect(h, 2.5).hits).toMatchObject([{ side: 1, other: 0, self: true, from: 'RightLowerArm' }]);
    expect(inspect(h, 1.5).hits).toEqual([]);
    expect(inspect(h, 1.2)).toEqual(first);
  });

  it('uses current skin transforms and keeps sparse GLB identifiers separate', () => {
    const cast = people.map(({ style, scale }, i) => ({ style, scale, id: i ? 42 : 17 }));
    const a = outfit(3),
      b = outfit(3);
    for (const rig of [a, b]) applyPose(rig, person(0).pose);
    const skins = new Map([
      [42, b.mesh],
      [17, a.mesh],
    ]);
    const inspect = inspectBakedSleeves(cast, skins);
    const touch = { ...h, guard: 17, visitor: 42 };
    function check(x: number) {
      b.root.position.x = x;
      b.root.updateMatrixWorld(true);
      return inspect(touch, 1.2).hits;
    }
    const cross = check(-0.6);
    expect(cross).toMatchObject([{ side: 1, other: 42, loaded: false, from: 'RightLowerArm' }]);
    expect(check(-2)).toEqual([]);
    expect(check(-0.6)).toEqual(cross);
    expect(() => inspectBakedSleeves(cast, new Map([[17, a.mesh]]))).toThrow(/Missing baked/);
    skins.set(42, outfit(0).mesh);
    expect(() => inspectBakedSleeves(cast, skins)).toThrow(/geometry/);
  });

  it('limits the back-contact allowance to loaded hands, the right partner, 30 ms and one millimetre', () => {
    const people = listeners(6).slice(4);
    for (const [i, p] of people.entries())
      Object.assign(p, { id: i, scale: 1, style: i, x: 0, z: 9 + 0.635 * i, yaw: 0 });
    const paths = new Int16Array(4 * (pathRate * 6 + 1));
    for (let k = 1; k < paths.length; k += 2) paths[k] = k < paths.length / 2 ? 18000 : 19270;
    const e: Catch = {
      guard: 1,
      visitor: 0,
      start: 3,
      time: 3.12,
      end: 3.25,
      nx: 0,
      nz: 1,
      speed: 2.1,
      cross: -0.35,
      impulse: 207,
      relays: [],
    };
    const drive = Array(hz * 6).fill(0.63);
    const q: Response = {
      beat: drive.map((_, i) => (2 * i) / hz),
      drive,
      impact: drive,
      open: drive,
      bursts: [],
      catches: [e],
      solos: [[], []],
    };
    fitCatches(people, q, outfit, paths);
    // Placing palms alone leaves both short sleeves in the shirt.
    const raw = inspectSleeves(people, choreograph(people, q, paths));
    expect(raw({ ...e, pads: e.pads! }, e.time).hits).toMatchObject([
      { side: 0, self: true, from: 'LeftUpperArm', to: 'Chest' },
      { side: 1, self: true, from: 'RightUpperArm', to: 'Chest' },
    ]);
    planWithdrawals(people, q, paths, outfit);
    // Freeze the pose at maximum compression to vary only the exception being tested.
    const frames = choreograph(people, q, paths).map(fn => fn(e.time));
    const inspect = inspectSleeves(
      people,
      frames.map(frame => () => frame),
    );
    const hold = { ...e, pads: e.pads! };
    const contact = inspect(hold, e.time);
    expect(contact.hits).toEqual([]);
    expect(contact.contacts).toHaveLength(2);
    for (const depth of contact.contacts) expect(depth).toBeLessThan(0.001);
    expect(inspect(hold, e.start - 0.001).hits).toHaveLength(2);
    expect(inspect(hold, e.start - 0.001, true).hits).toEqual([]);
    expect(inspect(hold, e.start - 0.005, true).hits).toHaveLength(2);
    expect(inspect({ ...hold, visitor: 2 }, e.start - 0.001, true).hits).toHaveLength(2);
    expect(inspect({ ...hold, pads: [true, false] }, e.start - 0.001, true).hits).toMatchObject([
      { side: 1, loaded: false },
    ]);
    expect(inspect(hold, e.end + 0.03).hits).toEqual([]);
    expect(inspect(hold, e.end + 0.031).hits).toHaveLength(2);
    expect(inspect({ ...hold, pads: [true, false] }, e.time).hits).toMatchObject([{ side: 1, loaded: false }]);
    expect(inspect({ ...hold, visitor: 2 }, e.time).hits).toHaveLength(2);
    frames[0].mark.z += 0.004;
    expect(inspect(hold, e.time).hits).toHaveLength(2);
  });
});
