import { MathUtils, Quaternion, Vector3, type Object3D } from 'three';
import type { VRMHumanoid } from '@pixiv/three-vrm';
import type { BodyGeometry, RigProfile } from './types';
import { FabricSkin, type FabricWeight } from './rig-skin';
import { STICK_PROFILE } from './stick-geometry';

const { clamp, smoothstep: ramp } = MathUtils;
// Smooth positive part with a finite transition either side of contact.
const positive = (x: number, edge: number) => x < -edge ? 0 : x > edge ? x : (x + edge) ** 2 / (4 * edge);

const CUFF_START = .38; // Extension in forearm lengths.

export interface DrapedArm {
  shoulder: Vector3;
  elbow: Vector3;
  wrist: Vector3;
  tip: Vector3;
  butt: Vector3;
}

/** An open sleeve is supported by the forearm, wrist and tool. Gather
 * excess around the wrist and transport each ring along a quadratic bend. */
class Cuff {
  readonly weight: number;
  readonly start: number;
  readonly axis: Vector3;
  readonly exit: Vector3;
  readonly reach: number;
  readonly peer: Vector3;
  readonly split: Vector3;
  readonly shield: Vector3;
  readonly blocker: Vector3;
  private readonly outward: Vector3;
  private readonly sideLoad: number;
  private readonly handleMargin: number;
  private readonly handle = new Vector3();
  private readonly size: number;

  constructor(readonly arm: DrapedArm, other: DrapedArm, readonly length: number, readonly sleeve: number,
    chest: Vector3, rib: number) {
    const { wrist, elbow, tip } = arm;
    this.axis = wrist.clone().sub(elbow);
    const size = Math.max(1e-8, this.axis.length());
    this.size = size;
    this.start = .62 * size;
    this.axis.normalize();
    const aim = tip.clone().sub(wrist).normalize();
    this.weight = ramp(length / size, CUFF_START, .93) * ramp(this.axis.dot(aim), -.55, .05);
    this.exit = aim.lerp(this.axis, .22).normalize();
    this.peer = wrist.clone().sub(other.wrist).normalize();
    this.split = wrist.clone().lerp(other.wrist, .5);
    const shaft = other.tip.clone().sub(other.butt);
    const at = wrist.clone().sub(other.butt).dot(shaft) / Math.max(shaft.lengthSq(), 1e-8);
    this.blocker = other.butt.clone().addScaledVector(shaft, clamp(at, 0, 1));
    this.shield = wrist.clone().sub(this.blocker).normalize();
    const room = ramp(Math.min(wrist.distanceTo(this.blocker), wrist.distanceTo(this.split)), .086, .30);
    const end = wrist.clone().addScaledVector(this.exit, .72 * size).sub(chest);
    // Gather before the open end sweeps back across the seated torso.
    const lap = ramp(Math.hypot(end.x, end.z) - rib, .078, .21);
    this.reach = Math.min(length, (.46 + .34 * room * lap) * size);

    const behind = this.offset.subVectors(wrist, arm.butt).dot(this.axis);
    this.handleMargin = .012 + .040 * ramp(behind, -.018, .064);
    this.outward = arm.butt.clone().sub(chest).setY(0);
    const close = 1 - ramp(this.outward.length() - rib, .095, .156);
    // Keep the waist fold clear along the full handle, even when it
    // points in towards the jacket. Fade out for a head-on approach.
    this.outward.normalize();
    const handle = this.handle.subVectors(tip, arm.butt).normalize();
    this.outward.addScaledVector(handle, -Math.min(0, handle.dot(this.outward)));
    this.sideLoad = close * ramp(this.outward.lengthSq(), .04, .36);
    this.outward.normalize();
  }

  private readonly identity = new Quaternion();
  private readonly tangent = new Vector3();
  private readonly offset = new Vector3();
  private readonly pocket = new Vector3();
  private readonly rim = new Vector3();

  pressBody(point: Vector3, weight: number) {
    const { elbow, wrist } = this.arm;
    const v = this.offset.subVectors(point, elbow), s = v.dot(this.axis);
    if (s <= 0) return;
    v.addScaledVector(this.axis, -Math.min(s, this.size));
    let radius = this.sleeve + .010;
    if (this.weight) {
      const other = this.tangent.subVectors(point, wrist);
      const end = clamp(other.dot(this.exit), 0, this.reach);
      other.addScaledVector(this.exit, -end);
      const mix = this.weight * ramp(v.lengthSq() - other.lengthSq(), -.001, .001);
      v.lerp(other, mix);
      radius += mix * .032 * end / this.reach;
    }
    if (v.lengthSq() >= (radius + .008) ** 2) return;
    const d = v.length();
    if (d < .004) return;
    const push = Math.min(.022, positive(radius - d, .008)) * ramp(s / this.size, 0, .22);
    point.addScaledVector(v, weight * push * ramp(d, .004, .027) / d);
  }

  bend(point: Vector3, weight: number, turn: Quaternion) {
    if (!this.weight || !weight) return;
    const { axis, exit, start, reach, arm: { wrist }, offset, tangent } = this;
    const s = offset.subVectors(point, wrist).dot(axis);
    if (s <= -start) return;
    const t = Math.min(1, (s + start) / (this.length + start)), a = 1 - t;
    const strength = this.weight * ramp(weight, .08, .88) * ramp(t, 0, .16);
    tangent.copy(axis).multiplyScalar(a * start).addScaledVector(exit, t * reach).normalize();
    turn.setFromUnitVectors(axis, tangent);
    offset.addScaledVector(axis, -s).applyQuaternion(turn);
    const rim = this.rim.copy(offset);
    const incoming = start * a * a, outgoing = reach * t * t + Math.max(0, s - this.length);
    // Support the fabric on the side pressed by the handle behind the grip.
    const q = this.pocket.subVectors(this.arm.butt, wrist).addScaledVector(axis, incoming).addScaledVector(exit, -outgoing);
    const height = q.dot(tangent);
    q.addScaledVector(tangent, -height);
    const width = Math.sqrt(q.lengthSq() + .000025);
    const facing = offset.dot(q) / (width * Math.sqrt(offset.lengthSq() + .000025));
    const allowance = positive(width + this.handleMargin - .85 * this.sleeve, .010);
    const pocket = Math.min(.060, allowance) * ramp(facing, -.35, .66) * (1 - ramp(Math.abs(height), .021, .080));
    offset.addScaledVector(q, pocket / width);
    offset.add(wrist).addScaledVector(axis, -incoming).addScaledVector(exit, outgoing);
    // The jacket flares below the chest. Press the inner edge of the
    // pocket towards the grip as the handle sweeps past the waist.
    if (this.sideLoad) {
      q.subVectors(offset, this.arm.butt);
      const close = this.sideLoad * (1 - ramp(q.lengthSq(), .066 ** 2, .135 ** 2));
      const excess = positive(-.018 - q.dot(this.outward), .012);
      offset.addScaledVector(this.outward, close * Math.min(.042, excess));
    }
    // A narrow opening needs room around the section ahead of the butt.
    q.subVectors(offset, this.arm.butt);
    const along = q.dot(this.handle);
    if (along > -.004) {
      rim.addScaledVector(this.handle, -rim.dot(this.handle));
      const size = Math.sqrt(rim.lengthSq() + .000025);
      const pressure = positive(.013 - q.dot(rim) / size, .005);
      const gate = ramp(along, -.004, .022) * ramp(size, .008, .029);
      offset.addScaledVector(rim, gate * Math.min(.032, pressure) / size);
    }
    // Keep the opening on this wrist's side of the other sleeve and stick.
    const split = offset.dot(this.peer) - this.split.dot(this.peer);
    offset.addScaledVector(this.peer, .94 * positive(.008 - split, .018));
    const gap = offset.dot(this.shield) - this.blocker.dot(this.shield);
    offset.addScaledVector(this.shield, .94 * positive(.014 - gap, .018));
    point.lerp(offset, strength);
    if (strength < 1) turn.slerp(this.identity, 1 - strength);
  }
}

class Underarm {
  readonly axis: Vector3;
  readonly length: number;
  readonly rib: number;
  readonly radius: number;
  private readonly from = new Vector3();
  private readonly gradient = new Vector3();
  constructor(readonly arm: DrapedArm, body: BodyGeometry, limb: number,
    private readonly up: Vector3, private readonly front: Vector3, private readonly side: Vector3) {
    this.axis = arm.elbow.clone().sub(arm.shoulder);
    this.length = Math.max(1e-8, this.axis.length());
    this.axis.normalize();
    const [x, , z] = body.torso.halfExtents;
    this.rib = clamp((x + z) * .5, this.length * .48, this.length * .72);
    this.radius = .83 * body.armRadii[limb][0];
  }

  // The pressure normal is the gradient of the difference of distances
  // to the rib cage and upper arm. Share compression across both surfaces.
  press(point: Vector3, radial: Vector3, rho: number, torso: number, sleeve: number) {
    if ((!torso && !sleeve) || rho > this.rib + .045) return;
    const { arm, axis, length, radius, from, gradient } = this;
    const station = from.subVectors(point, arm.shoulder).dot(axis), drop = -from.dot(this.up);
    from.addScaledVector(axis, -clamp(station, 0, length));
    const dist = Math.sqrt(from.lengthSq() + .00015);
    if (dist > radius + .043) return;
    gradient.copy(radial).multiplyScalar(1 / rho).addScaledVector(from, -1 / dist);
    const slope = gradient.length();
    if (slope <= .30) return;
    // Preserve the collar in front of the neck. With a broad sleeve the
    // flexible side of the fold must take more of the compression here.
    const lateral = Math.abs(axis.dot(this.side));
    const collar = ramp(lateral, .12, .25) * ramp(radius / length, .265, .32) * (1 - ramp(drop / length, .13, .30))
      * ramp(radial.dot(this.front) / length, .18, .32)
      * (1 - ramp(Math.abs(radial.dot(this.side)) / length, .45, .65));
    const toward = ramp(sleeve, .18, .79) * (1 - ramp(rho - this.rib, .007, .040)) * (1 - ramp(dist - radius, .015, .043));
    const away = ramp(torso, .18, .79) * (1 - ramp(dist - radius, .010, .042)) * (1 - ramp(rho - this.rib, .015, .045));
    const difference = (rho - this.rib) - (dist - radius);
    const allowance = .017 - .0045 * ramp(radius / length, .22, .32)
      + .007 * (1 - ramp(lateral, .08, .24));
    const pressure = toward * positive((allowance - difference + .115 * length * collar) / slope, .010)
      - away * positive((allowance + difference - .22 * length * collar) / slope, .010);
    const push = clamp(.97 * pressure, -Math.max(.24 * this.rib, .55 * radius), .55 * radius);
    const fade = ramp(station / length, -.02, .17) * ramp(slope, .30, .85);
    point.addScaledVector(gradient, push * fade / slope);
    // A raised arm bunches the front of a broad collar. Move both edges
    // together to keep the rim supported while the inside is compressed.
    const bunch = ramp(axis.dot(this.front), .15, .68) * collar * fade
      * (1 - ramp(dist - radius, .014, .043)) * (1 - ramp(rho - this.rib, .014, .045));
    point.addScaledVector(this.front, .048 * length * bunch * ramp(sleeve + torso, .04, .55));
  }
}

export class DrapeField {
  private readonly folds: Underarm[];
  private readonly cuffs: Cuff[];
  private readonly up: Vector3;
  private readonly radial = new Vector3();
  constructor(private readonly chest: Vector3, turn: Quaternion, arms: DrapedArm[],
    body: BodyGeometry, extensions: readonly [number, number]) {
    this.up = new Vector3(0, 1, 0).applyQuaternion(turn);
    const front = new Vector3(0, 0, 1).applyQuaternion(turn), side = new Vector3(1, 0, 0).applyQuaternion(turn);
    this.folds = arms.map((arm, l) => new Underarm(arm, body, l, this.up, front, side));
    this.cuffs = arms.map((arm, l) => new Cuff(arm, arms[1 - l], extensions[l], body.armRadii[l][1], chest, this.folds[l].rib));
  }

  deform(point: Vector3, w: FabricWeight, turn: Quaternion) {
    if (w.torso || w.leftUpper || w.rightUpper) {
      if (w.torso) {
        const weight = ramp(w.torso, .1, .72);
        this.cuffs[0].pressBody(point, weight);
        this.cuffs[1].pressBody(point, weight);
      }
      this.radial.subVectors(point, this.chest);
      this.radial.addScaledVector(this.up, -Math.min(this.radial.dot(this.up), .032));
      const rho = Math.sqrt(this.radial.lengthSq() + .0001);
      this.folds[0].press(point, this.radial, rho, w.torso, w.leftUpper);
      this.folds[1].press(point, this.radial, rho, w.torso, w.rightUpper);
    }
    if (w.leftLower) this.cuffs[0].bend(point, w.leftLower, turn);
    if (w.rightLower) this.cuffs[1].bend(point, w.rightLower, turn);
  }
}

export class SleeveDrape {
  private readonly skin: FabricSkin;
  constructor(root: Object3D, private readonly humanoid: VRMHumanoid, private readonly extensions: readonly [number, number],
    profile: RigProfile, springs?: ReadonlySet<Object3D>) {
    const cuffs = extensions.some((x, i) => x > CUFF_START * profile.lengths[i][1]);
    this.skin = new FabricSkin(root, humanoid, cuffs, profile.lengths.slice(0, 2).map(lengths => lengths[0]), springs);
  }

  apply(turn: Quaternion, body: BodyGeometry, tools: { contact: Object3D; stick?: Object3D }[]) {
    const node = this.humanoid.getRawBoneNode('upperChest') ?? this.humanoid.getRawBoneNode('chest');
    if (!node || !tools[0].stick || !tools[1].stick) return this.reset();
    const arms = (['left', 'right'] as const).map((side, l) => ({
      shoulder: this.humanoid.getRawBoneNode(`${side}UpperArm`)!.getWorldPosition(new Vector3()),
      elbow: this.humanoid.getRawBoneNode(`${side}LowerArm`)!.getWorldPosition(new Vector3()),
      wrist: this.humanoid.getRawBoneNode(`${side}Hand`)!.getWorldPosition(new Vector3()),
      tip: tools[l].contact.getWorldPosition(new Vector3()),
      butt: tools[l].stick!.localToWorld(new Vector3(0, 0, -STICK_PROFILE.buttLength)),
    }));
    this.skin.apply(new DrapeField(node.getWorldPosition(new Vector3()), turn, arms, body, this.extensions));
  }

  reset() { this.skin.reset(); }
  dispose() { this.skin.dispose(); }
}
