import { MathUtils, Quaternion, Vector3 } from 'three';
import { solveBentChain } from './rig-humanoid';
import { sampleHihatOpening } from './contact-events';
import type { Accent, Correction, Move } from './performance-analysis';
import { expandMoves } from './motion-sequence';
import type { ContactEvent, Hit, PerformancePlan, Vec3 } from './types';

type Arc='bridge'|'clear'|undefined;
type Swing={time:number;hand:number;before:number;after:number;accent?:Accent;move?:Move;up?:number;down?:number;point:Vec3;lead?:Arc;release?:Arc};
const displayId=(m:Move)=>m.method==='layer'?'layer-'+m.id:m.id;

export function performanceSwings(plan:PerformancePlan,correction:Correction,original=plan){
  const accents=new Map(correction.accents.map(a=>[a.id,a]));
  const moves=new Map(expandMoves(correction.moves,original.hits).map(m=>[displayId(m),m]));
  const shifted=new Set(original.hits.filter(h=>{
    const m=moves.get(h.sourceEventId!);
    return m?.method==='shift'&&Math.abs(m.at-h.time)>.025;
  }).map(h=>h.sourceEventId));
  const swings:Swing[]=[];
  const omitted=original.hits.filter(h=>{
    if(h.limb!==0&&h.limb!==1)return false;
    const m=moves.get(h.sourceEventId!);
    return m?.method==='skip'||m?.method==='cross'&&m.from==='snare';
  });
  for(const hand of [0,1]){
    const notes=[...plan.hits,...omitted].filter(h=>h.limb===hand).sort((a,b)=>a.time-b.time);
    notes.forEach(({time,sourceEventId:id,target:point},index)=>{
      if(!id)return;
      const edit=moves.get(id),accent=accents.get(id);
      const move=edit?.method==='cross'&&edit.from==='snare'?{...edit,method:'skip' as const}:edit;
      if(!move&&!accent)return;
      // The underlying evaluator still approaches the original stroke.
      // Bridge to a neighbour on the same head so the old contact cannot
      // reappear as a second dip between the new strike and the next one.
      function side(neighbor:Hit|undefined,limit:number):[number,Arc]{
        if(!neighbor)return [limit,undefined];
        const dt=Math.abs(neighbor.time-time),other=moves.get(neighbor.sourceEventId!);
        if(neighbor.instrument===notes[index].instrument&&dt<=.20){
          if(shifted.has(id)&&!other)return [dt,'bridge'];
          if(!move&&shifted.has(neighbor.sourceEventId))return [0,undefined];
          if(move?.method==='skip'&&other?.method==='skip')return [dt/2,'clear'];
        }
        return [Math.min(limit,dt/2),undefined];
      }
      const [before,lead]=side(notes[index-1],.21);
      const [after,release]=side(notes[index+1],.20);
      // Adjacent strokes share a single apex instead of returning to
      // the idle MIDI pose between two contacts on the same drum.
      const apex=(note:Hit|undefined)=>{
        if(!move||!id.startsWith('ending-')||!note||Math.abs(note.time-time)>.38)return;
        const other=moves.get(note.sourceEventId!);
        if(other?.target===move.target&&other.id.startsWith('ending-'))
          return (.035+.0008*(move.strength+other.strength))*Math.min(1,Math.abs(note.time-time)/.24);
      };
      swings.push({time,hand,before,after,accent,move,point,lead,release,up:apex(notes[index+1]),down:apex(notes[index-1])});
    });
  }
  return swings.sort((a,b)=>a.time-b.time);
}

// Use a separate, derived plan for the kit response and shared reach. Never
// pass it to the MIDI interpreter, synthesis, or project serializer.
export function displayPlan(plan:PerformancePlan,moves:Move[]):PerformancePlan{
  if(!moves.length)return plan;
  moves=expandMoves(moves,plan.hits);
  const removed=new Set(moves.filter(m=>m.method!=='layer').map(m=>m.id));
  const hits=plan.hits.filter(h=>!removed.has(h.sourceEventId!));
  const contactEvents=(plan.contactEvents??[]).filter(e=>!removed.has(e.sourceEventId));
  moves.forEach((move,index)=>{
    const {at,hand,target,strength,method}=move,id=displayId(move);
    if(method==='skip'||method==='merge')return;
    if(method==='ghost'||method==='shift'){
      const original=plan.hits.find(h=>h.sourceEventId===id)!;
      const velocity=Math.round(1.27*strength);
      const timing=method==='shift'?{time:at,timeUs:Math.round(at*1e6)}:{};
      hits.push({...original,...timing,velocity});
      for(const e of plan.contactEvents??[])if(e.sourceEventId===id)contactEvents.push({...e,...timing,velocity});
      return;
    }
    const piece=plan.kit.find(p=>p.id===target)!;
    const template=plan.hits.find(h=>h.instrument===target&&h.pieceId===target);
    const point:Vec3=[...(template?.target??piece.position)];
    if(target==='hihat'||target==='openHat'){
      point[1]=piece.position[1]+sampleHihatOpening(plan.hihatMotion,at)*(plan.hihatMotion?.travelMeters??.025);
    }
    const timeUs=Math.round(at*1e6),velocity=Math.round(1.27*strength);
    const hit:Hit={id:-1-index,sourceEventId:id,time:at,timeUs,limb:hand,instrument:target,pieceId:target,
      target:point,velocity,tick:0,track:0,channel:9,note:0,articulation:template?.articulation};
    const event:ContactEvent={version:1,id:'review-'+id,sourceEventId:id,hitId:hit.id,time:at,timeUs,
      velocity,limb:hand,toolPart:'stickTip',role:'primary',pieceId:target,surfaceId:'head',frame:'world',
      localPoint:point,localNormal:[0,1,0],mechanismOffset:[0,0,0],status:'planned'};
    if(hand>=2){
      event.toolPart='sole';event.surfaceId='pedal';
      if(target==='kick'){
        const batter=plan.contactEvents?.find(e=>e.toolPart==='beater'&&e.pieceId==='kick');
        if(batter)contactEvents.push({...batter,id:event.id+'-batter',hitId:hit.id,sourceEventId:id,time:at,timeUs,velocity,limb:hand});
      }
    }
    hits.push(hit);contactEvents.push(event);
  });
  return {...plan,hits:hits.sort((a,b)=>a.time-b.time),contactEvents:contactEvents.sort((a,b)=>a.time-b.time)};
}

// Absolute-time envelopes return to zero at written contacts. Rotate the
// tool about the wrist, keeping the lever and hand orientation in sync.
export function performancePose(pose:Float32Array,swings:Swing[],time:number){
  let out=pose,lo=0,hi=swings.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(swings[mid].time<time-.21)lo=mid+1;else hi=mid;}
  for(let k=lo;k<swings.length&&swings[k].time<=time+.21;k++){
    const {time:at,before,after,hand,accent,move,point}=swings[k];
    const dt=time-at,span=dt<0?before:after;
    const apex=dt<0?swings[k].down:swings[k].up;
    const arc=dt<0?swings[k].lead:swings[k].release;
    if(span<=0||(apex||arc==='clear'?Math.abs(dt)>span+1e-9:Math.abs(dt)>=span)||(!move&&dt===0))continue;
    const i=hand*12,q=57+hand*4,read=(n:number)=>new Vector3().fromArray(pose,i+n);
    const wrist=read(6),tip=read(9),lever=tip.clone().sub(wrist);
    const tool=new Quaternion().fromArray(pose,q);
    const u=Math.abs(dt)/span,envelope=Math.sin(Math.PI*u)**2;
    let direction:Vector3;
    if(move?.method==='skip'){
      // Clear the head with a lifted tip. Keep the authored wrist,
      // return at the neighbours and remove the display contact only.
      direction=lever.clone();
      direction.y+=arc==='clear'?MathUtils.clamp(.15+point[1]-tip.y,0,.15):.15*(1-MathUtils.smoothstep(u,0,1));
      direction.setLength(lever.length());
    }else if(move?.method==='ghost'){
      direction=lever.clone();
      // Soften the rebound, not a rapid reach towards a higher cymbal.
      direction.y-=MathUtils.clamp(tip.y-point[1]-.012,0,.04)*envelope*.78;
      direction.setLength(lever.length());
    }else if(move){
      const root=read(0),elbow=read(3),goal=new Vector3(...point);
      const weight=apex?1:1-MathUtils.smoothstep(u,arc==='bridge'?.50:.04,1);
      const lift=arc==='bridge'?(.04+.0008*move.strength)*envelope:apex?apex*Math.sin(Math.PI*u/2)**2:
        (.035+.00175*move.strength)*envelope*Math.min(1,span/.135);
      goal.y+=lift;
      const aim=goal.clone().sub(root);
      // Steepen the stick only as far as this rig can reach.
      const reach=wrist.distanceTo(elbow)+elbow.distanceTo(root);
      const down=aim.clone();down.y=-.09+lift*1.3;
      for(let j=0;j<10&&aim.clone().sub(down.clone().setLength(lever.length())).length()>reach-.003;j++)down.lerp(aim,.4);
      direction=lever.clone().lerp(down.setLength(lever.length()),weight).setLength(lever.length());
      const end=tip.lerp(goal,weight).sub(direction);
      if(out===pose)out=pose.slice();
      solveBentChain(root,end,[root.distanceTo(elbow),elbow.distanceTo(wrist)],elbow.sub(root)).toArray(out,i+3);
      wrist.copy(end).toArray(out,i+6);
    }else{
      const gain=(dt>0?accent!.bounce:accent!.value)/100;
      const lift=MathUtils.clamp(gain,-1,1.4)*envelope*Math.min(.145,span*1.15);
      if(!lift)continue;
      direction=lever.clone();
      direction.y+=Math.max(lift,-Math.max(0,tip.y-point[1]-.018)*.65);
      direction.setLength(lever.length());
    }
    if(out===pose)out=pose.slice();
    new Quaternion().setFromUnitVectors(lever.normalize(),direction.clone().normalize()).multiply(tool).normalize().toArray(out,q);
    wrist.add(direction).toArray(out,i+9);
  }
  return out;
}
