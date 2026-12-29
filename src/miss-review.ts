import { nearest, reviewTiming, type Evidence } from './attack-review.ts';
import { tempoTime } from './tempo-sync.ts';
import type { StrokeNote, StrokeEdit } from './stroke-analysis';
import { safeMove, conflictingMoves, type Move, type Measurement, type Correction, type Proposal } from './performance-analysis';
import { asMove, type Claim, type Entry } from './correction-panel';
import { sequenceIds } from './motion-sequence';

export const dualFilter=(name:string)=>name==='both'||name==='priority'||name==='shared'||name==='fine'||name==='learned'||name==='proof';
export function reviewMisses(e:Evidence,hits:StrokeNote[],moves:Move[],pairs:StrokeEdit[],priority:boolean){
  const timing=reviewTiming({...e,primary:e.fixed??e.spectrum??[]},hits,moves,pairs,false);
  const expanded=reviewTiming(e,hits,moves,pairs,true);
  const other=new Map(timing.missing.map(m=>[m.anchor,m]));
  const strong=(a:number[]=[],t:number)=>Math.abs(a[nearest(a,t)]-t)<=.03;
  const learned=e.learned?.map(v=>v.anchor);
  const confirmed=[...e.support?.runs.map(c=>c.time)??[],...e.support?.peaks.map(p=>p.time)??[],
    ...e.precision?.bands?.map(c=>c.time)??[],...e.precision?.checks.filter(c=>c.strong||c.partial).map(c=>c.time)??[],
    ...e.precision?.residual?.filter(c=>c.signal!=='unclear').map(c=>c.time)??[]].sort((a,b)=>a-b);
  const owners=new Map([...timing.assignment].map(([i,j])=>[j,timing.times[i]]));
  const softOwners=new Map([...expanded.assignment].map(([i,j])=>[j,expanded.times[i]]));
  return expanded.missing.flatMap(m=>{
    const alt=other.get(m.anchor);
    if(!alt)return [];
    const shared=m.shared||alt.shared;
    if(priority&&(shared||m.ids.length>1||strong(confirmed,m.anchor)||strong(e.local,m.anchor)||e.fine?.some(v=>Math.abs(v.at-m.at)<.001)||strong(learned,m.anchor)||strong(e.rolls,m.anchor)||strong(e.guard,m.anchor)||strong(e.renewed,m.anchor)))return [];
    const claims:Claim[]=[];
    function contest(r:typeof timing,assigned:Map<number,number>){
      const time=m.anchor,lo=time-.050000001;
      for(let i=nearest(r.reference,lo);i<r.reference.length&&r.reference[i]<=time+.050000001;i++){
        const peak=r.reference[i],owner=assigned.get(i);
        if(peak>=lo&&owner!==undefined&&!claims.some(c=>c.peak===peak&&c.owner===owner))claims.push({time,peak,owner});
      }
    }
    if(alt.shared)contest(timing,owners);
    if(m.shared)contest(expanded,softOwners);
    return [{...m,shared,claims}];
  });
}

type Miss=Omit<ReturnType<typeof reviewTiming>['missing'][number],'voices'>&{claims?:Claim[]};
// Ambiguous sustained toms share the resonance filter, but are not a
// batch omission. Audition softer or manually omit one isolated stroke.
export function resonanceAuditions(e:Evidence|undefined,entries:Entry[]){
  if(!e?.precision)return [];
  const existing=new Set(entries.flatMap(v=>v.proposal?sequenceIds(v.proposal):[v.id]));
  const held=new Set(e.precision.checks.filter(c=>c.sustained&&!c.ring).map(c=>c.id));
  return (e.learned??[]).flatMap(v=>{
    if(!held.has(v.id)||existing.has(v.id)||!v.instrument.startsWith('tom'))return [];
    const anchor=tempoTime(v.at,e.clock,'midi');
    return missEntries([{at:v.at,anchor,instrument:v.instrument,ids:[v.id],shared:false}],existing,false);
  });
}
export function missEntries(missed:Miss[],editable:Set<string>,grouped:boolean,run?:number[]):Entry[]{
  const entries:Entry[]=[];
  const connected=(a:number,b:number)=>{
    if(!run)return b-a<=.25;
    for(let j=nearest(run,a);j+1<run.length&&run[j]<b;j++)if(run[j+1]-run[j]>.22)return false;
    return true;
  };
  for(let i=0;i<missed.length;){
    const start=i++,m=missed[start];
    while(i<missed.length&&missed[i].anchor-m.anchor<=(run?2:1.05)&&connected(missed[i-1].anchor,missed[i].anchor))i++;
    const list=missed.slice(start,i);
    for(const entry of grouped?[m]:list){
      const selected=grouped?list:[entry],ids=selected.flatMap(v=>v.ids);
      entries.push({id:'audit-'+entry.anchor,at:entry.at,anchor:entry.anchor,choice:'original',gap:0,strength:0,
        audit:{instrument:entry.instrument,shared:selected.some(v=>v.shared),source:ids.find(id=>editable.has(id)),
          anchors:selected.flatMap(v=>[v.anchor,...new Set(v.claims?.map(c=>c.owner))]),
          claims:selected.flatMap(v=>v.claims??[]),size:list.length,ids,
          single:selected.flatMap(v=>v.ids.length===1&&!v.shared?v.ids:[])}});
    }
  }
  return entries;
}

// Construct a temporary, phrase-local comparison without mutating the
// timeline. Never infer a missing voice from a chord or contested peak.
export function audition(audit:NonNullable<Entry['audit']>,suggest:boolean,entries:Entry[],hits:StrokeNote[],
    levels:Measurement[],current:Correction,pairs:StrokeEdit[]){
  const ids=new Set(audit.ids);
  if(!suggest)return {pairs:pairs.filter(p=>!ids.has(p.id)),changes:{
    moves:current.moves.filter(m=>!sequenceIds(m).some(id=>ids.has(id))),accents:current.accents.filter(a=>!ids.has(a.id))}};
  const single=new Set(audit.single);
  const moves=current.moves.slice(),accents=current.accents.slice();
  for(const id of single){
    if(entries.some(e=>e.proposal?.sequence&&sequenceIds(e.proposal).includes(id)))continue;
    if(pairs.some(p=>p.id===id))continue;
    const entry=entries.find(e=>e.id===id);
    if(entry?.ending!==undefined)continue;
    const move=moves.findIndex(m=>m.id===id);
    if(move!==-1){
      moves[move]={...moves[move],strength:Math.max(10,Math.min(25,moves[move].strength-15))};
    }else if(!audit.proof&&entry?.proposal?.method==='skip'&&!entry.proposal.manual){
      moves.push(...asMove({...entry,selected:entry.proposal.target,soft:false}));
    }else if(hits.some(h=>h.sourceEventId===id&&h.limb!==null)){
      const level=levels.find(m=>m.id===id&&m.ghost);
      const index=accents.findIndex(a=>a.id===id);
      const value=Math.min(-45,level?.value??-45,Math.max(-100,(accents[index]?.value??0)-25),accents[index]?.value??0);
      accents[index<0?accents.length:index]={id,value,bounce:value};
    }
  }
  return {pairs,changes:{moves,accents}};
}

export function reviewEntries(filter:string,e:Evidence,hits:StrokeNote[],moves:Move[],pairs:StrokeEdit[],
    editable:Set<string>,grouped:boolean,missing:Miss[]):Entry[]{
  if(filter==='fine')return (e.fine??[]).map(fine=>({
    id:'fine-'+fine.index,at:fine.at,anchor:fine.anchor,choice:'original',gap:0,strength:0,fine,
    audit:{ids:[],anchors:[fine.anchor,fine.next],shared:false,single:[],instrument:fine.target,size:1},
  }));
  if(filter==='learned'){
    const groups=new Map<string,Miss[]>();
    for(const v of e.learned??[]){
      const id=v.run??'hit-'+v.id;
      const list=groups.get(id)??[];
      list.push({at:v.at,anchor:v.anchor,ids:[v.id],instrument:v.instrument,shared:false});
      groups.set(id,list);
    }
    return Array.from(groups.values()).flatMap(list=>missEntries(list,editable,grouped));
  }
  if(filter==='missing')return missEntries(missing,editable,false);
  const misses=reviewMisses(e,hits,moves,pairs,filter==='priority');
  if(filter!=='shared')return missEntries(misses,editable,grouped);
  const shared=misses.filter(m=>m.shared);
  const times=reviewTiming(e,hits,moves,pairs,true).times;
  return missEntries(shared,editable,grouped,times);
}

// This candidate exists only while the user reviews a single uncertain
// hit. It must not join batch suggestions or displace a saved choice.
export function manualOmission(item:Entry,entries:Entry[],hits:StrokeNote[],duration:number){
  const audit=item.audit;
  if(!audit||audit.ids.length!==1||audit.single.length!==1||audit.shared)return;
  const id=audit.single[0],note=hits.find(h=>h.sourceEventId===id);
  if(!note||note.limb===null||note.limb>1||entries.some(n=>n.id===id||n.proposal?.sequence&&sequenceIds(n.proposal).includes(id))||
     entries.filter(n=>n.proposal&&n.ending===undefined).length>=512)return;
  const p:Proposal={id,at:note.time,anchor:item.anchor,target:note.instrument,
    hand:note.limb as 0|1,method:'skip',strength:25};
  if(!safeMove(p,hits,duration,entries.filter(e=>!e.proposal))||
    entries.some(e=>e.proposal&&conflictingMoves(p,e.proposal)))return;
  return p;
}
