import { matchAttacksOnce, type Evidence } from './attack-review.ts';
import { adjustClock, knots } from './fine-sync.ts';
import { tempoTime } from './tempo-sync.ts';
import { rms } from './attack-confidence.ts';
import type { Articulation } from './instrument-edges';
import type { Accent, Measurement } from './performance-analysis';
import type { StrokeNote } from './stroke-analysis';

export type Recheck={
  index:number;id:string;before?:Measurement;after?:Measurement;candidate?:Articulation;
};

// Compute the changed subset in the analysis worker. Disjoint correction
// regions permit switching each group on or off without retaining PCM here.
export function syncLevels(x:Float32Array,e:Evidence,hits:StrokeNote[],levels:Measurement[]){
  if(!e.fine?.length)return [];
  const rechecks:Recheck[]=[];
  const clock=adjustClock(e.clock,e.fine);
  const owner=new Map(e.fine.flatMap(f=>knots([f]).map(n=>[n.index,f.index] as const)));
  const candidates=new Map(e.learned?.map(c=>[c.id,c]));
  const measurements=new Map(levels.map(m=>[m.id,m]));
  const times=[...new Set(hits.map(h=>tempoTime(h.time,clock,'midi')))].sort((a,b)=>a-b);
  const indices=new Map(times.map((t,i)=>[t,i]));
  const main=[...e.primary,...e.weak].sort((a,b)=>a-b),spectrum=e.spectrum??[];
  const m=matchAttacksOnce(times,main),s=matchAttacksOnce(times,spectrum);
  const pool=new Map<string,number[]>();
  const solos=new Set<number>();
  const sorted=hits.slice().sort((a,b)=>a.time-b.time);
  for(const [i,h] of sorted.entries()){
    if(h.time-sorted[i-1]?.time<.06||sorted[i+1]?.time-h.time<.06)continue;
    solos.add(h.time);
    const t=tempoTime(h.time,clock,'midi'),k=indices.get(t)!;
    const p=main[m.get(k)??-1],q=spectrum[s.get(k)??-1];
    if(!(Math.abs(p-q)<=.012&&Math.abs(p-t)<.02&&Math.abs(q-t)<.02))continue;
    const set=pool.get(h.instrument)??[];
    set.push(rms(x,p));pool.set(h.instrument,set);
  }
  for(const values of pool.values())values.sort((a,b)=>a-b);
  let j=0;
  for(const h of sorted){
    const id=h.sourceEventId;
    if(!id)continue;
    while(j+1<clock.length&&clock[j+1].midi<=h.time)j++;
    const index=owner.get(j)??owner.get(j+1);
    if(index===undefined)continue;
    const t=tempoTime(h.time,clock,'midi'),previous=tempoTime(h.time,e.clock,'midi');
    if(Math.abs(previous-t)<1e-8)continue;
    const before=measurements.get(id),candidate=candidates.get(id);
    if(!before&&!candidate)continue;
    const k=indices.get(t)!,p=main[m.get(k)??-1],q=spectrum[s.get(k)??-1];
    const check:Recheck={index,id,before,candidate};
    const sample=pool.get(h.instrument);
    // Withhold stale measurements on unresolved chords. A close, re-matched
    // solo gets a new dynamic, never a copy of the old ghost decision.
    if(solos.has(h.time)&&sample&&sample.length>=4&&Math.abs(p-q)<=.02&&Math.abs(t-p)<=.05){
      const db=20*Math.log10((rms(x,p)+.0001)/(sample[sample.length>>1]+.0001));
      check.after={id,at:h.time,anchor:p,instrument:h.instrument,value:Math.round(Math.max(-80,Math.min(80,db*6)))};
    }
    rechecks.push(check);
  }
  return rechecks;
}

export function followLevels(e:Evidence,levels:Measurement[]){
  if(!e.rechecks?.length)return;
  const active=new Set(e.fine?.filter(f=>e.clock[f.index].video===f.next).map(f=>f.index));
  const learned=new Map(e.learned?.map(c=>[c.id,c]));
  const values=new Map(levels.map(m=>[m.id,m]));
  for(const item of e.rechecks){
    const changed=active.has(item.index);
    const level=changed?item.after:item.before;
    if(level)values.set(item.id,level);else values.delete(item.id);
    if(changed)learned.delete(item.id);
    else if(item.candidate)learned.set(item.id,item.candidate);
  }
  e.learned=[...learned.values()].sort((a,b)=>a.at-b.at);
  levels.splice(0,levels.length,...[...values.values()].sort((a,b)=>a.at-b.at));
}

// Only track accents generated with the dynamics sliders in this session.
// An explicit individual choice, restored edit or reset takes precedence.
export class AppliedLevels{
  private applied=new Map<string,{accent?:Accent;scale:number;bounce:number}>();
  forget(ids:Iterable<string>){for(const id of ids)this.applied.delete(id);}
  remember(ids:Measurement[],accents:Accent[],scale:number,bounce:number){
    const selected=new Map(accents.map(a=>[a.id,a]));
    for(const {id} of ids){
      if(!selected.has(id))this.applied.delete(id);
      else this.applied.set(id,{accent:selected.get(id),scale,bounce});
    }
  }
  refresh(e:Evidence,levels:Measurement[],accents:Accent[]){
    const values=new Map(levels.map(m=>[m.id,m]));
    const current=new Map(accents.map(a=>[a.id,a]));
    for(const {id} of e.rechecks??[]){
      const saved=this.applied.get(id);
      if(!saved||saved.accent!==current.get(id))continue;
      const m=values.get(id);
      if(!m){current.delete(id);saved.accent=undefined;continue;}
      const value=Math.round(m.value*saved.scale);
      saved.accent={id,value,bounce:Math.round(m.value*saved.scale*saved.bounce)};
      current.set(id,saved.accent);
    }
    return [...current.values()];
  }
}
