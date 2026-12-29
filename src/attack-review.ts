import { spectralAttacks } from './quiet-attacks.ts';
import { rollAttacks } from './fill-sync.ts';
import { ANALYSIS_RATE as rate, ONSET_RATE as hz } from './recording-sync.ts';
import { tempoTime } from './tempo-sync.ts';
import type { SyncPoints } from './two-point-sync';
import type { StrokeNote,StrokeEdit,StrokeSuggestion } from './stroke-analysis';
import type { Move } from './performance-analysis';
import { expandMoves } from './motion-sequence.ts';

export interface Evidence {
  fixed?:number[];
  support?:import('./support-peaks').Support;
  precision?:import('./precision-review').Precision;
  rechecks?:import('./sync-dynamics').Recheck[];
  learned?:import('./instrument-edges').Articulation[];
  fine?:import('./fine-sync').Adjustment[];
  clock:SyncPoints;primary:number[];weak:number[];
  // Raw spectral peaks can veto omission without counting as a strike.
  guard?:number[];spectrum?:number[];local?:number[];rolls?:number[];renewed?:number[];
  doubles?:{first:number;second:number;gap:number}[];
}
const hop=rate/hz;
export function nearest(a:number[],x:number){
  let l=0,r=a.length;
  while(l<r){const m=(l+r)>>>1;if(a[m]<x)l=m+1;else r=m;}
  return l===0||l<a.length&&a[l]-x<x-a[l-1]?l:l-1;
}

// Keep this reference independent of which notes or edits are selected.
// Require a renewed edge as well as a multi-band rise for quiet attacks.
export function attackEvidence(x:Float32Array,clock:SyncPoints,detected:StrokeSuggestion[]=[]):Evidence{
  const rolls=rollAttacks(x),primary:number[]=[],weak:number[]=[];
  let edge=0,body=0;
  const level=new Float32Array(rolls.length),bright=level.slice();
  for(let k=1;k<rolls.length;k++){
    edge=body=0;
    for(let j=k*hop;j<(k+1)*hop;j++){
      edge+=(x[j]-x[j-1])**2;body+=x[j]**2;
    }
    level[k]=Math.sqrt(body/hop);bright[k]=Math.sqrt(edge/hop);
  }
  const scale=level.slice().sort()[Math.floor(level.length*.95)]||.01;
  for(let k=6;k+4<rolls.length;k++){
    const power=rolls[k];
    if(power<.46)continue;
    const post=Math.max(level[k],level[k+1],level[k+2]);
    const rise=post/(.001+(level[k-5]+level[k-4]+level[k-3])/3);
    const snap=Math.max(bright[k],bright[k+1],bright[k+2])/(.0002+(bright[k-5]+bright[k-4]+bright[k-3])/3);
    if(post<scale*.025)continue;
    if(power>=.79&&(rise>1.42||snap>1.9))primary.push(k/hz);
    else if(power>=.53&&snap>1.32&&rise>1.12)weak.push(k/hz);
  }
  const spectral=spectralAttacks(x),guard:number[]=[];
  const known=[...primary,...weak].sort((a,b)=>a-b);
  for(let k=4;k<spectral.length-2;k++){
    if(!spectral[k])continue;
    const t=k/hz;
    if(spectral[k]>=1.5)guard.push(t);
    if(Math.abs(known[nearest(known,t)]-t)<.045)continue;
    // A quiet re-attack needs corroboration, even on a ringing head.
    if(Math.max(level[k],level[k+1],level[k+2])>=scale*.025&&
       Math.max(...rolls.subarray(k-2,k+3))>=.53)weak.push(t);
  }
  weak.sort((a,b)=>a-b);
  const edges:number[]=[];
  for(let k=0;k<rolls.length;k++)if(rolls[k]>0)edges.push(k/hz);
  return {clock,primary,weak,guard,rolls:edges,doubles:splitAttacks([...primary,...weak].sort((a,b)=>a-b),detected)};
}

// Use the original detector's two body peaks and intervening valley,
// never the user's timing or gesture choices. Don't duplicate a measured
// second onset, or split the same attack twice.
export function splitAttacks(peaks:number[],detected:StrokeSuggestion[]){
  const out:NonNullable<Evidence['doubles']>=[];
  for(const {anchor,gap} of detected){
    const first=peaks[nearest(peaks,anchor)],second=anchor+gap/1000;
    if(first===undefined||Math.abs(first-anchor)>.020||second-first<.016||
      peaks[nearest(peaks,first)+1]<second+.019||
      out.some(p=>p.first===first||Math.abs(p.second-second)<.019))continue;
    out.push({first,second,gap});
  }
  return out;
}

export function reviewPeaks(e:Evidence,includeWeak:boolean){
  return includeWeak?[...e.primary,...e.weak,...(e.doubles??[]).map(p=>p.second)].sort((a,b)=>a-b):e.primary;
}

// Sparse ordered assignment. The best prefix ending before each peak
// maximizes count first and minimizes total time error for ties.
export function matchAttacksOnce(times:number[],peaks:number[],window=.05,
    allowed?:(timeIndex:number,peakIndex:number)=>boolean){
  type Chain={i:number;j:number;count:number;cost:number;prev?:Chain};
  const tree:(Chain|undefined)[]=Array(peaks.length+1);
  function better(a?:Chain,b?:Chain){
    return !a||b&&(b.count>a.count||b.count===a.count&&b.cost<a.cost)?b:a;
  }
  function best(j:number){
    let result:Chain|undefined;
    for(;j>0;j-=j&-j)result=better(result,tree[j]);
    return result;
  }
  let left=0;
  for(let i=0;i<times.length;i++){
    const t=times[i];
    while(left<peaks.length&&peaks[left]<t-window-1e-9)left++;
    let end=left;
    while(end<peaks.length&&peaks[end]<=t+window+1e-9)end++;
    for(let j=end-1;j>=left;j--){
      if(allowed&&!allowed(i,j))continue;
      const prev=best(j);
      const link={i,j,count:(prev?.count??0)+1,cost:(prev?.cost??0)+Math.abs(peaks[j]-t),prev};
      for(let k=j+1;k<tree.length;k+=k&-k)tree[k]=better(tree[k],link);
    }
  }
  const matches=new Map<number,number>();
  for(let p=best(peaks.length);p;p=p.prev)matches.set(p.i,p.j);
  return matches;
}

// A split-only peak is conditional on the first contact and the interval.
// Match ordinary attacks first so a split cannot steal a neighbour's onset.
export function matchPerformance(times:number[],e:Evidence,includeWeak:boolean,snares?:ReadonlySet<number>){
  const peaks=reviewPeaks(e,includeWeak);
  const splits=new Map((includeWeak?e.doubles??[]:[]).map(p=>[p.second,p]));
  if(!splits.size)return {peaks,matched:matchAttacksOnce(times,peaks)};
  const index=new Map(peaks.map((p,j)=>[p,j]));
  const ordinary=peaks.filter(t=>!splits.has(t));
  const matched=new Map<number,number>();
  const main=matchAttacksOnce(times,ordinary);
  for(const [i,j] of main){
    matched.set(i,index.get(ordinary[j])!);
    if(i+1>=times.length||main.has(i+1))continue;
    if(snares&&(!snares.has(times[i])||!snares.has(times[i+1])))continue;
    const p=splits.get(peaks[index.get(ordinary[j])!+1]);
    if(!p||ordinary[j]!==p.first||Math.abs(times[i]-p.first)>.035||
        Math.abs(times[i+1]-p.second)>.035||Math.abs((times[i+1]-times[i])*1000-p.gap)>10)continue;
    matched.set(i+1,index.get(p.second)!);
  }
  return {peaks,matched};
}

export function reviewTiming(e:Evidence,notes:readonly StrokeNote[],moves:Move[],pairs:StrokeEdit[],includeWeak:boolean){
  moves=expandMoves(moves,notes);
  const replaced=new Set(moves.filter(m=>m.method!=='layer').map(m=>m.id)),edits=new Map(pairs.map(p=>[p.id,p]));
  const groups=new Map<number,{at:number;ids:string[];instrument:StrokeNote['instrument'];voices:StrokeNote['instrument'][]}>();
  const snares=new Set<number>();
  function insert(at:number,id:string,instrument:StrokeNote['instrument']){
    const t=tempoTime(at,e.clock,'midi');
    if(instrument==='snare')snares.add(t);
    const g=groups.get(t);
    if(g){g.ids.push(id);g.voices.push(instrument);}
    else groups.set(t,{at,ids:[id],instrument,voices:[instrument]});
  }
  for(const h of notes){
    const id=h.sourceEventId??'';
    if(replaced.has(id))continue;
    const p=edits.get(id);
    insert(h.time+(p?.firstMs??0)*.001,id,h.instrument);
    if(p&&p.choice!=='original')insert(h.time+(p.scoreGap??p.gap)*.001,id,h.instrument);
  }
  for(const h of moves)if(h.method!=='skip'&&h.method!=='merge')insert(h.at,h.method==='layer'?'layer-'+h.id:h.id,h.target);
  const times=[...groups.keys()].sort((a,b)=>a-b);
  const {peaks,matched}=matchPerformance(times,e,includeWeak,snares);
  const contacts=times.map(anchor=>({...groups.get(anchor)!,anchor}));
  const missing=times.flatMap((anchor,i)=>matched.has(i)?[]:[{...contacts[i],
    shared:Math.abs(peaks[nearest(peaks,anchor)]-anchor)<=.05000001}]);
  return {times,contacts,assignment:matched,reference:peaks,missing,matched:matched.size,total:times.length,peaks:peaks.length,
    f1:200*matched.size/Math.max(1,times.length+peaks.length)};
}

export function dualTiming(e:Evidence,hits:readonly StrokeNote[],moves:Move[],pairs:StrokeEdit[]){
  return [reviewTiming({...e,primary:e.spectrum??[]},hits,moves,pairs,false),reviewTiming(e,hits,moves,pairs,true)] as const;
}

// Unlike a count or a set of peaks, this comparison catches exchanges
// between two neighbours when a contact is inserted into a busy run.
export type Timing=ReturnType<typeof reviewTiming>;
export function sameOwners(before:readonly Timing[],after:readonly Timing[]){
  if(before.length!==after.length)return false;
  return before.every((old,k)=>{
    const next=after[k],owners=new Map<number,number>();
    for(const [i,j] of next.assignment)owners.set(next.reference[j],next.times[i]);
    for(const [i,j] of old.assignment)if(owners.get(old.reference[j])!==old.times[i])return false;
    return true;
  });
}
