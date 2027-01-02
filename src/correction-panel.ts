import { msg } from './i18n';
import { conflictingMoves, groupOf, assigned, pedal, foot, safeMove, type Analysis, type Correction, type Measurement, type Move, type Proposal, type Target } from './performance-analysis';
import { validFirst, validScoreGap, strokeSites, type StrokeSuggestion, type StrokeEdit } from './stroke-analysis';
import type { PerformancePlan } from './types';
import { isKickPair, sequenceIds } from './motion-sequence';

export const names:Record<Target,string>={
  kick:msg('Kick','킥'),pedalHat:msg('Hi-hat pedal','하이햇 페달'),
  snare:msg('Snare','스네어'),hihat:msg('Hi-hat','하이햇'),openHat:msg('Open hat','열린 하이햇'),
  tomHigh:msg('High tom','하이 탐'),tomMid:msg('Mid tom','미드 탐'),tomLow:msg('Low tom','로우 탐'),
  crash:msg('Crash','크래시'),ride:msg('Ride','라이드'),
};
export const filters={all:msg('All','전체'),highlights:msg('Key passages','주요 구간'),pair:msg('Snare','스네어'),pattern:msg('Kick patterns','반복 킥'),
  revisit:msg('Second pass','추가 검토'),
  proof:msg('Check audio','음원 대조'),
  sequence:msg('Phrases','구간 비교'),
  voices:msg('Snare & kick','스네어·킥'),ring:msg('Tom resonance','탐 잔향'),spacing:msg('Roll spacing','연타 간격'),
  roll:msg('Rolls','연타'),density:msg('Roll density','연타 밀도'),learned:msg('Quiet attacks','약타 검토'),fine:msg('Fine sync','정밀 싱크'),merge:msg('Duplicates','중복 타격'),shared:msg('Shared peaks','피크 경합'),missing:msg('Unmatched','미대응'),both:msg('Both unmatched','두 기준 모두 미대응'),priority:msg('Priority','우선 확인'),metal:msg('Hats & cymbals','하이햇·심벌'),add:msg('Missing hit','누락 타격'),swap:msg('Remap','악기 변경'),pedals:msg('Pedals','페달'),ending:msg('Ending','엔딩'),uncertain:msg('Check hit','확인 필요')};
const groups={all:msg('All','전체'),ghost:msg('Ghost notes','약타'),hat:msg('Hi-hat','하이햇'),kick:names.kick,pedalHat:names.pedalHat,snare:names.snare,toms:msg('Toms','탐'),cymbals:msg('Cymbals','심벌')};
export const options=(list:Record<string,string>)=>Object.entries(list).map(([id,label])=>`<option value="${id}">${label}</option>`).join('');
export const reviewTabs=`
  <div id="stroke-tabs">
    <button id="stroke-dynamics">${msg('Dynamics','강약')}</button>
    <button id="stroke-review">${msg('Review','검토')}</button>
    <select id="stroke-group" aria-label="${msg('Instrument group','악기 그룹')}">${options(groups)}</select>
    <select id="stroke-filter" aria-label="${msg('Review type','검토 유형')}">${options(filters)}</select>
    <button id="stroke-ending" hidden></button>
  </div>`;
const slider=(id:string,label:string,value:number,max:number)=>`<label>${label}
  <input id="stroke-${id}" type="range" min="0" max="${max}" value="${value}"><output id="stroke-${id}-value"></output></label>`;
export const dynamicsTools=`
  <div id="stroke-levels" hidden>
    ${slider('mix',msg('Mix','반영'),80,100)}
    ${slider('contrast',msg('Contrast','강약 차이'),100,180)}
    ${slider('bounce',msg('Rebound','반동'),100,180)}
    <button id="stroke-reset">${msg('Reset','초기화')}</button>
  </div>
  <div id="stroke-batch" hidden>
    <button id="stroke-hold" title="${msg('Hold to compare','누르고 비교')}">${msg('Hold original','원본 꾹 누르기')}</button>
    <button id="stroke-apply">${msg('Apply','적용')}</button>
  </div>`;

export type Claim={time:number;peak:number;owner:number};
export type Entry=StrokeSuggestion & {
  fine?:import('./fine-sync').Adjustment;soft?:boolean;layered?:boolean;
  audit?:{instrument:Target;shared:boolean;source?:string;ids:string[];single:string[];
    anchors:number[];claims?:Claim[];size:number;proof?:import('./audio-checks').Check[]};
  ending?:boolean;batch?:boolean;declined?:boolean;proposal?:Proposal;selected?:Target;level?:Measurement;
};
export const kind=(e:Entry)=>e.audit?'missing':e.ending!==undefined?'ending':e.proposal?.pattern?'pattern':
  e.proposal?.manual||e.proposal?.recovery?'revisit':
  e.proposal?.sequence?'sequence':
  e.proposal?.method==='cross'||e.proposal?.method==='layer'?'voices':
  e.proposal?.method==='shift'?'spacing':e.proposal?.reason==='ring'?'ring':
  e.proposal?.method==='merge'?'merge':e.proposal?.method==='metal'?'metal':e.proposal?.method?'roll':e.proposal?(e.proposal.from?'swap':'add'):'pair';
export const matchesFilter=(e:Entry,filter:string)=>filter==='all'||kind(e)===filter||
  (filter==='revisit'&&!!e.proposal?.sequence&&isKickPair(e.proposal.sequence))||
  (filter==='roll'&&e.proposal?.recovery!==undefined&&e.proposal.method==='roll')||
  (filter==='ring'&&e.proposal?.manual==='held')||
  (filter==='sequence'&&(e.proposal?.reason==='decay'||e.proposal?.reason==='slow'))||
  (filter==='ring'&&(e.proposal?.reason==='decay'||!!e.proposal?.sequence&&!isKickPair(e.proposal.sequence)))||
  (filter==='voices'&&!!e.proposal?.sequence&&isKickPair(e.proposal.sequence))||
  (filter==='density'&&e.proposal?.method==='skip'&&!e.proposal.manual)||
  (filter==='uncertain'&&(e.ending===false||e.uncertain||e.proposal?.sequence!==undefined||e.proposal?.method==='skip'||e.proposal?.method==='metal'))||
  (filter==='add'&&e.ending===undefined&&!!e.proposal&&!e.proposal.from&&!e.proposal.sequence&&e.proposal.method!=='skip'&&e.proposal.method!=='merge'&&e.proposal.method!=='shift')||
  (filter==='swap'&&kind(e)==='voices')||
  (e.ending===undefined&&filter==='pedals'&&!!e.proposal&&(pedal(e.proposal.target)||e.proposal.from==='kick'));
export const applied=(e:Entry)=>!!e.selected||e.choice!=='original';
export const asMove=(e:Entry):Move[]=>{
  if(!e.selected||!e.proposal)return [];
  const {id,at,hand,from,method,sequence}=e.proposal;
  if(sequence){
    const kind=sequence.kind==='single'?'single':isKickPair(sequence)?e.layered?'layeredKicks':'kicks':e.soft?'lighter':'rest';
    return [{id,at,hand,target:e.proposal.target,method,strength:e.strength,sequence:{...sequence,kind}}];
  }
  const operation=method==='cross'||method==='layer'?e.layered?'layer':'cross':e.soft&&!e.proposal.recovery?'ghost':method;
  const time=e.soft&&method==='shift'?e.proposal.sourceAt??at:at;
  return [{id,at:time,...(operation?{method:operation}:{}),hand:pedal(e.selected)?foot(e.selected):hand,...(from?{from}:{}),target:e.selected,strength:e.strength}];
};
export const moveEntry=(p:Proposal,selected?:Move):Entry=>({
  id:p.id,at:p.at,anchor:p.anchor,gap:0,strength:selected?.strength??p.strength,
  choice:'original',proposal:p.method==='ghost'?{...p,method:'skip'}:p,
  soft:selected?.method==='ghost'||selected?.sequence?.kind==='lighter'||!!selected&&!!p.recovery&&selected.strength<=23,
  layered:selected?.method==='layer'||selected?.sequence?.kind==='layeredKicks',selected:selected?.target,
});
export function chooseSequence(e:Entry,choice:StrokeEdit['choice']){
  const p=e.proposal,s=p?.sequence;
  if(!p||!s)return;
  e.selected=choice==='original'?undefined:p.target;
  e.layered=isKickPair(s)&&choice==='double';
  e.soft=!isKickPair(s)&&s.kind!=='single'&&choice==='flam';
  if(s.kind==='single'&&e.selected)p.hand=choice==='flam'?0:1;
  e.strength=e.soft?23:p.strength;
}
export function sequenceChoice(e:Entry):StrokeEdit['choice']{
  const p=e.proposal,s=p?.sequence;
  if(!p||!s||!e.selected)return 'original';
  return (s.kind==='single'?p.hand===0:isKickPair(s)?!e.layered:e.soft)?'flam':'double';
}
function assignedNotes(plan:PerformancePlan){
  return new Map(plan.hits.filter(h=>assigned(h.instrument,h.limb)).map(h=>[h.sourceEventId,h]));
}

// Use the same event identities and limb checks as review restoration.
export function losesAccents(plan:PerformancePlan,accents:Correction['accents']){
  if(!accents.length)return false;
  const notes=assignedNotes(plan);
  return accents.some(a=>!notes.has(a.id));
}

export function restoreReview(plan:PerformancePlan,edits:StrokeEdit[],correction:Correction){
  const sites=new Map(strokeSites(plan.hits).map(s=>[s.id,s]));
  const pairs=edits.flatMap(e=>{
    const site=sites.get(e.id);
    if(!site)return [];
    const at=site.hit.time;
    if(e.scoreGap!==undefined&&!validScoreGap(e.scoreGap,site.rest,plan.duration-at))return [];
    if(e.firstMs!==undefined&&!validFirst(e.firstMs,e.scoreGap,at,site.lead))return [];
    return [{...e,at,anchor:NaN}];
  });
  const moves=correction.moves.filter(m=>safeMove(m,plan.hits,plan.duration,pairs));
  const entries:Entry[]=[...pairs,...moves.map(m=>moveEntry({...m,anchor:NaN,
    ...(m.method==='shift'?{sourceAt:plan.hits.find(h=>h.sourceEventId===m.id)?.time}:{})},m))];
  const notes=assignedNotes(plan);
  const accents=correction.accents.filter(a=>notes.has(a.id));
  const levels=accents.map(({id,value})=>{
    const h=notes.get(id)!;
    return {id,value,instrument:h.instrument as Target,at:h.time,anchor:NaN};
  });
  return {entries,levels,accents};
}

export function mergeReview(results:Analysis,previous:Entry[]){
  const retained=previous.filter(applied).map(e=>({...e,anchor:NaN}));
  const byId=new Map(retained.map(e=>[e.id,e]));
  const entries:Entry[]=[];
  for(const pair of results.pairs){
    if(retained.some(e=>{
      const p=e.proposal,s=p?.sequence;
      if(!s)return p&&Math.abs(e.at-pair.at)<.24;
      return sequenceIds(p!).includes(pair.id)||pair.at>s.start-.24&&pair.at<s.end+(isKickPair(s)?.15:.24);
    }))continue;
    const prior=byId.get(pair.id);
    entries.push(prior?{...prior,anchor:pair.anchor}:pair);
    byId.delete(pair.id);
  }
  let capacity=512-retained.filter(e=>e.proposal).length;
  for(const proposal of results.proposals){
    const prior=byId.get(proposal.id);
    if(prior){
      // Never graft a new group onto a saved one-hit edit (or vice versa).
      if(proposal.sequence||prior.proposal?.sequence){
        const same=proposal.sequence?.start===prior.proposal?.sequence?.start&&proposal.sequence?.end===prior.proposal?.sequence?.end&&
          proposal.at===prior.at;
        entries.push(same?{...prior,anchor:proposal.anchor}:prior);
      }else if(proposal.recovery&&prior.proposal?.at!==proposal.at)entries.push(prior);
      else{
        const p={...proposal,...prior.proposal,pattern:proposal.pattern,anchor:proposal.anchor};
        if(proposal.recovery&&p.hand===p.otherHand)p.otherHand=proposal.hand as 0|1;
        entries.push({...prior,anchor:proposal.anchor,proposal:p,soft:p.recovery?prior.strength<=23:prior.soft});
      }
      byId.delete(prior.id);
    }else if(capacity>0&&!retained.some(e=>e.proposal?conflictingMoves(e.proposal,proposal):
      proposal.sequence?e.at>proposal.sequence.start-.24&&e.at<proposal.sequence.end+(isKickPair(proposal.sequence)?.15:.24):Math.abs(e.at-proposal.at)<.24)){
      entries.push(moveEntry(proposal));
      capacity--;
    }
  }
  return [...entries,...byId.values()];
}

export function phraseFor(entries:Entry[],entry:Entry){
  const group=entry.proposal?.recovery?.group;
  if(group)return entries.filter(e=>e.proposal?.recovery?.group===group);
  const id=entry.proposal?.density;
  return id?entries.filter(e=>e.proposal?.density===id):[entry];
}

export function chooseRecovery(group:Entry[],choice:StrokeEdit['choice']){
  for(const entry of group){
    const p=entry.proposal;
    if(!p?.recovery)continue;
    entry.batch=false;
    entry.selected=choice==='original'?undefined:p.target;
    entry.soft=choice==='double';
    entry.strength=entry.soft?Math.min(23,p.strength):p.strength;
  }
}
export function chooseDensity(group:Entry[],action:'original'|'soft'|'skip'){
  for(const e of group){
    if(e.proposal?.method!=='skip')continue;
    e.soft=action==='soft';
    e.selected=action==='original'?undefined:e.proposal.target;
    e.strength=e.soft?23:e.proposal.strength;
  }
}

export function batchFor(entries:Entry[],filter:string){
  return entries.filter(e=>filter==='ending'?e.ending:filter==='pattern'&&e.proposal?.pattern&&e.proposal.target==='kick');
}
export function toggleBatch(group:Entry[]){
  const undo=group.some(e=>e.batch);
  for(const e of group){
    if(undo&&e.batch){e.selected=undefined;e.batch=undefined;e.declined=true;}
    else if(!undo&&e.batch===undefined&&!applied(e)){
      e.selected=e.proposal!.target;e.strength=e.proposal!.strength;e.batch=true;delete e.declined;
    }
  }
}

export function levelClips(levels:Measurement[],group:string){
  const selected=levels.filter(m=>group==='all'||(group==='ghost'?m.ghost:groupOf(m.instrument)===group));
  const clips:Entry[]=[];
  // One navigation stop per phrase. Applying still uses every measurement.
  let start=-Infinity;
  for(const m of selected){
    const previous=clips.at(-1);
    if(previous&&m.at-start<1.35){
      if((group!=='kick'&&group!=='pedalHat')||Math.abs(m.value)<=Math.abs(previous.level!.value))continue;
      clips.pop();
    }else start=m.at;
    clips.push({id:m.id,at:m.at,anchor:m.anchor,level:m,gap:0,choice:'original',strength:0});
  }
  return {selected,clips};
}
