import { nearest, type Evidence, type Timing } from './attack-review.ts';
import { vacantPeaks } from './final-review.ts';
import type { Target, Proposal } from './performance-analysis';
import type { tomClassifier } from './phrase-analysis';
import type { Limits } from './precision-review';
import type { Observation } from './stereo-attacks';
import { ownerAt, type comparisons } from './support-peaks.ts';
import { renewedBand } from './voice-evidence.ts';

type Checks=ReturnType<typeof comparisons>;
export type TomGap={
  time:number;target:Target;peak:number;fixedPeak:number;left:number;right:number;
  start:number;end:number;supplemental?:boolean;tomScores?:Proposal['tomScores'];
};

function unused(r:Timing){
  const used=new Set(r.assignment.values());
  return (t:number)=>{
    const j=nearest(r.reference,t);
    if(Math.abs(r.reference[j]-t)<=.012&&!used.has(j))return r.reference[j];
  };
}

// A pitch alone cannot identify a drum head. Require matching singleton
// toms around the gap when relying on an additional resonance peak.
export function tomGaps(refs:Checks,e:Evidence){
  const {live,fixed,soft,supported}=refs;
  const available=unused(supported),app=unused(live),reference=unused(fixed);
  const gaps:TomGap[]=[];
  for(const {time,voice} of e.support?.peaks??[]){
    if(voice!=='tom'||available(time)!==time)continue;
    const peak=app(time),fixedPeak=reference(time);
    if(peak===undefined||fixedPeak===undefined||Math.abs(peak-fixedPeak)>.012)continue;
    let i=nearest(live.times,time);
    if(live.times[i]<time)i++;
    if(!i||i===live.times.length)continue;
    const a=live.contacts[i-1],b=live.contacts[i],target=a.instrument;
    if(!target.startsWith('tom')||target!==b.instrument||a.ids.length!==1||b.ids.length!==1)continue;
    const left=a.anchor,right=b.anchor,short=Math.min(time-left,right-time);
    if(short<.075||right-left>.32||Math.max(time-left,right-time)>1.4*short)continue;
    if(![fixed,live,soft].every(r=>[i-1,i].every(k=>
      Math.abs((ownerAt(r,k)??Infinity)-r.times[k])<=.025)))continue;
    gaps.push({time,target,peak,fixedPeak,left,right,start:left,end:right,supplemental:true});
    if(gaps.length===32)break;
  }
  return gaps;
}

function handVoice(r:Timing,i:number){
  const notes=r.contacts[i]?.voices.filter(v=>v!=='kick'&&v!=='pedalHat');
  if(notes?.length===1)return notes[0];
}

// Look for three *ordinary* unclaimed peaks inside a fill. One pedal
// can accompany a tom. Multiple hands, a conflicting kit fingerprint or
// an uncertain landing make the proposed instrument ambiguous.
export function fillTomGaps(refs:Checks,e:Evidence,seen:Map<number,Observation>,limits:Limits,
    identify:ReturnType<typeof tomClassifier>){
  const {live,fixed,soft}=refs;
  const reference=unused(fixed),gaps:TomGap[]=[];
  for(const {time,peak,left,right} of vacantPeaks([live,soft],e)){
    const fixedPeak=reference(time),m=seen.get(time);
    if(!m||fixedPeak===undefined||Math.abs(fixedPeak-peak)>.012||right-left>.32||
      Math.max(right-time,time-left)>1.5*Math.min(right-time,time-left))continue;
    const i=nearest(live.times,left),target=handVoice(live,i);
    if(!target?.startsWith('tom'))continue;
    const next=handVoice(live,i+1),landing=next==='crash'||next==='ride';
    if(landing?(handVoice(live,i-1)!==target||left-live.times[i-1]>.25):next!==target)continue;
    const level=limits.levels.get(target),tone=m.resonance;
    if(!level||m.level<level*.18||m.bass>=.2||!tone||tone.share<.35||
       m.commonRise.body<3||m.commonRise.snap<1||m.spectrum.value<limits.spectrum||
       Math.abs(m.spectrum.offset)>=16||Math.abs(m.spectrum.offset-m.edge.offset)>8||
       !renewedBand(m,target,limits))continue;
    const prediction=identify(time,[target]);
    if(!prediction||prediction.target!==target&&(landing||prediction.target!==undefined))continue;
    const scores=prediction.tomScores,score=scores[target];
    if(!score||score<Math.max(...Object.values(scores))-5)continue;
    // Test the actual neighbouring peaks, not idealized score positions.
    if(![fixed,live].every(r=>[i,i+1].every(k=>Math.abs((ownerAt(r,k)??Infinity)-r.times[k])<=.025)))continue;
    const start=ownerAt(live,i)!,end=ownerAt(live,i+1)!;
    if(time-start<.06||end-time<.06)continue;
    gaps.push({time,target,peak,fixedPeak,left,right,start,end,tomScores:scores});
    if(gaps.length===32)break;
  }
  return gaps;
}
