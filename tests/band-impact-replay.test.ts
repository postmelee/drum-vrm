import { PerspectiveCamera, Vector3 } from 'three';
import { visitView, visitArc } from '../scripts/audience/visit-camera.mjs';
import { it, expect } from 'vitest';
import type { ContactEvent } from '../src/band/crowd/contact-camera';
import {
  framingZoom,
  replayOffset,
  replaySeconds,
  selectImpacts,
  selectVisits,
  visitTime,
  visitWindow,
} from '../src/band/crowd/replay-plan';

const hit = (time: number): ContactEvent => ({
  time,
  side: 1,
  a: 12,
  b: 31,
  angle: 0.5,
  speed: 3,
  score: 1,
  impulse: 75,
  approach: { x: -1, z: 8 },
  hit: { x: 0, z: 8 },
  release: { x: 1, z: 8 },
});
const events = [0.75, 2, 4, 6, 8, 10, 12, 14, 16, 18, 19].map(hit);
it('takes full events from across the take, preserving manual edits and rejecting partial shots', () => {
  const choose = (value: string) => selectImpacts(value, events, 20).map(e => e.time);
  expect(choose('auto')).toEqual([2, 6, 8, 12, 14, 18]);
  expect(choose('6,3,10')).toEqual([10, 4, 18]);
  expect(selectImpacts('auto', [events[1]], 20)).toEqual([events[1]]);
  for (const bad of ['', '1', '11', '00', '2,2', '3.0', '-2', '1,', '400']) expect(() => choose(bad)).toThrow();
  expect(() => selectImpacts('auto', [], 20)).toThrow();
});
it('keeps the contact on an exact output frame at both rates', () => {
  for (const fps of [30, 60]) {
    expect(replayOffset(0, fps)).toBeCloseTo(-0.8);
    expect(replayOffset(2.4 * fps, fps)).toBe(0);
    expect(replayOffset(replaySeconds * fps, fps)).toBeCloseTo(1.2);
  }
});
it('anticipates a wider crop before a plant goes off screen and does not move a steady camera', () => {
  for (const fps of [30, 60]) {
    const flat = Array(6 * fps).fill(1);
    expect(framingZoom(flat, fps)).toEqual(flat);
    const range = flat.slice();
    range[fps * 2] = 0.72;
    range[fps * 4] = 0.67;
    const zoom = framingZoom(range, fps);
    expect(zoom[fps]).toBeLessThan(0.95);
    for (let i = 1; i < zoom.length; i++) {
      expect(zoom[i]).toBeLessThanOrEqual(range[i] + 1e-8);
      expect(zoom[i]).toBeGreaterThan(0.6);
      expect(Math.abs(zoom[i] - zoom[i - 1]) * fps).toBeLessThan(0.35);
    }
  }
});

it('follows distinct visitors automatically and keeps manual order including a second entry', () => {
  function crossing(a: number, t: number, seconds = 2) {
    return {
      a,
      time: t,
      around: [2],
      trip: { start: t - 1, end: t + seconds - 1, spans: [[t - 0.4, t + 0.3]] as [number, number][] },
    };
  }
  const rows = [
    crossing(1, 3),
    crossing(1, 8),
    crossing(2, 10),
    crossing(3, 27),
    crossing(4, 44),
    crossing(5, 73),
    crossing(6, 80),
  ];
  rows[3].trip.spans.push([27.5, 27.9]);
  const auto = selectVisits('auto', rows, 80);
  expect(auto).toContain(rows[3]);
  expect(new Set(auto.map(r => r.a)).size).toBe(4);
  expect(auto).not.toContain(rows[6]);
  expect(auto.map(r => r.time)).toEqual(auto.map(r => r.time).sort((a, b) => a - b));
  expect(selectVisits('2,1', rows, 80)).toEqual([rows[1], rows[0]]);
  expect(selectVisits('auto', rows.slice(0, 2), 80)).toHaveLength(1);
  for (const selection of ['', '1,1', '7', '-1', '1,', '9', 'auto,2'])
    expect(() => selectVisits(selection, rows, 80)).toThrow();
  expect(() => selectVisits('auto', [], 80)).toThrow();
});

it('lands a visit on the exact hit at half speed without stepping outside the recording', () => {
  const p = { a: 2, time: 2 + 5 / 36, around: [], trip: { start: 0.46, end: 3.37, spans: [] } };
  for (const fps of [30, 60])
    for (const duration of [3.375, 4.22]) {
      const { frames, lead } = visitWindow(p, fps, duration);
      const t = (n: number) => visitTime(p.time, n, lead, fps);
      expect(t(lead)).toBe(p.time);
      expect(t(0)).toBeGreaterThanOrEqual(0);
      expect(t(0)).toBeLessThanOrEqual(p.trip.start);
      expect(t(frames - 1)).toBeLessThanOrEqual(duration);
      expect(t(frames - 1)).toBeGreaterThan(duration - 0.22);
      expect(t(fps) - t(0)).toBeCloseTo(0.5, 12);
    }
});

it('anticipates two overlapping heads and keeps a single camera arc over the complete visit', () => {
  const camera = new PerspectiveCamera(47, 960 / 776, 0.025, 60);
  const track = Array.from({ length: 151 }, (_, i) => [0, 1, 7.95 + 0.13 * Math.sin(i / 47)]);
  const heads = track.map(([x, y, z]) => [x, y + 0.86, z]);
  // The approaching partner crosses the default line of sight.
  const partner = heads.map(([x, y, z], f) => [x + 0.12, y + 0.28, z + 0.49 + Math.abs(f - 89) * 0.004]);
  const { turn, zoom, margin } = visitArc(track, heads, partner, 75, 60, 1);
  const gap = (i: number, angle: number) => {
    visitView(camera, track[i], angle, zoom);
    const a = new Vector3().fromArray(heads[i]).project(camera);
    const b = new Vector3().fromArray(partner[i]).project(camera);
    return Math.hypot(479 * (a.x - b.x), 388 * (a.y - b.y));
  };
  const active = track.map((_, i) => i).filter(i => Math.abs(i - 75) < 72);
  const original = Math.min(...active.map(i => gap(i, 0.33 - (0.27 * i) / track.length)));
  expect(original).toBeLessThan(30);
  expect(margin).toBeGreaterThan(40);
  expect(Math.min(...active.map(i => gap(i, turn[i])))).toBeCloseTo(margin, 8);
  expect(zoom).toBe(1);
  for (let i = 1; i < turn.length; i++) expect(turn[i] - turn[i - 1]).toBeCloseTo(-0.27 / turn.length, 10);
  const wide = visitArc(
    track,
    heads.map(([x, y, z], i) => [x + (i === 3 ? 6 : 0), y, z]),
    partner,
    75,
    60,
    1,
  );
  expect(wide.zoom).toBeLessThan(1);
});
