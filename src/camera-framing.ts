import { Line3, Spherical, Vector3 } from 'three';
import type { SceneViewState } from './scene';
import type { KitPiece, RigProfile, Vec3 } from './types';
import type { Lens, Shot } from './camera-track';

// Portrait playback can crop the sides. Hold one scale through the cut so
// stick strokes and moving cymbals never cause the framing to pump.
export const viewingScale: Readonly<Record<Lens,number>> = {
  wide:1.68, hero:1.25, left:1.4, right:1.32, face:1.26, high:1.2,
  snare:1.12, fill:1.34, pedal:1.2, down:1.44, rear:1.36, front:1.22,
};

// Mobile wide shots can fill more of the portrait stage. Leave extra
// space around the sticks and outer cymbals on tighter angles.
export const mobileViewingScale: Readonly<Record<Lens,number>> = {
  wide:1.88, hero:1.21, left:1.49, right:1.37, face:1.18, high:1.16,
  snare:1.02, fill:1.39, pedal:1.08, down:1.42, rear:1.43, front:1.17,
};

// Display space. Reference positions and focus points define directions,
// independent of any score, clock, or character.
const poses: Record<Lens, [number,number,number,number,number,number,number]> = {
  wide: [1.35,2.3,3.86,-.22,.7,.4,35],
  hero: [-.95,2.07,2.56,-.09,1.02,.28,32],
  left: [-2.05,1.9,1.21,0,1.02,.31,32],
  right: [1.96,1.86,.92,0,1.05,.32,33],
  face: [.46,1.55,1.85,0,1.24,.15,26],
  high: [.32,3,.96,0,.76,.44,35],
  snare: [-.21,2.43,.75,0,.78,.48,32],
  fill: [1.12,2.48,-.26,0,.82,.54,38],
  pedal: [-1.47,.32,.19,-.2,.21,.48,28],
  down: [-.9,2.57,1.72,-.08,1,.45,35],
  rear: [-1.4,2.36,-1.23,-.17,.94,.45,33],
  front: [.24,1.95,2.8,-.09,1,.32,32],
};
const display = ([x,y,z]: Vec3) => new Vector3(-x,y,z);
const up = new Vector3(0,1,0);
type Sphere = { center: Vector3; radius: number };

// Solve once per layout. A single correction across the travel keeps the
// camera steady when sticks or sleeves briefly pass through the sight line.
export function frameLenses(body: RigProfile, kit: KitPiece[]) {
  const head = display(body.head);
  const drums = kit.filter(p => !['openHat','pedalHat','kick'].includes(p.id))
    .map(p => ({center:display(p.position), radius:p.radius, id:p.id}));
  const piece = (id: string) => display(kit.find(p => p.id === id)!.position);
  const snare = piece('snare'), kick = piece('kick');
  const toms = drums.filter(p => p.id.startsWith('tom'));
  const tom = toms.reduce((v,p) => v.add(p.center), new Vector3()).divideScalar(toms.length);
  const face = {center:head.clone().addScaledVector(up,.10),radius:.20};
  const chest = {center:display(body.chest), radius:Math.max(.15,body.bodyGeometry?.torso.halfExtents[0] ?? 0)};
  const cache = new Map<Lens, (q:number) => SceneViewState>();
  return (lens:Lens, q:number):SceneViewState => {
    const existing = cache.get(lens);
    if (existing) return existing(q);
    const [x,y,z,a,b,c,fov] = poses[lens];
    const target = new Vector3(a,b,c), offset = new Vector3(x,y,z).sub(target);
    const close = lens === 'face', pedal = lens === 'pedal', hands = lens === 'snare';
    const overhead = lens === 'high' || lens === 'fill' || lens === 'rear';
    const detail = overhead || pedal || hands;
    const shift = head.clone().sub(new Vector3(0,1.46,.14));
    if (pedal) target.add(kick.clone().sub(new Vector3(-.2,.08,.62)));
    else if (hands) target.add(snare.clone().sub(new Vector3(.0756,.825,.631)));
    else if (overhead) target.add(tom.clone().sub(new Vector3(-.16,1,.77)));
    else target.addScaledVector(shift, close ? 1 : .45);
    if (close) target.y += .155;

    const focus = hands ? snare : pedal ? kick : overhead ? tom : head;
    const blockers: Sphere[] = drums.filter(p => p.center.distanceTo(focus) > p.radius + .02);
    if (detail) blockers.push(face,chest);
    const required: Sphere[] = lens === 'wide' ? [...drums,face,{center:kick,radius:.12}]
      : pedal ? [{center:kick,radius:.09}] : hands ? [{center:snare,radius:.19}]
      : overhead ? toms.map(p => ({center:p.center,radius:.08})) : [face];
    const pan = detail ? .082 : close ? .15 : .21;
    const travel = lens === 'wide' ? .18 : detail ? .052 : .095;
    const rise = close ? .043 : detail ? .018 : .081;
    const position = (turn:number, lift:number, t:number) => offset.clone()
      .applyAxisAngle(up, turn + pan*t).multiplyScalar(1 + travel*t)
      .addScaledVector(up, lift + rise*t).add(target);
    let turn = 0, lift = 0, best = Infinity;
    for (const [angle,height] of [[0,0],[-.22,0],[.22,0],[0,.24],[-.4,.22],[.4,.22],[0,.52]]) {
      let cost = Math.abs(angle) + height;
      for (const t of [-.75,0,.75]) {
        const ray = new Line3(position(angle,height,t),focus);
        for (const {center,radius} of blockers) {
          const clearance = ray.closestPointToPoint(center,true,new Vector3()).distanceTo(center) - radius;
          cost += Math.max(0,-clearance)*10;
        }
      }
      if (cost < best) { best = cost; turn = angle; lift = height; }
      if (!cost) break;
    }
    let distance = 0;
    // Fit the subject in the 16:9 safe frame, including both ends of the dolly.
    for (const t of [-.75,0,.75]) {
      const back = position(turn,lift,t).sub(target);
      const length = back.length();
      back.normalize();
      const right = up.clone().cross(back).normalize(), vertical = back.clone().cross(right);
      for (const {center,radius} of required) {
        const v = center.clone().sub(target);
        const span = Math.max(Math.abs(v.dot(vertical))+radius,(Math.abs(v.dot(right))+radius)*9/16);
        distance = Math.max(distance, v.dot(back)+span/Math.tan(fov*Math.PI/360)*1.04-length);
      }
    }
    const at = (t:number): SceneViewState => {
      const eye = position(turn,lift,t);
      eye.addScaledVector(eye.clone().sub(target).normalize(),distance);
      return {view:'stage',position:eye.toArray(),target:target.toArray(),fov,near:.05};
    };
    cache.set(lens,at);
    return at(q);
  };
}

// Interpolate around the focus instead of flying through it on opposite views.
export function cameraAt(shot:Shot, end:number, time:number, frame:ReturnType<typeof frameLenses>):SceneViewState {
  const u = Math.min(1,Math.max(0,(time-shot.start)/(end-shot.start)));
  const ease = u*u*(3-2*u);
  if (!shot.from || !shot.to) return frame(shot.lens,(shot.offset ?? 0) + shot.motion*(.28*u+.72*ease-.5));
  const {from,to} = shot;
  if (!u) return from;
  if (u === 1) return to;
  const polar = (s:SceneViewState) => new Spherical().setFromVector3(new Vector3(...s.position).sub(new Vector3(...s.target)));
  const a = polar(from), b = polar(to);
  const mix = (l:number,r:number) => l+(r-l)*ease;
  const delta = b.theta-a.theta;
  const target = new Vector3(...from.target).lerp(new Vector3(...to.target),ease);
  const eye = new Vector3().setFromSphericalCoords(mix(a.radius,b.radius),mix(a.phi,b.phi),
    a.theta+ease*Math.atan2(Math.sin(delta),Math.cos(delta))).add(target);
  return {view:from.view,position:eye.toArray(),target:target.toArray(),fov:mix(from.fov,to.fov),near:mix(from.near,to.near)};
}
