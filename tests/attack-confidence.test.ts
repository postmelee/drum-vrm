import { describe, expect, it } from 'vitest';
import { confidenceTest, drumProfile } from '../src/attack-confidence';
import { adjustClock, findAdjustments, safeClock } from '../src/fine-sync';
import { AppliedLevels, followLevels, syncLevels } from '../src/sync-dynamics';
import { instrumentEdges } from '../src/instrument-edges';
import type { Analysis, Measurement } from '../src/performance-analysis';
import type { Evidence } from '../src/attack-review';
import type { Hit } from '../src/types';

const hit=(time:number)=>({time,limb:0,sourceEventId:'h'+time,velocity:80,instrument:'tomHigh'} as Hit);
const burst=(x:Float32Array,t:number,level:number,f=175)=>{
  for(let i=0;i<1440;i++)x[Math.round(t*16000)+i]+=level*Math.sin(2*Math.PI*f*i/16000)*Math.exp(-i/720);
};
const profileTimes=[.15,.35,.55,.75,.95];
describe('residual and level decisions',()=>{
  it('learns a resonance per head, tolerates ringing and separates quiet from normal attacks',()=>{
    const x=new Float32Array(32000);
    for(const t of profileTimes)burst(x,t,.3);
    burst(x,1.2,.07);burst(x,1.5,.3);
    const p=drumProfile(x,profileTimes,true)!;
    expect(p.frequency).toBeCloseTo(175);
    expect(p.decay).toBeLessThan(1);
    expect(drumProfile(x,profileTimes.slice(1,4),true)).toBeUndefined();
    const test=confidenceTest(x,profileTimes,profileTimes,profileTimes);
    expect(test(1.2,p)).toMatchObject({support:'strong',quiet:true});
    expect(test(1.5,p)).toMatchObject({support:'strong',quiet:false});
    expect(test(1.5).quiet).toBe(false);
    expect(test(1.55,p).quiet).toBe(false);
    expect(test(1.55,p).resonance!).toBeLessThan(.1);
    expect(test(1.85,p).support).toBe('unclear');
  });
  it('keeps an uncalibrated candidate out of the ghost batch and leaves reference peaks fixed',()=>{
    const x=new Float32Array(32000),roll=new Float32Array(400);
    burst(x,1,.25);roll[200]=.8;
    const e:Evidence={clock:[{midi:0,video:0},{midi:2,video:2}],primary:[],spectrum:[],weak:[]};
    const result:Analysis={levels:[{id:'h1',at:1,anchor:1,instrument:'tomHigh',ghost:true,value:-50}],pairs:[],proposals:[]};
    const c=instrumentEdges(x,[hit(1)],e,result,roll);
    expect(c[0].quiet).toBe(false);
    expect(result.levels[0].ghost).toBeUndefined();
    expect(result.levels[0].value).toBe(0);
    expect(e.weak).toEqual([]);
  });
  it('requires supported neighbors and no local guard for a silent subdivision',()=>{
    const x=new Float32Array(32000);
    const times=[.2,.35,.5,.65,.8,.95,1.1],peaks=times.filter(t=>t!==.65);
    for(const t of peaks)burst(x,t,.25);
    const e:Evidence={clock:[{midi:0,video:0},{midi:2,video:2}],primary:peaks,spectrum:peaks,weak:[]};
    for(const guard of [[],[.66]]){
      const offered:number[]=[];
      instrumentEdges(x,times.map(hit),{...e,guard},{levels:[],pairs:[],proposals:[]},new Float32Array(400),
        p=>{offered.push(p.anchor);return true;});
      expect(offered).toEqual(guard.length?[]:[.65]);
    }
  });
});

describe('phrase clock and dynamics',()=>{
  const times=[0,.2,.4,.6,.8,1,1.1,1.2,1.3,1.5];
  const hits=times.map(hit);
  function sample():Evidence{
    const peaks=times.map(v=>v===1 ? .901 : v);
    return {clock:times.map(midi=>({midi,video:midi})) as Evidence['clock'],primary:peaks,spectrum:peaks,weak:[]};
  }
  it('shares a bounded displacement with a supported neighbor and reverts as a unit',()=>{
    const e=sample(),items=findAdjustments(e,hits,[],[]);
    expect(items).toHaveLength(1);
    expect(items[0].neighbors?.[0].index).toBe(6);
    const next=adjustClock(e.clock,items);
    expect(next[5].video).toBeCloseTo(.94);
    expect(next[6].video).toBeLessThan(1.1);
    expect(safeClock(e,next,hits,[],[])).toBe(true);
    expect(adjustClock(next,items,false)).toEqual(e.clock);
    expect(safeClock(e,next,hits,[],[{id:'h1',choice:'flam',gap:35,strength:50}])).toBe(false);
    expect(next.map(p=>p.midi)).toEqual(times);
  });
  it('re-evaluates the new attack, restores the old choice and preserves an individual override',()=>{
    const e=sample(),x=new Float32Array(32000);
    for(const t of e.primary)burst(x,t,.25);
    const levels:Measurement[]=[{id:'h1',instrument:'tomHigh',anchor:1,at:1,value:-65,ghost:true}];
    e.learned=[{...levels[0],support:'strong',quiet:true}];
    e.fine=findAdjustments(e,hits,[],[]);
    e.rechecks=syncLevels(x,e,hits,levels);
    const saved=new AppliedLevels();
    const original=[{id:'h1',value:-52,bounce:-52}];
    saved.remember(levels,original,.8,1);
    const base=e.clock;
    e.clock=adjustClock(base,e.fine);
    followLevels(e,levels);
    expect(e.learned).toHaveLength(0);
    expect(levels[0].anchor).toBeCloseTo(.901);
    const next=saved.refresh(e,levels,original);
    expect(next[0].value).toBe(0);
    e.clock=base;followLevels(e,levels);
    expect(e.learned[0].anchor).toBe(1);
    expect(saved.refresh(e,levels,next)).toEqual(original);
    const manual=[{id:'h1',value:-25,bounce:-26}];
    expect(saved.refresh(e,levels,manual)).toEqual(manual);
  });
});
