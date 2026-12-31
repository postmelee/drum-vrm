import { nearest, type Evidence, type Timing } from './attack-review.ts';
import { applied, asMove, type Entry } from './correction-panel.ts';
import { validEnding } from './ending.ts';
import { alignedRecovery, preservesChoice } from './final-review.ts';
import { adjustClock, safeClock, stableEdits, type Adjustment } from './fine-sync.ts';
import { assigned, conflictingMoves, safeMove, type Accent, type Measurement, type Move } from './performance-analysis.ts';
import { comparisons, ownerAt } from './support-peaks.ts';
import { followLevels } from './sync-dynamics.ts';
import { tempoTime, validTempo } from './tempo-sync.ts';
import type { StrokeEdit, StrokeNote } from './stroke-analysis';
import type { SyncPoints } from './two-point-sync';

export const recommendationMix=.8;
type Score={hits:StrokeNote[];duration:number};

// The overview is an invitation to audition, never a queue that must be cleared.
// Give different decisions a turn before showing more of the same technique.
export function highlights(entries:Entry[]){
  const picked:Entry[]=[];
  const available=entries.filter(e=>Number.isFinite(e.anchor)&&!applied(e)&&e.batch!==false&&!e.declined);
  const take=(where:(e:Entry)=>boolean)=>{
    const entry=available.find(e=>where(e)&&picked.every(p=>Math.abs(p.anchor-e.anchor)>=1.5));
    if(entry&&picked.length<5)picked.push(entry);
  };
  take(e=>!e.proposal);
  take(e=>!!e.uncertain);
  take(e=>!!e.proposal?.from);
  take(e=>!!e.proposal?.sequence||e.proposal?.method==='skip'&&!e.proposal.manual);
  take(e=>e.ending===false);
  take(e=>!!e.proposal?.alternative||!!e.proposal?.recovery);
  take(e=>!!e.proposal?.method&&!e.proposal.manual);
  return picked.sort((a,b)=>a.anchor-b.anchor);
}

export function mixAccent(m:Measurement,scale:number,bounce:number,base=m.value):Accent{
  const value=Math.round(m.value*scale);
  const rebound=Math.round(base*scale*bounce);
  return {id:m.id,value:Math.max(-180,Math.min(180,value)),bounce:Math.max(-324,Math.min(324,rebound))};
}

// A sparse or unaligned reference can still be used in the manual inspector.
export function reliableClock(e:Evidence|undefined,score:Score,end:number):e is Evidence{
  if(!e?.fixed?.length||!e.spectrum?.length||!validTempo(e.clock,score.duration,end))return false;
  const {fixed,soft}=comparisons(e,score.hits,[],[]);
  return [fixed,soft].every(t=>t.matched>=12&&t.matched>=t.total*.5);
}

function free(t:Timing){
  const used=new Set(t.assignment.values());
  return (time:number)=>{
    const j=nearest(t.reference,time);
    return !used.has(j)&&Math.abs(time-t.reference[j])<=.025;
  };
}

function close(t:Timing,time:number){
  const i=nearest(t.times,time);
  return t.times[i]===time&&Math.abs((ownerAt(t,i)??NaN)-time)<=.025;
}

function eligible(entry:Entry,e:Evidence,ending:boolean){
  const p=entry.proposal;
  if(!p||applied(entry)||entry.batch===false||entry.declined||entry.uncertain||p.from||p.manual||p.alternative||p.sequence)return false;
  if(entry.ending!==undefined)return ending&&entry.ending;
  if(p.method!==undefined&&p.method!=='roll')return false;
  if(p.recovery)return !p.recovery.supplemental&&alignedRecovery(p,e.clock);
  return !!p.pattern&&p.target==='kick'||p.method==='roll'&&!!p.repeated;
}

// Validate the complete selection against the real project, including edits
// restored after analysis. Timing evidence alone never picks a hand technique,
// changes an existing instrument or removes a written stroke.
export function recommendedMoves(e:Evidence,score:Score,entries:Entry[],pairs:StrokeEdit[],wavEnd?:number){
  const {hits,duration}=score;
  const current=entries.flatMap(asMove);
  const before=comparisons(e,hits,current,pairs);
  const refs=[before.fixed,before.live,before.soft];
  const unused=refs.map(free);
  const regular=entries.filter(n=>n.ending===undefined).flatMap(asMove);
  const ending=entries.filter(n=>n.ending!==undefined).flatMap(asMove);
  const candidates:Entry[]=[];
  for(const n of entries){
    if(!eligible(n,e,wavEnd!==undefined))continue;
    const p=n.proposal!;
    const time=tempoTime(p.at,e.clock,'midi');
    if(!(Math.abs(time-p.anchor)<=.025)||!unused.every(test=>test(time)))continue;
    if(n.ending!==undefined){
      ending.push(p);
    }else{
      if(regular.length>=512||regular.some(m=>conflictingMoves(m,p))||!safeMove(p,hits,duration,pairs))continue;
      regular.push(p);
    }
    candidates.push(n);
  }
  if(!candidates.length)return [];
  const after=[...regular,...ending.sort((a,b)=>a.at-b.at)];
  if(ending.length&&wavEnd!==undefined&&!validEnding(ending,e.clock,hits.at(-1)?.time??NaN,wavEnd))return [];
  const recoveries=candidates.flatMap(n=>n.proposal?.recovery?[n.proposal]:[]);
  if(!preservesChoice(e,hits,pairs,current,after,recoveries))return [];
  const final=comparisons(e,hits,after,pairs);
  return candidates.every(n=>[final.fixed,final.live,final.soft].every(t=>close(t,tempoTime(n.at,e.clock,'midi'))))
    ?candidates:[];
}

export function recommendedSync(e:Evidence,score:Score,entries:Entry[],pairs:StrokeEdit[],manual?:ReadonlySet<number>){
  const pending=e.fine?.filter(f=>!manual?.has(f.index)&&e.clock[f.index]?.video===f.anchor)??[];
  if(!pending.length)return [];
  const next=adjustClock(e.clock,pending);
  if(entries.some(n=>n.selected&&n.proposal?.recovery&&!alignedRecovery(n.proposal,next)))return [];
  return safeClock(e,next,score.hits,entries.flatMap(asMove),pairs)?pending:[];
}

export function recommendedLevels(e:Evidence,score:Score,levels:Measurement[],protectedIds:Set<string>){
  const notes=new Map(score.hits.map(h=>[h.sourceEventId,h]));
  const selected:Measurement[]=[];
  for(const m of levels){
    const note=notes.get(m.id);
    if(!note||note.instrument!==m.instrument||!assigned(note.instrument,note.limb)||!Number.isFinite(m.value)||!m.value||
      !Number.isFinite(m.anchor)||m.at!==note.time||
      protectedIds.has(m.id)||Math.abs(tempoTime(note.time,e.clock,'midi')-m.anchor)>.035)continue;
    selected.push(m);protectedIds.add(m.id);
  }
  return selected;
}

// Build the complete proposal against a draft clock. No state is changed
// until the user accepts it and the playback clock is ready to commit.
export function prepareRecommendation(e:Evidence,score:Score,entries:Entry[],pairs:StrokeEdit[],
  levels:Measurement[],accents:Accent[],manual:ReadonlySet<string>,wavEnd?:number,manualSync?:ReadonlySet<number>){
  const sync=wavEnd===undefined?[]:recommendedSync(e,score,entries,pairs,manualSync);
  const clock=sync.length?adjustClock(e.clock,sync):e.clock;
  const draft={...e,clock};
  const measurements=levels.slice();
  if(sync.length)followLevels(draft,measurements);
  const moves=recommendedMoves(draft,score,entries,pairs,wavEnd);
  const protectedIds=new Set([...manual,...accents.map(a=>a.id),...entries.filter(applied).map(n=>n.id)]);
  const selected=recommendedLevels(draft,score,measurements,protectedIds);
  if(!sync.length&&!moves.length&&!selected.length)return;
  return {before:e.clock,clock,sync,moves,selected};
}

// Use the exact entry objects and generated accents as a transaction receipt.
// A hand edit, reset or later slider operation takes ownership of that value.
export class Recommendation{
  private moves=new Map<Entry,Move>();
  private levels=new Map<string,Accent|undefined>();
  private clock?:SyncPoints;
  private sync:Adjustment[];
  constructor(draft?:{clock:SyncPoints;sync:Adjustment[]}){
    this.clock=draft?.clock;
    this.sync=draft?.sync??[];
  }
  add(entries:Entry[],levels:Measurement[],accents:Accent[]){
    for(const n of entries){
      n.selected=n.proposal!.target;n.strength=n.proposal!.strength;n.batch=true;
      this.moves.set(n,asMove(n)[0]);
    }
    for(const m of levels){
      const a=mixAccent(m,recommendationMix,1);
      this.levels.set(a.id,a);accents.push(a);
    }
  }
  get empty(){return !this.moves.size&&!this.levels.size&&!this.sync.length;}
  get levelIds(){return this.levels.keys();}
  release(entries:Entry[]){
    for(const entry of entries)this.moves.delete(entry);
  }
  // A fine-sync change can replace, remove or restore a measured value.
  // Manual slider changes transfer ownership even when they reset it to zero.
  manual(group:Measurement[]){
    for(const m of group)this.levels.delete(m.id);
  }
  follow(accents:Accent[]){
    const next=new Map(accents.map(a=>[a.id,a]));
    for(const id of this.levels.keys())this.levels.set(id,next.get(id));
  }
  // Follow only a successful edit of our own clock. Replacing the clock
  // elsewhere ends our ownership even if its values happen to match.
  retime(previous:SyncPoints,next:SyncPoints,manual:ReadonlySet<number>){
    if(this.clock!==previous)return;
    this.clock=next;
    this.sync=this.sync.filter(f=>!manual.has(f.index));
  }
  // Call after undoing owned additions. Test the common case once, then
  // isolate any groups that still support a retained hit or pair. A run
  // and the neighbouring knots that keep its slopes valid always move together.
  restoreTiming(e:Evidence,score:Score,entries:Entry[],pairs:StrokeEdit[]){
    if(!this.sync.length||e.clock!==this.clock)return;
    const moves=entries.flatMap(asMove);
    const retained=entries.flatMap(n=>n.selected&&n.proposal?.recovery?[n.proposal]:[]);
    const safe=(clock:SyncPoints)=>validTempo(clock,Infinity,Infinity)&&
      retained.every(p=>alignedRecovery(p,clock))&&stableEdits(e,clock,moves,pairs,score.hits);
    const all=adjustClock(e.clock,this.sync,false);
    if(safe(all))return {clock:all,kept:false};
    let clock=e.clock;
    for(const group of this.sync){
      const next=adjustClock(clock,[group],false);
      if(safe(next))clock=next;
    }
    return {clock,kept:true};
  }
  undo(accents:Accent[]){
    for(const [n,original] of this.moves){
      const now=asMove(n)[0];
      if(n.batch&&now?.target===original.target&&now.hand===original.hand&&now.strength===original.strength){
        n.selected=undefined;n.batch=undefined;
      }
    }
    return accents.filter(a=>this.levels.get(a.id)!==a);
  }
}
