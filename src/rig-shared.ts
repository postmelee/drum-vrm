import { MathUtils, Quaternion, Vector3 } from 'three';
import {
  NativeHumanoidRigAdapter, solveBentChain,
  type HumanoidCalibration, type HumanoidRigAdapter,
} from './rig-humanoid';
import { RIG_POSE_FLOATS, type Hit, type KitPiece, type PerformancePlan, type RigProfile } from './types';

/** Bring a shorter model a little closer without moving the planned kit,
 * changing the stored seat, rescaling the character or searching the score. */
function modelSeat(seat: HumanoidCalibration, source: RigProfile, body: RigProfile): HumanoidCalibration {
  const armReach = (p: RigProfile) => (p.lengths[0][0] + p.lengths[0][1] + p.lengths[1][0] + p.lengths[1][1]) / 2;
  const shoulderDepth = (p: RigProfile) => (p.roots[0][2] + p.roots[1][2]) / 2 - p.pelvis[2];
  const advance = .5 * (armReach(source) - armReach(body)) + shoulderDepth(source) - shoulderDepth(body);
  return { ...seat, seatForward: Math.min(.5, seat.seatForward + MathUtils.clamp(advance, 0, .12)) };
}

/** Smallest rotation of a link around its root to put its end within the
 * given distance of the target. The returned vector encodes axis × radians. */
function reachSwing(target: Vector3, link: Vector3, radius: number, limit: number) {
  if (target.distanceToSquared(link) <= radius * radius) return new Vector3();
  const axis = link.clone().cross(target);
  if (axis.lengthSq() < 1e-14) return new Vector3();
  const cosine = (target.lengthSq() + link.lengthSq() - radius * radius) / (2 * target.length() * link.length());
  const angle = link.angleTo(target) - Math.acos(MathUtils.clamp(cosine, -1, 1));
  return axis.normalize().multiplyScalar(MathUtils.clamp(angle, 0, limit));
}

/** Calculate a bounded lean for each half of the kit once, at calibration.
 * Use the smooth torso turn for timing. Following the moving tips instead
 * would throw the whole upper body toward a distant cymbal at impact. */
function sideLeans(body: RigProfile, kit: readonly KitPiece[]) {
  const leans = [new Vector3(), new Vector3()];
  if (!body.torsoPivot) return leans;
  const pivot = new Vector3(...body.torsoPivot);
  for (const piece of kit) {
    const instrument = piece.instrument ?? piece.id;
    if (instrument === 'kick' || instrument === 'pedalHat') continue;
    const side = piece.position[0] < body.pelvis[0] ? 0 : 1;
    const shoulder = new Vector3(...body.roots[side]).sub(pivot);
    const target = new Vector3(...piece.position).sub(pivot);
    const offset = new Vector3(...body.gripOffsets[side]).add(new Vector3(...body.tipOffsets[side]));
    const [a, b] = body.lengths[side];
    const lean = reachSwing(target, shoulder, .9 * (a + b + offset.length()), .32);
    if (lean.lengthSq() > leans[side].lengthSq()) leans[side] = lean;
  }
  return leans;
}

// A hand can be assigned to the far side while the native torso barely
// turns. Index those assignments once for all skins of a committed plan.
const crossings = new WeakMap<PerformancePlan, Hit[]>();
const LEAN_SECONDS = .22;
function crossReach(body: RigProfile, plan: PerformancePlan, time: number) {
  if (!body.torsoPivot) return;
  let hits = crossings.get(plan);
  if (!hits) {
    hits = plan.hits.filter(h => (h.limb === 0 && h.target[0] > 0) || (h.limb === 1 && h.target[0] < 0))
      .sort((a, b) => a.time - b.time);
    crossings.set(plan, hits);
  }
  let lo = 0, hi = hits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (hits[mid].time < time - LEAN_SECONDS) lo = mid + 1;
    else hi = mid;
  }
  // Ease in ahead of the strike and out afterwards. Avoid a sudden torso
  // jump from following the moving stick tip during a fast rebound.
  const sum = new Vector3();
  let weight = 0;
  for (let i = lo; i < hits.length && hits[i].time <= time + LEAN_SECONDS; ++i) {
    const hit = hits[i], side = hit.limb!;
    const pivot = new Vector3(...body.torsoPivot);
    const offset = new Vector3(...body.gripOffsets[side]).add(new Vector3(...body.tipOffsets[side]));
    const [a,b] = body.lengths[side];
    const lean = reachSwing(new Vector3(...hit.target).sub(pivot), new Vector3(...body.roots[side]).sub(pivot),
      .985 * (a + b + offset.length()), .4);
    if (!lean.lengthSq()) continue;
    const w = 1 - MathUtils.smoothstep(Math.abs(hit.time - time), 0, LEAN_SECONDS);
    sum.addScaledVector(lean, w);
    weight += w;
  }
  return weight ? sum.divideScalar(Math.max(weight, 1)) : undefined;
}

/** Turn the wrist-to-tip vector toward the shoulder-to-tip ray just enough
 * for the wrist to enter the arm's reach sphere. The minimum swing keeps the
 * source roll. A 30° cap leaves real misses visible on extreme proportions. */
function accommodateGrip(target: Vector3, offset: Vector3, rotation: Quaternion, reach: number) {
  const axis = reachSwing(target, offset, .985 * reach, Math.PI / 6);
  const angle = axis.length();
  if (!angle) return;
  const swing = new Quaternion().setFromAxisAngle(axis.normalize(), angle);
  rotation.premultiply(swing);
  offset.applyQuaternion(swing);
}

/** Transport the native elbow/knee bend instead of choosing a new plane from
 * the avatar's rest pose. The answer has no preceding-frame dependency. */
function bendPole(pose: Float32Array, limb: number, direction: Vector3, source: RigProfile) {
  const i = limb * 12;
  const origin = new Vector3().fromArray(pose, i);
  const axis = new Vector3().fromArray(pose, i + 6).sub(origin).normalize();
  const bend = new Vector3().fromArray(pose, i + 3).sub(origin);
  bend.addScaledVector(axis, -axis.dot(bend));
  if (bend.lengthSq() < 1e-10 || direction.lengthSq() < 1e-10) return new Vector3(...source.bendPoles[limb]);
  return bend.applyQuaternion(new Quaternion().setFromUnitVectors(axis, direction.normalize()));
}

/** Adapt the presentation only. Target fields are copied verbatim even if
 * the chain saturates, so attached-marker inspection reports the residual. */
function attachPose(pose: Float32Array, source: RigProfile, body: RigProfile, leans: Vector3[], cross?: Vector3) {
  if (![73, RIG_POSE_FLOATS].includes(pose.length) || !pose.every(Number.isFinite)) throw new Error('Humanoid pose requires 73 or 77 finite floats.');
  const result = pose.slice();
  const torso = pose.length === 77 ? new Quaternion().fromArray(pose, 73) : new Quaternion();
  if (pose.length === 77) {
    const facing = new Vector3(0, 0, 1).applyQuaternion(torso);
    const yaw = Math.atan2(facing.x, facing.z), lean = leans[yaw < 0 ? 0 : 1];
    const turn = lean.clone().multiplyScalar(MathUtils.smoothstep(Math.abs(yaw), 0, .1));
    if (cross) turn.add(cross);
    const angle = Math.min(.4, turn.length());
    if (angle > 0) torso.premultiply(new Quaternion().setFromAxisAngle(turn.normalize(), angle));
    torso.toArray(result, 73);
  }
  const translation = new Vector3().fromArray(pose, 48).sub(new Vector3(...source.pelvis));
  for (const [i, key] of (['pelvis', 'chest', 'head'] as const).entries()) {
    for (let j = 0; j < 3; j++) result[48 + i * 3 + j] += body[key][j] - source[key][j];
  }
  for (let limb = 0; limb < 4; limb++) {
    const i = limb * 12, q = 57 + limb * 4;
    const root = new Vector3(...body.roots[limb]);
    if (limb < 2 && body.torsoPivot) {
      const pivot = new Vector3(...body.torsoPivot);
      root.sub(pivot).applyQuaternion(torso).add(pivot);
    }
    root.add(translation);
    const target = new Vector3().fromArray(pose, i + 9);
    const tool = new Quaternion().fromArray(pose, q);
    const offset = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb])).applyQuaternion(tool);
    const lengths = body.lengths[limb];
    if (limb < 2) accommodateGrip(target.clone().sub(root), offset, tool, lengths[0] + lengths[1]);
    const end = target.sub(offset);
    const pole = bendPole(pose, limb, end.clone().sub(root), source);
    const frame = limb < 2 ? body.handFrames?.[limb] : undefined;
    if (frame) {
      // Bias the elbow toward a straight wrist. A weight below 1 keeps the
      // source bend direction dominant even for opposing forearm axes.
      const forward = new Vector3(...frame.forearm).applyQuaternion(new Quaternion(...body.contactRotations[limb]).invert()).applyQuaternion(tool);
      pole.normalize().addScaledVector(forward, -.8);
    }
    const middle = solveBentChain(root, end, lengths, pole);
    root.toArray(result, i); middle.toArray(result, i + 3); end.toArray(result, i + 6);
    tool.toArray(result, q);
  }
  return result;
}

/** The reference owns the planning profile only. The imported model owns the
 * single visible hierarchy, including its hand-local sticks and sole sockets. */
export class SharedHumanoidRigAdapter implements HumanoidRigAdapter {
  private readonly reference = new NativeHumanoidRigAdapter();
  private body?: RigProfile;
  private leans: Vector3[] = [];
  private detached = false;
  readonly model: HumanoidRigAdapter;

  constructor(model: HumanoidRigAdapter) {
    this.model = model;
  }
  get root() { return this.model.root; }
  describeRig() { return this.reference.describeRig(); }
  calibrate(kit: readonly KitPiece[]) { return this.reference.calibrate(kit); }
  getProfile() { return this.reference.getProfile(); }
  getCalibration() { return this.reference.getCalibration(); }
  getAutomaticCalibration(kit?: readonly KitPiece[]) { return this.reference.getAutomaticCalibration(kit); }
  measureCalibration(value: HumanoidCalibration, kit: readonly KitPiece[]) {
    return this.reference.measureCalibration(value, kit);
  }
  setCalibration(value: HumanoidCalibration, kit?: readonly KitPiece[]) {
    const profile = this.reference.setCalibration(value, kit);
    const seat = modelSeat(this.reference.getCalibration(), profile, this.model.getProfile());
    const body = this.model.setCalibration(seat, kit);
    this.model.sharedSoleDepths?.forEach((depth, i) => { body.gripOffsets[i + 2][1] = -depth; });
    this.body = body;
    this.leans = sideLeans(body, kit ?? []);
    return profile;
  }
  applyPose(pose: Float32Array) {
    this.applyAt(pose, null, 0);
  }
  applyAt(pose: Float32Array, plan: PerformancePlan | null, songTime: number) {
    if (!this.body) this.setCalibration(this.getCalibration());
    const cross = plan ? crossReach(this.body!, plan, songTime) : undefined;
    this.model.applyPose(attachPose(pose, this.reference.profile, this.body!, this.leans, cross), true);
  }
  getContactSamples() { return this.model.getContactSamples(); }
  getPlayerPosition() { return this.model.getPlayerPosition(); }
  setVisualOptions(options: { bodyColor?: string }) { this.model.setVisualOptions(options); }
  setFirstPerson(enabled: boolean) { this.model.setFirstPerson?.(enabled); }
  setSkeletonVisible(visible: boolean) { this.model.setSkeletonVisible(visible); }
  setModelVisible(visible: boolean) { this.model.setModelVisible(visible); }

  /** Transfer the same live root to fitted mode without releasing its assets. */
  detachModel() {
    this.detached = true;
    this.reference.dispose();
    return this.model;
  }
  dispose() {
    if (!this.detached) this.detachModel().dispose();
  }
}
