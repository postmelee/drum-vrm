import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { CameraHistory } from '../src/camera-history';
import { cameraAt, frameLenses } from '../src/camera-framing';
import { crashAngles, crashTarget, direct, focusForShot, focusProgress, newTake, shutterTime, type CameraTrack } from '../src/camera-track';
import { focusPlane } from '../src/crash-focus';
import { DEFAULT_KIT } from '../src/kit-default';
import { validateCameraTrack } from '../src/project';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import type { PerformancePlan } from '../src/types';

function score() {
  return {duration:32,ppq:480,hits:Array.from({length:64},(_,i)=>({
    time:i/2, tick:i*480, instrument:i%8===0?'crash':'hihat',
    pieceId:i%16===8?'crashRight':'crash',velocity:111,limb:0,
  }))} as PerformancePlan;
}

describe('Crash focus',()=>{
  it('varies the approach without changing sides on a run of identical strikes',()=>{
    const plan = score();
    plan.duration = 240;
    plan.hits = Array.from({length:480},(_,i)=>({
      ...plan.hits[i%64],time:i/2,tick:i*480,pieceId:'crashRight' as const,
    }));
    const cuts = direct(plan,'live',.7).flatMap(s=>s.focus ?? []);
    expect(cuts.length).toBeGreaterThan(5);
    for (const [i,f] of cuts.entries()) {
      expect(f.piece).toBe('crashRight');
      expect(crashAngles).toContain(f.angle);
      expect(cuts.slice(Math.max(0,i-3),i).map(c=>c.angle)).not.toContain(f.angle);
    }
  });

  it('uses the selected contact for simultaneous hits, preserving old views and off-hit markers',()=>{
    const plan = score();
    const left = DEFAULT_KIT.find(p=>p.id==='crash')!;
    const right = DEFAULT_KIT.find(p=>p.id==='crashRight')!;
    const f = {at:0,piece:'crashRight' as const,duration:.4,blur:.8,angle:'across' as const};
    plan.hits = [left,right].map(p=>({...plan.hits[0],pieceId:p.id,target:[p.position[0]-.08,p.position[1],p.position[2]]}));
    expect(crashTarget(plan,right,f)).toEqual(plan.hits[1].target);
    expect(crashTarget(plan,right,{...f,at:.0004})).toEqual(plan.hits[1].target);
    expect(crashTarget(plan,right,{...f,angle:undefined})).toEqual(right.position);
    expect(crashTarget(plan,right,{...f,at:.1})).toEqual(right.position);
    plan.hits[1].limb=null;
    expect(crashTarget(plan,right,f)).toEqual(right.position);
  });

  it('keeps the legacy bell view and records changes to the angle alone',()=>{
    const plan = score(), rig = new NativeHumanoidRigAdapter();
    const frame = frameLenses(rig.getProfile(),DEFAULT_KIT,plan);
    const track:CameraTrack = {enabled:true,style:'live',strength:.7,shots:direct(plan,'live',.7)};
    const focus = track.shots.find(s=>s.focus)!.focus!;
    delete focus.angle;
    expect(validateCameraTrack(track,plan.duration)).toEqual(track);
    expect(frame('crashFocus',0,focus)).toEqual(frame('crashFocus',0,focus.piece));
    const history = new CameraHistory();
    history.edit({track},()=>{focus.angle='low';});
    expect(frame('crashFocus',0,focus)).not.toEqual(frame('crashFocus',0,focus.piece));
    const previous = history.restore({track},'undo')!;
    expect(previous.track.shots.find(s=>s.focus)!.focus!.angle).toBeUndefined();
    expect(history.restore(previous,'redo')!.track).toEqual(track);
    rig.dispose();
  });

  it('keeps face and contact in frame through the dolly on either side',()=>{
    const rig = new NativeHumanoidRigAdapter(), profile = rig.getProfile(), plan = score();
    const frame = frameLenses(profile,DEFAULT_KIT,plan);
    for (const piece of ['crash','crashRight'] as const) {
      const drum = DEFAULT_KIT.find(p=>p.id===piece)!;
      const [x,y,z] = drum.position;
      plan.hits = [{...plan.hits[0],pieceId:piece,target:[x*.8,y-.02,z-.05]}];
      const face = new Vector3(-profile.head[0],profile.head[1]+.1,profile.head[2]);
      const impact = new Vector3(-x*.8,y-.02,z-.05);
      const distances = [], bearings = [];
      for (const angle of crashAngles) {
        const cut = {piece,angle,at:0,blur:.8,duration:.4};
        const initial = frame('crashFocus',0,cut);
        const delta = new Vector3(...initial.position).sub(face);
        distances.push(delta.length());
        bearings.push(Math.atan2(delta.x,delta.z));
        for (const q of [-.75,-.35,0,.35,.75]) {
          const view = frame('crashFocus',q,cut);
          const camera = new PerspectiveCamera(view.fov,16/9,.05,20);
          camera.position.set(...view.position);
          camera.lookAt(...view.target);
          camera.updateMatrixWorld();
          for (const point of [face,impact]) {
            const p = point.clone().project(camera);
            expect(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))).toBeLessThan(1);
          }
        }
        expect(frame('crashFocus',0,cut)).toEqual(initial);
      }
      expect(Math.max(...distances)-Math.min(...distances)).toBeGreaterThan(.3);
      expect(Math.max(...bearings)-Math.min(...bearings)).toBeGreaterThan(.8);
    }
    rig.dispose();
  });

  it('frames a strong assigned hit and reveals the kit without repeating every accent',()=>{
    const plan = score(), before = structuredClone(plan);
    for (const style of ['live','drums','cinematic'] as const) {
      const shots = direct(plan,style,.7);
      const accents = shots.filter(s=>s.focus);
      expect(accents.length).toBeGreaterThan(0);
      for (const [i,shot] of accents.entries()) {
        const {at,piece,duration} = shot.focus!;
        const next = shots[shots.indexOf(shot)+1];
        expect(shot.start).toBeLessThan(at);
        expect(at+duration).toBeLessThan(next.start);
        expect(['left','right','front','hero','wide','down']).toContain(next.lens);
        expect(plan.hits.find(h=>h.time===at)?.pieceId).toBe(piece);
        if (i) expect(at-accents[i-1].focus!.at).toBeGreaterThanOrEqual(8);
      }
      expect(shots[0].lens).toBe('wide');
      expect(shots.at(-1)!.lens).toBe('wide');
      expect(shots).toEqual(direct(plan,style,.7));
    }
    expect(plan).toEqual(before);
    expect(direct(plan,'fixed',1).some(s=>s.focus)).toBe(false);
    for (const h of plan.hits) if (h.time%8===0) h.limb=null; else h.velocity=60;
    expect(direct(plan,'live',1).some(s=>s.focus)).toBe(false);
  });

  it('varies both sides of a focus cut without returning to the same view or stacking high angles',()=>{
    const plan = score();
    plan.duration = 160;
    plan.hits = Array.from({length:5},(_,part)=>score().hits.map(hit=>({
      ...hit,time:hit.time+32*part,tick:hit.tick+64*480*part,
    }))).flat();
    const elevated = (lens:string) => lens === 'high' || lens === 'down';
    for (const style of ['live','cinematic','drums'] as const) {
      for (const random of [undefined,()=>.2]) {
        const shots = direct(plan,style,.7,random);
        const exits = new Set<string>();
        let lastLead = '';
        for (const [i,shot] of shots.entries()) {
          if (!shot.focus) continue;
          const lead = shots[i-1].lens, exit = shots[i+1].lens;
          expect(exit).not.toBe(lead);
          expect(exit).not.toBe(shots[i+2].lens);
          if (elevated(lead)) {
            expect(elevated(lastLead)).toBe(false);
            expect(elevated(exit)).toBe(false);
          }
          if (elevated(exit)) expect(elevated(shots[i+2].lens)).toBe(false);
          exits.add(exit);
          lastLead = lead;
        }
        expect(exits.size).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('fills long gaps in a narrow velocity range without displacing strong accents',()=>{
    const plan=score();
    plan.duration=150;
    plan.hits=Array.from({length:300},(_,i)=>({
      ...plan.hits[i%64],time:i/2,tick:i*480,velocity:95,
    }));
    const accents = () => direct(plan,'live',.7).flatMap(s=>s.focus ? [s.focus.at] : []);
    const steady=accents();
    expect(steady.length).toBeGreaterThan(1);
    const gap=8*3.5*(1.45-.7*.7);
    for (const [i,at] of steady.entries()) {
      expect(at-(steady[i-1]??0)).toBeGreaterThanOrEqual(gap);
      expect(plan.duration-at).toBeGreaterThan(gap);
    }
    for (const hit of plan.hits) hit.velocity=87;
    expect(accents()).toEqual([]);
    for (const hit of plan.hits) if (hit.time===40 || hit.time===100) hit.velocity=111;
    const strong=accents();
    expect(strong).toEqual([40,100]);
    for (const hit of plan.hits) if (hit.velocity===87) hit.velocity=95;
    const mixed=accents();
    expect(mixed).toEqual(expect.arrayContaining(strong));
    expect(mixed.length).toBeGreaterThan(strong.length);
    for (const hit of plan.hits) if (hit.velocity===95) hit.limb=null;
    expect(accents()).toEqual(strong);
  });

  it('shortens the lead after a snare roll and holds until the next rhythm cut',()=>{
    const plan=score();
    plan.duration=90;
    const template=plan.hits[0];
    plan.hits=Array.from({length:180},(_,i)=>({
      ...template,time:i/2,tick:i*480,instrument:'hihat' as const,pieceId:'hihat',
    }));
    for (const time of [36.1,36.2,36.3,36.4]) {
      plan.hits.push({...template,time,tick:time*960,instrument:'snare',pieceId:'snare'});
    }
    const crash={...template,time:37.55,tick:37.55*960,velocity:95};
    plan.hits.push(crash);
    plan.hits.sort((a,b)=>a.time-b.time);
    const shots=direct(plan,'live',.7);
    const i=shots.findIndex(s=>s.focus);
    expect(i).toBeGreaterThan(0);
    expect(shots[i-1].lens).toBe('snare');
    expect(shots[i].start-shots[i-1].start).toBeCloseTo(1.25);
    expect(shots[i].focus!.at).toBe(crash.time);
    expect(shots[i+1].start).toBeCloseTo(39);
    crash.time=37.2;
    crash.tick=37.2*960;
    expect(direct(plan,'live',.7).some(s=>s.focus)).toBe(false);
  });

  it('uses the nearest crash inside the shot and leaves a manual fallback without hits',()=>{
    const plan = score();
    const focus = focusForShot(plan,1,9,5);
    expect(focus).toMatchObject({at:4,piece:'crashRight'});
    expect(focusForShot(plan,1,8,7.9)).toEqual(focus);
    expect(focusForShot(plan,1,9,8).piece).toBe('crash');
    expect(focusForShot(plan,1,2,1).at).toBeCloseTo(1.35);
    expect([5,4,4.2,3,4.4,4].map(t=>Math.round(focusProgress(focus,t)*100))).toEqual([100,0,50,0,100,0]);
  });

  it('stores bounded focus data, undoes focus alone and locks it through regeneration',()=>{
    const plan=score(),track:CameraTrack={enabled:true,style:'live',strength:.7,shots:direct(plan,'live',.7)};
    const shot=track.shots.find(s=>s.focus)!;
    shot.locked=true;
    const history = new CameraHistory();
    const state = {track};
    history.edit(state,()=>{shot.focus!.duration=.65;});
    expect(history.restore(state,'undo')!.track.shots.find(s=>s.focus)!.focus!.duration).toBe(.4);
    expect(newTake(plan,track,()=>.4)).toContainEqual(shot);
    expect(validateCameraTrack(JSON.parse(JSON.stringify(track)),plan.duration)).toEqual(track);
    expect(shutterTime(track,shot.start,shot.start-.001)).toEqual(shot.start);
    for (const bad of [{angle:'unknown'},{duration:0},{duration:2.1},{blur:-1},{blur:2},{piece:'kick'},{at:NaN},{at:-1},{at:40}]) {
      const copy=structuredClone(track);
      Object.assign(copy.shots.find(s=>s.focus)!.focus!,bad);
      expect(()=>validateCameraTrack(copy,plan.duration)).toThrow();
    }
    delete shot.focus;
    expect(()=>validateCameraTrack(track,plan.duration)).toThrow();
  });

  it('reflects kit X once and interpolates from bell to moving head in reciprocal depth',()=>{
    const camera = new PerspectiveCamera();
    camera.position.set(3,1,0);camera.lookAt(0,1,0);
    const focus=focusForShot(score(),1,9,5),head=new Vector3(0,1,0);
    const plane=(t:number)=>focusPlane(camera,[-1,1,0],head,focus,t);
    expect(plane(4)).toBeCloseTo(.5);
    expect(plane(4.4)).toBeCloseTo(1/2.91);
    expect(plane(4.2)).toBeCloseTo((.5+1/2.91)/2);
    head.x=.4;
    expect(plane(4.6)).toBeCloseTo(1/2.51);
    const rig=new NativeHumanoidRigAdapter();
    const frame=frameLenses(rig.getProfile(),DEFAULT_KIT);
    const shot=direct(score(),'live',.7).find(s=>s.focus)!;
    for (const piece of ['crash','crashRight'] as const) {
      const view=cameraAt({...shot,focus:{...focus,piece}},shot.start+1,shot.start+.5,frame);
      expect(Math.sign(view.position[0])).toBe(piece==='crash'?1:-1);
    }
    rig.dispose();
  });
});
