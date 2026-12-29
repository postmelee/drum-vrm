import { describe, expect, it } from 'vitest';
import { audioBlock, blockFlux, recordingPeaks } from '../src/quiet-attacks';
import { finalizeRuns, renewal } from '../src/run-review';
import { audition, missEntries, reviewMisses } from '../src/miss-review';
import { tomClassifier } from '../src/phrase-analysis';
import { emptyCorrection, type Analysis } from '../src/performance-analysis';
import type { Evidence } from '../src/attack-review';
import type { Hit } from '../src/types';

const clock:Evidence['clock']=[{midi:0,video:0},{midi:12,video:12}];
const hit=(time:number,limb=0,instrument:Hit['instrument']='snare')=>({
  time,limb,instrument,velocity:70,sourceEventId:'n'+time+limb
} as Hit);
function attack(x:Float32Array,time:number,freq=.13){
  for(let i=0;i<960;i++)x[Math.round(time*16000)+i]+=Math.sin(i*freq)*Math.exp(-i/500);
}
describe('recording and run evidence',()=>{
  it('keeps identical flux and attacks across overlapping blocks',()=>{
    const x=new Float32Array(48000);
    for(const t of [.1,.5,.89])attack(x,t*3);
    const whole=blockFlux(audioBlock([x],0,200));
    const split=new Float32Array(200);
    for(const start of [0,100])split.set(blockFlux(audioBlock([x,x],start,100)),start);
    expect(split).toEqual(whole);
    const peaks=recordingPeaks(split);
    expect(peaks.some(t=>Math.abs(.5-t)<.01)).toBe(true);
    expect(recordingPeaks(new Float32Array(400))).toEqual([]);
  });
  it('distinguishes a fresh strike over a ringing head from its decay',()=>{
    const x=Float32Array.from({length:32000},(_,i)=>.06*Math.exp(-i/32000)*Math.sin(.16*i));
    for(const step of [.05,.14]){
      expect(renewal(x,.8,step).fresh).toBe(false);
    }
    attack(x,1);
    expect(renewal(x,1,.07).fresh).toBe(true);
  });
  it('balances tom families and withholds a vote after suspect examples are removed',()=>{
    const x=new Float32Array(16*16000);
    const hits=Array.from({length:45},(_,i)=>hit(.3*i+.2,1,i<5?'tomHigh':'tomLow'));
    hits.forEach((h,i)=>attack(x,h.time,i<5?.11:.046));
    const e={clock,primary:hits.map(h=>h.time),weak:[]};
    const vote=tomClassifier(x,hits,e)(hits[2].time,[]);
    expect(vote?.target).toBe('tomHigh');
    expect(vote!.tomScores.tomHigh).toBeGreaterThan(vote!.tomScores.tomLow);
    expect(tomClassifier(x,hits,e,new Set(hits.slice(0,2).map(h=>h.sourceEventId!)))(.8,[])).toBeUndefined();
  });
  it('fills an alternating midpoint only if both detectors and the waveform support it',()=>{
    const hits=[hit(.84,1),hit(.92),hit(1.08),hit(1.16,1)];
    const x=new Float32Array(32000);
    attack(x,1);
    for(const spectrum of [[],[1]]){
      const result:Analysis={pairs:[],proposals:[],levels:[],evidence:{clock,primary:[1],weak:[],spectrum}};
      finalizeRuns(x,hits,2,result,[]);
      expect(result.proposals).toHaveLength(spectrum.length);
      if(spectrum.length)expect(result.proposals[0]).toMatchObject({method:'roll',hand:1,at:1});
    }
    expect(hits.map(h=>h.time)).toEqual([.84,.92,1.08,1.16]);
  });
  it('protects a spectral-only assignment and permits review of a silent interior hit',()=>{
    const hits=[hit(.91,1),hit(1),hit(1.09,1)];
    for(const spectrum of [[],[1]]){
      const result:Analysis={pairs:[],proposals:[],levels:[],evidence:{clock,primary:[.91,1.09],weak:[],spectrum}};
      finalizeRuns(new Float32Array(32000),hits,2,result,[]);
      expect(result.proposals.map(v=>v.method)).toEqual(spectrum.length?[]:['skip']);
    }
  });
});
describe('unmatched passages',()=>{
  const hits=[1,1.1,1.2,1.3,1.4,2,2.1].map(t=>hit(t));
  const e={clock,primary:[1],weak:[1.1],spectrum:[1.2],rolls:[1.3],guard:[1.4]};
  it('intersects both independent assignments and removes local evidence for priority',()=>{
    const missed=reviewMisses(e,hits,[],[],false);
    expect(missed.map(m=>m.at)).toEqual([1.3,1.4,2,2.1]);
    expect(reviewMisses(e,hits,[],[],true).map(m=>m.at)).toEqual([2,2.1]);
    expect(missEntries(missed,new Set(),true).map(n=>n.audit?.size)).toEqual([2,2]);
    expect(missEntries(missed,new Set(),false)).toHaveLength(4);
  });
  it('does not persist an audition or soften shared attacks and chords',()=>{
    const notes=[...hits,hit(2,1)],current=emptyCorrection();
    const missed=reviewMisses(e,notes,[],[],true);
    const group=missEntries(missed,new Set(),true)[0].audit!;
    expect(audition(group,true,[],notes,[],current,[]).changes.accents.map(a=>a.id)).toEqual(['n2.10']);
    expect(current).toEqual(emptyCorrection());
    expect(audition({...group,single:[]},true,[],notes,[],current,[]).changes).toEqual(current);
  });
});

it('compares against the current dynamic even when it is already soft',()=>{
  const notes=[hit(1)],id=notes[0].sourceEventId!;
  const missed=reviewMisses({clock,primary:[],weak:[],spectrum:[]},notes,[],[],false);
  const group=missEntries(missed,new Set(),true)[0].audit!;
  const current={accents:[{id,value:-70,bounce:-70}],moves:[]};
  expect(audition(group,true,[],notes,[],current,[]).changes.accents[0].value).toBe(-95);
  expect(current.accents[0].value).toBe(-70);
  expect(reviewMisses({clock,primary:[],weak:[],spectrum:[],renewed:[1]},notes,[],[],true)).toHaveLength(0);
});
