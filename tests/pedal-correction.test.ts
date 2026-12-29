import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {analysePerformance,safeMove,type Move} from '../src/performance-analysis';
import {displayPlan} from '../src/performance-motion';
import {pedalPose,preparePedals} from '../src/pedal-correction';
import {kickMechanismAmount,pedalPitchFromPose} from '../src/kit-mechanisms';
import {sampleHihatOpening} from '../src/contact-events';
import {pedalToolRotation} from '../src/pedal-frame';
import {asMove,restoreReview,levelClips,matchesFilter} from '../src/correction-panel';
import type {Hit,PerformancePlan} from '../src/types';

const kick={id:1,time:1,sourceEventId:'1:1',instrument:'kick',limb:3,velocity:85,target:[.2,.08,.6]} as Hit;
const hat={...kick,id:2,time:2,sourceEventId:'1:2',instrument:'pedalHat',limb:2,target:[-.4,.08,.45]} as Hit;
const plan={hits:[kick,hat],duration:12,kit:[{id:'kick',position:kick.target},{id:'pedalHat',position:hat.target,pedalForward:[-.6,0,.8]}],
  hihatMotion:{travelMeters:.025,anchors:[{time:1.84,opening:0},{time:1.92,opening:.78},{time:2,opening:0}]}} as PerformancePlan;
const pose=new Float32Array(77);
for(const [idx,h] of [kick,hat].entries()){
  const limb=h.limb!,[x,y,z]=h.target;
  pose.set([x,.8,0,x,.5,.5,x,.16,z-.1,x,y,z],12*limb);
  pedalToolRotation(plan.kit[idx],[0,0,0,1]).toArray(pose,57+4*limb);
}
const edit={accents:[kick,hat].map(h=>({id:h.sourceEventId!,value:-90,bounce:65})),moves:[]};
const point=(p:Float32Array,n:number)=>new Vector3().fromArray(p,n);
describe('pedal performance corrections',()=>{
  it('distinguishes extra bass attacks and short bright closes and offers a foot swap',()=>{
    const notes:Hit[]=[],samples=new Float32Array(16*16000);
    for(let i=0;i<28;i++){
      const time=1+i*.5,isKick=i%2===0;
      if(i!==10&&i!==13)notes.push({...isKick?kick:hat,time,velocity:90,sourceEventId:'1:'+i});
      const start=time*16000,frequency=(i===15||isKick) ? .027 : 2;
      for(let j=0;j<700;j++)samples[start+j]=Math.sin(j*frequency)*Math.exp(-j/135)*(i%4<2 ? .8 : .4);
    }
    const {levels,proposals}=analysePerformance(samples,notes,16);
    expect(levels.filter(m=>m.instrument==='kick').length).toBeGreaterThan(5);
    expect(levels.filter(m=>m.instrument==='pedalHat').length).toBeGreaterThan(5);
    expect(proposals).toMatchObject([{at:6,hand:3,target:'kick'},{at:7.5,hand:2,target:'pedalHat'},
      {at:8.5,hand:3,from:'pedalHat',target:'kick'}]);
    expect(analysePerformance(samples.fill(0),notes,16)).toEqual({levels:[],proposals:[],pairs:[]});
  });
  it('reopens applied pedal groups and separates review markers from hand edits',()=>{
    const move:Move={id:'extra-3000000',at:3,hand:3,target:'kick',strength:85};
    const {entries,levels,accents}=restoreReview(plan,[],{...edit,moves:[move]});
    expect(accents).toEqual(edit.accents);
    expect(matchesFilter(entries[0],'pedals')).toBe(true);
    expect(matchesFilter(entries[0],'add')).toBe(true);
    expect(matchesFilter(entries[0],'pair')).toBe(false);
    expect(levelClips(levels,'hat').selected).toHaveLength(0);
    expect(levelClips(levels,'pedalHat').clips[0].at).toBe(2);
    expect(levelClips(levels,'kick').clips[0].at).toBe(1);
    expect(asMove({...entries[0],selected:'pedalHat'})[0].hand).toBe(2);
  });
  it('does not replace earlier pedal motion when adding a kick after the score',()=>{
    const moves:Move[]=[{id:'ending-13000000',at:13,hand:3,target:'kick',strength:85}];
    const track=preparePedals(displayPlan(plan,moves),{accents:[],moves})!;
    expect(track.replaceKick).toBe(false);
    expect(pedalPose(pose,track,.92)).toBe(pose);
    expect(pedalPose(pose,track,10)).toBe(pose);
    expect(pedalPitchFromPose(pedalPose(pose,track,12.92),3)).toBeLessThan(0);
  });
  it('keeps both contacts, the yawed hinge, limb lengths and deterministic seeking',()=>{
    const source=structuredClone(plan),track=preparePedals(plan,edit)!;
    const render=(t:number)=>pedalPose(pose,track,t);
    expect(render(1)).toBe(pose);
    expect(render(2)).toBe(pose);
    const up=render(1.92);
    expect(pedalPitchFromPose(up,2)).toBeCloseTo(-.18*sampleHihatOpening(track.opening,1.92),6);
    expect(sampleHihatOpening(track.opening,1.92)).toBeLessThan(.78);
    expect(pedalPitchFromPose(render(.92),3)).toBeLessThan(0);
    expect(kickMechanismAmount([1],1,track.response)).toBe(1);
    expect(kickMechanismAmount([1],1.05,track.response)).toBeLessThan(kickMechanismAmount([1],1.05));
    for(const [i,h] of [kick,hat].entries()){
      const limb=h.limb as 2|3,p=render(h.time-.08),start=limb*12;
      const offset=new Vector3(0,.012,.13);
      const pivot=new Vector3(...h.target).sub(offset.clone().applyQuaternion(pedalToolRotation(plan.kit[i],[0,0,0,1])));
      const contact=pivot.add(offset.applyQuaternion(pedalToolRotation(plan.kit[i],[0,0,0,1],pedalPitchFromPose(p,limb))));
      expect(point(p,start+9).distanceTo(contact)).toBeLessThan(1e-6);
      for(const j of [start,start+3,start+6])expect(point(p,j).distanceTo(point(p,j+3))).toBeCloseTo(point(pose,j).distanceTo(point(pose,j+3)),6);
    }
    expect(render(1.92)).toEqual(up);
    expect(plan).toEqual(source);
  });
  it('swaps feet only at eligible hits, suppressing the old release and restoring the chosen move',()=>{
    const m:Move={id:'1:2',at:2,hand:3,from:'pedalHat',target:'kick',strength:83};
    expect(safeMove(m,plan.hits,12,[])).toBe(true);
    expect(safeMove({...m,hand:2},plan.hits,12,[])).toBe(false);
    expect(safeMove(m,[...plan.hits,{...kick,time:1.94}],12,[])).toBe(false);
    expect(safeMove(m,[...plan.hits,{...hat,time:1.7,instrument:'openHat'}],12,[])).toBe(false);
    const correction={moves:[m],accents:[]},display=displayPlan(plan,[m]);
    expect(display.hits.map(h=>h.limb)).toEqual([3,3]);
    const track=preparePedals(display,correction)!;
    expect(sampleHihatOpening(track.opening,1.92)).toBe(0);
    expect(pedalPitchFromPose(pedalPose(pose,track,1.92),3)).toBeLessThan(0);
    expect(restoreReview(plan,[],correction).entries.flatMap(asMove)).toEqual([m]);
  });
  it('inserts a close without moving authored open-hat endpoints',()=>{
    const move:Move={id:'extra-3000000',at:3,hand:2,target:'pedalHat',strength:95};
    const display=displayPlan(plan,[move]);
    const track=preparePedals(display,{moves:[move],accents:[]})!;
    expect(sampleHihatOpening(track.opening,2.92)).toBeGreaterThan(.8);
    expect(sampleHihatOpening(track.opening,3)).toBe(0);
    expect(sampleHihatOpening(track.opening,1.92)).toBe(.78);
    expect(display.contactEvents?.[0].toolPart).toBe('sole');
    expect(preparePedals(plan,{moves:[],accents:[]})).toBeUndefined();
  });
});
