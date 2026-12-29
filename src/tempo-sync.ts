import { followFills, type StrikeGroup } from './fill-sync.ts';
import { ONSET_RATE as hz, attackEnergy, attackPlanes, matchAttacks, recordingOnsets, type AttackPlanes, type Strike } from './recording-sync.ts';
import { mapSyncTime, type SyncPoints } from './two-point-sync.ts';
import { MAX_MIDI_SECONDS, PRE_ROLL } from './studio-time.ts';

const limit=8192;

// The WAV sync button and the recording review must agree on the same
// anchor set. Only a full recording provides the PCM needed for this path.
export function alignRecording(samples:Float32Array,hits:readonly Strike[],duration:number){
  const planes=attackPlanes(recordingOnsets(samples,true));
  const sync=matchAttacks(hits,planes,duration,attackEnergy(samples));
  const candidate=sync??verifiedOffset(hits,planes.peaks);
  const tempo=candidate&&refineTempo(hits,planes,candidate,duration,samples);
  return {planes,sync:tempo??sync,tempo};
}

// A nearly periodic DAW bounce can have two tied multiband paths. Allow a
// constant offset only for an almost complete, independently verifiable take.
// Compare the interior of each overlap so that silence at the edges cannot
// break a tie for an otherwise perfectly periodic groove.
export function verifiedOffset(hits:readonly Strike[],peaks:Float32Array):SyncPoints|undefined{
  const times=[...new Set(hits.map(h=>Math.round(h.time*hz)))].sort((a,b)=>a-b);
  const first=times[0],last=times.at(-1)!;
  if(times.length<48||times.length>limit||last-first<24*hz||!(first>=0&&last<=MAX_MIDI_SECONDS*hz))return;
  const rises:number[]=[];
  for(let i=0;i<peaks.length;i++)if(peaks[i]>=.16)rises.push(i);
  if(rises.length<times.length*.8||rises.length>times.length*1.25)return;
  const start=rises[0],end=rises.at(-1)!;
  const lag=start-first;
  if(Math.abs(lag)>12*hz||Math.abs(end-last-lag)>2)return;
  const expected=new Uint8Array(peaks.length);
  for(const t of times)expected.fill(1,Math.max(0,t+lag-3),t+lag+4);
  const aligned=rises.filter(i=>expected[i]);
  if(aligned.length<.95*rises.length||aligned.length<.8*times.length)return;
  const margin=Math.min(12*hz,Math.floor((last-first)/3));
  for(let shift=-margin;shift<=margin;shift++){
    if(Math.abs(shift)<.14*hz)continue;
    let unique=0,regions=0;
    for(const i of aligned){
      const j=i+shift;
      if(j<=start+3||j>=end-3||expected[j])continue;
      unique++;
      regions|=1<<Math.floor(4*(j-start)/(end-start));
      if(unique>=8&&(regions&(regions-1)))break;
    }
    if(unique<8||!(regions&(regions-1)))return;
  }
  return [{midi:first/hz,video:start/hz},{midi:last/hz,video:(last+lag)/hz}];
}

export function validTempo(points:unknown,duration:number,end=MAX_MIDI_SECONDS):points is SyncPoints {
  if(!Array.isArray(points)||points.length<2||points.length>limit)return false;
  return points.every((p,i)=>{
    if(!p||!Number.isFinite(p.midi)||!Number.isFinite(p.video)
      ||p.midi<0||p.midi>duration||p.video<0||p.video>end)return false;
    if(!i)return true;
    const dt=p.midi-points[i-1].midi,elapsed=p.video-points[i-1].video;
    return dt>=.02&&elapsed>=dt*.5&&elapsed<=dt*2;
  });
}

// The sound and export clocks always run at 1x. Hold the ready pose during
// any extra lead-in and continue at normal speed outside measured passages.
export function tempoTime(t:number,points:SyncPoints|undefined,from:'video'|'midi'){
  if(!points)return t;
  const first=points[0],last=points.at(-1)!;
  const edge=t<first[from]?first:t>last[from]?last:undefined;
  const mapped=edge?t+(edge.video-edge.midi)*(from==='midi'?1:-1):mapSyncTime(t,points,from);
  return Math.max(-PRE_ROLL,mapped);
}

export function tempoDuration(duration:number,points?:SyncPoints){
  return points?Math.min(MAX_MIDI_SECONDS,Math.max(.001,tempoTime(duration,points,'midi'))):duration;
}

export function tempoFrames<T>(points:SyncPoints|undefined,render:(t:number,reuse?:boolean)=>T,
  shutter:(center:number,sample:number)=>number){
  const score=(t:number)=>tempoTime(t,points,'video');
  return {
    renderFrame:(t:number,reuse?:boolean)=>render(score(t),reuse),
    shutterTime:(center:number,sample:number)=>{
      const a=score(center),b=score(sample);
      return shutter(a,b)===a?center:sample;
    },
  };
}

// Follow time differences between successive attacks in a band around the
// coarse, ambiguity-checked estimate. Empty rows carry the previous lag.
// A two-sided rate limit prevents a missing hit from stealing the next beat.
export function refineTempo(hits:readonly Strike[],planes:AttackPlanes,coarse:SyncPoints,duration:number,samples?:Float32Array){
  const {peaks,low,mid,high}=planes;
  const notes=[...hits].sort((a,b)=>a.time-b.time);
  const groups:StrikeGroup[]=[];
  for(const h of notes){
    const last=groups.at(-1);
    if(last&&h.time-last.t<.04)last.kit.add(h.instrument);
    else groups.push({t:h.time,bin:Math.round(h.time*hz),kit:new Set([h.instrument])});
  }
  if(groups.length<24||groups.length>limit||groups.at(-1)!.t-groups[0].t<12)return;
  const radius=2*hz,width=radius*2+1;
  const path:Int16Array[]=[],offsets:number[]=[];
  let score=new Float64Array(width);
  const evidence=[low,mid,high].map(band=>{
    const scale=band.slice().sort()[Math.floor(.99*band.length)]||1;
    return band.map(x=>Math.min(1,x/scale));
  });
  const [bass,body,treble]=evidence;
  // Trust the coarse beat much more in passages with consistent support.
  const reliable=groups.map(({t})=>{
    const j=Math.round(mapSyncTime(t,coarse,'midi')*hz);
    return j>0&&peaks.subarray(Math.max(0,j-6),j+7).some(v=>v>.35);
  });
  const response=new Float32Array(width);
  for(const [i,{t,bin,kit}] of groups.entries()){
    const center=Math.round(mapSyncTime(t,coarse,'midi')*hz)-bin;
    offsets.push(center);
    const start=bin+center-radius;
    const rest=(groups[i+1]?.t??t)-t;
    response.fill(0);
    for(let j=Math.max(0,start-5);j<Math.min(peaks.length,start+width+5);j++){
      if(peaks[j]<.16)continue;
      const colour=kit.has('kick')?bass[j]:kit.has('snare')?(body[j]+treble[j])*.5:
        [...kit].some(k=>k.startsWith('tom'))?(body[j]+bass[j])*.5:treble[j];
      let power=peaks[j]*(.45+.75*colour);
      if(rest>.6&&!peaks.subarray(j+11,j+Math.min(95,rest*hz*.62)).some(v=>v>.43)){
        power+=kit.has('snare')?14*treble[j]*(1-.85*bass[j]):1.5*power;
      }
      if(i&&t-groups[i-1].t>.6&&!peaks.subarray(Math.max(0,j-85),Math.max(0,j-10)).some(v=>v>.45))power*=5;
      if(i===0&&peaks[j]>.96&&j<3*hz)power+=4;
      for(let k=Math.max(0,j-start-5);k<=Math.min(width-1,j-start+5);k++){
        const d=start+k-j;
        response[k]=Math.max(response[k],power*Math.exp(-d*d/11));
      }
    }
    const prev=new Int16Array(width),next=new Float64Array(width);
    const gap=i?bin-groups[i-1].bin:0;
    const jump=Math.min(100,Math.floor(.34*gap));
    const stiffness=(gap>100 ? .024 : .14)/(1+gap*.09)**2;
    const nearby=reliable.slice(Math.max(0,i-12),i+13);
    const prior=nearby.filter(Boolean).length/nearby.length>.57 ? .22 : .045;
    const shift=i?center-offsets[i-1]:0;
    for(let k=0;k<width;k++){
      const same=k+shift;
      let best=-Infinity;
      for(let a=Math.max(0,same-jump);a<=Math.min(width-1,same+jump);a++){
        const value=score[a]-stiffness*(same-a)**2;
        if(value>best){best=value;prev[k]=a;}
      }
      next[k]=best+response[k]-.00013*Math.abs(k-radius)-prior*Math.min(1,Math.abs(k-radius)/28);
    }
    path.push(prev);
    score=next;
  }
  const best=Math.max(...score);
  if(!Number.isFinite(best))return;
  let index=score.indexOf(best);
  const points:SyncPoints[number][]=[];
  let supported=0;
  for(let i=groups.length-1;i>=0;i--){
    const {t:midi,bin}=groups[i];
    const lag=offsets[i]+index-radius,at=bin+lag;
    index=path[i][index];
    if(at<0||at>=peaks.length)continue;
    if(peaks.subarray(Math.max(0,at-5),at+6).some(v=>v>.25))supported++;
    // The 5 ms analysis window measures a rise just after the attack.
    points.push({midi,video:Math.max(0,midi+(lag-1)/hz)});
  }
  points.reverse();
  if(supported<.55*groups.length||!validTempo(points,duration,peaks.length/hz))return;
  if(!samples)return points;
  const fills=followFills(groups,points,planes,samples);
  return validTempo(fills,duration,peaks.length/hz)?fills:points;
}
