import { describe, expect, it } from 'vitest';
import { stereoWindows, stereoAttack } from '../src/stereo-attacks';
import { assess, calibration, precisionProbes, refinePerformance } from '../src/precision-review';
import { reviewTiming, type Evidence } from '../src/attack-review';
import { resonanceAuditions } from '../src/miss-review';
import { type Analysis, type Proposal } from '../src/performance-analysis';
import type { Hit } from '../src/types';

const clock:Evidence['clock']=[{midi:0,video:0},{midi:4,video:4}];
const note=(time:number,instrument:Hit['instrument']='snare',limb=0)=>({
  time,instrument,limb,velocity:87,sourceEventId:'note-'+time+'-'+limb,
} as Hit);
const signal=(ring:number,attack=0,gain=.4)=>Float32Array.from({length:48000},(_,i)=>
  .2*Math.sin(2*Math.PI*ring*i/48000)*Math.exp(-i/48000)+
  (i<24000||!attack?0:gain*Math.cos(2*Math.PI*attack*(i-24000)/48000)*Math.exp(-(i-24000)/1400)));
const read=(x:Float32Array,y=x)=>stereoAttack(stereoWindows([x,y],[.5])[0],true);
const decay=read(signal(153));
const kick=read(signal(0,65));
const snare=read(signal(0,244));
const controls=Array.from({length:48},(_,i)=>({time:2+i/100,m:decay}));
const examples=Array.from({length:5},(_,i)=>({time:3+i/10,example:'snare' as const,m:snare}));
const limits=calibration([...controls,...examples]);
const analysis=(peaks:number[]):Analysis=>({levels:[],pairs:[],proposals:[],
  evidence:{clock,primary:peaks.slice(),weak:[],spectrum:peaks.slice(),learned:[]}});
const reading=(h:Hit,m:typeof kick)=>({time:h.time,note:h,m});

describe('separate recording channels',()=>{
  it('pads file edges, respects fractional positions, and never aliases the decode',()=>{
    const x=Float32Array.of(1,.5,.25),y=x.map(v=>-v);
    const [a,b,c]=stereoWindows([x,y],[0,2.1/48000,3/48000]);
    const k=a[0].length/2;
    expect(Array.from(a[0].slice(k-1,k+4))).toEqual([0,1,.5,.25,0]);
    expect([b[0][k],b[1][k],c[0][k]]).toEqual([.25,-.25,0]);
    a[0][k]=0;
    expect(x[0]).toBe(1);
    expect(stereoWindows([x],[0])[0]).toHaveLength(1);
  });
  it('keeps opposite-polarity attacks but does not promote a one-channel click',()=>{
    const x=signal(153,244);
    const both=read(x,x.map(v=>-v));
    expect(assess(both,'snare',limits).strong).toBe(true);
    expect(assess(read(x,signal(153)),'snare',limits).strong).toBe(false);
    const zero=read(signal(0));
    expect(assess(zero,'tomHigh',limits)).toMatchObject({strong:false,ring:false,kick:false});
    expect(JSON.stringify(zero)).not.toContain('null');
  });
  it('tracks phase continuously and protects re-strikes on the same head',()=>{
    expect(decay.resonance!.tone).toBeCloseTo(152.34,1);
    expect(decay.resonance!.phase).toBeLessThan(.05);
    expect(assess(decay,'tomHigh',limits).ring).toBe(true);
    const renewed=read(signal(153,153));
    expect(assess(renewed,'tomHigh',limits)).toMatchObject({strong:true,ring:false});
    expect(assess({...decay,resonance:{...decay.resonance!,jump:2}},'tomHigh',limits).ring).toBe(false);
  });
  it('requires calibrated level, two aligned peaks and a non-silent attack',()=>{
    const soft=read(signal(0,244,.09));
    expect(assess(soft,'snare',limits).quiet).toBe(true);
    expect(assess(soft,'snare',calibration(examples.slice(0,3))).quiet).toBe(false);
    expect(assess({...soft,edge:{value:30,offset:16},spectrum:{value:8,offset:-16}},'snare',limits).quiet).toBe(false);
    expect(assess(kick,'snare',limits)).toMatchObject({kick:true,snare:false});
    expect(assess(snare,'kick',limits)).toMatchObject({kick:false,snare:true});
  });
});

describe('precision pass',()=>{
  it('keeps reference lists fixed, withdraws a tentative skip, and learns a soft attack',()=>{
    const h=note(1),hits=[note(.92,'snare',1),h,note(1.08,'snare',1)];
    const result=analysis([.92,1.08]);
    const p:Proposal={id:h.sourceEventId!,at:1,anchor:1,hand:0,strength:23,target:'snare',method:'skip'};
    result.proposals.push(p);
    const probes=precisionProbes(new Float32Array(4*16000),hits,result);
    expect(probes.some(v=>v.note===h)).toBe(true);
    const old=structuredClone(result.evidence!);
    refinePerformance(hits,4,result,[...controls,...examples,reading(h,read(signal(0,244,.09)))]);
    expect(result.proposals).toEqual([]);
    expect(result.evidence).toMatchObject({primary:old.primary,spectrum:old.spectrum,weak:old.weak});
    expect(result.levels).toMatchObject([{id:h.sourceEventId,ghost:true}]);
    expect(result.evidence!.learned).toMatchObject([{id:h.sourceEventId,quiet:true,support:'strong'}]);
  });
  it('reserves both clocks, both assignments, chords, and fresh body hits',()=>{
    const h=note(1,'tomHigh'),hits=[note(.92,'tomHigh',1),h,note(1.08,'tomHigh',1)];
    const run=(type:string)=>{
      const r=analysis([.92,1.08]);
      const notes=hits.slice();
      if(type==='strong')r.evidence!.spectrum!.splice(1,0,1);
      if(type==='weak')r.evidence!.weak=[1];
      if(type==='chord')notes.push(note(1,'kick',3));
      if(type==='fine'){
        r.evidence!.clock=[{midi:0,video:0},{midi:1,video:1},{midi:4,video:4}];
        r.evidence!.fine=[{index:1,anchor:1,next:1.04,target:'tomHigh',at:1}];
        r.evidence!.weak=[1.06];
      }
      const m=type==='new'?read(signal(153,210)):decay;
      refinePerformance(notes,4,r,[...(type==='few'?[]:controls),reading(h,m)]);
      return r;
    };
    const r=run('tail');
    expect(r.proposals).toMatchObject([{method:'skip',reason:'ring'}]);
    for(const test of ['strong','weak','chord','new','few','fine'])expect(run(test).proposals,test).toEqual([]);
    for(const weak of [false,true]){
      const score=(moves:Proposal[])=>reviewTiming(r.evidence!,hits,moves,[],weak);
      expect(score(r.proposals).matched).toBe(score([]).matched);
    }
  });
  it('distinguishes hand, foot and both, requiring a free destination',()=>{
    const test=(h:Hit,m:typeof kick,other:Hit[]=[])=>{
      const r=analysis([.8,1.2]);
      refinePerformance([note(.8),h,...other,note(1.2)],4,r,[...controls,reading(h,m)]);
      return r.proposals;
    };
    expect(test(note(1),kick)).toMatchObject([{method:'cross',target:'kick',hand:3}]);
    expect(test(note(1),{...kick,body:.09,bodyRise:12})).toMatchObject([{method:'layer',target:'kick'}]);
    expect(test(note(1,'kick',3),snare)).toMatchObject([{method:'cross',target:'snare',hand:0}]);
    expect(test(note(1),kick,[note(1.09,'kick',3)])).toEqual([]);
    expect(test(note(1),{...kick,channels:1})).toEqual([]);
  });
  it('keeps an ambiguous tom in the individual audition, outside skip proposals',()=>{
    const h=note(1,'tomHigh'),r=analysis([.92,1.08]);
    const m={...decay,resonance:{...decay.resonance!,gain:8}};
    r.evidence!.learned=[{id:h.sourceEventId!,at:1,anchor:.996,instrument:'tomHigh',value:-42,
      support:'partial',quiet:false}];
    refinePerformance([note(.92,'tomHigh',1),h,note(1.08,'tomHigh',1)],4,r,[...controls,reading(h,m)]);
    expect(r.proposals).toEqual([]);
    expect(resonanceAuditions(r.evidence,[])).toMatchObject([{anchor:1,audit:{single:[h.sourceEventId]}}]);
  });
  it('links a masked roll after a cymbal but leaves an isolated subdivision alone',()=>{
    const hits=[note(.65,'crash',1),note(1),note(1.08,'snare',1),note(1.16),note(1.24,'snare',1)];
    const masked={...decay,resonance:undefined,metal:.95,body:.01,bodyRise:1,snap:-2};
    const run=(n:number)=>{
      const r=analysis([.65,1.24]);
      refinePerformance(hits,4,r,[...controls,...hits.slice(1,n+1).map(h=>reading(h,masked))]);
      return r.proposals;
    };
    expect(run(1)).toEqual([]);
    const strokes=run(3);
    expect(strokes).toHaveLength(3);
    expect(strokes.every(p=>p.reason==='wash'&&p.density===hits[1].sourceEventId)).toBe(true);
  });
  it('offers display spacing only with a separate crest matching a neighbour',()=>{
    const h=note(1),hits=[note(.93,'snare',1),h,note(1.07,'snare',1)];
    const test=(crests:number[])=>{
      const r=analysis([.95,1.07]);
      refinePerformance(hits,4,r,[...controls,reading(h,{...snare,edge:{value:3,offset:-5},spectrum:{value:3,offset:-7},crests})]);
      return r.proposals;
    };
    expect(test([])).toEqual([]);
    expect(test([-30])).toEqual([]);
    expect(test([-54])).toMatchObject([{method:'shift',sourceAt:1,at:.994}]);
    expect(h.time).toBe(1);
  });
});
