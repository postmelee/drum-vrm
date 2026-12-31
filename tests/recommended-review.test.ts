import { describe, expect, it } from 'vitest';
import type { Evidence } from '../src/attack-review';
import { asMove, moveEntry, toggleBatch, type Entry } from '../src/correction-panel';
import { type Accent, type Measurement, type Proposal } from '../src/performance-analysis';
import { highlights, mixAccent, prepareRecommendation, Recommendation, recommendedLevels, recommendedMoves, recommendedSync, reliableClock } from '../src/recommended-review';
import type { StrokeNote } from '../src/stroke-analysis';
import { adjustClock } from '../src/fine-sync';
import { verifiedOffset } from '../src/tempo-sync';
import { comparisons } from '../src/support-peaks';

const note=(time:number):StrokeNote=>({time,limb:0,sourceEventId:'n'+time,instrument:'snare',articulation:'center'});
const score={hits:Array.from({length:16},(_,i)=>note(i)),duration:16};
const recording=(extra:number[]=[]):Evidence=>{
  const peaks=[...score.hits.map(h=>h.time),...extra].sort((a,b)=>a-b);
  return {clock:[{midi:0,video:0},{midi:15,video:15}],fixed:peaks,spectrum:peaks,primary:peaks,weak:[]};
};
const kick=(at:number,overrides:Partial<Proposal>={})=>moveEntry({
  id:'extra-'+Math.round(at*1e6),anchor:at,at,target:'kick',hand:3,strength:77,pattern:500,...overrides,
});
const m=(id:string,time:number):Measurement=>({id,at:time,anchor:time,value:-66,instrument:'snare'});

describe('recommendations',()=>{
  it('requires reliable timing on both lists and a valid recording clock',()=>{
    const e=recording();
    expect(reliableClock(e,score,16)).toBe(true);
    expect(reliableClock(undefined,score,16)).toBe(false);
    expect(reliableClock({...e,fixed:[1]},score,16)).toBe(false);
    expect(reliableClock({...e,primary:[1]},score,16)).toBe(false);
    expect(reliableClock(e,score,12)).toBe(false);
    expect(reliableClock({...e,spectrum:[]},score,16)).toBe(false);
  });
  it('accepts only free corroborated additions, preserving all original owners',()=>{
    const e=recording([1.5,3.5,4.5,5.5,6.5]);
    const entries=[kick(1.5),kick(2.5),kick(3.5,{anchor:3.6}),kick(4.5,{pattern:undefined}),
      kick(5.5,{target:'tomLow',method:'roll',hand:1,repeated:true}),kick(6.5,{alternative:'snare'})];
    const before=structuredClone(entries);
    const chosen=recommendedMoves(e,score,entries,[]);
    expect(chosen.map(n=>n.at)).toEqual([1.5,5.5]);
    expect(entries).toEqual(before);
    new Recommendation().add(chosen,[],[]);
    const moves=entries.flatMap(asMove);
    const {fixed,soft}=comparisons(e,score.hits,moves,[]);
    for(const check of [fixed,soft]){
      expect(check.matched).toBe(18);
      for(const [i,j] of check.assignment)expect(check.times[i]).toBe(check.reference[j]);
    }
    expect(recommendedMoves(e,score,entries,[])).toEqual([]);
  });
  it('does not count an occupied, weak-only or conditional peak as a new hit',()=>{
    const e=recording([1.5]);
    for(const evidence of [{...e,primary:recording().primary},{...e,spectrum:recording().spectrum},
      {...e,fixed:recording().fixed},{...e,primary:recording().primary,doubles:[{first:1,second:1.5,gap:500}]}]){
      expect(recommendedMoves(evidence,score,[kick(1.5)],[])).toEqual([]);
    }
    expect(recommendedMoves(e,score,[kick(1.5,{method:'skip'}),kick(5.5,{method:'shift'})],[])).toEqual([]);
  });
  it('protects explicit decisions, saved choices, the current limb reservations and ambiguous pairs',()=>{
    const entries=[kick(2.5),kick(3.5),kick(4.5),kick(5.5),kick(6.5),kick(7.5)];
    entries[0].batch=false;
    entries[1].selected='kick';
    entries[2].uncertain=true;
    entries[3].proposal!.from='pedalHat';
    entries[4].proposal!.manual='unclear';
    entries[5].proposal!.hand=0;
    const e=recording(entries.map(n=>n.at));
    expect(recommendedMoves(e,score,entries,[])).toEqual([]);
    const changed={...score,hits:[...score.hits,note(1.48)].sort((a,b)=>a.time-b.time)};
    expect(recommendedMoves(recording([1.5]),changed,[kick(1.5)],[])).toEqual([]);
  });
  it('includes supported ending hits only on a linked recording within its duration',()=>{
    const e=recording([15.5,15.8]);
    const yes={...kick(15.5,{id:'ending-15500000',pattern:undefined}),ending:true};
    const no={...kick(15.8,{id:'ending-15800000',pattern:undefined}),ending:false};
    expect(recommendedMoves(e,score,[yes,no],[],16)).toEqual([yes]);
    expect(recommendedMoves(e,score,[yes,no],[])).toEqual([]);
    expect(recommendedMoves(e,score,[yes],[],15.25)).toEqual([]);
  });
  it('skips stale dynamics, bad sources, duplicates and all edited levels',()=>{
    const selected=recommendedLevels(recording(),score,[m('n1',1),m('n1',1),m('n2',2),
      m('n3',4),m('absent',0),{...m('n5',5),value:0},{...m('n6',6),value:Infinity},
      {...m('n7',7),anchor:NaN},{...m('n8',8),at:7}],new Set(['n2']));
    expect(selected.map(x=>x.id)).toEqual(['n1']);
    expect(mixAccent(selected[0],.8,1)).toEqual({id:'n1',value:-53,bounce:-53});
    expect(mixAccent({...selected[0],value:120},1.8,1.8)).toEqual({id:'n1',value:180,bounce:324});
  });
  it('undo is local to the recommendation and respects later edits',()=>{
    const initial={id:'old',value:40,bounce:26},accents:Accent[]=[initial];
    const items=[kick(1.5),kick(2.5),kick(3.5)];
    const receipt=new Recommendation();
    expect(receipt.empty).toBe(true);
    receipt.add(items,[m('n1',1),m('n2',2)],accents);
    expect(receipt.empty).toBe(false);
    items[1].strength=35;
    items[2].batch=false;
    const custom={id:'n2',value:10,bounce:21};
    accents[2]=custom;
    expect(receipt.undo(accents)).toEqual([initial,custom]);
    expect(items.flatMap(asMove).map(v=>v.at)).toEqual([2.5,3.5]);
    expect(items[0].batch).toBeUndefined();
  });
  it('prepares without touching the open project and offers no empty action after restore',()=>{
    const e=recording([1.5]),items=[kick(1.5)],levels=[m('n1',1),m('n2',2)],accents:Accent[]=[];
    const original=structuredClone({e,items,levels});
    const prepare=()=>prepareRecommendation(e,score,items,[],levels,accents,new Set(['n2']),16);
    const suggestion=prepare()!;
    expect(suggestion.before).toBe(e.clock);
    expect(suggestion.clock).toBe(e.clock);
    expect({e,items,levels}).toEqual(original);
    const receipt=new Recommendation();
    receipt.add(suggestion.moves,suggestion.selected,accents);
    expect(accents.map(a=>a.id)).toEqual(['n1']);
    expect(prepare()).toBeUndefined();
    receipt.release(items);
    toggleBatch(items);
    expect(prepare()).toBeUndefined();
    toggleBatch(items);
    receipt.undo(accents);
    expect(items.flatMap(asMove)).toHaveLength(1);
  });
  it('follows measured values after a clock change while keeping manual edits',()=>{
    const receipt=new Recommendation(),levels=[m('n1',1),m('n2',2)],accents:Accent[]=[];
    receipt.add([],levels,accents);
    receipt.manual([levels[1]]);
    const manual={id:'n2',value:12,bounce:8};
    const changed=[{id:'n1',value:37,bounce:19},manual];
    receipt.follow([manual]);
    receipt.follow(changed);
    expect([...receipt.levelIds]).toEqual(['n1']);
    expect(receipt.undo(changed)).toEqual([manual]);
  });
  it('offers a small, spaced set without removing the full list',()=>{
    const pair=(at:number):Entry=>({id:'pair-'+at,choice:'original',gap:31,strength:49,at,anchor:at});
    const entries=[pair(0),{...pair(.1),uncertain:true},{...pair(4),uncertain:true},kick(7,{from:'snare'}),
      kick(10,{method:'skip'}),{...kick(12),ending:false},kick(14,{method:'roll'})];
    expect(highlights(entries).map(n=>n.at)).toEqual([0,4,7,10,12]);
    expect(entries.length).toBe(7);
    entries[0].choice='double';
    expect(highlights(entries)).not.toContain(entries[0]);
    expect(highlights([])).toEqual([]);
  });
  it('makes a safe fine-sync draft only once and protects existing matches',()=>{
    const e=recording();
    e.clock.splice(1,0,{midi:7,video:7.06});
    e.fine=[{index:1,at:7,anchor:7.06,next:7,target:'snare'}];
    expect(recommendedSync(e,score,[],[])).toEqual(e.fine);
    e.clock[1].video=7;
    expect(recommendedSync(e,score,[],[])).toEqual([]);
    e.fine=[{...e.fine[0],anchor:7,next:7.06}];
    expect(recommendedSync(e,score,[],[])).toEqual([]);
  });
});

describe('fine sync ownership',()=>{
  const take=()=>{
    const e=recording();
    e.clock=[{midi:0,video:0},{midi:3,video:3.056},{midi:4,video:4},{midi:8,video:8.056},
      {midi:9,video:9.01},{midi:10,video:10},{midi:15,video:15}];
    const sync:NonNullable<Evidence['fine']>=[
      {index:1,at:3,anchor:3.056,next:3,target:'snare'},
      {index:3,at:8,anchor:8.056,next:8,target:'snare',neighbors:[{index:4,anchor:9.01,next:9}]},
    ];
    e.fine=sync;
    const base=e.clock;
    e.clock=adjustClock(base,sync);
    return {e,base,sync,receipt:new Recommendation({clock:e.clock,sync})};
  };
  it('undoes untouched groups and keeps a manual Original on the next application',()=>{
    const {e,base,sync,receipt}=take();
    const manual=new Set([sync[0].index]),after=e.clock;
    e.clock=adjustClock(after,[sync[0]],false);
    receipt.retime(after,e.clock,manual);
    expect(receipt.restoreTiming(e,score,[],[])).toEqual({clock:base,kept:false});
    const draft=prepareRecommendation({...e,clock:base},score,[],[],[],[],new Set(),16,manual)!;
    expect(draft.sync).toEqual([sync[1]]);
    expect(draft.clock).toEqual(e.clock);
    expect(after[1].video).toBe(3);
    expect(base[4].video).toBe(9.01);
  });
  it('preserves an entire explicitly re-applied run and ignores another clock',()=>{
    const {e,base,sync,receipt}=take();
    const manual=new Set([sync[1].index]),after=e.clock;
    const off=adjustClock(after,[sync[1]],false);
    receipt.retime(after,off,manual);
    e.clock=adjustClock(off,[sync[1]]);
    receipt.retime(off,e.clock,manual);
    expect(receipt.restoreTiming(e,score,[],[])?.clock).toEqual(adjustClock(base,[sync[1]]));
    const other=structuredClone(e.clock);
    receipt.retime(other,off,manual);
    expect(receipt.restoreTiming({...e,clock:other},score,[],[])).toBeUndefined();
    expect(receipt.restoreTiming({...e,clock:off},score,[],[])).toBeUndefined();
  });
  it('keeps only the group required by a retained hit or a flam',()=>{
    const {e,base,sync,receipt}=take();
    const retained=kick(8.2,{anchor:8.2,recovery:{peak:8.2,left:8,right:9}});
    retained.selected='kick';
    const run=adjustClock(base,[sync[1]]);
    expect(receipt.restoreTiming(e,score,[retained],[])).toEqual({clock:run,kept:true});
    const pair={id:'n3',choice:'flam' as const,gap:32,strength:88};
    expect(receipt.restoreTiming(e,score,[],[pair])).toEqual({clock:adjustClock(base,[sync[0]]),kept:true});
    expect(receipt.restoreTiming(e,score,[retained],[pair])).toEqual({clock:e.clock,kept:true});
    retained.selected=undefined;
    expect(receipt.restoreTiming(e,score,[retained],[])).toEqual({clock:base,kept:false});
  });
  it('respects previous manual timing and a subsequent batch reset',()=>{
    const {e,base,sync}=take();
    const receipt=new Recommendation({clock:e.clock,sync:[sync[1]]});
    expect(receipt.restoreTiming(e,score,[],[])?.clock).toEqual(adjustClock(base,[sync[0]]));
    const all=new Set(sync.map(f=>f.index));
    receipt.retime(e.clock,base,all);
    expect(receipt.empty).toBe(true);
    expect(receipt.restoreTiming({...e,clock:base},score,[],[])).toBeUndefined();
    expect(recommendedSync({...e,clock:base},score,[],[],all)).toEqual([]);
  });
});

describe('near-periodic recording alignment',()=>{
  const measure=(times:number[],offset=75)=>{
    const peaks=new Float32Array(16000);
    for(const t of times)peaks[Math.round(t*200)+offset]=.8;
    return {hits:times.map(note),peaks};
  };
  it('uses two aligned boundaries and distributed interior evidence on a stable take',()=>{
    const times=Array.from({length:130},(_,i)=>1+i*.5+(i*i%97)*.002);
    const {hits,peaks}=measure(times);
    const source=structuredClone(hits);
    const found=verifiedOffset([...hits,hits[3]],peaks)!;
    expect(found[0].video-found[0].midi).toBeCloseTo(.375);
    expect(hits).toEqual(source);
    peaks[15600]=1;
    expect(verifiedOffset(hits,peaks)).toBeUndefined();
  });
  it('rejects silence, sparse data and repeated clicks even with aligned first and last hits',()=>{
    const {hits,peaks}=measure(Array.from({length:140},(_,i)=>1+i*.5));
    expect(verifiedOffset(hits,peaks)).toBeUndefined();
    expect(verifiedOffset(hits.slice(0,20),peaks)).toBeUndefined();
    expect(verifiedOffset(hits,peaks.fill(0))).toBeUndefined();
    const repeated=measure(Array.from({length:130},(_,i)=>1+i*.5+(i*i%13)*.012));
    expect(verifiedOffset(repeated.hits,repeated.peaks)).toBeUndefined();
  });
});
