import { radixTwo, recordingPeaks } from './quiet-attacks.ts';
import { ONSET_RATE } from './recording-sync.ts';

// The reference uses a 20 ms DFT without zero padding (50 Hz bins).
// Keep the original 1024-point live detector independent. Both read
// the same 48 kHz block, including four hops of context on each side.
const hop=48000/ONSET_RATE, size=4*hop, bins=280;
const hann=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(size-1)));
const cos=Float32Array.from(hann,(_,i)=>Math.cos(-2*Math.PI*i/size));
const sin=Float32Array.from(hann,(_,i)=>Math.sin(-2*Math.PI*i/size));
const {reverse,transform}=radixTwo(64);

// Mixed radix 64 x 3 x 5. Only the last pass can discard high bins.
function referenceReader(){
  const re=new Float32Array(64),im=re.slice(),a=cos.slice(),b=cos.slice(),c=cos.slice(),d=cos.slice();
  return (samples:Float32Array,start:number,previous:Float32Array)=>{
    for(let j=0;j<15;j++){
      im.fill(0);
      for(let i=0;i<64;i++)re[reverse[i]]=samples[start+i*15+j]*hann[i*15+j];
      transform(re,im);
      a.set(re,j*64);b.set(im,j*64);
    }
    for(let j=0;j<5;j++){
      for(let k=0;k<192;k++){
        const i=j*64+(k%64),t=5*k,u=(10*k)%size;
        c[j*192+k]=a[i]+a[i+320]*cos[t]-b[i+320]*sin[t]+a[i+640]*cos[u]-b[i+640]*sin[u];
        d[j*192+k]=b[i]+a[i+320]*sin[t]+b[i+320]*cos[t]+a[i+640]*sin[u]+b[i+640]*cos[u];
      }
    }
    let rise=0;
    for(let k=0;k<bins;k++){
      const p=k%192;
      let x=c[p],y=d[p];
      for(let j=1;j<5;j++){
        const t=(j*k)%size,i=j*192+p;
        x+=c[i]*cos[t]-d[i]*sin[t];y+=c[i]*sin[t]+d[i]*cos[t];
      }
      const m=Math.log1p(Math.sqrt(8*(x*x+y*y)));
      rise+=Math.max(0,m-previous[k]);previous[k]=m;
    }
    return rise;
  };
}

export function fixedFlux(block:Float32Array){
  const count=block.length/hop-8,out=new Float32Array(count);
  const read=referenceReader(),past=[new Float32Array(bins),new Float32Array(bins)];
  for(let i=0;i<count+2;i++){
    const v=read(block,i*hop,past[i%2]);
    if(i>=2)out[i-2]=v;
  }
  return out;
}

// Exclude the padded first comparison and the incomplete final frame.
export function fixedPeaks(flux:Float32Array){
  return recordingPeaks(flux.subarray(4,-1),4);
}
