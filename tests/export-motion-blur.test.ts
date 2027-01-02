import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportVideo, type ExportOptions } from '../src/export';
import { StudioStage } from '../src/studio-stage';
import { frameTiming, PRE_ROLL } from '../src/studio-time';

// One moving pixel lets us inspect the exact frames passed to the codec.
const frames: { pixel: number; timestamp: number; duration: number }[] = [];
vi.mock('mediabunny', async importOriginal => ({
  ...await importOriginal<typeof import('mediabunny')>(),
  Output: class {
    state = 'pending';
    target = { buffer: new ArrayBuffer(1) };
    addVideoTrack() {}
    async start() {}
    async finalize() { this.state = 'finalized'; }
    async cancel() { this.state = 'canceled'; }
  },
  CanvasSource: class {
    constructor(readonly canvas: { pixel: number }, readonly config: { onEncodedPacket(): void }) {}
    async add(timestamp: number, duration: number) {
      frames.push({ pixel: this.canvas.pixel, timestamp, duration });
      this.config.onEncodedPacket();
    }
    close() {}
  },
}));

function fixture() {
  const canvas = { width: 1280, height: 720, pixel: 0 };
  const output = { ...canvas, getContext: () => context };
  const context = {
    globalAlpha: 1,
    drawImage(source: typeof canvas) {
      output.pixel += (source.pixel - output.pixel) * this.globalAlpha;
    },
  };
  const createElement = vi.fn(() => output);
  vi.stubGlobal('document', { createElement });
  const times: number[] = [];
  const options: ExportOptions = {
    canvas: canvas as unknown as HTMLCanvasElement,
    plan: { duration: .25 },
    audio: { numberOfChannels: 2, sampleRate: 48000, length: 48000 } as AudioBuffer,
    profile: { id: 'vp9', label: 'VP9', extension: 'webm', mime: 'video/webm', videoCodec: 'vp9', audioCodec: null },
    async renderFrame(time) {
      await Promise.resolve();
      times.push(time);
      canvas.pixel = time === 0 ? 1 : 0;
    },
  };
  return { options, times, createElement, output };
}

afterEach(() => { vi.unstubAllGlobals(); frames.length = 0; });

describe('export shutter', () => {
  it('keeps the default single draw and original canvas', async () => {
    const { options, times, createElement } = fixture();
    await exportVideo(options);
    expect(times).toEqual(Array.from({ length: 30 }, (_, i) => frameTiming(i).songTime));
    expect(frames[15].pixel).toBe(1);
    expect(createElement).not.toHaveBeenCalled();
  });

  it('keeps a trimmed recording at zero and preserves the partial last frame', async () => {
    const { options, times } = fixture();
    const result = await exportVideo({
      ...options, plan: { duration: .987 }, clock:'recording',
    });
    expect(result).toMatchObject({ frames:30, duration:1 });
    expect(times).toEqual(Array.from({ length:30 }, (_,i) => i / 30));
    expect(frames[0]).toEqual({ pixel:1, timestamp:0, duration:1/30 });
    expect(frames.at(-1)?.timestamp).toBe(29/30);
  });

  it('samples around each exact pose, keeps its contour and starts a fresh exposure every frame', async () => {
    const { options, times, createElement, output } = fixture();
    const result = await exportVideo({ ...options, motionBlur: true });
    expect(result).toMatchObject({ frames: 30, duration: 1 });
    expect(times).toHaveLength(150);
    expect(Math.min(...times)).toBe(-PRE_ROLL);
    expect(times.slice(75, 80)).toEqual([-3 / 960, -1 / 960, 1 / 960, 3 / 960, 0]);
    expect(frames).toHaveLength(30);
    frames.forEach((frame, i) => {
      const { songTime, timestamp, duration } = frameTiming(i);
      expect(times[i * 5 + 4]).toBe(songTime);
      expect(frame).toEqual({ timestamp, duration, pixel: i === 15 ? .4 : 0 });
    });
    expect(createElement).toHaveBeenCalledOnce();
    expect(output.width).toBe(0);
  });

  it('pairs only adjacent shutter draws and refreshes depth on every exact center', async () => {
    const { options } = fixture();
    const samples: number[] = [], reuse: boolean[] = [];
    const stage = new StudioStage([time => samples.push(time)], shared => reuse.push(!!shared));
    await exportVideo({ ...options, motionBlur: true, renderFrame: stage.renderAt });
    expect(reuse).toHaveLength(150);
    for (let i = 0; i < 30; i++) {
      const start = i * 5;
      expect(reuse.slice(start, start + 5)).toEqual([false, true, false, true, false]);
      for (const j of [start + 1, start + 3]) {
        expect(samples[j] - samples[j - 1]).toBeLessThanOrEqual(1 / 480 + 1e-12);
      }
      expect(samples[start + 4]).toBe(frameTiming(i).songTime);
    }
    stage.renderAt(1.5);
    expect(reuse.at(-1)).toBe(false);
  });

  it('starts fresh if canceled after a paired sample and immediately retried', async () => {
    const { options, output } = fixture();
    const controller = new AbortController();
    const draws: boolean[] = [];
    const renderFrame: ExportOptions['renderFrame'] = (_time, shared) => {
      draws.push(!!shared);
      if (draws.length === 2) controller.abort();
    };
    await expect(exportVideo({ ...options, motionBlur: true, renderFrame, signal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(output.width).toBe(0);
    expect(frames).toHaveLength(0);
    await exportVideo({ ...options, motionBlur: true, renderFrame });
    expect(draws.slice(0, 7)).toEqual([false, true, false, true, false, true, false]);
  });

  it('discards and releases an interrupted exposure before encoding', async () => {
    const { options, output } = fixture();
    const controller = new AbortController();
    const renderFrame = vi.fn(() => controller.abort());
    await expect(exportVideo({ ...options, renderFrame, motionBlur: true, signal: controller.signal }))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(renderFrame).toHaveBeenCalledOnce();
    expect(frames).toHaveLength(0);
    expect(output.width).toBe(0);
  });
});
