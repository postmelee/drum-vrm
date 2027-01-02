import { describe, expect, it } from 'vitest';
import { v, turn } from '../src/band/space';
import {
  playingPosition,
  strapRelief,
  shoulderSeat,
  shoulderLining,
  strapPath,
  strapSubsteps,
  suspension,
  type ShoulderFit,
} from '../src/band/strap';

const fit: ShoulderFit = {
  across: 0.095,
  width: 0.024,
  height: 0.044,
  crown: { x: -0.004, y: 0.046, tilt: 0.32, drop: 0.013 },
  back: 0.086,
  ribs: 0.144,
  scale: 1,
  support: [0.14, 0.116, 0.094, 0.08, 0.074, 0.069, 0.071, 0.072, 0.078],
};
function pose(angle: number, reach: number) {
  const body = v(-0.207 - reach, -0.433, 0.307);
  const q = turn(-0.35, -0.26, angle),
    axis = v(1).applyQuaternion(q),
    face = v(0, 0, 1).applyQuaternion(q);
  const a = v(-0.16, 0, -0.035).applyQuaternion(q).add(body);
  const b = v(0.285, 0.086, -0.035).applyQuaternion(q).add(body);
  const path = strapPath(a, b, axis, face, fit);
  return { path, a, b, axis };
}
describe('adjustable strap bearing', () => {
  it('matches bridge height and neck pitch to instrument and arm reach', () => {
    const guitar = playingPosition(0.45, false);
    const bass = playingPosition(0.45, true);
    expect(guitar.drop).toBeCloseTo(0.10575, 10);
    expect(bass.drop).toBeCloseTo(0.1125, 10);
    expect(bass.neckPitch).toBeGreaterThan(guitar.neckPitch);
    for (const longScale of [false, true]) {
      const short = playingPosition(0.37, longScale);
      const regular = playingPosition(0.5, longScale);
      expect(short.drop / regular.drop).toBeCloseTo(0.37 / 0.5, 10);
      expect(playingPosition(0.7, longScale).drop).toBe(0.134);
      expect(short.neckPitch).toBe(regular.neckPitch);
    }
  });

  it('holds the buttons, turns along the back and sits flat on the shoulder', () => {
    for (const angle of [0.43, 0.56, 0.75]) {
      const {
        a,
        b,
        axis,
        path: { rows, length },
      } = pose(angle, 0.011);
      expect(rows[0].p.distanceTo(a)).toBeLessThan(1e-9);
      expect(rows.at(-1)!.p.distanceTo(b)).toBeLessThan(1e-9);
      expect(rows[0].out.dot(axis)).toBeLessThan(-0.98);
      expect(rows.at(-1)!.out.dot(axis)).toBeGreaterThan(0.96);
      const bearing = rows[8 * strapSubsteps];
      expect(bearing.out.y).toBeGreaterThan(0.92);
      expect(bearing.side.x).toBeGreaterThan(0.92);
      expect(rows[5 * strapSubsteps].out.z).toBeLessThan(-0.85);
      expect(length).toBeGreaterThan(a.distanceTo(b));
      for (const [i, r] of rows.entries()) {
        expect(r.out.length()).toBeCloseTo(1, 8);
        expect(r.side.dot(r.out)).toBeCloseTo(0, 8);
        if (i) {
          expect(r.side.dot(rows[i - 1].side)).toBeGreaterThan(0.5);
          expect(r.s).toBeGreaterThan(rows[i - 1].s);
        }
      }
    }
  });
  it('keeps the shoulder bearing independent of the two moving ends', () => {
    const a = pose(0.5, 0.051),
      b = pose(0.72, -0.022),
      j = strapSubsteps * 8;
    expect(a.path.rows[j].p).toEqual(b.path.rows[j].p);
    expect(a.path.rows[j].side.distanceTo(b.path.rows[j].side)).toBeLessThan(0.001);
    expect(a.path.rows.at(-1)!.p.distanceTo(b.path.rows.at(-1)!.p)).toBeGreaterThan(0.03);
    expect(pose(0.5, 0.051).path).toEqual(a.path);
  });
  it('seats the strap across a sloping shoulder without grounding it on the collar', () => {
    const crown = (slope: number) =>
      [-0.023, -0.012, -0.005, 0.008, 0.016].map(x => v(x, 0.043 - (x + 0.0045) * slope, -0.012));
    const seat = (slope: number) => shoulderSeat(crown(slope), fit.width, fit.across, 1, 0.047);
    const shallow = seat(0),
      steep = seat(0.42);
    expect(steep.tilt).toBeGreaterThan(shallow.tilt + 0.3);
    expect(steep.drop).toBeGreaterThan(shallow.drop);
    for (const point of crown(0.42)) {
      const surface = steep.y - (point.x - steep.x) * steep.tilt;
      expect(surface).toBeGreaterThan(point.y);
      expect(surface - point.y).toBeLessThan(0.01);
    }
    const withCollar = [...crown(0.42), v(-0.05, 0.078, -0.01)].reverse();
    expect(shoulderSeat(withCollar, fit.width, fit.across, 1, 0.047)).toEqual(steep);
    const sample = pose(0.62, 0.01);
    const face = v(0, 0, 1).applyQuaternion(turn(-0.35, -0.26, 0.62));
    const { rows } = strapPath(sample.a, sample.b, sample.axis, face, { ...fit, crown: steep });
    const top = rows[8 * strapSubsteps];
    expect(top.side.y).toBeLessThan(-0.32);
    expect(top.p.y).toBeCloseTo(steep.y, 8);
  });

  it('stays on the shoulder with sparse clothing data and tapers the lining clear of the hardware', () => {
    const sparse = shoulderSeat([], 0.02, 0.08, 1, 0.042);
    expect(sparse.y).toBeGreaterThan(0.042);
    expect(sparse.y).toBeLessThan(0.05);
    expect(shoulderLining(0)).toBeGreaterThan(0.003);
    expect(shoulderLining(-0.09)).toBe(shoulderLining(0.09));
    expect(shoulderLining(0.09)).toBeLessThan(shoulderLining(0));
    expect(shoulderLining(0.136)).toBe(0);
    expect(shoulderLining(-0.2)).toBe(0);
  });
  it('estimates the vertical response once and limits abrupt overcorrection', () => {
    const sample = (t: number) => ({
      length: 1.15 + 0.015 * Math.sin(Math.PI * 2 * t) + (t === 1 ? 1 : 0),
      gain: 1.5,
    });
    const lift = suspension(2, sample);
    const x = lift(0.25);
    expect(x).toBeGreaterThan(0.008);
    expect(x).toBeLessThan(0.011);
    expect(lift(0.75)).toBeLessThan(-0.008);
    expect(lift(1)).toBeLessThan(0.026);
    expect(lift(0.25)).toBe(x);
    expect(lift(-1)).toBe(lift(0));
    expect(lift(99)).toBe(lift(2));
  });
});

it('seats the bridge once from measured arm reach rather than following each pick stroke', () => {
  const path = Array.from({ length: 200 }, () => v(0, -0.31, 0.21));
  path.push(v(0, -0.33, 0.22));
  const large = strapRelief([0.25, 0.24], path, false);
  const small = strapRelief([0.2, 0.19], path, false);
  expect(large.length()).toBe(0);
  expect(small.y).toBeGreaterThan(0);
  expect(small.z).toBeLessThan(0);
  expect(small.length()).toBeLessThanOrEqual(0.052);
  expect(path.at(-1)!.clone().add(small).length()).toBeLessThanOrEqual(0.39 * 0.923 + 1e-8);
  expect(strapRelief([0.2, 0.19], path.slice().reverse(), false)).toEqual(small);
  expect(strapRelief([0.2, 0.19], [v(0, -1, 1)], true).length()).toBeCloseTo(0.037);
  expect(strapRelief([0.2, 0.19], [], true).length()).toBe(0);
});
