import { describe, expect, it } from 'vitest';
import { pickLane } from '../src/band/picking';
import { pickingFor } from '../src/band/gear/model-instrument';
import { stringY } from '../src/band/gear/neck';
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

const strike = (time: number, palm = false, pick = 1) =>
  frame(time, [stop(1, 1, 4, { palm }), stop(2, 3, 6, { palm })], pick);

describe('open notes between palm mutes', () => {
  it.each([0.125, 0.2, 0.25, 0.29])(
    'lifts the heel and keeps the next attack by the bridge at %f s spacing',
    gap => {
      const p = part(strike(1, true), strike(1 + gap, false, -1), strike(1 + 2 * gap, true));
      const f = pickLane(p, 0.648);
      const open = f(1 + gap);
      expect(open.mute).toBe(0);
      expect(open.bridge).toBe(1);
      for (const { time, pick } of p.frames) {
        const a = f(time);
        expect(a.tip.z).toBeLessThan(0);
        expect(a.tip.y).toBeCloseTo(stringY(6, 1.5, a.tip.x, 0.648), 8);
        expect((f(time - 0.004).tip.y - f(time + 0.004).tip.y) * pick).toBeGreaterThan(0);
        expect(Math.abs(a.tip.x - open.tip.x)).toBeLessThan(0.006);
        if (pick === 1) expect(a.mute).toBe(1);
      }
      expect(f(1 + 0.5 * gap).tip.z).toBeGreaterThan(0.004);
      f(10);
      f(-2);
      expect(f(1 + gap)).toEqual(open);
    },
  );
  it('releases to the free picking position through a phrase in both directions', () => {
    const f = pickLane(
      part(...Array.from({ length: 11 }, (_, i) => strike(i * 0.2, i === 0 || i === 10))),
      0.648,
    );
    const x = [0.2, 0.4, 0.6, 0.8].map(t => f(t).tip.x);
    for (let k = 1; k < x.length; k++) expect(x[k]).toBeGreaterThan(x[k - 1]);
    expect(x[3]).toBeGreaterThan(0.094);
    for (const t of [0.2, 0.4, 0.6, 0.8, 1]) expect(f(t).bridge).toBeCloseTo(f(2 - t).bridge, 8);
    // The resting centre moves continuously even across a stroke boundary.
    const centre = (t: number) => {
      const s = f(t);
      return s.tip.x - 0.29 * s.stroke;
    };
    for (let k = 1; k <= 1000; k++)
      expect(Math.abs(centre(k / 500) - centre((k - 1) / 500))).toBeLessThan(0.0008);
  });
  it('ignores a tied or slurred palm mark when the fresh note rings freely', () => {
    for (const mark of [{ tie: true }, { legato: true }]) {
      const p = part(frame(1, [stop(1, 1, 4, { ...mark, palm: true }), stop(2, 3, 6)]));
      const a = pickLane(p, 0.648)(1);
      expect(a.bridge).toBe(0);
      expect(a.mute).toBe(0);
      expect(a.tip.x).toBeGreaterThan(0.09);
    }
  });
  it('uses the same bridge release with the covered bass pickup and keeps the course centred', () => {
    const p = part(strike(1, true), strike(1.2), strike(2));
    p.kind = 'bass';
    p.strings = 4;
    p.tuning = [28, 33, 38, 43];
    const lane = pickingFor('4001', pickLane)(p, 0.845);
    for (const t of [1, 1.2, 2]) {
      const { tip } = lane(t);
      expect(tip.x).toBeLessThan(0.067);
      expect(tip.y).toBeCloseTo(stringY(4, 1.5, tip.x, 0.845), 8);
      expect(tip.z).toBeLessThan(0);
    }
    expect(lane(1.2).tip.x - lane(1).tip.x).toBeLessThan(0.006);
    expect(lane(2).tip.x).toBeGreaterThan(0.06);
  });
});
