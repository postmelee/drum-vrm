import { describe, expect, it } from 'vitest';
import { type Evidence } from '../src/attack-review';
import { audioChecks } from '../src/audio-checks';
import { bandReview } from '../src/band-review';
import { moveEntry } from '../src/correction-panel';
import { preservesChoice } from '../src/final-review';
import { safeClock } from '../src/fine-sync';
import type { Analysis, Proposal, Target } from '../src/performance-analysis';
import type { Separation } from '../src/roll-separation';
import { stereoAttack } from '../src/stereo-attacks';
import { comparisons } from '../src/support-peaks';
import { runChecks } from '../src/support-review';
import { fillTomGaps, tomGaps } from '../src/tom-recovery';
import type { Hit } from '../src/types';

const hit=(time:number,instrument:Target='snare',limb=0)=>({
  time,velocity:96,limb,instrument,articulation:'center',sourceEventId:instrument+time,
} as Hit);
const skip=(at:number):Proposal=>({id:'snare'+at,method:'skip',at,anchor:at,target:'snare',hand:0,strength:23});
const band=(time:number)=>({time,hz:145,voice:'tom' as const});
const edge=(time:number,other:number):Separation=>({time,other,ratio:.55,level:.05,votes:3,offsets:[2,-1]});
const clock=(video=1)=>[{midi:0,video:0},{midi:1,video},{midi:5,video:5}] as Evidence['clock'];
const data=(primary:number[],fixed=primary,spectrum=fixed):Evidence=>({
  primary,spectrum,weak:[],fixed,clock:clock(),support:{peaks:[],runs:[]},
});
const limits={controls:40,spectrum:1.3,edge:1.5,levels:new Map<Target,number>([['snare',.2],['tomMid',.16]])};
function run(hits:Hit[],e:Evidence,list:Proposal[]=[],confirm=true){
  const r:Analysis={evidence:e,proposals:list,levels:[],pairs:[]};
  const worker=runChecks(hits,5,r,limits,new Float32Array(0),[])!;
  worker.apply(worker.intervals.map(({time,other})=>confirm?edge(time,other):undefined));
  return r;
}

describe('preserving the same owner on all timing lists',()=>{
  it('protects the unpadded reference on mono recordings and without sufficient controls',()=>{
    for(const support of [undefined,{peaks:[],runs:[]}]){
      const e={...data([2],[1.04],[2]),support};
      const hits=[hit(1),hit(1.09)];
      const r:Analysis={evidence:e,proposals:[skip(1)],pairs:[],levels:[]};
      expect(runChecks(hits,5,r,{...limits,controls:31},new Float32Array(0),[])).toBeUndefined();
      expect(r.proposals).toEqual([]);
      if(!support)expect(audioChecks(e,hits,[],[],[]).scores[3].available).toBe(false);
    }
  });
  it('protects an app-only or reference-only hit even when an adjacent note could claim it',()=>{
    const hits=[hit(1),hit(1.08)];
    for(const e of [data([],[1.035],[2]),data([],[2],[1.035]),data([1.035],[2])]){
      expect(preservesChoice(e,hits,[],[],[skip(1)])).toBe(false);
      expect(run(hits,e,[skip(1)],false).proposals).toEqual([]);
    }
    const e=data([2]);e.support!.peaks=[band(1.035)];
    expect(preservesChoice(e,hits,[],[],[skip(1)])).toBe(false);
  });
  it('reserves a skipped contact on the original clock, even if fine sync would unlink it',()=>{
    const e=data([2],[.96],[2]);e.fine=[{at:1,index:1,anchor:1,next:1.045,target:'snare'}];
    const result=run([hit(1),hit(1.25)],e,[skip(1)],false);
    expect(result.proposals).toHaveLength(0);
    expect(safeClock(e,clock(1.045),[hit(1)],[],[])).toBe(false);
  });
  it('allows a supplemental owner to graduate to three normal matches but forbids transfer',()=>{
    const e=data([1.078]);e.support!.peaks=[band(.98)];
    expect(safeClock(e,clock(1.04),[hit(1)],[],[])).toBe(true);
    expect(safeClock(e,clock(1.04),[hit(.91),hit(1)],[],[])).toBe(false);
    expect(safeClock({...e,fixed:[2]},clock(1.04),[hit(1)],[],[])).toBe(false);
    expect(safeClock(e,clock(1.15),[hit(1)],[],[])).toBe(false);
  });
  it('distinguishes a quiet return from a weak unconfirmed gesture without changing the reference',()=>{
    const e=data([.89,1.2]),hits=[hit(.89),hit(1),hit(1.2)],source=structuredClone(hits);
    const r=run(hits,e,[skip(1)]);
    expect(r.proposals).toHaveLength(0);
    expect(r.levels).toMatchObject([{id:'snare1',ghost:true,value:-60}]);
    expect(e.learned?.[0]).toMatchObject({quiet:true,support:'strong'});
    expect(e.support?.runs).toHaveLength(1);
    expect(preservesChoice(e,hits,[],[],[skip(1)])).toBe(false);
    expect(preservesChoice(e,hits,[],[],[{...skip(1),method:'ghost'}])).toBe(true);
    expect(run(hits,data([.89,1.2]),[skip(1)],false).proposals).toHaveLength(1);
    expect(hits).toEqual(source);
    expect(e.primary).toEqual([.89,1.2]);expect(e.weak).toEqual([]);
  });
});

describe('gaps within tom fills',()=>{
  const notes=[hit(.88,'tomMid',1),hit(1,'tomMid',1),hit(1.2,'tomMid',1)];
  const base=stereoAttack([new Float32Array(10752),new Float32Array(10752)],true);
  const strike={...base,level:.13,bass:.03,spectrum:{value:2,offset:0},edge:{value:2,offset:-1},
    commonRise:{body:6,snap:2,bass:1,head:4},resonance:{...base.resonance!,tone:148,share:.55,jump:.7}};
  it('keeps the written and re-centred readings independent even when they disagree',()=>{
    const e=data([.88,1.2]);e.rolls=[.995];
    const refs=comparisons(e,notes,[],[]);
    const held={...base,level:.04,snap:0,bodyRise:0,resonance:{...base.resonance!,
      tone:148,share:.65,retained:.95,jump:.04,phase:.1,gain:2}};
    const observations=new Map([[1,held]]);
    const checks=bandReview(refs,e,limits,observations);
    expect(checks.times).toEqual([.995]);
    expect(checks.apply()).toEqual([]);
    observations.set(.995,strike);
    e.support!.checks=checks.apply();
    expect(e.support!.checks).toMatchObject([{time:1,near:.995,original:{state:'held'},peak:{state:'rise'}}]);
    const menu=audioChecks(e,notes,[],[],[]);
    expect(menu.select('compare',true)).toHaveLength(1);
    expect(menu.select('fade',true)).toEqual([]);
    expect(menu.scores.map(s=>s.count)).toEqual([2,2,2,2]);
    expect(audioChecks(e,[...notes,hit(1,'kick',3)],[],[],[]).select('compare',true)).toEqual([]);
    const changed=data([.88,1.2]);changed.rolls=[.88];
    expect(bandReview(comparisons(changed,notes,[],[]),changed,limits,observations).times).toEqual([]);
  });
  it('tests both sides of a supplemental peak with an unused hand, rejecting a single flank',()=>{
    const e=data([.88,1,1.2],[.88,1,1.105,1.2]);e.support!.peaks=[band(1.1)];
    expect(tomGaps(comparisons(e,notes,[],[]),e)).toHaveLength(1);
    const r:Analysis={evidence:e,proposals:[],levels:[],pairs:[]};
    const work=runChecks(notes,5,r,limits,new Float32Array(0),[])!;
    expect(work.intervals).toHaveLength(2);
    work.apply([edge(1.1,1),undefined]);
    expect(r.proposals).toEqual([]);
    const result=run(notes,e);
    expect(result.proposals).toMatchObject([{at:1.1,target:'tomMid',hand:0,recovery:{supplemental:true,fixedPeak:1.105}}]);
    const p=result.proposals[0];
    expect(preservesChoice(e,notes,[],[],[p],[p])).toBe(true);
    expect(preservesChoice({...e,support:undefined},notes,[],[],[p],[p])).toBe(false);
    expect(tomGaps(comparisons(e,[...notes,hit(1,'snare')],[],[]),e)).toHaveLength(0);
  });
  it('permits a pedal with a tom, rejects competing hands or pitch evidence, and requires a firm landing',()=>{
    const e=data([.88,1,1.1,1.2]);
    const scan=(h:Hit[],target?:'tomHigh'|'tomMid',score=55,m=strike)=>fillTomGaps(comparisons(e,h,[],[]),e,
      new Map([[1.1,m]]),limits,()=>({target,tomScores:{tomMid:score,tomHigh:51}}));
    expect(scan([...notes,hit(1,'kick',3)])).toHaveLength(1);
    expect(scan([...notes,hit(1,'snare')])).toEqual([]);
    expect(scan(notes,'tomHigh')).toEqual([]);
    expect(scan(notes,undefined,40)).toEqual([]);
    expect(scan(notes,undefined,55,{...strike,channels:1})).toEqual([]);
    const finish=[...notes.slice(0,2),hit(1.2,'crash',1),hit(1.2,'kick',3)];
    expect(scan(finish)).toEqual([]);
    expect(scan(finish,'tomMid')).toHaveLength(1);
    expect(scan(finish.slice(1),'tomMid')).toEqual([]);
    const p:Proposal={id:'extra-1100000',at:1.1,anchor:1.1,target:'tomMid',hand:0,strength:60,method:'roll',
      recovery:{left:1,right:1.2,peak:1.1,fixedPeak:1.1}};
    expect(preservesChoice(e,notes,[],[],[p],[p])).toBe(true);
    expect(preservesChoice({...e,fixed:[.88,1,1.2]},notes,[],[],[p],[p])).toBe(false);
  });
});

describe('timeline checks',()=>{
  it('discloses multiple owners and chords without offering a per-voice edit, and isolates fading solos',()=>{
    const e=data([.96,1.04,1.2],[.96,1.04,1.2],[.96,1.04,1.2,1.5]);
    e.support!.peaks=[band(2)];e.support!.runs=[edge(1.8,1.9)];
    const hits=[hit(.96),hit(1),hit(1.04),hit(1.2),hit(1.5),hit(1.6),hit(1.8),hit(1.9),hit(1.9,'kick',3),hit(2,'tomMid')];
    const view=audioChecks(e,hits,[],[],[1,1.5,1.6,1.8,1.9].map(t=>moveEntry({...skip(t),manual:'unclear'})));
    expect(view.select('fade',true).map(v=>v.anchor)).toEqual([1.6]);
    const overlap=view.select('overlap',false);
    expect(overlap[0].audit?.claims).toHaveLength(2);
    expect(overlap.every(v=>!v.audit?.single.length)).toBe(true);
    expect(view.select('bands',true)[0].audit!.proof![0].band?.hz).toBe(145);
    expect(view.select('runs',false)[0].audit!.anchors).toContain(1.9);
    expect(view.select('different',true)[0].anchor).toBe(1.5);
    expect(view.scores.map(s=>s.peaks)).toEqual([3,4,3,4]);
    expect(audioChecks(e,hits.filter(h=>h.time!==1.9),[],[],[]).select('runs',false)).toEqual([]);
  });
});
