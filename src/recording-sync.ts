import { MAX_MIDI_SECONDS } from './studio-time.ts';
import type { Hit } from './types';
import { refinePhrases, refineResiduals } from './phrase-sync.ts';
import { fitVideo, mapSyncTime, MAX_SYNC_POINTS, type SyncPoints } from './two-point-sync.ts';

export type Strike = Pick<Hit,'time'|'instrument'>;
export const ANALYSIS_RATE = 16000;
export const MAX_RECORDING_SECONDS = 420;
export const ONSET_RATE = 200;
const bins = ONSET_RATE; // Five milliseconds per bin.
const hop = ANALYSIS_RATE / bins;

// Positive changes in low, mid and high band energy. A short comparison
// window keeps a sustained guitar or a long cymbal decay from voting twice.
export function recordingOnsets(samples: Float32Array, includeBands=false) {
  const length = Math.floor(samples.length/hop);
  const energy = new Float32Array(length*3);
  let low = 0, mid = 0;
  for (let i=0;i<length;i++) {
    let a=0, b=0, c=0;
    for (let j=i*hop;j<(i+1)*hop;j++) {
      const x = samples[j];
      low += .07*(x-low);
      mid += .48*(x-mid);
      a += low*low;
      b += (mid-low)**2;
      c += (x-mid)**2;
    }
    energy[i*3]=Math.sqrt(a/hop);
    energy[i*3+1]=Math.sqrt(b/hop);
    energy[i*3+2]=Math.sqrt(c/hop);
  }
  // Optional planes contain attack strengths only, never waveform samples.
  const features = new Float32Array(length*(includeBands ? 4 : 1));
  const flux = new Float32Array(length);
  for (let i=4;i<length-1;i++) {
    for (let band=0;band<3;band++) {
      const j=i*3+band;
      const prior=Math.max(energy[j-12],energy[j-9],energy[j-6]);
      const rise=Math.max(0,energy[j]*.65+energy[j+3]*.35-prior);
      const strength=Math.log1p(rise/(.003+prior)) * Math.sqrt(rise);
      flux[i]+=strength;
      if (includeBands) features[(band+1)*length+i]=strength;
    }
  }
  const peaks = features.subarray(0,length);
  // Normalize against nearby attacks to follow quiet passages and fades.
  for (let i=4;i<length-4;i++) {
    if (!(flux[i]>.001) || flux[i]<=flux[i-1] || flux[i]<flux[i+1]) continue;
    let max=0;
    for (let j=Math.max(0,i-6);j<=Math.min(length-1,i+6);j++) max=Math.max(max,flux[j]);
    if (flux[i]<max) continue;
    for (let j=Math.max(0,i-bins);j<Math.min(length,i+bins);j++) max=Math.max(max,flux[j]);
    peaks[i]=Math.sqrt(flux[i]/max);
  }
  return features;
}

// Layout: one plane of normalized peaks and three planes of positive band flux.
// These are attacks in a mixed recording. They are not isolated drum stems.
export function attackPlanes(data:Float32Array) {
  const n=data.length/4;
  if (!Number.isInteger(n) || n<12*ONSET_RATE || n>MAX_RECORDING_SECONDS*ONSET_RATE
    || !data.every((v,i)=>Number.isFinite(v) && v>=0 && (i>=n || v<=1))) throw Error('Invalid attacks');
  return {peaks:data.subarray(0,n),low:data.subarray(n,2*n),mid:data.subarray(2*n,3*n),high:data.subarray(3*n)};
}

export type AttackPlanes = ReturnType<typeof attackPlanes>;

const radius = 1200; // ±12 s in 10 ms steps
const size = 2*radius+1;
const step = 2;
const maxStep = 9;
const weight: Record<Hit['instrument'],number> = {
  kick:3,snare:5,crash:5,tomHigh:2,tomMid:2,tomLow:2,hihat:1,openHat:1,pedalHat:1,ride:1,
};

// Follow a continuous path of offsets. Each row compares a six-second
// neighbourhood of distinct strikes against the recording. Penalize changes
// in lag so a recurring snare cannot jump to the next bar on its own.
export function matchRecording(hits: readonly Strike[], peaks: Float32Array, duration: number) {
  const accents = new Map<number,number>();
  for (const hit of hits) {
    const bin=Math.round(hit.time*bins);
    accents.set(bin,Math.max(accents.get(bin)??0,weight[hit.instrument]));
  }
  const notes=[...accents.keys()].sort((a,b)=>a-b);
  if (notes.length<24 || notes.at(-1)!-notes[0]<12*bins) return;
  const response=new Float32Array(peaks.length+4*radius+4);
  for (let i=0;i<peaks.length;i++) {
    if (!(peaks[i]>0)) continue;
    for (let j=-12;j<=12;j++) {
      const k=i+2*radius+j;
      response[k]=Math.max(response[k],peaks[i]*Math.exp(-j*j/32));
    }
  }
  const rows: Float32Array[]=[];
  const start = Math.round(notes[0]/bins);
  const end = Math.min(duration,notes.at(-1)!/bins);
  for (let t=start;t<=end+1;t+=step) {
    const scores = new Float32Array(size);
    let total=0;
    for (const n of notes) {
      const distance=Math.abs(n/bins-t);
      if (distance>3) continue;
      const w=accents.get(n)!*(1-distance/4);
      total+=w;
      for (let j=0;j<size;j++) scores[j]+=(response[n+2*j]??0)*w;
    }
    for (let j=0;j<size;j++) scores[j]/=Math.max(5,total);
    rows.push(scores);
  }
  const route=follow(rows,maxStep,.006);
  if (!route) return;
  const points: SyncPoints[number][]=[];
  const add=(r:number)=>{
    const midi=start+step*r;
    const video=Math.round(midi*100+route[r]-radius)/100;
    if (video>=0 && video<peaks.length/bins && midi<=duration)
      points.push({midi,video});
  };
  for (let r=0;r<route.length;r+=3) add(r);
  const last=route.length-1;
  if (last%3) add(last);
  if (points.length<2) return;
  const anchors=points as SyncPoints;
  if (typeof fitVideo(anchors,duration)==='string') return;
  return anchors;
}

function trace(rows:Float32Array[], limit:number, penalty:number, exclude?:Int32Array) {
  const path:Int8Array[]=[];
  let best=new Float32Array(size);
  for (const [i,row] of rows.entries()) {
    const prev=new Int8Array(size);
    const next=new Float32Array(size);
    for (let j=0;j<size;j++) {
      if (exclude && Math.abs(exclude[i]-j)<14) { next[j]=-Infinity; continue; }
      let value=best[j];
      for (let k=Math.max(0,j-limit);k<=Math.min(size-1,j+limit);k++) {
        const v=best[k]-penalty*(k-j)**2;
        if (v>value) { value=v; prev[j]=k-j; }
      }
      next[j]=value+row[j];
    }
    path.push(prev);
    best=next;
  }
  const merit=Math.max(...best);
  let index=best.indexOf(merit);
  const route=new Int32Array(rows.length);
  let score=0;
  for (let r=rows.length-1;r>=0;r--) {
    route[r]=index;
    score+=rows[r][index];
    index+=path[r][index];
  }
  return {route,merit,score};
}

function follow(rows:Float32Array[], limit:number, penalty:number, checkDrift=false,
  confirmPulse?:(route:Int32Array)=>boolean, confirmEdges?:(route:Int32Array)=>boolean) {
  const {route,merit,score}=trace(rows,limit,penalty);
  if (score<rows.length*.30) return;
  // A periodic pulse can support an equally good result a beat away.
  for (let shift=-2*radius;shift<=2*radius;shift++) {
    if (Math.abs(shift)<14) continue;
    let sum=0;
    for (let r=0;r<route.length;r++) sum+=rows[r][route[r]+shift]??0;
    if (sum>score*.94) {
      if (!confirmPulse?.(route)) return;
      break;
    }
  }
  // Short windows also permit competitors with a different tempo curve.
  if (checkDrift && trace(rows,limit,penalty,route).merit>=merit*.99 && !confirmEdges?.(route)) return;
  return route;
}

// Conserve the shape of a transient without letting a loud passage or
// the relative gain of the bass channel dictate the timing of every strike.
function smoothBand(data:Float32Array) {
  const scale=(v:Float32Array)=>{
    const sorted=v.slice().sort();
    return sorted[Math.floor(.99*v.length)] || sorted.at(-1) || 1;
  };
  const gain=4/scale(data);
  const compressed=data.map(x=>Math.log1p(x*gain));
  const smoothed=new Float32Array(data.length);
  for (let j=-9;j<=9;j++) {
    const w=Math.exp(-.5*(j/2.6)**2);
    for (let i=Math.max(0,-j);i<Math.min(data.length,data.length-j);i++)
      smoothed[i]+=w*compressed[i+j];
  }
  const normal=scale(smoothed);
  return smoothed.map(x=>x/normal);
}

// Evidence from peak, low, middle and high flux for each instrument family.
// These are mixed-recording feature weights, not estimates of individual stems.
const family:Record<Strike['instrument'],number>={
  kick:0,snare:1,tomHigh:2,tomMid:2,tomLow:2,hihat:3,pedalHat:3,openHat:3,crash:4,ride:4,
};
const weights=[
  [.10,.70,.15,.05], [.15,.10,.45,.30], [.20,.40,.30,.10],
  [.10,.03,.07,.80], [.15,.10,.20,.55],
];
function responses({peaks,low,mid,high}:AttackPlanes) {
  const bands=[peaks,low,mid,high].map(smoothBand);
  return weights.map(mix=>{
    const response=new Float32Array(peaks.length+4*radius+4);
    for (let b=0;b<4;b++) {
      const band=bands[b];
      for (let i=0;i<band.length;i++) response[i+2*radius]+=band[i]*mix[b];
    }
    return response;
  });
}

type EventBin = {time:number; bin:number; group:number};

// Energy maxima can follow the leading edge of a drum attack. Estimate
// the common delay from distinct nearby strong attacks, once per time bin.
function leadingEdge(notes:EventBin[],route:Int32Array,start:number,dt:number,data:AttackPlanes) {
  const {peaks,low,mid,high}=data;
  const flux=(i:number)=>low[i]+mid[i]+high[i];
  const errors:number[]=[];
  let previous=-1;
  for (const {time,bin} of notes) {
    if (bin===previous) continue;
    previous=bin;
    const at=bin+2*(route[Math.round((time-start)/dt)]-radius);
    if (at<10 || at>=peaks.length-5) continue;
    let peak=at;
    for (let j=at-5;j<=at+5;j++) if (peaks[j]>peaks[peak]) peak=j;
    if (peaks[peak]<.55) continue;
    let onset=peak;
    while (peak-onset<5 && flux(onset-1)>.25*flux(peak)) onset--;
    errors.push(at-onset);
  }
  if (errors.length<24) return 0;
  const median=errors.sort((a,b)=>a-b)[errors.length>>1];
  return Math.max(-2,Math.min(2,median))/bins;
}

// A mixed peak can be dominated by a delayed bass crest. With the decoded
// waveform, locate the rise in rapid sample changes independently of that peak.
export function attackEnergy(samples:Float32Array) {
  const stride=ANALYSIS_RATE/1000;
  const energy=new Float32Array(Math.floor(samples.length/stride));
  for (let i=0;i<energy.length;i++) {
    let sum=0;
    for (let j=i*stride;j<(i+1)*stride;j+=2) sum+=(samples[j+1]-samples[j])**2;
    energy[i]=sum/(2*stride);
  }
  return energy;
}

function waveformOffsets(points:SyncPoints, notes:EventBin[], energy:Float32Array) {
  const observations:{time:number; delta:number}[]=[];
  let previous=-Infinity, lastAttack=-1;
  const span=12, radiusMs=30;
  for (const {time} of notes) {
    const expected=mapSyncTime(time,points,'midi')*1000;
    const center=Math.round(expected);
    if (expected-previous<40 || center<span+radiusMs || center>energy.length-span-radiusMs) continue;
    previous=expected;
    let best=.02, attack=-1;
    for (let i=center-radiusMs;i<=center+radiusMs;i++) {
      let before=0, after=0;
      for (let j=0;j<span;j++) {
        before+=energy[i-1-j];
        after+=energy[i+j];
      }
      const rise=(after/span)**.25-(before/span)**.25;
      if (rise>best) { best=rise; attack=i; }
    }
    if (attack>=0 && attack!==lastAttack) {
      observations.push({time,delta:(attack-expected)/1000});
      lastAttack=attack;
    }
  }
  return observations;
}

function bandOffsets(points:SyncPoints, notes:EventBin[], {peaks,high}:AttackPlanes) {
  const observations:{time:number; delta:number}[]=[];
  let previous=-Infinity, lastPeak=-1;
  for (const {time} of notes) {
    const expected=mapSyncTime(time,points,'midi')*bins;
    const bin=Math.round(expected);
    if (bin<11 || bin>=peaks.length-10 || bin-previous<5) continue;
    let peak=bin;
    for (let j=bin-7;j<=bin+7;j++) if (peaks[j]>peaks[peak]) peak=j;
    if (peaks[peak]<.3 || peak===lastPeak) continue;
    let attack=peak;
    for (let j=peak-4;j<=peak+2;j++) if (high[j]>high[attack]) attack=j;
    if (high[attack]<.005 || Math.abs(attack-expected)>7) continue;
    observations.push({time,delta:(attack-expected)/bins});
    previous=bin;
    lastPeak=peak;
  }
  return observations;
}

type Offsets = {time:number;delta:number}[];
function consensus(observations:Offsets) {
  if (observations.length<8) return;
  const offsets=observations.map(o=>o.delta).sort((a,b)=>a-b);
  const median=(offsets[offsets.length>>1]+offsets[(offsets.length-1)>>1])/2;
  if (offsets.filter(x=>Math.abs(x-median)<=.015).length>=offsets.length*.6) return median;
}

function refineTiming(points:SyncPoints, notes:EventBin[], data:AttackPlanes, duration:number, energy?:Float32Array) {
  // Bound both passes together relative to the original path. A rejected
  // second pass must not discard a valid first pass.
  function adjust(base:SyncPoints, observations:Offsets, window:number) {
    const adjusted=base.map((point,i)=>{
      const shift=consensus(observations.filter(o=>Math.abs(o.time-point.midi)<window));
      if (shift===undefined) return point;
      const origin=points[i].video;
      const video=Math.max(origin-.005,Math.min(origin+.005,point.video+shift));
      return video>=0 && video<data.peaks.length/bins ? {midi:point.midi,video} : point;
    }) as SyncPoints;
    return typeof fitVideo(adjusted,duration)==='string' ? base : adjusted;
  }
  const base=adjust(points,bandOffsets(points,notes,data),4);
  if (!energy) return base;
  const fine=waveformOffsets(base,notes,energy);
  if (!fine.length) return base;
  const first=fine[0].time, last=fine[fine.length-1].time;
  if (last-first<40) return base;
  const start=consensus(fine.filter(o=>o.time-first<20));
  const end=consensus(fine.filter(o=>last-o.time<20));
  // A constant detector bias is not drift. Require more than one coarse bin.
  if (start===undefined || end===undefined || Math.abs(end-start)<=1/bins) return base;
  return adjust(base,fine,8);
}

export function matchAttacks(hits:readonly Strike[], data:AttackPlanes, duration:number, energy?:Float32Array) {
  if (!Number.isFinite(duration) || duration<=0 || duration>MAX_MIDI_SECONDS) return;
  const ordered=hits.map(({time,instrument})=>({time,bin:Math.round(time*bins),group:family[instrument]}))
    .sort((a,b)=>a.time-b.time);
  if (!ordered.length || ordered[0].time<0 || ordered.at(-1)!.time>duration) return;
  // A hat-only count-in often has no counterpart in the recording. Keep
  // those MIDI hits intact but estimate the path from the full kit entrance.
  const entrance=ordered.findIndex(note=>note.group!==3);
  const notes=entrance>0 ? ordered.slice(entrance) : ordered;
  const start=notes[0].time, span=notes.at(-1)!.time-start;
  if (span<12 || new Set(notes.map(note=>note.bin)).size<24)
    return matchRecording(hits,data.peaks,duration);
  const steps=Math.ceil(span), dt=span/steps;
  const response=responses(data);
  function evidenceRows(notes:EventBin[]) {
    const rows:Float32Array[]=[];
    let left=0;
    for (let r=0;r<=steps;r++) {
      const t=start+r*dt;
      const row=new Float32Array(size);
      let total=0;
      while (left<notes.length && notes[left].time<=t-1.65) left++;
      for (let i=left;i<notes.length && notes[i].time<t+1.65;i++) {
        const {time,bin,group}=notes[i];
        const w=1-Math.abs(time-t)/1.65;
        const evidence=response[group];
        total+=w;
        for (let j=0;j<size;j++) row[j]+=w*(evidence[bin+2*j]??0);
      }
      if (total>0) for (let j=0;j<size;j++) row[j]/=total;
      rows.push(row);
    }
    return rows;
  }
  // A repeating backbeat can also leave two nearly tied accent paths.
  // Let the boundaries resolve only that secondary check. The full path
  // must still independently pass the competing-curve test.
  function kickEdges(path:Int32Array) {
    const first=notes[0].bin, last=notes[notes.length-1].bin;
    if (!notes.some(n=>n.bin===first && n.group===0) ||
        !notes.some(n=>n.bin===last && n.group===0)) return false;
    const {low}=data;
    let peak=0;
    for (const value of low) peak=Math.max(peak,value);
    if (peak<.01) return false;
    const onset=low.findIndex(v=>v>=peak*.25);
    let ending=low.length-1;
    while (low[ending]<peak*.25) ending--;
    return Math.abs(onset-first-2*(path[0]-radius))<=10 &&
      Math.abs(ending-last-2*(path[path.length-1]-radius))<=10;
  }
  const route=follow(evidenceRows(notes),10,.003,true,full=>{
    const accents=notes.filter(n=>n.group!==3);
    if (accents.length===notes.length || new Set(accents.map(n=>n.bin)).size<24 ||
        accents.at(-1)!.time-accents[0].time<12) return false;
    const check=follow(evidenceRows(accents),10,.003,true,undefined,
      candidate=>kickEdges(full) && kickEdges(candidate));
    if (!check) return false;
    let agree=0;
    for (let i=0;i<full.length;i++) if (Math.abs(full[i]-check[i])<=5) agree++;
    return agree>=full.length*.95;
  });
  if (!route) return;
  const lead=leadingEdge(notes,route,start,dt,data);
  const path:SyncPoints[number][]=[];
  for (let i=0;i<=steps;i++) {
    const midi=start+dt*i;
    const video=midi+(route[i]-radius)/100-lead;
    if (video>=0 && video<data.peaks.length/bins && midi<=duration) path.push({midi,video});
  }
  // Reserve room for the final usable point. A one-row remainder is
  // shorter than the editor's one-second minimum when dt is fractional.
  const prefix=entrance>0 && path[0]?.midi===start
    ? introPoints(ordered.slice(0,entrance),start,path[0].video-start,data) : [];
  const points=path.filter((_,i)=>i===path.length-1 || (i%4===0 && i<path.length-2));
  if (points.length<2) return;
  const anchors=[...prefix,...points] as SyncPoints;
  trimAnchors(anchors);
  if (typeof fitVideo(anchors,duration)==='string') return;
  const fitted=refineTiming(anchors,notes,data,duration,energy);
  if (!energy || entrance!==0) return fitted;
  const evidence=openingEnergy(Math.min(start+45,duration/2),data,energy);
  if (!evidence || evidence.start<0) return fitted;
  const aligned=alignOpening(fitted,notes,data,duration,evidence,response);
  const opening=aligned?.points??fitted;
  // A large mismatch may mean an entirely different repeat. Small tempo
  // changes cannot resolve it if the break detector rejected the entrance.
  if (Math.abs(opening[0].video-evidence.start)>.3) return fitted;
  const phrases=refinePhrases(opening,fitted,notes,duration,data.peaks,bins,response,2*radius);
  return refineResiduals(phrases,fitted,notes,duration,data.peaks,bins,response,2*radius,aligned);
}

function trimAnchors(anchors:SyncPoints,firstRemovable=1) {
  // Spend the project’s anchor budget on bends instead of straight runs.
  while (anchors.length>MAX_SYNC_POINTS && firstRemovable<anchors.length-1) {
    let remove=firstRemovable, least=Infinity;
    for (let i=firstRemovable;i<anchors.length-1;i++) {
      const a=anchors[i-1], b=anchors[i], c=anchors[i+1];
      const err=Math.abs(b.video-a.video-(c.video-a.video)*(b.midi-a.midi)/(c.midi-a.midi));
      if (err<least) { remove=i; least=err; }
    }
    anchors.splice(remove,1);
  }
}

function openingEnergy(end:number, data:AttackPlanes, energy:Float32Array) {
  // Bound work to the opening. Each block holds 10 ms of treble energy.
  const length=Math.min(Math.floor(energy.length/10),Math.ceil((end+12)*100));
  const level=new Float32Array(length);
  let peak=0;
  for (let i=0;i<length;i++) {
    for (let j=0;j<10;j++) level[i]=Math.max(level[i],energy[i*10+j]);
    peak=Math.max(peak,level[i]);
  }
  if (!(peak>0)) return;
  const start=energy.subarray(0,length*10).findIndex(x=>x>peak*.025)/1000;
  function loudest(a:number,b:number) {
    let v=0;
    for (let i=a;i<b;i++) v=Math.max(v,level[i]);
    return v;
  }
  const returns:number[]=[];
  const flux=(k:number)=>data.high[k]+.2*(data.low[k]+data.mid[k]);
  for (let i=16;i<length-40;i++) {
    const quiet=loudest(i-16,i-2);
    const sustained=Math.min(loudest(i,i+10),loudest(i+15,i+30));
    if (sustained<peak*.025 || sustained<45*quiet) continue;
    // Look through a gradual rise for the actual accent.
    const floor=loudest(i,i+40)*.25;
    let j=i;
    while (level[j]<floor) j++;
    // Cymbal energy can crest after the strike. Prefer a treble rise
    // accompanied by the rest of the kit over the loudest crest.
    let attack=2*j;
    for (let k=Math.max(2*i,2*j-32);k<=Math.min(2*j+24,data.high.length-1);k++)
      if (flux(k)>flux(attack)) attack=k;
    if (data.high[attack]>0) returns.push(attack/bins);
    i=j+40;
  }

  return {start,returns,loudest,peak};
}

// A smooth full-track path can follow a later repeat through a free-time
// drum introduction. Check isolated cymbals between dense phrases against
// sustained returns from quiet. Keep the join on the main tempo path.
function alignOpening(points:SyncPoints, notes:EventBin[], data:AttackPlanes, duration:number,
  evidence:NonNullable<ReturnType<typeof openingEnergy>>, response:Float32Array[]) {
  const first=notes[0].time;
  const end=Math.min(first+45,duration/2);
  const times=[...new Set(notes.filter(n=>n.time<=end).map(n=>n.time))];
  const cymbals=new Set(notes.filter(n=>n.group===4).map(n=>n.time));
  const breaks:number[]=[];
  let prior=0;
  for (let i=1;i<times.length-1;i++) {
    if (!cymbals.has(times[i]) || times[i]-times[i-1]<.55 || times[i+1]-times[i]<.45) continue;
    if (i-prior<8 || times[i]-times[prior]>12) break;
    breaks.push(i);
    prior=i;
  }
  if (breaks.length<3 || points[0].midi!==first) return;

  const {start,returns,loudest,peak}=evidence;
  const advance=points[0].video-start;
  if (start<0 || advance<.3 || advance>3 || Math.abs(start-first)>12) return;

  const pairs=[];
  let displaced=0;
  let last=first, lag=start-first;
  for (const i of breaks) {
    const t=times[i], gap=t-times[i-1];
    const candidates=returns.filter(v=>Math.abs(v-t-lag)<.16*(t-last) && Math.abs(v-t)<=12);
    if (candidates.length!==1) return;
    const video=candidates[0];
    // Match the short strike before the rest independently of the
    // sustained sound that follows it. Do not use a nearby roll twice.
    const from=Math.round((video-1.35*gap)*bins), to=Math.round((video-.65*gap)*bins);
    let accent=-1;
    for (let j=Math.max(2,from);j<to;j++) {
      if (data.high[j]>(accent<0 ? 0 : data.high[accent]) &&
          loudest(Math.floor(j/2)-1,Math.ceil(j/2)+6)>=peak*.025) accent=j;
    }
    if (accent/bins<=last+lag) return;
    const before=accent/bins-times[i-1], after=video-t;
    if (Math.abs(before-lag)>.22*(t-last)) return;
    pairs.push({center:t-gap/2,gap,before,after});
    if (mapSyncTime(t,points,'midi')-video>.3) displaced++;
    lag=after;
    last=t;
  }
  if (displaced<2 || Math.abs(last+lag-mapSyncTime(last,points,'midi'))>.18) return;

  // Expand both ends of each rest along the same line to satisfy
  // one-second spacing without moving the two measured strikes.
  const opening=[{midi:first,video:start}];
  for (const {center,gap,before,after} of pairs) {
    const ratio=1+(after-before)/gap;
    const half=Math.max(gap,1.01,1.01/ratio)/2;
    const video=center+(before+after)/2;
    opening.push({midi:center-half,video:video-half*ratio},{midi:center+half,video:video+half*ratio});
  }
  const join=opening.at(-1)!;
  const tail=points.filter(p=>p.midi>=join.midi+1 && p.video>=join.video+1);
  if (tail.length<2) return;
  const result=[...opening,...tail] as SyncPoints;
  trimAnchors(result,opening.length+1);
  if (typeof fitVideo(result,duration)==='string') return;
  // A nearly straight section can spare an anchor. Never trade a later
  // tempo change for the opening. Check even the removed knots.
  if (tail.some(p=>Math.abs(mapSyncTime(p.midi,result,'midi')-p.video)>.016)) return;
  // Independent check across the whole phrase, including strikes that
  // were not landmarks. A stray pickup must not replace a stronger fit.
  function support(curve:SyncPoints) {
    let total=0;
    for (const note of notes) {
      if (note.time>last) break;
      const bin=Math.round(mapSyncTime(note.time,curve,'midi')*bins);
      total+=response[note.group][bin+2*radius]??0;
    }
    return total;
  }
  if (support(result)<=support(points)) return;
  const rests=pairs.map(({center,gap},i)=>({
    start:opening[2*i+1].midi,end:opening[2*i+2].midi,lastStrike:center-gap/2,firstReturn:center+gap/2,
  }));
  return {points:result,rests,join:tail[0].midi};
}

// Regular hat clicks before the entrance may be a count-in. For a played
// intro with changing subdivisions, look for isolated attacks close to the
// entrance lag. Never let a noisy intro change the full-kit path.
function introPoints(hats:EventBin[], start:number, lag:number, {peaks,high}:AttackPlanes) {
  const points:SyncPoints[number][]=[];
  if (hats.length<4) return points;
  const interval=hats[1].time-hats[0].time;
  if (hats.every((h,i)=>!i || Math.abs(h.time-hats[i-1].time-interval)<.02)) return points;
  const intro=high.slice(0,Math.max(0,Math.round((start+lag)*bins)-5)).sort();
  const scale=intro[Math.floor(intro.length*.99)] || intro.at(-1) || 1;
  let next=0;
  for (const {time:midi} of hats) {
    if (start-midi<2 || midi<next) continue;
    next=midi+3.5;
    const expected=Math.round((midi+lag)*bins);
    const previous=points.at(-1);
    const prior=previous ? previous.video-previous.midi : lag;
    let best=0, strength=0, second=0;
    for (let i=expected-32;i<=expected+32;i++) {
      if (!(peaks[i]>.3)) continue;
      let treble=0;
      for (let j=i-2;j<=i+3;j++) treble=Math.max(treble,high[j]??0);
      // Prefer continuous spacing when the treble and mixed peaks disagree.
      const value=peaks[i]+Math.min(1,treble/scale)-1.5*Math.abs(i/bins-midi-prior);
      if (value>strength) { second=strength; best=i; strength=value; }
      else second=Math.max(second,value);
    }
    if (strength>.60 && second<.94*strength) points.push({midi,video:best/bins});
  }
  return points;
}
