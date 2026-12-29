import { ANALYSIS_RATE as rate } from './recording-sync.ts';
import { nearest } from './attack-review.ts';

type Profile={level:number;frequency?:number;decay?:number};
export type Confidence={
  support:'strong'|'partial'|'unclear';
  relativeDb?:number;
  resonance?:number;
  quiet:boolean;
};

const median=(v:number[])=>v.sort((a,b)=>a-b)[Math.floor(v.length/2)];
export function rms(x:Float32Array,t:number){
  const k=Math.round(t*rate),n=.02*rate;
  let power=0;
  for(let i=k;i<k+n;i++)power+=(x[i]??0)**2;
  return Math.sqrt(power/n);
}

// Hann-windowed projection at a learned resonance. Use amplitude, not
// polarity, because a stick can meet the vibrating membrane at any phase.
const window=Float64Array.from({length:.024*rate},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(.024*rate-1)));
function amplitude(x:Float32Array,t:number,hz:number){
  const start=Math.round(t*rate),c=2*Math.cos(2*Math.PI*hz/rate);
  let a=0,b=0;
  for(let i=0;i<window.length;i++){
    const v=window[i]*(x[start+i]??0)+c*a-b;
    b=a;a=v;
  }
  return 4*Math.sqrt(Math.max(0,a*a+b*b-c*a*b))/window.length;
}

export function drumProfile(x:Float32Array,times:number[],tom:boolean):Profile|undefined{
  if(times.length<4)return;
  const level=median(times.map(t=>rms(x,t)));
  if(level<.001)return;
  if(!tom)return {level};
  const examples=times.filter((_,i)=>i%Math.ceil(times.length/64)===0);
  let frequency=0,best=0;
  for(let hz=70;hz<=350;hz+=5){
    const score=median(examples.map(t=>amplitude(x,t+.009,hz)));
    if(score>best){frequency=hz;best=score;}
  }
  if(best<level*.12)return {level};
  const decay=median(examples.map(t=>amplitude(x,t+.033,frequency)/(.0001+amplitude(x,t+.009,frequency))));
  return {level,frequency,decay:Math.max(.55,Math.min(1,decay))};
}

// Fit a two-pole predictor to the preceding 28 ms, measuring residual
// energy in the next 6 ms. Decimate with a four-sample box filter.
function departure(x:Float32Array,k:number){
  const a=new Float64Array(138);
  for(let j=0,i=k-456;j<a.length;j++,i+=4)
    a[j]=((x[i]??0)+(x[i+1]??0)+(x[i+2]??0)+(x[i+3]??0))*.25;
  let aa=.00001,bb=.00001,ab=0,ay=0,by=0;
  for(let i=2;i<114;i++){
    const p=a[i-1],q=a[i-2];
    aa+=p*p;bb+=q*q;ab+=p*q;ay+=p*a[i];by+=q*a[i];
  }
  const det=aa*bb-ab*ab;
  const c=(ay*bb-by*ab)/det,d=(by*aa-ay*ab)/det;
  let before=0,after=0;
  for(let i=2;i<a.length;i++){
    const error=(a[i]-c*a[i-1]-d*a[i-2])**2;
    if(i<114)before+=error;else after+=error;
  }
  return Math.sqrt(after/24)/(.001+Math.sqrt(before/112));
}

// Independently measure positive spectral change. Calibrate both scores
// on real gaps in this recording, outside either reference's match window.
function probe(x:Float32Array,t:number){
  let error=0,flux=0,first=0,second=0;
  const past=new Array<number>(42).fill(0);
  for(let offset=-22;offset<=16;offset+=2){
    const time=t+offset/1000;
    let rise=0;
    for(let j=0;j<14;j++){
      const f=90*Math.pow(1.4,j);
      const v=Math.log1p(250*amplitude(x,time-.009,f));
      const index=(offset+22)/2%3*14+j;
      if(offset>=-16)rise+=Math.max(0,v-past[index]);
      past[index]=v;
    }
    if(offset< -16)continue;
    const change=departure(x,Math.round(time*rate));
    if(change>error){error=change;first=offset;}
    if(rise>flux){flux=rise;second=offset;}
  }
  return {error,flux,aligned:Math.abs(first-second)<=8};
}

export function confidenceTest(x:Float32Array,times:number[],peaks:number[],spectrum:number[]){
  const controls=[];
  for(let i=1;i<times.length;i++){
    const gap=times[i]-times[i-1],t=times[i-1]+gap*.48;
    if(gap<.11||gap>.45||[peaks,spectrum].some(v=>Math.abs(v[nearest(v,t)]-t)<=.045))continue;
    controls.push(t);
  }
  const samples=controls.filter((_,i)=>i%Math.ceil(controls.length/320)===0).map(t=>probe(x,t));
  function threshold(key:'error'|'flux',floor:number){
    if(samples.length<16)return floor;
    return Math.max(floor,samples.map(s=>s[key]).sort((a,b)=>a-b)[Math.floor(.9*samples.length)]);
  }
  const err=threshold('error',1.25),rise=threshold('flux',1.2);
  return (t:number,profile?:Profile):Confidence=>{
    const {error,flux,aligned}=probe(x,t);
    const level=rms(x,t);
    const relativeDb=profile?20*Math.log10(Math.max(.000001,level)/profile.level):undefined;
    let resonance:number|undefined;
    if(profile?.frequency&&profile.decay){
      const prev=amplitude(x,t-.024,profile.frequency),next=amplitude(x,t,profile.frequency);
      resonance=(next-prev*profile.decay)/profile.level;
    }
    const body=error>=err,edge=flux>=rise;
    const support=body&&edge&&aligned&&level>.001&&(resonance??0)>=-.1?'strong':
      body||edge||(resonance??0)>.18?'partial':'unclear';
    return {support,relativeDb,resonance,quiet:support==='strong'&&relativeDb!==undefined&&relativeDb<=-5};
  };
}
