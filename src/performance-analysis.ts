import { attackEvidence, type Evidence } from './attack-review.ts';
import { protectOmissions, reviewPhrases } from './phrase-analysis.ts';
import { kickPatterns, reviewRolls, reviewMetals } from './passage-review.ts';
import { alignRecording, analyseStrokes, strokeSites, type StrokeNote } from './stroke-analysis.ts';
import { ANALYSIS_RATE, ONSET_RATE } from './recording-sync.ts';
import { mapSyncTime } from './two-point-sync.ts';
import type { Instrument } from './types';
import { sequenceConflict, validSequence, type Sequence } from './motion-sequence.ts';

export const targets=['snare','hihat','openHat','tomHigh','tomMid','tomLow','ride','crash','kick','pedalHat'] as const;
export type Target=typeof targets[number];
export type Pedal='kick'|'pedalHat';
export const pedal=(i:Instrument):i is Pedal=>i==='kick'||i==='pedalHat';
export const foot=(i:Pedal):2|3=>i==='kick'?3:2;
export function assigned(i:Instrument,limb:number|null){
  return pedal(i)?limb===foot(i):targets.includes(i)&&(limb===0||limb===1);
}
export type Group=Pedal|'hat'|'snare'|'toms'|'cymbals';
export function groupOf(i:Target):Group{
  if(pedal(i))return i;
  return i==='hihat'||i==='openHat'?'hat':i==='snare'?'snare':i.startsWith('tom')?'toms':'cymbals';
}
export type Level={id:string;value:number};
export type Measurement=Level & {at:number;anchor:number;instrument:Target;ghost?:boolean};
export type Accent=Level & {bounce:number};
export type Move={id:string;at:number;hand:0|1|2|3;target:Target;strength:number;from?:Target;method?:'roll'|'skip'|'metal'|'ghost'|'merge'|'cross'|'layer'|'shift'|'sequence';sequence?:Sequence};
export type Correction={accents:Accent[];moves:Move[]};
export type Proposal=Move & {
  anchor:number;alternative?:Target;pattern?:number;repeated?:boolean;density?:string;learned?:boolean;
  otherHand?:0|1;tomScores?:Partial<Record<Target,number>>;sourceAt?:number;
  reason?:'ring'|'wash'|'pedal'|'spacing'|'voices'|'decay'|'slow'|'recovery';
  manual?:'held'|'side'|'unclear';
  recovery?:{peak:number;group?:string;left:number;right:number;fixedPeak?:number;supplemental?:boolean};
};
export const emptyCorrection=():Correction=>({accents:[],moves:[]});
type Note=StrokeNote & {velocity:number};
const median=(v:number[])=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));

// Measure the rise above the previous 20 ms in four bands. Keep magnitude
// separate from colour so a soft snare can resemble a louder one.
function spectrum(pcm:Float32Array,index:number){
  const start=index*ANALYSIS_RATE/ONSET_RATE;
  let a=0,b=0,c=0;
  const before=[0,0,0,0],after=[0,0,0,0];
  for(let j=-560;j<480;j++){
    const x=pcm[start+j]??0;
    a+=.041*(x-a);b+=.17*(x-b);c+=.59*(x-c);
    if(j< -400||j>=-80&&j<0)continue;
    const energy=j<0?before:after;
    energy[0]+=a*a;energy[1]+=(b-a)**2;energy[2]+=(c-b)**2;energy[3]+=(x-c)**2;
  }
  const bands=after.map((v,i)=>Math.sqrt(Math.max(0,v-1.35*before[i])));
  const norm=Math.hypot(...bands);
  // Short, bright release. Discount both pre-existing cymbal wash and
  // sustained high frequencies after the transient (especially ride).
  function treble(from:number){
    let sum=0;
    for(let j=start+from;j<start+from+400;j++)sum+=((pcm[j]??0)-(pcm[j-1]??0))**2;
    return sum;
  }
  const attack=treble(-64),tail=treble(576),floor=treble(-560);
  const chick=Math.sqrt(Math.max(0,attack-Math.max(tail*1.22,floor*1.6)));
  return {bands,chick,colour:bands.map(x=>x/(norm||1)),norm};
}
type Peak=ReturnType<typeof spectrum> & {time:number;power:number};
const distance=(a:Peak,b:Peak)=>Math.hypot(...a.colour.map((v,i)=>v-b.colour[i]));

// Local examples come only from isolated, aligned notes. A poor match or
// a divided vote must not turn an unrecognised sound into a proposed hit.
function classify(peak:Peak,examples:{peak:Peak;instrument:Instrument}[]){
  const near=examples.filter(x=>Math.abs(x.peak.time-peak.time)>.12)
    .map(x=>({i:x.instrument,d:distance(peak,x.peak)})).filter(x=>x.d<.24)
    .sort((a,b)=>a.d-b.d).slice(0,9);
  const votes=new Map<Instrument,number>();
  for(const {i} of near)votes.set(i,(votes.get(i)??0)+1);
  const [[target,count]=[],[alternative]=[]]=[...votes].sort((a,b)=>b[1]-a[1]);
  if(!target||!count||count<4||count/near.length<.7||near[0].d>.14)return;
  if(target==='pedalHat'&&peak.chick<.025||target==='kick'&&peak.colour[0]<.56)return;
  return {target,alternative:alternative&&!pedal(target)&&!pedal(alternative)?alternative:undefined,score:peak.power*count/near.length/(1+near[0].d)};
}

export type Analysis={pairs:ReturnType<typeof analyseStrokes>;levels:Measurement[];proposals:Proposal[];evidence?:Evidence};
export function analysePerformance(samples:Float32Array,hits:Note[],duration:number):Analysis{
  const alignment=alignRecording(samples,hits,duration);
  const pairs=analyseStrokes(samples,hits,duration,alignment);
  const {sync,planes:{peaks}}=alignment;
  const levels:Measurement[]=[],proposals:Proposal[]=[];
  const sorted=[...hits].sort((a,b)=>a.time-b.time);
  const rests=new Set(strokeSites(sorted).filter(s=>s.rest>.65).map(s=>s.id));
  const pins=pairs.filter(p=>rests.has(p.id));
  // Rests can hide a tempo change from the global synchroniser. Use
  // nearby isolated pairs as local anchors, never change the score clock.
  function expected(t:number){
    const base=sync?mapSyncTime(t,sync,'midi'):t;
    if(alignment.tempo)return base;
    const pin=pins.reduce<typeof pins[number]|undefined>((best,p)=>
      !best||Math.abs(t-p.at)<Math.abs(t-best.at)?p:best,undefined);
    if(!pin)return base;
    const right=pins.findIndex(p=>p.at>=t);
    if(right>0){
      const a=pins[right-1],b=pins[right],slope=(b.anchor-a.anchor)/(b.at-a.at);
      if(b.at-a.at<12&&slope>.8&&slope<1.2)return a.anchor+(t-a.at)*slope;
    }
    if(right===0&&pin.at<8)return pin.anchor+t-pin.at;
    const delta=pin.anchor+t-pin.at-base;
    return base+delta*clamp((8-Math.abs(t-pin.at))/5,0,1);
  }
  const attacks:Peak[]=[];
  for(let i=0;i<peaks.length;i++){
    if(peaks[i]<.16)continue;
    const feature=spectrum(samples,i);
    if(feature.norm>.001)attacks.push({...feature,power:peaks[i],time:i/ONSET_RATE});
  }
  const examples:{peak:Peak;instrument:Instrument}[]=[];
  const used=new Set<Peak>(),pairsById=new Set(pairs.map(p=>p.id));
  const aligned:{at:number;peak:Peak;note:Note;solo:boolean}[]=[];
  const groups=new Map<Target,{m:Measurement;power:number;velocity:number}[]>();
  const hands=sorted.filter(n=>!pedal(n.instrument));
  let k=0;
  for(let i=0;i<sorted.length;i++){
    const note=sorted[i],at=note.time,center=expected(at);
    while(k>0&&attacks[k-1].time>center-.055)k--;
    while(k<attacks.length&&attacks[k].time<center-.055)k++;
    let peak:Peak|undefined,best=0;
    for(let j=k;j<attacks.length&&attacks[j].time<center+.055;j++){
      const p=attacks[j],score=Math.sqrt(p.power)/(1+Math.abs(p.time-center)*30);
      if(score>best){peak=p;best=score;}
    }
    if(!peak)continue;
    used.add(peak);
    const solo=at-(sorted[i-1]?.time??-1)>.065&&(sorted[i+1]?.time??Infinity)-at>.065;
    aligned.push({at,peak,note,solo});
    const {instrument,sourceEventId:id,limb,velocity}=note;
    if(solo&&peak.power>.32&&Math.abs(peak.time-center)<.035)examples.push({peak,instrument});
    if(!id||!assigned(instrument,limb)||pairsById.has(id))continue;
    if(pedal(instrument)&&(Math.abs(peak.time-center)>.04||peak.power<.25))continue;
    const [low,body,mid,high]=peak.bands;
    if(instrument==='kick'&&peak.colour[0]<.27)continue;
    if(instrument==='pedalHat'&&(peak.chick<.025||high<peak.norm*.045))continue;
    const power=instrument==='kick'?low:instrument==='pedalHat'?Math.sqrt(high*peak.chick):instrument==='snare'?body+.55*mid:instrument.startsWith('tom')?low+.5*body:high;
    if(power<.012||power<peak.norm*.045)continue;
    const group=groups.get(instrument)??[];
    group.push({m:{id,at,anchor:peak.time,instrument,value:0},power,velocity});
    groups.set(instrument,group);
  }
  // Percentiles per instrument, with a floor on spread for flat recordings.
  for(const group of groups.values()){
    if(group.length<5)continue;
    const logs=group.map(x=>Math.log(x.power)),center=median(logs);
    const spread=Math.max(.32,median(logs.map(v=>Math.abs(v-center)))*1.8);
    for(const {m,power,velocity} of group){
      const loud=clamp((Math.log(power)-center)/spread,-1,1);
      m.value=Math.round(clamp(82*loud+(85-velocity)*.55,-100,100));
      levels.push(m);
    }
  }
  const possible:(Proposal & {score:number})[]=[];
  const margin=(at:number,hand:number,except?:Note)=>hands.every(h=>h===except||h.limb!==hand||Math.abs(h.time-at)>=.12);
  const protectedAt=(t:number)=>pairs.some(p=>Math.abs(p.at-t)<.24);
  // Interpolate only within a locally supported beat. Two close agreement
  // points on opposite sides protect against drift, count-ins and endings.
  const anchors=aligned.filter(x=>x.peak.power>.28&&Math.abs(x.peak.time-expected(x.at))<.04);
  let right=0;
  for(const peak of attacks){
    if(used.has(peak)||peak.power<.53)continue;
    while(right<anchors.length&&anchors[right].peak.time<peak.time)right++;
    const l=anchors[right-1],r=anchors[right];
    if(!l||!r||r.at-l.at>1.2||peak.time-l.peak.time<.085||r.peak.time-peak.time<.085)continue;
    const ratio=(r.at-l.at)/(r.peak.time-l.peak.time);
    if(ratio<.84||ratio>1.16)continue;
    const at=Math.round((l.at+ratio*(peak.time-l.peak.time))*1e6)/1e6;
    if(sorted.some(h=>Math.abs(h.time-at)<.075))continue;
    const vote=classify(peak,examples);
    if(!vote)continue;
    if(pedal(vote.target)){
      const proposal={...vote,id:'extra-'+Math.round(at*1e6),at,hand:foot(vote.target),anchor:peak.time,strength:Math.round(85*peak.power)};
      if(safeMove(proposal,sorted,duration,pairs))possible.push(proposal);
      continue;
    }
    if(protectedAt(at))continue;
    const counts=[0,0];
    for(const h of hands)if(h.instrument===vote.target&&(h.limb===0||h.limb===1))counts[h.limb]++;
    const preferred=counts[1]>counts[0]?1:0;
    const hand=margin(at,preferred)?preferred:preferred===1?0:1;
    if(!margin(at,hand)||!counts[hand])continue;
    possible.push({...vote,id:'extra-'+Math.round(at*1e6),at,hand,anchor:peak.time,strength:Math.round(85*peak.power)});
  }
  for(const {note,at,peak,solo} of aligned){
    const {instrument:from,sourceEventId:id,limb:hand}=note;
    if(note.articulation?.toLowerCase().includes('choke'))continue;
    if(!solo||!id||!assigned(from,hand)||peak.power<.38||Math.abs(peak.time-expected(at))>.035)continue;
    const vote=classify(peak,examples);
    if(!vote||vote.target===from||pedal(from)!==pedal(vote.target))continue;
    if(examples.some(e=>e.instrument===from&&e.peak!==peak&&distance(e.peak,peak)<.065))continue;
    if(pedal(vote.target)){
      const proposal={...vote,id,from,at,hand:foot(vote.target),anchor:peak.time,strength:Math.round(85*peak.power)};
      if(safeMove(proposal,sorted,duration,pairs))possible.push(proposal);
      continue;
    }
    if(!(hand===0||hand===1)||protectedAt(at)||!margin(at,hand,note)
      ||!hands.some(h=>h.limb===hand&&h.instrument===vote.target)||groupOf(from)==='hat'&&groupOf(vote.target)==='hat')continue;
    possible.push({...vote,id,from,at,hand,anchor:peak.time,strength:Math.round(85*peak.power),
      alternative:vote.alternative===from?undefined:vote.alternative});
  }
  for(const {score,...p} of possible.sort((a,b)=>b.score-a.score)){
    if(proposals.some(v=>Math.abs(v.at-p.at)<.28)||proposals.filter(v=>!!v.from===!!p.from&&pedal(v.target)===pedal(p.target)).length>=32)continue;
    proposals.push(p);
  }
  // Preserve the first pass (including snare edits) before spending the
  // remaining budget on repeated kicks. Reserve room for the independent
  // fill and treble passes within the project's 512-move limit.
  for(const {score,...p} of possible){
    if(proposals.length>=320)break;
    if(p.target!=='kick'||p.from||proposals.some(v=>Math.abs(v.at-p.at)<.28))continue;
    proposals.push(p);
  }
  kickPatterns(proposals,sorted);
  let evidence:Evidence|undefined;
  if(alignment.tempo){
    const offer=(p:Proposal)=>{
      if(proposals.length>=512||proposals.some(v=>conflictingMoves(v,p))||
        !safeMove(p,sorted,duration,pairs))return false;
      proposals.push(p);
      return true;
    };
    reviewRolls(samples,sorted,alignment.tempo,p=>offer(p)||
      retryRoll(p,proposals,m=>safeMove(m,sorted,duration,pairs)));
    reviewMetals(samples,sorted,alignment.tempo,offer,levels);
    evidence=attackEvidence(samples,alignment.tempo,pairs);
    reviewPhrases(samples,sorted,evidence,levels,proposals,offer,new Set(pairs.map(p=>p.id)),peaks);
    protectOmissions(sorted,evidence,proposals,levels);
  }
  levels.sort((a,b)=>a.at-b.at);
  return {pairs,levels,proposals:proposals.sort((a,b)=>a.at-b.at),...(evidence?{evidence}:{})};
}

// Also used on project restore and after a rig or arrangement change.
export function conflictingMoves(a:Move,b:Move){
  if(a.id===b.id)return true;
  if(a.sequence||b.sequence)return sequenceConflict(a,b);
  const local=(m:Move)=>m.method==='skip'||m.method==='ghost'||m.method==='merge';
  const precise=(m:Move)=>m.method==='cross'||m.method==='layer'||m.method==='shift';
  if(precise(a)||precise(b)){
    // Both versions of a hand/foot comparison must be safe together.
    // A local edit only changes a contact already reserved by safeMove.
    const gap=Math.abs(a.at-b.at);
    if(local(a)||local(b))return gap<.05;
    return gap<(a.hand===b.hand?.12:.065);
  }
  if(local(a)&&local(b)){
    if(a.at===b.at&&a.hand!==b.hand&&a.target.startsWith('tom')&&b.target.startsWith('tom'))return false;
    return Math.abs(a.at-b.at)<.05;
  }
  if(local(a)||local(b)){
    const other=local(a)?b:a;
    // The other move already reserved its path against this source note.
    if(other.method==='roll'||other.from&&other.hand<2)return Math.abs(a.at-b.at)<(a.hand===b.hand?.12:.065);
  }
  const rolls=a.method==='roll'&&b.method==='roll';
  return Math.abs(a.at-b.at)<(rolls?(a.hand===b.hand?.105:.055):.28);
}

export function safeMove(m:Move,hits:readonly StrokeNote[],duration:number,pairs:readonly {id:string}[]){
  if(!Number.isFinite(m.at)||m.at<0||m.at>duration||!targets.includes(m.target)
    ||!assigned(m.target,m.hand)||!Number.isInteger(m.strength)||m.strength<10||m.strength>100)return false;
  if(m.sequence||m.method==='sequence')return validSequence(m,hits,duration,pairs);
  const source=m.from?hits.find(h=>h.sourceEventId===m.id):undefined;
  if(m.method==='cross'||m.method==='layer'){
    if(!source||source.time!==m.at||source.instrument!==m.from||!assigned(m.from,source.limb)||
       !(m.from==='kick'&&m.target==='snare'||m.from==='snare'&&m.target==='kick')||
       m.from==='snare'&&source.articulation&&source.articulation!=='center')return false;
    return !hits.some(h=>pairs.some(p=>p.id===h.sourceEventId)&&Math.abs(h.time-m.at)<.24||
      h!==source&&Math.abs(h.time-m.at)<(h.limb===m.hand||h.instrument==='kick'?.12:.05));
  }
  if(m.method==='shift'){
    const note=hits.find(h=>h.sourceEventId===m.id);
    if(m.from!==undefined||!note||note.instrument!==m.target||note.limb!==m.hand||
       (m.target!=='snare'&&!m.target.startsWith('tom'))||note.articulation&&note.articulation!=='center'||
       note.time===m.at||Math.abs(note.time-m.at)>.0250001)return false;
    return !hits.some(h=>pairs.some(p=>p.id===h.sourceEventId)&&Math.abs(h.time-m.at)<.24||
      h!==note&&(Math.abs(h.time-note.time)<.05||Math.abs(h.time-m.at)<(h.limb===m.hand?.105:.05)));
  }
  if(m.method){
    if(m.from!==undefined||!['roll','skip','metal','ghost','merge'].includes(m.method))return false;
    const drum=m.target==='snare'||m.target.startsWith('tom');
    if(m.method==='merge'){
      const twins=hits.filter(h=>h.time===m.at&&h.instrument===m.target&&h.limb===m.hand);
      return twins.length===2&&twins.every(h=>h.sourceEventId&&h.articulation===twins[0].articulation)&&
        twins[1].sourceEventId===m.id&&twins[0].sourceEventId!==m.id&&
        !pairs.some(p=>twins.some(h=>h.sourceEventId===p.id));
    }
    if(m.method==='metal'?drum||m.target==='kick':!drum&&!(m.target==='kick'&&(m.method==='skip'||m.method==='ghost')))return false;
    if(m.method==='skip'||m.method==='ghost'){
      const note=hits.find(h=>h.sourceEventId===m.id);
      return !!note&&note.limb===m.hand&&note.instrument===m.target&&note.time===m.at&&
        (m.target==='kick'||!note.articulation||note.articulation==='center')&&
        !hits.some(h=>h!==note&&Math.abs(h.time-m.at)<.05&&!(h.time===m.at&&h.limb===1-m.hand&&
          m.target.startsWith('tom')&&h.instrument.startsWith('tom')))&&
        !hits.some(n=>Math.abs(n.time-m.at)<.24&&pairs.some(p=>p.id===n.sourceEventId));
    }
  }
  if(m.from!==undefined){
    if(!source||source.instrument!==m.from||!targets.includes(m.from)||m.target===m.from
      ||source.time!==m.at||pedal(m.from)!==pedal(m.target)||!assigned(m.from,source.limb)
      ||(!pedal(m.target)&&source.limb!==m.hand))return false;
  }else if(m.id!=='extra-'+Math.round(m.at*1e6))return false;
  if(pedal(m.target)){
    // A foot swap changes the operating leg. Reserve both source and
    // destination and never displace an authored hat opening or close.
    if(hits.some(h=>h!==source&&Math.abs(h.time-m.at)<(pedal(h.instrument) ? .12 :
      m.method==='metal'&&h.instrument==='snare' ? 0 : .065)))return false;
    if(m.target==='pedalHat'||m.from==='pedalHat'){
      let prior:StrokeNote|undefined;
      for(const h of hits){
        if(h.time>=m.at||!['hihat','openHat','pedalHat'].includes(h.instrument))continue;
        if(!prior||prior.time<h.time)prior=h;
      }
      if(prior?.instrument==='openHat'||prior&&m.at-prior.time<.16)return false;
    }
    return true;
  }
  const reserved=new Set(pairs.map(p=>p.id));
  return !hits.some(h=>reserved.has(h.sourceEventId!)&&Math.abs(h.time-m.at)<.24||
    h!==source&&Math.abs(h.time-m.at)<(m.method==='roll'?(h.limb===m.hand?.105:.05):
      m.method==='metal'&&h.instrument==='kick'?0:h.limb===m.hand ? .12 : .065));
}

// Reconsider an adjacent *added* roll when greedy assignment blocks a
// second gesture. Validate both assignments before mutating either.
export function retryRoll(p:Proposal,proposals:Proposal[],safe:(m:Move)=>boolean){
  if(p.method!=='roll'||proposals.length>=512||!safe(p))return false;
  const blocked=proposals.filter(v=>conflictingMoves(v,p));
  if(blocked.length!==1||blocked[0].method!=='roll')return false;
  const prior=blocked[0];
  const other:Proposal={...prior,hand:prior.hand===0?1:0};
  if(!safe(other)||conflictingMoves(other,p)||
     proposals.some(v=>v!==prior&&conflictingMoves(v,other)))return false;
  prior.hand=other.hand;
  proposals.push(p);
  return true;
}
