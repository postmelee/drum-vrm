import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { follow, planSideFrame } from '../scripts/audience/side-frame.mjs';

describe('side view of a catch', () => {
  const origin = { x: 3, z: 7 };
  const path = (id: number, t: number) => ({ x: origin.x + (id ? 1 : -1) * t * 0.25, z: origin.z });
  function performer(id: number, near: number) {
    const hand = new Object3D();
    return {
      id,
      bones: { RightTips: hand },
      pose(t: number) {
        // A raised hand moves closer to the camera after the release.
        const up = id ? Math.max(0, 1 - Math.abs(t - 1.2) * 8) : 0;
        hand.position.set((id ? 1 : -1) * t * 0.25 + up * 0.64, 0.94 + 1.38 * up, up * near);
        hand.updateMatrixWorld(true);
      },
    };
  }
  const plan = (z: number) =>
    planSideFrame({ lo: 0, hi: 2 }, [performer(0, 0), performer(1, z)], path, origin, new Vector3(0, 0, 1), 32);
  it('follows the floor relative to the stored centre', () => {
    expect(follow(1, 1, path, origin).x).toBeCloseTo(0.25, 9);
    expect(follow(0, 0.5, path, origin).x).toBeCloseTo(-0.125, 9);
  });
  it('anticipates a hand reaching towards the lens without changing the pose clock', () => {
    const track = plan(0.54),
      aspect = 16 / 9;
    expect(track(0.05, aspect)).toBeCloseTo(2.22, 8);
    expect(track(1.2, aspect)).toBeGreaterThan(plan(0)(1.2, aspect));
    expect(track(0.98, aspect)).toBeGreaterThan(track(0.55, aspect));
    const tip = performer(1, 0.54);
    for (const ratio of [aspect, 9 / 16, 1]) {
      for (let k = 0; k <= 240; k++) {
        const t = k / 120;
        tip.pose(t);
        const { x, y, z } = tip.bones.RightTips.position;
        const height = track(t, ratio) * 0.5 - z * Math.tan((Math.PI * 16) / 180);
        expect(height).toBeGreaterThan(Math.abs(y - 0.93) + 0.1);
        expect(height * ratio).toBeGreaterThan(Math.abs(x) + 0.1);
      }
    }
  });
  it('restores the exact zoom across seeks and resizes', () => {
    const track = plan(0.54),
      size = track(1.237, 16 / 9);
    expect(track(1.237, 9 / 16)).toBeGreaterThan(size);
    track(0, 1);
    expect(track(1.237, 16 / 9)).toBe(size);
  });
});
