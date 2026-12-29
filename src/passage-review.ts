import { rollAttacks } from './fill-sync.ts';
import { ANALYSIS_RATE as rate, ONSET_RATE as hz } from './recording-sync.ts';
import { tempoTime } from './tempo-sync.ts';
import type { SyncPoints } from './two-point-sync';
import type { Measurement, Proposal, Target } from './performance-analysis';
import type { StrokeNote } from './stroke-analysis';

function lower(times:number[],at:number){
  let l=0,r=times.length;
  while(l<r){
    const i=(l+r)>>>1;
    if(times[i]<at)l=i+1;else r=i;
  }
  return l;
}

// Group like subdivisions, even when a phrase reappears later in the song.
// Keep isolated and off-grid additions available for individual audition.
export function kickPatterns(picks:Proposal[],notes:StrokeNote[]){
  const times=[...new Set(notes.map(n=>n.time))].sort((a,b)=>a-b);
  const groups:{period:number;items:Proposal[]}[]=[];
  for(const p of picks){
    if(p.target!=='kick'||p.from)continue;
    const i=lower(times,p.at),period=times[i]-times[i-1];
    if(!Number.isFinite(period)||Math.abs((p.at-times[i-1])/period-.5)>.10)continue;
    let group=groups.find(g=>Math.abs(g.period-period)<.12*period);
    if(!group){group={period,items:[]};groups.push(group);}
    group.items.push(p);
  }
  for(const group of groups)if(group.items.length>=3){
    for(const p of group.items)p.pattern=Math.round(group.period*1000);
  }
}

const drums=new Set(['tomHigh','tomMid','tomLow','snare']);
const metals=new Set(['ride','crash','hihat','openHat','pedalHat']);
const us=(n:number)=>Math.round(n*1e6);
const hop=rate/hz;
const strength=(x:number)=>Math.max(20,Math.min(100,Math.round(85*x)));
type Offer=(p:Proposal)=>boolean;

function energy(x:Float32Array,i:number,n:number,bright=false){
  let sum=0;
  for(let j=i;j<i+n;j++){
    const a=bright?x[j]-2*x[j-1]+x[j-2]:x[j];
    sum+=a*a;
  }
  return Math.sqrt(sum/n);
}

// Compare a pitched drum's attack with its own preceding decay. The
// seven-band onset and a second, independent rise must agree.
function drumRise(x:Float32Array,k:number){
  const i=k*hop;
  const pre=energy(x,i-400,320),post=energy(x,i,320);
  let best=0,freq=0;
  for(let f=60;f<=420;f+=15){
    const c=2*Math.cos(2*Math.PI*f/rate);
    let a=0,b=0;
    for(let j=i;j<i+560;j++){
      const s=x[j]+c*a-b;
      b=a;a=s;
    }
    const power=a*a+b*b-c*a*b;
    if(power>best){best=power;freq=f;}
  }
  return {rise:post/(pre+.001),post,freq};
}

export function reviewRolls(x:Float32Array,notes:StrokeNote[],clock:SyncPoints,offer:Offer){
  const hits=notes.filter(n=>drums.has(n.instrument)&&(n.limb===0||n.limb===1));
  if(hits.length<5)return;
  const score=hits.map(n=>n.time);
  const times=score.map(t=>tempoTime(t,clock,'midi'));
  const roll=rollAttacks(x);
  const near=(s:number,d:number)=>{
    const k=Math.round(s*hz);
    let best=0;
    for(let j=k-d;j<=k+d;j++)best=Math.max(best,roll[j]??0);
    return best;
  };
  // A repeated five-note shape is supporting evidence, never permission
  // to copy the other take. Each occurrence must have local audio support.
  const shapes=new Map<string,number[]>();
  for(let i=2;i<hits.length-2;i++){
    const length=score[i+2]-score[i-2];
    if(length>.78||length<.18)continue;
    const shape=hits.slice(i-2,i+3).map(n=>n.instrument+Math.round(8*(n.time-score[i])/length)).join('/');
    const list=shapes.get(shape)??[];
    list.push(i);shapes.set(shape,list);
  }
  const repeats=new Set<number>(),quiet=new Set<number>();
  for(const list of shapes.values()){
    if(times[list.at(-1)!]-times[list[0]]<2)continue;
    for(const i of list){
      repeats.add(i);
      if(list.some(j=>Math.abs(times[i]-times[j])>2&&near(times[j],6)<.28))quiet.add(i);
    }
  }
  let count=0;
  for(let k=6;k<roll.length-8&&count<80;k++){
    if(roll[k]<.42)continue;
    const anchor=k/hz,i=lower(times,anchor);
    if(!i||i===hits.length||anchor-times[i-1]<.054||times[i]-anchor<.054||
      times[i]-times[i-1]>.32||lower(times,anchor+.52)-lower(times,anchor-.52)<5)continue;
    const repeated=repeats.has(i)||repeats.has(i-1);
    if(roll[k]<(repeated?.48:.64))continue;
    const {rise,post,freq}=drumRise(x,k);
    if(freq<105||post<.009||rise<(repeated?1.32:1.55))continue;
    const target:Target=freq<165?'tomLow':freq<210?'tomMid':
      hits[i].instrument==='tomHigh'&&hits[i-1].instrument==='tomHigh'?'tomHigh':'snare';
    const first=hits[i-1].limb===0?1:0;
    // Try both hands at the detected centre first. For a strong attack,
    // search within the same analysis bin for an admissible extra gesture.
    // The written contacts and their minimum recovery stay fixed.
    const offsets=roll[k]>=.8?[0,-1,1,-2,2,-3,3,-4,4,-5,5]:[0];
    attempt:for(const ms of offsets){
      const at=us(tempoTime(anchor+ms*.001,clock,'video'))/1e6;
      for(const hand of [first,1-first] as const){
        if(offer({id:'extra-'+us(at),at,anchor,target,hand:hand as 0|1,strength:strength(roll[k]),method:'roll',repeated})){
          count++;break attempt;
        }
      }
    }
  }
  // Absence of evidence is never a batch deletion. Require audible
  // neighbours, a quiet valley and no competing attack in a wider window.
  for(let i=2;i<hits.length-2&&count<112;i++){
    const h=hits[i],anchor=times[i],j=Math.round(anchor*rate);
    if(!h.sourceEventId||times[i+2]-times[i-2]>.68||j<500||j+500>=x.length||
      near(anchor,8)>.18||near(times[i-1],5)<.55||near(times[i+1],5)<.55)continue;
    const floor=energy(x,j-320,640);
    const side=Math.min(...[i-1,i+1].map(n=>energy(x,Math.round(times[n]*rate),320)));
    if(floor>side*(quiet.has(i)?.57:.39)||side<.015)continue;
    if(offer({id:h.sourceEventId,at:h.time,anchor,target:h.instrument as Target,
      hand:h.limb as 0|1,strength:60,method:'skip',repeated:quiet.has(i)}))count++;
  }
}

// Track treble independently of the full-band detector. A kick can mask
// a simultaneous cymbal in the broadband envelope. Compare its attack,
// decay and brightness with the recording's own metal hits.
export function reviewMetals(x:Float32Array,notes:StrokeNote[],clock:SyncPoints,offer:Offer,
  levels:Measurement[]=[]){
  const times=notes.map(n=>n.time);
  if(!times.length)return;
  const n=Math.floor(x.length/hop);
  const treble=new Float32Array(n);
  for(let k=1;k<n;k++)treble[k]=energy(x,k*hop,hop,true);
  const scale=treble.slice().sort()[Math.floor(n*.96)]||.001;
  const attacks=[];
  for(let k=9;k<n-24;k++){
    const peak=treble[k];
    if(peak<Math.max(.002,scale*.38)||peak<treble[k-1]||peak<=treble[k+1])continue;
    let before=0,tail=0,strong=true;
    for(let j=3;j<=8;j++)before+=treble[k-j]/6;
    for(let j=8;j<=19;j++)tail+=treble[k+j]/12;
    for(let j=k-7;j<=k+7;j++)if(treble[j]>peak){strong=false;break;}
    if(!strong||peak<2.3*before)continue;
    const anchor=k/hz,at=tempoTime(anchor,clock,'video');
    if(at<times[0]||at>times.at(-1)!)continue;
    const nearby=notes.slice(lower(times,at-.045),lower(times,at+.045));
    const tone=peak/(energy(x,k*hop,320)+.001);
    if(tone<.18)continue;
    const instrument=nearby.find(h=>metals.has(h.instrument))?.instrument as Target|undefined;
    attacks.push({at,anchor,tone,peak,decay:tail/peak,instrument,nearby});
  }
  const examples=attacks.filter(a=>a.instrument);
  // A simultaneous bass transient can win the full-band search. Recover
  // the high-band level separately, only when the metal source is unique.
  const byId=new Map(levels.map(m=>[m.id,m]));
  const seen=new Set<string>();
  for(const instrument of metals){
    const local=examples.filter(a=>a.instrument===instrument&&
      a.nearby.filter(n=>metals.has(n.instrument)).length===1&&
      (instrument!=='pedalHat'||a.decay<.24));
    if(local.length<5)continue;
    const logs=local.map(a=>Math.log(a.peak)).sort((a,b)=>a-b);
    const base=logs[Math.floor(logs.length/2)];
    const spread=Math.max(.28,(logs[Math.floor(logs.length*.8)]-logs[Math.floor(logs.length*.2)])*.5);
    for(const a of local){
      const note=a.nearby.find(n=>n.instrument===instrument)!;
      const id=note.sourceEventId;
      if(!id||seen.has(id)||(instrument==='pedalHat'?note.limb!==2:note.limb!==0&&note.limb!==1))continue;
      const value=Math.round(Math.max(-95,Math.min(95,75*(Math.log(a.peak)-base)/spread)));
      const previous=byId.get(id);
      if(previous){
        previous.value=value;previous.anchor=a.anchor;
      }else levels.push({id,at:note.time,anchor:a.anchor,value,instrument:instrument as Target});
      seen.add(id);
    }
  }
  let count=0;
  for(const a of attacks){
    if(count>=80)break;
    if(a.instrument||a.peak<scale*.62)continue;
    const duration=a.decay;
    const votes=examples.filter(b=>Math.abs(b.at-a.at)>.12).map(b=>({
      target:b.instrument!,distance:Math.abs(duration-b.decay)*2+
        Math.abs(Math.log(a.tone/b.tone))*.24+Math.abs(Math.log(a.peak/b.peak))*.18,
    })).filter(v=>v.distance<.38).sort((a,b)=>a.distance-b.distance).slice(0,7);
    const winner=votes.find(v=>votes.filter(b=>b.target===v.target).length>=Math.max(2,.55*votes.length));
    // Avoid treating a snare's own wires as a new hat. Only a short,
    // bright pedal close can coexist with an occupied hand here.
    const hands=a.nearby.some(h=>h.limb===0||h.limb===1);
    if(hands&&(!winner||winner.target!=='pedalHat'||duration>.16||a.tone<1))continue;
    if(!winner&&(a.tone<.65||duration<.09&&a.tone<1.3))continue;
    const target:Target=winner?.target??(duration<.09?'pedalHat':duration<.22?'hihat':
      duration>.48&&a.peak>scale*1.3?'crash':duration>.38?'openHat':'ride');
    if(target==='pedalHat'&&duration>.24)continue;
    const at=us(a.nearby[0]?.time??a.at)/1e6;
    const handsForTarget=target==='pedalHat'?[2]:target==='hihat'||target==='openHat'?[0,1]:[1,0];
    for(const hand of handsForTarget){
      if(offer({id:'extra-'+us(at),at,anchor:a.anchor,target,hand:hand as 0|1|2,
        strength:strength(Math.sqrt(a.peak/scale)),method:'metal'})){
        count++;break;
      }
    }
  }
}
