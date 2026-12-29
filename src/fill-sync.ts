import { ANALYSIS_RATE, ONSET_RATE as hz, type AttackPlanes, type Strike } from './recording-sync.ts';
import type { SyncPoints } from './two-point-sync.ts';

export type StrikeGroup={t:number;bin:number;kit:Set<Strike['instrument']>};

// In a roll the previous hit can still be ringing. Compare adjacent short
// windows in separate bands, so a soft attack can rise above the decay.
export function rollAttacks(samples:Float32Array){
  const hop=ANALYSIS_RATE/hz,n=Math.floor(samples.length/hop);
  const flux=new Float32Array(n);
  const bands=[.036,.088,.19,.38,.63,.88,1];
  const filter=new Float64Array(bands.length);
  const power=new Float64Array(bands.length);
  const last=new Float64Array(bands.length);
  const prior=new Float64Array(bands.length);
  for(let i=0;i<n;i++){
    power.fill(0);
    for(let j=i*hop;j<(i+1)*hop;j++){
      const x=samples[j];
      let lower=0;
      for(let b=0;b<bands.length;b++){
        filter[b]+=bands[b]*(x-filter[b]);
        power[b]+=(filter[b]-lower)**2;
        lower=filter[b];
      }
    }
    for(let b=0;b<bands.length;b++){
      const level=Math.log1p(140*Math.sqrt(power[b]/hop));
      if(i>1)flux[i]+=Math.max(0,level-.35*last[b]-.65*prior[b]);
      prior[b]=last[b];last[b]=level;
    }
  }
  const peaks=new Float32Array(n);
  const gain=flux.slice().sort()[Math.floor(.985*n)]||1;
  for(let i=2;i<n-2;i++){
    const v=flux[i]+.5*(flux[i+1]+flux[i-1]);
    if(v<gain*.18)continue;
    let floor=0,maximum=true;
    for(let j=Math.max(1,i-9);j<=Math.min(n-2,i+9);j++){
      const w=flux[j]+.5*(flux[j+1]+flux[j-1]);
      floor+=w/19;
      if(w>v||(w===v&&j<i)){maximum=false;break;}
    }
    if(maximum&&v>floor*1.7)peaks[i]=Math.min(1,Math.sqrt((v-floor)/gain));
  }
  return peaks;
}

// A chain of stick rolls can enter and leave rubato several times. Include
// the pickup, release and nearby breaks without re-timing the steady groove.
function fillRanges(groups:StrikeGroup[]){
  const ranges:{start:number;end:number}[]=[];
  const drums=groups.map(g=>{
    const hands=[...g.kit].filter(k=>k!=='kick'&&k!=='pedalHat');
    return hands.length>0&&hands.every(k=>k==='snare'||k.startsWith('tom'));
  });
  for(let i=0;i+15<groups.length;i++){
    if(groups[i+15].t-groups[i].t>2.4||drums.slice(i,i+16).filter(Boolean).length<13)continue;
    let start=i,end=i+15;
    while(start>0&&groups[i].t-groups[start-1].t<1.4)start--;
    while(end+1<groups.length&&groups[end+1].t-groups[i+15].t<2.4)end++;
    const last=ranges.at(-1);
    if(last&&start<=last.end+1)last.end=end;
    else ranges.push({start,end});
  }
  return ranges;
}

// Count distinct attacks. A second score note cannot claim the same
// transient. A weak or ambiguous replacement leaves the first pass intact.
function support(attacks:Float32Array,points:SyncPoints,start:number,end:number){
  let hits=0,last=-1;
  for(let i=start;i<=end;i++){
    const j=Math.round(points[i].video*hz);
    for(let k=Math.max(0,last+1,j-5);k<=j+5;k++){
      if(attacks[k]>.55){last=k;hits++;break;}
    }
  }
  return hits;
}

export function followFills(groups:StrikeGroup[],points:SyncPoints,planes:AttackPlanes,samples:Float32Array){
  if(groups.length!==points.length)return points;
  const ranges=fillRanges(groups);
  if(!ranges.length)return points;
  const attacks=rollAttacks(samples);
  // Penalize walking across a loud attack when the score calls for
  // silence. Ignore the ringing edges of the two boundary strikes.
  const count=new Uint32Array(attacks.length+1);
  for(let i=0;i<attacks.length;i++)count[i+1]=count[i]+Number(attacks[i]>.88);
  const adjusted=points.slice() as SyncPoints;
  const candidate=points.slice() as SyncPoints;
  const {peaks,high,low}=planes;
  const radius=3*hz,width=radius*2+1;
  for(const {start,end} of ranges){
    // Hold the entrance and any exit into the next steady passage.
    let score=new Float64Array(width).fill(-Infinity);
    score[radius]=0;
    const route:Int16Array[]=[];
    const lag=(i:number)=>Math.round((points[i].video-groups[i].t)*hz);
    for(let i=start+1;i<=end;i++){
      const {t,bin,kit}=groups[i],center=lag(i);
      const anchor=i===end&&i+1<groups.length;
      const next=new Float64Array(width),back=new Int16Array(width);
      const response=new Float32Array(width);
      const base=bin+center-radius;
      const gap=t-groups[i-1].t;
      const rest=groups[i+1]?groups[i+1].t-t:0;
      // Bright snare releases and attacks after quiet passages help
      // distinguish successive fills with nearly identical subdivisions.
      for(let j=Math.max(0,base);j<Math.min(base+width,attacks.length);j++){
        if(attacks[j]<.45)continue;
        let peak=0,bright=0;
        for(let a=Math.max(0,j-2);a<=Math.min(peaks.length-1,j+3);a++){
          peak=Math.max(peak,peaks[a]);
          bright=Math.max(bright,high[a]/(.25+low[a]));
        }
        let power=attacks[j]**2+.25*peak;
        if((rest>.6||i===groups.length-1)&&kit.has('snare')){
          const tail=attacks.subarray(j+12,j+122);
          if(!tail.some(v=>v>.88))power+=6*Math.min(2,bright);
        }
        if(gap>.5&&!attacks.subarray(Math.max(0,j-95),Math.max(0,j-10)).some(v=>v>.88))power+=(gap>.6?1:.35)*(4*attacks[j]+2*peak);
        for(let k=Math.max(0,j-base-4);k<=Math.min(width-1,j-base+4);k++){
          const d=base+k-j;
          response[k]=Math.max(response[k],power*Math.exp(-d*d/8));
        }
      }
      const delta=center-lag(i-1);
      const previousBase=groups[i-1].bin+lag(i-1)-radius;
      const span=gap*hz;
      // Allow more drift than the coarse pass, still confining each
      // interval to 57.5–148% of its original length before smoothing.
      const faster=Math.floor(.425*span),slower=Math.floor(.48*span);
      const stiffness=span>120 ? .00018 : .066/(1+span*.09)**2;
      for(let k=0;k<width;k++){
        if((anchor&&k!==radius)||base+k<0||base+k>=attacks.length){
          next[k]=-Infinity;
          continue;
        }
        const same=k+delta;
        let best=-Infinity;
        const lo=Math.max(0,same-slower,-previousBase);
        const hi=Math.min(width-1,same+faster,attacks.length-previousBase-1);
        for(let a=lo;a<=hi;a++){
          const skipped=gap>.6
            ? Math.max(0,count[base+k-11]-count[previousBase+a+12]) : 0;
          const v=score[a]-stiffness*(same-a)**2-Math.min(3,skipped)*3;
          if(v>best){best=v;back[k]=a;}
        }
        const distance=Math.abs(k-radius);
        next[k]=best+response[k]-.00008*distance-.04*Math.min(1,distance/30);
      }
      score=next;route.push(back);
    }
    const best=Math.max(...score);
    if(!Number.isFinite(best))continue;
    let k=score.indexOf(best);
    for(let i=end;i>start;i--){
      const midi=groups[i].t;
      candidate[i]=k===radius?points[i]:{midi,video:midi+(lag(i)+k-radius)/hz};
      k=route[i-start-1][k];
    }
    // Ease adjacent short intervals together without smoothing through
    // a rest or moving a boundary shared with the surrounding performance.
    let previous=points[start];
    for(let i=start+1;i<end;i++){
      const current=candidate[i],next=candidate[i+1];
      const dt=current.midi-previous.midi;
      if(dt<.2&&next.midi-current.midi<.2){
        const target=previous.video+(next.video-previous.video)*dt/(next.midi-previous.midi);
        candidate[i]={midi:current.midi,video:current.video+.35*(target-current.video)};
      }
      previous=current;
    }
    const matches=support(attacks,candidate,start,end);
    if(matches<.55*(end-start+1)||matches<support(attacks,points,start,end)+2)continue;
    for(let i=start;i<=end;i++)adjusted[i]=candidate[i];
  }
  return pinFillAccents(groups,adjusted,planes,ranges);
}

// The roll envelope can lock onto the stroke just before a full-kit accent.
// Prefer a distinct bass attack on a simultaneous kick and crash. Compare
// local one-to-one support before committing either boundary change.
export function pinFillAccents(groups:StrikeGroup[],points:SyncPoints,planes:AttackPlanes,
    ranges:{start:number;end:number}[]){
  const result=points.slice() as SyncPoints;
  const {peaks,low}=planes;
  for(const {start,end} of ranges)for(let i=start+1;i<end;i++){
    const {kit}=groups[i];
    if(!kit.has('crash')||!kit.has('kick'))continue;
    const prev=result[i-1],next=result[i+1],p=result[i];
    const center=Math.round(p.video*hz);
    const energy=(j:number)=>peaks[j]*low[j];
    let best=center,current=0;
    for(let j=Math.max(0,center-12);j<=Math.min(peaks.length-1,center+12);j++){
      if(Math.abs(j-center)<=5)current=Math.max(current,energy(j));
      if(peaks[j]>=.4&&energy(j)>energy(best))best=j;
    }
    const video=best/hz;
    if(energy(best)<.04||energy(best)<=current*1.5||video-prev.video<.1||next.video-video<.1)continue;
    const left=(video-prev.video)/(p.midi-prev.midi),right=(next.video-video)/(next.midi-p.midi);
    if(Math.min(left,right)<.575||Math.max(left,right)>1.48)continue;
    const before=support(peaks,result,i-1,i+1);
    result[i]={midi:p.midi,video};
    if(support(peaks,result,i-1,i+1)<before)result[i]=p;
  }
  return result;
}
