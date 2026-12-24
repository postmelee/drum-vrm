import { expect, it } from 'vitest';
import { poseTrack } from '../src/landing-clip';
import { PRE_ROLL, RIG_POSE_FLOATS } from '../src/types';

it('samples a fixed motion frame from output time after a seek, pause or loop', () => {
  const poses = new Float32Array(60 * RIG_POSE_FLOATS);
  for (let i = 0; i < 60; i++) poses[i * RIG_POSE_FLOATS] = i;
  const sample = poseTrack(poses, 60, 1);
  expect(sample(.5).time).toBe(0);
  expect(sample(.5).pose[0]).toBe(30);
  expect(sample(.999).pose[0]).toBe(59);
  expect(sample(0).time).toBe(-PRE_ROLL);
  expect(sample(0).pose.length).toBe(RIG_POSE_FLOATS);
  expect(sample(.5).pose[0]).toBe(30);
});

it('rejects mismatched lengths, frame rates and invalid pose data', () => {
  const poses = new Float32Array(60 * RIG_POSE_FLOATS);
  expect(() => poseTrack(poses, 60, 2)).toThrow();
  expect(() => poseTrack(poses, 30, 2)).toThrow();
  poses[0] = NaN;
  expect(() => poseTrack(poses, 60, 1)).toThrow();
});
