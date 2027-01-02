import { afterEach, expect, it, vi } from 'vitest';
import { installShutter } from '../scripts/band-shutter.mjs';

afterEach(() => vi.unstubAllGlobals());

// Record the pose occupying each texture slot whenever five inputs are
// combined. Pixel and framebuffer checks run separately in real WebGL 2.
function camera(lens = 'dancer', cut = Infinity) {
  let unit = 0;
  const slots: number[] = [],
    params = new Map<string, number>(),
    sampled: number[] = [],
    requested: number[] = [];
  const record: Record<string, unknown> = {
    TEXTURE0: 0,
    NO_ERROR: 0,
    FRAMEBUFFER_COMPLETE: 1,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    isContextLost: () => false,
    getError: () => 0,
    checkFramebufferStatus: () => 1,
    getUniformLocation: (_: unknown, key: string) => key,
    activeTexture: (slot: number) => {
      unit = slot;
    },
    texSubImage2D: (...args: unknown[]) => {
      slots[unit] = (args.at(-1) as { time: number }).time;
    },
    uniform1i: (slot: string, n: number) => params.set(slot, n),
    drawArrays: () => {
      for (const key of 'abcde') sampled.push(slots[params.get(key)!]);
    },
  };
  const gl = new Proxy(record, { get: (obj, key: string) => obj[key] ?? (() => {}) });
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return gl;
      }
    },
  );
  const canvas = { time: -1 };
  const stage = {
    canvas,
    audience: { contact: { dancers: [{ time: 5, start: 4, end: 6 }] } },
    render: (time: number) => {
      canvas.time = time;
      requested.push(time);
      return { shot: time >= cut ? 1 : 0, lens };
    },
  };
  const band = { stage, expose: (_t: number) => {}, shutterCounts: {} };
  vi.stubGlobal('window', { band });
  installShutter({ start: 0, end: 8, width: 64, height: 36, fps: 60 });
  return {
    requested,
    band,
    at: (t: number) => {
      sampled.length = requested.length = 0;
      band.expose(t);
      return sampled.slice().sort((a, b) => a - b);
    },
  };
}
it('samples a centred half-frame shutter at every detail level, including after a reverse seek', () => {
  const { at, band } = camera();
  for (const [t, count] of [
    [5, 45],
    [5.73, 15],
    [6.5, 5],
    [4.23, 15],
    [5, 45],
  ]) {
    const poses = at(t);
    expect(poses).toHaveLength(count);
    for (let i = 0; i < count; i++) expect(poses[i]).toBeCloseTo(t + (i - (count - 1) / 2) / (120 * count), 10);
  }
  expect(band.shutterCounts).toEqual({ 5: 1, 15: 2, 45: 2 });
  expect(camera('pit').at(5)).toHaveLength(5);
});
it('preserves the centre texture for a cut even in a later accumulation pass', () => {
  const { at, requested } = camera('dancer', 5);
  const next = at(5);
  expect(next.filter(t => t === 5)).toHaveLength(23);
  expect(Math.min(...next)).toBe(5);
  const before = at(4.99999);
  expect(Math.max(...before)).toBe(4.99999);
  expect(at(0).filter(t => t === 0)).toHaveLength(3);
  expect(Math.min(...requested)).toBe(0);
  expect(Math.max(...at(7.99999))).toBe(7.99999);
  expect(Math.max(...requested)).toBeLessThan(8);
});
