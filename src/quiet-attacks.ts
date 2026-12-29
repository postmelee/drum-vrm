import { ANALYSIS_RATE, ONSET_RATE } from './recording-sync.ts';

// The buffers are reused. Consume a spectrum before reading the next frame.
export function radixTwo(size:number){
  const reverse=Uint16Array.from({length:size},(_,i)=>{
    let j=0;
    for(let k=1;k<size;k*=2){j=2*j+(i&1);i>>=1;}
    return j;
  });
  const cosine=Float32Array.from({length:size/2},(_,i)=>Math.cos(-2*Math.PI*i/size));
  const sine=Float32Array.from({length:size/2},(_,i)=>Math.sin(-2*Math.PI*i/size));

  function transform(re:Float32Array,im:Float32Array){
    for(let span=1;span<size;span*=2){
      for(let start=0;start<size;start+=2*span){
        for(let j=start,k=0;j<start+span;j++,k+=size/(2*span)){
          const b=j+span;
          const x=cosine[k]*re[b]-sine[k]*im[b],y=cosine[k]*im[b]+sine[k]*re[b];
          re[b]=re[j]-x;im[b]=im[j]-y;
          re[j]+=x;im[j]+=y;
        }
      }
    }
  }

  return {reverse,transform};
}

export function spectrumReader(size:number,length:number){
  const window=Float32Array.from({length},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(length-1)));
  const {reverse,transform}=radixTwo(size);
  const re=new Float32Array(size),im=re.slice();
  const frame={re,im};
  return (samples:Float32Array,start:number)=>{
    re.fill(0);im.fill(0);
    for(let j=0;j<window.length;j++)re[reverse[j]]=samples[start+j]*window[j];
    transform(re,im);
    return frame;
  };
}

// A sustained, loud drum can hide a second stroke in the broadband
// envelope. Compare positive changes in log magnitude across FFT bins.
function makeAnalyzer(size:number,hop:number,lag:number,threshold:number,gain=100,bins=size/2+1){
  const read=spectrumReader(size,4*hop);
  return (samples:Float32Array)=>{
    const history=Array.from({length:lag},()=>new Float32Array(size/2+1));
    const n=Math.floor(samples.length/hop);
    const flux=new Float32Array(n),sum=new Float64Array(n+1);
    for(let k=4;k<n;k++){
      const {re,im}=read(samples,(k-4)*hop);
      const prior=history[k%lag];
      let rise=0;
      for(let j=0;j<bins;j++){
        const v=Math.log1p(gain*Math.sqrt(re[j]*re[j]+im[j]*im[j]));
        rise+=Math.max(0,v-prior[j]);prior[j]=v;
      }
      if(k>=4+lag)flux[k-2]=rise;  // centre of the current 20 ms window
    }
    if(!threshold)return flux;
    for(let k=0;k<n;k++)sum[k+1]=sum[k]+flux[k];
    const peaks=new Float32Array(n);
    const candidates:number[]=[];
    for(let k=2+lag;k<n-2;k++){
      if(flux[k]>=1&&flux[k]>flux[k-1]&&flux[k]>=flux[k+1])candidates.push(k);
    }
    const occupied=new Uint8Array(n);
    for(const k of candidates.sort((a,b)=>flux[b]-flux[a])){
      if(occupied[k])continue;
      occupied.fill(1,Math.max(0,k-8),k+9);
      const lo=Math.max(2+lag,k-40),hi=Math.min(n-2,k+41);
      const ratio=flux[k]*(hi-lo)/(sum[hi]-sum[lo]);
      if(ratio>=threshold)peaks[k]=ratio;
    }
    return peaks;
  };
}

export const spectralAttacks=makeAnalyzer(512,ANALYSIS_RATE/ONSET_RATE,2,1.25);
const fullHop=48000/ONSET_RATE;
const fullSpectrum=makeAnalyzer(1024,fullHop,1,1.2);
const half=56;

// Copy only half a second of the original decode around a proposed omission.
// There is no need to send the whole stereo take to a second worker.
export function attackWindows(channels:Float32Array[],times:number[]){
  return times.map(t=>{
    const start=(Math.round(t*ONSET_RATE)-half)*fullHop;
    const samples=new Float32Array(2*half*fullHop);
    for(const channel of channels){
      const lo=Math.max(0,-start),hi=Math.min(samples.length,channel.length-start);
      for(let i=lo;i<hi;i++)samples[i]+=channel[start+i]/channels.length;
    }
    return samples;
  });
}

export function fullBandGuards(times:number[],windows:Float32Array[],roll:Float32Array,strong?:number[]){
  const guards:number[]=[];
  for(const [i,t] of times.entries()){
    const center=Math.round(t*ONSET_RATE);
    const peaks=fullSpectrum(windows[i]);
    for(let j=-5;j<=5;j++){
      const power=peaks[half+j],k=center+j;
      if(k<0||k>=roll.length||!power||Math.abs(k/ONSET_RATE-t)>.025)continue;
      if(power>=1.4)strong?.push(k/ONSET_RATE);
      if(power>=1.4||Math.max(...roll.subarray(Math.max(0,k-5),k+6))>=.5)guards.push(k/ONSET_RATE);
    }
  }
  return guards;
}

// Independent broadband reference for the two-detector review. Each block
// owns its centre frames and reads four extra hops on either side.
const broadband=makeAnalyzer(1024,fullHop,2,0,3,299);
export const blockFrames=2400;
export function audioBlock(channels:Float32Array[],start:number,count:number){
  const samples=new Float32Array((count+8)*fullHop);
  const offset=(start-4)*fullHop;
  for(const c of channels){
    const end=Math.min(samples.length,c.length-offset);
    for(let j=Math.max(0,-offset);j<end;j++)samples[j]+=c[offset+j]/channels.length;
  }
  return samples;
}
export function blockFlux(block:Float32Array){
  return broadband(block).slice(4,-4);
}

export function recordingPeaks(flux:Float32Array,offset=0){
  const n=flux.length,level=new Float32Array(n),sum=new Float64Array(n+1);
  const kernel=Array.from({length:9},(_,i)=>Math.exp(-.5*((i-4)/.9)**2));
  const norm=kernel.reduce((a,b)=>a+b);
  for(let i=0;i<n;i++){
    let v=0;
    for(let j=-4;j<=4;j++)v+=(flux[i+j]??0)*kernel[j+4];
    level[i]=v/norm;sum[i+1]=sum[i]+level[i];
  }
  const scale=level.slice().sort()[Math.floor(n*.99)];
  if(!scale)return [];
  const candidates:number[]=[];
  for(let i=1;i<n-1;i++){
    const lo=Math.max(0,i-30),hi=Math.min(n,i+30);
    if(level[i]>level[i-1]&&level[i]>=level[i+1]&&
      level[i]*(hi-lo)>=1.25*(sum[hi]-sum[lo]))candidates.push(i);
  }
  const used=new Uint8Array(n),peaks:number[]=[];
  for(const i of candidates.sort((a,b)=>level[b]-level[a])){
    if(used[i])continue;
    used.fill(1,Math.max(0,i-8),i+9);
    const valley=(step:number)=>{
      for(let j=i+step;j>=0&&j<n&&level[j]<=level[i];j+=step)
        if(level[j]<=level[i]-.09*scale)return true;
      return false;
    };
    if(valley(-1)&&valley(1))peaks.push((i+offset)/ONSET_RATE);
  }
  return peaks.sort((a,b)=>a-b);
}
