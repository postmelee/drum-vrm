import { MathUtils, Quaternion, Vector3 } from 'three';
import { sampleHihatOpening } from './contact-events';
import { pedalPitchFromPose } from './kit-mechanisms';
import { pedalToolRotation } from './pedal-frame';
import { solveBentChain } from './rig-humanoid';
import type { Correction } from './performance-analysis';
import type { HihatMotionTrack, KitPiece, PerformancePlan } from './types';

const clamp=MathUtils.clamp;
const amplitude=(velocity:number)=>.35+.65*velocity/127;
type Kick={time:number;lift:number;rebound:number;changed:boolean};
export type PedalTrack={
  kick?:KitPiece;hat?:KitPiece;kicks:Kick[];replaceKick:boolean;
  opening?:HihatMotionTrack;response:Map<number,number>;
};

// Keep the Rust opening endpoints, including explicit short opens. Only
// change the release peak before a foot close, never a hand or control hit.
export function preparePedals(plan:PerformancePlan,edits:Correction):PedalTrack|undefined{
  const accents=new Map(edits.accents.map(a=>[a.id,a]));
  const softened=new Set(edits.moves.filter(m=>(m.method==='ghost'||m.method==='shift')&&m.target==='kick').map(m=>m.id));
  const kicks:Kick[]=[],response=new Map<number,number>();
  const replaceKick=edits.moves.some(m=>m.from==='kick'||m.target==='kick'&&!m.id.startsWith('ending-'));
  let changeKick=replaceKick;
  const hats=new Map<number,{value:number;bounce:number}>();
  for(const h of plan.hits){
    if(h.instrument!=='kick'&&h.instrument!=='pedalHat')continue;
    const added=h.id<0||softened.has(h.sourceEventId!);
    const a=added?undefined:accents.get(h.sourceEventId!);
    if(h.instrument==='kick'&&h.limb===3){
      const gain=clamp((a?.value??0)/100,-1,1.4);
      const rebound=clamp(a?a.bounce/100:added?(h.velocity-75)/75:0,-1,1.4);
      const changed=!!(gain||rebound||added);
      if(changed){changeKick=true;response.set(h.time,rebound);}
      kicks.push({time:h.time,lift:clamp(amplitude(h.velocity)+gain*.43,.15,1.3),rebound,changed});
    }
    if(h.instrument==='pedalHat'&&h.limb===2&&a&&(a.value||a.bounce))hats.set(h.time,a);
  }
  const changes=edits.moves.filter(m=>m.from==='pedalHat'||m.target==='pedalHat');
  if(!changeKick&&!hats.size&&!changes.length)return;
  const track:PedalTrack={kicks:kicks.sort((a,b)=>a.time-b.time),replaceKick,response};
  if(changeKick)track.kick=plan.kit.find(p=>p.id==='kick');
  if(hats.size||changes.length){
    track.hat=plan.kit.find(p=>p.id==='pedalHat');
    let anchors=(plan.hihatMotion?.anchors??[]).map(a=>({...a}));
    const fixed=new Set(plan.hits.filter(h=>h.instrument==='openHat'||h.instrument==='hihat').map(h=>h.time));
    for(const c of plan.controls??[])for(const us of [c.releaseStartTimeUs,c.openTimeUs,c.timeUs])fixed.add(us/1e6);
    const removed=new Set(changes.filter(m=>m.from==='pedalHat').map(m=>m.at));
    for(let i=2;i<anchors.length;i++){
      const start=anchors[i-2],peak=anchors[i-1],end=anchors[i];
      if(end.opening!==0||peak.opening<=0||start.opening!==0||fixed.has(peak.time)||end.time-start.time>.161)continue;
      if(removed.has(end.time)){peak.opening=0;continue;}
      const accent=hats.get(end.time);
      if(!accent)continue;
      peak.opening=clamp(peak.opening+accent.value*.0045,.12,1);
      peak.time+=(end.time-start.time)*.13*clamp(accent.bounce/100,-1,1);
    }
    for(const m of changes){
      if(m.target!=='pedalHat')continue;
      const start=m.at-.16;
      // Only allow a new release in a closed interval. An earlier
      // control or subsequent hand accent must not be overwritten.
      if(sampleHihatOpening(plan.hihatMotion,start)>0||anchors.some(a=>a.time>=start&&a.time<=m.at&&a.opening>0))continue;
      anchors=anchors.filter(a=>a.time<start||a.time>m.at);
      anchors.push({time:start,opening:0},{time:m.at-.08,opening:amplitude(Math.round(m.strength*1.27))},{time:m.at,opening:0});
    }
    track.opening={travelMeters:plan.hihatMotion?.travelMeters??.025,anchors:anchors.sort((a,b)=>a.time-b.time)};
  }
  return track;
}

// Re-evaluate only the affected interval. With a new or removed kick,
// rebuild the preparation window between its neighbours as well.
function kickPitch(track:PedalTrack,t:number){
  const kicks=track.kicks;
  let lo=0,hi=kicks.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(kicks[mid].time<=t)lo=mid+1;else hi=mid;}
  const prev=kicks[lo-1],next=kicks[lo];
  // A new ending must not recompute the last written kick's release or
  // flatten its preparation throughout the rest of the song.
  if(!track.replaceKick&&!prev?.changed&&next?.changed&&next.time-t>.16&&
    (!prev||next.time-prev.time>.32))return;
  if(!track.replaceKick&&!prev?.changed&&!next?.changed)return;
  const interval=prev&&next?next.time-prev.time:Infinity;
  const span=interval<=.32?interval:.16;
  let lift=0;
  if(next&&span>0&&next.time-t<span){
    const u=(next.time-t)/span;
    lift=next.lift*Math.sin(Math.PI*u)**2;
  }
  if(prev?.rebound){
    const release=Math.min(.14,interval*.7),dt=t-prev.time;
    if(dt<release)lift+=prev.rebound*.27*Math.sin(Math.PI*dt/release)**2;
  }
  return -.18*clamp(lift,0,1.3);
}

// Apply before shared retargeting so the board and the attached sole use
// one yawed hinge. Do not stretch the leg or mutate the cached engine pose.
export function pedalPose(pose:Float32Array,track:PedalTrack|undefined,t:number){
  if(!track||pose.length<73)return pose;
  let out=pose;
  function rotate(piece:KitPiece,limb:2|3,pitch:number|undefined){
    if(pitch===undefined)return;
    const delta=pitch-pedalPitchFromPose(pose,limb);
    if(Math.abs(delta)<1e-7)return;
    const i=12*limb,q=57+4*limb;
    const read=(n:number)=>new Vector3().fromArray(pose,i+n);
    const root=read(0),knee=read(3),ankle=read(6),sole=read(9);
    const tool=new Quaternion().fromArray(pose,q);
    const lever=sole.sub(ankle).applyQuaternion(tool.clone().invert());
    tool.multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),delta)).normalize();
    const board=pedalToolRotation(piece,[0,0,0,1]);
    const offset=new Vector3(0,.012,.13);
    const hinge=new Vector3(...piece.position).sub(offset.clone().applyQuaternion(board));
    const point=hinge.add(offset.applyQuaternion(pedalToolRotation(piece,[0,0,0,1],pitch)));
    const end=point.sub(lever.applyQuaternion(tool));
    const bend=solveBentChain(root,end,[root.distanceTo(knee),knee.distanceTo(ankle)],knee.sub(root));
    if(out===pose)out=pose.slice();
    bend.toArray(out,i+3);end.toArray(out,i+6);end.add(lever).toArray(out,i+9);tool.toArray(out,q);
  }
  if(track.kick)rotate(track.kick,3,kickPitch(track,t));
  if(track.hat)rotate(track.hat,2,-.18*sampleHihatOpening(track.opening,t));
  return out;
}
