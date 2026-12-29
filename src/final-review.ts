import { dualTiming, matchAttacksOnce, nearest, sameOwners, type Evidence } from './attack-review.ts';
import { adjustClock } from './fine-sync.ts';
import { expandMoves, sequenceIds } from './motion-sequence.ts';
import { conflictingMoves, safeMove, type Analysis, type Move, type Proposal } from './performance-analysis.ts';
import { assess, calibration, learn, sideAttack, type Reading } from './precision-review.ts';
import type { Observation } from './stereo-attacks';
import type { StrokeEdit, StrokeNote } from './stroke-analysis';
import { tempoTime } from './tempo-sync.ts';
import { recoveredVoice, renewedBand, voiceProfile } from './voice-evidence.ts';
import { comparisons, ownerAt, protectedTimings } from './support-peaks.ts';

type Note=StrokeNote & {velocity:number};
type Measured={time:number;m:Observation};
type Timing=ReturnType<typeof dualTiming>;
type Gap={time:number;peak:number;left:number;right:number};
const close=(list:number[],time:number,d:number)=>Math.abs(list[nearest(list,time)]-time)<=d+1e-9;

// Both independent lists must have a free ordinary onset. Never use a
// conditional snare follower to justify an unrelated additional contact.
export function vacantPeaks([b,w]:Timing,e:Evidence){
  const split=new Set(e.doubles?.map(v=>v.second));
  const [a,c]=[b,w].map(r=>{
    const used=new Set(r.assignment.values());
    return r.reference.filter((t,j)=>!used.has(j)&&!split.has(t)&&!close(r.times,t,.05));
  });
  const gaps:Gap[]=[];
  const anchored=(i:number,step:number,t:number)=>{
    for(let k=i;k>=0&&k<b.times.length&&Math.abs(b.times[k]-t)<=.85;k+=step){
      if(b.assignment.has(k)&&w.assignment.has(k))return true;
    }
    return false;
  };
  for(const [i,j] of matchAttacksOnce(a,c,.015)){
    const time=c[j],peak=a[i];
    let k=nearest(b.times,time);
    if(b.times[k]<time)k++;
    const left=b.times[k-1],right=b.times[k];
    if(!k||k===b.times.length||right-left>1.2||Math.min(time-left,right-time)<.075-1e-9||
      !anchored(k-1,-1,time)||!anchored(k,1,time))continue;
    gaps.push({time,peak,left,right});
  }
  return gaps.reverse();
}

export function alignedRecovery(p:Proposal,clock:Evidence['clock']){
  return !p.recovery||Math.abs(tempoTime(p.at,clock,'midi')-p.anchor)<.008;
}

function ownsBoth(after:Timing,added:Proposal[],clock:Evidence['clock']){
  return added.every(p=>{
    const t=tempoTime(p.at,clock,'midi');
    return after.every((r,k)=>{
      const i=nearest(r.times,t),j=r.assignment.get(i);
      return r.times[i]===t&&j!==undefined&&r.reference[j]===(k?p.anchor:p.recovery!.peak);
    });
  });
}

// Used at analysis time and again on the actual selection, including the
// ending and restored edits. A previously unused peak may no longer be free.
export function preservesChoice(e:Evidence,hits:readonly StrokeNote[],pairs:StrokeEdit[],
    before:Move[],after:Move[],added:Proposal[]=[]){
  if(!e.spectrum?.length)return !added.length;
  if(added.some(p=>!p.recovery||!alignedRecovery(p,e.clock)))return false;
  // A resolved return is strong evidence against muting a hit even when
  // no independent peak exists in either of the score denominators.
  const runs=e.support?.runs;
  if(runs?.length){
    const omitted=(m:Move)=>m.method==='skip'||m.sequence?.kind==='rest';
    const prior=new Set(before.filter(omitted).flatMap(sequenceIds));
    const next=new Set(after.filter(omitted).flatMap(sequenceIds).filter(id=>!prior.has(id)));
    if(next.size&&hits.some(h=>next.has(h.sourceEventId??'')&&
      runs.some(v=>Math.abs(v.time-tempoTime(h.time,e.clock,'midi'))<.008)))return false;
  }
  const {fixed,live,soft,supported}=comparisons(e,hits,after,pairs);
  if(!ownsBoth([live,soft],added.filter(p=>!p.recovery?.supplemental),e.clock))return false;
  for(const p of added){
    const {fixedPeak,supplemental,peak}=p.recovery!;
    const t=tempoTime(p.at,e.clock,'midi'),i=nearest(live.times,t);
    if(fixedPeak!==undefined&&ownerAt(fixed,i)!==fixedPeak)return false;
    if(supplemental&&(fixedPeak===undefined||live.times[i]!==t||ownerAt(live,i)!==peak||
       ownerAt(supported,i)!==p.anchor||soft.assignment.has(i)))return false;
  }
  const old=protectedTimings(e,hits,before,pairs);
  return sameOwners(old,[...new Set([live,soft,fixed,supported])]);
}

function accepts(p:Proposal,existing:Proposal[],hits:Note[],duration:number,pairs:StrokeEdit[]){
  return safeMove(p,hits,duration,pairs)&&!existing.some(q=>conflictingMoves(p,q)||
    q.otherHand!==undefined&&conflictingMoves(p,{...q,hand:q.otherHand}));
}

// Evaluate both hand paths before picking an assignment. Neighbours in the
// same gap can constrain a hand even if its first stroke has ample room.
type Path={picks:Proposal[];margin:number};
export function chooseHands(options:Proposal[][],margin:(p:Proposal)=>number){
  let paths:Path[]=[{picks:[],margin:0}];
  const compare=(a:Path,b:Path)=>b.picks.length-a.picks.length||b.margin-a.margin;
  for(const choices of options){
    const more:Path[]=[];
    for(const p of choices){
      const room=margin(p);
      if(room<(p.hand===3?.12:.105)-1e-9)continue;
      for(const prev of paths){
        if(prev.picks.some(q=>conflictingMoves(q,p)))continue;
        const spacing=Math.min(room,.35,...prev.picks.filter(q=>p.hand===q.hand).map(q=>p.anchor-q.anchor));
        if(spacing<(p.hand===3?.12:.105)-1e-9)continue;
        more.push({picks:[...prev.picks,p],margin:prev.margin+spacing});
      }
    }
    paths=[...paths,...more].sort(compare).slice(0,32);
  }
  return paths[0].picks;
}

export function finalReview(hits:Note[],duration:number,result:Analysis,scans:Reading[],extra:Measured[]){
  const e=result.evidence;
  if(!e?.spectrum?.length||!e.precision)return;
  const limits=calibration(scans);
  if(limits.controls<32)return;
  const profile=voiceProfile(scans);
  const fixed=adjustClock(e.clock,e.fine??[]);
  const pairs=result.pairs.map(p=>({...p,choice:'flam' as const}));
  const original=result.proposals.slice(),before=dualTiming({...e,clock:fixed},hits,original,pairs);
  const [b,w]=before;
  const used=new Set([...pairs.map(p=>p.id),...original.flatMap(sequenceIds)]);
  const source=new Map(hits.map(h=>[h.sourceEventId,h]));
  const crosses=new Map(original.filter(p=>p.method==='cross').map(p=>[p.id,p]));
  const seen=new Map<number,Observation>();
  for(const {time,m} of [...scans,...extra])if(m.channels===2)seen.set(time,m);
  const times=new Set<number>();
  const request=(t:number)=>{
    if(seen.has(t)||times.has(t))return true;
    if(times.size>=256)return false;
    times.add(t);return true;
  };
  const open=vacantPeaks(before,e);
  // Leave a budget for uncertain strokes and sample the whole song,
  // including the ending of an especially busy performance.
  const sampled=open.length<=192?open:Array.from({length:192},(_,i)=>open[Math.round(i*(open.length-1)/191)]);
  const gaps=sampled.filter(g=>request(g.time));
  const rolls=e.rolls??[],links=matchAttacksOnce(b.times,rolls,.025);
  const missed=new Set(w.missing.map(v=>v.anchor));
  const both=new Set(b.missing.filter(v=>missed.has(v.anchor)).map(v=>v.anchor));
  const pending=new Map<number,Note>();
  // Prioritize missed solos and toms in rapid runs. Never assign a sound
  // to a particular voice of a chord, edited pair or shifted gesture.
  const inspect=[...w.missing,...b.missing].sort((a,c)=>Number(both.has(c.anchor))-Number(both.has(a.anchor))||
    Number(c.instrument.startsWith('tom'))-Number(a.instrument.startsWith('tom')));
  for(const v of inspect){
    const h=source.get(v.ids[0]);
    if(!h?.sourceEventId||v.ids.length!==1||pending.has(v.anchor)||h.limb===null||
       used.has(h.sourceEventId)&&!crosses.has(h.sourceEventId)||
       !(h.instrument==='snare'||h.instrument==='kick'||h.instrument.startsWith('tom'))||
       tempoTime(h.time,e.clock,'midi')!==v.anchor||!request(v.anchor))continue;
    pending.set(v.anchor,h);
  }
  return {times:[...times],apply(readings:Measured[]){
    for(const {time,m} of readings)if(times.has(time)&&m.channels===2)seen.set(time,m);
    const manual:Proposal[]=[],bands:NonNullable<typeof e.precision>['bands']=[];
    const learned=new Set(e.learned?.map(v=>v.id));
    for(const [time,h] of pending){
      const m=seen.get(time),id=h.sourceEventId!,i=crosses.get(id)?.target??h.instrument;
      if(!m||m.level<=.001||!limits.levels.has(i))continue;
      const info=assess(m,i,limits);
      const roll=rolls[links.get(nearest(b.times,time))??-1];
      const renewed=renewedBand(m,i,limits);
      if(renewed){
        const quiet=info.relativeDb!==undefined&&info.relativeDb<=-5&&info.relativeDb>=-28;
        bands.push({id,instrument:i,time,roll,quiet});
        if(!crosses.has(id)&&roll!==undefined&&Math.abs(roll-(time+m.edge.offset/1000))<=.025)
          learn(result,h,time,m,{...info,quiet},info.strong?undefined:time+m.edge.offset/1000);
      }
      if(crosses.has(id)||!both.has(time)||renewed||info.strong||info.kick||info.snare||
        close(b.reference,time,.05)||close(w.reference,time,.05))continue;
      // A one-sided attack or sustained head remains an explicit listening
      // decision. They must never be grouped with a recommended omission.
      const held=i.startsWith('tom')&&info.sustained&&!info.ring;
      const side=i==='snare'&&sideAttack(m,i,limits);
      const blank=!info.partial&&!learned.has(id)&&m.bodyRise<=0&&m.snap<=0&&m.bassRise<1.5&&
        ![rolls,e.guard??[],e.renewed??[]].some(a=>close(a,time,.025));
      if(!held&&!side&&!blank)continue;
      const p:Proposal={at:h.time,id,anchor:time,hand:h.limb as Move['hand'],target:i,strength:23,method:'skip',
        manual:held?'held':side?'side':'unclear'};
      if(accepts(p,[...original,...manual],hits,duration,pairs))manual.push(p);
    }
    e.precision!.bands=bands.sort((a,b)=>a.time-b.time);
    e.learned?.sort((a,b)=>a.at-b.at);
    result.levels.sort((a,b)=>a.at-b.at);

    const occupied=[0,1,2,3].map(()=>[] as number[]);
    const reserve=(at:number,hand:number|null)=>{
      if(hand!==null&&occupied[hand])occupied[hand].push(tempoTime(at,fixed,'midi'));
    };
    for(const h of hits)reserve(h.time,h.limb);
    for(const p of expandMoves(original,hits))reserve(p.at,p.hand);
    for(const list of occupied)list.sort((a,b)=>a-b);
    const room=(p:Proposal)=>{
      const list=occupied[p.hand];
      return list.length?Math.abs(p.anchor-list[nearest(list,p.anchor)]):Infinity;
    };
    const sections=new Map<number,Proposal[][]>();
    for(const {time,peak,left,right} of gaps){
      const m=seen.get(time);
      if(!m)continue;
      const target=recoveredVoice(m,limits,profile);
      if(!target)continue;
      const at=Math.round(tempoTime(time,fixed,'video')*1e6)/1e6;
      const strength=Math.round(Math.max(24,Math.min(96,76*m.level/limits.levels.get(target)!)));
      const hands:Move['hand'][]=target==='kick'?[3]:[0,1];
      const options=hands.map((hand):Proposal=>({id:'extra-'+Math.round(at*1e6),at,anchor:time,
        target,hand,strength,...(target==='snare'?{method:'roll'}:{}),reason:'recovery',recovery:{peak,left,right}}))
        .filter(p=>accepts(p,original,hits,duration,pairs));
      if(!options.length)continue;
      const group=sections.get(left)??[];
      group.push(options);sections.set(left,group);
    }
    const additions:Proposal[]=[];
    for(const options of sections.values()){
      const choices=options.map(group=>group.filter(p=>accepts(p,additions,hits,duration,pairs)));
      const picks=chooseHands(choices,room);
      for(const p of picks){
        if(original.length+additions.length>=512)break;
        additions.push(p);
      }
    }
    // Test the whole set first. A tied assignment in one fast phrase
    // must not discard safe suggestions in the rest of the recording.
    const coarse=protectedTimings(e,hits,original,pairs);
    const tuned=protectedTimings({...e,clock:fixed},hits,original,pairs);
    const valid=(list:Proposal[])=>{
      const check=(clock:Evidence['clock'],prior:typeof coarse,items:Proposal[])=>{
        if(!items.length)return true;
        const after=protectedTimings({...e,clock},hits,[...original,...items],pairs);
        return sameOwners(prior,after)&&ownsBoth([after[0],after[1]],items.filter(p=>p.recovery),clock);
      };
      return check(fixed,tuned,list)&&check(e.clock,coarse,list.filter(p=>alignedRecovery(p,e.clock)));
    };
    const optional=manual.filter(p=>accepts(p,additions,hits,duration,pairs));
    let selected=[...additions,...optional].slice(0,512-original.length);
    if(selected.length&&!valid(selected)){
      const retry=selected.slice(0,32);
      selected=[];
      for(const p of retry)if(valid([...selected,p]))selected.push(p);
    }
    for(const p of selected){
      if(!p.recovery)continue;
      const run=selected.filter(q=>q.target===p.target&&q.recovery?.left===p.recovery!.left);
      if(run.length>1)p.recovery.group=run[0].id;
      if(p.hand>=2)continue;
      const hand=p.hand===0?1:0,other={...p,hand} as Proposal;
      if(room(other)>=.105&&accepts(other,[...original,...selected.filter(q=>q!==p)],hits,duration,pairs))
        p.otherHand=hand;
    }
    result.proposals.push(...selected);
    result.proposals.sort((a,b)=>a.at-b.at);
  }};
}
