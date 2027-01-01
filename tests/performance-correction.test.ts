import { describe,expect,it } from 'vitest';
import { Vector3 } from 'three';
import { analysePerformance,safeMove,type Move } from '../src/performance-analysis';
import { displayPlan,performanceSwings,performancePose } from '../src/performance-motion';
import { asMove,levelClips,losesAccents,mergeReview,restoreReview } from '../src/correction-panel';
import type { Hit, PerformancePlan } from '../src/types';

const snare:Hit={id:1,sourceEventId:'1:1',instrument:'snare',limb:0,time:1,tick:1,track:1,channel:9,note:38,
  velocity:85,target:[-.1,.8,.53]};
const hat:Hit={...snare,time:2,id:2,sourceEventId:'1:2',instrument:'hihat',pieceId:'hihat',target:[-.38,.93,.38]};
const plan={hits:[snare,hat],duration:12,kit:[snare,hat].map(h=>({id:h.instrument,position:h.target}))} as PerformancePlan;
const add:Move={id:'extra-1500000',at:1.5,hand:0,target:'snare',strength:80};
const swap:Move={id:'1:2',at:2,hand:0,target:'snare',from:'hihat',strength:70};
const pose=new Float32Array(77);
pose.set([-.2,1.18,0,-.2,.85,.04,-.2,.87,.35,-.2,.87,.65]);pose[60]=1;
const v=(p:Float32Array,i:number)=>new Vector3().fromArray(p,i);

describe('audio performance corrections',()=>{
  it('measures relative levels without requiring an eligible snare',()=>{
    const notes=Array.from({length:20},(_,i)=>({...hat,time:1+i*.5,sourceEventId:'1:'+i}));
    const samples=new Float32Array(12*16000);
    expect(analysePerformance(samples,notes,12)).toEqual({pairs:[],levels:[],proposals:[]});
    for(const [i,n] of notes.entries()){
      const start=n.time*16000;
      for(let j=0;j<250;j++)samples[start+j]=Math.sin(j*1.6)*Math.exp(-j/50)*(i%2?.9:.23);
    }
    const {levels,pairs,proposals}=analysePerformance(samples,notes,12);
    expect(pairs).toHaveLength(0);expect(proposals).toHaveLength(0);
    expect(levels.length).toBeGreaterThan(8);
    expect(levels[0].value).toBeLessThan(levels[1].value);
    const {selected,clips}=levelClips(levels,'hat');
    expect(selected.length).toBeGreaterThan(clips.length);
    expect(levelClips(levels,'snare').selected).toHaveLength(0);
  });
  it('learns two timbres and separates a missing transient from a wrong target',()=>{
    const notes:Hit[]=[],samples=new Float32Array(16*16000);
    for(let i=0;i<28;i++){
      const time=1+i*.5,instrument=i%2?'tomHigh':'snare';
      if(i!==10)notes.push({...snare,time,instrument,sourceEventId:'1:'+i});
      const start=time*16000,frequency=i===15||i%2===0 ? .8 : .052;
      for(let j=0;j<700;j++)samples[start+j]=Math.sin(j*frequency)*Math.exp(-j/135)*.7;
    }
    const {proposals}=analysePerformance(samples,notes,16);
    expect(proposals).toHaveLength(2);
    expect(proposals[0]).toMatchObject({at:6,target:'snare'});
    expect(proposals[0].from).toBeUndefined();
    expect(proposals[1]).toMatchObject({at:8.5,from:'tomHigh',target:'snare'});
    for(const proposal of proposals)expect(safeMove(proposal,notes,16,[])).toBe(true);
  });
  it('protects the original contacts, hand occupancy and paired strokes',()=>{
    expect(safeMove(add,plan.hits,12,[])).toBe(true);
    expect(safeMove(swap,plan.hits,12,[])).toBe(true);
    expect(safeMove({...swap,at:2.01},plan.hits,12,[])).toBe(false);
    expect(safeMove({...swap,hand:1},plan.hits,12,[])).toBe(false);
    expect(safeMove({...add,at:1.1,id:'extra-1100000'},plan.hits,12,[])).toBe(false);
    expect(safeMove(swap,plan.hits,12,[{id:'1:2'}])).toBe(false);
  });
  it('replaces only display contacts and keeps each segment length on repeated seeks',()=>{
    const before=structuredClone(plan),moves=[add,swap];
    const display=displayPlan(plan,moves);
    expect(display.hits.map(h=>h.time)).toEqual([1,1.5,2]);
    expect(display.hits.map(h=>h.instrument)).toEqual(['snare','snare','snare']);
    expect(display.contactEvents?.map(e=>e.time)).toEqual([1.5,2]);
    const swings=performanceSwings(display,{accents:[],moves});
    const render=(t:number)=>performancePose(pose,swings,t);
    const contact=render(1.5);
    expect(v(contact,9).distanceTo(new Vector3(...snare.target))).toBeLessThan(1e-5);
    for(const t of [2,1.51,1.63,1.48,1.4])for(const i of [0,3,6]){
      expect(v(render(t),i).distanceTo(v(render(t),i+3))).toBeCloseTo(v(pose,i).distanceTo(v(pose,i+3)),5);
    }
    expect(render(1)).toBe(pose);expect(render(1.5)).toEqual(contact);
    expect(plan).toEqual(before);
    expect(displayPlan(plan,[])).toBe(plan);
  });
  it('links repeated ending contacts across the idle pose after the score',()=>{
    const moves=[13,13.16].map(at=>({...add,at,id:'ending-'+Math.round(at*1e6)}));
    const display=displayPlan(plan,moves);
    const swings=performanceSwings(display,{accents:[],moves});
    const render=(t:number)=>performancePose(pose,swings,t);
    const apex=v(render(13.08),9);
    expect(apex.y).toBeGreaterThan(snare.target[1]+.09);
    for(const t of [13,13.16])expect(v(render(t),9).distanceTo(new Vector3(...snare.target))).toBeLessThan(1e-5);
    for(const t of [13.07999,13.08001])expect(v(render(t),9).distanceTo(apex)).toBeLessThan(1e-5);
    expect(render(13.5)).toBe(pose);
  });
  it('separates rebound from approach and returns exactly to the contact',()=>{
    const render=(bounce:number,t:number)=>performancePose(pose,performanceSwings(plan,{
      accents:[{id:'1:2',value:50,bounce}],moves:[]}),t);
    expect(render(100,2)).toBe(pose);
    expect(render(100,1.9)).toEqual(render(0,1.9));
    expect(render(100,2.1)[10]).toBeGreaterThan(render(0,2.1)[10]);
    expect(render(100,2.1).slice(12,57)).toEqual(pose.slice(12,57));
  });
  it('detects a fitted plan that would discard one accent while another hand hit survives',()=>{
    const accents=[{id:'1:1',value:30,bounce:10},{id:'1:2',value:-50,bounce:-50}];
    const before=structuredClone(accents);
    const fitted={...plan,hits:[snare,{...hat,limb:null}]};
    expect(losesAccents(fitted,accents)).toBe(true);
    expect(restoreReview(fitted,[],{moves:[],accents}).accents).toEqual([before[0]]);
    expect(restoreReview(plan,[],{moves:[],accents}).accents).toEqual(before);
    expect(accents).toEqual(before);
    expect(losesAccents(fitted,[accents[0]])).toBe(false);
    expect(losesAccents(fitted,[])).toBe(false);
  });
  it('tracks accent IDs across hand changes and requires the correct pedal assignment',()=>{
    const accents=[{id:'1:2',value:0,bounce:35}];
    const kick:Hit={...snare,sourceEventId:'1:3',instrument:'kick',limb:3};
    expect(losesAccents({...plan,hits:[{...hat,limb:1},snare]},accents)).toBe(false);
    expect(losesAccents({...plan,hits:[snare,kick]},accents)).toBe(true);
    const pedal=[{id:'1:3',value:20,bounce:0}];
    expect(losesAccents({...plan,hits:[kick]},pedal)).toBe(false);
    expect(losesAccents({...plan,hits:[{...kick,limb:2}]},pedal)).toBe(true);
  });
  it('keeps confirmed edits on reanalysis and drops conflicts after a replan',()=>{
    const {entries}=restoreReview(plan,[],{moves:[swap,add],accents:[]});
    const merged=mergeReview({levels:[],pairs:[],proposals:[{...add,anchor:2.55}]},entries);
    expect(merged.flatMap(asMove)).toEqual([add,swap]);
    expect(merged[0].anchor).toBe(2.55);
    expect(restoreReview({...plan,hits:[snare]},[],{moves:[swap],accents:[]}).entries).toHaveLength(0);
  });
});
