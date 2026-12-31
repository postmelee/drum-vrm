import { afterEach, describe, expect, it, vi } from 'vitest';
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { fingerAudit } from '../src/band/finger-audit';
import { auditFrames, classifyContact } from '../src/band/frame-audit';
import { clearance } from '../src/band/audit';
import { neckBounds } from '../src/band/gear/neck';
import { neckGap, poseCost } from '../src/band/palm';
import { neckCamera } from '../src/band/monitor';
import { cutAudio } from '../src/band/movie';

const pt = (x: number, y: number, z = 0) => new Vector3(x, y, z);

describe('clearance along an active string', () => {
  it('finds the closest surface on a partially clipped segment, in either winding', () => {
    const a = pt(0.2, -0.1, -0.002),
      b = pt(0.2, 0.1, -0.002),
      c = pt(0.4, 0, 0.008);
    const wire = [pt(0, 0), pt(0.7, 0)];
    expect(clearance(wire, [[a, b, c]])).toBeCloseTo(-0.002, 9);
    expect(clearance(wire, [[c, b, a]])).toBeCloseTo(-0.002, 9);
    expect(clearance([pt(0.3, 0), pt(0.34, 0)], [[a, b, c]])).toBeCloseTo(0.003, 9);
  });

  it('checks intermediate bends, leaving the portion behind the fret out', () => {
    const a = pt(0.2, 0.007, 0.003),
      b = pt(0.2, 0.009, 0.003),
      c = pt(0.4, 0.008, 0.003);
    expect(clearance([pt(0, 0), pt(0.6, 0)], [[a, b, c]])).toBe(Infinity);
    expect(clearance([pt(0, 0), pt(0.3, 0.008, 0.001), pt(0.6, 0)], [[a, b, c]])).toBeCloseTo(0.002, 9);
    expect(clearance([pt(0, 0.008), pt(0.18, 0.008)], [[a, b, c]])).toBe(Infinity);
    expect(clearance([pt(0, 0.008), pt(0.31, 0.008)], [[a, a, b]])).toBe(Infinity);
  });
});

describe('parallel close-ups', () => {
  it.each([0.648, 0.864])('uses the actual scale and neck transform at %f m', (scale) => {
    const instrument = new Object3D();
    const camera = new PerspectiveCamera(32, 941 / 326, 0.025, 40);
    for (const roll of [0.17, 0.29, 0.47]) {
      instrument.position.set(-2 + roll, 1.2, 1.35);
      instrument.rotation.set(-0.1, 0.32, roll);
      neckCamera(camera, instrument, scale);
      camera.updateMatrixWorld();
      for (const x of [0, 0.105, scale])
        for (const y of [-0.055, 0.055]) {
          const p = instrument.localToWorld(pt(x, y, 0.005)).project(camera);
          expect(Math.abs(p.x)).toBeLessThan(0.92);
          expect(Math.abs(p.y)).toBeLessThan(0.92);
          expect(Math.abs(p.z)).toBeLessThan(1);
        }
    }
  });
});

class Pcm {
  readonly numberOfChannels: number;
  readonly sampleRate: number;
  readonly length: number;
  readonly tracks: Float32Array[];
  constructor(options: { numberOfChannels: number; length: number; sampleRate: number }) {
    this.numberOfChannels = options.numberOfChannels;
    this.sampleRate = options.sampleRate;
    this.length = options.length;
    this.tracks = Array.from({ length: this.numberOfChannels }, () => new Float32Array(this.length));
  }
  get duration() {
    return this.length / this.sampleRate;
  }
  getChannelData(i: number) {
    return this.tracks[i];
  }
  copyToChannel(input: Float32Array, i: number) {
    this.tracks[i].set(input);
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('recording cut boundaries', () => {
  it('keeps the onset sample, mirrors mono and pads only the incomplete frame', () => {
    vi.stubGlobal('AudioBuffer', Pcm);
    const input = new AudioBuffer({ numberOfChannels: 1, length: 48000, sampleRate: 48000 });
    const mono = input.getChannelData(0);
    mono[4799] = 0.8;
    mono[4800] = 0.7;
    mono[7200] = 0.9;
    const out = cutAudio(input, 0.1, 0.15);
    expect(out.length).toBe(3200);
    for (let i = 0; i < 2; i++) {
      expect(out.getChannelData(i)[0]).toBeCloseTo(0.7);
      expect(
        out
          .getChannelData(i)
          .slice(1)
          .every((n) => n === 0),
      ).toBe(true);
    }
    expect(() => cutAudio(input, 0.3, 0.1)).toThrow();
    expect(() => cutAudio(input, 0.3, 2)).toThrow();
  });
});

describe('left-hand pose selection', () => {
  it('measures both shoulders of the profiled neck inside the playing length', () => {
    const b = neckBounds(0.648, 6, 22, false);
    expect(neckGap(pt(0.42, 0, -0.0252), b, 0.648)).toBeCloseTo(0, 8);
    expect(neckGap(pt(0.42, 0, -0.018), b, 0.648)).toBeLessThan(0);
    for (const side of [-1, 1]) {
      const edge = side * b.width(0.42);
      expect(neckGap(pt(0.42, edge, -0.008), b, 0.648)).toBeCloseTo(0, 8);
      expect(neckGap(pt(0.42, edge, -0.015), b, 0.648)).toBeGreaterThan(0);
    }
    expect(neckGap(pt(0.6481, 0, -0.025), b, 0.648)).toBe(Infinity);
    expect(neckGap(pt(0.01, 0, -0.025), b, 0.648)).toBe(Infinity);
    expect(neckBounds(0.864, 5, 28, true).start).toBeLessThan(0.2);
  });
  it('prioritizes speaking wire clearance and rejects unprojected pads', () => {
    const neutral = { palm: 0.0002, thumb: 0.0003, angle: 45, reach: 0 };
    expect(poseCost(neutral, 0.0003, 0)).toBe(0);
    const tight = poseCost({ ...neutral, palm: -0.003, angle: 63 }, 0.0001, 0);
    expect(tight).toBeGreaterThan(0);
    expect(poseCost(neutral, 0.0001, -0.00001)).toBeGreaterThan(tight);
    expect(poseCost(neutral, Infinity, 0)).toBeGreaterThan(tight);
    expect(poseCost({ ...neutral, thumb: Infinity }, 0, 0)).toBe(0);
  });
});

describe('adjacent skin during a grip change', () => {
  const knuckles = [pt(0, 0), pt(0, 0), pt(0, 0), pt(0, 0)];
  const flat: [Vector3, Vector3, Vector3] = [pt(0.01, 0), pt(0.04, 0), pt(0.01, 0.03)];
  const up: [Vector3, Vector3, Vector3] = [
    pt(0.02, 0.01, -0.004),
    pt(0.02, 0.01, 0.004),
    pt(0.02, 0.02, 0.004),
  ];
  it('counts each crossing once, in both orders, without changing earlier peak times', () => {
    const check = fingerAudit();
    expect(check.read(0, 6, [[flat], [up], [], [flat]], knuckles)).toBe(1);
    expect(check.read(1, 6.1, [[up], [flat], [], []], knuckles)).toBe(1);
    expect(check.result[0]).toMatchObject({
      fingers: [1, 2],
      sampled: 2,
      intersecting: 2,
      histogram: { 1: 2 },
      peak: { frame: 0, seconds: 6, pairs: 1 },
    });
    expect(check.result[1]).toMatchObject({ sampled: 0, peak: null });
    const free = up.map((p) => p.clone().add(pt(0, 0, 0.01))) as typeof up;
    expect(check.read(2, 6.2, [[flat], [free], [flat], [flat]], knuckles)).toBe(0);
    expect(check.result[0].histogram).toEqual({ 0: 1, 1: 2 });
  });
  it('excludes webbing, coplanar contact and a shared vertex', () => {
    const check = fingerAudit();
    const base = pt(0.02, 0.01);
    expect(check.read(1, 0, [[flat], [up], [], []], [base, ...knuckles.slice(1)])).toBe(0);
    expect(check.result[0].sampled).toBe(0);
    const vertex = [flat[1], pt(0.04, 0, 0.01), pt(0.035, 0.01, 0.01)] as typeof flat;
    expect(check.read(2, 0.5, [[flat], [flat], [vertex], []], knuckles)).toBe(0);
    expect(check.result[1]).toMatchObject({ sampled: 1, intersecting: 0, peak: null });
  });
  it('records the local maximum separately for each adjacent pair', () => {
    const check = fingerAudit();
    expect(check.read(3, 1, [[flat], [], [up], [flat]], knuckles)).toBe(1);
    expect(check.result[2].peak).toEqual({ frame: 3, seconds: 1, pairs: 1 });
    expect(check.result[0].peak).toBeNull();
    expect(check.read(4, 1.1, [[flat], [], [up], []], knuckles)).toBe(0);
  });
});

describe('output clock hand audit', () => {
  it('uses the same recording frame times as the renderer', () => {
    const times: number[] = [];
    const result = auditFrames([], 12.4, 4, 60, (seconds, paint) => {
      expect(paint).toBe(false);
      times.push(seconds);
      return { t: 2 * seconds };
    });
    expect(times).toEqual([12.4, 12.4 + 1 / 60, 12.4 + 2 / 60, 12.4 + 3 / 60]);
    expect(result).toEqual({ start: 12.4, frames: 4, fps: 60, parts: [] });
  });
  it('separates an incoming finger from a different digit crossing an open course', () => {
    expect(classifyContact(4, 4)).toBe('assigned');
    expect(classifyContact(2, -1, 2)).toBe('arrival');
    expect(classifyContact(3, -1, 2)).toBe('crossing');
    expect(classifyContact(1, -1)).toBe('crossing');
  });
});
