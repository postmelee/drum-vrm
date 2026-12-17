import { describe, expect, it } from 'vitest';
import { cameraAt, frameLenses, mobileViewingScale, viewingScale } from '../src/camera-framing';
import { boundaryStart, direct, lenses, minimumShot, newTake, regenerate, shotIndex, shutterTime, type CameraTrack } from '../src/camera-track';
import { DEFAULT_KIT } from '../src/kit-default';
import { validateCameraTrack } from '../src/project';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { frameTiming } from '../src/studio-time';
import type { Instrument, PerformancePlan } from '../src/types';

it('keeps more side room in the mobile hand and overhead views than in wide shots', () => {
  for (const lens of lenses) {
    expect(viewingScale[lens]).toBeGreaterThanOrEqual(1);
    expect(viewingScale[lens]).toBeLessThanOrEqual(1.7);
  }
  expect(viewingScale.snare).toBeLessThan(viewingScale.high);
  expect(viewingScale.high).toBeLessThan(viewingScale.wide);
});

it('enlarges the mobile wide shot by 10–15% while protecting close and high views', () => {
  const gain = mobileViewingScale.wide / viewingScale.wide;
  expect(gain).toBeGreaterThanOrEqual(1.10);
  expect(gain).toBeLessThanOrEqual(1.15);
  for (const lens of ['face','pedal','snare','high','front'] as const)
    expect(mobileViewingScale[lens]).toBeLessThanOrEqual(viewingScale[lens]);
  for (const lens of lenses) expect(mobileViewingScale[lens]).toBeLessThanOrEqual(1.9);
});

function score(duration = 36): PerformancePlan {
  const events: [number, Instrument][] = [];
  for (let i=0; i<duration*2; i++) {
    if (i<32 || i>=44) events.push([i/2,'hihat']);
  }
  for (const [t,kind] of [[4,'tomMid'],[9,'snare'],[14,'kick']] as const)
    for (let j=0; j<6; j++) events.push([t+.09*j,kind]);
  events.push([25,'crash']);
  return {
    duration, ppq:480, tempoMap:[{tick:0,time:0,microsecondsPerQuarter:500000},
      {tick:9600,time:10,microsecondsPerQuarter:375000}],
    timeSignatures:[{tick:0,numerator:4,denominator:4},{tick:9600,numerator:5,denominator:8}],
    hits: events.filter(([time])=>time<duration).sort((a,b)=>a[0]-b[0]).map(([time,instrument])=>({
      time, instrument, velocity:110, tick:time<=10 ? time*960 : 9600+(time-10)*1280,
    })),
  } as PerformancePlan;
}

describe('song-time director',()=>{
  it('nudges a shared cut by 50 ms, respecting both neighbors and the song edges',()=>{
    const shots = direct(score(),'live',.7).slice(0,3);
    const end = shots[2].start + .25;
    expect(boundaryStart(shots,end,1,shots[1].start-.05)).toBe(shots[1].start-.05);
    expect(boundaryStart(shots,end,1,-10)).toBeCloseTo(shots[0].start+minimumShot);
    expect(boundaryStart(shots,end,1,100)).toBeCloseTo(shots[2].start-minimumShot);
    expect(boundaryStart(shots,end,2,100)).toBeCloseTo(end-minimumShot);
    expect(boundaryStart(shots,end,0,1)).toBeUndefined();
    expect(boundaryStart(shots,end,3,1)).toBeUndefined();
    expect(boundaryStart(shots,end,1,shots[1].start)).toBeUndefined();
    shots[1].locked = true;
    expect(boundaryStart(shots,end,1,1)).toBeUndefined();
    expect(boundaryStart(shots,end,2,1)).toBeUndefined();
  });

  it('anticipates runs, holds a break and returns on changing meter without touching hits',()=>{
    const plan = score(), original = structuredClone(plan);
    const shots = direct(plan,'live',.7);
    const at = (t:number) => shots[shotIndex(shots,t)];
    expect(plan).toEqual(original);
    expect(shots).toEqual(direct(plan,'live',.7));
    expect(at(-.5).lens).toBe('wide');
    expect(at(3.98).lens).toBe('fill');
    expect(at(8.98).lens).toBe('snare');
    expect(at(13.98).lens).toBe('pedal');
    expect(at(20).lens).toBe('face');
    expect(at(33).lens).not.toBe('face');
    expect(at(200).lens).toBe('wide');
    for (let i=1; i<shots.length; i++) {
      expect(shots[i].start-shots[i-1].start).toBeGreaterThan(1.5);
      expect(shots[i].lens).not.toBe(shots[i-1].lens);
    }
  });

  it('varies unlocked framing even with identical draws and preserves exact locked intervals',()=>{
    const plan = score();
    const track:CameraTrack = {enabled:true,style:'live',strength:.7,shots:direct(plan,'live',.7)};
    track.shots[1].locked = true;
    track.shots[2].manual = true;
    const before = structuredClone(track);
    const first = newTake(plan,track,()=>.9);
    const next = newTake(plan,{...track,shots:first},()=>.9);
    expect(track).toEqual(before);
    for (const shots of [first,next]) {
      expect(shots[1]).toEqual(before.shots[1]);
      expect(shots[2].start).toBe(before.shots[2].start);
      expect(shots.some(s=>s.manual)).toBe(false);
    }
    expect(next[0].offset).not.toBe(first[0].offset);
    expect(newTake(plan,track,()=>0).map(s=>s.lens)).not.toEqual(first.map(s=>s.lens));
    track.shots.forEach(s=>{s.locked=true;});
    expect(newTake(plan,track)).toEqual(track.shots);
  });

  it('round-trips sampled framing within lens travel limits and keeps fixed shots static',()=>{
    const plan = score();
    for (const style of ['fixed','live','drums','cinematic'] as const) {
      const track:CameraTrack = {enabled:true,style,strength:1,shots:direct(plan,style,1)};
      track.shots = newTake(plan,track,()=>.99);
      const copy = validateCameraTrack(JSON.parse(JSON.stringify(track)),plan.duration);
      expect(copy).toEqual(track);
      for (const shot of copy.shots) expect(Math.abs(shot.offset!)+Math.abs(shot.motion)/2).toBeLessThanOrEqual(.75);
      if (style==='fixed') {
        expect(copy.shots).toHaveLength(1);
        expect(copy.shots[0].motion).toBe(0);
        expect(copy.shots[0].offset).not.toBe(0);
      }
      copy.shots[0].offset = .9;
      expect(()=>validateCameraTrack(copy,plan.duration)).toThrow();
    }
  });

  it('handles short and fixed shots and protects the exact interval on regeneration',()=>{
    expect(direct(score(1),'live',1)).toHaveLength(1);
    const fixed = direct(score(),'fixed',1);
    expect(fixed).toHaveLength(1);
    expect(fixed[0].motion).toBe(0);
    const old = direct(score(),'live',1);
    old[1].manual = true; old[2].locked = true;
    const result = regenerate(fixed,old);
    expect(result).toEqual([fixed[0],old[2],{...fixed[0],start:old[3].start}]);
  });

  it('keeps only a locked custom interval between manual splits until unlocked',()=>{
    const generated = direct(score(),'live',.7);
    const rig = new NativeHumanoidRigAdapter();
    const view = frameLenses(rig.getProfile(),DEFAULT_KIT);
    const manual = {...generated[0], manual:true, from:view('left',0), to:view('front',0)};
    rig.dispose();
    const locked = {...manual,start:3,locked:true};
    const old = [manual,locked,{...manual,start:7}];
    const next = regenerate(generated,old);
    const i = shotIndex(next,3);
    expect(next[i]).toEqual(locked);
    expect(next[i+1]).toEqual({...generated[shotIndex(generated,7)],start:7});
    expect(next.filter(s=>s.manual || s.from || s.to)).toEqual([locked]);
    expect(regenerate(generated,next)).toEqual(next);
    next[i].locked = false;
    expect(regenerate(generated,next)).toEqual(generated);
  });

  it('preserves adjacent locks and the final lock while replacing the gap',()=>{
    const [wide] = direct(score(),'fixed',1);
    const old = direct(score(),'live',1);
    for (const shot of old) shot.manual = true;
    const last = old[old.length-1];
    old[0].locked = old[1].locked = last.locked = true;
    expect(regenerate([wide],old)).toEqual([old[0],old[1],{...wide,start:old[2].start},last]);
  });

  it('keeps the center side on both sides of a shutter cut, even in pre-roll',()=>{
    const track:CameraTrack = {enabled:true,style:'live',strength:.7,shots:direct(score(),'live',.7)};
    const t = frameTiming(10).songTime;
    track.shots[1].start = t;
    expect(shutterTime(track,t,t-.001)).toBe(t);
    expect(shutterTime(track,t-.001,t)).toBe(t-.001);
    expect(shutterTime(track,t,t+.001)).toBe(t+.001);
    expect(shutterTime({...track,enabled:false},t,t-.001)).toBe(t-.001);
  });

  it('frames every view deterministically and orbits opposite custom positions',()=>{
    const rig = new NativeHumanoidRigAdapter();
    const profile = rig.getProfile(), frame = frameLenses(profile,DEFAULT_KIT);
    const shot = direct(score(),'live',1)[0];
    for (const lens of lenses) {
      const at = (t:number)=>cameraAt({...shot,lens},5,t,frame);
      const initial = at(2);
      expect(at(0).position).not.toEqual(at(4).position);
      expect(at(2)).toEqual(initial);
      expect([...initial.position,...initial.target].every(Number.isFinite)).toBe(true);
    }
    const from = {...frame('front',0),position:[1,0,0] as [number,number,number],target:[0,0,0] as [number,number,number]};
    const to = {...from,position:[-1,0,0] as [number,number,number]};
    const custom = {...shot,from,to,manual:true};
    expect(cameraAt(custom,4.5,-.5,frame)).toEqual(from);
    expect(Math.hypot(...cameraAt(custom,4.5,2,frame).position)).toBeCloseTo(1);
    expect(cameraAt(custom,4.5,9,frame)).toEqual(to);
    const saved = {enabled:true,style:'live',strength:1,shots:[custom]};
    expect(validateCameraTrack(saved,5)).toEqual(saved);
    for (const bad of [[],[custom,custom],[{...custom,to:null}],[{...custom,lens:'bad'}],[{...custom,start:0}]])
      expect(()=>validateCameraTrack({...saved,shots:bad},5)).toThrow();
    rig.dispose();
  });
});
