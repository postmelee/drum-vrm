import { nearest, reviewTiming, type Evidence } from './attack-review.ts';
import { adjustClock } from './fine-sync.ts';
import { groupSkips } from './run-review.ts';
import { bandEdge } from './instrument-edges.ts';
import { stereoAttack, type Observation } from './stereo-attacks.ts';
import { renewedBand } from './voice-evidence.ts';
import { tempoTime } from './tempo-sync.ts';
import { conflictingMoves, safeMove, type Analysis, type Proposal, type Target } from './performance-analysis.ts';
import type { StrokeNote } from './stroke-analysis';

type Note=StrokeNote & {velocity:number};
type Probe={time:number;note?:Note;example?:Target};
export type Reading=Probe & {m:Observation};
const near=(a:number[],t:number,d:number)=>Math.abs(a[nearest(a,t)]-t)<=d+1e-9;
const drum=(i:string)=>i.startsWith('tom')||i==='snare'||i==='kick';
const sample=<T>(v:T[],n:number)=>v.length<=n?v:Array.from({length:n},(_,i)=>v[Math.floor((i+.5)*v.length/n)]);
function compare(e:Evidence,hits:Note[],result:Analysis){
  const pairs=result.pairs.map(p=>({...p,choice:'flam' as const}));
  const moves=result.proposals.filter(p=>p.method!=='skip');
  return [reviewTiming({...e,primary:e.spectrum??[]},hits,moves,pairs,false),reviewTiming(e,hits,moves,pairs,true)];
}

// Bound both channel transfers and worker time. Positive calibration
// examples must have both independent matches. Control windows are drawn
// between played notes away from either reference. Neither becomes a hit.
export function precisionProbes(x:Float32Array,hits:Note[],result:Analysis):Probe[]{
  const e=result.evidence;
  if(!e?.spectrum?.length)return [];
  const timed=adjustClock(e.clock,e.fine??[]);
  const [b,w]=compare(e,hits,result);
  const times=b.times;
  const index=new Map(times.map((t,i)=>[t,i]));
  const clean=(a:number,d:number)=>!near(b.reference,a,d)&&!near(w.reference,a,d);
  const controls:Probe[]=[],targets:Probe[]=[],optional:Probe[]=[];
  const examples=new Map<Target,Probe[]>();
  const reserved=new Set([...result.pairs,...result.proposals.filter(p=>p.method!=='skip')].map(p=>p.id));
  const focus=new Set([...result.proposals,...(e.learned??[])].map(p=>p.id));
  for(let i=1;i<times.length;i++){
    const gap=times[i]-times[i-1],time=times[i-1]+gap*.48;
    if(gap>.11&&gap<.45&&clean(time,.045))controls.push({time});
  }
  const sorted=hits.slice().sort((a,b)=>a.time-b.time);
  for(const [k,h] of sorted.entries()){
    const id=h.sourceEventId;
    if(!id||!drum(h.instrument)||reserved.has(id)||h.limb===null)continue;
    const time=tempoTime(h.time,e.clock,'midi');
    const i=index.get(time);
    if(i===undefined||Math.abs(time-tempoTime(h.time,timed,'midi'))>1e-6)continue;
    const a=b.reference[b.assignment.get(i)??-1],c=w.reference[w.assignment.get(i)??-1];
    if(sorted[k-1]?.time===h.time||sorted[k+1]?.time===h.time)continue;
    if(focus.has(id)||(!b.assignment.has(i)&&!w.assignment.has(i))){
      targets.push({time,note:h});continue;
    }
    const gap=Math.min(time-times[i-1]||1,times[i+1]-time||1);
    const alternate=(h.instrument==='snare'||h.instrument==='kick')&&[0,-.008,.008].some(dt=>{
      const {rise,delta}=bandEdge(x,time+dt,gap);
      return h.instrument==='snare'?rise[0]>2&&delta[0]>2*(delta[2]+delta[3]+.001):
        rise[2]>2&&rise[0]<1.2&&delta[2]>2*(delta[0]+.001);
    });
    if(alternate){optional.push({time,note:h});continue;}
    if(gap<.06||!(Math.abs(a-c)<=.012&&Math.abs(a-time)<.020&&Math.abs(c-time)<.020))continue;
    const pool=examples.get(h.instrument)??[];
    pool.push({time,example:h.instrument});examples.set(h.instrument,pool);
  }
  // A gap between two well-aligned toms can contain an unused onset
  // even when no written note missed either assignment.
  if(!targets.length&&!optional.length&&(controls.length<32||
    !sorted.some(h=>h.instrument.startsWith('tom'))&&
    ![...examples.values()].some(group=>group.length>=4)))return [];
  return [...sample(controls,192),...[...examples.values()].flatMap(v=>sample(v,24)),
    ...sample(targets,512),...sample(optional,96)];
}

export function readProbe(probe:Probe,channels:Float32Array[]):Reading{
  const tom=(probe.note?.instrument??probe.example)?.startsWith('tom');
  return {...probe,m:stereoAttack(channels,tom||probe.example==='snare')};
}

const quantile=(a:number[],q:number)=>a.sort((a,b)=>a-b)[Math.floor(q*a.length)];
export function calibration(scans:Reading[]){
  const controls=scans.filter(s=>!s.note&&!s.example);
  const levels=new Map<Target,number[]>();
  for(const {example,m} of scans){
    if(!example||m.level<.001)continue;
    const v=levels.get(example)??[];
    v.push(m.level);levels.set(example,v);
  }
  return {
    controls:controls.length,
    edge:controls.length>=32?Math.max(1.35,quantile(controls.map(p=>p.m.edge.value),.95)):1.8,
    spectrum:controls.length>=32?Math.max(1.2,quantile(controls.map(p=>p.m.spectrum.value),.95)):1.6,
    levels:new Map([...levels].filter(([,v])=>v.length>=4).map(([key,v])=>[key,quantile(v,.5)])),
  };
}
export type Limits=ReturnType<typeof calibration>;
// An asymmetric transient can veto a deletion. It cannot add an onset or
// promote a one-channel click to the learned examples.
export function sideAttack(m:Observation,instrument:Target,limits:Limits){
  if(m.channels<2||m.level<.001||limits.controls<32)return false;
  const fresh=instrument==='kick'?m.bassRise>=5&&m.bass>.45:m.snap>3||m.bodyRise>4;
  return fresh&&m.sides[0].some((edge,i)=>{
    const flux=m.sides[1][i];
    return edge.value>=limits.edge&&flux.value>=limits.spectrum&&Math.abs(edge.offset-flux.offset)<=8;
  });
}
export function assess(m:Observation,instrument:Target,limits:Limits){
  const reference=limits.levels.get(instrument);
  const relativeDb=reference?20*Math.log10((m.level+.0001)/(reference+.0001)):undefined;
  const aligned=Math.abs(m.edge.offset-m.spectrum.offset)<=8;
  const a=m.edge.value>=limits.edge,b=m.spectrum.value>=limits.spectrum;
  const strong=a&&b&&aligned&&m.level>.001;
  const partial=a||b||sideAttack(m,instrument,limits);
  const quiet=strong&&relativeDb!==undefined&&relativeDb<=-5&&relativeDb>=-28;
  const tone=m.resonance;
  // A coherent, sustained dominant partial is a reason to compare a
  // lighter/omitted hit. A sharp attack or a rapid phase reset vetoes it.
  const sustained=!!tone&&tone.share>.5&&tone.retained>.65&&tone.jump<.38&&
    m.snap<1.5&&m.bodyRise<1.5&&!strong;
  const ring=sustained&&tone.gain<6&&tone.phase<1&&!partial;
  const wash=m.metal>.7&&m.body<.05&&m.bodyRise<6&&m.snap<1.5&&!partial;
  const kick=m.bass>=.65&&m.bassRise>=8&&m.bassHz<=90&&m.level>.002&&
    m.level>=(limits.levels.get('kick')??.01)*.18;
  const snare=strong&&m.body>.28&&m.bodyRise>6&&m.bass<.15&&(m.bassRise<5||m.bass<.02);
  const emptyPedal=instrument==='kick'&&!partial&&m.bassRise<1.5&&m.snap<1.5&&
    relativeDb!==undefined&&relativeDb<-5&&m.bass<.35&&m.bodyRise<2;
  return {strong,partial,quiet,relativeDb,sustained,ring,wash,kick,snare,emptyPedal};
}

export type Precision={
  controls:number;edge:number;spectrum:number;
  residual?:{time:number;signal:'both'|'side'|'partial'|'unclear'}[];
  bands?:{time:number;id:string;instrument:Target;roll?:number;quiet:boolean}[];
  checks:({id:string;time:number;instrument:Target;m:Observation}&ReturnType<typeof assess>)[];
};

export function learn(result:Analysis,note:Note,time:number,m:Observation,info:ReturnType<typeof assess>,
    anchor=time+(m.edge.offset+m.spectrum.offset)/2000){
  const id=note.sourceEventId!,e=result.evidence!;
  const list=e.learned??=[];
  const previous=list.find(p=>p.id===id);
  const value=Math.round(Math.max(-75,Math.min(-32,(info.relativeDb??-7)*6)));
  const update={id,anchor,at:note.time,instrument:note.instrument,value,support:'strong' as const,
    relativeDb:info.relativeDb,quiet:info.quiet};
  if(previous)Object.assign(previous,update);else list.push(update);
  const level=result.levels.find(v=>v.id===id);
  if(!info.quiet){
    if(level?.ghost){delete level.ghost;level.value=0;level.anchor=anchor;}
    return;
  }
  if(level)Object.assign(level,{anchor,value,ghost:true});
  else result.levels.push({id,anchor,at:note.time,instrument:note.instrument,value,ghost:true});
}

// An omission is only eligible if this instant owns no peak in either
// assignment, with or without all fine clock edits and prior omissions.
// Exclude nearby unclaimed onsets as well. Contested peaks must still have
// a closer owner, and may never justify suppressing a new stereo attack.
export function reservations(hits:Note[],result:Analysis){
  const e=result.evidence!,protectedTimes=new Set<number>();
  const pairs=result.pairs.map(p=>({...p,choice:'flam' as const}));
  const protectedPeaks=new Map<number,number>();
  for(const clock of [e.clock,adjustClock(e.clock,e.fine??[])]){
    const available=new Map<number,number>();
    for(const n of hits)available.set(tempoTime(n.time,clock,'midi'),n.time);
    const at={...e,clock};
    for(const [index,moves] of [[],result.proposals.filter(p=>p.method!=='skip'),result.proposals].entries()){
      for(const weak of [false,true]){
        const r=reviewTiming(weak?at:{...at,primary:e.spectrum!},hits,moves,index?pairs:[],weak);
        const owner=new Map([...r.assignment].map(([i,j])=>[j,r.times[i]]));
        for(const [j,t] of owner){
          const peak=r.reference[j];
          protectedPeaks.set(peak,Math.max(protectedPeaks.get(peak)??0,Math.abs(peak-t)));
        }
        r.times.forEach((t,i)=>{
          const k=available.get(t);
          if(k===undefined)return;
          if(r.assignment.has(i)){protectedTimes.add(k);return;}
          const j=nearest(r.reference,t),p=r.reference[j],gap=Math.abs(p-t);
          if(gap<=.05&&(!owner.has(j)||gap<.035||Math.abs(owner.get(j)!-p)>=gap))protectedTimes.add(k);
        });
      }
    }
  }
  const radii=[...protectedPeaks];
  return {protectedTimes,stealsPeak:(t:number)=>radii.some(([peak,d])=>Math.abs(peak-t)<=d+.001)};
}

export function refinePerformance(hits:Note[],duration:number,result:Analysis,scans:Reading[]){
  const e=result.evidence;
  if(!e?.spectrum?.length||!scans.length)return;
  const limits=calibration(scans);
  const {controls,edge,spectrum}=limits;
  const checks:Precision['checks']=[];
  e.precision={controls,edge,spectrum,checks};
  const byId=new Map(hits.map(h=>[h.sourceEventId,h]));
  const original=new Map(result.proposals.map(p=>[p.id,p]));
  const chord=new Set<number>(),seen=new Set<number>();
  for(const h of hits){
    if(seen.has(h.time))chord.add(h.time);
    seen.add(h.time);
  }
  const [b,w]=compare(e,hits,result);
  const missed=new Set(w.missing.map(n=>n.anchor));
  const both=new Set(b.missing.filter(n=>missed.has(n.anchor)).map(n=>n.anchor));
  // Protect any independently renewed hit, including provisional
  // omissions. Do not assign a single measured onset to a chord member.
  for(const {time,note,m} of scans){
    if(!note?.sourceEventId||chord.has(note.time)||m.channels<2)continue;
    const id=note.sourceEventId,instrument=note.instrument;
    const info=assess(m,instrument,limits);
    checks.push({id,instrument,time,m,...info});
    const p=original.get(id);
    if(p?.method==='skip'&&(info.strong||sideAttack(m,instrument,limits)||renewedBand(m,instrument,limits)))
      result.proposals.splice(result.proposals.indexOf(p),1);
    if(!info.strong)continue;
    if(both.has(time)&&(!info.kick||instrument==='kick')&&(!info.snare||instrument==='snare'))
      learn(result,note,time,m,info);
  }
  const {protectedTimes,stealsPeak}=reservations(hits,result);
  const offers=result.proposals;
  function offer(p:Proposal){
    if(offers.length>=512||!safeMove(p,hits,duration,result.pairs)||
      offers.some(q=>conflictingMoves(q,p)||q.otherHand!==undefined&&conflictingMoves({...q,hand:q.otherHand},p)))return false;
    offers.push(p);return true;
  }
  const times=b.times;
  const close=(t:number)=>near(b.reference,t,.04)||near(w.reference,t,.04);
  const wash=new Set(checks.filter(v=>v.instrument==='snare'&&v.wash&&both.has(v.time)).map(v=>v.time));
  const cymbals=new Set(hits.filter(h=>h.instrument==='crash'||h.instrument==='ride')
    .map(h=>tempoTime(h.time,e.clock,'midi')));
  for(const info of checks){
    const {id,instrument,time,m}=info;
    const h=byId.get(id)!;
    if(original.has(id)||h.limb===null)continue;
    const at=h.time,hand=h.limb as Proposal['hand'];
    const target=instrument==='snare'&&info.kick?'kick':instrument==='kick'&&info.snare?'snare':undefined;
    if(target){
      const template=limits.levels.get(target);
      const strength=template?Math.round(Math.min(96,Math.max(24,76*m.level/template))):72;
      const choices:Proposal['hand'][]=target==='kick'?[3]:[0,1];
      const retain=target==='kick'&&m.body>.01&&m.bodyRise>=6&&info.strong;
      for(const limb of choices)if(offer({at,id,anchor:time,method:retain?'layer':'cross',from:instrument,
        target,hand:limb,strength,reason:'voices'}))break;
      continue;
    }
    if(!both.has(time))continue;
    const i=nearest(times,time);
    const before=time-times[i-1],after=times[i+1]-time;
    const run=before>=.05&&after>=.05&&before<=.19&&after<=.19;
    // Find the separate crest of the neighbouring stroke. A peak on the
    // boundary of the search is not a reliable estimate of its centre.
    if(run&&info.strong&&hand<2&&Math.abs(m.spectrum.offset)<16){
      const delta=(m.edge.offset+m.spectrum.offset)/2000;
      const next=time+delta;
      const second=m.crests.find(v=>Math.abs(v/1000-(v<0?-before:after))<.022);
      if(second!==undefined&&Math.abs(delta)>=.004&&Math.abs(next-time)<=.016&&
          (near(b.reference,time+second/1000,.02)||near(w.reference,time+second/1000,.02))&&
          !near(b.reference,next,.018)&&!near(w.reference,next,.018)&&!stealsPeak(next)){
        const adjusted=Math.round(tempoTime(next,e.clock,'video')*1e6)/1e6;
        const soft:Proposal={id,at,anchor:time,target:instrument,hand,method:'ghost',strength:23};
        if(safeMove(soft,hits,duration,result.pairs)&&!offers.some(p=>conflictingMoves(p,soft)))
          offer({id,at:adjusted,sourceAt:at,anchor:next,target:instrument,hand,method:'shift',
            reason:'spacing',strength:Math.round(Math.max(15,Math.min(100,h.velocity/1.27)))});
      }
      continue;
    }
    if(protectedTimes.has(at)||info.partial||info.kick||info.snare||controls<32||
      e.learned?.some(v=>v.id===id&&v.support==='strong'))continue;
    // Require surrounding timing anchors, not just the absence of sound.
    const anchored=(dir:number)=>[1,2,3,4].some(j=>{
      const t=times[i+dir*j];
      return Math.abs(t-time)<=.55&&close(t);
    });
    if(!anchored(-1)||!anchored(1))continue;
    // The first subdivision after a cymbal may be preceded by a rest.
    // Require two more unsupported subdivisions in the same wash, then
    // an actual anchor. Never skip an isolated masked snare on this basis.
    const lead=cymbals.has(times[i-1])&&before<=.55&&after>=.05&&after<=.16&&
      times[i+2]-times[i+1]>=.05&&times[i+2]-times[i+1]<=.16&&
      wash.has(times[i+1])&&wash.has(times[i+2])&&close(times[i+3]);
    const reason=info.emptyPedal?'pedal':wash.has(time)&&(run||lead)?'wash':info.ring&&run?'ring':undefined;
    if(reason)offer({at,id,anchor:time,method:'skip',target:instrument,hand,strength:23,reason});
  }
  result.levels.sort((a,b)=>a.at-b.at);
  e.learned?.sort((a,b)=>a.at-b.at);
  offers.sort((a,b)=>a.at-b.at);
  groupSkips(offers);
}
