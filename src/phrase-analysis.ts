import { rollAttacks } from './fill-sync.ts';
import { nearest, matchAttacksOnce, type Evidence } from './attack-review.ts';
import { ANALYSIS_RATE as rate, ONSET_RATE } from './recording-sync.ts';
import { tempoTime } from './tempo-sync.ts';
import type { StrokeNote } from './stroke-analysis';
import type { Measurement,Proposal } from './performance-analysis';

type Offer=(p:Proposal)=>boolean;
const toms=['tomHigh','tomMid','tomLow'] as const;
const tom=(s:string)=>toms.some(t=>t===s);

// Sample a short attack and the pitched decay separately. A single
// resonant frequency is frequently shared by two heads in the same kit.
function fingerprint(x:Float32Array,t:number){
  const start=Math.round(rate*t);
  if(start<0||start+960>x.length)return;
  const features:number[]=[];
  let first=0;
  for(const offset of [0,400]){
    const bins:number[]=[];
    for(let f=75;f<=600;f+=25){
      const c=2*Math.cos(2*Math.PI*f/rate);
      let a=0,b=0;
      for(let j=start+offset;j<start+offset+560;j++){
        const next=x[j]+c*a-b;
        b=a;a=next;
      }
      bins.push(Math.sqrt(Math.max(0,a*a+b*b-c*a*b)));
    }
    const norm=Math.hypot(...bins);
    if(norm<.01)return;
    if(!offset)first=norm;
    features.push(...bins.map(n=>n/norm),Math.min(2,norm/first)*.3);
  }
  return features;
}
export function tomClassifier(x:Float32Array,hits:StrokeNote[],e:Evidence,excluded=new Set<string>()){
  const times=hits.map(n=>tempoTime(n.time,e.clock,'midi'));
  const examples=hits.flatMap((h,i)=>{
    if(excluded.has(h.sourceEventId!)||!tom(h.instrument)||times[i]-times[i-1]<.06||times[i+1]-times[i]<.06)return [];
    const at=e.primary[nearest(e.primary,times[i])];
    if(at===undefined||Math.abs(times[i]-at)>.025)return [];
    const vector=fingerprint(x,at);
    return vector?[{at,vector,target:h.instrument}]:[];
  });
  const pools=toms.map(target=>({target,rows:examples.filter(p=>p.target===target)}))
    .filter(p=>p.rows.length>=4);
  function rank(at:number,vector:number[],context:string[]){
    // Equal quotas, spread across the take. Exclude the query before sampling.
    const sets=pools.map(p=>({...p,rows:p.rows.filter(v=>Math.abs(v.at-at)>.06)}));
    const count=Math.min(32,...sets.map(p=>p.rows.length));
    if(count<3||sets.length<2)return [];
    return sets.map(({target,rows})=>{
      const d=Array.from({length:count},(_,k)=>{
        const sample=rows[Math.floor((k+.5)*rows.length/count)].vector;
        const half=vector.length/2;
        let sum=0;
        for(let j=0;j<half;j++){
          const a=sample[j]-vector[j],b=sample[j+half]-vector[j+half];
          sum+=a*a+.85*b*b+.22*(a-b)**2;
        }
        return Math.sqrt(sum);
      }).sort((a,b)=>a-b);
      return {target,score:(d[0]+d[1]+d[2])/3*(context.includes(target)?.94:1)};
    }).sort((a,b)=>a.score-b.score);
  }
  // Reject strong leave-one-out contradictions simultaneously.
  const suspicious=new Set(examples.filter(p=>{
    const r=rank(p.at,p.vector,[]),own=r.find(v=>v.target===p.target);
    return own&&r[0].score<.75&&r[0].score<.68*own.score;
  }));
  for(const pool of pools){
    const clean=pool.rows.filter(p=>!suspicious.has(p));
    pool.rows=clean.length>=4?clean:[];
  }
  for(let i=pools.length-1;i>=0;i--)if(!pools[i].rows.length)pools.splice(i,1);
  return (at:number,context:string[])=>{
    const vector=fingerprint(x,at);
    if(!vector)return;
    const ranked=rank(at,vector,context);
    if(!ranked.length)return;
    const tomScores=Object.fromEntries(ranked.map(r=>[r.target,Math.round(100*Math.exp(-r.score))]));
    const target=ranked[0].score<.83&&ranked[0].score<ranked[1].score*.78?ranked[0].target:undefined;
    return {target,tomScores};
  };
}
export function learnToms(x:Float32Array,hits:StrokeNote[],e:Evidence){
  const predict=tomClassifier(x,hits,e);
  return (at:number,context:string[])=>predict(at,context)?.target;
}

export function reviewPhrases(x:Float32Array,hits:StrokeNote[],e:Evidence,levels:Measurement[],
    proposals:Proposal[],offer:Offer,reserved:Set<string>,broad?:Float32Array){
  const local=rollAttacks(x);
  const notes=hits.filter(h=>h.sourceEventId&&(h.limb===0||h.limb===1)&&(h.instrument==='snare'||tom(h.instrument)));
  if(!notes.length)return;
  const stamps=notes.map(h=>tempoTime(h.time,e.clock,'midi'));
  const peaks=[...e.primary,...e.weak].sort((a,b)=>a-b);
  const times=[...new Set(hits.map(n=>tempoTime(n.time,e.clock,'midi')))];
  const assigned=matchAttacksOnce(times,peaks,.035);
  const support=new Map(Array.from(assigned,([i,j])=>[times[i],peaks[j]]));
  const quiet=new Set(e.weak);
  const byId=new Map(levels.map(m=>[m.id,m]));
  const occupied=new Set(proposals.map(p=>p.id));
  const predict=tomClassifier(x,hits,e,new Set(proposals.filter(p=>p.from||p.method==='skip').map(p=>p.id)));
  const around=(i:number)=>[notes[i-1]?.instrument,notes[i+1]?.instrument];
  for(const p of proposals){
    if(!tom(p.target)&&!tom(p.from??''))continue;
    const i=nearest(stamps,p.anchor);
    const vote=predict(p.anchor,[notes[i].instrument,...around(i)]);
    p.tomScores=vote?.tomScores;
    if(p.method!=='roll')continue;
    const target=vote?.target;
    if(target&&target!==p.target){p.alternative=p.target;p.target=target;}
  }
  const gaps:Proposal[]=[];
  for(let i=0;i<notes.length;i++){
    const note=notes[i],at=note.time,id=note.sourceEventId!,anchor=stamps[i];
    const target=note.instrument,hand=note.limb as 0|1;
    // A split tom voicing is a single instant. Only consider it when
    // neither hand has independent support, never train on a mixture.
    const left=stamps[i-1]===anchor?i-2:i-1,right=stamps[i+1]===anchor?i+2:i+1;
    const simultaneous=left!==i-1||right!==i+1;
    if(simultaneous&&(!tom(target)||support.has(anchor)))continue;
    const prev=anchor-stamps[left],next=stamps[right]-anchor;
    if(reserved.has(id)||occupied.has(id)||prev<.05||next<.05)continue;
    const onset=support.get(anchor);
    if(onset!==undefined&&quiet.has(onset)){
      const index=nearest(times,anchor);
      if(![index-1,index+1].some(j=>Math.abs(times[j]-anchor)<.34&&support.has(times[j])&&!quiet.has(support.get(times[j])!)))continue;
      const m=byId.get(id);
      const value=Math.min(-38,m?.value??-56);
      if(m)Object.assign(m,{value,anchor:onset,ghost:true});
      else levels.push({id,at,instrument:target,value,anchor:onset,ghost:true});
      continue;
    }
    if(onset!==undefined&&tom(target)){
      const vote=predict(onset,around(i)),choice=vote?.target;
      if(choice&&choice!==target&&notes.some(n=>n.instrument===choice&&n.limb===hand))
        offer({id,at,anchor:onset,target:choice,from:target,hand,strength:72,learned:true,tomScores:vote?.tomScores});
      continue;
    }
    if(onset!==undefined||!(prev<=.23&&next<=.23)||Math.abs(peaks[nearest(peaks,anchor)]-anchor)<.055)continue;
    // A strong attack can fail the energy gate on a ringing head.
    // Protect it even when it has no full-band assignment.
    const k=Math.round(anchor*ONSET_RATE);
    if(Math.max(...local.subarray(Math.max(0,k-6),k+7))>=.62||
       broad&&Math.max(...broad.subarray(Math.max(0,k-6),k+7))>=.25)continue;
    // Review weak interstitial strokes only within an anchored run.
    if(![left-1,left].some(j=>support.has(stamps[j])&&anchor-stamps[j]<.32)||
       ![right,right+1].some(j=>support.has(stamps[j])&&stamps[j]-anchor<.32))continue;
    gaps.push({id,at,anchor,target,hand,method:'skip',strength:25});
  }
  // Keep runs short enough for a single audition, including the bookends.
  for(let i=0;i<gaps.length;){
    const start=i++;
    while(i<gaps.length&&gaps[i].anchor-gaps[i-1].anchor<=.39&&gaps[i].anchor-gaps[start].anchor<=1.05)i++;
    const group=gaps.slice(start,i);
    const accepted=group.filter(offer);
    if(accepted.length>1)for(const p of accepted)p.density=accepted[0].id;
  }
}

// Check the complete omission set, including early roll proposals. A shared
// instant disappears only if *every* voice is removed. Preserve the original
// assignment of each lost peak, then repeat for neighbouring reassignments.
export function protectOmissions(hits:StrokeNote[],e:Evidence,proposals:Proposal[],levels:Measurement[]){
  const skips=proposals.filter(p=>p.method==='skip');
  if(!skips.length)return;
  const times=[...new Set(hits.map(h=>tempoTime(h.time,e.clock,'midi')))].sort((a,b)=>a-b);
  const peaks=[...e.primary,...e.weak].sort((a,b)=>a-b);
  const before=matchAttacksOnce(times,peaks);
  const omit=new Set(skips.map(p=>p.id)),guard=e.guard??[];
  const protectedAt=new Map<number,number>();
  for(const p of skips){
    const peak=guard[nearest(guard,p.anchor)];
    if(Math.abs(peak-p.anchor)<=.025)protectedAt.set(p.at,peak);
  }
  for(;;){
    const remaining=[...new Set(hits.filter(h=>!omit.has(h.sourceEventId!)||protectedAt.has(h.time))
      .map(h=>tempoTime(h.time,e.clock,'midi')))].sort((a,b)=>a-b);
    const used=new Set(matchAttacksOnce(remaining,peaks).values());
    const lost=new Set<number>();
    for(const [i,j] of before)if(!used.has(j))lost.add(times[i]);
    if(!lost.size)break;
    let changed=false;
    for(const p of skips){
      if(protectedAt.has(p.at)||!lost.has(p.anchor))continue;
      protectedAt.set(p.at,peaks[nearest(peaks,p.anchor)]);changed=true;
    }
    if(!changed){
      // An ambiguous chain can move the unused peak to an unedited note.
      // Retain all removed anchors that originally had independent support.
      for(const [i,j] of before)for(const p of skips)if(p.anchor===times[i])protectedAt.set(p.at,peaks[j]);
      break;
    }
  }
  for(let i=proposals.length-1;i>=0;i--){
    const p=proposals[i],anchor=protectedAt.get(p.at);
    if(p.method!=='skip'||anchor===undefined)continue;
    proposals.splice(i,1);
    const m=levels.find(l=>l.id===p.id);
    // Keep a strong stroke as-is. Offer dynamics on quieter attacks.
    if(e.primary.some(t=>Math.abs(t-p.anchor)<=.05))continue;
    if(m)Object.assign(m,{ghost:true,anchor,value:Math.min(-38,m.value)});
    else levels.push({id:p.id,at:p.at,anchor,instrument:p.target,ghost:true,value:-50});
  }
  const groups=new Map<string,Proposal[]>();
  for(const p of proposals)if(p.density){
    const group=groups.get(p.density)??[];
    group.push(p);groups.set(p.density,group);
  }
  for(const group of groups.values())for(const p of group)p.density=group.length>1?group[0].id:undefined;
}
