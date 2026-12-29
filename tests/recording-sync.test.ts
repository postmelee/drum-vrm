import { describe, expect, it } from 'vitest';
import { ANALYSIS_RATE as rate, attackEnergy, attackPlanes, matchAttacks, matchRecording, recordingOnsets, type Strike } from '../src/recording-sync';
import { mapSyncTime } from '../src/two-point-sync';

function render(beats: number[], duration: number) {
  const samples=new Float32Array(rate*duration);
  for (let i=0;i<samples.length;i++) samples[i]=.04*Math.sin(2*Math.PI*250*i/rate);
  for (const time of beats) {
    const start=Math.round(time*rate);
    for(let i=0;i<1600;i++) samples[start+i]+=.7*Math.cos(2*Math.PI*92*i/rate)*Math.exp(-i/460);
  }
  return recordingOnsets(samples);
}

describe('recording sync',()=>{
  it('checks residual drift in either direction without treating a fixed detector bias as drift',()=>{
    const data=attackPlanes(new Float32Array(4*200*72));
    const hits:Strike[]=Array.from({length:174},(_,i)=>({
      time:1+i*.38+(i*i%17)*.01,instrument:'kick',
    }));
    for (const {time} of hits) {
      const j=Math.round((time+1)*200);
      data.peaks[j]=data.low[j]=1;
    }
    const base=matchAttacks(hits,data,70)!;
    const renderEdge=(offset:(t:number)=>number|undefined)=>{
      const samples=new Float32Array(72*rate);
      for (const {time} of hits) {
        const delay=offset(time);
        if (delay===undefined) continue;
        const start=Math.round((time+1+delay)*rate);
        for (let i=0;i<500;i++) samples[start+i]=.3*(i%2?1:-1)*Math.exp(-i/300);
      }
      return matchAttacks(hits,data,70,attackEnergy(samples))!;
    };
    expect(renderEdge(()=>.009)).toEqual(base);
    expect(renderEdge(t=>t<30 ? (t<15 ? -.009 : .009) : undefined)).toEqual(base);
    for (const direction of [-1,1]) {
      const points=renderEdge(t=>direction*(t<34 ? -.009 : .009));
      expect(mapSyncTime(10,points,'midi')).toBeCloseTo(11-direction*.005,6);
      expect(mapSyncTime(55,points,'midi')).toBeCloseTo(56+direction*.005,6);
      points.forEach((p,i)=>expect(Math.abs(p.video-base[i].video)).toBeLessThanOrEqual(.005001));
    }
  });
  it('refines coherent local attacks by at most one bin and ignores sparse or divided evidence',()=>{
    const data=attackPlanes(new Float32Array(4*200*72));
    const notes:Strike[]=[];
    for (let i=0;i<174;i++) {
      const time=1+i*.38+(i*i%17)*.01;
      const j=Math.round((time+1)*200);
      data.peaks[j]=data.low[j]=1;
      notes.push({time,instrument:'kick'});
      if (time<21) data.high[j-2]=.05;
      else if (time>45) data.high[j+2]=.05;
      else if (i===80) {
        data.high[j-2]=.05;
        for (let k=0;k<10;k++) notes.push({time,instrument:'kick'});
      }
    }
    const original=structuredClone(notes);
    const points=matchAttacks(notes,data,70)!;
    expect(mapSyncTime(10,points,'midi')).toBeCloseTo(10.995,6);
    expect(mapSyncTime(31,points,'midi')).toBeCloseTo(32,6);
    expect(mapSyncTime(55,points,'midi')).toBeCloseTo(56.005,6);
    expect(notes).toEqual(original);
    // Two opposing clusters, each short of the local majority.
    notes.filter(n=>n.time>45).forEach(({time},i)=>{
      const j=Math.round((time+1)*200);
      data.high[j+2]=0;
      data.high[j+(i%2 ? 2 : -4)]=.05;
    });
    const divided=matchAttacks(notes,data,70)!;
    expect(mapSyncTime(55,divided,'midi')).toBeCloseTo(56,6);
  });
  it.each([65,354])('tracks simultaneous instruments, count-in, rest and changing lag over %i seconds',duration=>{
    const hits:Strike[]=[];
    const samples=new Float32Array(rate*(duration+6));
    const actual=(t:number)=>t+3.6-.018*t+.085*Math.sin(t/3.7);
    const frequency={kick:78,snare:710,hihat:5400,tomLow:185};
    function strike(time:number,instrument:keyof typeof frequency) {
      hits.push({time,instrument});
      if (time<4) return; // Score-only count-in.
      const start=Math.round(actual(time)*rate);
      const gain=instrument==='hihat' ? .1 : .64;
      for (let i=0;i<1400;i++)
        samples[start+i]+=gain*Math.sin(i*2*Math.PI*frequency[instrument]/rate)*Math.exp(-i/305);
    }
    for (let i=0;i<16;i++) strike(i*.25,'hihat');
    for (let i=0;4+i*.25<=duration;i++) {
      if (i>102 && i<144) continue;
      const time=4+i*.25;
      strike(time,'hihat');
      if (i%4===0 || i%13===6) strike(time,'kick');
      if ((i%4===2 && i%17!==2) || i%23===9) strike(time,'snare');
      if (i%11===3) strike(time-.125,'tomLow');
    }
    const before=structuredClone(hits);
    const points=matchAttacks(hits,attackPlanes(recordingOnsets(samples,true)),duration)!;
    expect(points.length).toBeLessThanOrEqual(64);
    expect(points[0].midi).toBe(4);
    const errors=hits.filter(h=>h.time>=4).map(h=>Math.abs(mapSyncTime(h.time,points,'midi')-actual(h.time)));
    expect(Math.max(...errors)).toBeLessThan(.035);
    expect(hits).toEqual(before);
  });
  it('rejects silence, sparse evidence and competing periodic paths in multiband mode',()=>{
    const notes:Strike[]=Array.from({length:120},(_,i)=>({time:1+i*.5,instrument:'kick'}));
    const samples=new Float32Array(rate*65);
    expect(matchAttacks(notes,attackPlanes(recordingOnsets(samples,true)),65)).toBeUndefined();
    for (const note of notes) samples[note.time*rate]=1;
    const features=attackPlanes(recordingOnsets(samples,true));
    expect(matchAttacks(notes.slice(0,8),features,65)).toBeUndefined();
    expect(matchAttacks(notes,features,65)).toBeUndefined();
  });
  const hits:Strike[]=Array.from({length:160},(_,i)=>({
    time:1+i*.38+(i*i%17)*.009, instrument:i%2?'snare':'kick',
  }));
  it('finds a changing lag from local audio and does not change simultaneous MIDI notes',()=>{
    const f=(t:number)=>t+1.25+.17*Math.sin(t/9);
    const peaks=render(hits.map(h=>f(h.time)),65);
    const copy=structuredClone(hits);
    const result=matchRecording([...hits,...hits],peaks,63)!;
    expect(result.length).toBeGreaterThan(5);
    for(const t of [2,8,17,35,48,59]) {
      expect(Math.abs(mapSyncTime(t,result,'midi')-f(t))).toBeLessThan(.04);
    }
    expect(hits).toEqual(copy);
  });
  it('supports an earlier recording start relative to MIDI and a six-minute song',()=>{
    const notes:Strike[]=Array.from({length:740},(_,i)=>({time:3+i*.48+(i*i%53)*.004,instrument:'kick'}));
    const peaks=new Float32Array(360*200);
    for (const note of notes) peaks[Math.round((note.time*.99-1.7)*200)]=1;
    const result=matchRecording(notes,peaks,360)!;
    expect(result.length).toBeLessThanOrEqual(64);
    expect(mapSyncTime(310,result,'midi')).toBeCloseTo(305.2,1);
  });
  it('does not invent anchors for unrelated, silent, sparse or ambiguous recordings',()=>{
    expect(matchRecording(hits,new Float32Array(65*200),63)).toBeUndefined();
    const pulse=render(Array.from({length:120},(_,i)=>i*.5+1),65);
    expect(matchRecording(hits,pulse,63)).toBeUndefined();
    expect(matchRecording(hits.slice(0,10),pulse,63)).toBeUndefined();
    expect(matchRecording(hits.slice(0,120).map((h,i)=>({...h,time:1+i*.5})),pulse,63)).toBeUndefined();
  });
});

it('requires both low-band boundaries to resolve a second nearly tied kick curve',()=>{
  const data=attackPlanes(new Float32Array(4*200*70));
  const notes:Strike[]=[];
  for (let i=0;i<=320;i++) {
    const time=1+i*.2;
    notes.push({time,instrument:'hihat'});
    data.high[Math.round((time+2)*200)]=1;
    if (i%4===0) {
      const kick=time+(i%52===12 ? .08 : 0);
      notes.push({time:kick,instrument:'kick'});
      data.low[Math.round((kick+2)*200)]=1;
      // A drifting bass line competes for the kicks between the true edges.
      if (i<320) data.low[Math.round((kick+2.3+.06*Math.sin(i/22))*200)]=1.565;
    }
  }
  const points=matchAttacks(notes,data,67)!;
  for (const t of [1,33,65]) expect(mapSyncTime(t,points,'midi')).toBeCloseTo(t+2,2);
  for (const bin of [200,69*200]) {
    data.low[bin]=1;
    expect(matchAttacks(notes,data,67)).toBeUndefined();
    data.low[bin]=0;
  }
});

it('keeps rejecting a periodic full kit even with perfectly matching low-band edges',()=>{
  const data=attackPlanes(new Float32Array(4*200*75));
  const notes:Strike[]=[];
  for (let i=0;i<=280;i++) {
    const time=1+i/4;
    notes.push({time,instrument:'hihat'});
    data.high[(time+2)*200]=1;
    if (i%4===0) {
      notes.push({time,instrument:'kick'});
      data.low[(time+2)*200]=1;
    }
  }
  expect(matchAttacks(notes,data,72)).toBeUndefined();
});

it('confirms a repeating hat pulse only when the kick pattern resolves the bar',()=>{
  for (const period of [4,10]) {
    const data=attackPlanes(new Float32Array(4*200*75));
    const notes:Strike[]=[];
    for (let i=0;i<280;i++) {
      const time=1+i/4;
      notes.push({time,instrument:'hihat'});
      data.high[(time+2)*200]=1;
      if (i%4===0) {
        const kick=time+(i/4%period===0 ? .08 : 0);
        notes.push({time:kick,instrument:'kick'});
        data.low[Math.round((kick+2)*200)]=1;
      }
    }
    const points=matchAttacks(notes,data,72);
    if (period===4) expect(points).toBeUndefined();
    else for (const t of [3,35,66]) expect(mapSyncTime(t,points!,'midi')).toBeCloseTo(t+2,2);
  }
});

it('anchors a free-time opening to repeated breaks only when the waveform confirms the return',()=>{
  const data=attackPlanes(new Float32Array(4*200*83));
  const energy=new Float32Array(83000);
  const notes:Strike[]=[];
  const returns=[4,9,14,19];
  const lag=[.8,.8,1.35,2];
  function add(time:number,instrument:Strike['instrument'],video:number) {
    notes.push({time,instrument});
    const bin=Math.round(video*200);
    data.peaks[bin]=data.high[bin]=data.mid[bin]=1;
    if (instrument==='crash') energy.fill(.1,Math.round(video*1000),Math.round(video*1000)+240);
  }
  for (const [i,t] of returns.entries()) {
    const start=i ? returns[i-1]+.7 : 0;
    const last=t-.8;
    for (let k=0;k<=16;k++) {
      const time=start+(last-start)*k/16;
      const a=lag[Math.max(0,i-1)];
      add(time,'snare',time+a+(lag[i]-a)*k/16);
    }
    energy[Math.round((last+lag[i])*1000)]=.12;
    add(t,'crash',t+lag[i]);
    notes.push({time:t,instrument:'kick'});
  }
  energy[800]=.1;
  for(let i=0;i<170;i++){
    const time=20+i*.34+(i*i%19)*.007;
    add(time,'snare',time+2);
  }
  const copy=structuredClone(notes);
  const coarse=matchAttacks(notes,data,80)!;
  const fixed=matchAttacks(notes,data,80,energy)!;
  expect(coarse[0].video).toBeGreaterThan(1.1);
  expect(fixed[0].video).toBeCloseTo(.8,5);
  for (const [i,t] of returns.entries()) {
    expect(mapSyncTime(t,fixed,'midi')).toBeCloseTo(t+lag[i],5);
    expect(mapSyncTime(t-.8,fixed,'midi')).toBeCloseTo(t-.8+lag[i],5);
  }
  expect(fixed.at(-1)).toEqual(coarse.at(-1));
  expect(notes).toEqual(copy);
  const missing=energy.slice();
  missing.fill(0,9800,10100);
  expect(matchAttacks(notes,data,80,missing)).toEqual(coarse);
  const ambiguous=energy.slice();
  ambiguous.fill(.1,10400,10640);
  expect(matchAttacks(notes,data,80,ambiguous)).toEqual(coarse);
});
