import { nearest, reviewTiming, type Evidence } from './attack-review.ts';
import { adjustClock } from './fine-sync.ts';
import { tomClassifier } from './phrase-analysis.ts';
import { assess, calibration, reservations, sideAttack, type Limits, type Precision, type Reading } from './precision-review.ts';
import { groupSkips } from './run-review.ts';
import { tempoTime } from './tempo-sync.ts';
import { conflictingMoves, safeMove, type Analysis, type Proposal, type Target } from './performance-analysis.ts';
import { sequenceIds } from './motion-sequence.ts';
import type { Observation } from './stereo-attacks';
import type { StrokeNote } from './stroke-analysis';

type Note=StrokeNote & {velocity:number};
type Frame={time:number;notes:Note[]};
type Measured={time:number;m:Observation};
const close=(v:number[],t:number,d:number)=>Math.abs(v[nearest(v,t)]-t)<=d+1e-9;
const tom=(s:string)=>s.startsWith('tom');
const solo=(f:Frame)=>f.notes.length===1;
const pulse=(time:number,m:Observation)=>time+(m.edge.offset+m.spectrum.offset)/2000;
const sourceTime=(e:Evidence,t:number)=>Math.round(tempoTime(t,e.clock,'video')*1e6)/1e6;
const strength=(m:Observation,i:Target,l:Limits)=>Math.round(Math.min(96,Math.max(28,76*m.level/(l.levels.get(i)??m.level))));

// A low-frequency tail can be loud. Reject a cancellation in one channel,
// an actual new bass pulse and uncalibrated sounds, including digital silence.
export function lowDecay(m:Observation,i:Target,l:Limits){
  const a=assess(m,i,l);
  return (tom(i)||i==='kick')&&l.controls>=32&&m.channels>=2&&!a.partial&&
    m.bass>=.5&&m.bassRise<1.5&&m.snap<0&&m.bodyRise<1.5&&m.level>.001&&
    (a.relativeDb??0)<=-5;
}

function timeline(hits:Note[],e:Evidence){
  const frames:Frame[]=[];
  for(const h of hits){
    const time=tempoTime(h.time,e.clock,'midi');
    const prev=frames.at(-1);
    if(prev&&time===prev.time)prev.notes.push(h);else frames.push({time,notes:[h]});
  }
  return frames;
}

function scores(e:Evidence,hits:Note[],result:Analysis){
  const pairs=result.pairs.map(p=>({...p,choice:'flam' as const}));
  const clocks=[e.clock];
  if(e.fine?.length)clocks.push(adjustClock(e.clock,e.fine));
  return clocks.flatMap(clock=>[false,true].map(weak=>{
    const ref=weak?{...e,clock}:{...e,clock,primary:e.spectrum!};
    return reviewTiming(ref,hits,result.proposals,pairs,weak);
  }));
}

// Keep every existing *peak*. A maximum-cardinality tie can otherwise
// make a quiet hit disappear and exchange it for a neighbouring loud one.
export function keepsPeaks(before:ReturnType<typeof scores>,after:ReturnType<typeof scores>){
  return before.every((r,k)=>{
    const kept=new Set(after[k].assignment.values());
    return [...r.assignment.values()].every(j=>kept.has(j));
  });
}

type Repeat={frames:Frame[];signature:string;steps:number[];tone:number;proposal:Proposal};
function recurring(a:Repeat,b:Repeat){
  return Math.abs(a.frames[0].time-b.frames[0].time)>2&&a.signature===b.signature&&
    Math.abs(Math.log(a.tone/b.tone))<.12&&a.steps.every((d,i)=>Math.abs(Math.log(d/b.steps[i]))<.18);
}

// Additional stereo reads are requested only for an unresolved pattern.
// Neither a probe nor a newly synthesized display contact is a reference.
export function sequenceReview(x:Float32Array,source:Note[],duration:number,result:Analysis,scans:Reading[]){
  const e=result.evidence;
  if(!e?.spectrum?.length||!e.precision||e.precision.controls<32||!scans.length)return;
  const l=calibration(scans);
  if(l.controls<32)return;
  const hits=source.slice().sort((a,b)=>a.time-b.time);
  const frames=timeline(hits,e);
  const fixed=adjustClock(e.clock,e.fine??[]);
  const {protectedTimes,stealsPeak}=reservations(hits,result);
  const original=result.proposals.slice();
  const before=scores(e,hits,result);
  const [b,w]=before;
  const owned=before.map(r=>new Set([...r.assignment.values()].map(j=>r.reference[j])));
  const free=(p:number)=>!owned.some(used=>used.has(p));
  const soft=[...e.primary,...e.weak].sort((a,b)=>a-b);
  const forbidden=new Set([...result.pairs,...original.filter(p=>p.method!=='merge'),
    ...(e.learned??[]).filter(p=>p.support==='strong')].map(p=>p.id));
  const eligible=(f:Frame)=>f.notes.every(h=>h.sourceEventId&&!forbidden.has(h.sourceEventId)&&h.limb!==null&&
    Math.abs(tempoTime(h.time,fixed,'midi')-f.time)<.008);
  const blank=(f:Frame)=>eligible(f)&&!protectedTimes.has(f.notes[0].time)&&
    !close(b.reference,f.time,.05)&&!close(w.reference,f.time,.05)&&!close(e.guard??[],f.time,.03);
  const supported=(t:number)=>close(b.reference,t,.05)&&close(w.reference,t,.05);
  const anchored=(time:number,dir:number)=>{
    const i=nearest(b.times,time);
    return [1,2,3,4,5].some(j=>{
      const t=b.times[i+dir*j];
      return Math.abs(time-t)<=.60&&supported(t);
    });
  };
  const probes=new Set<number>(),seen=new Map<number,Observation>();
  for(const v of scans)if(v.note&&v.m.channels>=2)seen.set(v.time,v.m);
  function request(times:number[]){
    const needed=times.filter(t=>!seen.has(t)&&!probes.has(t));
    if(probes.size+needed.length>256)return false;
    for(const t of needed)probes.add(t);
    return true;
  }
  const center=(time:number,i:Target)=>{
    const m=seen.get(time);
    if(!m||m.channels<2||!assess(m,i,l).strong||Math.max(Math.abs(m.edge.offset),Math.abs(m.spectrum.offset))>=16)return;
    return {m,anchor:pulse(time,m)};
  };
  const pending:Proposal[]=[],repeats:Repeat[]=[];
  const finish:(()=>void)[]=[];
  const decays=new Map<number,Proposal>();
  for(const f of frames){
    const h=f.notes[0],time=f.time,m=seen.get(time);
    if(!m||!solo(f)||!blank(f)||!lowDecay(m,h.instrument,l))continue;
    decays.set(time,{id:h.sourceEventId!,at:h.time,anchor:time,target:h.instrument,hand:h.limb as Proposal['hand'],
      strength:23,method:'skip',reason:'decay'});
  }
  for(let i=1;i+2<frames.length;i++){
    const left=frames[i-1],a=frames[i],z=frames[i+1],right=frames[i+2];
    const gap=z.time-a.time,h=a.notes[0],k=z.notes[0],target=h.instrument;
    if(gap<.055||gap>.15||!eligible(a)||!eligible(z))continue;
    const start=h.time,end=k.time,id=h.sourceEventId!,hand=h.limb as Proposal['hand'];
    // Redistribute two pedal contacts only if both written slots have
    // decayed, the later snare has a kick body, and a separate bass pulse
    // follows it. A layered snare remains a reversible user choice.
    if(target==='kick'&&k.instrument==='kick'&&decays.has(a.time)&&decays.has(z.time)&&
       solo(right)&&right.notes[0].instrument==='snare'&&eligible(right)&&supported(right.time)&&anchored(a.time,-1)){
      const snare=right.notes[0],one=seen.get(right.time);
      const second=soft[nearest(soft,right.time+gap)];
      const next=frames[i+3]?.time;
      if(one&&assess(one,'snare',l).kick&&assess(one,'snare',l).strong&&
         Math.abs(second-right.time-gap)<gap*.32&&second-right.time>=.055&&next-second>=.05&&
         free(second)&&!stealsPeak(second)&&request([second]))finish.push(()=>{
        const two=center(second,'kick');
        if(!two||!assess(two.m,'kick',l).kick||Math.abs(Math.log(two.m.bassHz/one.bassHz))>.20)return;
        pending.push({id,at:snare.time,anchor:right.time,hand,target,method:'sequence',
          strength:strength(one,'kick',l),sequence:{kind:'kicks',start,end:snare.time,
            others:[k.sourceEventId!,snare.sourceEventId!],second:sourceTime(e,two.anchor)}});
      });
    }
    if(!tom(target)||target!==k.instrument||!supported(left.time)||!supported(right.time))continue;
    const steps=[a.time-left.time,gap,right.time-z.time];
    if(steps.some(g=>g<.05||g>.32))continue;
    // A middle onset claimed by alternate hands under two assignments is
    // a choice of sticking. Never split it into two synthetic reference hits.
    const mid=(a.time+z.time)/2;
    const inside=(list:number[])=>{
      const out:number[]=[];
      for(let j=nearest(list,a.time-.025);j<list.length&&list[j]<=z.time+.025;j++){
        if(list[j]>=a.time-.025)out.push(list[j]);
        if(out.length===2)break;
      }
      return out;
    };
    const wide=inside(b.reference),narrow=inside(w.reference);
    if(solo(a)&&solo(z)&&h.limb!==k.limb&&wide.length===1&&narrow.length===1&&
       Math.abs(wide[0]-narrow[0])<=.015&&[wide[0],narrow[0]].every(t=>Math.abs(t-mid)<=gap*.2)){
      const time=(wide[0]+narrow[0])/2;
      if(request([time,a.time,z.time]))finish.push(()=>{
        const c=center(time,target);
        if(!c||c.m.bodyRise<4||c.m.snap<3||c.m.bass>.4||[a,z].some(f=>{
          const m=seen.get(f.time);
          return !m||m.channels<2||assess(m,target,l).partial||m.snap>=1.5||m.bodyRise>=2;
        }))return;
        pending.push({id,at:sourceTime(e,c.anchor),anchor:c.anchor,hand,target,method:'sequence',strength:strength(c.m,target,l),
          sequence:{kind:'single',start,end,others:[k.sourceEventId!]}});
      });
    }
    if(!blank(a)||!blank(z)||!a.notes.concat(z.notes).every(v=>v.instrument===target)||!request([a.time,z.time]))continue;
    finish.push(()=>{
      const tones:number[]=[];
      for(const f of [a,z]){
        const m=seen.get(f.time);
        if(!m?.resonance||m.channels<2)return;
        const info=assess(m,target,l);
        if(info.partial||(info.relativeDb??0)>-8||m.level<.001||m.bodyRise>=0||m.snap>=0||
          m.bassRise>=1.5||m.resonance.share<.25)return;
        tones.push(m.resonance.tone);
      }
      if(Math.abs(Math.log(tones[0]/tones[1]))>.12)return;
      const signature=[left,a,z,right].map(f=>[...new Set(f.notes.map(n=>n.instrument))].sort().join('+')).join('/');
      repeats.push({frames:[a,z],signature,steps,tone:(tones[0]+tones[1])/2,proposal:{
        id,at:start,anchor:a.time,hand,target,strength:23,method:'sequence',repeated:true,
        sequence:{kind:'rest',start,end,others:[...a.notes,...z.notes].slice(1).map(h=>h.sourceEventId!)},
      }});
    });
  }
  // A slowing roll has no reliable half-step. Search between consecutive
  // source frames, then require two independent, unused peaks and a
  // recording-specific tom fingerprint, even for an uneven subdivision.
  let predict:ReturnType<typeof tomClassifier>|undefined;
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],z=frames[i],gap=z.time-a.time;
    const h=a.notes[0],k=z.notes[0],target=h.instrument;
    if(gap<.24||gap>.85||!solo(a)||!solo(z)||!tom(target)||!(k.instrument===target||k.instrument==='kick')||
       !eligible(a)||!eligible(z)||!anchored(a.time,-1)&&!supported(a.time)||
       !anchored(z.time,1)&&!supported(z.time))continue;
    const start=nearest(soft,a.time+.12);
    for(let j=start;j<soft.length&&soft[j]<=z.time-.12;j++){
      const t=soft[j],p=b.reference[nearest(b.reference,t)],time=(p+t)/2;
      if(t<a.time+.12||Math.abs(t-p)>.015||!free(p)||!free(t)||stealsPeak(time)||
        close(b.times,time,.105)||Math.abs(time-(a.time+z.time)/2)>gap*.22)continue;
      predict??=tomClassifier(x,hits,e,new Set(original.filter(p=>p.from||p.method==='skip').map(p=>p.id)));
      const vote=predict(time,[]);
      if(vote?.target!==target||!request([time]))continue;
      finish.push(()=>{
        const c=center(time,target);
        if(!c||c.m.bodyRise<6||c.m.snap<3||c.m.bass>.35||stealsPeak(c.anchor))return;
        const at=sourceTime(e,c.anchor);
        if(Math.abs(tempoTime(at,fixed,'midi')-c.anchor)>=.008)return;
        pending.push({id:'extra-'+Math.round(at*1e6),at,anchor:c.anchor,target,hand:h.limb===0?1:0,
          strength:strength(c.m,target,l),method:'roll',reason:'slow',tomScores:vote.tomScores});
      });
    }
  }
  // The earlier solo pass deliberately skips chords and edited notes.
  // Cross-check those *instants* too, without assigning audio to a limb.
  const residual=new Map<number,Target>();
  for(let k=0;k<before.length;k+=2){
    const other=new Set(before[k].missing.map(v=>v.anchor));
    for(const v of before[k+1].missing)if(other.has(v.anchor)&&request([v.anchor]))
      residual.set(v.anchor,v.instrument);
  }
  return {times:[...probes],apply(readings:Measured[]){
    for(const {time,m} of readings)if(probes.has(time)&&m.channels>=2)seen.set(time,m);
    const audit:NonNullable<Precision['residual']>=[];
    for(const [time,instrument] of residual){
      const m=seen.get(time);
      if(!m||m.channels<2)continue;
      const {strong,partial}=assess(m,instrument,l);
      const side=sideAttack(m,'snare',l)||sideAttack(m,'kick',l);
      audit.push({time,signal:strong?'both':side?'side':partial?'partial':'unclear'});
    }
    e.precision!.residual=audit.sort((a,b)=>a.time-b.time);
    for(const test of finish)test();
    for(const r of repeats)if(repeats.some(q=>recurring(r,q)))pending.push(r.proposal);
    // A restored tom can also bracket the following tail. This is the
    // independently observed acoustic attack, not a new timing reference.
    const bracket=(t:number,d:number)=>anchored(t,d)||pending.some(p=>
      p.reason==='slow'&&(p.anchor-t)*d>=.105&&(p.anchor-t)*d<=.42);
    for(const [t,p] of decays)if(bracket(t,-1)&&bracket(t,1))pending.push(p);
    function offer(p:Proposal){
      if(!safeMove(p,hits,duration,result.pairs))return;
      const ids=sequenceIds(p);
      const prior=result.proposals.filter(q=>!(q.method==='merge'&&ids.includes(q.id)));
      const allowed=(v:Proposal)=>!prior.some(q=>conflictingMoves(q,v)||
        q.otherHand!==undefined&&conflictingMoves({...q,hand:q.otherHand},v));
      if(prior.length>=512||!allowed(p))return;
      if(p.method==='roll'){
        const hand=p.hand===0?1:0,other={...p,hand} as Proposal;
        if(allowed(other)&&safeMove(other,hits,duration,result.pairs))p.otherHand=hand;
      }
      result.proposals=[...prior,p];
    }
    for(const p of pending)offer(p);
    if(pending.length&&!keepsPeaks(before,scores(e,hits,result))){
      // Rare ambiguity in a chain of close assignments. Retry the local
      // choices in order, retaining only those that keep all peak owners.
      result.proposals=original;
      for(const p of pending.slice(0,32)){
        const prior=result.proposals;
        offer(p);
        if(result.proposals!==prior&&!keepsPeaks(before,scores(e,hits,result)))result.proposals=prior;
      }
    }
    result.proposals.sort((a,b)=>a.at-b.at);
    groupSkips(result.proposals);
  }};
}
