import { describe, it, expect } from 'vitest';
import { validSequence, expandMoves } from '../src/motion-sequence';
import { safeMove, conflictingMoves, type Move, type Proposal } from '../src/performance-analysis';
import { asMove, chooseSequence, matchesFilter, mergeReview, moveEntry, restoreReview, sequenceChoice } from '../src/correction-panel';
import { displayPlan, performanceSwings, performancePose } from '../src/performance-motion';
import { preparePedals } from '../src/pedal-correction';
import { manualOmission, missEntries } from '../src/miss-review';
import type { Hit, PerformancePlan } from '../src/types';

const note=(time:number,limb:number,instrument:Hit['instrument']='tomMid',id=String(time))=>({
  sourceEventId:id,velocity:90,articulation:'center',instrument,pieceId:instrument,limb,time,timeUs:Math.round(time*1e6),
  target:[-.2,.87,.65],
} as Hit);
function plan(hits:Hit[]){
  return {hits,duration:6,kit:[{id:'kick',position:[.2,.08,.62]}],
    contactEvents:hits.map(h=>({id:'c'+h.sourceEventId,time:h.time,sourceEventId:h.sourceEventId,
      toolPart:h.instrument==='kick'?'beater':'stickTip',pieceId:h.instrument,velocity:h.velocity}))} as PerformancePlan;
}
const toms=plan([note(.9,0),note(1,1),note(1.1,0),note(1.2,0)]);
const single:Move={id:'1',at:1.05,hand:0,target:'tomMid',strength:60,method:'sequence',
  sequence:{kind:'single',start:1,end:1.1,others:['1.1']}};
const kicks=plan([note(2,3,'kick'),note(2.09,3,'kick'),note(2.18,1,'snare'),note(2.4,0,'snare')]);
const feet:Move={id:'2',at:2.18,hand:3,target:'kick',strength:81,method:'sequence',
  sequence:{kind:'kicks',start:2,end:2.18,others:['2.09','2.18'],second:2.27}};
const fill=plan([note(3,1),note(3,1,'tomMid','copy'),note(3.08,1)]);
const quiet:Move={id:'3',at:3,hand:1,target:'tomMid',strength:23,method:'sequence',
  sequence:{kind:'rest',start:3,end:3.08,others:['copy','3.08']}};
const cases=[{plan:toms,m:single},{plan:kicks,m:feet},{plan:fill,m:quiet}];

describe('one atomic phrase, multiple contact choices',()=>{
  it('rejects invalid groups, changed sources, overlaps, collisions and paired members',()=>{
    for(const {plan,m} of cases){
      const test=(move:Move)=>safeMove(move,plan.hits,plan.duration,[]);
      const s=m.sequence!;
      expect(test(m)).toBe(true);
      expect(test({...m,method:undefined})).toBe(false);
      expect(test({...m,from:'snare'})).toBe(false);
      expect(test({...m,sequence:undefined})).toBe(false);
      expect(test({...m,sequence:{...s,others:[m.id]}})).toBe(false);
      expect(test({...m,sequence:{...s,end:s.end+.04}})).toBe(false);
      expect(test({...m,sequence:{...s,second:s.end+.01}})).toBe(false);
      expect(safeMove(m,plan.hits,plan.duration,[{id:s.others.at(-1)!}])).toBe(false);
      expect(safeMove(m,[...plan.hits,note(s.start+.03,0)],plan.duration,[])).toBe(false);
      expect(safeMove(m,plan.hits.filter(h=>h.sourceEventId!==m.id),plan.duration,[])).toBe(false);
      const overlap:Move={id:s.others[0],target:'snare',hand:1,at:5,method:'skip',strength:23};
      expect(conflictingMoves(overlap,m)).toBe(true);
      expect(conflictingMoves(m,overlap)).toBe(true);
      expect(conflictingMoves(m,{...overlap,id:'new',at:s.start+.04})).toBe(true);
    }
    expect(validSequence({...single,at:1.01},toms.hits,6,[])).toBe(false);
    expect(validSequence(feet,kicks.hits,6,[{id:'2.4'}])).toBe(true);
    expect(validSequence(feet,[...kicks.hits,note(2.36,3,'kick')],6,[])).toBe(false);
    expect(validSequence(quiet,[note(3,1),note(3,0,'tomMid','copy'),note(3.08,1)],6,[])).toBe(false);
  });
  it('keeps alternative selections atomic through save, reopening and reanalysis',()=>{
    for(const {plan,m} of cases){
      const p:Proposal={...m,anchor:m.at+.1};
      const entry=moveEntry(structuredClone(p));
      expect(matchesFilter(entry,'sequence')).toBe(true);
      expect(matchesFilter(entry,'add')).toBe(false);
      for(const action of ['flam','double','original'] as const){
        chooseSequence(entry,action);
        expect(sequenceChoice(entry)).toBe(action);
        const moves=asMove(entry);
        if(action==='original'){expect(moves).toEqual([]);continue;}
        expect(moves).toHaveLength(1);
        const restore=restoreReview(plan,[],{moves,accents:[]});
        expect(restore.entries.flatMap(asMove)).toEqual(moves);
        expect(sequenceChoice(restore.entries[0])).toBe(action);
        const merged=mergeReview({pairs:[],proposals:[p],levels:[]},restore.entries);
        expect(merged.flatMap(asMove)).toEqual(moves);
      }
    }
  });
  it('never attaches a fresh group to a one-note manual decision or its other member',()=>{
    for(const id of ['1','1.1']){
      const p:Proposal={id,at:+id,hand:id==='1'?1:0,method:'skip',target:'tomMid',strength:23,anchor:+id};
      const old=moveEntry(p,p);
      const merged=mergeReview({pairs:[],proposals:[{...single,anchor:1.05}],levels:[]},[old]);
      expect(merged.flatMap(asMove)).toEqual(asMove(old));
      const missed=missEntries([{ids:[id],at:+id,anchor:+id,shared:false,instrument:'tomMid'}],new Set(),false);
      expect(manualOmission(missed[0],[moveEntry({...single,anchor:1.05})],toms.hits,6)).toBeUndefined();
    }
  });
  it('moves the beater twice and keeps the snare only in the combined version',()=>{
    const copy=structuredClone(kicks);
    for(const kind of ['kicks','layeredKicks'] as const){
      const m={...feet,sequence:{...feet.sequence!,kind}};
      const display=displayPlan(kicks,[m]);
      const track=preparePedals(display,{moves:expandMoves([m],kicks.hits),accents:[]});
      expect(track?.kicks.map(k=>[k.time,k.changed])).toEqual([[2.18,true],[2.27,true]]);
      expect(display.contactEvents?.filter(p=>p.toolPart==='beater').map(p=>p.time)).toEqual([2.18,2.27]);
      expect(display.hits.filter(h=>h.time===2.18)).toHaveLength(kind==='kicks'?1:2);
      expect(display.hits.at(-1)!.time).toBe(2.4);
    }
    expect(kicks).toEqual(copy);
  });
  it('merges only identical co-located notes when softening the complete fill',()=>{
    expect(displayPlan(fill,[quiet]).hits).toEqual([]);
    const light=displayPlan(fill,[{...quiet,sequence:{...quiet.sequence!,kind:'lighter'}}]);
    expect(light.hits.map(h=>[h.time,h.velocity])).toEqual([[3,29],[3.08,29]]);
    expect(light.contactEvents?.map(e=>e.sourceEventId)).toEqual(['3','3.08']);
    const swings=performanceSwings(displayPlan(fill,[quiet]),{moves:[quiet],accents:[]},fill);
    expect(swings).toHaveLength(2);
    expect(swings[0].release).toBe('clear');
    expect(swings[1].lead).toBe('clear');
  });
  it('clears the previous tom contact and returns to the next written strike on arbitrary seeks',()=>{
    const pose=new Float32Array(77);
    pose.set([-.2,1.18,0,-.2,.85,.04,-.2,.87,.35,-.2,.87,.65]);pose[60]=1;
    pose.set(pose.slice(0,12),12);pose[64]=1;
    const display=displayPlan(toms,[single]);
    expect(display.hits.map(h=>[h.time,h.limb])).toEqual([[.9,0],[1.05,0],[1.2,0]]);
    const swings=performanceSwings(display,{moves:[single],accents:[]},toms);
    const at=(time:number)=>performancePose(pose,swings,time);
    const previous=at(1.1);
    expect(previous[10]).toBeGreaterThan(pose[10]+.035);
    expect(at(1.2)[10]).toBeCloseTo(pose[10],5);
    expect(at(1)[22]).toBeGreaterThan(pose[22]+.035);
    expect(at(1.05)[10]).toBeCloseTo(pose[10],5);
    expect(at(1.1)).toEqual(previous);
  });
});
