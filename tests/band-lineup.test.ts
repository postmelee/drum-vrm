import { describe, expect, it } from 'vitest';
import { lineup } from '../src/band/lineup';
import { drumPlatform } from '../src/band/venue/shapes';

describe('front line and backline clearance', () => {
  for (const vocals of [true, false])
    for (const count of [1, 2, 3]) {
      it(`places ${count} leads with singer=${vocals} around the riser`, () => {
        const { placements, front, amps } = lineup(count, vocals);
        expect(placements).toHaveLength(count);
        expect(amps).toHaveLength(count);
        const slots = vocals ? [...placements, front] : placements;
        for (const [i, a] of slots.entries()) {
          expect(Math.abs(a.x) > drumPlatform.halfWidth + 0.27 || a.z > drumPlatform.front + 0.35).toBe(true);
          for (const b of slots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.36);
        }
        for (const [i, x] of amps.entries()) {
          expect(Math.abs(x) - 0.4).toBeGreaterThan(drumPlatform.halfWidth);
          expect(Math.sign(x)).toBe(Math.sign(placements[i].x));
          for (const other of amps.slice(i + 1)) expect(Math.abs(x - other)).toBeGreaterThan(0.8);
        }
        if (slots.length > 1) {
          expect(Math.min(...slots.map(p => p.x))).toBeLessThan(0);
          expect(Math.max(...slots.map(p => p.x))).toBeGreaterThan(0);
        }
      });
    }
  it('rejects unplaceable ensembles', () => {
    for (const count of [0, 1.5, 4]) expect(() => lineup(count, false)).toThrow();
  });
});
