import { nearest, reviewTiming, type Evidence, type Timing } from './attack-review.ts';
import { tempoTime, validTempo } from './tempo-sync.ts';
import type { SyncPoints } from './two-point-sync';
import type { StrokeNote, StrokeEdit } from './stroke-analysis';
import type { Move, Target } from './performance-analysis';
import { expandMoves } from './motion-sequence.ts';
import { comparisons, ownerAt } from './support-peaks.ts';

type Knot={index:number;anchor:number;next:number};
export type Adjustment=Knot & {at:number;target:Target;neighbors?:Knot[]};
export function knots(selected:Adjustment[]){
  return selected.flatMap(v=>[v,...v.neighbors??[]]);
}
export function adjustClock(base:SyncPoints,selected:Adjustment[],on=true){
  const clock=base.map(p=>({...p})) as SyncPoints;
  for(const v of knots(selected))clock[v.index].video=on?v.next:v.anchor;
  return clock;
}

// Pairs, additions and instrument decisions depend on the exact waveform
// they were auditioned against. Do not shift them to a different attack.
export function stableEdits(e:Evidence,clock:SyncPoints,moves:Move[],pairs:StrokeEdit[],notes:StrokeNote[]){
  const near=(t:number)=>Math.abs(tempoTime(t,e.clock,'midi')-tempoTime(t,clock,'midi'))<.008;
  const split=new Map(pairs.map(p=>[p.id,p]));
  return moves.every(m=>!m.sequence||near(m.sequence.start)&&near(m.sequence.end))&&expandMoves(moves,notes).every(m=>{
    if(m.method==='merge'||near(m.at))return true;
    if(m.method==='skip'||m.method==='ghost')return false;
    const a=tempoTime(m.at,e.clock,'midi'),b=tempoTime(m.at,clock,'midi');
    return [e.primary,e.spectrum??[]].every(list=>{
      const i=nearest(list,a);
      return i===nearest(list,b)&&Math.max(Math.abs(list[i]-a),Math.abs(list[i]-b))<=.035;
    });
  })&&notes.every(n=>{
    const p=split.get(n.sourceEventId??'');
    return !p||near(n.time+(p.firstMs??0)/1000)&&near(n.time+(p.scoreGap??p.gap)/1000);
  });
}

// Spread the smallest necessary displacement outwards. A run is one
// reversible edit, including the surrounding knots supporting its slope.
function spread(base:SyncPoints,index:number,next:number){
  const neighbors:Knot[]=[];
  for(const step of [-1,1]){
    let y=next;
    for(let k=index+step;k>=0&&k<base.length;k+=step){
      const p=base[k],prev=base[k-step];
      const dt=Math.abs(p.midi-prev.midi),gap=Math.abs(p.video-prev.video);
      const lo=.575*Math.max(dt,gap),hi=1.48*Math.min(dt,gap);
      if(lo>hi)return;
      const required=y+step*Math.max(lo,Math.min(hi,step*(p.video-y)));
      if(Math.abs(required-p.video)<1e-8)break;
      if(!k||k===base.length-1||Math.abs(k-index)>2||Math.abs(required-p.video)>.03||
         Math.abs(p.video-base[index].video)>.32)return;
      neighbors.push({index:k,anchor:p.video,next:required});
      y=required;
    }
  }
  return neighbors;
}

function evaluate(e:Evidence,notes:StrokeNote[],moves:Move[],pairs:StrokeEdit[]){
  return [reviewTiming({...e,primary:e.spectrum??[]},notes,moves,pairs,false),reviewTiming(e,notes,moves,pairs,true),
    ...(e.fixed?.length?[reviewTiming({...e,primary:e.fixed},notes,moves,pairs,false)]:[])];
}

function preserves(a:Timing[],b:Timing[]){
  return a.every((old,i)=>{
    const next=b[i];
    return old.times.length===next.times.length&&Array.from(old.assignment).every(([j,k])=>
      next.assignment.get(j)===k);
  });
}

// Validate the chosen subset against the current edits too. A manually
// edited pair or added hit may now own a previously free peak.
export function safeClock(e:Evidence,clock:SyncPoints,notes:StrokeNote[],moves:Move[],pairs:StrokeEdit[]){
  if(!validTempo(clock,Infinity,Infinity)||!stableEdits(e,clock,moves,pairs,notes))return false;
  const a=comparisons(e,notes,moves,pairs),b=comparisons({...e,clock},notes,moves,pairs);
  const primary=[b.live,b.fixed,b.soft];
  if(!preserves([a.live,a.fixed,a.soft],primary))return false;
  if(a.supported===a.soft)return true;
  const claimed=new Set(b.supported.assignment.values());
  for(const [i,j] of a.supported.assignment){
    if(a.soft.assignment.has(i)||b.supported.assignment.get(i)===j)continue;
    // A supplemental observation may become redundant when the very same
    // contact acquires three coincident ordinary matches. Never transfer it.
    const peaks=primary.map(r=>ownerAt(r,i)??NaN);
    if(claimed.has(j)||!(Math.max(...peaks)-Math.min(...peaks)<=.02))return false;
  }
  return true;
}

export function findAdjustments(e:Evidence,notes:StrokeNote[],moves:Move[],pairs:StrokeEdit[]){
  if(!e.spectrum?.length)return [];
  const baseline=evaluate(e,notes,moves,pairs);
  const [broad,expanded]=baseline;
  const splits=new Set(e.doubles?.map(p=>p.second));
  const [a,b]=baseline.map(r=>{
    const used=new Set(r.assignment.values());
    return r.reference.filter((p,i)=>!used.has(i)&&!splits.has(p));
  });
  if(!a.length||!b.length)return [];
  const second=new Set(expanded.missing.filter(m=>!m.shared).map(m=>m.anchor));
  const index=new Map(e.clock.map((p,i)=>[p.video,i]));
  const result:Adjustment[]=[];
  const times=broad.times;
  let current=baseline;
  // Never touch an endpoint or two adjoining anchors. This makes
  // individual previews independent of which other changes are active.
  for(const m of broad.missing){
    const w=m.anchor,i=index.get(w);
    if(!i||i>=e.clock.length-1||!second.has(w)||m.shared||result.length>=64||
      (result.at(-1)?.index??-2)>=i-1)continue;
    const left=e.clock[i-1],right=e.clock[i+1],p=e.clock[i];
    const u=a[nearest(a,w)],v=b[nearest(b,w)],k=nearest(times,w);
    if(k===0||k>=times.length-1||p.midi!==m.at||Math.abs(u-v)>.020001||
      Math.max(Math.abs(u-w),Math.abs(v-w))>.100001)continue;
    const lo=Math.max(w-.06,left.video+.575*(p.midi-left.midi),right.video-1.48*(right.midi-p.midi),
      times[k-1]+.575*(w-times[k-1]),times[k+1]-1.48*(times[k+1]-w));
    const hi=Math.min(w+.06,left.video+1.48*(p.midi-left.midi),right.video-.575*(right.midi-p.midi),
      times[k-1]+1.48*(w-times[k-1]),times[k+1]-.575*(times[k+1]-w));
    const next=Math.max(lo,Math.min(hi,(u+v)/2));
    if(lo>hi||Math.max(Math.abs(u-next),Math.abs(v-next))>.05)continue;
    const item={index:i,at:m.at,anchor:w,next,target:m.instrument};
    const clock=adjustClock(e.clock,[...result,item]);
    if(!validTempo(clock,Infinity,Infinity)||!stableEdits(e,clock,moves,pairs,notes))continue;
    const test=evaluate({...e,clock},notes,moves,pairs);
    if(!preserves(current,test)||!test.slice(0,2).every((r,j)=>r.matched>current[j].matched&&r.assignment.has(k)))continue;
    result.push(item);
    current=test;
  }
  // Recover an unassigned onset that cannot fit at a single knot. Retry
  // ordered assignment across the run, leaving a boundary between edits.
  const blocked=new Set<number>();
  // The fixed reference vetoes lost owners. A peak absent from that list
  // cannot veto a neighbour supported by both live detectors.
  const supported=new Set(times.filter((_,k)=>broad.assignment.has(k)&&expanded.assignment.has(k)));
  function reserve(k:number){for(const j of [k-1,k,k+1])blocked.add(j);}
  for(const v of result)reserve(v.index);
  for(const m of broad.missing){
    const w=m.anchor,i=index.get(w),k=nearest(times,w);
    if(!i||i>=e.clock.length-1||blocked.has(i)||m.shared||!second.has(w)||
       result.length>=64||e.clock[i].midi!==m.at||k===0||k===times.length-1)continue;
    const u=a[nearest(a,w)],v=b[nearest(b,w)];
    if(Math.abs(u-v)>.020001||Math.max(Math.abs(u-w),Math.abs(v-w))>.100001)continue;
    for(const limit of [.06,.055,.05,.045,.04,.035,.03,.025,.02,.015,.01]){
      const next=w+Math.max(-limit,Math.min(limit,(u+v)/2-w));
      if(Math.max(Math.abs(u-next),Math.abs(v-next))>.05)break;
      const neighbors=spread(e.clock,i,next);
      if(!neighbors?.length||neighbors.some(n=>blocked.has(n.index)||!supported.has(n.anchor)))continue;
      const item={index:i,at:m.at,anchor:w,next,target:m.instrument,neighbors};
      const clock=adjustClock(e.clock,[...result,item]);
      if(!validTempo(clock,Infinity,Infinity)||!stableEdits(e,clock,moves,pairs,notes))continue;
      const test=evaluate({...e,clock},notes,moves,pairs);
      if(!preserves(current,test)||!test.slice(0,2).every((r,j)=>r.matched>current[j].matched&&
        r.reference[r.assignment.get(k)??-1]===(j?v:u)&&r.times.every((t,h)=>{
          if(!h||t===times[h]&&r.times[h-1]===times[h-1])return true;
          const ratio=(t-r.times[h-1])/(times[h]-times[h-1]);
          return ratio>=.575-1e-8&&ratio<=1.48+1e-8;
        })))continue;
      result.push(item);
      knots([item]).forEach(n=>reserve(n.index));
      current=test;
      break;
    }
  }
  return result.sort((a,b)=>a.index-b.index);
}
