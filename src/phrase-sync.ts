import { fitVideo, mapSyncTime, MAX_SYNC_POINTS, type SyncPoint, type SyncPoints } from './two-point-sync.ts';

type Strike = {time:number; group:number};
type Sample = {time:number; groups:number[]};
type Change = {index:number; point:SyncPoint; gain:number};

// The same attack must not get extra votes because several pads sound at once.
function distinct(notes:readonly Strike[], start:number, end:number) {
  const samples:Sample[]=[];
  for (const {time,group} of notes) {
    if (time<=start) continue;
    if (time>=end) break;
    const last=samples.at(-1);
    if (last?.time!==time) samples.push({time,groups:[group]});
    else if (!last.groups.includes(group)) last.groups.push(group);
  }
  return samples;
}

type Evidence = {distance:number; peak:number; support:number};
type Read = (sample:Sample, video:number)=>Evidence;

function assess(samples:Sample[], original:SyncPoints, read:Read) {
  const before=samples.map(s=>read(s,mapSyncTime(s.time,original,'midi')));
  const p95=(errors:number[])=>errors.sort((a,b)=>a-b)[Math.floor(errors.length*.95)];
  const limit=p95(before.map(v=>v.distance));
  return (candidate:SyncPoints, opening:boolean)=>{
    const votes=new Set<number>(), errors:number[]=[];
    const halves=[0,0];
    let squared=0, support=0, misses=0, far=0;
    for (const [i,s] of samples.entries()) {
      const a=before[i], b=read(s,mapSyncTime(s.time,candidate,'midi'));
      const x=a.distance, y=b.distance;
      // A weak or missing mixed peak should not drag a well-aligned neighbour.
      if (opening && x<=35 && y>40) return;
      if (!opening) errors.push(y);
      halves[i%2]+=x-y;
      squared+=x*x-y*y;
      support+=b.support-a.support;
      misses+=Number(x>40)-Number(y>40);
      far+=Number(x>60)-Number(y>60);
      if (x-y>5 && a.peak===b.peak) votes.add(a.peak);
    }
    const gain=halves[0]+halves[1];
    if (gain<=0 || squared<=0 || support<=0 || misses<0 || far<0) return;
    // Check interleaved times separately. A switch to a neighbouring beat
    // does not count as an independent observation of a tempo bend.
    if (opening && (!misses || gain<1.5*samples.length || Math.min(...halves)<=0 || votes.size<4)) return;
    if (!opening && p95(errors)>limit) return;
    return gain+squared/100;
  };
}

// Reuse a slot only if the simpler segment also improves the recording fit.
// Between the old and new knots both maps are linear, so checking their
// union bounds the deviation everywhere, including previously removed knots.
function spareAnchors(points:SyncPoints, reference:SyncPoints, notes:readonly Strike[], end:number, read:Read) {
  const options:Change[]=[];
  for (let i=1;i<points.length-2;i++) {
    const a=points[i-1], b=points[i], c=points[i+1], d=points[i+2];
    if (a.midi<end) continue;
    const samples=distinct(notes,a.midi,d.midi);
    if (samples.length<12) continue;
    const evaluate=assess(samples,[a,b,c,d],read);
    const prior=reference.filter(p=>a.midi<=p.midi && p.midi<=d.midi);
    let best:Change|undefined;
    for (let j=0;j<=8;j++) {
      const midi=b.midi+(c.midi-b.midi)*j/8;
      const video=mapSyncTime(midi,[b,c],'midi');
      for (let ms=-16;ms<=16;ms++) {
        const point={midi,video:video+ms/1000};
        const simpler:SyncPoints=[a,point,d];
        const misses=(p:SyncPoint)=>Math.abs(mapSyncTime(p.midi,simpler,'midi')-p.video)>.016000001;
        if (misses(b) || misses(c) || prior.some(misses) ||
            Math.abs(mapSyncTime(midi,reference,'midi')-point.video)>.016000001) continue;
        const gain=evaluate(simpler,false);
        if (gain && (!best || gain>best.gain)) best={index:i,point,gain};
      }
    }
    if (best) options.push(best);
  }
  return options.sort((a,b)=>b.gain-a.gain);
}

function peakReader(peaks:Float32Array, bins:number, response:Float32Array[], padding:number, limit:number):Read {
  const reach=Math.ceil(bins*limit/1000);
  return ({groups},video)=>{
    const bin=Math.round(video*bins);
    let distance=limit, peak=-1, support=0;
    for (let i=bin-reach;i<=bin+reach;i++) {
      if (!(peaks[i]>.15)) continue;
      const error=Math.abs(i/bins-video)*1000;
      if (error<distance) { distance=error; peak=i; }
    }
    for (const group of groups) support+=Math.min(1.5,response[group][bin+padding]??0);
    return {distance,peak,support:support/groups.length};
  };
}

// For a confirmed recording, test a single small tempo bend per opening
// segment. Only the time map changes. No MIDI event or break endpoint moves.
export function refinePhrases(points:SyncPoints, reference:SyncPoints, notes:readonly Strike[],
  duration:number, peaks:Float32Array, bins:number, response:Float32Array[], padding:number) {
  if (!notes.length) return points;
  const end=Math.min(notes[0].time+45,duration/2);
  const read=peakReader(peaks,bins,response,padding,75);
  const changes:Change[]=[];
  for (let i=1;i<points.length && points[i].midi<=end;i++) {
    const a=points[i-1], b=points[i];
    if (b.midi-a.midi<2 || b.video-a.video<2) continue;
    const samples=distinct(notes,a.midi,b.midi);
    if (samples.length<12) continue;
    const evaluate=assess(samples,[a,b],read);
    let best:Change|undefined;
    for (let midi=a.midi+1;midi<=b.midi-1;midi+=.25) {
      const video=mapSyncTime(midi,[a,b],'midi');
      for (let ms=-35;ms<=35;ms+=5) {
        if (!ms) continue;
        const point={midi,video:video+ms/1000};
        const curve:SyncPoints=[a,point,b];
        if (typeof fitVideo(curve,duration)==='string') continue;
        const gain=evaluate(curve,true);
        if (gain && (!best || gain>best.gain)) best={index:i,point,gain};
      }
    }
    if (best) changes.push(best);
  }
  if (!changes.length) return points;
  const body=points.slice() as SyncPoints;
  const needed=points.length+changes.length-MAX_SYNC_POINTS;
  if (needed>0) {
    const selected:Change[]=[];
    for (const option of spareAnchors(points,reference,notes,end,read)) {
      if (selected.some(s=>Math.abs(s.index-option.index)<3)) continue;
      selected.push(option);
      if (selected.length===needed) break;
    }
    for (const c of selected.sort((a,b)=>b.index-a.index)) body.splice(c.index,2,c.point);
  }
  const chosen=changes.sort((a,b)=>b.gain-a.gain).slice(0,MAX_SYNC_POINTS-body.length);
  if (!chosen.length) return points;
  for (const c of chosen.sort((a,b)=>b.index-a.index)) body.splice(c.index,0,c.point);
  return typeof fitVideo(body,duration)==='string' ? points : body;
}

// A peak between two attacks belongs only to the closer one. Compare with
// both neighbours even if they are just outside the segment being scored.
function localScore(samples:Sample[], left:number, right:number, original:SyncPoints, read:Read, bins:number) {
  const before=samples.map(s=>read(s,mapSyncTime(s.time,original,'midi')));
  if (!before.some(x=>x.distance>40)) return;
  const centers=samples.map(s=>mapSyncTime(s.time,original,'midi')*bins);
  // Crossing a bin boundary can also change which peak is closest.
  // Recheck the peak itself on both sides of the fitted clock.
  function missesAt(times:number[],offset:number) {
    let count=0;
    for (const [i,s] of samples.entries()) {
      // A strike exactly eight 5 ms bins away is still inside the limit.
      if (read(s,(times[i]+offset)/bins).distance>40+1e-7) count++;
    }
    return count;
  }
  const early=missesAt(centers,-1), late=missesAt(centers,1);
  function owns(i:number,peak:number,at:number[],low:number,high:number) {
    return 2*peak>at[i]+(at[i-1]??low) && 2*peak<at[i]+(at[i+1]??high);
  }
  return (candidate:SyncPoints,rest:boolean)=>{
    const times=samples.map(s=>mapSyncTime(s.time,candidate,'midi')*bins);
    const halves=[0,0];
    let gain=0, squared=0, excess=0, support=0, misses=0, far=0, votes=0;
    for (const [i,s] of samples.entries()) {
      const a=before[i], b=read(s,times[i]/bins);
      if ((a.distance<=35 && b.distance>40) || (a.distance<=60 && b.distance>70) ||
          (a.distance<=100 && b.distance>100)) return;
      // Stay within one analysis bin at an unresolved strike, even at
      // the diagnostic cap where an increase would otherwise be hidden.
      if (a.distance>100 && (b.distance>a.distance || Math.abs(times[i]-centers[i])>1)) return;
      // Distant peaks stay in the diagnostic counts. Never reward chasing
      // a weak attack across the gap to a neighbouring beat.
      const x=Math.min(75,a.distance), y=Math.min(75,b.distance);
      gain+=x-y;
      squared+=x*x-y*y;
      excess+=Math.max(0,x-30)-Math.max(0,y-30);
      misses+=Number(x>40)-Number(y>40);
      far+=Number(x>60)-Number(y>60);
      if (x>=75 || y>=75 || a.peak!==b.peak ||
          !owns(i,a.peak,centers,left,right) || !owns(i,b.peak,times,left,right)) continue;
      support+=b.support-a.support;
      halves[i%2]+=x-y;
      if (x-y>3) votes++;
    }
    if (votes<4 || Math.min(...halves)<=0 || gain<=0 || squared<=0 ||
        support<=0 || misses<0 || far<0) return;
    if (rest ? misses===0 : gain<.5*samples.length) return;
    if (missesAt(times,-1)>early+1 || missesAt(times,1)>late+1) return;
    // Penalize the tail continuously so a single 40 ms crossing can't win.
    return gain+squared/100+2*excess;
  };
}

type Break = {start:number; end:number; lastStrike:number; firstReturn:number};
type Landmarks = {rests:Break[]; join:number};

function* moveBreak(a:SyncPoint,b:SyncPoint,rest:Break):Generator<[SyncPoint,SyncPoint]> {
  // The endpoints were extended to meet the editor's one-second minimum.
  // Vary the extension, keeping the measured attacks on exactly the same line.
  const move=(midi:number)=>({midi,video:mapSyncTime(midi,[a,b],'midi')});
  for (let l=-30;l<=30;l++) {
    const start=a.midi+l/200;
    if (start>rest.lastStrike) continue;
    for (let r=-30;r<=30;r++) {
      const end=b.midi+r/200;
      if (end>=rest.firstReturn && end-start>=1) yield [move(start),move(end)];
    }
  }
}

function* moveBend(a:SyncPoint,b:SyncPoint,c:SyncPoint):Generator<[SyncPoint]> {
  const before=Math.max(10,Math.min(30,Math.floor((b.midi-a.midi)*2.5)));
  const after=Math.max(10,Math.min(30,Math.floor((c.midi-b.midi)*2.5)));
  for (let j=-before;j<=after;j++) {
    const midi=b.midi+j/10;
    if (midi-a.midi<1 || c.midi-midi<1) continue;
    const video=mapSyncTime(midi,[a,b,c],'midi');
    for (let ms=-16;ms<=16;ms++) yield [{midi,video:video+ms/1000}];
  }
}

// No new slots. Compare at the union of knots, where the maximum change
// between the two piecewise linear maps must occur.
export function refineResiduals(points:SyncPoints, reference:SyncPoints, notes:readonly Strike[],
  duration:number, peaks:Float32Array, bins:number, response:Float32Array[], padding:number, landmarks?:Landmarks) {
  const read=peakReader(peaks,bins,response,padding,150);
  type Option = {index:number; replacement:SyncPoint[]; gain:number};
  const options:Option[]=[];
  const all=distinct(notes,-Infinity,Infinity);
  const edge=(i:number,fallback:number)=>all[i] ? mapSyncTime(all[i].time,points,'midi')*bins : fallback;
  for (let i=1;i<points.length-1;i++) {
    const a=points[i-1], b=points[i];
    if (b.midi===landmarks?.join || landmarks?.rests.some(r=>b.midi===r.end)) continue;
    const rest=landmarks?.rests.find(r=>r.start===b.midi);
    const width=rest ? 2 : 1;
    const c=points[i+width];
    if (!c || (rest && points[i+1].midi!==rest.end)) continue;
    const start=all.findIndex(s=>s.time>a.midi);
    if (start<0) break;
    const stop=all.findIndex(s=>s.time>=c.midi);
    const samples=all.slice(start,stop<0 ? undefined : stop);
    if (samples.length<12) continue;
    const prior=points.slice(i-1,i+width+1) as SyncPoints;
    const evaluate=localScore(samples,edge(start-1,-Infinity),edge(stop,Infinity),prior,read,bins);
    if (!evaluate) continue;
    const body=c.midi>Math.min(notes[0].time+45,duration/2);
    const check=points.slice(i,i+width);
    if (body) check.push(...reference.filter(p=>p.midi>a.midi && p.midi<c.midi));
    const candidates=rest ? moveBreak(b,points[i+1],rest) : moveBend(a,b,c);
    let best:Option|undefined;
    for (const replacement of candidates) {
      const curve:SyncPoints=[a,...replacement,c];
      if (typeof fitVideo(curve,duration)==='string') continue;
      const moved=(p:SyncPoint,ps:SyncPoints)=>Math.abs(mapSyncTime(p.midi,ps,'midi')-p.video)>.016000001;
      if (check.some(p=>moved(p,curve)) ||
          replacement.some(p=>moved(p,prior) || (body && moved(p,reference)))) continue;
      const gain=evaluate(curve,!!rest);
      if (gain!==undefined && gain>0 && (!best || gain>best.gain)) best={index:i,replacement,gain};
    }
    if (best) options.push(best);
  }
  if (!options.length) return points;
  const result=points.slice() as SyncPoints;
  // Two accepted adjustments may share a fixed endpoint, never an interval.
  for (const {index,replacement} of options.sort((a,b)=>b.gain-a.gain)) {
    const right=index+replacement.length;
    if (result[index-1]===points[index-1] && result[right]===points[right])
      result.splice(index,replacement.length,...replacement);
  }
  return typeof fitVideo(result,duration)==='string' ? points : result;
}
