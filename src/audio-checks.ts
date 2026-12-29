import { nearest, type Evidence, type Timing } from './attack-review';
import { comparisons, ownerAt, type BandPeak } from './support-peaks';
import { missEntries } from './miss-review';
import type { Claim,Entry } from './correction-panel';
import type { Move } from './performance-analysis';
import type { Separation } from './roll-separation';
import type { BandReview } from './band-review';
import type { StrokeEdit,StrokeNote } from './stroke-analysis';

export const views=['focus','bands','compare','runs','overlap','different','fade','unresolved'] as const;
export type View=typeof views[number];
export type Check={
  time:number;fixed?:number;live?:number;soft?:number;band?:BandPeak;run?:Separation;
  claims:Claim[];voices:number;fade:boolean;different:boolean;unresolved:boolean;study?:BandReview;
};

function claimsFor(r:Timing){
  const owners=new Map<number,number>();
  for(const [i,j] of r.assignment)owners.set(j,r.times[i]);
  return (time:number,out:Claim[])=>{
    const lo=time-.050000001;
    for(let j=nearest(r.reference,lo);j<r.reference.length&&r.reference[j]<=time+.050000001;j++){
      const peak=r.reference[j],owner=owners.get(j);
      if(peak<lo||owner===undefined||owner===time||
         out.some(v=>v.owner===owner&&v.peak===peak))continue;
      out.push({time,peak,owner});
    }
  };
}

// All filters use the current selection, including any restored decisions,
// clock changes and ending. The worker supplies acoustic evidence only.
export function audioChecks(e:Evidence,hits:StrokeNote[],moves:Move[],pairs:StrokeEdit[],entries:Entry[]){
  const {live,fixed,soft,supported}=comparisons(e,hits,moves,pairs);
  const fixedOwner=claimsFor(fixed),liveOwner=claimsFor(live),softOwner=claimsFor(soft);
  const bands=new Map(e.support?.peaks.map(v=>[v.time,v]));
  const runs=new Map(e.support?.runs.map(v=>[v.time,v]));
  const studies=new Map(e.support?.checks?.map(v=>[v.time,v]));
  const editable=new Set(entries.map(t=>t.id));
  const fading=new Set(entries.filter(t=>t.proposal?.manual==='unclear').map(t=>t.id));
  const times=new Set(fixed.times);
  const points=new Map<number,Check>();
  const rows=fixed.contacts.flatMap((m,i)=>{
    const time=m.anchor,ids=m.ids;
    const a=ownerAt(fixed,i),b=ownerAt(live,i),c=ownerAt(soft,i);
    const different=(a===undefined)!==(b===undefined)||
      a!==undefined&&b!==undefined&&Math.abs(a-b)>.010000001;
    const band=c===undefined?bands.get(ownerAt(supported,i)??-1):undefined;
    const pair=studies.get(time);
    const study=pair&&ids.length===1&&m.instrument===pair.instrument?pair:undefined;
    const test=runs.get(time),run=test&&times.has(test.other)?test:undefined;
    const missed=a===undefined&&c===undefined;
    const claims:Claim[]=[];
    if(a===undefined)fixedOwner(time,claims);
    if(b===undefined)liveOwner(time,claims);
    if(c===undefined)softOwner(time,claims);
    const shared=!!claims.length;
    const chord=ids.length>1&&(missed||different||!!run||!!band);
    const fade=missed&&!shared&&b===undefined&&!run&&!band&&!study&&ids.length===1&&fading.has(ids[0])&&
      ![live,fixed,supported].some(r=>Math.abs(r.reference[nearest(r.reference,time)]-time)<=.050000001);
    const unresolved=missed&&!run&&!band&&b===undefined;
    if(!missed&&!different&&!run&&!band&&!shared&&!chord&&!study)return [];
    const point:Check={time,fixed:a,live:b,soft:c,band,run,claims,voices:ids.length,fade,different,unresolved,study};
    points.set(time,point);
    const tags:View[]=[];
    if(chord||shared)tags.push('overlap');
    if(fade)tags.push('fade');
    if(band)tags.push('bands');
    if(study)tags.push('compare');
    if(run)tags.push('runs');
    if(different)tags.push('different');
    if(unresolved)tags.push('unresolved');
    return [{...m,claims,shared,tags}];
  });
  const counts=new Map(views.map(v=>[v,rows.filter(r=>v==='focus'||r.tags.includes(v)).length]));
  const scores=[fixed,live,soft,supported].map((v,i)=>({f1:v.f1,count:v.matched,peaks:v.peaks,
    total:v.total,available:i===0?!!e.fixed:i===3?!!e.support:true}));
  function select(view:View,grouped:boolean){
    const filtered=rows.filter(r=>view==='focus'||r.tags.includes(view));
    const groups=filtered.filter(r=>r.tags.includes('overlap'));
    const solos=filtered.filter(r=>!r.tags.includes('overlap'));
    const list=[...missEntries(groups,editable,grouped,fixed.times),
      ...solos.flatMap(r=>missEntries([r],editable,false))];
    for(const entry of list){
      const audit=entry.audit!;
      const owners=new Set(audit.claims?.map(c=>c.owner));
      const check=points.get(entry.anchor)!;
      const segment=grouped&&audit.size>1;
      audit.proof=segment?groups.filter(r=>audit.ids.some(id=>r.ids.includes(id))&&
        audit.anchors.includes(r.anchor)).map(v=>points.get(v.anchor)!):[check];
      for(const p of audit.proof)if(p.run&&!audit.anchors.includes(p.run.other))audit.anchors.push(p.run.other);
      // Never edit an entire disputed group or guess a chord's voice.
      if(owners.size||check.voices>1||segment)audit.single=[];
    }
    if(view==='focus'){
      const rank=(entry:Entry)=>{
        const p=entry.audit!.proof![0];
        return p.claims.length||p.voices>1?0:p.fade?1:p.band?2:p.run?3:p.different?4:5;
      };
      list.sort((a,b)=>rank(a)-rank(b)||a.anchor-b.anchor);
    }else list.sort((a,b)=>a.anchor-b.anchor);
    return list;
  }
  return {scores,counts,select};
}
