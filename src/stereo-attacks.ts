import { spectrumReader } from './quiet-attacks.ts';

// prepareFile decodes at 48 kHz. Keep channels separate, even when a
// phase-inverted transient disappears completely in the mono mix.
const ms=48,half=112*ms;
export function stereoWindows(channels:Float32Array[],times:number[]){
  return times.map(t=>channels.slice(0,2).map(c=>{
    const x=new Float32Array(2*half),start=Math.round(t*48000)-half;
    const lo=Math.max(0,-start),hi=Math.min(x.length,c.length-start);
    if(lo<hi)x.set(c.subarray(start+lo,start+hi),lo);
    return x;
  }));
}

// Anti-alias before decimation. The lower band is used only to predict the
// vibrating head, never to estimate the brightness of the new stroke.
const fir=Float64Array.from({length:121},(_,i)=>{
  const n=i-60;
  return (n?Math.sin(Math.PI*n/13)/(Math.PI*n):1/13)*(.5+.5*Math.cos(Math.PI*n/60));
});
function lowerBand(x:Float32Array){
  const y=new Float64Array(x.length/12);
  for(let k=5;k<y.length-5;k++){
    let v=0;
    for(let i=0;i<fir.length;i++)v+=fir[i]*x[12*k-60+i];
    y[k]=v;
  }
  // Second-order Butterworth bandpass, 49–1400 Hz at 4 kHz.
  for(const [b0,b1,b2,a1,a2] of [
    [.4755077063,.9510154125,.4755077063,.7341945688,.2766748030],
    [1,-2,1,-1.8911920666,.89702791998],
  ]){
    let p=0,q=0;
    for(let i=0;i<y.length;i++){
      const v=y[i],w=b0*v+p;
      p=b1*v-a1*w+q;q=b2*v-a2*w;y[i]=w;
    }
  }
  return y;
}

const radius=20,span=radius*2+1;
// Rolling 12-tap least-squares fit to the preceding 28 ms. Test on the
// following 6 ms outside the fit. Ridge and a noise floor bound silence.
function prediction(x:Float32Array){
  const y=lowerBand(x),start=y.length/2-4*radius;
  const out=new Float64Array(span),gram=new Float64Array(169);
  const L=new Float64Array(144),v=new Float64Array(12);
  function update(end:number,weight:number){
    for(let i=0;i<13;i++){
      const u=weight*y[end-12+i];
      for(let j=0;j<=i;j++)gram[13*i+j]+=u*y[end-12+j];
    }
  }
  for(let k=start-112;k<start;k++)update(k,1);
  for(let i=0;i<span;i++){
    const k=start+i*4;
    if(i)for(let n=k-4;n<k;n++){update(n-112,-1);update(n,1);}
    const ridge=.00025+.0004*gram[0];
    for(let r=0;r<12;r++){
      let z=gram[156+r];
      for(let c=0;c<=r;c++){
        let g=gram[r*13+c];
        for(let j=0;j<c;j++)g-=L[r*12+j]*L[c*12+j];
        if(c===r)L[r*12+c]=Math.sqrt(g+ridge);
        else{L[r*12+c]=g/L[c*12+c];z-=L[r*12+c]*v[c];}
      }
      v[r]=z/L[13*r];
    }
    for(let r=11;r>=0;r--){
      for(let c=r+1;c<12;c++)v[r]-=L[c*12+r]*v[c];
      v[r]/=L[13*r];
    }
    let past=0,next=0;
    for(let n=k-112;n<k+24;n++){
      let d=y[n];
      for(let j=0;j<12;j++)d-=y[n-12+j]*v[j];
      if(n<k)past+=d*d;else next+=d*d;
    }
    out[i]=Math.sqrt(next/24)/(.001+Math.sqrt(past/112));
  }
  return out;
}

const readers=new Map<number,ReturnType<typeof spectrumReader>>();
const long=spectrumReader(8192,42*ms);
const smoothing=Float64Array.from({length:11},(_,i)=>Math.exp(-.5*((i-5)/1.6)**2));
const sum=smoothing.reduce((a,b)=>a+b);
// Local per-band whitening keeps a loud sustained cymbal from setting the
// threshold for a quieter body attack. Sample every millisecond.
export function windowFlux(x:Float32Array,width:number,lag:number,frames:number,start=0){
  let short=readers.get(width);
  if(!short){short=spectrumReader(1024,width*ms);readers.set(width,short);}
  const bins=246;
  const mag=new Float32Array(frames*bins),mean=new Float64Array(bins);
  for(let k=0;k<frames;k++){
    const {re,im}=short(x,(k+start)*ms);
    for(let j=0;j<bins;j++){
      const m=Math.sqrt(re[j+1]**2+im[j+1]**2);
      mag[k*bins+j]=m;mean[j]+=m;
    }
  }
  for(let j=0;j<bins;j++)mean[j]=1/(.004+.32*mean[j]/frames);
  const flux=new Float64Array(frames-lag);
  for(let k=0;k<frames;k++){
    let rise=0;
    for(let j=0;j<bins;j++){
      const i=k*bins+j,w=j<9?.30/9:j<50?.40/41:.30/(bins-50);
      const m=Math.log1p(mag[i]*mean[j]);
      if(k>=lag)rise+=w*Math.max(0,m-mag[i-lag*bins]);
      mag[i]=m;
    }
    if(k>=lag)flux[k-lag]=rise;
  }
  return flux;
}

export function smoothFlux(flux:Float64Array,k:number){
  let value=0;
  for(let j=-5;j<=5;j++)value+=flux[k+j]*smoothing[j+5]/sum;
  return value;
}

function change(x:Float32Array){
  const flux=windowFlux(x,14,6,207,2);
  const out=new Float64Array(span);
  const envelope=new Float64Array(161);
  for(let i=0;i<envelope.length;i++){
    envelope[i]=smoothFlux(flux,i+20);
  }
  for(let i=0;i<span;i++){
    const k=i+100-radius;
    let floor=0;
    for(let j=-80;j<80;j++)floor+=flux[k+j];
    out[i]=envelope[k-20]/(floor/160+.035);
  }
  return {out,envelope};
}

function power(windows:Float32Array[],start:number){
  const p=new Float64Array(2048);
  const sides=[];
  for(const x of windows){
    const {re,im}=long(x,start);
    const side=new Float64Array(p.length);
    for(let j=0;j<p.length;j++){
      side[j]=re[j]**2+im[j]**2;
      p[j]+=side[j];
    }
    sides.push(side);
  }
  return {p,sides};
}
const hz=48000/8192;
function band(v:Float64Array,lo:number,hi:number){
  let e=0;
  for(let i=Math.ceil(lo/hz);i<hi/hz;i++)e+=v[i];
  return e;
}
function dominant(v:Float64Array,lo:number,hi:number){
  let best=Math.ceil(lo/hz);
  for(let i=best+1;i<hi/hz;i++)if(v[i]>v[best])best=i;
  return best*hz;
}
// Cheap necessary conditions for the additional probes. Avoid the two
// channel predictors and 1 ms spectral loop on e.g. bright cymbal tails.
export function lowOrTom(windows:Float32Array[]){
  if(windows.length!==2)return false;
  const {p}=power(windows,half);
  const total=band(p,35,11500)+1e-7;
  if(band(p,35,95)>=.65*total&&dominant(p,35,180)<=90)return true;
  const tone=dominant(p,75,310);
  return tone>95&&tone<=180&&band(p,tone-20,tone+20)>=.35*total;
}
const db=(a:number,b:number)=>10*Math.log10((a+1e-7)/(b+1e-7));
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));

// Track complex amplitude across overlapping windows at the local dominant
// partial. Extrapolate its phase drift from the pre-hit portion. A steadily
// detuned head or a change in polarity between channels is not a re-strike.
export function resonanceTrace(x:Float32Array,f:number){
  const y=lowerBand(x),width=Math.round(Math.min(16,Math.max(9,1500/f))*4);
  const re=new Float64Array(2*width),im=re.slice();
  for(let j=-width;j<width;j++){
    const a=2*Math.PI*f*j/4000,w=.5+.5*Math.cos(Math.PI*j/width);
    re[j+width]=w*Math.cos(a);im[j+width]=-w*Math.sin(a);
  }
  const amps:number[]=[],phases:number[]=[];
  for(let t=-36;t<=36;t+=4){
    let a=0,b=0;
    for(let j=0;j<re.length;j++){
      const v=y[y.length/2+t*4+j-width];
      a+=v*re[j];b+=v*im[j];
    }
    amps.push(2*Math.hypot(a,b)/width);
    phases.push(Math.atan2(b,a)-2*Math.PI*f*t/1000);
  }
  const drift=wrap(phases[8]-phases[5])/3;
  let residual=0,rise=-100,jump=0;
  for(let i=8;i<=13;i++){
    residual=Math.max(residual,Math.abs(wrap(phases[i]-phases[8]-drift*(i-8))));
    jump=Math.max(jump,Math.abs(wrap(phases[i]-phases[i-1])));
    rise=Math.max(rise,20*Math.log10((amps[i]+.0002)/(amps[i-3]+.0002)));
  }
  return {residual,rise,jump,retained:Math.min(...amps.slice(6,14))/(amps[6]+.0002)};
}

function maxAt(a:Float64Array,from=-16,to=16){
  let j=from;
  for(let i=from+1;i<=to;i++)if(a[i+radius]>a[j+radius])j=i;
  return {offset:j,value:a[j+radius]};
}
export function stereoAttack(windows:Float32Array[],tom=false){
  const sides:{offset:number;value:number}[][]=[];
  const shared=(read:(x:Float32Array)=>Float64Array)=>{
    const v=read(windows[0]);
    const peaks=[maxAt(v)];
    for(const x of windows.slice(1)){
      const other=read(x);
      peaks.push(maxAt(other));
      for(let i=0;i<span;i++)v[i]=Math.min(v[i],other[i]);
    }
    sides.push(peaks);
    return v;
  };
  const ar=shared(prediction),envelopes:Float64Array[]=[];
  const flux=shared(x=>{
    const {out,envelope}=change(x);
    envelopes.push(envelope);
    return out;
  });
  const edge=maxAt(ar),spectrum=maxAt(flux);
  // One local crest is not two strokes. Require a trough on each channel
  // towards a neighbouring crest before offering a spacing comparison.
  const crests:number[]=[];
  const k=spectrum.offset+80;
  for(let j=1;j<160;j++){
    if(Math.abs(j-k)<20||Math.abs(j-k)>78)continue;
    if(envelopes.every((v,c)=>{
      let q=j;
      if(c)for(let u=Math.max(1,j-2);u<=Math.min(159,j+2);u++)if(v[u]>v[q])q=u;
      return v[q]>v[q-1]&&v[q]>=v[q+1]&&v[q]>=v[k]*.65&&
        Math.min(...v.subarray(Math.min(q,k),Math.max(q,k)))<.64*Math.min(v[k],v[q]);
    }))crests.push(j-80);
  }
  const {p:before,sides:pre}=power(windows,half-42*ms),{p:after,sides:post}=power(windows,half);
  // Keep the weaker rise in each band. A loud channel must not be able
  // to supply the missing body of an attack to the opposite channel.
  const floor=(lo:number,hi:number)=>Math.min(...post.map((p,i)=>db(band(p,lo,hi),band(pre[i],lo,hi))));
  const commonRise={bass:floor(35,95),head:floor(90,310),body:floor(180,500),snap:floor(500,11500)};
  const total=band(after,35,11500);
  const fraction=(lo:number,hi:number)=>band(after,lo,hi)/(total+1e-7);
  const rise=(lo:number,hi:number)=>db(band(after,lo,hi),band(before,lo,hi));
  const tone=dominant(after,75,310);
  const trace=tom?windows.map(x=>resonanceTrace(x,tone)):[];
  const resonance=tom?{tone,share:fraction(tone-20,tone+20),
    phase:Math.max(...trace.map(t=>t.residual)),gain:Math.max(...trace.map(t=>t.rise)),
    jump:Math.max(...trace.map(t=>t.jump)),retained:Math.min(...trace.map(t=>t.retained))}:undefined;
  let level=0;
  for(const x of windows)for(let j=half;j<half+20*ms;j++)level+=x[j]**2;
  return {edge,spectrum,resonance,crests,sides,commonRise,level:Math.sqrt(level/(windows.length*20*ms)),
    bass:fraction(35,95),bassRise:rise(35,95),bassHz:dominant(after,35,180),
    body:fraction(180,500),bodyRise:rise(180,500),snap:rise(500,11500),
    metal:fraction(1600,11500),channels:windows.length};
}
export type Observation=ReturnType<typeof stereoAttack>;
