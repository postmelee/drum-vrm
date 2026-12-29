import { afterEach, describe, expect, it, vi } from 'vitest';
import { recordingSchedule, type RecordingTrack } from '../src/recording-playback';
import { StudioTransport } from '../src/studio-transport';

const buffer=(duration:number)=>({duration,sampleRate:48000}) as AudioBuffer;
const delay=1105/48000;
const track:RecordingTrack={
  recording:{videoId:'Abcd-123456',buffer:buffer(10+delay),delay},
  sync:{videoId:'Abcd-123456',offsetSeconds:1,tempoPercent:100,points:[
    {midi:0,video:1},{midi:4,video:5},{midi:8,video:10}
  ]},
};

afterEach(()=>vi.unstubAllGlobals());
describe('prepared recording clock',()=>{
  it('keeps a short recorded decay and skips a short empty synth tail without shifting hits',()=>{
    const source={...track,sync:{...track.sync,points:undefined,offsetSeconds:0}};
    const score={hits:[{time:8.2}]};
    for (const duration of [9.5,12.25]) {
      const take=recordingSchedule(source,duration,0,score)!;
      expect(take.position(8.2)).toBeCloseTo(8.7);
      expect(take.join).toBe(duration);
      expect(take.length).toBeCloseTo(10);
      expect(take.overlap).toBe(0);
      const resumed=recordingSchedule(source,duration,take.position(9.8),score)!;
      expect(resumed.start).toBeCloseTo(9.8+delay);
      expect(resumed.length).toBeCloseTo(.2);
    }
    const earlier={hits:[{time:5}]};
    expect(recordingSchedule(source,9,0,earlier)!.length).toBeCloseTo(8.5);
    expect(recordingSchedule(source,12.6,0,score)!.join).toBeCloseTo(10.5);
  });
  it('plays the local recording ending at native speed after an aligned last hit',()=>{
    const source:RecordingTrack={recording:{videoId:'',buffer:buffer(112),delay:0},
      sync:{videoId:'',offsetSeconds:1,tempoPercent:100,points:[{midi:0,video:1},{midi:99,video:100}]}};
    const score={hits:[{time:99}]};
    const take=recordingSchedule(source,101,0,score)!;
    expect(take.position(100)).toBeCloseTo(99.5);
    expect(take.length).toBeCloseTo(112);
    expect(take.position(111)).toBeLessThan(101);
    expect(take.position(112)).toBe(101);
    const resume=recordingSchedule(source,101,take.position(109),score)!;
    expect(resume.start).toBeCloseTo(109);
    expect(resume.length).toBeCloseTo(3);
    expect(recordingSchedule(source,101,0,{hits:[{time:93}]})!.length).toBeCloseTo(101.5);
    source.recording.buffer=buffer(130);
    expect(recordingSchedule(source,101,0,score)!.length).toBeCloseTo(101.5);
  });
  it('fits only the closing rest to the recording and inverts seeks inside it',()=>{
    const score={hits:[{time:3},{time:5}],controls:[{timeUs:6_000_000}]};
    const source={...track,sync:{...track.sync,points:undefined}};
    const take=recordingSchedule(source,11,0,score)!;
    expect(take.length).toBeCloseTo(10);
    expect(take.join).toBe(11);
    expect(take.overlap).toBe(0);
    expect(take.position(6)).toBeCloseTo(5.5);
    expect(take.position(7.25)).toBeCloseTo(6.75);
    expect(take.position(10)).toBeCloseTo(11);
    for (const elapsed of [7.3,8,9.9]) {
      const position=take.position(elapsed);
      const resumed=recordingSchedule(source,11,position,score)!;
      expect(resumed.start).toBeCloseTo(elapsed+delay);
      expect(resumed.position(0)).toBeCloseTo(position);
      expect(resumed.length).toBeCloseTo(10-elapsed);
    }
    // A later sync anchor, excessive compression, or a WAV mix prevents retiming.
    expect(recordingSchedule(track,11,0,score)!.join).toBeCloseTo(8.5);
    expect(recordingSchedule(source,14,0,score)!.join).toBeCloseTo(9.5);
    expect(recordingSchedule(source,11,0)!.join).toBeCloseTo(9.5);
  });
  it('keeps later strikes and limits the overlap to the gap after an earlier attack',()=>{
    const score={hits:[{time:7.96},{time:8},{time:9.5}]};
    const take=recordingSchedule(track,12,0,score)!;
    expect(take.join).toBeCloseTo(8.5);
    expect(take.overlap).toBeCloseTo(.03);
    expect(take.position(11.5)).toBeCloseTo(10);
    expect(recordingSchedule(track,12,8.49,score)!.overlap).toBeCloseTo(.01);
    expect(recordingSchedule(track,12,8.5,score)).toBeUndefined();
    expect(recordingSchedule(track,12,0,{hits:[{time:9.5}]})!.overlap).toBeCloseTo(.06);
  });
  it('automates separate envelopes while retaining the first uncovered attack at full gain',async()=>{
    const sources:{start: ReturnType<typeof vi.fn>}[]=[];
    const gains:{setValueAtTime: ReturnType<typeof vi.fn>;linearRampToValueAtTime: ReturnType<typeof vi.fn>}[]=[];
    vi.stubGlobal('AudioContext',class {
      currentTime=0;
      state='running';
      async resume(){}
      async close(){}
      createGain(){
        const gain={setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn()};
        gains.push(gain);
        return {gain,connect(){},disconnect(){}};
      }
      createBufferSource(){
        const source={start:vi.fn(),stop:vi.fn(),connect(){},disconnect(){}};
        sources.push(source);
        return source;
      }
    });
    const transport=new StudioTransport(buffer(12),{hits:[{time:8},{time:9.5}]});
    transport.useRecording(track);
    await transport.play();
    expect(sources[1].start).toHaveBeenCalledWith(expect.closeTo(9.96),expect.closeTo(8.44));
    expect(gains[0].linearRampToValueAtTime).not.toHaveBeenCalled();
    expect(gains[1].setValueAtTime).toHaveBeenCalledWith(1,expect.closeTo(9.96));
    expect(gains[1].linearRampToValueAtTime).toHaveBeenCalledWith(0,10.02);
    expect(gains[2].setValueAtTime).toHaveBeenCalledWith(0,expect.closeTo(9.96));
    expect(gains[2].linearRampToValueAtTime).toHaveBeenCalledWith(1,10.02);
    transport.dispose();
  });
  it('keeps the intro, follows the anchor curve, then advances the remaining score at native tempo',()=>{
    const take=recordingSchedule(track,12,0)!;
    expect(take.start).toBeCloseTo(delay);
    expect(take.length).toBeCloseTo(10);
    expect(take.position(0)).toBe(0);
    expect(take.position(5)).toBeCloseTo(4.5);
    expect(take.position(7.5)).toBeCloseTo(6.5);
    expect(take.position(10)).toBeCloseTo(8.5);
    expect(take.position(11)).toBeCloseTo(9.5);
    expect(take.position(20)).toBe(12);
  });
  it('inverts seeks and trims a longer recording to the output',()=>{
    const take=recordingSchedule(track,7.5,6.5)!;
    expect(take.start).toBeCloseTo(7.5+delay);
    expect(take.length).toBeCloseTo(1.25);
    expect(take.position(0)).toBeCloseTo(6.5);
    expect(take.position(1.25)).toBe(7.5);
    expect(recordingSchedule(track,12,8.5)).toBeUndefined();
  });
  it('does not rewind when output timestamps arrive late, but permits a backward seek',async()=>{
    const context={
      state:'running',currentTime:0,outputLatency:.1,resume:async()=>{},close:async()=>{},
      getOutputTimestamp:()=>({contextTime:0,performanceTime:0}),
      createGain:()=>({gain:{},connect(){},disconnect(){}}),
      createBufferSource:()=>({start(){},stop(){},connect(){},disconnect(){}}),
    };
    vi.stubGlobal('AudioContext',class {constructor(){return context;}});
    const transport=new StudioTransport(buffer(12));
    transport.useRecording(track);
    await transport.play(3);
    context.currentTime=.22;
    expect(transport.currentTime).toBeCloseTo(3.1);
    context.getOutputTimestamp=()=>({contextTime:.05,performanceTime:performance.now()});
    expect(transport.currentTime).toBeCloseTo(3.1);
    transport.seek(1);
    await Promise.resolve();
    expect(transport.currentTime).toBeCloseTo(1);
    transport.dispose();
  });
  it('schedules both sources without a timer and cancels both on pause and seek',async()=>{
    const nodes:AudioBufferSourceNode[]=[];
    const context={
      state:'running',currentTime:0,resume:async()=>{},close:async()=>{},
      createGain:()=>({gain:{},connect(){},disconnect(){}}),
      createBufferSource:()=>{
        const node={start:vi.fn(),stop:vi.fn(),connect(){},disconnect(){}} as unknown as AudioBufferSourceNode;
        nodes.push(node);
        return node;
      },
    };
    vi.stubGlobal('AudioContext',class {constructor(){return context;}});
    const drums=buffer(12), transport=new StudioTransport(drums);
    transport.useRecording(track);
    await transport.play();
    const [song,tail]=nodes;
    expect(song.buffer).toBe(track.recording.buffer);
    expect(tail.buffer).toBe(drums);
    expect(song.start).toHaveBeenCalledWith(.02,delay,10);
    expect(tail.start).toHaveBeenCalledWith(10.02,8.5);
    expect(transport.buffer).toBe(drums);
    context.currentTime=7.52;
    expect(transport.pause()).toBeCloseTo(6.5);
    expect(song.stop).toHaveBeenCalledOnce();
    expect(tail.stop).toHaveBeenCalledOnce();
    await transport.play();
    expect(nodes[2].start).toHaveBeenCalledWith(expect.closeTo(7.54,8),7.5+delay,2.5);
    context.currentTime=11.04;
    expect(transport.currentTime).toBeCloseTo(9.5);
    transport.seek(11);
    await Promise.resolve();
    expect(nodes[3].stop).toHaveBeenCalledOnce();
    expect(nodes[4].buffer).toBe(drums);
    nodes[4].onended?.(new Event('ended'));
    expect(transport.playing).toBe(false);
    expect(transport.currentTime).toBe(12);
    transport.dispose();
  });
});

it('preserves a matching linked recording through a longer final rest and resumes inside it',()=>{
  const source:RecordingTrack={recording:{videoId:'Abcd-123456',buffer:buffer(101),delay:0},
    sync:{videoId:'Abcd-123456',offsetSeconds:2,tempoPercent:100,points:[
      {midi:0,video:2},{midi:10,video:12},{midi:88,video:90},
    ]}};
  const score={hits:[{time:88}],controls:[{timeUs:88_250_000}]};
  const take=recordingSchedule(source,90,0,score)!;
  expect(take.position(90)).toBeCloseTo(88.5);
  expect(take.position(90.5)).toBeCloseTo(89);
  expect(take.position(95.75)).toBeCloseTo(89.5);
  expect(take.length).toBe(101);
  const resumed=recordingSchedule(source,90,89.5,score)!;
  expect(resumed.start).toBeCloseTo(95.75);
  expect(resumed.length).toBeCloseTo(5.25);
  expect(resumed.position(resumed.length)).toBe(90);
  expect(recordingSchedule(source,90,0,{hits:[{time:86}]})!.length).toBeCloseTo(91.5);
  expect(recordingSchedule(source,90,0)!.length).toBeCloseTo(91.5);
  source.sync.points=[{midi:0,video:2},{midi:88,video:90}];
  expect(recordingSchedule(source,90,0,score)!.length).toBeCloseTo(91.5);
});
