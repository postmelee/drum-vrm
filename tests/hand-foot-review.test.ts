import { describe, it, expect } from 'vitest';
import { asMove, kind, matchesFilter, mergeReview, moveEntry, restoreReview } from '../src/correction-panel';
import { reviewTiming, type Evidence } from '../src/attack-review';
import { safeMove, conflictingMoves, type Move } from '../src/performance-analysis';
import { displayPlan, performanceSwings, performancePose } from '../src/performance-motion';
import { preparePedals } from '../src/pedal-correction';
import type { Hit, PerformancePlan } from '../src/types';

const snare={id:2,time:1,timeUs:1e6,instrument:'snare',pieceId:'snare',limb:0,sourceEventId:'s',
  target:[-.15,.8,.45],velocity:98,articulation:'center'} as Hit;
const kick={...snare,id:3,time:2,timeUs:2e6,instrument:'kick',pieceId:'kick',limb:3,sourceEventId:'k',
  target:[.2,.08,.6]} as Hit;
const plan={duration:5,hits:[snare,kick],kit:[snare,kick].map(h=>({id:h.instrument,position:h.target})),
  contactEvents:[{id:'stick',sourceEventId:'s',time:1,toolPart:'stickTip'},
    {id:'beater',sourceEventId:'k',time:2,toolPart:'beater',pieceId:'kick'}]} as PerformancePlan;
const cross:Move={id:'s',target:'kick',from:'snare',at:1,hand:3,strength:81,method:'cross'};
const layer:Move={...cross,method:'layer'};
const shift:Move={id:'s',target:'snare',at:.99,hand:0,strength:65,method:'shift'};
const revert:Move={id:'k',target:'snare',from:'kick',at:2,hand:1,strength:68,method:'cross'};
const e:Evidence={primary:[1,2],weak:[],clock:[{midi:0,video:0},{midi:3,video:3}]};
describe('hand and foot comparisons',()=>{
  it('reserves the correct source, hand, kick and pair windows',()=>{
    for(const move of [cross,layer,shift,revert]){
      expect(safeMove(move,plan.hits,5,[])).toBe(true);
      expect(safeMove(move,plan.hits,5,[{id:move.id}])).toBe(false);
      expect(safeMove({...move,hand:2},plan.hits,5,[])).toBe(false);
    }
    expect(safeMove({...cross,method:undefined},plan.hits,5,[])).toBe(false);
    expect(safeMove(cross,[snare,{...kick,time:1.11}],5,[])).toBe(false);
    expect(safeMove(revert,[kick,{...snare,time:1.9,limb:1}],5,[])).toBe(false);
    expect(safeMove(layer,[{...snare,articulation:'rimshot'}],5,[])).toBe(false);
    expect(safeMove(shift,[snare,{...snare,time:.89,sourceEventId:'t'}],5,[])).toBe(false);
    expect(conflictingMoves(cross,{...cross,id:'x',at:1.07})).toBe(true);
    expect(conflictingMoves(layer,shift)).toBe(true);
  });
  it('keeps the source contact only in the combined version and counts that instant once',()=>{
    const before=structuredClone(plan);
    const both=displayPlan(plan,[layer]);
    expect(both.hits.map(h=>h.sourceEventId)).toEqual(['s','layer-s','k']);
    expect(both.contactEvents?.filter(c=>c.time===1).map(c=>c.toolPart)).toEqual(['stickTip','beater','sole']);
    const swapped=displayPlan(plan,[cross]);
    expect(swapped.hits.map(h=>h.instrument)).toEqual(['kick','kick']);
    expect(swapped.contactEvents?.some(c=>c.toolPart==='stickTip')).toBe(false);
    expect(displayPlan(plan,[revert]).hits.map(h=>h.instrument)).toEqual(['snare','snare']);
    expect(preparePedals(displayPlan(plan,[revert]),{moves:[revert],accents:[]})?.kicks).toEqual([]);
    for(const move of [layer,cross,revert,shift])for(const weak of [false,true]){
      expect(reviewTiming(e,plan.hits,[move],[],weak)).toMatchObject({total:2,matched:2,f1:100});
    }
    expect(plan).toEqual(before);
  });
  it('lifts the original stick when substituting a kick, with repeatable seeking',()=>{
    const pose=new Float32Array(77);
    pose.set([-.2,1.18,0,-.2,.85,.04,-.2,.87,.35,-.2,.87,.65]);pose[60]=1;
    const render=(m:Move)=>performanceSwings(displayPlan(plan,[m]),{moves:[m],accents:[]},plan);
    const swings=render(cross);
    const at=performancePose(pose,swings,1);
    expect(at[10]).toBeGreaterThan(pose[10]+.06);
    expect(performancePose(pose,render(layer),1)).toEqual(pose);
    expect(performancePose(pose,swings,1.4)).toEqual(pose);
    expect(performancePose(pose,swings,1)).toEqual(at);
    expect(preparePedals(displayPlan(plan,[layer]),{moves:[layer],accents:[]})?.kicks[0]).toMatchObject({time:1,changed:true});
  });
  it('keeps the layered choice after reopening and re-analysis',()=>{
    const {entries}=restoreReview(plan,[],{moves:[layer],accents:[]});
    expect(entries.flatMap(asMove)).toEqual([layer]);
    expect(matchesFilter(entries[0],'pedals')).toBe(true);
    expect(kind(entries[0])).toBe('voices');
    const renewed=mergeReview({pairs:[],proposals:[{...cross,anchor:1}],levels:[]},entries);
    expect(renewed.flatMap(asMove)).toEqual([layer]);
    expect(asMove({...renewed[0],layered:false})).toEqual([cross]);
    expect(asMove({...renewed[0],selected:undefined})).toEqual([]);
  });
  it('uses the written time for the soft variant, and moves all displayed contacts together',()=>{
    const {entries}=restoreReview(plan,[],{moves:[shift],accents:[]});
    expect(entries.flatMap(asMove)).toEqual([shift]);
    expect(asMove({...entries[0],soft:true})).toEqual([{...shift,method:'ghost',at:1}]);
    const shown=displayPlan(plan,[shift]);
    expect(shown.hits[0]).toMatchObject({time:.99,timeUs:990000});
    expect(shown.contactEvents![0]).toMatchObject({time:.99,timeUs:990000});
    expect(plan.hits[0].time).toBe(1);
    expect(matchesFilter(entries[0],'add')).toBe(false);
  });
  it('auditions a soft or skipped kick without changing the original hit',()=>{
    const ghost:Move={id:'k',method:'ghost',hand:3,target:'kick',at:2,strength:23};
    const skip:Move={...ghost,method:'skip'};
    expect(safeMove(skip,[kick,{...snare,time:2}],5,[])).toBe(false);
    expect(safeMove(ghost,plan.hits,5,[])).toBe(true);
    expect(asMove(moveEntry({...skip,anchor:2},ghost))).toEqual([ghost]);
    const track=(m:Move)=>preparePedals(displayPlan(plan,[m]),{moves:[m],accents:[]})!;
    expect(track(skip).kicks).toHaveLength(0);
    expect(track(ghost).kicks[0].rebound).toBeLessThan(0);
    expect(kick.velocity).toBe(98);
  });
});
