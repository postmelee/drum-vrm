import { afterEach, expect, it, vi } from 'vitest';
import { bindTrack, StudioStage } from '../src/studio-stage';
import { FPS, frameTiming, outputAtSong, songAtOutput } from '../src/studio-time';
import { StudioTransport } from '../src/studio-transport';

afterEach(() => vi.unstubAllGlobals());

it('samples independent tracks at one absolute time before drawing in any seek order', () => {
  let pose = 0, shot = '', engine = (t: number) => t * 2;
  const draw = vi.fn(() => [pose, shot]);
  const stage = new StudioStage([
    bindTrack(t => engine(t), value => { pose = value; }),
    bindTrack(t => t < 1 ? 'wide' : 'close', value => { shot = value; }),
    bindTrack(() => undefined, () => { throw Error('idle track'); }),
  ], draw);
  const frames = [0, 15, 44, 45, 1266, 6115];
  const preview = frames.map(i => {
    stage.applyAt(songAtOutput(i / FPS));
    return [pose, shot];
  });
  expect(draw).not.toHaveBeenCalled();
  expect(preview[0]).toEqual([-1, 'wide']);
  expect(preview[3]).toEqual([2, 'close']);
  const render = stage.renderAt;
  for (const i of [5, 2, 4, 0, 1, 3, 2]) {
    const frame = frameTiming(frames[i]);
    expect(outputAtSong(frame.songTime)).toBeCloseTo(frame.timestamp, 12);
    render(frame.songTime);
    expect(draw).toHaveLastReturnedWith(preview[i]);
  }
  engine = () => 99; // Reopening a project replaces the engine.
  render(0);
  expect(draw).toHaveLastReturnedWith([99, 'wide']);
});

it('wraps Web Audio and the stage together, including pauses and long gaps between draws', async () => {
  const sources: AudioBufferSourceNode[] = [];
  const context = {
    currentTime: 0, state: 'running', destination: {},
    resume: async () => {}, close: async () => {},
    createGain: () => ({ gain: {}, connect() {}, disconnect() {} }),
    createBufferSource: () => {
      const source = { start: vi.fn(), stop() {}, connect() {}, disconnect() {} } as unknown as AudioBufferSourceNode;
      sources.push(source);
      return source;
    },
  };
  vi.stubGlobal('AudioContext', class { constructor() { return context; } });
  const transport = new StudioTransport({duration: 12, sampleRate: 48000} as AudioBuffer);
  await transport.setLoop(true, {start: 2, end: 3});
  await transport.play();
  expect(sources[0]).toMatchObject({ loop: true, loopStart: 2, loopEnd: 3 });
  expect(sources[0].start).toHaveBeenCalledWith(.02, 2);
  context.currentTime = 16.27;
  expect(transport.currentTime).toBeCloseTo(2.25);
  await transport.setLoop(false);
  expect(sources[1].loop).toBeFalsy();
  expect(transport.currentTime).toBeCloseTo(2.25);
  context.currentTime += 1.52;
  expect(transport.pause()).toBeCloseTo(3.75);
  await transport.setLoop(true);
  expect(transport.loopRange).toEqual({start: 2, end: 3});
  transport.seek(8);
  expect(transport.currentTime).toBe(8);
  await transport.play();
  expect(transport.currentTime).toBe(2);
  for (const [start, end] of [[1, 1], [-1, 2], [0, 13], [1, NaN], [0, .001]]) {
    await expect(transport.setLoop(true, { start, end })).rejects.toThrow(RangeError);
  }
  expect(transport.loopRange).toEqual({start: 2, end: 3});
  expect(transport.playing).toBe(true);
  transport.dispose();
});
