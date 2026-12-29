import { afterEach, expect, it, vi } from 'vitest';
import { bindTrack, StudioStage } from '../src/studio-stage';
import { FPS, frameTiming, outputAtSong, songAtOutput } from '../src/studio-time';
import { StudioTransport } from '../src/studio-transport';

afterEach(() => vi.unstubAllGlobals());

it('offers one manual start when a new tab leaves autoplay suspended',async()=>{
  vi.useFakeTimers();
  const start=vi.fn();
  let allow!:()=>void;
  const context={
    state:'suspended',currentTime:0,close:async()=>{},
    resume:()=>context.state==='running' ? Promise.resolve() : new Promise<void>(resolve=>{allow=resolve;}),
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({start,stop(){},connect(){},disconnect(){}}),
  };
  vi.stubGlobal('AudioContext',class { constructor(){return context;} });
  const player=new StudioTransport({duration:12,sampleRate:48000} as AudioBuffer);
  try {
    const blocked=vi.fn();
    const attempt=player.play(undefined,blocked);
    await vi.advanceTimersByTimeAsync(800);
    await attempt;
    expect(blocked).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
    context.state='running';
    allow();
    await player.play();
    expect(start).toHaveBeenCalledOnce();
    expect(player.playing).toBe(true);
  } finally { player.dispose(); vi.useRealTimers(); }
});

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

it('anchors autoplay after a paint and a running audio clock, and cancels a stale start',async()=>{
  vi.useFakeTimers();
  const start=vi.fn();
  const context={
    state:'running',currentTime:0,close:async()=>{},resume:async()=>{},
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({start,stop(){},connect(){},disconnect(){}}),
  };
  vi.stubGlobal('AudioContext',class { constructor(){return context;} });
  vi.stubGlobal('document',{hidden:false});
  vi.stubGlobal('requestAnimationFrame',(cb:()=>void)=>setTimeout(cb,16));
  vi.stubGlobal('cancelAnimationFrame',clearTimeout);
  const player=new StudioTransport({duration:390,sampleRate:48000} as AudioBuffer);
  try {
    const stale=player.play(0,vi.fn());
    await vi.advanceTimersByTimeAsync(48);
    expect(start).not.toHaveBeenCalled();
    player.pause();
    context.currentTime=.25;
    await vi.advanceTimersByTimeAsync(16);
    await stale;
    expect(start).not.toHaveBeenCalled();
    const fresh=player.play(2,vi.fn());
    await vi.advanceTimersByTimeAsync(16);
    context.currentTime=.5;
    await vi.advanceTimersByTimeAsync(16);
    await fresh;
    expect(start).toHaveBeenCalledExactlyOnceWith(.52,2);
  } finally {player.dispose();vi.useRealTimers();}
});

it('uses only verified silent synth samples for a primed device and keeps audible time',async()=>{
  const start=vi.fn();
  const context={
    state:'running',currentTime:2,close:async()=>{},resume:async()=>{},
    getOutputTimestamp:()=>({contextTime:context.currentTime-0.18,performanceTime:performance.now()}),
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({start,stop(){},connect(){},disconnect(){}}),
  } as unknown as AudioContext;
  const buffer={duration:390,sampleRate:48000,numberOfChannels:2,
    copyFromChannel:vi.fn((samples:Float32Array)=>samples.fill(0))} as unknown as AudioBuffer;
  const player=new StudioTransport(buffer,{hits:[{time:0}]},context);
  try {
    await player.play(0,vi.fn());
    const [when,from] = start.mock.calls[0];
    expect(when).toBeCloseTo(2.02);
    expect(from).toBeCloseTo(.2,3);
    expect((buffer.copyFromChannel as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2);
    Object.assign(context,{currentTime:2.5});
    expect(player.currentTime).toBeCloseTo(.5,3);
    expect(when+.5-from).toBeCloseTo(context.getOutputTimestamp().contextTime!,3);
    await player.play(1,vi.fn());
    expect(start).toHaveBeenLastCalledWith(2.52,1);
    await player.play(0);
    expect(start).toHaveBeenLastCalledWith(2.52,0);
    player.pause();
    await player.setLoop(true,{start:0,end:1});
    await player.play(0,vi.fn());
    expect(start).toHaveBeenLastCalledWith(2.52,0);
  } finally {player.dispose();}
});

it('keeps the full lead for a signal on either channel, missing timestamps, long queues and WAV',async()=>{
  let signal=true, lag=.17;
  const start=vi.fn();
  const context={
    state:'running',currentTime:2,close:async()=>{},resume:async()=>{},
    getOutputTimestamp:()=>({contextTime:lag ? 2-lag : 0,performanceTime:performance.now()}),
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({start,stop(){},connect(){},disconnect(){}}),
  } as unknown as AudioContext;
  const buffer={duration:12,sampleRate:48000,numberOfChannels:2,
    copyFromChannel(samples:Float32Array,ch:number){ if(ch && signal)samples[0]=1e-15; }} as unknown as AudioBuffer;
  for(const score of [{hits:[]},undefined]){
    const player=new StudioTransport(buffer,score,context);
    try {
      for(lag of [.17,0,.51]){
        await player.play(0,vi.fn());
        expect(start).toHaveBeenLastCalledWith(2.02,0);
      }
    } finally {player.dispose();}
    signal=false;
  }
});

it('waits for queued synth audio to drain and a superseded end cannot stop a new source',async()=>{
  vi.useFakeTimers();
  // Zero is the device-startup sentinel, not a live output timestamp.
  await vi.advanceTimersByTimeAsync(1000);
  const nodes:AudioBufferSourceNode[]=[];
  const context={
    state:'running',currentTime:2,close:async()=>{},resume:async()=>{},
    getOutputTimestamp:()=>({contextTime:context.currentTime-.17,performanceTime:performance.now()}),
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>{
      const source={start(){},stop(){},connect(){},disconnect(){}} as unknown as AudioBufferSourceNode;
      nodes.push(source);
      return source;
    },
  } as unknown as AudioContext;
  const buffer={duration:6,sampleRate:48000,numberOfChannels:1,copyFromChannel(){}} as unknown as AudioBuffer;
  const player=new StudioTransport(buffer,{hits:[]},context);
  try {
    await player.play(0,vi.fn());
    Object.assign(context,{currentTime:7.83});
    nodes[0].onended?.(new Event('ended'));
    expect(player.playing).toBe(true);
    expect(player.currentTime).toBeCloseTo(5.83,3);
    await player.play(1);
    await vi.advanceTimersByTimeAsync(300);
    expect(player.playing).toBe(true);
    await player.play(0,vi.fn());
    Object.assign(context,{currentTime:13.66});
    nodes[2].onended?.(new Event('ended'));
    expect(player.playing).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(player.playing).toBe(false);
    expect(player.currentTime).toBe(6);
  } finally {player.dispose();vi.useRealTimers();}
});

it('uses the playback device queue on manual starts without shifting a seek', async () => {
  const start=vi.fn(), options=vi.fn();
  const context={
    state:'running',currentTime:5,baseLatency:.042,resume:async()=>{},close:async()=>{},
    getOutputTimestamp:()=>({contextTime:context.currentTime-.084,performanceTime:performance.now()}),
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({start,stop(){},connect(){},disconnect(){}}),
  };
  vi.stubGlobal('AudioContext',class {constructor(config:AudioContextOptions){options(config);return context;}});
  const player=new StudioTransport({duration:300,sampleRate:48000} as AudioBuffer);
  try {
    await player.play(20);
    expect(options).toHaveBeenCalledWith({sampleRate:48000,latencyHint:'playback'});
    expect(start).toHaveBeenCalledWith(5.042,20);
    expect(player.currentTime).toBe(20);
    context.currentTime+=.226;
    expect(player.currentTime).toBeCloseTo(20.1,3);
  } finally {player.dispose();}
});

it('drains the last device block after a manual start at a nonzero offset',async()=>{
  vi.useFakeTimers();
  const node={start(){},stop(){},connect(){},disconnect(){}} as unknown as AudioBufferSourceNode;
  const context={
    state:'running',currentTime:1,baseLatency:.04,outputLatency:.06,resume:async()=>{},close:async()=>{},
    getOutputTimestamp:()=>({contextTime:context.currentTime-.065,performanceTime:performance.now()}),
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>node,
  };
  const player=new StudioTransport({duration:10,sampleRate:48000} as AudioBuffer,undefined,context as unknown as AudioContext);
  try {
    await vi.advanceTimersByTimeAsync(1000);
    await player.play(7);
    context.currentTime=4.04;
    node.onended?.(new Event('ended'));
    expect(player.playing).toBe(true);
    expect(player.currentTime).toBeCloseTo(9.935,3);
    await vi.advanceTimersByTimeAsync(70);
    expect(player.playing).toBe(false);
    expect(player.currentTime).toBe(10);
  } finally {player.dispose();vi.useRealTimers();}
});
