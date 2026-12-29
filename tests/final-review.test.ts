import { describe, expect, it } from 'vitest';
import { dualTiming, sameOwners, type Evidence } from '../src/attack-review';
import { asMove, batchFor, chooseRecovery, matchesFilter, mergeReview, moveEntry, phraseFor } from '../src/correction-panel';
import { adjustClock } from '../src/fine-sync';
import { alignedRecovery, chooseHands, finalReview, preservesChoice, vacantPeaks } from '../src/final-review';
import { audition, manualOmission, reviewEntries } from '../src/miss-review';
import { type Analysis, type Proposal, type Target } from '../src/performance-analysis';
import { calibration, refinePerformance, type Reading } from '../src/precision-review';
import { stereoAttack, type Observation } from '../src/stereo-attacks';
import { reviewClip } from '../src/stroke-playback';
import type { Hit } from '../src/types';
import { recoveredVoice, renewedBand, voiceProfile } from '../src/voice-evidence';

const base=stereoAttack([new Float32Array(10752),new Float32Array(10752)],true);
const hit=(time:number,instrument:Target='snare',limb=0)=>({
  time,sourceEventId:String(time),instrument,limb,velocity:85,articulation:'center',
} as Hit);
const quiet:Observation={...base,level:.02,bodyRise:-3,bassRise:-2,snap:-3};
const attack:Observation={...quiet,level:.18,edge:{offset:-1,value:2},spectrum:{offset:0,value:2},
  commonRise:{bass:-3,head:3,body:7,snap:2},body:.64,bodyRise:9,metal:.09,
  resonance:{...base.resonance!,tone:230,share:.36,jump:1,phase:2,gain:8}};
const foot:Observation={...attack,commonRise:{...attack.commonRise,bass:8},bass:.73,bassRise:10,bassHz:66,body:.11,snap:-3};
const tom:Observation={...attack,resonance:{...attack.resonance!,tone:135},body:.09,snap:-2};
const controls:Reading[]=Array.from({length:36},(_,i)=>({time:i/100,m:base}));
const scans:Reading[]=[...controls,...(['kick','snare','tomHigh'] as const).flatMap(example=>
  Array.from({length:5},(_,j)=>({example,time:3+j*.5,m:example==='kick'?foot:example==='snare'?attack:tom})))];
const l=calibration(scans),profile=voiceProfile(scans);
const evidence=(primary:number[],spectrum=primary):Evidence=>({primary,spectrum,weak:[],
  clock:[{midi:0,video:0},{midi:6,video:6}],precision:{controls:l.controls,edge:l.edge,spectrum:l.spectrum,checks:[]}});
function run(hits:Hit[],e:Evidence,observe:(time:number)=>Observation,proposals:Proposal[]=[]){
  const result:Analysis={evidence:e,levels:[],proposals,pairs:[]};
  const snapshot=structuredClone([e.primary,e.weak,e.doubles,e.spectrum,e.clock,hits]);
  const job=finalReview(hits,6,result,scans,[])!;
  job.apply(job.times.map(time=>({time,m:observe(time)})));
  expect([e.primary,e.weak,e.doubles,e.spectrum,e.clock,hits]).toEqual(snapshot);
  return result;
}

describe('instrument and stereo evidence',()=>{
  it('measures the weaker channel independently, even when polarity cancels in mono',()=>{
    const pulse=new Float32Array(10752);
    for(let i=pulse.length/2;i<pulse.length;i++)pulse[i]=.2*Math.sin(i*2*Math.PI*68/48000);
    const one=stereoAttack([pulse,new Float32Array(pulse.length)]);
    const two=stereoAttack([pulse,pulse.map(t=>-t)]);
    expect(one.bassRise).toBeGreaterThan(8);
    expect(one.commonRise.bass).toBe(0);
    expect(two.commonRise.bass).toBeGreaterThan(8);
  });
  it('protects a bass re-attack without a bright snap but requires two agreeing bands for additions',()=>{
    const bass={...foot,spectrum:{offset:0,value:.8}};
    expect(renewedBand(bass,'kick',l)).toBe(true);
    expect(renewedBand(bass,'snare',l)).toBe(false);
    expect(recoveredVoice(bass,l,profile)).toBeUndefined();
    const note=hit(1,'kick',3);
    const a:Analysis={evidence:evidence([.8,1.2]),levels:[],pairs:[],proposals:[
      {at:1,id:'1',anchor:1,target:'kick',strength:23,method:'skip',hand:3}]};
    refinePerformance([hit(.8),note,hit(1.2)],6,a,[...scans,{time:1,note,m:bass}]);
    expect(a.proposals).toEqual([]);
  });
  it('uses an independent voice profile and rejects sparse, conflicting and one-sided candidates',()=>{
    expect(profile).toEqual({snare:230,kick:66});
    expect(recoveredVoice(foot,l,profile)).toBe('kick');
    expect(recoveredVoice(attack,l,profile)).toBe('snare');
    for(const m of [{...attack,channels:1},{...attack,level:0},
      {...attack,commonRise:{...attack.commonRise,body:0}},
      {...attack,spectrum:{offset:10,value:2}},{...attack,resonance:{...tom.resonance!,tone:150}}])
      expect(recoveredVoice(m,l,profile)).toBeUndefined();
    expect(recoveredVoice(attack,l,voiceProfile(scans.filter(v=>v.example!=='snare')))).toBeUndefined();
    expect(recoveredVoice(foot,{...l,controls:31},profile)).toBeUndefined();
    expect(finalReview([],5,{evidence:evidence([1]),pairs:[],levels:[],proposals:[]},[],[])).toBeUndefined();
  });
  it('keeps ordered soft tom evidence separate from a continuing resonance and both score references',()=>{
    const e=evidence([.6,1.6],[.6,1.02,1.6]);
    e.rolls=[.997,1.27];
    const held={...tom,bodyRise:-4,spectrum:{offset:1,value:.7},resonance:{
      ...tom.resonance!,share:.78,jump:.16,phase:1.25,retained:.85,gain:7}};
    const r=run([hit(.6),hit(1,'tomHigh'),hit(1.27,'tomHigh'),hit(1.6)],e,
      time=>time===1?{...tom,level:.032}:held);
    expect(e.precision?.bands).toMatchObject([{id:'1',quiet:true,roll:.997}]);
    expect(r.levels).toMatchObject([{id:'1',ghost:true}]);
    expect(r.proposals).toMatchObject([{id:'1.27',manual:'held'}]);
    expect(e.weak).toEqual([]);
  });
});

describe('final clock and gap recovery',()=>{
  it('requires two free references, assigned neighbours and a valid part of the song',()=>{
    const hits=[hit(1),hit(1.8)];
    const e=evidence([.5,1,1.12,1.3,1.55,1.8,2.1],[.5,1,1.12,1.31,1.57,1.8,2.1]);
    e.doubles=[{first:1,second:1.09,gap:90}];
    const gaps=vacantPeaks(dualTiming(e,hits,[],[]),e);
    expect(gaps.map(g=>g.time)).toEqual([1.12,1.3]);
    expect(run(hits,e,()=>foot).proposals).toHaveLength(1);
    expect(run([hit(1),hit(3)],evidence([1,1.5,3]),()=>foot).proposals).toEqual([]);
    expect(run(hits,evidence([1,1.5,1.8],[1,1.6,1.8]),()=>foot).proposals).toEqual([]);
    const conditional=evidence([1,1.8],[1,1.1,1.8]);
    conditional.doubles=[{first:1,second:1.1,gap:100}];
    expect(run(hits,conditional,()=>attack).proposals).toEqual([]);
  });
  it('inverts the selected clock and holds a displaced kick until the matching sync is active',()=>{
    const e=evidence([1,1.35,1.65]);
    e.clock=[{midi:0,video:0},{midi:1,video:1},{midi:1.6,video:1.6},{midi:3,video:3}];
    e.fine=[{at:1.6,anchor:1.6,index:2,next:1.65,target:'snare'}];
    const hits=[hit(1),hit(1.6)];
    const a=run(hits,e,()=>foot);
    const p=a.proposals[0],clock=adjustClock(e.clock,e.fine);
    expect(p.at).toBeCloseTo(1.323077,6);
    expect(p.hand).toBe(3);
    expect(alignedRecovery(p,e.clock)).toBe(false);
    expect(preservesChoice(e,hits,[],[],[p],[p])).toBe(false);
    expect(preservesChoice({...e,clock},hits,[],[],[p],[p])).toBe(true);
  });
  it('reserves the second hand, assigns both crests and retains the original soft return',()=>{
    const notes=[hit(1),hit(1.6),hit(1.75)];
    const e=evidence([1,1.32,1.51,1.75]);
    e.rolls=[1.6];
    const a=run(notes,e,()=>attack);
    const extras=a.proposals.filter(p=>p.recovery);
    expect(extras).toMatchObject([{at:1.32,hand:0},{at:1.51,hand:1}]);
    expect(extras[1].recovery?.group).toBe(extras[0].id);
    const entries=extras.map(p=>moveEntry(p)),group=phraseFor(entries,entries[1]);
    expect(group).toHaveLength(2);
    chooseRecovery(group,'flam');
    expect(entries.flatMap(asMove).every(m=>m.method==='roll'&&!('recovery' in m))).toBe(true);
    expect(dualTiming(e,notes,entries.flatMap(asMove),[])[0].times.map(t=>Math.round(t*1e6)))
      .toEqual([1000000,1320000,1510000,1600000,1750000]);
    chooseRecovery(group,'double');
    expect(entries.flatMap(asMove).map(m=>[m.method,m.strength])).toEqual([['roll',23],['roll',23]]);
    chooseRecovery(group,'original');
    expect(entries.flatMap(asMove)).toEqual([]);
    expect(reviewClip(.4,.12,{duration:.7} as AudioBuffer,.7,.65).length).toBeCloseTo(.7);
  });
  it('can revise the first sticking when a greedy hand choice would lose the second hit',()=>{
    const choice=(at:number,hand:0|1):Proposal=>({at,anchor:at,hand,id:String(at),target:'snare',method:'roll',strength:60});
    const groups=[[choice(1,0),choice(1,1)],[choice(1.08,0)]];
    expect(chooseHands(groups,p=>p.hand===0?.3:.12).map(p=>p.hand)).toEqual([1,0]);
    expect(chooseHands(groups,()=>.08)).toEqual([]);
  });
});

describe('explicit review and ownership',()=>{
  it('withholds silent, shared, chord, renewed and paired notes from manual omissions',()=>{
    const notes=[hit(1),hit(1.2),hit(1.4),hit(1.6),hit(1.6,'kick',3),hit(1.8),hit(1.9),hit(2)];
    const e=evidence([1,1.94,2]);
    e.renewed=[1.4];
    const a=run(notes,e,t=>t===1.8?base:quiet);
    expect(a.proposals).toMatchObject([{id:'1.2',manual:'unclear',method:'skip'}]);
    const entry=moveEntry(a.proposals[0]);
    expect(matchesFilter(entry,'revisit')).toBe(true);
    expect(matchesFilter(entry,'density')).toBe(false);
    expect(batchFor([entry],'revisit')).toEqual([]);
    const audit=reviewEntries('both',e,notes,[],[],new Set(),false,[]).find(v=>v.at===1.2)!.audit!;
    const {changes}=audition(audit,true,[entry],notes,[],{accents:[],moves:[]},[]);
    expect(changes.moves).toEqual([]);
    expect(changes.accents).toMatchObject([{id:'1.2',value:-45}]);
    expect(asMove(entry)).toEqual([]);
    const pair={id:'1.2',at:1.2,anchor:1.2,strength:50,gap:35,choice:'original' as const};
    const r={evidence:e,levels:[],pairs:[pair],proposals:[] as Proposal[]};
    const job=finalReview(notes,6,r,scans,[])!;
    job.apply(job.times.map(time=>({time,m:quiet})));
    expect(r.proposals.some(p=>p.id==='1.2')).toBe(false);
  });
  it('offers a side-only rise for individual listening without learning it as stereo',()=>{
    const m={...quiet,snap:5,sides:[[attack.edge,base.edge],[attack.spectrum,base.spectrum]]};
    const e=evidence([1,1.4]);
    const a=run([hit(1),hit(1.2),hit(1.4)],e,()=>m);
    expect(a.proposals).toMatchObject([{manual:'side'}]);
    expect(e.precision?.bands).toEqual([]);
  });
  it('rejects a closer new owner even if a count-only check would pass',()=>{
    const e=evidence([1]),notes=[hit(.962)],next=[...notes,hit(1)];
    const a=dualTiming(e,notes,[],[]),b=dualTiming(e,next,[],[]);
    expect(a[0].matched).toBe(b[0].matched);
    expect(sameOwners(a,b)).toBe(false);
    expect(preservesChoice(e,next,[],[],[{id:'1',target:'snare',hand:0,at:1,strength:23,method:'skip'}])).toBe(false);
  });
  it('groups neighbouring claims across a continuous run without sharing a peak or softening its owner',()=>{
    const notes=[hit(.96),hit(1),hit(1.15),hit(1.3),hit(1.46),hit(1.5),hit(1.96),hit(2)];
    const e=evidence([1,1.15,1.3,1.5,2]);
    const review=reviewEntries('shared',e,notes,[],[],new Set(),true,[]);
    expect(review.map(e=>e.audit?.size)).toEqual([2,1]);
    expect(review[0].audit?.claims).toEqual([{time:.96,owner:1,peak:1},{time:1.46,owner:1.5,peak:1.5}]);
    expect(review[0].audit?.single).toEqual([]);
    expect(manualOmission(review[0],[],notes,4)).toBeUndefined();
  });
  it('keeps a saved soft addition and its selected hand on reanalysis, without serializing proof data',()=>{
    const a=run([hit(1),hit(1.4)],evidence([1,1.2,1.4]),()=>attack);
    const p=a.proposals[0];
    const selected={...asMove(moveEntry(p,p))[0],strength:23,hand:p.otherHand!};
    const old=moveEntry({...selected,anchor:NaN},selected);
    const [entry]=mergeReview(a,[old]);
    expect(entry.proposal?.anchor).toBe(1.2);
    expect(entry.proposal?.otherHand).toBe(p.hand);
    expect(entry.soft).toBe(true);
    expect(asMove(entry)).toEqual([selected]);
  });
});
