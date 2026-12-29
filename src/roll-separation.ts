import { smoothFlux, windowFlux } from './stereo-attacks.ts';

export type Interval={time:number;other:number};
export type Separation=Interval & {votes:number;offsets:[number,number];ratio:number;level:number};
const margin=130,ms=48;
function bounds({time,other}:Interval){
  const a=Math.round(time*1000),b=Math.round(other*1000);
  return {start:Math.min(a,b)-margin,gap:Math.abs(a-b),later:a>b};
}

export function intervalWindows(channels:Float32Array[],pairs:Interval[]){
  return pairs.map(pair=>{
    const {start,gap}=bounds(pair);
    if(!Number.isFinite(gap)||gap<24||gap>250)return [];
    return channels.slice(0,2).map(c=>{
      const x=new Float32Array((gap+margin*2)*ms),from=start*ms;
      const lo=Math.max(0,-from),hi=Math.min(x.length,c.length-from);
      if(lo<hi)x.set(c.subarray(from+lo,from+hi),lo);
      return x;
    });
  });
}

// Local whitening and the same spectral weights as stereoAttack. Measuring
// the trough between two separately located maxima rejects a single broad
// transient that just happens to enter two neighbouring search windows.
function channel(x:Float32Array,gap:number,width:number,bracketed:boolean){
  const lag=width-8,frames=x.length/ms-width+1;
  const f=windowFlux(x,width,lag,frames);
  const base=f.reduce((a,b)=>a+b,0)/f.length+.035;
  const origin=margin-(width+lag)/2;
  const curve=new Float64Array(gap+25);
  for(let i=0;i<curve.length;i++)curve[i]=smoothFlux(f,origin+i-12);
  function peak(lo:number){
    let k=lo;
    for(let j=lo+1;j<=lo+24;j++)if(curve[j]>curve[k])k=j;
    return k;
  }
  const i=peak(0),j=peak(gap),low=Math.min(curve[i],curve[j]);
  // A quieter centre stroke requires a deeper trough on *both* sides
  // and three independently reserved peaks (see tomGaps).
  if(i===0||i===24||j===gap||j===gap+24||low<1.2*base||
      low<(bracketed?.30:.40)*Math.max(curve[i],curve[j])||
      Math.min(...curve.subarray(i,j+1))>=(bracketed?.48:.64)*low)return;
  return {at:[i-12,j-gap-12],ratio:curve[i]/curve[j]};
}

export function separate(pair:Interval,windows:Float32Array[],bracketed=false):Separation|undefined{
  const {gap,later}=bounds(pair);
  if(gap<24||gap>250||windows.length!==2||windows.some(x=>x.length!==(gap+margin*2)*ms))return;
  const offsets:[number,number]=[0,0];
  let votes=0,ratio=0,energy=0;
  for(const width of [12,14,16]){
    const a=channel(windows[0],gap,width,bracketed);
    if(!a)continue;
    const b=channel(windows[1],gap,width,bracketed);
    if(!b||a.at.some((k,i)=>Math.abs(k-b.at[i])>5))continue;
    votes++;
    for(let k=0;k<2;k++)offsets[k]+=(a.at[k]+b.at[k])/2;
    ratio+=later?.5/a.ratio+.5/b.ratio:(a.ratio+b.ratio)/2;
  }
  if(votes<2)return;
  if(later)offsets.reverse();
  offsets[0]/=votes;offsets[1]/=votes;
  const start=(margin+(later?gap:0))*ms;
  for(const w of windows)for(let i=start;i<start+20*ms;i++)energy+=w[i]**2;
  return {...pair,votes,offsets,ratio:ratio/votes,level:Math.sqrt(energy/(2*20*ms))};
}
