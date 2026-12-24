import { afterEach, describe, expect, it, vi } from 'vitest';
import { reviewClip, StrokePlayback } from '../src/stroke-playback';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('temporary stroke audition',()=>{
  it('keeps the loop within both ends of the reference',()=>{
    const buffer={duration:10} as AudioBuffer;
    expect(reviewClip(0,.1,buffer).start).toBe(-.1);
    const tail=reviewClip(4,9.9,buffer);
    expect(tail.anchor+tail.start+tail.length).toBeCloseTo(10);
    expect(reviewClip(2,NaN,buffer).audio).toBeUndefined();
  });
  it('runs two silent passes on the same clock, then returns to the strike',async()=>{
    let now=0;
    vi.spyOn(performance,'now').mockImplementation(()=>now);
    const player=new StrokePlayback(vi.fn(),vi.fn());
    const clip=reviewClip(2,NaN);
    await player.play(clip);
    now=2000;
    expect(player.position()).toBeCloseTo(0);
    expect(player.playing).toBe(true);
    now=2730;
    expect(player.position()).toBe(0);
    expect(player.playing).toBe(false);
  });
  it('pauses, continues and releases repeat at the current pass boundary',async()=>{
    let now=0;
    vi.spyOn(performance,'now').mockImplementation(()=>now);
    const player=new StrokePlayback(vi.fn(),vi.fn());
    const clip=reviewClip(2,NaN);
    player.toggleRepeat();
    expect(player.playing).toBe(false);
    await player.play(clip);
    now=4400;
    player.pause();
    const held=player.position();
    now+=3000;
    expect(player.position()).toBe(held);
    await player.play(clip);
    player.setRate(1);
    expect(player.position()).toBeCloseTo(held);
    player.toggleRepeat();
    now+=250;
    expect(player.position()).toBeCloseTo(held+.25);
    now+=340;
    expect(player.position()).toBe(0);
    expect(player.playing).toBe(false);
  });
  it('schedules the audio cutoff even without display frames, and discards stale playback',async()=>{
    const sources:{start:ReturnType<typeof vi.fn>;stop:ReturnType<typeof vi.fn>}[]=[];
    vi.stubGlobal('AudioContext',class{
      currentTime=1;
      async resume(){}
      createGain(){return {gain:{value:0},connect:vi.fn()};}
      createBufferSource(){
        const node={playbackRate:{value:1},connect:vi.fn(),disconnect:vi.fn(),start:vi.fn(),stop:vi.fn()};
        sources.push(node);
        return node;
      }
    });
    const clip=reviewClip(1,2,{duration:8} as AudioBuffer);
    const player=new StrokePlayback(vi.fn(),vi.fn());
    const pending=player.play(clip);
    player.reset();
    await pending;
    expect(sources).toHaveLength(0);
    await player.play(clip);
    expect(sources[0].start.mock.calls[0][1]).toBeCloseTo(1.68);
    expect(sources[0].stop.mock.calls[0][0]).toBeCloseTo(1.015+2*.68/.5);
    player.reset();
    expect(player.playing).toBe(false);
  });
});
