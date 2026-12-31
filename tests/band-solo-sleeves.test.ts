import { describe, expect, it } from 'vitest';
import type { Pose } from '../scripts/audience/floor-rig.mjs';
import { inspectSleeves } from '../scripts/audience/sleeve-surface.mjs';
import { fitSoloSleeves } from '../scripts/audience/solo-sleeves.mjs';

// The left sleeve brushes the chest on both sides of the edit. The
// same arm bears weight later, while the other arm stays clear.
function transfer(x = 0.66, z = 0.1) {
  return {
    name: 'Transfer',
    sampleRate: 240,
    seconds: 0.87,
    beats: 4,
    pose(beat: number): Pose {
      const u = beat / 4;
      const out = 26 + 13 * (1 - Math.cos(2 * Math.PI * u));
      const weight = Math.min(1, 1.2 - 5 * Math.abs(u - 0.43));
      return {
        hip: [0, 0.835, -0.014, 0, 11, 0],
        lean: 19,
        roll: 0,
        yaw: 0,
        head: [11, 0, 0],
        feet: [
          [0.175, 0, 0.043, 0, 10, 0, 0],
          [-0.175, 0, -0.043, 0, -10, 0, 0],
        ],
        arms: [
          [10, out, 74, 12, -3, 0],
          [10, 42, 74, 12, -3, 0],
        ],
        support: weight > 0 ? { side: 0, weight, x, z } : undefined,
      };
    },
  };
}

describe('solo sleeve fitting', () => {
  it('leaves a clear outfit and the input routine untouched', () => {
    const move = transfer();
    expect(fitSoloSleeves(move, 0)).toBe(move);
  });

  it('clears the heavier garment across the seam without moving a planted arm or changing other channels', () => {
    const move = transfer();
    let sample = move.pose(0);
    const inspect = inspectSleeves(
      [{ id: 0, style: 7, scale: 1 }],
      [() => ({ mark: { x: 0, z: 0, yaw: 0 }, pose: sample })],
    );
    const h = { guard: 0, visitor: -1, start: 0, end: 0, pads: [false, false] };
    expect(inspect(h, 0).hits).toMatchObject([{ side: 0, from: 'LeftUpperArm', to: 'Chest' }]);
    const fixed = fitSoloSleeves(move, 7);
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
      previous = delta;
      original.arms[0][1] = sample.arms[0][1];
      expect(sample).toEqual(original);
    }
    expect(fixed.pose(0)).toEqual(seam);
  });

  it('checks interpolated shoulders even when every authored key is clear', () => {
    const keys = [
      [-8, 30.4],
      [8, 28],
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

  it('reports a crossing that would require releasing a support', () => {
    expect(() => fitSoloSleeves(transfer(0.47, 0.28), 7)).toThrow(/Transfer.*LeftUpperArm crosses Chest/);
  });
});
