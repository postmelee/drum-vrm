import { matchAttacksOnce, nearest, type Evidence } from './attack-review.ts';
import { confidenceTest, drumProfile, type Confidence } from './attack-confidence.ts';
import { ANALYSIS_RATE as rate, ONSET_RATE as hz } from './recording-sync.ts';
import { tempoTime } from './tempo-sync.ts';
import type { StrokeNote } from './stroke-analysis';
import type { Analysis, Proposal, Target } from './performance-analysis';

export type Articulation=Confidence & {id:string;at:number;anchor:number;instrument:Target;value:number;run?:string;sticking?:'alternate'|'double'};
type Note=StrokeNote & {velocity:number};
const drum=(s:string)=>s==='snare'||s.startsWith('tom')||s==='kick';
const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x));
const median=(a:number[])=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)];

// Low-end pulse, tom resonance, snare body and attack. Project the tail of
// the preceding strike into a window shorter than the local subdivision.
export function bandEdge(x:Float32Array,t:number,gap:number){
  const n=Math.round(rate*clamp(.29*gap,.009,.021)),start=Math.round(t*rate);
  const power=Array.from({length:3},()=>[0,0,0,0]);
  let bass=0,body=0,mid=0;
  for(let i=-2*n-240;i<n;i++){
    const v=x[start+i]??0;
    bass+=.045*(v-bass);body+=.14*(v-body);mid+=.50*(v-mid);
    if(i< -2*n)continue;
    const a=power[Math.floor(i/n)+2];
    a[0]+=bass*bass;a[1]+=(body-bass)**2;a[2]+=(mid-body)**2;a[3]+=(v-mid)**2;
  }
  const [older,prior,post]=power.map(row=>row.map(v=>Math.sqrt(v/n)));
  const tail=prior.map((v,i)=>v*clamp(v/(older[i]+.0001),.78,1));
  const rise=post.map((v,i)=>v/(tail[i]+.00045));
  const delta=post.map((v,i)=>Math.max(0,v-tail[i]));
  return {rise,delta};
}
function feature(edge:ReturnType<typeof bandEdge>,target:string){
  const [bass,tom,mid,top]=edge.rise,[a,b,c,d]=edge.delta;
  if(target==='kick')return {lift:bass,level:a,click:Math.max(mid,top)};
  if(target==='snare')return {lift:Math.max(mid,.85*tom),level:b+c+.35*d,click:Math.max(tom,top)};
  return {lift:Math.max(tom,bass*.92),level:a+b,click:Math.max(tom,mid)};
}

export function instrumentEdges(x:Float32Array,hits:Note[],e:Evidence,result:Analysis,roll:Float32Array,offer?:(p:Proposal)=>boolean){
  const groups=new Map<number,Note[]>();
  for(const h of hits){
    const t=tempoTime(h.time,e.clock,'midi');
    const simultaneous=groups.get(t)??[];
    simultaneous.push(h);groups.set(t,simultaneous);
  }
  const times=[...groups.keys()].sort((a,b)=>a-b);
  const peaks=[...e.primary,...e.weak].sort((a,b)=>a-b);
  const used=matchAttacksOnce(times,peaks),spectral=matchAttacksOnce(times,e.spectrum??[]);
  const reserved=new Set([...result.pairs,...result.proposals].map(p=>p.id));
  const samples=new Map<string,{lift:number;level:number}[]>();
  const isolated=new Map<string,number[]>();
  const candidates:Articulation[]=[];
  const spacing=(i:number)=>Math.min(times[i]-times[i-1]||.12,times[i+1]-times[i]||.12);
  // Calibration uses isolated, unedited attacks only. Sparse classes use
  // conservative defaults rather than learning from their own test hits.
  for(const [i,j] of used){
    const t=times[i],g=groups.get(t)!,h=g[0];
    if(g.length>1||!drum(h.instrument)||reserved.has(h.sourceEventId!)||spacing(i)<.06||
      Math.abs(peaks[j]-t)>.025||!spectral.has(i))continue;
    const other=e.spectrum![spectral.get(i)!];
    if(Math.abs(peaks[j]-other)<=.012&&Math.abs(other-t)<.02&&Math.abs(peaks[j]-t)<.02){
      const pool=isolated.get(h.instrument)??[];
      pool.push(t);isolated.set(h.instrument,pool);
    }
    const f=feature(bandEdge(x,peaks[j],spacing(i)),h.instrument);
    if(f.lift<1.2||f.level<.0006)continue;
    const set=samples.get(h.instrument)??[];
    set.push(f);samples.set(h.instrument,set);
  }
  // Assign local transients once across a phrase, reserving the
  // neighbours' positions even when the two audit detectors disagree.
  const edges:number[]=[];
  for(let k=0;k<roll.length;k++)if(roll[k]>=.34)edges.push(k/hz);
  const allocation=matchAttacksOnce(times,edges,.025);
  const profiles=new Map([...isolated].map(([name,pool])=>[name,drumProfile(x,pool,name.startsWith('tom'))]));
  const test=confidenceTest(x,times,peaks,e.spectrum??[]);
  const levels=new Map(result.levels.map(l=>[l.id,l]));
  const byTime=new Map<number,Articulation>();
  const near=(a:number[]|undefined,t:number,s:number)=>a&&Math.abs(a[nearest(a,t)]-t)<=s;
  // Only suggest a dropout between supported contacts. A low level alone
  // cannot justify removal. Check all attack vetoes and the ringing head.
  if(offer)for(let i=1;i+1<times.length;i++){
    const t=times[i],g=groups.get(t)!,h=g[0],id=h.sourceEventId;
    if(!id||g.length!==1||reserved.has(id)||h.limb!==0&&h.limb!==1||
       !drum(h.instrument)||h.instrument==='kick'||spacing(i)<.05||
       Math.max(t-times[i-1],times[i+1]-t)>.2||
       ![i-1,i+1].every(j=>used.has(j)&&spectral.has(j))||
       near(peaks,t,.05)||near(e.spectrum,t,.05)||near(e.guard,t,.03)||
       near(e.local,t,.03)||near(e.renewed,t,.025)||near(edges,t,.025))continue;
    const profile=profiles.get(h.instrument);
    if(!profile)continue;
    const c=test(t,profile);
    if(c.support!=='unclear'||(c.relativeDb??0)>-8||bandEdge(x,t,spacing(i)).rise.some(v=>v>1.1))continue;
    if(offer({id,method:'skip',at:h.time,anchor:t,target:h.instrument,hand:h.limb,strength:25}))reserved.add(id);
  }
  for(let i=0;i<times.length;i++){
    const t=times[i],g=groups.get(t)!,h=g[0],id=h.sourceEventId,instrument=h.instrument;
    if(!id||g.length!==1||!drum(instrument)||reserved.has(id)||used.has(i)||spectral.has(i))continue;
    const gap=spacing(i),k=Math.round(t*hz);
    const radius=Math.round(clamp(gap*.25,.009,.024)*hz);
    const pick=allocation.get(i);
    if(pick===undefined)continue;
    const anchor=edges[pick],bin=Math.round(anchor*hz),power=roll[bin];
    if(Math.abs(k-bin)>radius)continue;
    if(!power||power<.34||nearest(times,anchor)!==i||gap<.048)continue;
    const set=samples.get(instrument)??[];
    const expected=set.length>=4?median(set.map(v=>v.level)):.018;
    const threshold=set.length>=4?clamp(1+.11*(median(set.map(v=>v.lift))-1),1.13,1.38):1.24;
    const f=feature(bandEdge(x,anchor,gap),instrument);
    const cadence=runContext(times,i,groups);
    const limit=cadence.length?threshold*.94:threshold;
    if(f.level<Math.max(.00065,expected*.035)||f.lift<limit)continue;
    if(instrument==='kick'?(power<.42||f.click<1.04&&f.lift<1.6):
      instrument==='snare'?(power<.5&&!cadence.length||f.click<1.04&&f.lift<1.45):power<.43)continue;
    const level=levels.get(id);
    const value=Math.round(clamp(-72+36*Math.min(1,f.level/expected)+.09*(h.velocity-80),-75,-32));
    const profile=profiles.get(instrument);
    const evidence=test(anchor,profile);
    const record={id,at:h.time,anchor,instrument,value,...evidence};
    candidates.push(record);byTime.set(t,record);
    // A previous pass may have softened this contact on level alone.
    // Uncertain and normal-level attacks remain available for audition.
    if(!record.quiet){
      if(level){delete level.ghost;level.value=0;level.anchor=anchor;}
      continue;
    }
    if(level)Object.assign(level,{anchor,value,ghost:true});
    else result.levels.push({...record,ghost:true});
  }
  // Score contiguous runs together. The same hand repeated on a written
  // drum can be a double. Sticking is a preview hint, never a new MIDI hit.
  for(let i=0;i<times.length;){
    const start=i++;
    while(i<times.length&&times[i]-times[start]<=1.05&&times[i]-times[i-1]<=.16&&
      times[i]-times[i-1]>=.048&&groups.get(times[i])!.length===1&&
      groups.get(times[i-1])!.length===1&&drum(groups.get(times[i])![0].instrument)&&
      drum(groups.get(times[i-1])![0].instrument))i++;
    if(i-start<3)continue;
    const phrase=times.slice(start,i),stride=median(phrase.slice(1).map((t,j)=>t-phrase[j]));
    const backed=phrase.filter((_,j)=>used.has(start+j));
    if(backed.length<2)continue;
    const strength=median(backed.map(t=>groups.get(t)![0].velocity));
    const voices=backed.map(t=>{
      const h=groups.get(t)![0];
      return {instrument:h.instrument,edge:bandEdge(x,t,stride)};
    });
    for(const [j,t] of phrase.entries()){
      const c=byTime.get(t);
      if(!c||c.instrument==='kick')continue;
      const h=groups.get(t)![0],other=phrase[j?j-1:1],prev=groups.get(other)![0];
      if(Math.abs(Math.abs(t-other)-stride)>.32*stride||prev.limb===null||prev.limb>1)continue;
      c.run=String(phrase[0]);
      c.sticking=h.limb===prev.limb?'double':'alternate';
      // Neighbouring strokes on the same head provide the local dynamic
      // range. Attenuate an uncertain rebound when its spectrum disagrees.
      const nearby=voices.filter(v=>v.instrument===h.instrument);
      let contrast=0;
      if(nearby.length){
        const local=bandEdge(x,c.anchor,stride);
        const typical=local.delta.map((_,i)=>median(nearby.map(v=>v.edge.delta[i])));
        const similarity=local.delta.reduce((s,v,i)=>s+v*typical[i],0)/
          Math.max(1e-10,Math.hypot(...local.delta)*Math.hypot(...typical));
        const ratio=Math.hypot(...local.delta)/Math.max(.001,Math.hypot(...typical));
        contrast=clamp(10*Math.log2(.5+ratio),-10,8)-8*(1-similarity);
      }
      c.value=clamp(c.value+Math.round((h.velocity-strength)*.18+contrast-(c.sticking==='double'?6:0)),-78,-30);
      const m=result.levels.find(l=>l.id===c.id);
      if(m&&c.quiet)m.value=c.value;
    }
  }
  return candidates;
}

function runContext(times:number[],i:number,groups:Map<number,Note[]>){
  const t=times[i],a=t-times[i-1],b=times[i+1]-t;
  if(!(a>.048&&b>.048&&Math.max(a,b)<.16&&Math.max(a,b)<Math.min(a,b)*1.45))return [];
  return [i-1,i+1].filter(j=>groups.get(times[j])!.some(h=>h.instrument===groups.get(t)![0].instrument));
}
