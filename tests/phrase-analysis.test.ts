import { describe,expect,it } from 'vitest';
import { matchAttacksOnce, reviewTiming, type Evidence } from '../src/attack-review';
import { asMove, chooseDensity, levelClips, moveEntry, phraseFor, restoreReview } from '../src/correction-panel';
import { displayPlan } from '../src/performance-motion';
import { learnToms,reviewPhrases } from '../src/phrase-analysis';
import { pairContacts,strokeMotions } from '../src/stroke-motion';
import { safeMove,conflictingMoves,type Measurement,type Proposal } from '../src/performance-analysis';
import type { Hit,PerformancePlan } from '../src/types';

const clock:Evidence['clock']=[{midi:0,video:0},{midi:12,video:12}];
const hit=(time:number,limb=0,instrument:Hit['instrument']='snare')=>({
  time,limb,instrument,velocity:91,sourceEventId:'n'+time+limb
} as Hit);
describe('timing and matched peaks',()=>{
  it('maximizes matches before minimizing error and never reuses peaks',()=>{
    expect([...matchAttacksOnce([.04,.08],[0,.05])]).toEqual([[1,1],[0,0]]);
    expect([...matchAttacksOnce([.98,1.01],[1])]).toEqual([[1,0]]);
    expect(matchAttacksOnce([.5],[]).size).toBe(0);
    expect(matchAttacksOnce([1],[1.05]).size).toBe(1);
  });
  it('counts simultaneous hits once and scores the same motions with both references',()=>{
    const e={primary:[1],weak:[1.2],clock};
    const notes=[hit(1),hit(1,3,'kick'),hit(1.04),hit(1.2)];
    const a=reviewTiming(e,notes,[],[],false),b=reviewTiming(e,notes,[],[],true);
    expect(a.total).toBe(3);expect(a.matched).toBe(1);expect(a.missing[0].shared).toBe(true);
    expect(b.matched).toBe(2);expect(b.f1).toBe(80);
  });
  it('represents both snare contacts on the display clock only',()=>{
    const note=hit(1),plan={hits:[note]} as PerformancePlan;
    const pair={id:note.sourceEventId!,choice:'flam' as const,gap:42,scoreGap:110,firstMs:68,strength:60};
    const contacts=pairContacts(strokeMotions(plan,[pair]));
    expect(contacts.first[0].at).toBeCloseTo(1.068);
    expect(contacts.second[0].at).toBeCloseTo(1.11);
    expect(reviewTiming({clock,primary:[1.068,1.11],weak:[]},[note],[],[pair],false).matched).toBe(2);
    expect(note.time).toBe(1);
  });
});
describe('phrase review',()=>{
  const events=Array.from({length:10},(_,i)=>hit((10+i)/10,i%2));
  const e={clock,primary:[1,1.2,1.4,1.6,1.8,1.9],weak:[1.1]};
  const proposals:Proposal[]=[],levels:Measurement[]=[];
  reviewPhrases(new Float32Array(32000),events,e,levels,[],p=>{proposals.push(p);return true;},new Set());
  it('separates a supported quiet stroke from a string of unconfirmed subdivisions',()=>{
    expect(levelClips(levels,'ghost').selected.map(m=>m.at)).toEqual([1.1]);
    expect(proposals.map(p=>p.at)).toEqual([1.3,1.5,1.7]);
    expect(proposals.every(p=>safeMove(p,events,2,[]))).toBe(true);
    expect(conflictingMoves(proposals[0],proposals[1])).toBe(false);
  });
  it('supports grouped and individual choices and restores saved soft strokes',()=>{
    const entries=proposals.map(p=>moveEntry(p)),group=phraseFor(entries,entries[1]);
    expect(group.length).toBe(3);
    chooseDensity(group,'soft');
    chooseDensity([entries[0]],'original');
    const moves=entries.flatMap(asMove);
    expect(moves.map(m=>m.method)).toEqual(['ghost','ghost']);
    const plan={duration:2,hits:events} as PerformancePlan;
    expect(restoreReview(plan,[],{moves,accents:[]}).entries.flatMap(asMove)).toEqual(moves);
    expect(displayPlan(plan,moves).hits[5].velocity).toBeLessThan(events[5].velocity);
    chooseDensity(group,'skip');
    expect(displayPlan(plan,entries.flatMap(asMove)).hits).toHaveLength(7);
    chooseDensity(group,'original');expect(entries.flatMap(asMove)).toEqual([]);
  });
  it('can compare two unsupported tom voices together without affecting adjacent contacts',()=>{
    const hits=[hit(1),hit(1.1,0,'tomHigh'),hit(1.1,1,'tomMid'),hit(1.2)];
    const out:Proposal[]=[];
    reviewPhrases(new Float32Array(32000),hits,{clock,primary:[1,1.2],weak:[]},[],[],p=>{
      if(!safeMove(p,hits,2,[])||out.some(n=>conflictingMoves(n,p)))return false;
      out.push(p);return true;
    },new Set());
    expect(out).toHaveLength(2);
    expect(out[0].density).toBe(out[1].density);
    expect(safeMove(out[0],[...hits,hit(1.1,3,'kick')],2,[])).toBe(false);
    expect(safeMove(out[0],[...hits,hit(1.1,0,'tomLow')],2,[])).toBe(false);
  });
  it('learns isolated tom attacks, with no vote when training examples are absent',()=>{
    const x=new Float32Array(16000*12);
    const notes=Array.from({length:10},(_,i)=>hit(i+1,0,i%2?'tomLow':'tomHigh'));
    for(const note of notes)for(let j=0;j<960;j++)
      x[note.time*16000+j]=Math.sin(j*(note.instrument==='tomHigh'?.105:.047))*Math.exp(-j/500);
    const evidence={clock,weak:[],primary:notes.map(h=>h.time)};
    expect(learnToms(x,notes,evidence)(1,[])).toBe('tomHigh');
    expect(learnToms(x,notes.slice(0,5),evidence)(1,[])).toBeUndefined();
  });
});
