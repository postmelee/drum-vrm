import { describe, expect, it } from 'vitest';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, PerspectiveCamera, Quaternion, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import {
  VRM, VRMExpression, VRMExpressionManager, VRMFirstPerson, VRMHumanoid, VRMLookAt, VRMLookAtBoneApplier,
  VRMLookAtRangeMap, VRMNodeConstraintManager, VRMRotationConstraint, type VRMHumanBoneName, type VRMHumanBones,
} from '@pixiv/three-vrm';
import { activeGrab, createRestRigPose, NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { SharedHumanoidRigAdapter } from '../src/rig-shared';
import { VRMHumanoidRigAdapter } from '../src/rig-vrm';
import { DEFAULT_KIT } from '../src/kit-default';
import { performerGesture } from '../src/performer-gesture';
import { rigContactMarker, shoulderOffset } from '../src/contact-events';
import { STICK_PROFILE } from '../src/stick-geometry';
import type { PerformancePlan, Vec3 } from '../src/types';

/** Authored bone-only fixture. No downloaded model, texture, skin, or motion. */
function generatedVRM(proportion = 1, withFingers = false, withShoulders = false, withEyes = false, omitKnuckle = false) {
  const source = new Group(), bones: Partial<Record<VRMHumanBoneName, Bone>> = {};
  const add = (name: VRMHumanBoneName, parent: VRMHumanBoneName | null, world: [number, number, number]) => {
    const node = new Bone(), ancestor = parent ? bones[parent]! : source;
    node.name = name; ancestor.add(node); ancestor.updateWorldMatrix(true, false);
    node.position.copy(ancestor.worldToLocal(new Vector3(...world).multiplyScalar(proportion)));
    const index = Object.keys(bones).length;
    const worldQ = new Quaternion().setFromAxisAngle(new Vector3(1, .7, .3).normalize(), .13 + index * .047);
    node.quaternion.copy(ancestor.getWorldQuaternion(new Quaternion()).invert().multiply(worldQ));
    node.updateWorldMatrix(false, true); bones[name] = node;
  };
  add('hips', null, [0, .90, 0]); add('spine', 'hips', [0, 1.08, 0]);
  add('chest', 'spine', [0, 1.23, 0]); add('neck', 'chest', [0, 1.37, 0]); add('head', 'neck', [0, 1.48, 0]);
  for (const side of ['left', 'right'] as const) {
    const sign = side === 'left' ? 1 : -1;
    if (withShoulders) add(`${side}Shoulder`, 'chest', [sign * .06, 1.29, 0]);
    add(`${side}UpperArm`, withShoulders ? `${side}Shoulder` : 'chest', [sign * .14, 1.27, 0]);
    add(`${side}LowerArm`, `${side}UpperArm`, [sign * .39, 1.27, 0]);
    add(`${side}Hand`, `${side}LowerArm`, [sign * .61, 1.27, 0]);
    if (withFingers) {
      for (const [index, finger] of ['Index', 'Middle', 'Ring', 'Little'].entries()) {
        const prefix = `${side}${finger}`;
        add(`${prefix}Proximal` as VRMHumanBoneName, `${side}Hand`, [sign * .665, 1.27, .022 - index * .014]);
        add(`${prefix}Intermediate` as VRMHumanBoneName, `${prefix}Proximal` as VRMHumanBoneName, [sign * .693, 1.27, .022 - index * .014]);
        add(`${prefix}Distal` as VRMHumanBoneName, `${prefix}Intermediate` as VRMHumanBoneName, [sign * .713, 1.27, .022 - index * .014]);
      }
      add(`${side}ThumbMetacarpal`, `${side}Hand`, [sign * .635, 1.265, .030]);
      add(`${side}ThumbProximal`, `${side}ThumbMetacarpal`, [sign * .660, 1.265, .044]);
      add(`${side}ThumbDistal`, `${side}ThumbProximal`, [sign * .680, 1.265, .044]);
    }
    add(`${side}UpperLeg`, 'hips', [sign * .09, .85, 0]);
    add(`${side}LowerLeg`, `${side}UpperLeg`, [sign * .09, .47, 0]);
    add(`${side}Foot`, `${side}LowerLeg`, [sign * .09, .10, 0]);
    add(`${side}Toes`, `${side}Foot`, [sign * .09, .07, .14]);
  }
  if (withEyes) {
    add('leftEye', 'head', [.03, 1.52, .06]);
    add('rightEye', 'head', [-.03, 1.52, .06]);
  }
  source.updateMatrixWorld(true);
  const humanoid = new VRMHumanoid(Object.fromEntries(Object.entries(bones)
    .filter(([name]) => !omitKnuckle || name !== 'leftIndexProximal')
    .map(([name, node]) => [name, {node}])) as unknown as VRMHumanBones);
  source.add(humanoid.normalizedHumanBonesRoot);
  const helper = new Bone(); helper.name = 'generatedConstraintHelper'; helper.position.set(.02, 0, 0); bones.leftLowerArm!.add(helper);
  const constraint = new VRMRotationConstraint(helper, bones.leftHand!); constraint.weight = .6;
  const manager = new VRMNodeConstraintManager(); manager.addConstraint(constraint); source.updateMatrixWorld(true); manager.setInitState();
  const vrm = new VRM({scene: source, humanoid, nodeConstraintManager: manager, meta: {
    metaVersion: '1', name: 'Authored regression fixture', authors: ['Drum VRM contributors'], licenseUrl: 'https://vrm.dev/licenses/1.0/',
  }});
  return {vrm, helper, bones};
}

function matrices(rig: VRMHumanoidRigAdapter): number[] {
  rig.root.updateMatrixWorld(true);
  return Object.values(rig.humanoid.rawHumanBones).flatMap(bone => bone.node.matrixWorld.elements);
}

describe('shared performance on an imported visual model', () => {
  it('reaches with a shorter arm and restores an unmapped index knuckle after the catch', () => {
    const { vrm, bones } = generatedVRM(.9, true, true, false, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'short-arm');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const pose = createRestRigPose(shared.setCalibration(shared.getCalibration(), DEFAULT_KIT), DEFAULT_KIT);
      const saved = pose.slice(), body = model.getProfile();
      const edge = new Vector3(...body.roots[0]).add(new Vector3(-.12, .03, .52));
      const plan: PerformancePlan = { schemaVersion: 2, duration: 3, tempoCount: 1, diagnostics: [], kit: DEFAULT_KIT,
        hits: [{ id: 0, time: .88, limb: 1, instrument: 'crash', target: edge.toArray(),
          tick: 480, track: 1, channel: 9, note: 49, velocity: 108 }],
        chokeGrabs: [{ time: 1, hitId: 0, limb: 0, edge: edge.toArray(), normal: [0, 1, 0] }] };
      const world = (bone: Bone) => bone.getWorldPosition(new Vector3());
      const target = new Vector3(-edge.x, edge.y, edge.z);
      const knuckle = bones.leftIndexProximal!;
      shared.applyAt(pose, plan, .6);
      const base = matrices(model), rotation = knuckle.quaternion.clone();
      shared.applyAt(pose, plan, 1);
      const caught = matrices(model);
      expect(world(bones.leftHand!).distanceTo(target)).toBeLessThan(.11);
      expect(world(bones.leftUpperArm!).distanceTo(world(bones.leftLowerArm!))).toBeCloseTo(body.lengths[0][0], 6);
      expect(world(bones.leftHand!).distanceTo(world(bones.leftLowerArm!))).toBeCloseTo(body.lengths[0][1], 6);
      expect(knuckle.quaternion.angleTo(rotation)).toBeGreaterThan(.01);
      shared.applyAt(pose, plan, .6);
      expect(knuckle.quaternion.toArray()).toEqual(rotation.toArray());
      expect(matrices(model)).toEqual(base);
      shared.applyAt(pose, plan, 1);
      expect(matrices(model)).toEqual(caught);
      expect(pose).toEqual(saved);
    } finally { shared.dispose(); }
  });
  it('pinches a planned rim with thumb and index, then restores the stick grip on seek', () => {
    const { vrm, bones } = generatedVRM(1, true);
    const rig = new VRMHumanoidRigAdapter(vrm, 'choke');
    const pose = createRestRigPose(rig.getProfile(), DEFAULT_KIT);
    rig.applyPose(pose);
    const grip = matrices(rig);
    const point = bones.leftIndexDistal!.getWorldPosition(new Vector3());
    const plan = { chokeGrabs: [{ time: 1, hitId: 1, limb: 0, edge: [-point.x, point.y + .015, point.z + .016], normal: [0, 1, 0] }] } as PerformancePlan;
    const read = () => [bones.leftThumbDistal, bones.leftIndexDistal, bones.leftRingDistal, bones.rightIndexDistal]
      .map(node => node!.getWorldPosition(new Vector3()));
    const before = read();
    rig.applyPose(pose, false, undefined, activeGrab(plan, 1));
    const after = read();
    for (const i of [0, 1]) expect(before[i].distanceTo(after[i])).toBeGreaterThan(.0001);
    for (const i of [2, 3]) expect(before[i].distanceTo(after[i])).toBeLessThan(1e-8);
    rig.applyPose(pose, false, undefined, activeGrab(plan, .5));
    expect(matrices(rig)).toEqual(grip);
    rig.applyPose(pose, false, undefined, activeGrab(plan, 1));
    expect(read()).toEqual(after);
    rig.dispose();
  });
  it.each(['0', '1'] as const)('aims both eyes at a low left target after VRM %s facing normalization', version => {
    const {vrm, bones} = generatedVRM(1, false, false, true);
    const {scene, humanoid} = vrm;
    const range = new VRMLookAtRangeMap(90, 90);
    const applier = new VRMLookAtBoneApplier(humanoid, range, range, range, range);
    const lookAt = new VRMLookAt(humanoid, applier);
    // The loader supplies these defaults even after the importer turned the source to +Z.
    if (version === '0') {
      lookAt.faceFront.set(0, 0, -1);
      applier.faceFront.set(0, 0, -1);
    }
    const meta = version === '0' ? { metaVersion: version } : vrm.meta;
    const model = new VRMHumanoidRigAdapter(new VRM({scene, humanoid, meta, lookAt}), 'gaze');
    try {
      const pose = createRestRigPose(model.getProfile());
      const eyes = () => [bones.leftEye!, bones.rightEye!].map(eye => eye.getWorldQuaternion(new Quaternion()));
      model.applyPose(pose);
      const neutral = eyes();
      model.applyPose(pose, false, {pitch: 0, yaw: 0, roll: 0, eyePitch: 6, eyeYaw: 8, blink: 0});
      eyes().forEach((q, i) => {
        const direction = new Vector3(0, 0, 1).applyQuaternion(q.multiply(neutral[i].clone().invert()));
        expect(direction.x).toBeGreaterThan(.1);
        expect(direction.y).toBeLessThan(-.09);
      });
      model.applyPose(pose);
      expect(eyes()).toEqual(neutral);
    } finally { model.dispose(); }
  });

  it.each([
    { names: ['blinkLeft', 'blinkRight'], weights: [.75, .75] },
    { names: ['blink', 'blinkLeft', 'blinkRight'], weights: [.75, 0, 0] },
    { names: ['blinkLeft'], weights: [0] },
  ])('blinks once with the available paired controls $names', ({ names, weights }) => {
    const {scene, humanoid, meta} = generatedVRM().vrm;
    const expressionManager = new VRMExpressionManager();
    for (const name of names) expressionManager.registerExpression(new VRMExpression(name));
    const model = new VRMHumanoidRigAdapter(new VRM({scene, humanoid, meta, expressionManager}), 'blink');
    try {
      const pose = createRestRigPose(model.getProfile());
      model.applyPose(pose, false, {pitch: 0, yaw: 0, roll: 0, eyePitch: 0, eyeYaw: 0, blink: .75});
      expect(names.map(n => expressionManager.getValue(n))).toEqual(weights);
      model.applyPose(pose);
      expect(names.map(n => expressionManager.getValue(n))).toEqual(names.map(() => 0));
    } finally { model.dispose(); }
  });

  it('turns only the head and neck and restores them across seeks and disabling', () => {
    const {vrm, bones} = generatedVRM(.95, true, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'gesture');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const pose = createRestRigPose(profile, DEFAULT_KIT);
      const plan: PerformancePlan = { schemaVersion: 2, duration: 8, tempoCount: 1, diagnostics: [],
        kit: DEFAULT_KIT, hits: [{ id: 1, time: 1, limb: 0, instrument: 'crash', target: [-.5,1.1,.7],
          tick: 480, track: 1, channel: 9, note: 49, velocity: 108 }] };
      const apply = (time: number, enabled: boolean) => {
        shared.applyAt(pose, plan, time, undefined, enabled ? performerGesture(plan, time) : undefined);
        return matrices(model);
      };
      const base = apply(.9, false), markers = shared.getContactSamples();
      const head = bones.head!.matrixWorld.clone(), neck = bones.neck!.matrixWorld.clone();
      const turned = apply(.9, true);
      expect(bones.head!.matrixWorld.equals(head)).toBe(false);
      expect(bones.neck!.matrixWorld.equals(neck)).toBe(false);
      expect(shared.getContactSamples()).toEqual(markers);
      apply(3.2, true);
      expect(apply(.9, true)).toEqual(turned);
      expect(apply(.9, false)).toEqual(base);
    } finally { shared.dispose(); }
  });
  it.each([0, 1])('reaches a high same-side impact on arm %i without stretching or lifting the feet', limb => {
    const { vrm, bones } = generatedVRM(.9, true, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'high-reach');
    const calibrate = model.setCalibration.bind(model);
    // Give the bone-only fixture measured-envelope input like a skinned rig.
    model.setCalibration = (...args) => {
      const p = calibrate(...args);
      p.bodyGeometry = { version: 1, source: 'mesh-estimate', sampleCount: 120,
        torso: { center: p.chest, halfExtents: [.12, .14, .09] },
        armRadii: [[.04, .03], [.04, .03]], handRadii: [.04, .04] };
      return p;
    };
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const reference = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const pose = createRestRigPose(reference, DEFAULT_KIT);
      const body = model.getProfile(), side = limb ? 'right' : 'left', sign = limb ? 1 : -1;
      const [upper, lower] = body.lengths[limb];
      const lever = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb]));
      const direction = new Vector3(.32 * sign, .26, 1).normalize();
      const target = new Vector3(...body.roots[limb]).addScaledVector(direction, 1.045 * (upper + lower + lever.length()));
      const orientation = new Quaternion().setFromUnitVectors(lever.normalize(), direction);
      const local = new Vector3(...reference.gripOffsets[limb]).add(new Vector3(...reference.tipOffsets[limb]));
      orientation.toArray(pose, 57 + limb * 4);
      target.toArray(pose, 12 * limb + 9);
      target.clone().sub(local.applyQuaternion(orientation)).toArray(pose, 12 * limb + 6);
      const saved = pose.slice();
      const plan: PerformancePlan = { schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [],
        kit: DEFAULT_KIT, hits: [{ id: 1, time: 1, limb, instrument: 'crash', pieceId: 'crash',
          target: target.toArray(), tick: 480, track: 1, channel: 9, note: 49, velocity: 118 }] };
      const sample = (time: number) => {
        shared.applyAt(pose, plan, time);
        const world = (b: Bone) => b.getWorldPosition(new Vector3());
        const shoulder = world(bones[`${side}Shoulder`]!), root = world(bones[`${side}UpperArm`]!);
        const elbow = world(bones[`${side}LowerArm`]!), wrist = world(bones[`${side}Hand`]!);
        expect(root.distanceTo(shoulder)).toBeCloseTo(Math.hypot(...model.sharedClavicles[limb]!), 6);
        expect(elbow.distanceTo(root)).toBeCloseTo(upper, 6);
        expect(wrist.distanceTo(elbow)).toBeCloseTo(lower, 6);
        const contacts = shared.getContactSamples();
        return { root, error: contacts[limb].errorMeters, feet: contacts.slice(2), hips: world(bones.hips!) };
      };
      const early = sample(.6), impact = sample(1);
      expect(impact.error).toBeLessThan(1e-6);
      expect(impact.root.z).toBeGreaterThan(early.root.z + .02);
      expect(impact.hips).toEqual(early.hips);
      expect(impact.feet).toEqual(early.feet);
      expect(sample(1.03).root.distanceTo(impact.root)).toBeLessThan(.006);
      expect(sample(1)).toEqual(impact);
      expect(pose).toEqual(saved);
    } finally { shared.dispose(); }
  });
  it.each([0, 1])('leads a high cross-body stroke with the spine and mapped clavicle on side %i', limb => {
    const { vrm, bones } = generatedVRM(.92, true, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'mapped-shoulders');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const reference = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const pose = createRestRigPose(reference, DEFAULT_KIT), saved = pose.slice();
      const body = model.getProfile(), side = limb ? 'right' : 'left';
      const target = new Vector3(...body.roots[limb]).add(new Vector3(limb ? -.51 : .51, .02, .36));
      const hit = { id: 1, time: 1, limb, instrument: 'crash', pieceId: 'crash', target: target.toArray(),
        tick: 480, track: 1, channel: 9, note: 49, velocity: 108 } as const;
      const plan: PerformancePlan = { schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [],
        kit: DEFAULT_KIT, hits: [hit] };
      const world = (bone: Bone) => bone.getWorldPosition(new Vector3());
      const measure = (t: number) => {
        shared.applyAt(pose, plan, t);
        const shoulder = world(bones[`${side}Shoulder`]!);
        const upper = world(bones[`${side}UpperArm`]!);
        const elbow = world(bones[`${side}LowerArm`]!);
        const wrist = world(bones[`${side}Hand`]!);
        expect(upper.distanceTo(shoulder)).toBeCloseTo(Math.hypot(...model.sharedClavicles[limb]!), 6);
        expect(elbow.distanceTo(upper)).toBeCloseTo(body.lengths[limb][0], 6);
        expect(elbow.distanceTo(wrist)).toBeCloseTo(body.lengths[limb][1], 6);
        expect(shared.getContactSamples()[limb].errorMeters).toBeLessThan(1e-6);
        return { spine: bones.spine!.quaternion.clone(), clavicle: bones[`${side}Shoulder`]!.quaternion.clone(),
          pelvis: world(bones.hips!), upper };
      };
      const neutral = measure(.5), early = measure(.88), stroke = measure(1);
      expect(early.spine.angleTo(neutral.spine)).toBeGreaterThan(.04);
      expect(early.clavicle.angleTo(neutral.clavicle)).toBeGreaterThan(.04);
      expect(stroke.upper.z).toBeGreaterThan(neutral.upper.z + .01);
      expect(stroke.pelvis).toEqual(neutral.pelvis);
      expect(measure(1.4)).toEqual(neutral);
      expect(measure(.88)).toEqual(early);
      expect(pose).toEqual(saved);
    } finally { shared.dispose(); }
  });

  it.each([0, 1])('keeps the crossing wrist in front of a measured torso on side %i', limb => {
    const { vrm, bones } = generatedVRM(.86, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'crossing');
    const calibrate = model.setCalibration.bind(model);
    // Add a synthetic garment envelope to the bone-only fixture.
    model.setCalibration = (seat, kit) => {
      const body = calibrate(seat, kit), geometry = body.bodyGeometry!;
      geometry.source = 'mesh-estimate';
      geometry.torso.halfExtents[2] = .11;
      geometry.armRadii[limb][1] = .065;
      return body;
    };
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const body = model.getProfile(), root = new Vector3(...body.roots[limb]);
      const side = limb ? 1 : -1, i = 12 * limb, other = 12 * (1 - limb);
      const hand = limb ? bones.rightHand! : bones.leftHand!;
      const elbow = limb ? bones.rightLowerArm! : bones.leftLowerArm!;
      const tip = root.clone().add(new Vector3(-side * .48, -.13, .22));
      const angle = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -side * 1.08);
      const sample = (rise: number, spacing = .4, advance = 0, wristRise = rise, wristLead = 0) => {
        const pose = createRestRigPose(profile, DEFAULT_KIT);
        angle.toArray(pose, 57 + limb * 4);
        tip.toArray(pose, i + 9);
        tip.clone().add(new Vector3(side * spacing, rise, advance)).toArray(pose, other + 9);
        pose[other + 7] = pose[i + 7] + wristRise;
        pose[other + 8] = pose[i + 8] + wristLead;
        const original = pose.slice();
        shared.applyPose(pose);
        const actual = shared.getContactSamples()[limb];
        expect(actual.errorMeters).toBeLessThan(1e-6);
        expect(pose).toEqual(original);
        const wrist = hand.getWorldPosition(new Vector3());
        expect(elbow.getWorldPosition(new Vector3()).distanceTo(wrist)).toBeCloseTo(body.lengths[limb][1], 6);
        return { depth: wrist.z - root.z, height: wrist.y, shaft: actual.shaftDirection! };
      };
      const upper = sample(-.12, .5), lower = sample(.16);
      expect(upper.depth).toBeGreaterThan(lower.depth + .07);
      expect(upper.height).toBeGreaterThan(lower.height);
      // Partial separation eases the wrist forward before full clearance.
      const opening = sample(-.12, .36);
      expect(opening.depth).toBeGreaterThan(lower.depth + .05);
      expect(opening.depth).toBeLessThan(upper.depth - .005);
      // With a 275 mm tip gap, the upper hand has room for half its turn.
      // Check the heading rather than the wrist's curved path around the tip.
      const heading = (gap: number) => new Vector3(...sample(-.12, Math.sqrt(gap ** 2 - .12 ** 2)).shaft);
      const initial = new Vector3(...lower.shaft);
      const turn = initial.angleTo(new Vector3(...upper.shaft));
      expect(initial.angleTo(heading(.275))).toBeCloseTo(turn / 2, 3);
      // Even at the steepest point a 40 mm step completes under a fifth of the turn.
      expect(heading(.255).angleTo(heading(.295))).toBeLessThan(.2 * turn);
      expect(lower.shaft[2]).toBeCloseTo(Math.cos(1.08), 6);
      expect(sample(-.08, .06, 0, -.12).shaft[2]).toBeCloseTo(Math.cos(1.08), 6);
      expect(sample(-.12, .4, .34).shaft[2]).toBeCloseTo(Math.cos(1.08), 6);
      // The lower hand can advance once the other stick is high AND ahead.
      expect(sample(.36).depth).toBeCloseTo(lower.depth, 6);
      expect(sample(.36, .4, .34).depth).toBeCloseTo(upper.depth, 6);
      // At the same tip height a pitched rebound admits a lower pass.
      // A parallel lift without forward wrist travel keeps the crossing closed.
      const pitched = sample(.18, .4, .32, .05);
      expect(pitched.depth).toBeGreaterThan(sample(.18, .4, .32).depth + .03);
      expect(pitched.shaft[1]).toBeGreaterThan(lower.shaft[1]);
      // When the opposing wrist itself rises, the crossing shaft can
      // return from its low pass without waiting for another tip lift.
      expect(sample(.18, .4, .32, .10).shaft[1]).toBeLessThan(lower.shaft[1]);
      expect(sample(.16, .4, .27, .05).depth).toBeCloseTo(lower.depth, 6);
      expect(sample(.18, .4, .32, .05)).toEqual(pitched);
      const level = sample(.19, .4, .32, .20, .15);
      expect(level.depth).toBeGreaterThan(sample(.19, .4, .32, .20).depth + .045);
      expect(sample(.19, .4, .04, .20, .15).depth).toBeCloseTo(lower.depth, 6);
      expect(sample(.19, .4, .32, .20, .15)).toEqual(level);
      expect(sample(-.12, .5)).toEqual(upper);
      // The tips can be far apart when the shaft midpoints meet for a count-in.
      const cue = createRestRigPose(profile, DEFAULT_KIT);
      const length = profile.tipOffsets[limb][2] + STICK_PROFILE.buttLength;
      const diameter = 2 * STICK_PROFILE.terminal.at(-1)![1];
      angle.toArray(cue, 57 + limb * 4);
      angle.clone().invert().toArray(cue, 57 + (1 - limb) * 4);
      tip.toArray(cue, i + 9);
      tip.clone().add(new Vector3(side * length * Math.sin(1.08), -diameter, 0)).toArray(cue, other + 9);
      cue[other + 7] = cue[i + 7];
      shared.applyPose(cue);
      expect(shared.getContactSamples()[limb].shaftDirection![2]).toBeCloseTo(Math.cos(1.08), 6);
      // With the same wide tip spread, a passing shaft above the contact
      // diameter should no longer snap the upper wrist shut and open.
      const crossing = (distance: number) => {
        cue[other + 10] = cue[i + 10] - distance;
        shared.applyPose(cue);
        const strike = shared.getContactSamples()[limb];
        expect(strike.errorMeters).toBeLessThan(1e-6);
        return new Vector3(...strike.shaftDirection!);
      };
      const clear = crossing(.060);
      expect(crossing(.045).angleTo(clear)).toBeLessThan(.01);
      expect(crossing(.022).angleTo(clear)).toBeGreaterThan(.06);
      expect(crossing(diameter).z).toBeCloseTo(Math.cos(1.08), 6);
      expect(crossing(.060)).toEqual(clear);
      // An oblique sleeve still needs room when the wrist alone clears
      // the garment by 30 mm. Move both tips together to isolate depth.
      const garment = .11 + .065 + Math.max(0, body.bodyGeometry!.torso.center[2] - root.z);
      tip.z += garment + .03 - lower.depth;
      expect(sample(.16).depth).toBeCloseTo(garment + .03, 2);
      expect(sample(-.12, .5).depth).toBeGreaterThan(garment + .045);

      // On a pitched rebound the tip is already above the shoulder,
      // but the wrist still has to pass in front of the chest.
      tip.set(root.x - side * .48, root.y + .14, root.z + .22);
      angle.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -.52));
      expect(sample(-.12, .5).depth).toBeGreaterThan(sample(.16, .5).depth + .05);

      // In flight, start a high crossover before the tip passes half
      // an arm length. Keep the approach unchanged close to impact.
      const pass = createRestRigPose(profile, DEFAULT_KIT);
      tip.set(root.x - side * .21, root.y + .04, root.z + .23);
      tip.toArray(pass, i + 9);
      angle.toArray(pass, 57 + limb * 4);
      tip.clone().add(new Vector3(side * .4, -.28, 0)).toArray(pass, other + 9);
      pass[other + 7] = pass[i + 7] - .18;
      const plan: PerformancePlan = { schemaVersion: 2, duration: 3, tempoCount: 1, diagnostics: [], kit: DEFAULT_KIT,
        hits: [{ id: 1, time: 2, limb, velocity: 85, track: 1, tick: 960, channel: 9, note: 42,
          instrument: 'hihat', target: tip.toArray() }] };
      const carry = (time: number) => {
        shared.applyAt(pass, plan, time);
        expect(shared.getContactSamples()[limb].errorMeters).toBeLessThan(1e-6);
        return hand.getWorldPosition(new Vector3()).z;
      };
      const impact = carry(2);
      expect(carry(1.87)).toBeGreaterThan(impact + .01);
      expect(carry(1.97)).toBeCloseTo(impact, 6);
      expect(carry(2)).toBe(impact);
    } finally { shared.dispose(); }
  });

  it.each([0, 1])('opens the grip on a low alternating head without lifting either tip on side %i', limb => {
    const { vrm, bones } = generatedVRM(.86, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'alternating');
    const calibrate = model.setCalibration.bind(model);
    model.setCalibration = (seat, kit) => {
      const body = calibrate(seat, kit), geometry = body.bodyGeometry!;
      geometry.source = 'mesh-estimate';
      geometry.torso.halfExtents[0] = .15;
      geometry.torso.halfExtents[2] = .12;
      geometry.armRadii[limb][1] = .07;
      return body;
    };
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const pose = createRestRigPose(profile, DEFAULT_KIT), body = model.getProfile();
      const sign = limb ? 1 : -1, root = new Vector3(...body.roots[limb]);
      const tip = root.clone().add(new Vector3(-sign * .19, -.25, .39));
      tip.toArray(pose, 12 * limb + 9);
      tip.clone().add(new Vector3(-sign * .04, .08, 0)).toArray(pose, 12 * (1 - limb) + 9);
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -sign * .56).toArray(pose, 57 + limb * 4);
      const hit = { id: 1, time: 2, limb, instrument: 'snare', pieceId: 'snare', target: tip.toArray(),
        tick: 960, track: 1, channel: 9, note: 38, velocity: 90 } as const;
      const previous = { ...hit, id: 0, time: 1.92, limb: 1 - limb };
      const plan: PerformancePlan = { schemaVersion: 2, duration: 3, tempoCount: 1, diagnostics: [],
        kit: DEFAULT_KIT, hits: [hit, previous] };
      const hand = limb ? bones.rightHand! : bones.leftHand!;
      const elbow = limb ? bones.rightLowerArm! : bones.leftLowerArm!;
      const sample = (time: number, score = plan) => {
        shared.applyAt(pose, score, time);
        const actual = shared.getContactSamples()[limb], wrist = hand.getWorldPosition(new Vector3());
        expect(actual.errorMeters).toBeLessThan(1e-6);
        expect(elbow.getWorldPosition(new Vector3()).distanceTo(wrist)).toBeCloseTo(body.lengths[limb][1], 6);
        return { depth: wrist.z, pitch: actual.shaftDirection![1] };
      };
      const split: PerformancePlan = { ...plan, hits: [hit, { ...previous, pieceId: 'tomHigh', instrument: 'tomHigh' }] };
      const neutral = sample(2, split);
      // The waiting sleeve can clear the flank while the other hand
      // strikes a different head. The moving tip stays on its source path.
      const waiting = sample(previous.time, split);
      expect(waiting.depth).toBeGreaterThan(neutral.depth + .01);
      expect(waiting.pitch).toBeCloseTo(neutral.pitch, 5);
      expect(sample(previous.time, { ...plan, hits: [hit] })).toEqual(neutral);
      expect(sample(1.99, split)).toEqual(neutral);
      expect(sample(previous.time, split)).toEqual(waiting);
      const strike = sample(2);
      expect(strike.depth).toBeGreaterThan(neutral.depth + .04);
      expect(strike.pitch).toBeCloseTo(neutral.pitch, 5);
      expect(sample(2, { ...plan, hits: [hit, { ...previous, time: 2 }] })).toEqual(neutral);
      expect(sample(2, { ...plan, hits: [hit, { ...previous, limb }] })).toEqual(neutral);
      expect(sample(2.16)).toEqual(neutral);
      expect(sample(2)).toEqual(strike);

      // If this hand waits after the double, carry the opening into
      // the rest without moving the tip or disturbing a quick follow-up.
      const center = { ...hit, articulation: 'center' };
      const waitingAfter = (gap: number, time: number) => sample(time, {
        ...plan, hits: [previous, center, { ...center, id: 3, time: 2 + gap }],
      });
      root.clone().add(new Vector3(-sign * .01, -.22, .41)).toArray(pose, 12 * limb + 9);
      root.clone().add(new Vector3(-sign * .36, -.05, .27)).toArray(pose, 12 * (1 - limb) + 9);
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -sign * .25).toArray(pose, 57 + limb * 4);
      const long = waitingAfter(.80, 2.18);
      expect(long.depth).toBeGreaterThan(waitingAfter(.40, 2.18).depth + .004);
      expect(waitingAfter(.80, 2)).toEqual(waitingAfter(.40, 2));
      expect(waitingAfter(.80, 2.18)).toEqual(long);
    } finally { shared.dispose(); }
  });

  it.each([0, 1])('opens a crowded low backbeat about its target on side %i without needing a second hand', limb => {
    const { vrm, bones } = generatedVRM(.86, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'backbeat');
    const calibrate = model.setCalibration.bind(model);
    model.setCalibration = (seat, kit) => {
      const body = calibrate(seat, kit), geometry = body.bodyGeometry!;
      geometry.source = 'mesh-estimate';
      geometry.torso.halfExtents = [.15, .15, .12];
      geometry.armRadii[limb][1] = .07;
      return body;
    };
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const source = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const pose = createRestRigPose(source, DEFAULT_KIT), body = model.getProfile();
      const sign = limb ? 1 : -1, root = new Vector3(...body.roots[limb]);
      const tip = root.clone().add(new Vector3(-sign * .03, -.23, .41));
      tip.toArray(pose, 12 * limb + 9);
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -sign * .15).toArray(pose, 57 + limb * 4);
      const hit = { id: 0, time: 2, limb, instrument: 'snare', pieceId: 'snare', target: tip.toArray(),
        tick: 960, track: 1, channel: 9, note: 38, velocity: 95, articulation: 'center' } as const;
      const score: PerformancePlan = { schemaVersion: 2, duration: 3, tempoCount: 1, diagnostics: [],
        kit: DEFAULT_KIT, hits: [hit] };
      const hand = limb ? bones.rightHand! : bones.leftHand!;
      const elbow = limb ? bones.rightLowerArm! : bones.leftLowerArm!;
      const sample = (time: number, plan = score) => {
        shared.applyAt(pose, plan, time);
        const contact = shared.getContactSamples()[limb], wrist = hand.getWorldPosition(new Vector3());
        expect(contact.errorMeters).toBeLessThan(1e-6);
        expect(elbow.getWorldPosition(new Vector3()).distanceTo(wrist)).toBeCloseTo(body.lengths[limb][1], 6);
        return { outside: -sign * wrist.x, pitch: contact.shaftDirection![1] };
      };
      const original = pose.slice(), neutral = sample(1.84), strike = sample(2);
      expect(strike.outside).toBeGreaterThan(neutral.outside + .035);
      expect(strike.pitch).toBeCloseTo(neutral.pitch, 5);
      expect(sample(2, { ...score, hits: [{ ...hit, articulation: 'sideStick' }] })).toEqual(neutral);
      expect(sample(2.16)).toEqual(neutral);
      expect(sample(2)).toEqual(strike);
      expect(pose).toEqual(original);
    } finally { shared.dispose(); }
  });

  it.each([0, 1])('shares an airborne reach with the clavicle before arm lockout on side %i', limb => {
    const { vrm } = generatedVRM(.86, true, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'airborne-reach');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const pose = createRestRigPose(shared.setCalibration(shared.getCalibration(), DEFAULT_KIT), DEFAULT_KIT);
      const body = model.getProfile(), i = limb * 12, side = limb ? 1 : -1;
      const offset = new Vector3(...body.gripOffsets[limb]).add(new Vector3(...body.tipOffsets[limb]));
      const [a, b] = body.lengths[limb];
      const direction = new Vector3(side * .25, .45, .85).normalize();
      // The raised tip sits 10 mm beyond the fully straightened arm and stick.
      const target = new Vector3(...body.roots[limb]).addScaledVector(direction, a + b + offset.length() + .010);
      target.toArray(pose, i + 9);
      new Quaternion().setFromUnitVectors(offset.normalize(), direction).toArray(pose, 57 + limb * 4);
      const hit = { limb, instrument: 'crash', target: target.toArray(), velocity: 96, track: 1, channel: 9, note: 49 } as const;
      const plan: PerformancePlan = { schemaVersion: 2, duration: 2, tempoCount: 1, diagnostics: [], kit: DEFAULT_KIT,
        hits: [{ ...hit, id: 1, tick: 480, time: .6 }, { ...hit, id: 2, tick: 960, time: 1.4 }] };
      const apply = (time: number) => {
        shared.applyAt(pose, plan, time);
        return shared.getContactSamples()[limb];
      };
      const airborne = apply(1);
      expect(airborne.errorMeters).toBeLessThan(1e-6);
      expect(airborne.elbowInteriorDegrees!).toBeLessThan(170);
      apply(.6);
      expect(apply(1)).toEqual(airborne);
    } finally { shared.dispose(); }
  });

  it('keeps a short lateral arm bent when the ordinary swing would run out of reach', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.86, true).vrm, 'wide-return');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const body = model.getProfile(), [a, b] = body.lengths[1];
      const offset = new Vector3(...body.gripOffsets[1]).add(new Vector3(...body.tipOffsets[1]));
      const shaft = new Vector3(-.27, -.6, .75).normalize();
      const direction = new Vector3(.75, -.5, .42).normalize();
      // At full extension the grip must turn .58 rad around the tip.
      const angle = direction.angleTo(shaft) - .58, length = offset.length();
      const distance = length * Math.cos(angle) + Math.sqrt((a + b) ** 2 - (length * Math.sin(angle)) ** 2);
      const tip = new Vector3(...body.roots[1]).addScaledVector(direction, distance);
      const pose = createRestRigPose(profile, DEFAULT_KIT);
      new Quaternion().setFromUnitVectors(offset.normalize(), shaft).toArray(pose, 61);
      tip.toArray(pose, 21);
      tip.clone().sub(new Vector3(.55, 0, 0)).toArray(pose, 9);
      shared.applyPose(pose);
      const right = shared.getContactSamples()[1];
      expect(right.errorMeters).toBeLessThan(1e-6);
      expect(right.elbowInteriorDegrees!).toBeLessThan(165);
    } finally { shared.dispose(); }
  });

  it('shares a folded-back stick return with the elbow only when the tips are apart', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.86, true).vrm, 'folded-return');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const body = model.getProfile(), [a, b] = body.lengths[1];
      const offset = new Vector3(...body.gripOffsets[1]).add(new Vector3(...body.tipOffsets[1]));
      const direction = new Vector3(-.8, 0, .6);
      const tip = new Vector3(...body.roots[1]).addScaledVector(new Vector3(.69, -.42, 0), a + b)
        .addScaledVector(direction, offset.length());
      const pose = createRestRigPose(profile, DEFAULT_KIT);
      new Quaternion().setFromUnitVectors(offset.normalize(), direction).toArray(pose, 61);
      tip.toArray(pose, 21);
      const sample = (gap: number) => {
        tip.clone().sub(new Vector3(gap, 0, 0)).toArray(pose, 9);
        shared.applyPose(pose);
        const right = shared.getContactSamples()[1];
        expect(right.errorMeters).toBeLessThan(1e-6);
        return right.elbowInteriorDegrees!;
      };
      const close = sample(.24);
      expect(sample(.55)).toBeLessThan(close - 10);
      expect(sample(.24)).toBe(close);
    } finally { shared.dispose(); }
  });

  it('eases a lateral return as the tips separate or the raised shafts diverge behind the shoulder', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.86, true).vrm, 'lateral-return');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const body = model.getProfile(), [a, b] = body.lengths[0];
      const tip = new Vector3(-.90, -.15, .05).multiplyScalar(a + b)
        .add(new Vector3(...body.roots[0])).add(new Vector3(...body.gripOffsets[0]))
        .add(new Vector3(...body.tipOffsets[0]));
      const sample = (separation: number, oppositeYaw?: number) => {
        const pose = createRestRigPose(profile, DEFAULT_KIT);
        new Quaternion().toArray(pose, 57);
        if (oppositeYaw !== undefined) new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), oppositeYaw).toArray(pose, 61);
        tip.toArray(pose, 9);
        tip.clone().add(new Vector3(separation, 0, 0)).toArray(pose, 21);
        shared.applyPose(pose);
        const left = shared.getContactSamples()[0];
        expect(left.errorMeters).toBeLessThan(1e-6);
        return left;
      };
      const close = sample(.24), wide = sample(.55);
      expect(close.shaftDirection![2]).toBeCloseTo(1, 6);
      expect(wide.elbowInteriorDegrees!).toBeLessThan(close.elbowInteriorDegrees! - 5);
      expect(sample(.4).elbowInteriorDegrees!).toBeGreaterThan(wide.elbowInteriorDegrees!);
      expect(sample(.24)).toEqual(close);
      // A trailing wrist has less time to begin bending on the return.
      // Only the opposite shaft moves while the tips keep their spacing.
      tip.z -= .24 * (a + b);
      const parallel = sample(.15, 0), separated = sample(.15, -1.2);
      expect(parallel.shaftDirection![2]).toBeCloseTo(1, 6);
      expect(separated.elbowInteriorDegrees!).toBeLessThan(parallel.elbowInteriorDegrees! - 3);
      expect(sample(.15, 0)).toEqual(parallel);
    } finally { shared.dispose(); }
  });

  it('leaves room for the elbow on a high rebound without moving the tip or changing a fixed palm', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.86, true).vrm, 'high-rebound');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const rebound = (palmOrientation: 'natural' | 'down', direction = new Vector3(-.75, .60, .05)) => {
        const profile = shared.setCalibration({ ...shared.getCalibration(), palmOrientation }, DEFAULT_KIT);
        const body = model.getProfile(), [a, b] = body.lengths[0];
        const pose = createRestRigPose(profile, DEFAULT_KIT);
        const offset = new Vector3(...body.gripOffsets[0]).add(new Vector3(...body.tipOffsets[0]));
        const wrist = direction.clone().multiplyScalar(a + b).add(new Vector3(...body.roots[0]));
        new Quaternion().toArray(pose, 57);
        wrist.add(offset).toArray(pose, 9);
        const copy = pose.slice();
        shared.applyPose(pose);
        const sample = shared.getContactSamples()[0];
        expect(pose).toEqual(copy);
        expect(sample.errorMeters).toBeLessThan(1e-6);
        return sample;
      };
      const natural = rebound('natural'), fixed = rebound('down');
      expect(natural.elbowInteriorDegrees!).toBeLessThan(fixed.elbowInteriorDegrees! - 5);
      expect(fixed.shaftDirection![2]).toBeCloseTo(1, 6);
      // A raised crossing with more wrist room formerly held the upper
      // arm at 118°. Settle the elbow while retaining the bend and tip.
      const crossing = rebound('natural', new Vector3(.25, .50, .75));
      expect(crossing.upperArmElevationDegrees!).toBeLessThan(110);
      expect(crossing.elbowInteriorDegrees!).toBeGreaterThan(110);
      expect(crossing.wristSwingDegrees!).toBeLessThan(45);
      expect(rebound('natural')).toEqual(natural);
    } finally { shared.dispose(); }
  });

  it('relaxes the natural grip on a short arm while preserving the shaft, tip and measured lengths', () => {
    const { vrm, bones } = generatedVRM(.86, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'short-natural-grip');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const rest = createRestRigPose(profile, DEFAULT_KIT), pose = rest.slice();
      // The source elbow plane on its own gives a 39.7° wrist at this angle.
      const tool = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), .25)
        .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -.30));
      tool.toArray(pose, 57);
      pose.set([-.3, .86, .7], 9);
      const original = pose.slice();
      shared.applyPose(pose);
      const actual = shared.getContactSamples()[0];
      expect(actual.wristSwingDegrees).toBeLessThan(30);
      expect(actual.elbowInteriorDegrees).toBeGreaterThan(72);
      expect(actual.upperArmElevationDegrees).toBeLessThan(71);
      expect(actual.errorMeters).toBeLessThan(1e-6);
      const axis = new Vector3(0, 0, 1).applyQuaternion(tool);
      axis.x *= -1;
      expect(axis.distanceTo(new Vector3(...actual.shaftDirection!))).toBeLessThan(1e-6);
      const elbow = bones.leftLowerArm!.getWorldPosition(new Vector3());
      expect(elbow.distanceTo(bones.leftUpperArm!.getWorldPosition(new Vector3()))).toBeCloseTo(.86 * .25, 6);
      expect(elbow.distanceTo(bones.leftHand!.getWorldPosition(new Vector3()))).toBeCloseTo(.86 * .22, 6);
      shared.applyPose(rest);
      shared.applyPose(pose);
      expect(shared.getContactSamples()[0]).toEqual(actual);
      expect(pose).toEqual(original);
      // A uniform lateral sweep through weak roll alignment should keep
      // consecutive wrist steps within 0.7 mm of one another.
      const [before, middle, after] = [-.42, -.40, -.38].map(x => {
        const sweep = pose.slice();
        sweep.set([x, .8, .5], 9);
        shared.applyPose(sweep);
        expect(shared.getContactSamples()[0].errorMeters).toBeLessThan(1e-6);
        return bones.leftHand!.getWorldPosition(new Vector3());
      });
      expect(after.sub(middle).distanceTo(middle.sub(before))).toBeLessThan(.0007);
    } finally { shared.dispose(); }
  });

  it('uses a bounded, seek-independent lean only around an assigned cross-body reach', () => {
    const { vrm }=generatedVRM(.8,true);
    const model=new VRMHumanoidRigAdapter(vrm,'short-arms');
    const shared=new SharedHumanoidRigAdapter(model);
    try {
      const profile=shared.setCalibration(shared.getCalibration(),DEFAULT_KIT);
      const pose=createRestRigPose(profile,DEFAULT_KIT);
      const target:Vec3=[.4,1.21,.8];
      pose.set(target,9);
      const plan:PerformancePlan={schemaVersion:2,duration:4,tempoCount:1,diagnostics:[],kit:DEFAULT_KIT,
        hits:[{id:1,limb:0,time:2,velocity:90,track:1,tick:960,channel:9,note:49,instrument:'crash',target}]};
      const copy=structuredClone(plan);
      const sample=(t:number,source=plan)=>{
        shared.applyAt(pose,source,t);
        return shared.getContactSamples()[0].errorMeters;
      };
      const before=sample(1), early=sample(1.89), impact=sample(2);
      expect(before).toBeGreaterThan(.01);
      expect(early).toBeLessThan(before);
      expect(impact).toBeLessThan(early);
      expect(sample(3)).toBe(before);
      expect(sample(2)).toBe(impact);
      expect(sample(2,{...plan,hits:[{...plan.hits[0],limb:null}]})).toBe(before);
      expect(plan).toEqual(copy);
    } finally { shared.dispose(); }
  });

  it('anchors a same-side lip with the shortened wrist lever after a seek on a small shared body', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.74, true).vrm, 'shared-shoulder');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const pose = createRestRigPose(shared.setCalibration(shared.getCalibration(), DEFAULT_KIT), DEFAULT_KIT);
      const body = model.getProfile(), [a,b] = body.lengths[1];
      const [back] = STICK_PROFILE.terminal.at(-1)!;
      const link = new Vector3(...body.gripOffsets[1]).add(new Vector3(...body.tipOffsets[1]));
      link.z -= back;
      const toward = new Vector3(.46, .16, .87).normalize();
      const lip = new Vector3(...body.roots[1]).addScaledVector(toward, .99 * (a + b + link.length()));
      const axis = new Vector3(.06,.28,.96).normalize(), normal: Vec3 = [0,1,0];
      new Quaternion().setFromUnitVectors(new Vector3(0,0,1),axis).toArray(pose,61);
      const bead = lip.clone().add(new Vector3(...shoulderOffset(axis.toArray(), normal)!));
      bead.toArray(pose,21);
      const plan: PerformancePlan = { schemaVersion: 2, duration: 4, tempoCount: 1, diagnostics: [], kit: DEFAULT_KIT,
        hits: [{ id: 0, limb: 1, time: 2, velocity: 105, track: 1, tick: 960, channel: 9, note: 57, instrument: 'crash',
          target: bead.toArray() }],
        contactEvents: [{ version: 1, id: 'hit:0:edge', sourceEventId: '1:1', hitId: 0, time: 2, timeUs: 2000000,
          velocity: 105, limb: 1, toolPart: 'stickShoulder', role: 'primary', pieceId: 'crashRight', surfaceId: 'edge',
          frame: 'world', localPoint: lip.toArray(), localNormal: normal, mechanismOffset: [0,0,0], status: 'planned' }] };
      const original = pose.slice();
      const measure = (t: number) => {
        shared.applyAt(pose, plan, t);
        const actual = rigContactMarker(plan.contactEvents![0], shared.getContactSamples())!;
        return lip.distanceTo(new Vector3(-actual[0],actual[1],actual[2]));
      };
      const atImpact = measure(2);
      expect(atImpact).toBeLessThan(1e-6);
      expect(measure(3)).toBeGreaterThan(atImpact);
      expect(measure(2)).toBe(atImpact);
      expect(pose).toEqual(original);
    } finally { shared.dispose(); }
  });

  it.each([0, 1])('sustains a distant bell across rebounds and preserves a simultaneous backbeat on side %i', side => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.8, true, true).vrm, 'short-bell');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const pose = createRestRigPose(shared.setCalibration(shared.getCalibration(), DEFAULT_KIT), DEFAULT_KIT);
      const body = model.getProfile(), [a, b] = body.lengths[side], other = 1 - side;
      const link = (l: number) => new Vector3(...body.gripOffsets[l]).add(new Vector3(...body.tipOffsets[l]));
      const axis = new Vector3(side ? .81 : -.81, .08, .58).normalize();
      const reach = a + b + link(side).length(), root = new Vector3(...body.roots[side]);
      const target = root.clone().addScaledVector(axis, reach * 1.065);
      const snare = new Vector3(...body.roots[other]).add(new Vector3(0, -.21, .47));
      target.toArray(pose, 12 * side + 9);
      snare.toArray(pose, 12 * other + 9);
      new Quaternion().setFromUnitVectors(link(side).normalize(), axis).toArray(pose, 57 + 4 * side);
      new Quaternion().setFromUnitVectors(link(other).normalize(), new Vector3(0, 0, 1)).toArray(pose, 57 + 4 * other);
      const bell = { id: 1, time: 2, limb: side, velocity: 90, track: 1, tick: 960, channel: 9, note: 53,
        instrument: 'ride', articulation: 'bell', target: target.toArray() as Vec3 } as const;
      const plan: PerformancePlan = { schemaVersion: 2, duration: 4, tempoCount: 1, diagnostics: [], kit: DEFAULT_KIT,
        hits: [bell, { ...bell, id: 2, limb: other, instrument: 'snare', articulation: 'center', note: 38, target: snare.toArray() },
          { ...bell, id: 3, time: 2.21 }] };
      const at = (time: number, input = pose, score = plan) => {
        let result!: Float32Array;
        shared.applyAt(input, score, time, p => result = p);
        return result;
      };
      const source = pose.slice();
      at(1);
      expect(shared.getContactSamples()[side].errorMeters).toBeGreaterThan(.01);
      const strike = at(2);
      for (const hand of [side, other]) {
        expect(shared.getContactSamples()[hand].errorMeters).toBeLessThan(1e-6);
        const tip = 12 * hand + 9;
        expect(strike.slice(tip, tip + 3)).toEqual(pose.slice(tip, tip + 3));
      }
      const rebound = pose.slice();
      root.clone().addScaledVector(axis, 1.16 * reach).toArray(rebound, 12 * side + 9);
      const raised = at(2.105, rebound);
      expect(raised.slice(73)).toEqual(strike.slice(73));
      const high = new Vector3().fromArray(raised, 12 * side + 9);
      expect(high.distanceTo(new Vector3().fromArray(raised, 12 * side))).toBeLessThanOrEqual(.951 * reach);
      expect(shared.getContactSamples()[side].errorMeters).toBeLessThan(1e-6);
      expect(at(2)).toEqual(strike);
      expect(at(2, pose, { ...plan, hits: [...plan.hits].reverse() })).toEqual(strike);
      expect(pose).toEqual(source);
    } finally { shared.dispose(); }
  });

  it('anticipates long reaches and keeps a simultaneous stroke independent of input order', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.74, true).vrm, 'short-reach');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const pose = createRestRigPose(shared.setCalibration(shared.getCalibration(), DEFAULT_KIT), DEFAULT_KIT);
      const body = model.getProfile(), [a, b] = body.lengths[0];
      const offset = new Vector3(...body.gripOffsets[0]).add(new Vector3(...body.tipOffsets[0]));
      const root = new Vector3(...body.roots[0]), reach = a + b + offset.length();
      const toward = new Vector3(.66, .22, .72).normalize();
      const hit = { id: 1, limb: 0, time: 2, velocity: 90, track: 1, tick: 960, channel: 9, note: 49, instrument: 'crash',
        target: root.clone().addScaledVector(toward, 1.1 * reach).toArray() as Vec3 } as const;
      const plan: PerformancePlan = { schemaVersion: 2, duration: 4, tempoCount: 1, diagnostics: [], kit: DEFAULT_KIT, hits: [hit] };
      const error = (axis: Vector3, time: number, score: PerformancePlan) => {
        root.clone().addScaledVector(axis, reach + .003).toArray(pose, 9);
        new Quaternion().setFromUnitVectors(offset.clone().normalize(), axis).toArray(pose, 57);
        shared.applyAt(pose, score, time);
        return shared.getContactSamples()[0].errorMeters;
      };
      expect(error(toward, 1.76, plan)).toBeLessThan(1e-6);
      expect(error(toward, 1.69, plan)).toBeGreaterThan(.002);
      const own = new Vector3(-.45, .18, .87).normalize();
      const first = { ...hit, target: root.clone().addScaledVector(own, .96 * reach).toArray() as Vec3 };
      const second = { ...hit, id: 2, limb: 1 as const, target: body.roots[1] };
      const preceding = { ...first, id: 3, time: 1 };
      const pedal = { ...first, id: 4, limb: 3 as const, instrument: 'kick' as const, time: 1.92 };
      for (const pair of [[first, second], [second, first]]) {
        expect(error(own, 1.88, { ...plan, hits: [preceding, pedal, ...pair] })).toBeLessThan(1e-6);
        expect(error(own, 1.88, { ...plan, hits: [{ ...preceding, time: 1.78 }, ...pair] })).toBeGreaterThan(.002);
      }
    } finally { shared.dispose(); }
  });

  it('gives a high crossing room to return through a hand rest and eases past the reach window', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.8, true).vrm, 'return');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const pose = createRestRigPose(shared.setCalibration(shared.getCalibration(), DEFAULT_KIT), DEFAULT_KIT);
      const target: Vec3 = [.43, 1.34, .78];
      const hit = { id: 1, limb: 0, time: 2, velocity: 90, track: 1, tick: 960, channel: 9, note: 49, instrument: 'crash', target } as const;
      const plan: PerformancePlan = { schemaVersion: 2, duration: 4, tempoCount: 1, diagnostics: [], kit: DEFAULT_KIT,
        hits: [hit, { ...hit, id: 2, time: 2.08, limb: 3, instrument: 'kick' },
          { ...hit, id: 3, time: 2.65, limb: 1 }] };
      const busy = { ...plan, hits: [hit, { ...hit, id: 4, limb: 1 as const, time: 2.23 }] };
      const simultaneous = { ...hit, id: 5, limb: 1 as const };
      const depth = (time: number, score = plan) => {
        shared.applyAt(pose, score, time);
        return model.humanoid.getRawBoneNode('rightUpperArm')!.getWorldPosition(new Vector3()).z;
      };
      const rest = depth(1);
      const peak = depth(2.145);
      expect(peak).toBeLessThan(depth(2.145, busy) - .01);
      expect(depth(2.145, busy) - peak).toBeLessThanOrEqual(.035001);
      // The return eases at both ends and shares the travel across the
      // two middle quarters, even when evaluated in reverse order.
      const shift = (u: number) => depth(2 + u * .145, busy) - depth(2 + u * .145);
      const total = shift(1);
      expect(shift(.75) / total).toBeCloseTo(5 / 6, 1);
      expect(shift(.25) / total).toBeCloseTo(1 / 6, 1);
      // The ending and both input orders of a two-hand hit retain the
      // ordinary reach. Neither should initiate a single-hand return.
      for (const hits of [[hit], [simultaneous, ...plan.hits], [hit, simultaneous, ...plan.hits.slice(1)]]) {
        expect(depth(2.145, { ...plan, hits })).toBe(depth(2.145, busy));
      }
      expect(depth(2, busy)).toBe(depth(2));
      expect(depth(2.2199)).toBeCloseTo(depth(2.2201), 3);
      expect(depth(2.23)).toBeLessThan(rest - .005);
      expect(depth(2.32)).toBeCloseTo(rest, 6);
      expect(depth(2.145)).toBe(peak);
    } finally { shared.dispose(); }
  });

  it('eases shoulder tilt through a turn without snapping to full lean at a small yaw', () => {
    const model = new VRMHumanoidRigAdapter(generatedVRM(.65, true).vrm, 'short-reach');
    const shared = new SharedHumanoidRigAdapter(model);
    try {
      const profile = shared.setCalibration(shared.getCalibration(), DEFAULT_KIT);
      const pose = createRestRigPose(profile, DEFAULT_KIT);
      const torso = new Quaternion();
      model.applyPose = applied => { torso.fromArray(applied, 73).normalize(); };
      const tilt = (yaw: number) => {
        const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
        turn.toArray(pose, 73);
        shared.applyPose(pose);
        return torso.angleTo(turn);
      };
      const half = tilt(.08), full = tilt(.16);
      expect(full).toBeGreaterThan(.01);
      expect(half).toBeCloseTo(full / 2, 5);
      expect(tilt(.22)).toBeCloseTo(full, 5);
      expect(tilt(0)).toBeCloseTo(0, 6);
      expect(tilt(.08)).toBe(half);
    } finally { shared.dispose(); }
  });

  it('keeps a single native profile, real tool contacts and stable raw joints through seek and mode changes', () => {
    const { vrm, bones } = generatedVRM(1, true);
    const model = new VRMHumanoidRigAdapter(vrm, 'shared-test');
    const native = new NativeHumanoidRigAdapter(), shared = new SharedHumanoidRigAdapter(model);
    const before = model.getProfile(), seat = native.getCalibration();
    expect(shared.root).toBe(model.root);
    expect(shared.measureCalibration({ ...seat, seatHeight: .7 }, DEFAULT_KIT)).toEqual(native.measureCalibration({ ...seat, seatHeight: .7 }, DEFAULT_KIT));
    expect(model.getProfile()).toEqual(before);
    const profile = shared.setCalibration(seat, DEFAULT_KIT);
    expect(JSON.stringify(profile)).toBe(JSON.stringify(native.getProfile()));
    expect(shared.getProfile()).toEqual(native.getProfile());
    expect(model.getProfile().lengths).toEqual(before.lengths);
    const pose = createRestRigPose(profile, DEFAULT_KIT), copy = pose.slice();
    shared.applyPose(pose);
    const initial = matrices(model), samples = shared.getContactSamples();
    expect(samples.every(sample => sample.errorMeters < 1e-6)).toBe(true);
    expect(pose).toEqual(copy);
    expect(bones.leftToes!.getWorldPosition(new Vector3()).y - samples[2].actual[1]).toBeCloseTo(.015, 6);
    expect(model.root.getObjectByName('leftHandActualStickTip')!.parent!.parent).toBe(bones.leftHand);
    const moved = pose.slice();
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .12).toArray(moved, 73);
    shared.applyPose(moved);
    expect(matrices(model)).not.toEqual(initial);
    expect(shared.getContactSamples().every(sample => sample.errorMeters < 1e-6)).toBe(true);
    shared.applyPose(pose);
    expect(matrices(model)).toEqual(initial);
    expect(shared.getContactSamples()).toEqual(samples);
    expect(shared.detachModel()).toBe(model);
    shared.dispose();
    const fitted = model.setCalibration(seat, DEFAULT_KIT);
    model.applyPose(createRestRigPose(fitted, DEFAULT_KIT));
    expect(model.getContactSamples().every(sample => sample.errorMeters < 1e-6)).toBe(true);
    expect(model.root.getObjectByName('leftFootSoleContact')!.position.y).toBe(-.025);
    model.dispose(); native.dispose();
  });

  it('reports true residuals for impossible targets without extending the raw bones', () => {
    const { vrm, bones } = generatedVRM(.8);
    const model = new VRMHumanoidRigAdapter(vrm, 'small');
    const shared = new SharedHumanoidRigAdapter(model);
    const pose = createRestRigPose(shared.getProfile(), DEFAULT_KIT);
    pose[11] += 2;
    shared.applyPose(pose);
    const sample = shared.getContactSamples()[0];
    expect(sample.expected[2]).toBe(pose[11]);
    expect(sample.errorMeters).toBeGreaterThan(1);
    const upper = bones.leftUpperArm!.getWorldPosition(new Vector3()), middle = bones.leftLowerArm!.getWorldPosition(new Vector3());
    expect(upper.distanceTo(middle)).toBeCloseTo(.8 * .25, 6);
    expect(middle.distanceTo(bones.leftHand!.getWorldPosition(new Vector3()))).toBeCloseTo(.8 * .22, 6);
    pose[7] = NaN;
    expect(() => shared.applyPose(pose)).toThrow('finite');
    expect(shared.getContactSamples()[0]).toEqual(sample);
    shared.dispose();
  });
});

describe('VRM normalized-to-raw rest basis and actual tool attachments', () => {
  it.each([.86, 1.12])('fits a diagonal grip from measured %s finger geometry with arbitrary raw rest bases', proportion => {
    const {vrm} = generatedVRM(proportion, true), rig = new VRMHumanoidRigAdapter(vrm, `generated-fingers-${proportion}`);
    // Reconstruct the constructor's accepted layout, including its yawed
    // hi-hat pedal. Omitting the kit explicitly requests the legacy +Z frame.
    const profile = rig.getProfile(), pose = createRestRigPose(profile, DEFAULT_KIT);
    expect(Math.hypot(...profile.gripOffsets[0])).toBeGreaterThan(.03 * proportion);
    expect(profile.gripOffsets[0][0]).toBeCloseTo(-profile.gripOffsets[1][0], 6);
    for (const side of ['left', 'right'] as const) {
      const socket = rig.root.getObjectByName(`${side}HandToolSocket`)!;
      const wrist = vrm.humanoid.getRawBoneNode(`${side}Hand`)!.getWorldPosition(new Vector3());
      const handForward = vrm.humanoid.getRawBoneNode(`${side}MiddleProximal`)!.getWorldPosition(new Vector3()).sub(wrist).normalize();
      const shaft = new Vector3(0, 0, 1).applyQuaternion(socket.getWorldQuaternion(new Quaternion()));
      // A horizontal shaft and a thumb-up hand can now have a parallel forearm
      // inside the common 0.6-radian wrist bound. Measure actual attached bones
      // and the socket, independently of the adapter's control-frame metadata.
      expect(shaft.angleTo(handForward)).toBeLessThan(.6);
      const proximal = socket.worldToLocal(vrm.humanoid.getRawBoneNode(`${side}IndexProximal`)!.getWorldPosition(new Vector3()));
      const distal = socket.worldToLocal(vrm.humanoid.getRawBoneNode(`${side}IndexDistal`)!.getWorldPosition(new Vector3()));
      const grip = new Vector3(...profile.gripOffsets[side === 'left' ? 0 : 1]); grip.x *= -1;
      proximal.sub(grip); distal.sub(grip);
      expect(proximal.x * distal.x + proximal.y * distal.y).toBeLessThan(0);
      expect(Math.hypot(distal.x, distal.y)).toBeGreaterThan(.005);
      expect(vrm.humanoid.getNormalizedBoneNode(`${side}ThumbMetacarpal`)!.quaternion.angleTo(new Quaternion())).toBeGreaterThan(.01);
    }
    const before = matrices(rig), calibration = rig.getCalibration(), moved = rig.setCalibration({seatHeight: .55, seatForward: .12});
    rig.applyPose(createRestRigPose(moved, DEFAULT_KIT)); expect(rig.getContactSamples().every(sample => sample.errorMeters < 1e-6)).toBe(true);
    rig.setCalibration(calibration); rig.applyPose(pose); expect(matrices(rig)).toEqual(before);
    expect(rig.getProfile().lengths).toEqual(profile.lengths); rig.dispose();
  });
  it.each([0, 1])('opens only the supporting fingers on side %i and restores the matched grip on seek', limb => {
    const {vrm} = generatedVRM(1, true);
    const rig = new VRMHumanoidRigAdapter(vrm, 'supported-grip');
    const profile = rig.getProfile(), rest = createRestRigPose(profile);
    const q = new Quaternion().fromArray(rest, 57 + 4 * limb);
    const hand = (i: number) => i ? 'right' : 'left';
    const index = (i: number) => vrm.humanoid.getNormalizedBoneNode(`${hand(i)}IndexIntermediate`)!.quaternion.clone();
    const thumb = vrm.humanoid.getNormalizedBoneNode(`${hand(limb)}ThumbDistal`)!;
    const opposed = thumb.quaternion.clone(), other = index(1 - limb);
    const sample = (slide: number) => {
      const pose = rest.slice(), tip = limb * 12 + 9;
      new Vector3().fromArray(rest, tip).add(new Vector3(0, 0, -slide).applyQuaternion(q)).toArray(pose, tip);
      rig.applyPose(pose);
      expect(index(1 - limb)).toEqual(other);
      expect(thumb.quaternion.equals(opposed)).toBe(true);
      expect(rig.getContactSamples()[limb].errorMeters).toBeLessThan(1e-6);
      return index(limb);
    };
    const matched = sample(0), open = sample(.125), midway = sample(.06);
    expect(open.angleTo(matched)).toBeGreaterThan(.1);
    expect(midway.angleTo(open)).toBeCloseTo(midway.angleTo(matched), 4);
    expect(sample(.125)).toEqual(open);
    expect(sample(0)).toEqual(matched);
    rig.dispose();
  });
  it.each([.86, 1.12])('preserves %s proportions, nonidentity raw rest bases and node constraints through seeking', proportion => {
    const {vrm, helper, bones} = generatedVRM(proportion);
    expect(bones.leftHand!.getWorldQuaternion(new Quaternion()).angleTo(new Quaternion())).toBeGreaterThan(.2);
    const rig = new VRMHumanoidRigAdapter(vrm, `generated-${proportion}`), scene = new Group(); scene.add(rig.root);
    const profile = rig.getProfile(), rest = createRestRigPose(profile), changed = rest.slice();
    expect(profile.lengths[0][0]).toBeCloseTo(.25 * proportion, 10);
    expect(profile.lengths[0][1]).toBeCloseTo(.22 * proportion, 10);
    const q = new Quaternion().setFromAxisAngle(new Vector3(.3, .8, .2).normalize(), -.75);
    changed.set(q.toArray(), 57);
    const offset = new Vector3(...profile.gripOffsets[0]).add(new Vector3(...profile.tipOffsets[0])).applyQuaternion(q);
    changed.set(new Vector3().fromArray(changed, 6).add(offset).toArray(), 9);
    rig.applyPose(rest); const initial = matrices(rig), initialHelper = helper.quaternion.clone();
    rig.applyPose(changed); const modified = matrices(rig);
    expect(helper.quaternion.angleTo(initialHelper)).toBeGreaterThan(.01);
    for (const pose of [rest, changed, changed, rest, changed]) {
      rig.applyPose(pose);
      const expected = pose === rest ? initial : modified;
      expect(Math.max(...matrices(rig).map((v, i) => Math.abs(v - expected[i])))).toBeLessThan(1e-10);
      expect(rig.getContactSamples().every(sample => sample.errorMeters < 1e-6)).toBe(true);
      expect(bones.leftUpperArm!.getWorldPosition(new Vector3()).distanceTo(bones.leftLowerArm!.getWorldPosition(new Vector3()))).toBeCloseTo(profile.lengths[0][0], 6);
      expect(bones.leftLowerArm!.getWorldPosition(new Vector3()).distanceTo(bones.leftHand!.getWorldPosition(new Vector3()))).toBeCloseTo(profile.lengths[0][1], 6);
      rig.root.traverse(node => expect(node.matrixWorld.determinant()).toBeGreaterThan(0));
    }
    expect(rig.root.getObjectByName('leftHandActualStickTip')!.parent!.parent).toBe(bones.leftHand);
    rig.dispose(); expect(rig.root.parent).toBeNull();
  });

  it('creates the first-person head-erased mesh and applies model visibility to both camera layers', () => {
    const {vrm: source, bones} = generatedVRM(), geometry = new BufferGeometry();
    // Two authored triangles: one fully head-weighted, the other hip-weighted.
    geometry.setAttribute('position', new Float32BufferAttribute([-.04, 1.45, 0, .04, 1.45, 0, 0, 1.53, 0, -.1, .9, 0, .1, .9, 0, 0, 1.1, 0], 3));
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
    geometry.setIndex([0, 1, 2, 3, 4, 5]);
    const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial()); mesh.name = 'GeneratedBody';
    source.scene.add(mesh); source.scene.updateMatrixWorld(true); mesh.bind(new Skeleton([bones.hips!, bones.head!]));
    const vrm = new VRM({scene: source.scene, humanoid: source.humanoid, meta: source.meta, nodeConstraintManager: source.nodeConstraintManager,
      firstPerson: new VRMFirstPerson(source.humanoid, [{meshes: [mesh], type: 'auto'}])});
    const rig = new VRMHumanoidRigAdapter(vrm, 'generated-first-person');
    const erased = vrm.scene.getObjectByName('GeneratedBody(erase)') as SkinnedMesh;
    expect(erased).toBeInstanceOf(SkinnedMesh);
    expect([...erased.geometry.getIndex()!.array]).toEqual([3, 4, 5]);
    const player = new PerspectiveCamera(); player.layers.enable(9);
    const outside = new PerspectiveCamera(); outside.layers.enable(10);
    expect(player.layers.test(mesh.layers)).toBe(false); expect(player.layers.test(erased.layers)).toBe(true);
    expect(outside.layers.test(mesh.layers)).toBe(true); expect(outside.layers.test(erased.layers)).toBe(false);
    rig.setFirstPerson(true); expect(rig.getContactSamples().every(sample => sample.errorMeters < 1e-6)).toBe(true);
    rig.setModelVisible(false); expect(mesh.visible).toBe(false); expect(erased.visible).toBe(false);
    rig.setModelVisible(true); expect(mesh.visible).toBe(true); expect(erased.visible).toBe(true);
    rig.dispose();
  });

  it('rejects nonuniform skeletal ancestor scale before taking ownership', () => {
    const {vrm} = generatedVRM(); vrm.scene.scale.set(1, 1.2, .8);
    expect(() => new VRMHumanoidRigAdapter(vrm, 'generated-bad-scale')).toThrow('Nonuniform');
    expect(vrm.scene.parent).toBeNull();
  });

  it('accepts absent optional fingers and keeps the neutral hand socket usable', () => {
    const {vrm} = generatedVRM();
    for (const side of ['left', 'right'] as const) {
      expect(vrm.humanoid.getNormalizedBoneNode(`${side}IndexProximal`)).toBeNull();
      expect(vrm.humanoid.getNormalizedBoneNode(`${side}ThumbDistal`)).toBeNull();
    }
    const rig = new VRMHumanoidRigAdapter(vrm, 'generated-no-fingers'), profile = rig.getProfile();
    for (const grip of profile.gripOffsets.slice(0, 2)) expect(new Vector3(...grip).length()).toBeLessThan(.09);
    rig.applyPose(createRestRigPose(profile));
    expect(rig.getContactSamples().every(sample => sample.errorMeters < 1e-6)).toBe(true);
    expect(rig.root.getObjectByName('leftHandActualStickTip')).toBeDefined();
    expect(rig.root.getObjectByName('rightHandActualStickTip')).toBeDefined();
    rig.dispose();
  });

  it.each(['zero-segments', 'coincident-proximals', 'parallel-palm-basis'])('keeps optional %s finger geometry finite with a generic fallback', variant => {
    const {vrm} = generatedVRM(1, true);
    for (const side of ['left', 'right'] as const) for (const finger of ['Index', 'Middle', 'Ring', 'Little'] as const) {
      for (const segment of ['Proximal', 'Intermediate', 'Distal'] as const) {
        const name = `${side}${finger}${segment}` as VRMHumanBoneName;
        for (const node of [vrm.humanoid.getNormalizedBoneNode(name)!, vrm.humanoid.getRawBoneNode(name)!]) {
          if (variant === 'zero-segments' || segment === 'Proximal') node.position.set(0, 0, variant === 'parallel-palm-basis' ? .05 : 0);
        }
      }
    }
    const rig = new VRMHumanoidRigAdapter(vrm, `generated-${variant}`);
    for (const palmOrientation of ['natural', 'up', 'inward', 'down'] as const) {
      const profile = rig.setCalibration({...rig.getCalibration(), palmOrientation}); rig.applyPose(createRestRigPose(profile));
      expect(matrices(rig).every(Number.isFinite)).toBe(true);
      expect(rig.getContactSamples().every(sample => sample.errorMeters < 1e-6)).toBe(true);
    }
    rig.dispose();
  });
});
