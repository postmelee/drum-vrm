import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { analyseStrokes, strokeSites } from '../src/stroke-analysis';
import { strokeMotions, strokePose } from '../src/stroke-motion';
import type { Hit, PerformancePlan } from '../src/types';

const snare:Hit={id:1,sourceEventId:'0:1',instrument:'snare',articulation:'center',limb:0,
  time:1,tick:0,track:0,channel:9,note:38,velocity:100,target:[0,.8,.6]};
const plan={hits:[snare]} as PerformancePlan;
const edit={id:'0:1',choice:'double' as const,gap:50,strength:55};

describe('reference recording review',()=>{
  it('ignores already written doubles, occupied hands, rim strokes and unresolved hits',()=>{
    for(const other of [{...snare,time:1.045},{...snare,time:.91},{...snare,instrument:'hihat' as const}]){
      expect(strokeSites([snare,other])).toHaveLength(0);
    }
    expect(strokeSites([{...snare,articulation:'rimshot'}])).toHaveLength(0);
    expect(strokeSites([{...snare,limb:null}])).toHaveLength(0);
    expect(strokeSites([snare,{...snare,time:.96,instrument:'kick'}])).toHaveLength(1);
  });
  it('does not infer extra hits from silence or a lone impulse',()=>{
    const samples=new Float32Array(12*16000);
    expect(analyseStrokes(samples,[snare],12)).toEqual([]);
    samples[16000]=1;
    expect(analyseStrokes(samples,[snare],12)).toEqual([]);
  });
  it('keeps a pair of impulses ambiguous and measures their separation',()=>{
    const samples=new Float32Array(12*16000);
    samples[16000]=1;samples[16000+46*16]=.8;
    const results=analyseStrokes(samples,[snare],12);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({id:'0:1',choice:'original',gap:46});
  });
});

describe('attached snare motion',()=>{
  const pose=new Float32Array(77);
  for(const arm of [0,1]){
    const x=arm ? .2 : -.2;
    pose.set([x,1.18,0,x,.85,.04,x,.87,.35,x,.87,.65],12*arm);
    pose[60+4*arm]=1;
  }
  const point=(p:Float32Array,i:number)=>new Vector3().fromArray(p,i);
  it('alternates for a flam, rebounds with the same hand for a double and leaves the source intact',()=>{
    const before=pose.slice();
    for(const choice of ['flam','double'] as const){
      const motions=strokeMotions(plan,[{...edit,choice}]);
      const i=choice==='flam'?12:0;
      const contact=strokePose(pose,motions,1.05);
      expect(contact[i+10]).toBeCloseTo(.8,5);
      expect(contact[12-i+10]).toBe(pose[12-i+10]);
      expect(strokePose(pose,motions,1.025)[i+10]).toBeGreaterThan(.81);
      for(const j of [i,i+3,i+6]){
        expect(point(contact,j).distanceTo(point(contact,j+3))).toBeCloseTo(point(pose,j).distanceTo(point(pose,j+3)),5);
      }
      expect(strokePose(pose,motions,1.5)).toBe(pose);
      expect(strokePose(pose,motions,1.05)).toEqual(contact);
    }
    expect(pose).toEqual(before);
    expect(strokeMotions(plan,[{...edit,choice:'original'}])).toEqual([]);
    expect(strokeMotions(plan,[{...edit,id:'0:2'}])).toEqual([]);
  });
  it('changes the height between strikes without changing their times',()=>{
    const render=(strength:number,time:number)=>strokePose(pose,strokeMotions(plan,[{...edit,strength}]),time);
    expect(render(90,1.025)[10]).toBeGreaterThan(render(20,1.025)[10]);
    expect(render(90,1.05)[10]).toBeCloseTo(render(20,1.05)[10],5);
    expect(render(90,1)).toBe(pose);
  });
});
