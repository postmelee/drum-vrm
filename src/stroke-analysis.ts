import { ANALYSIS_RATE, ONSET_RATE, type Strike } from './recording-sync.ts';
import { tempoTime, alignRecording } from './tempo-sync.ts';
export { alignRecording };
import { mapSyncTime } from './two-point-sync.ts';
import type { Hit } from './types';

export type StrokeNote = Strike & Pick<Hit,'sourceEventId'|'limb'|'articulation'>;
export type StrokeChoice = 'original'|'flam'|'double';
export interface StrokeEdit { id:string; choice:StrokeChoice; gap:number; strength:number; scoreGap?:number; firstMs?:number }
export function validScoreGap(ms:number,rest:number,remaining:number){
  return Number.isInteger(ms)&&ms>=20&&ms<=140&&ms/1000<=rest-.059&&ms/1000<=remaining+.001;
}
// Both offsets refer to the unmodified MIDI source, never to a previous edit.
export function validFirst(first:number,second:number|undefined,at:number,lead:number){
  return Number.isInteger(first)&&Math.abs(first)<=100&&second!==undefined&&second-first>=16&&
    second-first<=140&&at+first/1000>=0&&lead+first/1000>=.095;
}
export interface StrokeSuggestion extends StrokeEdit { at:number; anchor:number; uncertain?:boolean }

// Only offer an extra gesture where both hands have time to return. Pedals
// are independent. Never count a written second stroke as missing.
export function strokeSites<T extends StrokeNote>(hits:readonly T[]) {
  const hands=hits.filter(h=>h.instrument!=='kick' && h.instrument!=='pedalHat').sort((a,b)=>a.time-b.time);
  return hands.flatMap((hit,i)=>{
    const rest=(hands[i+1]?.time??Infinity)-hit.time;
    if (hit.instrument!=='snare'||!hit.sourceEventId||!(hit.limb===0||hit.limb===1)
        ||(hit.articulation && hit.articulation!=='center')||rest<.18
        || hit.time-(hands[i-1]?.time??-Infinity)<.125) return [];
    return [{hit,id:hit.sourceEventId,rest,lead:hit.time-(hands[i-1]?.time??-Infinity)}];
  });
}

const hop=ANALYSIS_RATE/1000;
const windowSize=20*hop;
const taps=[200,250,300].map(hz=>{
  const re=new Float32Array(windowSize), im=re.slice();
  for(let j=0;j<windowSize;j++){
    const w=.5-.5*Math.cos(2*Math.PI*j/windowSize),phase=2*Math.PI*hz*j/ANALYSIS_RATE;
    re[j]=w*Math.cos(phase); im[j]=w*Math.sin(phase);
  }
  return {re,im};
});

// Resolve the two body peaks at millisecond spacing. A sustained buzz alone
// is insufficient. Require a valley and a renewed attack or a strong body.
function pair(samples:Float32Array, onset:number) {
  const start=onset-12, body=new Float32Array(115), edge=body.slice();
  if(start<11||(start+126)*hop>samples.length)return;
  for(let i=0;i<body.length;i++){
    const k=(start+i)*hop-windowSize/2;
    for(const {re,im} of taps){
      let a=0,b=0;
      for(let j=0;j<windowSize;j++){
        const x=samples[k+j]; a+=x*re[j]; b+=x*im[j];
      }
      body[i]=Math.max(body[i],Math.hypot(a,b));
    }
    for(let j=k+7*hop;j<k+13*hop;j++)edge[i]+=(samples[j]-samples[j-1])**2;
  }
  function strongest(from:number,to:number) {
    let best=from;
    for(let i=from+1;i<=to;i++)if(body[i]>body[best])best=i;
    return best;
  }
  const first=strongest(5,29), second=strongest(first+20,first+75);
  const a=body[first],b=body[second],gap=second-first;
  if (a<.01 || b/a<.42 || b/a>1.9 || body[second-1]>b || body[second+1]>b) return;
  const valley=Math.min(...body.subarray(first,second));
  if(valley>.52*Math.min(a,b))return;
  const attack=Math.max(...edge.subarray(first-4,first+12));
  if(attack<1e-7 || attack<edge[0]*2)return;
  const rise=Math.max(...edge.subarray(second-5,second+8));
  if(rise<attack*.08 || (rise<attack*.65 && b<a*.8))return;
  return {anchor:(start+first-5)/1000,gap,strength:Math.round(100*b/(a+b)),power:Math.min(a,b)*Math.sqrt(attack)};
}

export function analyseStrokes(samples:Float32Array,hits:StrokeNote[],duration:number,alignment?:ReturnType<typeof alignRecording>) {
  const sites=strokeSites(hits);
  if(!sites.length)return [];
  const {planes,sync,tempo}=alignment??alignRecording(samples,hits,duration);
  const candidates:StrokeSuggestion[]=[];
  const cache=new Map<number,ReturnType<typeof pair>>();
  const anchors:{at:number;anchor:number}[]=[];
  for(const {hit,id,rest,lead} of sites.sort((a,b)=>Number(b.rest>.65)-Number(a.rest>.65))){
    let expected=sync?mapSyncTime(hit.time,sync,'midi'):hit.time;
    // A long break can drift well away from an interpolated sync point.
    // Only expand the search for a strong, isolated transient before silence.
    const radius=rest>.65 && sync && !tempo ? 1.65 : .085;
    const nearby=anchors.find(a=>Math.abs(a.at-hit.time)<2);
    if(nearby&&!tempo)expected=nearby.anchor+hit.time-nearby.at;
    let best:ReturnType<typeof pair>, merit=0;
    const {peaks}=planes;
    for(let i=Math.max(0,Math.ceil((expected-radius)*ONSET_RATE));i<Math.min(peaks.length,(expected+radius)*ONSET_RATE);i++){
      if(peaks[i]<.45||candidates.some(c=>Math.abs(c.anchor-i/ONSET_RATE)<.12))continue;
      const distance=Math.abs(i/ONSET_RATE-expected);
      if(rest>.65 && distance>.085 && peaks.subarray(i+24,i+Math.round(Math.min(.71,rest*.75)*ONSET_RATE)).some(v=>v>.42))continue;
      if(!cache.has(i))cache.set(i,pair(samples,Math.round(1000*i/ONSET_RATE)));
      const found=cache.get(i);
      if(!found)continue;
      const score=found.power*peaks[i]/(1+distance);
      if(score>merit){best=found;merit=score;}
    }
    if(best){
      if(rest>.65)anchors.push({at:hit.time,anchor:best.anchor});
      // A simultaneous kick pins the main stroke. Preserve the heard
      // interval from this pinned time instead of adding its error twice.
      const pinned=tempo&&Math.abs(best.anchor-expected)<=.020&&
        hits.some(n=>n!==hit&&Math.abs(n.time-hit.time)<.04);
      const mapped=tempo?tempoTime((pinned?expected:best.anchor)+best.gap/1000,tempo,'video')-hit.time:NaN;
      const ms=Math.round(mapped*1000);
      const valid=validScoreGap(ms,rest,duration-hit.time);
      const first=tempo?Math.round((tempoTime(best.anchor,tempo,'video')-hit.time)*1000):0;
      const shift=valid&&validFirst(first,ms,hit.time,lead)&&
        !pinned;
      candidates.push({id,choice:'original',at:hit.time,anchor:best.anchor,gap:best.gap,strength:best.strength,
        ...(tempo&&valid?{scoreGap:ms}:{}),
        ...(shift&&first?{firstMs:first}:{}),
        ...(tempo&&(!valid||Math.abs(best.anchor-expected)>.035||ms>75)?{uncertain:true}:{})});
    }
  }
  return candidates.sort((a,b)=>a.at-b.at);
}
