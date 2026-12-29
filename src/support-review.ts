import { nearest } from './attack-review.ts';
import { alignedRecovery, preservesChoice } from './final-review.ts';
import { adjustClock } from './fine-sync.ts';
import { expandMoves, sequenceIds } from './motion-sequence.ts';
import { conflictingMoves, safeMove, type Analysis, type Proposal } from './performance-analysis.ts';
import type { Limits } from './precision-review';
import type { Interval, Separation } from './roll-separation';
import { groupSkips } from './run-review.ts';
import type { StrokeNote } from './stroke-analysis';
import { comparisons } from './support-peaks.ts';
import { fillTomGaps, tomGaps } from './tom-recovery.ts';
import { tomClassifier } from './phrase-analysis.ts';
import type { Observation } from './stereo-attacks';
import { bandReview } from './band-review.ts';
import { tempoTime } from './tempo-sync.ts';

type Note=StrokeNote & {velocity:number};
type Checks=ReturnType<typeof comparisons>;
const omission=(p:Proposal)=>p.method==='skip'||p.sequence?.kind==='rest';

// Look at the peak's actual owner first. A nearby contact on the other
// side may be closer in time, but cannot explain the contested sound.
function neighbour(refs:Checks,i:number){
  const t=refs.fixed.times[i];
  for(const r of [refs.fixed,refs.live,refs.soft]){
    if(r.assignment.has(i))continue;
    const j=nearest(r.reference,t);
    if(Math.abs(r.reference[j]-t)>.050000001)continue;
    for(const [k,v] of r.assignment)if(v===j)return r.times[k];
  }
  const a=refs.fixed.times[i-1],b=refs.fixed.times[i+1];
  return b===undefined||t-a<b-t?a:b;
}

function supportedSolo(result:Analysis,h:Note,t:number,run:Separation,limits:Limits){
  const id=h.sourceEventId,ref=limits.levels.get(h.instrument);
  if(!id||!ref||run.level<.001||h.limb===null||h.limb>1||
     !(h.instrument==='snare'||h.instrument.startsWith('tom')))return;
  const db=20*Math.log10((run.level+.0001)/(ref+.0001));
  // A rapid weak return needs both a lower local crest and a low
  // instrument-relative level. Keep existing gentler dynamics.
  if(db< -28||db> -4||run.ratio>.8)return;
  const anchor=t+run.offsets[0]/1000;
  const value=Math.round(Math.max(-65,Math.min(-18,db*5)));
  const level=result.levels.find(v=>v.id===id);
  const actual=Math.min(level?.value??0,value);
  const info={id,anchor,at:h.time,instrument:h.instrument,value:actual,ghost:true};
  if(level)Object.assign(level,info);else result.levels.push(info);
  const list=result.evidence!.learned??=[];
  const old=list.find(v=>v.id===id);
  const change={id,at:h.time,anchor,instrument:h.instrument,value:actual,relativeDb:db,
    quiet:true,support:'strong' as const};
  if(old)Object.assign(old,change);else list.push(change);
}

export function runChecks(hits:Note[],duration:number,result:Analysis,limits:Limits,
    samples:Float32Array,measurements:{time:number;m:Observation}[]){
  const e=result.evidence;
  if(!e?.fixed)return;
  const calibrated=!!e.support&&limits.controls>=32;
  if(!calibrated&&!result.proposals.some(omission))return;
  const clock=adjustClock(e.clock,e.fine??[]);
  const active={...e,clock},pairs=result.pairs.map(p=>({...p,choice:'flam' as const}));
  const original=result.proposals.filter(p=>!p.manual);
  const notes=new Map(hits.map(h=>[h.sourceEventId,h]));
  const skips=new Set(result.proposals.filter(omission).flatMap(sequenceIds));
  const kept=original.filter(p=>!omission(p));
  const restored=comparisons(active,hits,kept,pairs);
  const initial=e.fine?.length?comparisons(e,hits,kept.filter(p=>alignedRecovery(p,e.clock)),pairs):restored;
  const blocked=new Set<string>(),probes:Interval[]=[];
  const inspect=(r:Checks,i:number)=>{
    const time=r.fixed.times[i],other=neighbour(r,i);
    if(other===undefined||Math.abs(time-other)<.024||Math.abs(time-other)>.25||
       probes.some(v=>v.time===time)||probes.length>=256)return;
    probes.push({time,other});
  };
  // Protect even provisional skips before assessing the rest of the take.
  for(const r of new Set([initial,restored])){
    for(const [i,c] of r.fixed.contacts.entries()){
      if(!c.ids.some(id=>skips.has(id)))continue;
      if([r.live,r.fixed,r.supported].some(t=>t.assignment.has(i))){
        for(const id of c.ids)blocked.add(id);
      }else if(calibrated&&r===restored)inspect(restored,i);
    }
  }
  function protect(){
    result.proposals=result.proposals.filter(p=>!omission(p)||p.manual==='held'||p.manual==='side'||
      !sequenceIds(p).some(id=>blocked.has(id)));
    groupSkips(result.proposals);
  }
  // The historical and live spectra are also available for mono files
  // and short clips with insufficient stereo controls.
  if(!calibrated){protect();return;}
  const refs=comparisons(active,hits,original,pairs);
  const {fixed,live,soft}=refs;
  for(const [i] of fixed.contacts.entries())if(!fixed.assignment.has(i)&&!soft.assignment.has(i))inspect(refs,i);
  for(const [i,c] of fixed.contacts.entries()){
    if(fixed.assignment.has(i)!==live.assignment.has(i)||
       c.instrument.startsWith('tom')&&(!fixed.assignment.has(i)||!soft.assignment.has(i)))inspect(refs,i);
  }
  const observed=new Map(measurements.map(v=>[v.time,v.m]));
  const review=bandReview(refs,active,limits,observed);
  const gaps=tomGaps(refs,active);
  if(measurements.length&&gaps.length<32){
    const predict=tomClassifier(samples,hits,active);
    gaps.push(...fillTomGaps(refs,active,observed,limits,predict).slice(0,32-gaps.length));
  }
  const intervals=probes.concat(gaps.flatMap(({time,start,end})=>[{time,other:start},{time,other:end}]));
  return {intervals,ordinary:probes.length,times:review.times,observed,apply(results:(Separation|undefined)[]){
    const checks=review.apply();
    e.support!.checks=checks;
    for(const check of checks){
      if(check.original.state!=='rise'&&check.peak.state!=='rise'&&
         check.original.state!=='held'&&check.peak.state!=='held')continue;
      const i=nearest(fixed.times,check.time);
      for(const id of fixed.contacts[i].ids)blocked.add(id);
    }
    const runs=results.slice(0,probes.length).filter((r):r is Separation=>!!r).sort((a,b)=>a.time-b.time);
    e.support!.runs=runs;
    const reserved=new Set([...pairs.map(p=>p.id),...original.filter(p=>!omission(p)).flatMap(sequenceIds),
      ...e.rechecks?.map(v=>v.id)??[]]);
    for(const run of runs){
      const i=nearest(restored.fixed.times,run.time),c=restored.fixed.contacts[i];
      if(!c||c.anchor!==run.time)continue;
      for(const id of c.ids)blocked.add(id);
      if(c.ids.length!==1||reserved.has(c.ids[0]))continue;
      const h=notes.get(c.ids[0]);
      if(h&&tempoTime(h.time,e.clock,'midi')===c.anchor)supportedSolo(result,h,c.anchor,run,limits);
    }
    protect();
    e.learned?.sort((a,b)=>a.at-b.at);
    result.levels.sort((a,b)=>a.at-b.at);

    for(const [i,g] of gaps.entries()){
      const a=results[probes.length+i*2],b=results[probes.length+i*2+1];
      if(!a||!b||Math.abs(a.offsets[0]-b.offsets[0])>5||result.proposals.length>=512)continue;
      const {time,peak,fixedPeak,supplemental,left,right,target,tomScores}=g;
      const at=Math.round(tempoTime(time,clock,'video')*1e6)/1e6;
      const before=result.proposals.filter(p=>!p.manual);
      const strength=Math.round(Math.max(25,Math.min(76,76*Math.sqrt(a.ratio*b.ratio))));
      const moves=expandMoves(before,hits);
      for(const hand of [0,1] as const){
        const p:Proposal={id:'extra-'+Math.round(at*1e6),at,hand,target,strength,method:'roll',
          anchor:time,reason:'recovery',tomScores,recovery:{left,right,peak,fixedPeak,supplemental}};
        if(!safeMove(p,hits,duration,pairs)||result.proposals.some(q=>conflictingMoves(p,q)||
           q.otherHand!==undefined&&conflictingMoves(p,{...q,hand:q.otherHand})))continue;
        const close=(t:number)=>Math.abs(tempoTime(t,clock,'midi')-time)<.105;
        if(hits.some(h=>h.limb===hand&&close(h.time))||moves.some(m=>m.hand===hand&&close(m.at)))continue;
        if(!preservesChoice(active,hits,pairs,before,[...before,p],[p]))continue;
        if(alignedRecovery(p,e.clock)){
          const base=before.filter(m=>alignedRecovery(m,e.clock));
          if(!preservesChoice(e,hits,pairs,base,[...base,p],[p]))continue;
        }
        result.proposals.push(p);
        break;
      }
    }
    result.proposals.sort((a,b)=>a.at-b.at);
  }};
}
