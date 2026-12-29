import { MathUtils, Quaternion, Vector3 } from 'three';
import { solveBentChain } from './rig-humanoid';
import { strokeSites, type StrokeEdit } from './stroke-analysis';
import type { Move } from './performance-analysis';
import type { Hit, PerformancePlan } from './types';

export type StrokeMotion = StrokeEdit & {hit:Hit;lead:number;rest:number};
export function strokeMotions(plan:PerformancePlan,edits:StrokeEdit[]):StrokeMotion[]{
  if(!edits.length)return [];
  const choices=new Map(edits.filter(e=>e.choice!=='original').map(e=>[e.id,e]));
  return strokeSites(plan.hits).flatMap(({hit,id,lead,rest})=>{
    const edit=choices.get(id);
    return edit ? [{...edit,gap:edit.scoreGap??edit.gap,hit,lead,rest}] : [];
  });
}

// Derived display contacts only. The original events remain in the engine
// plan and the project. The second gesture is posed by strokePose below.
export function pairContacts(motions:StrokeMotion[]){
  const first:Move[]=[],second:Move[]=[];
  for(const m of motions){
    const hand=m.hit.limb as 0|1;
    if(m.firstMs)first.push({id:m.id,hand,at:m.hit.time+m.firstMs*.001,target:'snare',strength:Math.round(m.hit.velocity/1.27)});
    second.push({id:'pair-'+m.id,at:m.hit.time+m.gap*.001,hand:m.choice==='double'?hand:hand===1?0:1,
      target:'snare',strength:m.strength});
  }
  return {first,second};
}

// A display gesture on the attached character. Keep the Rust contact, wrist
// lever, segment lengths and elbow plane. Recompute from absolute time, even
// on a backwards seek or a motion-blur sample between the two transients.
export function strokePose(pose:Float32Array,motions:StrokeMotion[],time:number){
  let out=pose;
  for(const {hit,gap,choice,strength,lead,rest,firstMs=0} of motions){
    const dt=time-hit.time-firstMs*.001, span=(gap-firstMs)/1000;
    const approach=Math.min(.23,(lead+firstMs*.001)*.55),release=Math.min(.225,(rest-gap*.001)*.60);
    if(dt< -approach || dt>span+release)continue;
    const double=choice==='double';
    const hand=double?hit.limb!:1-hit.limb!;
    const i=12*hand, q=57+hand*4;
    const read=(n:number)=>new Vector3().fromArray(pose,i+n);
    const root=read(0),elbow=read(3),wrist=read(6),tip=read(9);
    const tool=new Quaternion().fromArray(pose,q);
    const lever=tip.clone().sub(wrist).applyQuaternion(tool.clone().invert());
    const point=new Vector3(...hit.target);
    const force=strength/100;
    const since=dt-span;
    let lift=0, weight=1;
    if(!double){
      // Split the landing zones so that the sticks do not share a point.
      point.x+=(hand?1:-1)*.052;
      weight=MathUtils.smoothstep(dt,-approach,span-.05);
      lift=(.05+.135*force)*MathUtils.smoothstep(-since,0,.07);
    }else if(dt<=0){
      continue;
    }else if(dt<span){
      const f=dt/span;
      lift=4*f*(1-f)*span*(.48+force);
    }
    if(since>=0){
      weight=1-MathUtils.smoothstep(since,.012,release);
      lift=(.055+.14*force)*Math.sin(Math.PI*.5*Math.min(1,since/.08));
    }
    // Aim from the playing side of the head. Rotate the whole tool about
    // the wrist while raising the bead. The same swing drives the hand mesh.
    const aim=point.clone().sub(root);
    aim.y=-.10+lift*1.35;
    const rotation=new Quaternion().setFromUnitVectors(lever.clone().applyQuaternion(tool).normalize(),aim.normalize()).multiply(tool);
    const turn=double?MathUtils.smoothstep(dt,0,span):1;
    tool.slerp(rotation,weight*turn).normalize();
    point.y+=lift;
    const offset=lever.applyQuaternion(tool);
    const contact=double?MathUtils.smoothstep(dt,0,.007):1;
    const end=tip.clone().lerp(point,weight*contact).sub(offset);
    const bend=solveBentChain(root,end,[root.distanceTo(elbow),wrist.distanceTo(elbow)],elbow.sub(root));
    if(out===pose)out=pose.slice();
    bend.toArray(out,i+3);
    end.toArray(out,i+6);
    end.add(offset).toArray(out,i+9);
    tool.toArray(out,q);
  }
  return out;
}
