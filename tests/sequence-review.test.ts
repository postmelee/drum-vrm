import { describe, expect, it } from 'vitest';
import { sequenceReview, lowDecay } from '../src/sequence-review';
import { assess, calibration, refinePerformance, sideAttack, type Reading } from '../src/precision-review';
import { stereoAttack, type Observation } from '../src/stereo-attacks';
import { reviewTiming } from '../src/attack-review';
import { expandMoves } from '../src/motion-sequence';
import { reviewMisses } from '../src/miss-review';
import type { Analysis, Target } from '../src/performance-analysis';
import type { Hit } from '../src/types';

const note=(time:number,instrument:Target='tomMid',limb=0,id=String(time))=>({
  time,instrument,limb,velocity:85,sourceEventId:id,articulation:'center',
} as Hit);
const base=stereoAttack([new Float32Array(10752),new Float32Array(10752)],true);
const tail:Observation={...base,bass:.64,bassRise:-1,bodyRise:-1,snap:-2,level:.04,
  resonance:{...base.resonance!,share:.5,tone:135}};
const attack:Observation={...tail,bass:.05,level:.31,bodyRise:10,snap:8,
  edge:{offset:-1,value:3},spectrum:{offset:1,value:3}};
const kick:Observation={...attack,bass:.82,bassRise:10,bassHz:65};
const controls:Reading[]=Array.from({length:40},(_,i)=>({time:i/100,m:base}));
const scans:Reading[]=[...controls,...(['snare','kick','tomMid'] as const).flatMap(example=>
  Array.from({length:5},(_,i)=>({time:i,example,m:attack})))];
const limits=calibration(scans);
const result=(peaks:number[],spectrum=peaks):Analysis=>({pairs:[],proposals:[],levels:[],evidence:{
  primary:peaks,weak:[],spectrum,clock:[{midi:0,video:0},{midi:8,video:8}],
  precision:{...limits,checks:[]}}});
const reading=(note:Hit,m:Observation)=>({time:note.time,note,m});
function run(hits:Hit[],r:Analysis,measured:Reading[],observe:(t:number)=>Observation=()=>tail,x=new Float32Array(0)){
  const prior=structuredClone(r.evidence);
  const job=sequenceReview(x,hits,8,r,[...scans,...measured])!;
  job.apply(job.times.map(time=>({time,m:observe(time)})));
  expect(r.evidence).toMatchObject(prior!);
  return r.proposals;
}

describe('independent stereo evidence',()=>{
  it('uses calibrated low decay and rejects renewed, silent, mono, and uncalibrated tails',()=>{
    expect(lowDecay(tail,'kick',limits)).toBe(true);
    expect(lowDecay(tail,'tomMid',limits)).toBe(true);
    for(const m of [kick,{...tail,bassRise:2},{...tail,bodyRise:2},{...tail,snap:1},
      {...tail,level:0},{...tail,channels:1},{...tail,edge:attack.edge}]){
      expect(lowDecay(m,'kick',limits)).toBe(false);
    }
    expect(lowDecay(tail,'tomHigh',limits)).toBe(false);
    expect(lowDecay(tail,'kick',{...limits,controls:31})).toBe(false);
    expect(lowDecay(tail,'snare',limits)).toBe(false);
  });
  it('uses channel imbalance as a veto, never a positive label or a new reference',()=>{
    const m={...tail,snap:7,sides:[[attack.edge,base.edge],[attack.spectrum,base.spectrum]]};
    expect(sideAttack(m,'snare',limits)).toBe(true);
    expect(assess(m,'snare',limits)).toMatchObject({strong:false,partial:true});
    expect(sideAttack({...m,sides:[[attack.edge,base.edge],[base.spectrum,attack.spectrum]]},'snare',limits)).toBe(false);
    const h=note(1,'snare'),r=result([.9,1.1]);
    r.proposals.push({id:'1',anchor:1,at:1,target:'snare',hand:0,strength:23,method:'skip'});
    refinePerformance([note(.9),h,note(1.1)],8,r,[...scans,reading(h,m)]);
    expect(r.proposals).toEqual([]);
    expect(r.evidence?.primary).toEqual([.9,1.1]);
    expect(r.evidence?.learned).toBeUndefined();
  });
  it('requires two anchors and preserves assigned or guarded decays',()=>{
    const h=note(1,'kick',3),hits=[note(.8),h,note(1.2)];
    const go=(r:Analysis)=>run(hits,r,[reading(h,tail)]);
    expect(go(result([.8,1.2]))).toMatchObject([{method:'skip',reason:'decay'}]);
    for(const peaks of [[1.2],[.8],[.8,1.02,1.2]])expect(go(result(peaks))).toEqual([]);
    const r=result([.8,1.2]);
    r.evidence!.guard=[1.01];
    expect(go(r)).toEqual([]);
    expect(sequenceReview(new Float32Array(0),hits,8,r,controls.slice(0,31))).toBeUndefined();
  });
});

describe('phrase decisions',()=>{
  it('checks a chord once without identifying an instrument or promoting it to a peak',()=>{
    const hits=[note(.9),note(1,'snare'),note(1,'kick',3,'k'),note(1.1)];
    const r=result([.90,1.10]);
    expect(run(hits,r,[],()=>attack)).toEqual([]);
    expect(r.evidence!.precision?.residual).toEqual([{time:1,signal:'both'}]);
    expect(reviewMisses(r.evidence!,hits,[],[],true)).toEqual([]);
    expect(reviewMisses(r.evidence!,hits,[],[],false)).toMatchObject([{ids:['1','k']}]);
  });
  it('offers one high tom only between two unsupported alternating strokes',()=>{
    const hits=[note(.9),note(1,'tomHigh',1),note(1.09,'tomHigh'),note(1.19)];
    const r=result([.90,1.048,1.19],[.90,1.042,1.19]);
    const moves=run(hits,r,[],t=>Math.abs(t-1.045)<.01?attack:tail);
    expect(moves).toMatchObject([{id:'1',target:'tomHigh',hand:1,sequence:{kind:'single',others:['1.09']}}]);
    for(const weak of [true,false])expect(reviewTiming(r.evidence!,hits,moves,[],weak)).toMatchObject({total:3,matched:3});
    expect(run(hits,result([.9,1.045,1.19]),[],()=>attack)).toEqual([]);
    expect(run(hits,result([.9,1,1.09,1.19]),[],()=>attack)).toEqual([]);
    expect(run(hits,result([.9,1.045,1.19]),[],()=>tail)).toEqual([]);
  });
  it('rescues two consecutive kicks and protects a subsequent snare pair',()=>{
    const hits=[note(.8),note(1,'kick',3),note(1.09,'kick',3),note(1.18,'snare'),note(1.37,'snare')];
    const refs=[.8,1.18,1.265,1.37,1.41];
    const r=result(refs,[.8,1.18,1.37]);
    r.pairs=[{id:'1.37',at:1.37,anchor:1.37,choice:'original',gap:40,strength:60}];
    const m=[reading(hits[1],tail),reading(hits[2],tail),reading(hits[3],kick)];
    const moves=run(hits,r,m,()=>kick);
    expect(moves).toMatchObject([{sequence:{kind:'kicks',second:1.265}}]);
    expect(expandMoves(moves,hits).map(h=>[h.at,h.method])).toEqual([[1.18,'shift'],[1.265,'shift'],[1.18,'skip']]);
    expect(reviewTiming(r.evidence!,hits,moves,[{...r.pairs[0],choice:'flam'}],true)).toMatchObject({matched:5,total:5});
    expect(run(hits,result(refs),m,()=>attack).some(p=>p.sequence)).toBe(false);
    expect(run(hits,result(refs),[...m.slice(0,2),reading(hits[3],attack)],()=>kick).some(p=>p.sequence)).toBe(false);
  });
  it('requires repeated quiet patterns with matching context, spacing and pitch',()=>{
    const part=(a:number)=>[note(a-.16,'snare'),note(a),note(a,'tomMid',0,'copy'+a),note(a+.09),note(a+.18,'crash')];
    const first=part(1),second=part(5);
    const r=()=>result([.84,1.18,4.84,5.18]);
    const go=(pick:(t:number)=>Observation,group=second)=>run([...first,...group],r(),[],pick);
    const ring={...tail,bass:.13};
    const old=r();
    old.proposals.push({id:'copy1',method:'merge',target:'tomMid',hand:0,at:1,anchor:1,strength:55});
    const both=run([...first,...second],old,[],()=>ring);
    expect(both).toHaveLength(2);
    expect(both.map(p=>p.sequence?.kind)).toEqual(['rest','rest']);
    expect(expandMoves(both,[...first,...second]).map(p=>p.method)).toEqual(['skip','merge','skip','skip','merge','skip']);
    expect(go(()=>ring,[])).toEqual([]);
    expect(go(t=>t===5?attack:ring)).toEqual([]);
    expect(go(t=>t<4?ring:{...ring,resonance:{...ring.resonance!,tone:180}})).toEqual([]);
    expect(go(()=>ring,[...second.slice(0,4),note(5.18,'ride')])).toEqual([]);
  });
  it('uses a take-local tom vote and two unused peaks for a slowing roll',()=>{
    const x=new Float32Array(8*16000);
    const hits=Array.from({length:12},(_,i)=>note(.25+i*.16,i<6?'tomMid':'tomHigh'));
    hits.push(note(3),note(3.46));
    const refs=hits.map(h=>h.time).concat(3.18).sort((a,b)=>a-b);
    for(const t of refs){
      const hz=t>1.1&&t<3?325:150;
      for(let j=0;j<1200;j++)x[Math.round(16000*t)+j]=Math.cos(2*Math.PI*j*hz/16000)*Math.exp(-j/600);
    }
    expect(run(hits,result(refs),[],()=>attack,x)).toMatchObject([{reason:'slow',at:3.18,target:'tomMid',hand:1,otherHand:0}]);
    expect(run(hits,result(refs),[],()=>tail,x)).toEqual([]);
    expect(run(hits,result(refs,refs.filter(t=>t!==3.18)),[],()=>attack,x)).toEqual([]);
    expect(run(hits,result(refs),[],()=>attack)).toEqual([]);
  });
});
