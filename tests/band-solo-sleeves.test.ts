import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { makeRig, applyPose, type Pose } from '../scripts/audience/floor-rig.mjs';
import { inspectSleeves } from '../scripts/audience/sleeve-surface.mjs';
import { fitSoloSleeves } from '../scripts/audience/solo-sleeves.mjs';

// The left sleeve brushes the chest on both sides of the edit. The
// same arm bears weight later, while the other arm stays clear.
function transfer(x = 0.46, z = 0.65, initial = 30) {
  return {
    name: 'Transfer',
    sampleRate: 240,
    seconds: 0.87,
    beats: 4,
    pose(beat: number): Pose {
      const u = beat / 4;
      // Lower the chest before loading the hand, so the plant itself
      // is reachable and the sleeve has space above the planted wrist.
      const k = Math.min(1, Math.max(0, (0.39 - Math.abs(u - 0.43)) / 0.32));
      const down = k * k * (3 - 2 * k);
      const out = initial + 13 * (1 - Math.cos(2 * Math.PI * u));
      const weight = Math.min(1, 1.2 - 5 * Math.abs(u - 0.43));
      return {
        hip: [0, 0.835 - 0.144 * down, -0.014, 0, 11 + 57 * down, 0],
        lean: 19 + 64 * down,
        roll: -21 * down,
        yaw: 0,
        head: [11, 0, 0],
        feet: [
          [0.175, 0, 0.043, 0, 10, 0, 0],
          [-0.175, 0, -0.043, 0, -10, 0, 0],
        ],
        arms: [
          [10 + 18 * down, out, 74, 12, -3, 0],
          [10 + 32 * down, 42 + 6 * down, 74, 12, -3, 0],
        ],
        support: weight > 0 ? { side: 0, weight, x, z } : undefined,
      };
    },
  };
}

describe('solo sleeve fitting', () => {
  it.each([
    [0, 34],
    [2, 30],
  ])('leaves clear garment %i and the input routine untouched', (style, initial) => {
    const move = transfer(0.46, 0.65, initial);
    expect(fitSoloSleeves(move, style)).toBe(move);
  });

  it.each([
    [7, 30],
    [0, 31.5],
  ])('clears garment %i at the seam without moving the planted arm or other channels', (style, initial) => {
    const move = transfer(0.46, 0.65, initial);
    const rig = makeRig();
    let planted = 0;
    let sample = move.pose(0);
    const inspect = inspectSleeves(
      [{ id: 0, style, scale: 1 }],
      [() => ({ mark: { x: 0, z: 0, yaw: 0 }, pose: sample })],
    );
    const h = { guard: 0, visitor: -1, start: 0, end: 0, pads: [false, false] };
    expect(inspect(h, 0).hits).toMatchObject([{ side: 0, from: 'LeftUpperArm', to: 'Chest' }]);
    const fixed = fitSoloSleeves(move, style);
    const seam = fixed.pose(0);
    expect(seam.arms[0][1]).toBeGreaterThan(sample.arms[0][1]);
    expect(fixed.pose(move.beats)).toEqual(seam);
    expect(fixed.pose(3)).toEqual(move.pose(3));
    let previous = seam.arms[0][1] - sample.arms[0][1];
    for (let i = 0; i <= Math.ceil(move.seconds * 240); i++) {
      const t = Math.min(i / 240, move.seconds);
      const beat = (t * move.beats) / move.seconds;
      const original = move.pose(beat);
      sample = fixed.pose(beat);
      expect(inspect(h, t).hits).toEqual([]);
      const delta = sample.arms[0][1] - original.arms[0][1];
      expect(Math.abs(delta - previous)).toBeLessThan(0.15);
      if (original.support) expect(delta).toBe(0);
      if (original.support?.weight === 1) {
        applyPose(rig, sample);
        const wrist = rig.bones.LeftHand.getWorldPosition(new Vector3());
        expect(wrist.distanceTo(new Vector3(original.support.x, 0.125, original.support.z))).toBeLessThan(1e-6);
        planted++;
      }
      previous = delta;
      original.arms[0][1] = sample.arms[0][1];
      expect(sample).toEqual(original);
    }
    expect(planted).toBeGreaterThan(10);
    expect(fixed.pose(0)).toEqual(seam);
  });

  it('checks interpolated shoulders even when every authored key is clear', () => {
    const keys = [
      [-8, 34.6],
      [8, 32.2],
      [8, 39],
      [-8, 39],
    ];
    const move = {
      name: 'Arc',
      sampleRate: 24,
      seconds: 4 / 24,
      beats: 4,
      pose(beat: number) {
        const p = transfer().pose(0);
        const [reach, out] = keys[Math.round(beat) % 4];
        p.arms[0] = [reach, out, 74, 12, -3, 0];
        return p;
      },
    };
    const inspect = inspectSleeves(
      [{ id: 0, style: 7, scale: 1 }],
      [beat => ({ mark: { x: 0, z: 0, yaw: 0 }, pose: move.pose(beat) })],
    );
    const h = { guard: 0, visitor: -1, start: 0, end: 0, pads: [false, false] };
    for (const beat of keys.keys()) expect(inspect(h, beat).hits).toEqual([]);
    const fitted = fitSoloSleeves(move, 7);
    expect(fitted.pose(0).arms[0][1]).toBeGreaterThan(keys[0][1]);
    expect(fitted.pose(1).arms[0][1]).toBeGreaterThan(keys[1][1]);
    expect(fitSoloSleeves(fitted, 7)).toBe(fitted);
  });

  it('folds the elbow when widening the arc still puts the fingertips inside a raised knee', () => {
    const guard: Pose = {
      hip: [0, 0.78, 0, 0, 25, 0],
      lean: 60,
      roll: 0,
      yaw: 0,
      head: [0, 0, 0],
      feet: [
        [0.21, 0, 0, 0, 0],
        [-0.4, 0.05, 0.2, 0, 0],
      ],
      arms: [
        [25, 55, 65, 0, 0, 0],
        [30, 0, 20, 0, 0, 0],
      ],
    };
    const move = { name: 'Crouch', beats: 1, seconds: 0.75, sampleRate: 24, pose: () => guard };
    let sample = guard;
    const inspect = inspectSleeves(
      [{ id: 0, style: 10, scale: 1 }],
      [() => ({ mark: { x: 0, z: 0, yaw: 0 }, pose: sample })],
    );
    const h = { guard: 0, visitor: -1, start: 0, end: 0, pads: [false, false] };
    expect(inspect(h, 0).hits[0]).toMatchObject({ side: 1, to: expect.stringMatching(/Leg$/) });
    const fixed = fitSoloSleeves(move, 10);
    for (let i = 0; i <= 36; i++) {
      sample = fixed.pose(i / 36);
      expect(inspect(h, (i * move.seconds) / 36).hits).toEqual([]);
      expect(sample.arms[1][2]).toBeGreaterThan(20);
      expect(sample.arms[1][2]).toBeLessThanOrEqual(38);
      expect(sample.arms[0]).toEqual(guard.arms[0]);
      expect(sample.feet).toEqual(guard.feet);
    }
    expect(guard.arms[1]).toEqual([30, 0, 20, 0, 0, 0]);
  });

  it('leads with the clavicle once the hem uses up the available opening', () => {
    const stance = transfer().pose(0);
    stance.arms[0] = [25, 4, 74, 12, -3, 0];
    const atLimit = structuredClone(stance);
    atLimit.arms[0][1] += 18;
    let sample = atLimit;
    const inspect = inspectSleeves(
      [{ id: 0, style: 0, scale: 1 }],
      [() => ({ mark: { x: 0, z: 0, yaw: 0 }, pose: sample })],
    );
    const h = { guard: 0, visitor: -1, start: 0, end: 0, pads: [false, false] };
    expect(inspect(h, 0).hits).toMatchObject([{ side: 0, from: 'LeftUpperArm', to: 'Chest' }]);
    const move = { name: 'Lean', beats: 1, seconds: 0.383, sampleRate: 60, pose: () => stance };
    const fixed = fitSoloSleeves(move, 0);
    for (let i = 0; i <= 48; i++) {
      sample = fixed.pose(i / 48);
      expect(sample.arms[0][1]).toBeLessThanOrEqual(22.000001);
      expect(sample.shoulders?.[0]?.[0]).toBeLessThan(0);
      expect(sample.shoulders?.[0]?.[0]).toBeGreaterThanOrEqual(-16.000001);
      expect(sample.shoulders?.[1]).toBeUndefined();
      expect(sample.arms[1]).toEqual(stance.arms[1]);
      expect(sample.feet).toEqual(stance.feet);
      expect(inspect(h, i / 48).hits).toEqual([]);
    }
    expect(stance.shoulders).toBeUndefined();
    expect(stance.arms[0][1]).toBe(4);
    expect(fixed.pose(1)).toEqual(fixed.pose(0));
  });

  it('reports a crossing that would require releasing a support', () => {
    const low = transfer(0.47, 0.28);
    expect(() => fitSoloSleeves(low, 7)).toThrow(/Transfer.*LeftUpperArm crosses LeftUpperLeg/);
    // The same anchor with an upright trunk traps the sleeve at the ribs.
    const upright = () => ({
      ...transfer(0.46, 0.65, 44).pose(0),
      support: { side: 0, weight: 1, x: 0.47, z: 0.28 },
    });
    expect(() => fitSoloSleeves({ ...low, pose: upright }, 7)).toThrow(/Transfer.*LeftUpperArm crosses Chest/);
  });
});
