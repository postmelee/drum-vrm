import type { Move } from './performance-analysis';
import type { StrokeNote } from './stroke-analysis';

// One decision owns all sources, even when the surviving hit is played
// with the second hand. The source times are validated against the plan.
export type Sequence={
  kind:'single'|'kicks'|'layeredKicks'|'rest'|'lighter';
  start:number;end:number;others:string[];second?:number;
};
export const sequenceIds=(m:Move)=>[m.id,...m.sequence?.others??[]];
export const isKickPair=(s:Sequence)=>s.kind==='kicks'||s.kind==='layeredKicks';
export const sequenceEnd=(s:Sequence)=>s.second??s.end;

export function validSequence(m:Move,hits:readonly StrokeNote[],duration:number,pairs:readonly {id:string}[]){
  const s=m.sequence;
  if(!s||m.method!=='sequence'||m.from!==undefined||!Array.isArray(s.others)||s.others.length<1||s.others.length>3)return false;
  const {start,end,second}=s,ids=sequenceIds(m);
  if(!(start>=0&&end<=duration&&end-start>=.05&&end-start<=.30)||
     new Set(ids).size!==ids.length||ids.some(id=>!id))return false;
  const src=hits.filter(h=>h.time>=start&&h.time<=end).sort((a,b)=>a.time-b.time);
  if(src.length!==ids.length||src[0].time!==start||src.at(-1)!.time!==end||
    src.some((h,i)=>h.sourceEventId!==ids[i]||h.limb===null||h.instrument!=='kick'&&h.articulation&&h.articulation!=='center'))return false;
  const reserved=new Set(pairs.map(p=>p.id));
  if(ids.some(id=>reserved.has(id)))return false;
  const outside=hits.filter(h=>h.time<start||h.time>end);
  if(outside.some(h=>ids.includes(h.sourceEventId!)||h.time>start-.05&&h.time<sequenceEnd(s)+.05))return false;
  if(isKickPair(s)){
    // A following snare pair is independent of the two pedals. Leave
    // room for the original lead hand, including a possible early grace.
    return src.length===3&&src[0].instrument==='kick'&&src[1].instrument==='kick'&&
      src[0].limb===3&&src[1].limb===3&&src[2].instrument==='snare'&&(src[2].limb===0||src[2].limb===1)&&
      src[1].time-start>=.055&&end-src[1].time>=.055&&m.at===end&&m.target==='kick'&&m.hand===3&&
      second!==undefined&&second-end>=.055&&second-end<=.15&&second<=duration&&
      !outside.some(h=>(h.limb===3||h.instrument==='kick')&&h.time>start-.105&&h.time<second+.105||
        reserved.has(h.sourceEventId!)&&h.time>start-.24&&h.time<end+.15);
  }
  if(second!==undefined||!m.target.startsWith('tom')||end-start>.15||
    src.some(h=>h.instrument!==m.target||h.limb!==0&&h.limb!==1||h.time!==start&&h.time!==end)||
    outside.some(h=>reserved.has(h.sourceEventId!)&&h.time>start-.24&&h.time<end+.24))return false;
  if(s.kind==='single'){
    return src.length===2&&src[0].limb!==src[1].limb&&m.at-start>=.024&&end-m.at>=.024&&
      Math.abs(m.at-(start+end)/2)<=(end-start)*.25&&
      !outside.some(h=>(h.limb===0||h.limb===1)&&Math.abs(h.time-m.at)<.105);
  }
  if(s.kind!=='rest'&&s.kind!=='lighter'||m.at!==start||m.hand!==src[0].limb)return false;
  // Duplicate notes at the same instant must be the same physical stroke.
  return [start,end].every(t=>{
    const row=src.filter(h=>h.time===t);
    return row.length<=2&&row.every(h=>h.limb===row[0].limb&&h.articulation===row[0].articulation);
  });
}

export function sequenceConflict(a:Move,b:Move){
  const ids=sequenceIds(a);
  if(sequenceIds(b).some(id=>ids.includes(id)))return true;
  const lo=(m:Move)=>m.sequence?.start??m.at,hi=(m:Move)=>m.sequence?sequenceEnd(m.sequence):m.at;
  const gap=Math.max(lo(a)-hi(b),lo(b)-hi(a));
  if(gap<.05)return true;
  const local=(m:Move)=>m.method==='skip'||m.method==='merge'||m.method==='ghost'||
    m.sequence?.kind==='rest'||m.sequence?.kind==='lighter';
  if(local(a)&&local(b))return false;
  const reserved=(a:Move,b:Move)=>a.sequence?.kind==='single'&&b.hand<2&&Math.abs(a.at-b.at)<.105||
    a.sequence&&isKickPair(a.sequence)&&b.hand===3&&gap<.105;
  return !!(reserved(a,b)||reserved(b,a))||gap<.065&&!local(a)&&!local(b);
}

export function expandMoves(moves:Move[],hits:readonly StrokeNote[]):Move[]{
  if(!moves.some(m=>m.sequence))return moves;
  const source=new Map(hits.map(h=>[h.sourceEventId,h]));
  return moves.flatMap(m=>{
    const s=m.sequence;
    if(!s)return [m];
    const notes=sequenceIds(m).map(id=>source.get(id));
    if(notes.some(h=>!h))return [];
    const seen=new Set<number>();
    const out:Move[]=[];
    for(const h of notes as StrokeNote[]){
      const id=h.sourceEventId!,hand=h.limb as Move['hand'],target=h.instrument;
      const emit=(method:Move['method'],at=h.time)=>out.push({id,at,method,hand,target,strength:m.strength});
      if(s.kind==='single'){
        if(hand===m.hand)emit('shift',m.at);else emit('skip');
      }else if(isKickPair(s)){
        if(target==='kick')emit('shift',id===m.id?m.at:s.second);
        else if(s.kind==='kicks')emit('skip');
      }else if(seen.has(h.time))emit('merge');
      else emit(s.kind==='lighter'?'ghost':'skip');
      seen.add(h.time);
    }
    return out;
  });
}
