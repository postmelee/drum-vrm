import { findAdjustments } from './fine-sync.ts';
import { syncLevels } from './sync-dynamics.ts';
import { instrumentEdges } from './instrument-edges.ts';
import { matchAttacksOnce, nearest } from './attack-review.ts';
import { spectralAttacks } from './quiet-attacks.ts';
import { rollAttacks } from './fill-sync.ts';
import { conflictingMoves, safeMove, type Analysis, type Proposal } from './performance-analysis.ts';
import { protectOmissions, tomClassifier } from './phrase-analysis.ts';
import { ANALYSIS_RATE, ONSET_RATE } from './recording-sync.ts';
import type { StrokeNote } from './stroke-analysis';
import { tempoTime } from './tempo-sync.ts';

// Compare three consecutive windows. Predict the tail from the previous
// two, limiting its rate of decay so a steady ring cannot count as a hit.
export function renewal(x:Float32Array,t:number,spacing:number){
  const n=Math.round(ANALYSIS_RATE*Math.min(.025,Math.max(.008,spacing*.3)));
  const start=Math.round(t*ANALYSIS_RATE);
  let low=0,mid=0;
  const bands=Array.from({length:3},()=>[0,0,0]);
  for(let i=-2*n-80;i<n;i++){
    const v=x[start+i]??0;
    low+=.13*(v-low);mid+=.52*(v-mid);
    if(i< -2*n)continue;
    const b=bands[Math.floor(i/n)+2];
    b[0]+=(mid-low)**2;b[1]+=(v-mid)**2;b[2]+=v*v;
  }
  const [body,edge,full]=bands[2].map((v,j)=>{
    const floor=.0005,prev=Math.sqrt(bands[1][j]/n),older=Math.sqrt(bands[0][j]/n);
    const tail=prev*Math.max(.82,Math.min(1,prev/(older+floor)));
    return Math.sqrt(v/n)/(floor+tail);
  });
  return {body,edge,full,fresh:body>1.28&&edge>1.14&&full>1.06||edge>1.7&&body>1.1&&full>1.14};
}
const near=(v:number[],t:number,s:number)=>Math.abs(v[nearest(v,t)]-t)<=s;

// Include unassigned subdivisions that may become new omission proposals.
export function reviewWindows(hits:StrokeNote[],result:Analysis){
  const times=new Set(result.proposals.filter(p=>p.method==='skip').map(p=>p.anchor));
  const e=result.evidence;
  if(e)for(const h of hits){
    if(h.instrument!=='snare'&&!h.instrument.startsWith('tom'))continue;
    const t=tempoTime(h.time,e.clock,'midi');
    if(!near(e.primary,t,.05)&&!near(e.weak,t,.05))times.add(t);
  }
  return [...times].sort((a,b)=>a-b);
}

export function finalizeRuns(x:Float32Array,hits:(StrokeNote & {velocity:number})[],duration:number,result:Analysis,extra:number[],roll=rollAttacks(x),strong:number[]=[]){
  const {evidence:e,proposals,levels,pairs}=result;
  if(!e?.spectrum)return;
  const spectrum=e.spectrum;
  const original=hits.slice().sort((a,b)=>a.time-b.time);
  const time=(h:StrokeNote)=>tempoTime(h.time,e.clock,'midi');
  const times=[...new Set(original.map(time))];
  const peaks=[...e.primary,...e.weak].sort((a,b)=>a-b);
  const unsupported=(v:number[])=>{
    const matched=matchAttacksOnce(times,v);
    return new Set(times.filter((_,i)=>!matched.has(i)));
  };
  const miss=unsupported(spectrum),softMiss=unsupported(peaks);
  // A weak local edge can deprioritize a review without manufacturing a
  // reference onset. Include pedals and cymbals as well as drum heads.
  e.renewed=times.filter((t,i)=>{
    if(!miss.has(t)||!softMiss.has(t))return false;
    const spacing=Math.min(t-times[i-1]||.1,times[i+1]-t||.1);
    return [-.015,0,.015].some(offset=>renewal(x,t+offset,spacing).fresh);
  });
  const hands=original.filter(n=>n.sourceEventId&&(n.limb===0||n.limb===1)&&
    (n.instrument==='snare'||n.instrument.startsWith('tom')));
  const stamps=hands.map(time);
  const guards=new Set([...(e.guard??[]),...strong]);
  const accept=(p:Proposal)=>{
    if(proposals.length>=512||proposals.some(m=>conflictingMoves(m,p))||!safeMove(p,original,duration,pairs))return false;
    proposals.push(p);return true;
  };
  const classifier=tomClassifier(x,original,e,new Set(proposals.filter(p=>p.from||p.method==='skip').map(p=>p.id)));
  const byId=new Map(proposals.map(p=>[p.id,p]));
  for(let i=0;i<stamps.length;i++){
    const t=stamps[i],note=hands[i],id=note.sourceEventId!,p=byId.get(id);
    const prev=t-stamps[i-1],next=stamps[i+1]-t;
    const spacing=Math.min(prev||.1,next||.1);
    const edge=extra[nearest(extra,t)];
    const guarded=near(extra,t,.025);
    const power=Math.max(...roll.subarray(Math.max(0,Math.round(t*ONSET_RATE)-5),Math.round(t*ONSET_RATE)+6));
    const sound=renewal(x,guarded?edge:t,spacing);
    const written=renewal(x,t,spacing);
    // The spectral peak can precede the body by a few milliseconds.
    if(guarded&&(!miss.has(t)||sound.fresh||power>=.65||
      written.body>1.25&&written.full>1.2&&sound.edge>1.2))guards.add(edge);
    if(p||!miss.has(t)||!softMiss.has(t)||!(prev>=.05&&next>=.05&&prev<=.19&&next<=.19))continue;
    if(near(peaks,t,.05)||near(spectrum,t,.05)||near(e.guard??[],t,.025)||pairs.some(a=>a.id===id))continue;
    const anchored=(direction:number)=>[1,2,3].some(j=>{
      const other=stamps[i+j*direction];
      return Math.abs(t-other)<=.25&&near(peaks,other,.035);
    });
    if(!anchored(-1)||!anchored(1))continue;
    if((sound.fresh&&power>.45)||near(strong,t,.025)){
      const level=levels.find(l=>l.id===id);
      if(level)Object.assign(level,{anchor:t,ghost:true,value:Math.min(-38,level.value)});
      else levels.push({at:note.time,anchor:t,instrument:note.instrument,id,value:-50,ghost:true});
    }else if(!sound.fresh&&power<.7&&sound.full<1.25&&(note.velocity<=80||power<.45&&sound.edge<1.12)){
      accept({at:note.time,anchor:t,id,method:'skip',strength:25,target:note.instrument,hand:note.limb as 0|1});
    }
  }
  // Restore a missing alternating subdivision only with two independent
  // onsets and a renewed attack. Do not cross a written hand reservation.
  for(let i=1;i<stamps.length;i++){
    const a=stamps[i-1],b=stamps[i],step=(b-a)/2;
    if(step<.056||step>.115||hands[i].limb!==hands[i-1].limb)continue;
    if(![a-stamps[i-2],stamps[i+1]-b].some(g=>Math.abs(g-step)<.25*step))continue;
    const anchor=peaks[nearest(peaks,a+step)];
    if(!near(peaks,a+step,.23*step)||!near(spectrum,anchor,.015)||near(times,anchor,.05)||!renewal(x,anchor,step).fresh)continue;
    const context=[hands[i-1].instrument,hands[i].instrument];
    const vote=context.some(t=>t.startsWith('tom'))?classifier(anchor,context):undefined;
    const target=vote?.target??(context[0]===context[1]?context[0]:undefined);
    if(!target)continue;
    const at=Math.round(tempoTime(anchor,e.clock,'video')*1e6)/1e6;
    accept({at,anchor,id:'extra-'+Math.round(at*1e6),method:'roll',hand:hands[i].limb===1?0:1,
      target,strength:e.weak.includes(anchor)?32:64,tomScores:vote?.tomScores});
  }
  e.guard=[...guards].sort((a,b)=>a-b);
  protectOmissions(original,e,proposals,levels);
  protectOmissions(original,{...e,primary:spectrum,weak:[]},proposals,levels);
  const local=spectralAttacks(x);
  e.local=[];
  for(let i=0;i<local.length;i++)if(local[i])e.local.push(i/ONSET_RATE);
  e.learned=instrumentEdges(x,original,e,result,roll,accept);
  // Detect co-located voices before displaying either as a separate
  // gesture. Preserve the authored contact and offer a display-only merge.
  for(let i=1;i<original.length;i++){
    const h=original[i];
    if(!h.sourceEventId||h.time!==original[i-1].time||h.limb===null)continue;
    const sibling=original.find(n=>n!==h&&n.time===h.time&&n.limb===h.limb&&n.instrument===h.instrument);
    if(!sibling||proposals.some(p=>p.id===sibling.sourceEventId))continue;
    accept({id:h.sourceEventId,at:h.time,anchor:time(h),target:h.instrument,
      hand:h.limb as Proposal['hand'],method:'merge',strength:60});
  }
  // A second sticking must be safe with both the source and every other
  // proposed stroke. Do not offer a combination of two unsafe alternatives.
  const alternatives:Proposal[]=[];
  for(const p of proposals){
    if(p.method!=='roll')continue;
    const hand=p.hand===0?1:0,other={...p,hand} as Proposal;
    if(!safeMove(other,original,duration,pairs)||proposals.some(q=>p!==q&&conflictingMoves(q,other))||
        alternatives.some(q=>conflictingMoves(q,other)))continue;
    p.otherHand=hand;alternatives.push(other);
  }
  const edits=pairs.map(p=>({...p,choice:'flam' as const}));
  e.fine=findAdjustments(e,original,proposals,edits);
  e.rechecks=syncLevels(x,e,original,levels);
  levels.sort((a,b)=>a.at-b.at);
  proposals.sort((a,b)=>a.at-b.at);
  groupSkips(proposals);
}

export function groupSkips(proposals:Proposal[]){
  const skips=proposals.filter(p=>p.method==='skip'&&!p.manual);
  for(let i=0;i<skips.length;){
    const start=i++;
    while(i<skips.length&&skips[i].reason===skips[start].reason&&
      skips[i].anchor-skips[i-1].anchor<=.39&&skips[i].anchor-skips[start].anchor<=1.05)i++;
    for(const p of skips.slice(start,i))p.density=i-start>1?skips[start].id:undefined;
  }
}
