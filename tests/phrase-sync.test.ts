import { describe, expect, it } from 'vitest';
import { refinePhrases, refineResiduals } from '../src/phrase-sync';
import { fitVideo, mapSyncTime, type SyncPoints } from '../src/two-point-sync';

const base:SyncPoints=[{midi:0,video:1},{midi:6,video:7},{midi:60,video:61}];

// Generated transients only. A symmetric timing bend has fixed endpoints.
function trial(delta:(t:number,i:number)=>number, options:{points?:SyncPoints; copies?:number;
  count?:number; body?:boolean; silent?:boolean}={}) {
  const peaks=new Float32Array(200*140);
  const notes:{time:number;group:number}[]=[];
  function add(time:number,video:number) {
    peaks[Math.round(video*200)]=1;
    for (let j=0;j<(options.copies??1);j++) notes.push({time,group:0});
  }
  for (let i=0;i<(options.count??23);i++) {
    const t=(i+1)/4;
    add(t,1+t+delta(t,i));
  }
  if (options.body) {
    for (let i=1;i<24;i++) {
      const t=60+i/4;
      add(t,t+1+.01*Math.min(t-60,66-t)/3);
    }
  }
  const points=options.points??base;
  const before=structuredClone({points,notes});
  const output=refinePhrases(points,points,notes,135,peaks,200,
    [options.silent?new Float32Array(peaks.length):peaks],0);
  expect({points,notes}).toEqual(before);
  return output;
}

const bend=(t:number)=>.05*Math.min(t,6-t)/3;

describe('opening tempo refinement',()=>{
  it.each([-1,1])('corrects only the interior with a bounded change in direction %i',direction=>{
    const shift=(t:number)=>direction*bend(t);
    const curve=trial(shift);
    expect(curve).toHaveLength(4);
    expect(curve).toContainEqual(base[0]);
    expect(curve.slice(-2)).toEqual(base.slice(-2));
    expect(trial(shift,{copies:4})).toEqual(curve);
    const at=mapSyncTime(3,curve,'midi');
    expect((at-4)*direction).toBeGreaterThan(.015);
    expect(Math.abs(at-4)).toBeLessThanOrEqual(.035001);
    expect(mapSyncTime(at,curve,'video')).toBeCloseTo(3,8);
  });

  it('does not turn one outlier, conflicting subdivisions or missing band evidence into a bend',()=>{
    expect(trial((_,i)=>i===9?.05:0)).toEqual(base);
    expect(trial((t,i)=>bend(t)*(i%2?1:-1))).toEqual(base);
    expect(trial(bend,{silent:true})).toEqual(base);
    expect(trial(bend,{copies:6,count:10})).toEqual(base);
  });

  it('keeps all 64 anchors if there is no independently supported simplification',()=>{
    const points:SyncPoints=[base[0],base[1]];
    for(let i=0;i<62;i++) points.push({midi:8+2*i,video:9+2*i});
    expect(trial(bend,{points})).toEqual(points);
    const fit=trial(bend,{points,body:true});
    expect(fit).toHaveLength(64);
    expect(fit.at(-1)).toEqual(points.at(-1));
    expect(typeof fitVideo(fit,135)).toBe('object');
    expect(mapSyncTime(3,fit,'midi')).toBeGreaterThan(4.015);
    for (const {midi} of [...fit,...points].filter(p=>p.midi>6))
      expect(Math.abs(mapSyncTime(midi,fit,'midi')-midi-1)).toBeLessThanOrEqual(.016001);
  });
});

describe('independent residual evidence',()=>{
  const points:SyncPoints=[{midi:0,video:1},{midi:3,video:4},{midi:6,video:7}];
  const times=Array.from({length:23},(_,i)=>(i+1)/4);
  function fit(offset:(t:number)=>number, copies=1, silent=false) {
    const notes=times.flatMap(time=>Array.from({length:copies},()=>({time,group:0})));
    const peaks=new Float32Array(1700);
    for (const t of times) {
      const bin=Math.round(200*(1+t+offset(t)));
      if (Number.isFinite(bin)) peaks[bin]=1;
    }
    const prior=structuredClone({points,notes});
    const result=refineResiduals(points,points,notes,60,peaks,200,
      [silent ? new Float32Array(peaks.length) : peaks],0);
    expect({points,notes}).toEqual(prior);
    return result;
  }
  const shift=(t:number)=>t===2.5 ? .045 : .015*Math.min(t,6-t)/3;

  it.each([-1,1])('follows consistent residuals in direction %i without adding a slot',dir=>{
    const change=(t:number)=>dir*shift(t);
    const fitPoints=fit(change);
    expect(fitPoints).toHaveLength(points.length);
    expect(fit(change,4)).toEqual(fitPoints);
    expect(fit(change,1,true)).toEqual(points);
    expect(fitPoints[0]).toEqual(points[0]);
    expect(fitPoints[2]).toEqual(points[2]);
    expect(dir*(mapSyncTime(2.5,fitPoints,'midi')-3.5)).toBeGreaterThan(.005);
    for (const {midi} of [...points,...fitPoints])
      expect(Math.abs(mapSyncTime(midi,fitPoints,'midi')-1-midi)).toBeLessThanOrEqual(.016001);
  });

  it('does not chase an isolated distant or missing peak even when nearby hits support a bend',()=>{
    for (const distant of [.12,NaN]) {
      expect(fit(t=>t===3?distant:0)).toEqual(points);
      const result=fit(t=>t===3?distant:shift(t));
      expect(Math.abs(mapSyncTime(3,result,'midi')-4)).toBeLessThanOrEqual(.005001);
    }
  });

  it('does not turn simultaneous notes or three shared peaks into four votes',()=>{
    const peaks=new Float32Array(1700);
    const notes=[1,3,5].flatMap(t=>{
      peaks[t*200+202]=1;
      return [-.06,-.04,0,.06,.08].map(dt=>({time:t+dt,group:0}));
    });
    expect(refineResiduals(points,points,notes,60,peaks,200,[peaks],0)).toEqual(points);
  });

  it('slides the spacing around a rest without moving either measured attack or the join',()=>{
    const path:SyncPoints=[points[0],points[1],{midi:4.1,video:5.21},{midi:7.1,video:8.21},{midi:11,video:12.21}];
    const target:SyncPoints=[points[0],{midi:3.1,video:4.11},{midi:4.2,video:5.32},path[3],path[4]];
    const peaks=new Float32Array(3000);
    const notes=[...times.slice(0,11),3.25,3.85,...times.slice(0,11).map(t=>t+4.1)].map(time=>{
      const video=mapSyncTime(time,target,'midi')+(time===2.5?.035:0);
      peaks[Math.round(video*200)]=1;
      return {time,group:0};
    });
    const curve=refineResiduals(path,path,notes,60,peaks,200,[peaks],0,
      {rests:[{start:3,end:4.1,lastStrike:3.25,firstReturn:3.85}],join:7.1});
    expect(curve).not.toEqual(path);
    expect(typeof fitVideo(curve,60)).toBe('object');
    for (const midi of [0,3.25,3.85,7.1,11])
      expect(mapSyncTime(midi,curve,'midi')).toBeCloseTo(mapSyncTime(midi,path,'midi'),9);
  });
});

describe('timing margin on long phrases',()=>{
  const input:SyncPoints=[{midi:0,video:1},{midi:10,video:11},{midi:22,video:23}];
  const noteTimes=Array.from({length:87},(_,i)=>(i+1)/4);
  const notes=noteTimes.map(time=>({time,group:0}));
  function solve(direction:number,conflict:boolean) {
    const peaks=new Float32Array(5000);
    const shifts=noteTimes.map(t=>{
      const bend=.015*Math.min(t/12.5,(22-t)/9.5);
      const shift=t===13 ? .045 : conflict&&(t===4||t===4.25) ? -.035 : bend;
      const peak=Math.round((t+1+direction*shift)*200);
      peaks[peak]=1;
      return peak/200;
    });
    const curve=refineResiduals(input,input,notes,60,peaks,200,[peaks],0);
    function misses(points:SyncPoints,lag:number) {
      return noteTimes.filter((t,i)=>Math.abs(shifts[i]-mapSyncTime(t,points,'midi')-lag)>.04000001).length;
    }
    return {curve,misses};
  }

  it.each([-1,1])('can move a knot beyond a second in a long segment (%i)',dir=>{
    const {curve}=solve(dir,false);
    expect(curve).toHaveLength(3);
    expect(curve[1].midi).toBeGreaterThan(11);
    expect((mapSyncTime(12.5,curve,'midi')-13.5)*dir).toBeGreaterThan(.009);
    for(const {midi} of [...input,...curve])
      expect(Math.abs(mapSyncTime(midi,curve,'midi')-midi-1)).toBeLessThanOrEqual(.016001);
  });

  it.each([-1,1])('guards nearby hits when clock error has sign %i',dir=>{
    const {curve,misses}=solve(dir,true);
    for (const lag of [-.005,.005])
      expect(misses(curve,lag)).toBeLessThanOrEqual(misses(input,lag)+1);
    expect(misses(curve,0)).toBeLessThanOrEqual(misses(input,0));
  });
});
