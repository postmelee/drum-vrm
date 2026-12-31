import { describe, expect, it } from 'vitest';
import { type Evidence, reviewTiming } from '../src/attack-review';
import { adjustClock, findAdjustments, safeClock } from '../src/fine-sync';
import { TimingPreview, sameRecording } from '../src/timing-preview';
import { bandEdge, instrumentEdges } from '../src/instrument-edges';
import { manualOmission, reviewEntries } from '../src/miss-review';
import { asMove, moveEntry, restoreReview } from '../src/correction-panel';
import { safeMove, type Analysis, type Proposal } from '../src/performance-analysis';
import { displayPlan } from '../src/performance-motion';
import { finalizeRuns } from '../src/run-review';
import type { Hit,PerformancePlan } from '../src/types';

const hit=(time:number,instrument:Hit['instrument']='tomHigh',limb=0,id='n'+time)=>({
  time,instrument,limb,velocity:82,sourceEventId:id,articulation:'center',
} as Hit);
function sample():Evidence{
  return {clock:[{midi:0,video:0},{midi:1,video:1},{midi:2,video:2}],
    primary:[.5,1.5],weak:[1.08],spectrum:[.5,1.085,1.5]};
}
const notes=[hit(.5),hit(1),hit(1.5)];
const plan={duration:2,hits:notes} as PerformancePlan;
const buffer=(values:number[])=>({length:values.length,numberOfChannels:1,sampleRate:48000,
  getChannelData:()=>Float32Array.from(values)} as unknown as AudioBuffer);
describe('fine sync',()=>{
  it('moves only the interior clock and preserves assigned peaks',()=>{
    const e=sample(),changes=findAdjustments(e,notes,[],[]);
    expect(changes).toHaveLength(1);
    const next=adjustClock(e.clock,changes);
    expect(next[1].video).toBeCloseTo(1.06);
    expect(next.map(p=>p.midi)).toEqual([0,1,2]);
    expect(e.clock[1].video).toBe(1);
    expect(safeClock(e,next,notes,[],[])).toBe(true);
    expect(reviewTiming({...e,clock:next},notes,[],[],true).matched).toBe(3);
    expect(safeClock(e,next,[...notes,hit(.94)],[],[])).toBe(true);
    expect(safeClock({...e,weak:[1]},next,notes,[],[])).toBe(false);
  });
  it('rejects disagreeing detectors, shared attacks and inadmissible slopes',()=>{
    expect(findAdjustments({...sample(),weak:[.92]},notes,[],[])).toHaveLength(0);
    expect(findAdjustments(sample(),[...notes,hit(1.09)],[],[])).toHaveLength(0);
    expect(findAdjustments({...sample(),weak:[1.1],spectrum:[1.1]},[...notes,hit(1.11)],[],[])).toHaveLength(0);
    const e=sample();
    e.clock.splice(2,0,{video:1.03,midi:1.03});
    expect(findAdjustments(e,notes,[],[])).toHaveLength(0);
  });
  it('previews without applying and cannot commit after replacing the source',()=>{
    const e=sample(),original=e.clock;
    e.fine=findAdjustments(e,notes,[],[]);
    let wav=buffer([1,0]),clock=e.clock,allow=false;
    const timing=new TimingPreview({wav:()=>wav,tempo:()=>clock,setTempo:v=>{if(!allow)return false;clock=v;return true;}});
    timing.load(e,buffer([1,0]));
    timing.preview=timing.draft(e,e.fine,true);
    expect(clock).toEqual(original);
    expect(timing.manual.size).toBe(0);
    expect(timing.commit(e,e.fine,true,plan,[],[])).toBe(false);
    expect(timing.manual.size).toBe(0);
    allow=true;
    expect(timing.commit(e,e.fine,true,plan,[],[])).toBe(true);
    expect(clock[1].video).toBeCloseTo(1.06);
    expect(timing.commit(e,e.fine,false,plan,[],[])).toBe(true);
    expect(clock).toEqual(original);
    expect([...timing.manual]).toEqual([e.fine[0].index]);
    timing.follow(e);
    expect(timing.manual.size).toBe(1);
    timing.load(e,wav);
    expect(timing.manual.size).toBe(0);
    wav=buffer([0,1]);
    expect(sameRecording(wav,buffer([1,0]))).toBe(false);
    expect(timing.commit(e,e.fine,true,plan,[],[])).toBe(false);
  });
});
describe('instrument-dependent residuals',()=>{
  it('resolves consecutive low-body pulses and does not add evaluation peaks',()=>{
    const x=new Float32Array(32000),roll=new Float32Array(400);
    const hits=[hit(.8),hit(.9,'tomHigh',1),hit(1),hit(1.1,'tomHigh',1),hit(1.2)];
    const e={...sample(),weak:[],primary:[.8,1.1,1.2],spectrum:[.8,1.1,1.2]};
    for(const n of hits){
      roll[Math.round(n.time*200)]=.65;
      for(let i=0;i<1300;i++)x[Math.round(n.time*16000)+i]+=.3*Math.sin(.073*i)*Math.exp(-i/500);
    }
    const res:Analysis={pairs:[],proposals:[],levels:[],evidence:e};
    const result=instrumentEdges(x,hits,e,res,roll);
    expect(result.map(m=>m.anchor)).toEqual([.9,1]);
    expect(result[0].sticking).toBe('alternate');
    expect(result[0].run).toBe(result[1].run);
    expect(res.levels.every(v=>v.ghost&&v.value<0)).toBe(true);
    expect(e.weak).toEqual([]);
    expect(instrumentEdges(new Float32Array(x.length),hits,e,res,roll)).toHaveLength(0);
    expect(bandEdge(x,1,.1).rise[0]).toBeGreaterThan(1);
  });
  it('avoids assigning a new instrument to a simultaneous attack',()=>{
    const x=new Float32Array(32000),roll=new Float32Array(400);
    x[16000]=1;roll[200]=.9;
    expect(instrumentEdges(x,[hit(1),hit(1,'kick',3)],sample(),{pairs:[],levels:[],proposals:[]},roll)).toEqual([]);
  });
});
describe('uncertain hit review',()=>{
  it('offers only the second duplicate, restores and leaves its first contact intact',()=>{
    const hits=[hit(1,'tomLow',1,'a'),hit(1,'tomLow',1,'b')];
    const res:Analysis={pairs:[],levels:[],proposals:[],evidence:sample()};
    finalizeRuns(new Float32Array(32000),hits,2,res,[]);
    const merge=res.proposals.find(p=>p.method==='merge')!;
    expect(merge.id).toBe('b');
    expect(safeMove({...merge,id:'a'},hits,2,[])).toBe(false);
    expect(safeMove(merge,[hits[0],{...hits[1],limb:0}],2,[])).toBe(false);
    const score={...plan,hits};
    const saved=restoreReview(score,[],{moves:[merge],accents:[]});
    expect(displayPlan(score,saved.entries.flatMap(asMove)).hits).toEqual([hits[0]]);
    expect(reviewTiming(sample(),hits,[merge],[],true).total).toBe(1);
    expect(score.hits).toHaveLength(2);
  });
  it('shows a contested peak with its owner and disallows manual omission',()=>{
    const e={...sample(),primary:[1],spectrum:[1],weak:[]};
    const hits=[hit(.97),hit(1)];
    const review=reviewEntries('shared',e,hits,[],[],new Set(),true,[]);
    expect(review[0].audit?.anchors).toEqual([.97,1]);
    expect(manualOmission(review[0],[],hits,2)).toBeUndefined();
  });
  it('requires a deliberate individual choice, preserving existing entries',()=>{
    const e={...sample(),primary:[],spectrum:[],weak:[]};
    const [review]=reviewEntries('priority',e,notes,[],[],new Set(),false,[]);
    const p=manualOmission(review,[],notes,2) as Proposal;
    expect(p.method).toBe('skip');
    expect(manualOmission(review,[moveEntry(p)],notes,2)).toBeUndefined();
    expect(manualOmission(review,[],[...notes,hit(.51,'kick',3)],2)).toBeUndefined();
  });
});
