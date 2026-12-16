import { describe, expect, it } from 'vitest';
import { performerGesture } from '../src/performer-gesture';
import type { Hit, PerformancePlan } from '../src/types';

function strike(time: number, x: number, limb = 0, velocity = 114): Hit {
  return { time, limb, velocity, id: 1, tick: 0, track: 1, channel: 9, note: 49, instrument: 'crash', target: [x, 1.19, .72] };
}
function score(...hits: Hit[]): PerformancePlan {
  return { hits, schemaVersion: 2, duration: 18, tempoCount: 1, kit: [], diagnostics: [] };
}

describe('score-relative gestures', () => {
  it('anticipates the destination, follows through a strong arrival and lets it settle', () => {
    const plan = score(strike(1, -.5)), idle = score();
    const relative = (t: number) => performerGesture(plan, t).pitch - performerGesture(idle, t).pitch;
    expect(performerGesture(plan, .8).yaw).toBeGreaterThan(.1);
    expect(performerGesture(plan, .8).eyeYaw).toBeGreaterThan(3);
    expect(relative(.85)).toBeLessThan(-.02);
    expect(relative(1.055)).toBeGreaterThan(.045);
    expect(relative(1.7)).toBe(0);
    expect(performerGesture(plan, 1.7)).toEqual(performerGesture(idle, 1.7));
  });
  it('balances paired targets regardless of input order and ignores feet and unassigned notes', () => {
    const a = strike(1, -.45), b = strike(1, .45, 1);
    const together = score(b, a, strike(1, .6, 3), { ...a, limb: null });
    expect(performerGesture(together, 1)).toEqual(performerGesture(score(a, b), 1));
    expect(performerGesture(together, 1).yaw).toBe(performerGesture(score(), 1).yaw);
  });
  it('keeps quick rolls smooth without stepping at window boundaries and replays blinks exactly', () => {
    const plan = score(...Array.from({ length: 80 }, (_, i) => strike(1 + i * .05, i % 2 ? .25 : -.25, i % 2)));
    const original = JSON.stringify(plan);
    const samples = Array.from({ length: 1801 }, (_, i) => performerGesture(plan, i / 120));
    expect(samples.filter(x => x.blink > .95).length).toBeGreaterThan(2);
    for (const axis of ['pitch','yaw','roll'] as const) {
      const steps = samples.slice(1).map((x, i) => Math.abs(x[axis] - samples[i][axis]));
      expect(Math.max(...steps)).toBeLessThan(.012);
    }
    for (let i = 1800; i >= 0; i -= 7) expect(performerGesture(plan, i / 120)).toEqual(samples[i]);
    expect(JSON.stringify(plan)).toBe(original);
  });
});
