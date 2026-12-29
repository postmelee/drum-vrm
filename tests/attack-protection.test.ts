import {describe,it,expect} from 'vitest';
import {matchPerformance,reviewTiming,splitAttacks,type Evidence} from '../src/attack-review';
import {attackWindows,fullBandGuards,spectralAttacks} from '../src/quiet-attacks';
import {protectOmissions} from '../src/phrase-analysis';
import {retryRoll,type Measurement,type Proposal} from '../src/performance-analysis';
import {pinFillAccents,type StrikeGroup} from '../src/fill-sync';
import type {Hit} from '../src/types';

const clock:Evidence['clock']=[{midi:0,video:0},{midi:3,video:3}];
const note=(time:number,limb=0,instrument:Hit['instrument']='snare')=>({
  time,limb,instrument,sourceEventId:time+'-'+limb,velocity:88,
} as Hit);
function skip(n:Hit):Proposal{
  return {id:n.sourceEventId!,target:n.instrument,at:n.time,hand:n.limb as 0|1,anchor:n.time,method:'skip',strength:25};
}
describe('checking omission candidates',()=>{
  it('preserves both voices of a shared attack but permits reassignment',()=>{
    const notes=[note(1,0,'tomLow'),note(1,1,'tomHigh'),note(2),note(2.08)];
    const p=notes.slice(0,3).map(skip);
    const levels:Measurement[]=[];
    protectOmissions(notes,{clock,primary:[2.04],weak:[1.015]},p,levels);
    expect(p.map(v=>v.at)).toEqual([2]);
    expect(levels.map(v=>v.ghost)).toEqual([true,true]);
    expect(notes.map(n=>n.time)).toEqual([1,1,2,2.08]);
  });
  it('does not manufacture a matched peak from a veto',()=>{
    const notes=[note(1),note(1.5)],p=notes.map(skip),levels:Measurement[]=[];
    const e={clock,primary:[],weak:[],guard:[1.01]};
    protectOmissions(notes,e,p,levels);
    expect(p.map(v=>v.at)).toEqual([1.5]);
    expect(levels[0].anchor).toBe(1.01);
    expect(reviewTiming(e,notes,p,[],true).matched).toBe(0);
  });
  it('checks the original window, handles short boundaries and rejects silence',()=>{
    const x=new Float32Array(48000);
    const times=[0,.5,1];
    expect(fullBandGuards(times,attackWindows([x],times),new Float32Array(200))).toEqual([]);
    for(let j=0;j<480;j++)x[24000+j]=.6*Math.sin(.35*j)*Math.exp(-j/130);
    const guards=fullBandGuards(times,attackWindows([x,x],times),new Float32Array(200));
    expect(guards).toHaveLength(1);
    expect(Math.abs(guards[0]-.5)).toBeLessThan(.02);
    expect(spectralAttacks(x.filter((_,i)=>i%3===0)).some(v=>v>=1.5)).toBe(true);
  });
});
describe('separate close snare attacks',()=>{
  const candidate={anchor:1,gap:32,at:1,id:'1-0',choice:'original' as const,strength:60};
  const e:Evidence={clock,primary:[1],weak:[],doubles:splitAttacks([1],[candidate,candidate])};
  it('keeps the reference fixed and only credits a close pair at the measured spacing',()=>{
    const pair={...candidate,choice:'flam' as const};
    expect(e.doubles).toHaveLength(1);
    expect(reviewTiming(e,[note(1)],[],[],true).peaks).toBe(2);
    expect(reviewTiming(e,[note(1)],[],[pair],true).matched).toBe(2);
    expect(reviewTiming(e,[note(1)],[],[{...pair,gap:55}],true).matched).toBe(1);
    expect(reviewTiming(e,[note(1),note(1.032,3,'kick')],[],[],true).matched).toBe(1);
    expect(matchPerformance([1,1.032],e,false).matched.size).toBe(1);
    expect(splitAttacks([1,1.035],[candidate])).toEqual([]);
  });
});
describe('local recovery and fill accents',()=>{
  it('tests neighbouring roll assignments atomically',()=>{
    const prior:Proposal={...skip(note(1)),method:'roll',id:'extra-1000000'};
    const next:Proposal={...prior,at:1.08,id:'extra-1080000'};
    const group=[prior];
    expect(retryRoll(next,group,v=>v!==next&&v.hand===0)).toBe(false);
    expect(prior.hand).toBe(0);
    expect(retryRoll(next,group,()=>true)).toBe(true);
    expect(group.map(p=>p.hand)).toEqual([1,0]);
  });
  it('requires a distinct supported kick and keeps neighbouring times',()=>{
    const points=[.8,1,1.2].map(midi=>({midi,video:midi})) as Evidence['clock'];
    const groups:StrikeGroup[]=points.map(p=>({t:p.midi,bin:p.midi*200,kit:new Set(['snare'])}));
    const peaks=new Float32Array(400),low=peaks.slice();
    peaks[209]=.8;low[209]=.65;
    const apply=()=>pinFillAccents(groups,points,{peaks,low,mid:peaks,high:peaks},[{start:0,end:2}]);
    expect(apply()).toEqual(points);
    groups[1].kit.add('crash');groups[1].kit.add('kick');
    expect(apply().map(p=>p.video)).toEqual([.8,1.045,1.2]);
    expect(points[1].video).toBe(1);
  });
});
