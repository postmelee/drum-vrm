import { Box3, Group, Mesh, Object3D, Quaternion, type Vector3 } from 'three';
import type { MToonMaterial, VRM, VRMHumanBoneName as Bone } from '@pixiv/three-vrm';
import { solveBentChain } from '../rig-humanoid';
import { studioShading } from '../vrm-materials';
import { loadLocalVRM } from '../vrm-import';
import { turn, v } from './space';
import type { Phrasing } from './phrasing';

export type Placement = { x: number; z: number; yaw: number };
import { STAGE_FLOOR } from './venue';
export const FLOOR = STAGE_FLOOR;

export function enableShadows(root: Object3D) {
  root.traverse(o => {
    if (!(o instanceof Mesh)) return;
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    o.castShadow = materials.some(m => !m.isOutline && (!m.transparent || m.alphaTest > 0.25));
    if (!(o as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) o.receiveShadow = true;
  });
}
// Keep authored albedo, shade maps and expressions. Roll off white paint
// and use the room key and rim directions on flat legacy toon surfaces.
export function liveLight(vrm: VRM) {
  for (const material of vrm.materials ?? []) {
    const m = material as MToonMaterial;
    if (!m.isMToonMaterial || m.isOutline) continue;
    const marker = 'vec3 viewDir = normalize( vViewPosition );';
    m.fragmentShader = m.fragmentShader.replace(
      marker,
      marker +
        `
      #if NUM_DIR_LIGHTS >= 2
        float keySurface = smoothstep(-.38,.92,dot(normal,directionalLights[0].direction));
        float sideSurface = smoothstep(-.12,.86,dot(normal,directionalLights[1].direction));
        float edge = pow(1.-max(0.,dot(viewDir,normal)), 2.0);
        vec3 warm = vec3(.32,.31,.39)+keySurface*vec3(.55,.45,.37);
        vec3 cool = sideSurface*vec3(.08,.17,.23);
        vec3 cloth = material.diffuseColor*(warm+cool);
        col=mix(cloth,min(material.diffuseColor,col),.27)
          + edge*(vec3(.17,.078,.048)*keySurface+vec3(.08,.26,.38)*sideSurface);
      #endif
    `,
    );
    m.needsUpdate = true;
  }
}
export async function actor(data: Uint8Array<ArrayBuffer>) {
  const { vrm, info } = await loadLocalVRM(new File([data], 'player.vrm'));
  if (info.missing.length) throw Error('Missing required bones: ' + info.missing.join(', '));
  studioShading(vrm)(true);
  if (vrm.lookAt) vrm.lookAt.autoUpdate = false;
  // A long rest-bound hair mesh must not disappear when the head turns.
  vrm.scene.traverse(o => {
    if (o instanceof Mesh) o.frustumCulled = false;
  });
  enableShadows(vrm.scene);
  return { vrm, name: info.name };
}

// Transport the twist relative to the bent forearm. The fretting
// hand wraps around the neck, centring its twist near a half turn.
// A shortest-arc interpolation from zero has a seam at that pose.
// The sine of the relative twist is invariant to quaternion sign.
export function frettingForearm(neutral: Quaternion, aligned: Quaternion, axis: Vector3) {
  const residual = aligned.clone().invert().multiply(neutral);
  const sin = 2 * residual.w * (axis.x * residual.x + axis.y * residual.y + axis.z * residual.z);
  const share = 0.23 * (Math.PI - sin);
  return aligned.clone().multiply(new Quaternion().setFromAxisAngle(axis, share));
}

// Keep both interphalangeal joints bending in the same plane. Applying
// the original pole twice reverses the last joint when the fingertip
// passes behind the middle joint during a tight curl.
export function distalPole(root: Vector3, middle: Vector3, tip: Vector3, pole: Vector3) {
  const normal = tip.clone().sub(root).cross(pole);
  return normal.cross(tip.clone().sub(middle)).normalize();
}

export type Side = 'left' | 'right';
export const sides = ['left', 'right'] as const;
type Joint = Object3D;
type Limb = { a: Joint; b: Joint; end: Joint; axes: [Vector3, Vector3]; lengths: [number, number] };
type Digit = { limb: Limb; tip: number; offset: Vector3 };

/** Work in the musician's own coordinates. Only the placement node moves the
 * whole body into the room. All rotations below are absolute, including seeks. */
export class PlayerRig {
  readonly root = new Group();
  readonly arms: Record<Side, Limb>;
  readonly legs: Record<Side, Limb>;
  readonly fingers: Record<Side, Digit[]>;
  readonly restHips: Vector3;
  readonly footY: number;
  readonly head: Joint;
  readonly hips: Joint;
  readonly sideQ = new Quaternion();
  readonly hipHeight: number;
  readonly fingerWidth: number;
  readonly handLength: number;
  readonly shoulder: Vector3;
  readonly armLength: number;
  readonly v0: number;
  private readonly hair: { joint: Joint; weight: number }[] = [];
  private frets = false;
  private hairLag = 0;
  private hairRoll = 0;
  reachError = 0;
  tipError = 0;
  pinchError = 0;

  constructor(
    readonly vrm: VRM,
    slot: Placement,
    readonly seed: number,
  ) {
    vrm.humanoid.resetNormalizedPose();
    vrm.update(0);
    this.root.add(vrm.scene);
    this.root.updateMatrixWorld(true);
    const floor = new Box3().setFromObject(vrm.scene, true).min.y;
    const limb = (a: Joint, b: Joint, end: Joint): Limb => {
      const ab = b.getWorldPosition(v()).sub(a.getWorldPosition(v()));
      const bc = end.getWorldPosition(v()).sub(b.getWorldPosition(v()));
      return { a, b, end, lengths: [ab.length(), bc.length()], axes: [ab.normalize(), bc.normalize()] };
    };
    const both = <T>(get: (s: Side) => T) => ({ left: get('left'), right: get('right') });
    this.arms = both(s => limb(this.node(s + 'UpperArm'), this.node(s + 'LowerArm'), this.node(s + 'Hand')));
    this.legs = both(s => limb(this.node(s + 'UpperLeg'), this.node(s + 'LowerLeg'), this.node(s + 'Foot')));
    this.fingers = both(s =>
      ['Thumb', 'Index', 'Middle', 'Ring', 'Little'].map(f => {
        const joint = (suffix: string) => this.node(s + f + suffix);
        const chain =
          f === 'Thumb'
            ? limb(joint('Metacarpal'), joint('Proximal'), joint('Distal'))
            : limb(joint('Proximal'), joint('Intermediate'), joint('Distal'));
        return {
          limb: chain,
          tip: chain.lengths[1] * (f === 'Thumb' ? 0.79 : 0.83),
          offset: chain.a.getWorldPosition(v()).sub(this.arms[s].end.getWorldPosition(v())),
        };
      }),
    );
    this.head = this.node('head');
    const headBone = vrm.humanoid.getRawBoneNode('head');
    const springBones = new Set([...(vrm.springBoneManager?.joints ?? [])].map(x => x.bone));
    for (const joint of springBones) {
      let depth = 0;
      for (let n = joint.parent; n; n = n.parent) {
        if (n === headBone) {
          this.hair.push({ joint, weight: 0.52 * Math.pow(0.49, depth) });
          break;
        }
        if (springBones.has(n)) depth++;
      }
    }
    this.hips = this.node('hips');
    this.restHips = this.hips.position.clone();
    this.hipHeight = this.restHips.y - floor;
    this.footY = this.legs.left.end.getWorldPosition(v()).y - floor;
    this.v0 = floor;
    this.fingerWidth = this.fingers.left[1].offset.distanceTo(this.fingers.left[4].offset);
    this.handLength = this.fingers.left[2].offset.length();
    this.armLength = this.arms.left.lengths.reduce((a, b) => a + b);
    this.shoulder = this.arms.left.a.getWorldPosition(v()).add(v(0, -floor, 0));
    this.place(slot);
  }
  place(slot: Placement) {
    this.root.position.set(slot.x, FLOOR, slot.z);
    this.root.rotation.y = slot.yaw;
    this.sideQ.copy(this.root.quaternion).invert();
    this.root.updateMatrixWorld(true);
  }
  node(key: string) {
    const n = this.vrm.humanoid.getNormalizedBoneNode(key as Bone);
    if (!n) throw Error('Missing performer joint ' + key);
    return n;
  }
  local(n: Joint) {
    return n.getWorldPosition(v()).sub(this.root.position).applyQuaternion(this.sideQ);
  }
  world(p: Vector3) {
    return p.clone().applyQuaternion(this.root.quaternion).add(this.root.position);
  }
  orient(n: Joint, q: Quaternion) {
    n.quaternion
      .copy(n.parent!.getWorldQuaternion(new Quaternion()).invert())
      .multiply(this.root.quaternion)
      .multiply(q);
  }
  aim(n: Joint, rest: Vector3, dir: Vector3) {
    this.orient(n, new Quaternion().setFromUnitVectors(rest, dir.normalize()));
  }
  solve(chain: Limb, target: Vector3, pole: Vector3, end: Quaternion) {
    const start = this.local(chain.a),
      dest = target.clone();
    const side = chain === this.arms.left ? 'left' : chain === this.arms.right ? 'right' : undefined;
    if (this.frets && side) {
      // The elbow can travel around the shoulder-to-wrist axis. Start
      // with its outward pole, then favour the line of this actual palm.
      const axis = dest.clone().sub(start).normalize();
      const knuckle = this.fingers[side][2].offset.clone().applyQuaternion(end).normalize();
      const roll = pole.clone().projectOnPlane(axis);
      if (roll.lengthSq() > 1e-6)
        pole = roll.normalize().addScaledVector(knuckle, side === 'left' ? -0.66 : -0.68);
    }
    const elbow = solveBentChain(start, dest, chain.lengths, pole);
    this.aim(chain.a, chain.axes[0], elbow.clone().sub(start));
    const forearm = dest.clone().sub(elbow).normalize();
    const neutral = new Quaternion().setFromUnitVectors(chain.axes[1], forearm);
    if (chain === this.arms.left || chain === this.arms.right) {
      const aligned = new Quaternion()
        .setFromUnitVectors(chain.axes[1].clone().applyQuaternion(end), forearm)
        .multiply(end);
      if (this.frets && chain === this.arms.left)
        neutral.copy(frettingForearm(neutral, aligned, chain.axes[1]));
      else neutral.slerp(aligned, 0.77);
    }
    this.orient(chain.b, neutral);
    this.orient(chain.end, end);
    this.reachError = Math.max(this.reachError, target.distanceTo(dest));
  }

  /** Three phalanges. A softer distal curl leaves length for a distant key.
   * A barre straightens both distal links and lays their pads along the neck. */
  digit(side: Side, index: number, target: Vector3, pole: Vector3, barre = 0) {
    const { limb: l, tip } = this.fingers[side][index];
    const root = this.local(l.a),
      [a, b] = l.lengths;
    const aim = target.clone(),
      dist = aim.distanceTo(root);
    const curled = this.frets && index > 0;
    const length = a + b + tip;
    const slack = Math.max(0, length - dist);
    const flex = curled ? 1 - Math.exp(-slack / (length * 0.25)) : Math.min(1, slack / 0.011);
    const curl = (index === 0 ? 0.4 : 0.76) * flex * (1 - Math.min(1, barre / 0.012));
    const bc = Math.sqrt(b * b + tip * tip + 2 * b * tip * Math.cos(curl));
    const middle = solveBentChain(root, aim, [a, bc], pole);
    const last = solveBentChain(middle, aim, [b, tip], curled ? distalPole(root, middle, aim, pole) : pole);
    // Transport each local bend from its parent. A rest-space shortest
    // arc at each segment would twist the nail independently of the palm.
    const bend = (joint: Joint, rest: Vector3, dir: Vector3) => {
      const q = this.sideQ.clone().multiply(joint.parent!.getWorldQuaternion(new Quaternion()));
      this.orient(
        joint,
        new Quaternion().setFromUnitVectors(rest.clone().applyQuaternion(q), dir.normalize()).multiply(q),
      );
    };
    bend(l.a, l.axes[0], middle.clone().sub(root));
    bend(l.b, l.axes[1], last.clone().sub(middle));
    bend(l.end, l.axes[1], aim.clone().sub(last));
    return this.local(l.end).addScaledVector(aim.clone().sub(last).normalize(), tip);
  }
  begin(
    t: number,
    beat: number,
    energy: number,
    accent: number,
    lean: number,
    voice = 0,
    anchor = 0,
    phrase?: Phrasing,
    stance?: Vector3,
  ) {
    const playingStrings = (this.frets = !!phrase);
    this.reachError = this.tipError = 0;
    const h = this.vrm.humanoid;
    h.resetNormalizedPose();
    const s = this.seed,
      phase = beat * Math.PI * 2 - 0.25 + s * 0.23;
    const lift = phrase
      ? phrase.drive * 0.67 + 0.18 * phrase.kick + 0.19 * phrase.start
      : energy * (0.6 + 0.4 * Math.sin(phase * 0.125 + s));
    const slow = 0.79 * Math.sin(phase * 0.125 + s) + 0.3 * Math.sin(phase / 19 + 2 * s);
    const sway = phrase?.sway ?? slow * (0.023 + 0.037 * energy) * (1 - anchor * 0.73);
    const bob =
      Math.cos(phase - 0.5) * (0.003 + 0.009 * energy) -
      0.009 * accent -
      0.008 * energy * Math.sin(phase * 0.25 + s);
    const drop = 0.059 - (phrase?.lower ?? bob - 0.009 * Math.sin(phase * 0.5 + s));
    const advance = phrase
      ? 0.009 * phrase.breath + 0.005 * phrase.drive + 0.003 * phrase.start
      : 0.033 * anchor + 0.014 * Math.sin(phase * 0.25 + s);
    const hipTurn = phrase
      ? 0.051 * phrase.balance - 0.026 * phrase.lean + 0.02 * phrase.breath
      : 0.056 * Math.sin(phase * 0.125 + s);
    this.hips.position.copy(this.restHips).add(v(sway, -drop - this.v0, advance));
    if (stance) this.hips.position.add(stance);
    this.hips.quaternion.copy(turn(0.032, hipTurn, (-0.042 * sway) / 0.05));
    const spine = this.node('spine'),
      chest = h.getNormalizedBoneNode('chest') ?? spine;
    // Bring the picking shoulder forward when wearing a strap. Counter
    // part of the torso tilt at the neck to keep the gaze on the board.
    const incline = phrase ? 0.171 + 0.023 * phrase.start + 0.016 * phrase.kick : 0;
    const spineTurn = phrase
      ? 0.036 * phrase.stress + 0.024 * phrase.balance - 0.029 * phrase.lean
      : Math.sin(phase * 0.25) * 0.039;
    const chestTurn = phrase
      ? 0.155 + 0.048 * phrase.balance + 0.057 * phrase.stress + 0.034 * phrase.lean
      : 0.087 * Math.sin(phase * 0.125 - s);
    spine.quaternion.multiply(turn(0.019 + incline + lift * 0.058 + 0.033 * accent, spineTurn, -sway * 0.9));
    chest.quaternion.multiply(turn(0.014 + 0.5 * incline + lift * 0.024, chestTurn + lean * 0.06, sway * 0.52));
    const drive = phrase?.drive ?? energy * (0.68 + 0.32 * Math.cos(phase / 12 + s));
    const nod =
      phrase?.nod ??
      0.042 * Math.cos(phase * 0.5 - s) + (0.1 * drive + 0.025) * Math.cos(phase + 0.44) + 0.043 * accent;
    this.head.quaternion.copy(
      turn(
        lean * 0.38 - incline * 1.24 + nod - 0.11 * voice,
        lean * 0.45 +
          (phrase ? 0.08 * phrase.lean - 0.094 * phrase.balance : 0.14 * Math.sin(phase * 0.125 + s * 0.75)),
        phrase
          ? -0.06 * phrase.balance - 0.037 * phrase.stress + 0.03 * phrase.breath
          : -0.067 * Math.sin(phase * 0.25 + s),
      ),
    );
    // Bounded phase lag on authored head springs, with no accumulated
    // state. Decay by chain depth so long hair cannot multiply the angle.
    this.hairLag = (drive * 0.082 + 0.018) * Math.sin(phase + 0.17) + 0.012 * Math.sin(phase * 0.5 - s);
    this.hairRoll = 0.027 * Math.cos(phase * 0.25 + s) + 0.018 * Math.cos(phase * 0.125 + s * 0.75);
    for (const side of sides) {
      const sign = side === 'left' ? 1 : -1;
      const n = h.getNormalizedBoneNode((side + 'Shoulder') as Bone);
      n?.quaternion.copy(
        turn(
          0,
          -sign * ((playingStrings && sign < 0 ? 0.634 : 0.18) + 0.047 * lift),
          sign * (-0.055 + 0.069 * accent + (phrase && sign < 0 ? 0.046 * phrase.stress : 0)),
        ),
      );
      const foot = v(sign * (0.17 + 0.016 * Math.sin(s)), this.footY, sign * 0.086 - 0.035);
      this.solve(this.legs[side], foot, v(0.22 * sign, 0, 1), turn(0, 0.18 * sign, 0));
    }
    const face = this.vrm.expressionManager;
    face?.resetValues();
    const blink = (t + s * 0.641) % (3.14 + 0.31 * Math.sin(s));
    face?.setValue('blink', 1 - Math.min(1, Math.abs(blink - 0.076) / 0.068));
    face?.setValue('happy', 0.053 + energy * 0.075);
    face?.setValue('angry', 0.085 * accent + 0.05 * energy);
    face?.setValue('aa', voice * 0.77);
    face?.setValue('oh', voice * 0.27 * (1 + Math.sin(7.6 * t)));
    face?.setValue('ih', voice * 0.24 * (1 + Math.cos(12 * t)));
    if (this.vrm.lookAt) {
      this.vrm.lookAt.yaw = -lean * 10 + 4 * Math.sin(phase * 0.125);
      this.vrm.lookAt.pitch = -lean * 9;
    }
    return { sway, drop, phase };
  }
  finish() {
    this.vrm.springBoneManager?.reset();
    this.vrm.update(0);
    for (const { joint, weight } of this.hair)
      joint.quaternion.multiply(turn(this.hairLag * weight, 0, this.hairRoll * weight));
  }
}
