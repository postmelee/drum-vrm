import { MAX_MIDI_SECONDS } from './studio-time.ts';
import { rollAttacks } from './fill-sync.ts';
import { ANALYSIS_RATE as rate, ONSET_RATE, recordingOnsets } from './recording-sync.ts';
import { tempoTime } from './tempo-sync.ts';
import type { SyncPoints } from './two-point-sync.ts';
import type { Move, Proposal, Target } from './performance-analysis';
import type { KitPiece } from './types';

export const ENDING_LIMIT=24;
export type EndingPick=Proposal & {recommended:boolean};
const hop=rate/ONSET_RATE;

// Compare the attack against the immediately preceding wash. Low frequency
// phase alone can produce spurious local maxima during a bass drum decay.
function energy(x:Float32Array,start:number,length:number){
  let total=0,bright=0;
  for(let i=start;i<start+length;i++){
    total+=x[i]*x[i];
    bright+=(x[i]-x[i-1])**2;
  }
  return {level:Math.sqrt(total/length),high:Math.sqrt(bright/length)};
}

function colour(x:Float32Array,at:number){
  // Pitch is a cue for drum family only. Prefer a broadband attack over
  // the pitched ring of a previous drum when the two overlap.
  let best=0,hz=0;
  for(let f=50;f<=460;f+=10){
    const c=2*Math.cos(2*Math.PI*f/rate);
    let a=0,b=0;
    for(let j=0;j<720;j++){
      const next=x[at+j]+c*a-b;
      b=a;a=next;
    }
    const level=a*a+b*b-c*a*b;
    if(level>best){best=level;hz=f;}
  }
  return hz;
}

export function endingEvidence(samples:Float32Array,after:number,origin=0){
  const offset=Math.max(0,Math.floor((after-origin-4)*ONSET_RATE));
  const x=samples.subarray(offset*hop,Math.ceil((after-origin+ENDING_LIMIT)*rate));
  const roll=rollAttacks(x),peaks=recordingOnsets(x);
  const levels=[];
  for(let i=1;i+320<x.length;i+=320)levels.push(energy(x,i,320).level);
  const scale=levels.sort((a,b)=>a-b)[Math.floor(.96*levels.length)]||1;
  const events=[];
  for(let i=8;i<roll.length-10;i++){
    const anchor=origin+(offset+i)/ONSET_RATE;
    if(anchor-after<.28||roll[i]<.32)continue;
    const start=i*hop;
    const before=energy(x,start-480,400),hit=energy(x,start,320);
    const peak=Math.max(...peaks.subarray(i-2,i+4));
    const level=hit.level/scale,high=hit.high/scale;
    const rise=hit.level/(before.level+.006*scale),edge=hit.high/(before.high+.003*scale);
    const hz=colour(x,start);
    events.push({anchor,peak,roll:roll[i],level,high,rise,edge,hz});
  }
  return events;
}

const maxPicks=160;
const idFor=(time:number)=>'ending-'+Math.round(time*1e6);
const drumTargets:Target[]=['snare','tomHigh','tomMid','tomLow','hihat','openHat','ride','crash'];
function family(e:ReturnType<typeof endingEvidence>[number]):Target{
  const air=e.high/e.level;
  if(air>.65||e.edge>1.5&&e.rise<1.35&&air>.21)return 'crash';
  if(e.hz<=115&&air<.26)return 'kick';
  if(e.hz<210&&air<.24)return e.hz<160?'tomLow':'tomMid';
  return 'snare';
}

// Keep weak or overlapping attacks available for listening but out of the
// batch. A rise in a quiet decay, by itself, is insufficient evidence.
export function proposeEnding(samples:Float32Array,tempo:SyncPoints,last:number,origin=0){
  const picks:EndingPick[]=[];
  if(!tempo.length||!Number.isFinite(last)||Math.abs(tempo.at(-1)!.midi-last)>.04)return picks;
  const after=tempoTime(last,tempo,'midi');
  if(origin+samples.length/rate-after<.32)return picks;
  const occupied=[last,last,last,last];
  let next:0|1=1;
  for(const e of endingEvidence(samples,after,origin)){
    if(e.level<.1||e.roll<.55||e.peak<.14||Math.max(e.rise,e.edge)<1.27)continue;
    const at=Math.round(tempoTime(e.anchor,tempo,'video')*1e6)/1e6;
    const target=family(e);
    const hand=target==='kick'?3:next;
    if(at-(picks.at(-1)?.at??last)<.04999||at-occupied[hand]<(hand===3?.11999:.09999))continue;
    const recommended=e.roll>=.78&&e.peak>=.39&&e.level>=.18&&e.rise>1.5;
    const strength=Math.round(Math.max(20,Math.min(100,85*Math.sqrt(e.level))));
    picks.push({id:idFor(at),at,hand,anchor:e.anchor,strength,target,recommended});
    occupied[hand]=at;
    if(hand!==3)next=next===0?1:0;
    if(picks.length>=maxPicks)break;
  }
  return picks;
}

// On an isolated stroke, a strict alternation can put the opposite shoulder
// out of reach. Keep the sticking of runs and centre drums intact. A piece
// wholly on one side of the kit can use the nearer free hand after a rest.
export function endingHands(picks:EndingPick[],kit:Pick<KitPiece,'id'|'position'|'radius'>[]){
  const hands=picks.filter(p=>p.hand<2);
  const sides=new Map(kit.map(p=>[p.id,p]));
  const isolated=new Map<string,0|1>();
  for(const [i,p] of hands.entries()){
    const prev=hands[i-1],next=hands[i+1];
    if((prev&&p.at-prev.at<.24)||(next&&next.at-p.at<.24))continue;
    const piece=sides.get(p.target);
    if(!piece||Math.abs(piece.position[0])<=piece.radius)continue;
    isolated.set(p.id,piece.position[0]>0?1:0);
  }
  return picks.map(p=>({...p,hand:isolated.get(p.id)??p.hand}));
}

// Performance WAVs are already decoded at 48 kHz. Only downmix the short
// analysis window. Never use the normalized analysis copy for playback.
export function wavEnding(buffer:Pick<AudioBuffer,'duration'|'sampleRate'|'numberOfChannels'|'getChannelData'>,tempo:SyncPoints,last:number,kit?:KitPiece[]){
  if(!tempo.length)return [];
  const origin=Math.max(0,Math.floor(tempo.at(-1)!.video)-4);
  const length=Math.floor((Math.min(buffer.duration,tempo.at(-1)!.video+ENDING_LIMIT+1)-origin)*rate);
  if(length<=0||buffer.sampleRate!==rate*3)return [];
  const pcm=new Float32Array(length);
  for(let c=0;c<buffer.numberOfChannels;c++){
    const channel=buffer.getChannelData(c);
    for(let i=0,j=origin*buffer.sampleRate;i<length;i++,j+=3)
      pcm[i]+=(channel[j]+channel[j+1]+channel[j+2])/(3*buffer.numberOfChannels);
  }
  const picks=proposeEnding(pcm,tempo,last,origin);
  return kit?endingHands(picks,kit):picks;
}

// The saved selection takes precedence if re-analysis changes a peak.
export function restoreEnding(picks:EndingPick[],saved:Move[],tempo:SyncPoints){
  if(saved.every(m=>picks.some(p=>p.id===m.id&&p.hand===m.hand)))return picks;
  const restored=saved.map(m=>({...m,anchor:tempoTime(m.at,tempo,'midi'),
    recommended:picks.find(p=>p.id===m.id&&p.hand===m.hand)?.recommended??false}));
  const extra=picks.filter(p=>!saved.some(m=>
    Math.abs(p.at-m.at)<(p.hand!==m.hand?.04999:p.hand===3?.11999:.09999)));
  return [...restored,...extra.slice(0,maxPicks-saved.length)]
    .sort((a,b)=>a.at-b.at);
}

export function validEnding(moves:unknown,tempo:SyncPoints|undefined,last:number,wavEnd=MAX_MIDI_SECONDS):moves is Move[]{
  if(!tempo?.length||!Number.isFinite(last)||Math.abs(tempo.at(-1)!.midi-last)>.04||
    !Array.isArray(moves)||moves.length>maxPicks)return false;
  const occupied=[last,last,last,last];
  let prior=last;
  for(const m of moves){
    if(!m||!Number.isFinite(m.at)||m.at!==Math.round(m.at*1e6)/1e6||m.at<last+.27999||m.at>last+ENDING_LIMIT||
      m.id!==idFor(m.at)||m.method!==undefined||m.from!==undefined||m.at-prior<.04999||
      !Number.isInteger(m.strength)||m.strength<10||m.strength>100||
      tempoTime(m.at,tempo,'midi')>wavEnd||
      !(m.hand===3?m.target==='kick':(m.hand===0||m.hand===1)&&drumTargets.includes(m.target))||
      m.at-occupied[m.hand]<(m.hand===3?.11999:.09999))return false;
    prior=occupied[m.hand]=m.at;
  }
  return true;
}
