import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { direct, type Shot } from '../src/band/director';
import { vocalCurve } from '../src/band/front';
import { comfortableSpan } from '../src/band/hand-span';
import { lineup } from '../src/band/lineup';
import type { Show, Voice } from '../src/band/model';
import { singerModel, vocalPart } from '../src/band/roles';

const parts = [{ kind: 'bass' }, { kind: 'guitar' }, { kind: 'guitar' }] as Show['parts'];
const voice: Voice[] = [
  { time: 1, end: 1.4, pitch: 60, tie: false },
  { time: 1.4, end: 1.8, pitch: 60, tie: true },
  { time: 2.1, end: 2.25, pitch: 67, tie: false },
  { time: 4.2, end: 4.65, pitch: 62, tie: false },
];

describe('shared vocal role', () => {
  it('finds the first guitar in score order and counts the drummer once', () => {
    const vocalPlayer = vocalPart(parts, true);
    expect(vocalPlayer).toBe(1);
    const show = { voice, parts, vocalPlayer, models: ['kit', 'bass', 'one', 'two'] };
    expect(singerModel(show)).toBe(2);
    expect(singerModel({ ...show, vocalPlayer: 0 })).toBe(1);
    expect(vocalPart(parts, true, '3')).toBe(2);
    expect(vocalPart(parts, true, 'solo')).toBeUndefined();
    expect(vocalPart([parts[0]], true)).toBeUndefined();
    expect(vocalPart(parts, false)).toBeUndefined();
    expect(singerModel({ voice: [], parts, models: show.models })).toBeUndefined();
    expect(singerModel({ voice, parts, models: [...show.models, 'solo'] })).toBe(4);
  });

  it('rejects ambiguous roles before building duplicate rigs', () => {
    for (const invalid of ['4', '-1', '0', '01', '1.5', 'lead']) {
      expect(() => vocalPart(parts, true, invalid)).toThrow();
    }
    expect(() => vocalPart(parts, false, '1')).toThrow();
    expect(() => vocalPart(parts.slice(0, 1), true, '2')).toThrow();
    const show = { voice, parts, models: ['a', 'b', 'c', 'd'] };
    expect(() => singerModel(show)).toThrow();
    for (const vocalPlayer of [-1, 1.5, 3]) expect(() => singerModel({ ...show, vocalPlayer })).toThrow();
    expect(() => singerModel({ ...show, voice: [], vocalPlayer: 0 })).toThrow();
    expect(() => singerModel({ ...show, models: [...show.models, 'e'], vocalPlayer: 0 })).toThrow();
  });

  it('keeps a tied vowel open, holds position for a breath and releases on long rests', () => {
    const copy = structuredClone(voice);
    const pose = vocalCurve(voice);
    expect(pose(0)).toEqual({ open: 0, focus: 0, active: false });
    expect(pose(0.7).focus).toBeGreaterThan(0);
    expect(pose(0.7).open).toBe(0);
    expect(pose(1.4).open).toBeGreaterThan(0.3);
    expect(pose(1.4).open).toBeCloseTo(pose(1.3999999).open, 5);
    expect(pose(1.95)).toEqual({ open: 0, focus: 1, active: false });
    expect(pose(3.2)).toEqual({ open: 0, focus: 0, active: false });
    const sample = pose(2.115);
    expect(sample.active).toBe(true);
    pose(5.1);
    pose(0);
    expect(pose(2.115)).toEqual(sample);
    expect(voice).toEqual(copy);
    expect(() => vocalCurve([])).toThrow();
  });

  it('keeps an earlier vocal note audible through an overlapping shorter one', () => {
    const pose = vocalCurve([
      { time: 1, end: 3, pitch: 60, tie: false },
      { time: 1.25, end: 1.5, pitch: 64, tie: false },
      { time: 1.5, end: 1.9, pitch: 64, tie: true },
    ]);
    expect(pose(3.2).open).toBe(0);
    expect(pose(2.5).active).toBe(true);
    expect(pose(2.5).open).toBeGreaterThan(0.3);
    expect(pose(1.6).active).toBe(true);
    expect(pose(3.1).active).toBe(false);
  });

  it('routes the singing player to the front while keeping other parts in score order', () => {
    for (const count of [1, 2, 3]) {
      for (let i = 0; i < count; i++) {
        const { placements, front, amps } = lineup(count, true, i);
        expect(placements).toHaveLength(count);
        expect(placements[i]).toEqual(front);
        placements.forEach((p, j) => {
          expect(Math.sign(amps[j])).toBe(Math.sign(p.x));
          if (i !== j) {
            expect(p.z).toBeLessThan(front.z);
            expect(Math.hypot(p.x - front.x, p.z - front.z)).toBeGreaterThan(1.36);
            expect(Math.abs(amps[i] - amps[j])).toBeGreaterThan(0.8);
          }
        });
      }
    }
    expect(() => lineup(1, false, 0)).toThrow();
    expect(() => lineup(2, true, 2)).toThrow();
  });

  it('frames the two physical neighbours on each side of a shared lead', () => {
    const { placements } = lineup(3, true, 0);
    const players = placements.map(({ x, z }) => ({
      rig: {
        hipHeight: 0.87,
        root: { position: new Vector3(x, 0, z) },
        world: (v: Vector3) => v.add(new Vector3(x, 0, z)),
      },
    })) as unknown as Parameters<typeof direct>[2];
    const vocals = { rig: players[0].rig, active: () => true };
    for (const side of [-1, 1]) {
      const shot: Shot = { lens: 'pair', time: 0, end: 1, side, player: 0 };
      const camera = new PerspectiveCamera(32, 16 / 9, 0.025, 40);
      const { aim } = direct(camera, [shot], players, vocals, 0.5);
      const wing = placements[side < 0 ? 1 : 2];
      expect(aim.x).toBeGreaterThan(Math.min(wing.x, placements[0].x) + 0.35);
      expect(aim.x).toBeLessThan(Math.max(wing.x, placements[0].x) - 0.35);
    }
  });
});

it('scales estimated finger reach with the hand without changing the model', () => {
  const hand = (scale: number, shift: number) =>
    comfortableSpan(key => {
      const knuckle = key.includes('Index') ? 0 : key.includes('Ring') ? 0.028 : 0.042;
      const joint = key.endsWith('Proximal') ? 0 : key.endsWith('Intermediate') ? 0.029 : 0.046;
      return new Vector3(joint, knuckle, 0).multiplyScalar(scale).addScalar(shift);
    });
  const base = hand(1, 0);
  expect(base.ring).toBeCloseTo(0.028 + 0.51 * (0.029 + 1.83 * 0.017), 8);
  expect(base.little).toBeGreaterThan(base.ring);
  const scaled = hand(0.8, -2);
  for (const finger of ['ring', 'little'] as const) expect(scaled[finger]).toBeCloseTo(base[finger] * 0.8);
});
