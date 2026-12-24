import { beforeAll, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { initSync, inspect_midi, plan_midi } from '../src/wasm/drum_engine';
import { automaticImportSelection } from '../src/automatic-mapping';
import type { PerformancePlan } from '../src/types';
import { unpackComparison } from '../src/comparison-audio';
import { adtofEvents, compareDrums, playableAdtof } from '../src/adtof';
import { attackPlanes, estimateDrums } from '../src/drum-estimate';

beforeAll(()=>initSync({module:readFileSync(new URL('../src/wasm/drum_engine_bg.wasm',import.meta.url))}));

it('keeps simultaneous attacks, suppresses near doubles per instrument and handles the last partial frame',()=>{
  const values=new Float32Array(1200*5);
  values[50*5]=.95;
  values[50*5+1]=.9;
  values[52*5]=.88;
  values[53*5+2]=.94;
  values[1199*5+3]=.91;
  expect(adtofEvents(values,2401).map(e=>[e.tick,e.note])).toEqual([[100,36],[100,38],[106,47]]);
  expect(adtofEvents(new Float32Array(6000).fill(.8),2400)).toEqual([]);
});

it('rejects invalid, misaligned or incomplete analysis',()=>{
  for (const value of [NaN,Infinity,-1,1.2]) {
    const data=new Float32Array(6000);
    data[123]=value;
    expect(()=>adtofEvents(data,2400)).toThrow();
  }
  expect(()=>adtofEvents(new Float32Array(6010),2400)).toThrow();
  expect(()=>adtofEvents(new Float32Array(6001),2400)).toThrow();
  expect(()=>compareDrums(new ArrayBuffer(16))).toThrow();
});

it('preserves the current MIDI exactly and plays five classes on the original clock across a 24 s boundary',()=>{
  const ticks=5200;
  const payload=new ArrayBuffer(4+4*(4*ticks+5*ticks/2));
  new DataView(payload).setUint32(0,ticks*4,true);
  const bands=new Float32Array(payload,4,4*ticks);
  for (let n=100;n<ticks-10;n+=100) bands[n]=bands[n+ticks]=1;
  const predictions=new Float32Array(payload,4+bands.byteLength);
  for (let i=0;i<5;i++) predictions[(2398+i)*5+i]=.9;
  const {baseline,adtof}=compareDrums(payload);
  expect(baseline.midi).toEqual(estimateDrums(attackPlanes(bands)));
  expect(adtof.counts).toEqual([5,1,1,1,1,1]);
  const selection=automaticImportSelection(JSON.parse(inspect_midi(adtof.midi)));
  const plan=JSON.parse(plan_midi(adtof.midi,JSON.stringify(selection)));
  expect(plan.hits.map((hit:{time:number;instrument:string})=>[hit.time,hit.instrument])).toEqual([
    [23.98,'kick'],[23.99,'snare'],[24,'tomMid'],[24.01,'hihat'],[24.02,'crash'],
  ]);
});

function syntheticComparison() {
  const ticks=5200,featureBytes=4+4*(ticks*4+ticks/2*5);
  const payload=new ArrayBuffer(featureBytes+26*44100*4);
  new DataView(payload).setUint32(0,ticks*4,true);
  const bands=new Float32Array(payload,4,4*ticks);
  for (let n=100;n<ticks-10;n+=100) bands[n]=bands[n+ticks]=1;
  const values=new Float32Array(payload,4+bands.byteLength,ticks/2*5);
  values.set([.81,.76,.61,.8,0],100*5);
  values.set([0,.9,0,0,.85],200*5);
  values[201*5+3]=.55;
  values.set([0,.87,.601,0,.600],300*5);
  values.set([0,.82,0,.65,0],400*5);
  values[405*5+4]=.71;
  return {payload,featureBytes,values};
}

it('resolves only hand overloads, keeps kick and raw detections and ranks before rounding velocity',()=>{
  const {payload,featureBytes}=syntheticComparison();
  const {adtof,playable,changes}=compareDrums(payload.slice(0,featureBytes));
  expect(changes).toEqual([
    {tick:200,note:42,action:'pedal'},
    {tick:402,note:42,action:'pedal'},
    {tick:600,note:49,action:'exclude'},
  ]);
  const hits=(midi:Uint8Array)=>{
    const selection=automaticImportSelection(JSON.parse(inspect_midi(midi)));
    return (JSON.parse(plan_midi(midi,JSON.stringify(selection))) as PerformancePlan).hits;
  };
  const raw=hits(adtof.midi),adapted=hits(playable.midi);
  expect(adapted.filter(h=>h.limb===null)).toHaveLength(0);
  expect(raw.filter(h=>h.limb===null)).toHaveLength(3);
  expect(adapted.filter(h=>h.limb===2).map(h=>h.time)).toEqual([1,2.01]);
  expect(adapted.map(h=>[h.time,h.note===44?42:h.note,h.velocity]).sort()).toEqual(
    raw.filter(h=>!(h.time===3 && h.note===49)).map(h=>[h.time,h.note,h.velocity]).sort());
  expect(playable.counts).toEqual([12,1,4,2,3,2]);
});

it('does not schedule two pedal closures inside one recovery window',()=>{
  const {values}=syntheticComparison();
  values.fill(0);
  values.set([0,.95,.80,.75,0],100*5);
  values.set([0,0,0,.88,.79],104*5);
  const raw=adtofEvents(values,5200);
  const {events}=playableAdtof(raw,values);
  expect(events.filter(e=>e.note===44)).toHaveLength(1);
  expect(events.filter(e=>e.note!==44)).toHaveLength(2);
  expect(raw).toHaveLength(5);
  expect(raw.filter(e=>e.note===42)).toHaveLength(2);
});

it('keeps PCM separate from cached MIDI, checks its length and supports features alone',()=>{
  const {payload,featureBytes}=syntheticComparison();
  const signal=new Float32Array(payload,featureBytes);
  signal[50]=.4;
  expect(unpackComparison(payload.slice(0,featureBytes),featureBytes,'test').preview).toBeUndefined();
  expect(()=>unpackComparison(payload.slice(0,featureBytes+40),featureBytes,'test')).toThrow();
  expect(()=>unpackComparison(payload,featureBytes-1,'test')).toThrow();
  signal[51]=NaN;
  expect(()=>unpackComparison(payload,featureBytes,'test')).toThrow();
  signal[51]=0;
  vi.stubGlobal('AudioBuffer',class {
    samples=new Float32Array(signal.length);
    copyToChannel(data:Float32Array) {this.samples.set(data);}
  });
  try {
    const {preview,data}=unpackComparison(payload,featureBytes,'test');
    signal.fill(0);
    expect(preview?.recording).toMatchObject({videoId:'test',delay:0});
    expect((preview?.recording.buffer as unknown as {samples:Float32Array}).samples[50]).toBeCloseTo(.4);
    expect(Object.keys(data)).not.toContain('preview');
  } finally { vi.unstubAllGlobals(); }
});
