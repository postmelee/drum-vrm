import { dualTiming, matchAttacksOnce, nearest, reviewPeaks, reviewTiming, type Evidence, type Timing } from './attack-review.ts';
import type { Limits } from './precision-review';
import type { Observation } from './stereo-attacks';
import type { Separation } from './roll-separation';
import type { StrokeNote, StrokeEdit } from './stroke-analysis';
import type { Move } from './performance-analysis';
import { ONSET_RATE } from './recording-sync.ts';

export type BandPeak={time:number;voice:'kick'|'tom';hz:number};
export type Support={peaks:BandPeak[];runs:Separation[];checks?:import('./band-review').BandReview[]};
export type Probe={time:number;power:number;spectral:number};
const radius=.045;
const beside=(a:number[],t:number)=>Math.abs(a[nearest(a,t)]-t)<radius-1e-9;

// Inspect the recording independently of which MIDI strokes are present.
// Sample uniformly on longer takes. All detected peaks, even unused ones,
// remain in the supplemental denominator.
export function bandProbes(e:Evidence,roll:Float32Array,spectrum:Float32Array){
  const used=reviewPeaks(e,true),probes:Probe[]=[];
  for(let k=0;k<roll.length;k++){
    const time=k/ONSET_RATE,power=roll[k],spectral=spectrum[k]??0;
    if((power>=.46||spectral>=1.5)&&!beside(used,time))probes.push({time,power,spectral});
  }
  const limit=4096;
  if(probes.length<=limit)return probes;
  return Array.from({length:limit},(_,i)=>probes[Math.floor((i+.5)*probes.length/limit)]);
}

type Candidate=BandPeak & {rank:number};
export function bandCandidate(p:Probe,m:Observation,l:Limits):Candidate|undefined{
  const {edge,spectrum,commonRise:r,resonance:t}=m;
  if(l.controls<32||m.channels!==2||m.level<=.001||edge.value<l.edge||
    Math.max(Math.abs(edge.offset),Math.abs(spectrum.offset))>=16||
    Math.abs(edge.offset-spectrum.offset)>8)return;
  const rank=Number(spectrum.value>=l.spectrum)+Math.min(edge.value/l.edge,spectrum.value/l.spectrum)+
    .2*(p.power+.2*Math.min(p.spectral,3));
  if(p.power>=.46&&spectrum.value>=1&&m.bass>=.65&&m.bassHz<=90&&r.bass>=6)
    return {time:p.time,voice:'kick',hz:m.bassHz,rank};
  if(spectrum.value<l.spectrum||!t||t.tone<=95||t.tone>180||t.share<.35)return;
  const shifted=p.spectral>=1.5&&(t.jump>=.38||r.snap>=1);
  const renewed=p.power>=.53&&Math.max(r.body,r.head)>=2&&(t.gain>=6||r.snap>=1);
  if(shifted||renewed)return {time:p.time,voice:'tom',hz:t.tone,rank};
}

export function selectBands(candidates:Candidate[]):BandPeak[]{
  const selected:BandPeak[]=[];
  for(const {time,voice,hz} of candidates.slice().sort((a,b)=>b.rank-a.rank||a.time-b.time)){
    if(!selected.some(p=>Math.abs(p.time-time)<radius-1e-9))selected.push({time,voice,hz});
  }
  return selected.sort((a,b)=>a.time-b.time);
}

export function ownerAt(r:Timing,index:number){
  const j=r.assignment.get(index);
  return j===undefined?undefined:r.reference[j];
}

// Retain all ordinary and conditional assignments. Only fit unused
// candidates between the two already claimed neighbours. A close peak
// on another reference cannot support two different contacts.
export function supplement(soft:Timing,others:Timing[],bands:BandPeak[]){
  const {times,assignment}=soft;
  const reference=[...soft.reference,...bands.map(p=>p.time)].sort((a,b)=>a-b);
  const position=new Map(reference.map((p,i)=>[p,i]));
  const linked=new Map<number,number>(),blocked=new Map<number,number[]>();
  const peaks=bands.map(p=>p.time);
  for(const r of others){
    for(const [i,j] of r.assignment){
      const candidate=nearest(peaks,r.reference[j]);
      if(Math.abs(peaks[candidate]-r.reference[j])<=.020000001){
        const owners=blocked.get(candidate)??[];
        owners.push(r.times[i]);blocked.set(candidate,owners);
      }
    }
  }
  const left:number[]=[],right:number[]=[];
  let low=-Infinity,high=Infinity;
  for(let i=0;i<times.length;i++){
    const j=times.length-1-i;
    left[i]=low;right[j]=high;
    low=ownerAt(soft,i)??low;high=ownerAt(soft,j)??high;
  }
  const extra=matchAttacksOnce(times,peaks,.05,(i,j)=>
    !assignment.has(i)&&peaks[j]>left[i]&&peaks[j]<right[i]&&
    !blocked.get(j)?.some(t=>t!==times[i]));
  for(const [i,j] of assignment)linked.set(i,position.get(soft.reference[j])!);
  for(const [i,j] of extra)linked.set(i,position.get(peaks[j])!);
  const missing=soft.contacts.flatMap((v,i)=>linked.has(i)?[]:[{...v,
    shared:Math.abs(reference[nearest(reference,v.anchor)]-v.anchor)<=.050000001}]);
  return {...soft,missing,reference,assignment:linked,matched:linked.size,peaks:reference.length,
    f1:200*linked.size/Math.max(1,times.length+reference.length)};
}

export function comparisons(e:Evidence,hits:readonly StrokeNote[],moves:Move[],pairs:StrokeEdit[]){
  const [live,soft]=dualTiming(e,hits,moves,pairs);
  const fixed=e.fixed?reviewTiming({...e,primary:e.fixed},hits,moves,pairs,false):live;
  const bands=e.support?.peaks;
  const supported=bands?.length?supplement(soft,[fixed,live],bands):soft;
  return {live,soft,fixed,supported};
}
export function protectedTimings(e:Evidence,hits:readonly StrokeNote[],moves:Move[],pairs:StrokeEdit[]){
  const {fixed,live,soft,supported}=comparisons(e,hits,moves,pairs);
  return [...new Set([live,soft,fixed,supported])];
}
