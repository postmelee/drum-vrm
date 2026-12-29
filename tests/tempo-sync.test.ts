import { expect, it } from 'vitest';
import { tempoDuration, tempoFrames, refineTempo, tempoTime, validTempo } from '../src/tempo-sync';
import type { SyncPoints } from '../src/two-point-sync';
import type { Strike } from '../src/recording-sync';

const seed:SyncPoints=[{midi:0,video:1},{midi:24,video:25}];
it('tracks a tempo change through simultaneous notes, a missing strike and a competing onset',()=>{
  const peaks=new Float32Array(5400);
  const strikes:Strike[]=[];
  const expected=(t:number)=>1+t+.025*Math.min(t,24-t);
  for(let i=0;i<=60;i++){
    const time=i*.4;
    strikes.push({time,instrument:'kick'},{time,instrument:'hihat'});
    if(i!==22)peaks[Math.round(expected(time)*200)+1]=1;
  }
  peaks[Math.round(expected(12)*200)+25]=.9;
  const original=structuredClone(strikes);
  const curve=refineTempo(strikes,{peaks,low:peaks,mid:peaks,high:peaks},seed,25)!;
  expect(validTempo(curve,25)).toBe(true);
  expect(curve.length).toBe(61);
  expect(strikes).toEqual(original);
  for(const {midi,video} of curve)expect(Math.abs(video-expected(midi))).toBeLessThan(.03);
  for(const t of [24,0,12,1,5.425,22.8,8.8,25]){
    const recorded=tempoTime(t,curve,'midi');
    expect(tempoTime(recorded,curve,'video')).toBeCloseTo(t,9);
  }
});
it('leaves silence, short scores and invalid maps unapplied',()=>{
  const peaks=new Float32Array(5400);
  const notes:Strike[]=Array.from({length:49},(_,i)=>({time:i/2,instrument:'snare'}));
  for(const hits of [notes,notes.slice(0,8)])expect(refineTempo(hits,{peaks,low:peaks,mid:peaks,high:peaks},seed,25)).toBeUndefined();
  for(const p of [undefined,[],[seed[0]],seed.slice().reverse(),[seed[0],{midi:1,video:1.1}],seed.concat({midi:25,video:NaN})])
    expect(validTempo(p,26)).toBe(false);
  expect(validTempo(seed,25,24)).toBe(false);
  expect(tempoTime(0,seed,'video')).toBe(-.5);
  expect(tempoTime(5,undefined,'video')).toBe(5);
});

it('uses the same warp for export, shorter recordings and shutter cuts',()=>{
  const curve:SyncPoints=[{midi:0,video:.1},{midi:5,video:4.1}];
  const samples:number[]=[];
  const {renderFrame,shutterTime}=tempoFrames(curve,t=>samples.push(t),(a,b)=>a<2&&b>=2?a:b);
  renderFrame(1.7);
  expect(samples[0]).toBeCloseTo(2);
  expect(shutterTime(1.699,1.701)).toBe(1.699);
  expect(shutterTime(1.702,1.703)).toBe(1.703);
  expect(tempoDuration(6,curve)).toBeCloseTo(5.1);
});

it('waits for exact worker poses in the WAV timebase, including reused shutter depth',async()=>{
  const curve:SyncPoints=[{midi:0,video:.1},{midi:5,video:4.1}];
  const complete: Array<[number,boolean|undefined]> = [];
  const {renderFrame}=tempoFrames(curve,async (time,reuse)=>{
    await Promise.resolve();
    complete.push([time,reuse]);
  },(_,sample)=>sample);
  const frame=renderFrame(1.7,true);
  expect(frame).toBeInstanceOf(Promise);
  expect(complete).toHaveLength(0);
  await frame;
  expect(complete[0][0]).toBeCloseTo(2);
  expect(complete[0][1]).toBe(true);
});
