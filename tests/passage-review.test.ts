import { describe,it,expect } from 'vitest';
import { batchFor,moveEntry,toggleBatch,asMove,matchesFilter } from '../src/correction-panel';
import { kickPatterns,reviewMetals,reviewRolls } from '../src/passage-review';
import { analysePerformance,conflictingMoves,safeMove,type Proposal,type Measurement } from '../src/performance-analysis';
import { displayPlan,performancePose,performanceSwings } from '../src/performance-motion';
import { strokeMotions } from '../src/stroke-motion';
import type { SyncPoints } from '../src/two-point-sync';
import type { Hit,PerformancePlan } from '../src/types';

const clock:SyncPoints=[{midi:0,video:0},{midi:32,video:32}];
const hit=(time:number,instrument:Hit['instrument']='snare',limb=0)=>({
  time,sourceEventId:'n'+time+instrument,instrument,limb,velocity:86,target:[0,.8,.6],
} as Hit);
function tone(x:Float32Array,time:number,f:number,decay=190,level=.7){
  for(let i=0;i<1300;i++)x[Math.round(time*16000)+i]+=level*Math.sin(i*f)*Math.exp(-i/decay);
}
const kick=(at:number):Proposal=>({at,id:'extra-'+Math.round(at*1e6),target:'kick',hand:3,strength:88,anchor:at});
describe('repeated offbeats',()=>{
  it('does not lose the quieter kicks after the first 32',()=>{
    const x=new Float32Array(32*16000),notes:Hit[]=[];
    for(let i=0;i<60;i++){
      const t=.5+i*.5;
      notes.push(hit(t,'kick',3));tone(x,t,.026);
      if(i>7&&i<58)tone(x,t+.25,.026);
    }
    const picks=analysePerformance(x,notes,32).proposals.filter(p=>p.pattern);
    expect(picks.length).toBeGreaterThan(32);
    expect(picks.every(p=>p.target==='kick'&&safeMove(p,notes,32,[]))).toBe(true);
  });
  it('batches only repeated subdivisions and preserves explicit choices',()=>{
    const p=[kick(.25),kick(.75),kick(1.25),kick(1.65)];
    kickPatterns(p,[0,.5,1,1.5,2].map(t=>hit(t)));
    const entries=p.map(a=>moveEntry(a));
    const group=batchFor(entries,'pattern');
    expect(group).toHaveLength(3);
    entries[0].selected='kick';
    toggleBatch(group);
    expect(entries.flatMap(asMove)).toHaveLength(3);
    entries[1].batch=false;entries[1].strength=57;
    toggleBatch(group);
    expect(entries.flatMap(asMove).map(m=>m.strength)).toEqual([88,57]);
    expect(batchFor(entries,'ending')).toHaveLength(0);
  });
});
describe('fill review',()=>{
  it('compares recurring runs with independent attacks and leaves quiet sources reviewable',()=>{
    const x=new Float32Array(9*16000),notes:Hit[]=[],p:Proposal[]=[];
    for(const start of [1,5]){
      for(let i=0;i<16;i++){
        const t=start+i*.1;
        if(i!==4)notes.push(hit(t,'snare',i%2));
        if(i!==10)tone(x,t,.101);
      }
    }
    reviewRolls(x,notes,clock,a=>{p.push(a);return true;});
    expect(p.some(a=>a.method==='roll'&&a.repeated&&Math.abs(a.anchor-1.4)<.01)).toBe(true);
    expect(p.some(a=>a.method==='skip'&&a.repeated&&a.at===2)).toBe(true);
    expect(p.filter(a=>a.method==='roll')).toHaveLength(2);
    expect(p.filter(a=>a.method==='skip')).toHaveLength(2);
  });
  it('holds a skipped stick above the head without mutating the source',()=>{
    const h=hit(1),plan={hits:[h],kit:[],duration:2} as unknown as PerformancePlan;
    const skip:Proposal={id:h.sourceEventId!,anchor:1,at:1,target:'snare',hand:0,method:'skip',strength:60};
    expect(safeMove(skip,[h],2,[])).toBe(true);
    expect(safeMove({...skip,at:1.1},[h],2,[])).toBe(false);
    expect(safeMove(skip,[h],2,[{id:skip.id}])).toBe(false);
    expect(matchesFilter(moveEntry(skip),'uncertain')).toBe(true);
    const display=displayPlan(plan,[skip]);
    expect(display.hits).toHaveLength(0);expect(plan.hits).toHaveLength(1);
    const swings=performanceSwings(display,{moves:[skip],accents:[]},plan);
    const pose=new Float32Array(77);pose.set([0,1.2,0,0,.9,0,0,.9,.3,0,.8,.6]);pose[60]=1;
    expect(performancePose(pose,swings,1)[10]).toBeGreaterThan(.9);
    expect(performancePose(pose,swings,1.3)).toBe(pose);
  });
  it('checks occupancy for added strokes and preserves original contacts',()=>{
    const roll:Proposal={...kick(1),method:'roll',target:'snare',hand:0};
    expect(safeMove(roll,[hit(.92)],2,[])).toBe(false);
    expect(safeMove(roll,[hit(.92,'tomLow',1)],2,[])).toBe(true);
    expect(conflictingMoves(roll,{...roll,id:'b',at:1.08})).toBe(true);
    expect(conflictingMoves(roll,{...roll,id:'b',hand:1,at:1.08})).toBe(false);
    const p={hits:[hit(1)]} as PerformancePlan;
    const edits=[{id:p.hits[0].sourceEventId!,choice:'flam' as const,gap:50,scoreGap:92,strength:54}];
    expect(strokeMotions(p,edits)[0].gap).toBe(92);
    expect(edits[0].gap).toBe(50);
  });
});
describe('independent high-frequency channel',()=>{
  it('recovers overlapping metal dynamics and proposes an unscored hat over a kick',()=>{
    const x=new Float32Array(10*16000),notes:Hit[]=[],p:Proposal[]=[],levels:Measurement[]=[];
    for(let i=1;i<=8;i++){
      notes.push(hit(i,'kick',3));tone(x,i,.025,420);
      if(i!==5)notes.push(hit(i,'hihat',0));
      tone(x,i,2.25,450,.4+i*.04);
    }
    reviewMetals(x,notes,clock,a=>{p.push(a);return true;},levels);
    expect(levels).toHaveLength(7);
    expect(levels.at(-1)!.value).toBeGreaterThan(levels[0].value);
    expect(p).toMatchObject([{at:5,target:'hihat',method:'metal'}]);
    expect(safeMove(p[0],notes,10,[])).toBe(true);
    expect(safeMove({...p[0],target:'snare'},notes,10,[])).toBe(false);
    expect(safeMove({...p[0],method:undefined},notes,10,[])).toBe(false);
    reviewMetals(x.fill(0),notes,clock,()=>{throw Error('silence');});
  });
});
