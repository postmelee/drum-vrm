import { describe, it, expect } from 'vitest';
import { endingHands, proposeEnding, restoreEnding, validEnding, wavEnding } from '../src/ending';

import type { SyncPoints } from '../src/two-point-sync';

const tempo:SyncPoints=[{midi:0,video:.2},{midi:2,video:2.2}];
function audio(hits:number[][]){
 const pcm=new Float32Array(16000*5);
 for(const [time,hz,gain=1] of hits){
   for(let j=0;j<16000;j++)pcm[Math.round(time*16000)+j]+=gain*Math.sin(2*Math.PI*j*hz/16000)*Math.exp(-j/1250);
 }
 return pcm;
}
const samples=audio([[2.2,240],[2.7,60],[3.1,240],[3.18,240],[3.26,240],[3.34,240],[3.7,165],[3.9,55,.002]]);

describe('performance WAV ending',()=>{
  it('uses kit geometry for isolated reaches and keeps fast alternation and saved hands',()=>{
    const picks=proposeEnding(samples,tempo,2);
    const other=endingHands(picks,[{id:'tomMid',position:[-.34,1,.7],radius:.15},
      {id:'snare',position:[.3,.8,.6],radius:.16}]);
    expect(other.map(p=>p.hand)).toEqual([3,1,0,1,0,0]);
    expect(other.map(p=>p.at)).toEqual(picks.map(p=>p.at));
    expect(validEnding(other,tempo,2,5)).toBe(true);
    expect(endingHands(other,[{id:'tomMid',position:[.33,1,.7],radius:.15}])).toEqual(picks);
    expect(endingHands(picks,[{id:'tomMid',position:[-.12,1,.7],radius:.15}])).toEqual(picks);
    expect(restoreEnding(other,[picks.at(-1)!],tempo).at(-1)?.hand).toBe(1);
  });
  it('follows the last clock offset, rejects decay and keeps soft rolls out of the batch',()=>{
    const picks=proposeEnding(samples,tempo,2);
    expect(picks.map(p=>p.target)).toEqual(['kick','snare','snare','snare','snare','tomMid']);
    expect(picks.map(p=>p.hand)).toEqual([3,1,0,1,0,1]);
    expect(picks[0]).toMatchObject({at:2.5,anchor:2.7,recommended:true});
    expect(picks.some(p=>!p.recommended)).toBe(true);
    expect(validEnding(picks,tempo,2,5)).toBe(true);
    expect(proposeEnding(audio([[2.2,60]]),tempo,2)).toEqual([]);
    expect(proposeEnding(new Float32Array(samples.length),tempo,2)).toEqual([]);
    expect(proposeEnding(samples,tempo,2.5)).toEqual([]);
    expect(proposeEnding(samples.slice(0,38000),tempo,2)).toEqual([]);
  });
  it('analyzes a short copy and leaves the source unmodified',()=>{
    const x=Float32Array.from({length:3*samples.length},(_,i)=>samples[Math.floor(i/3)]);
    const copy=x.slice();
    const wav={duration:5,sampleRate:48000,numberOfChannels:2,getChannelData:()=>x};
    expect(wavEnding(wav,tempo,2).map(p=>p.at)).toEqual(proposeEnding(samples,tempo,2).map(p=>p.at));
    expect(x.every((v,i)=>v===copy[i])).toBe(true);
  });
  it('guards times, ids, target, hand occupancy and file limits on restore',()=>{
    const picks=proposeEnding(samples,tempo,2);
    expect(validEnding(picks,undefined,2)).toBe(false);
    expect(validEnding(picks,tempo,2,3.6)).toBe(false);
    expect(validEnding([...picks].reverse(),tempo,2)).toBe(false);
    for(const patch of [{at:3},{strength:101},{hand:2},{id:'extra-2500000'},{target:'snare'},{from:'kick'}])
      expect(validEnding([{...picks[0],...patch}],tempo,2)).toBe(false);
    expect(validEnding([picks[1],{...picks[2],hand:1}],tempo,2)).toBe(false);
    const saved={...picks[1],at:2.91,id:'ending-2910000'};
    const restored=restoreEnding(picks,[saved],tempo);
    expect(restored.some(p=>p.id===saved.id)).toBe(true);
    expect(restored.some(p=>p.id===picks[1].id)).toBe(false);
    expect(validEnding(restored,tempo,2)).toBe(true);
  });
});
