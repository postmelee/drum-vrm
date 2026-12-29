import { describe, expect, it, vi } from 'vitest';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Quaternion, Ray, Skeleton,
  SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { DrapeField, SleeveDrape, type DrapedArm } from '../src/rig-drape';
import { FabricSkin, type FabricWeight } from '../src/rig-skin';
import { createRestRigPose, NativeHumanoidRigAdapter, NormalizedHumanoidRigAdapter } from '../src/rig-humanoid';
import type { BodyGeometry } from '../src/types';

const body: BodyGeometry = {
  version: 1, sampleCount: 180, source: 'mesh-estimate',
  torso: { center: [0, .94, .20], halfExtents: [.142, .15, .11] },
  armRadii: [[.068, .052], [.068, .052]], handRadii: [.046, .046],
};
const blank = { torso: 0, leftUpper: 0, rightUpper: 0, leftLower: 0, rightLower: 0 };
const origin = new Vector3(0, 1, .2);
const makeArms = (): DrapedArm[] => [1, -1].map(s => ({
  shoulder: new Vector3(s * .10, 1.08, .20),
  elbow: new Vector3(s * .23, .97, .32),
  wrist: new Vector3(s * .09, .99, .46),
  tip: new Vector3(-s * .10, .93 + s * .11, .73),
  butt: new Vector3(s * .13, 1.01, .41),
}));

function moved(field: DrapeField, p: Vector3, weights: Partial<FabricWeight>) {
  const result = p.clone();
  field.deform(result, { ...blank, ...weights }, new Quaternion());
  return result;
}

describe('colliding sleeves on a measured frame', () => {
  it('parts a contact on either side, preserves remote points and follows torso rotation', () => {
    const arms = makeArms(), initial = structuredClone(arms);
    const field = new DrapeField(origin, new Quaternion(), arms, body, [0, 0]);
    const p = new Vector3(.118, 1.021, .247);
    const sleeve = moved(field, p, { leftUpper: 1 });
    const jacket = moved(field, p, { torso: 1 });
    expect(sleeve.distanceTo(jacket)).toBeGreaterThan(.003);
    expect(sleeve.x).toBeGreaterThan(jacket.x);
    expect(sleeve.distanceTo(p)).toBeLessThan(.04);
    expect(jacket.distanceTo(p)).toBeLessThan(.04);
    const right = new Vector3(-p.x, p.y, p.z);
    expect(moved(field, right, { rightUpper: 1 }).x).toBeCloseTo(-sleeve.x, 9);
    expect(moved(field, right, { torso: 1 }).x).toBeCloseTo(-jacket.x, 9);
    const outside = new Vector3(.231, 1.09, .321);
    expect(moved(field, outside, { leftUpper: 1 })).toEqual(outside);
    const turn = new Quaternion().setFromAxisAngle(new Vector3(.3, .8, 0).normalize(), .61);
    const reframe = (pt: Vector3) => pt.clone().sub(origin).applyQuaternion(turn).add(origin);
    const rotated = arms.map(a => ({ ...a, shoulder: reframe(a.shoulder), elbow: reframe(a.elbow), wrist: reframe(a.wrist),
      tip: reframe(a.tip), butt: reframe(a.butt) }));
    const next = new DrapeField(origin, turn, rotated, body, [0, 0]);
    expect(moved(next, reframe(p), { torso: 1 }).distanceTo(reframe(jacket))).toBeLessThan(1e-8);
    expect(structuredClone(arms)).toEqual(initial);
  });

  it('bends a long opening back across the separating plane without moving the forearm base', () => {
    const arms = makeArms(), length = .23;
    const ordinary = new DrapeField(origin, new Quaternion(), arms, body, [.01, .01]);
    const long = new DrapeField(origin, new Quaternion(), arms, body, [length, length]);
    for (const [side, arm] of arms.entries()) {
      const weights = side ? { rightLower: 1 } : { leftLower: 1 };
      const outward = side ? -1 : 1;
      const dir = arm.wrist.clone().sub(arm.elbow).normalize();
      const rim = arm.wrist.clone().addScaledVector(dir, length);
      expect(outward * rim.x).toBeLessThan(0);
      expect(moved(ordinary, rim, weights)).toEqual(rim);
      expect(moved(long, arm.elbow, weights)).toEqual(arm.elbow);
      expect(moved(long, rim, blank)).toEqual(rim);
      const reduced = moved(long, rim, weights);
      expect(reduced.x * outward).toBeGreaterThan(0);
      expect(reduced.distanceTo(arm.wrist)).toBeGreaterThan(.045);
      expect(reduced.distanceTo(arm.wrist)).toBeLessThan(length);
      const other = arms[1 - side], shaft = other.tip.clone().sub(other.butt);
      const across = new Vector3().crossVectors(dir, new Vector3(0, 1, 0)).normalize();
      const vertical = new Vector3().crossVectors(dir, across);
      for (let i = 0; i < 32; i++) {
        const a = Math.PI * i / 16;
        const p = rim.clone().addScaledVector(across, .065 * Math.cos(a)).addScaledVector(vertical, .065 * Math.sin(a));
        const q = moved(long, p, weights);
        const t = q.clone().sub(other.butt).dot(shaft) / shaft.lengthSq();
        expect(q.distanceTo(other.butt.clone().addScaledVector(shaft, Math.min(1, Math.max(0, t))))).toBeGreaterThan(.006);
        expect(q.x * outward).toBeGreaterThan(0);
      }
    }
  });

  it.each(['straight', 'flared'])('keeps the full handle inside a %s sleeve beside the waist', shape => {
    // A thin cylinder and a bell with the same wrist. The shaft slopes
    // towards the jacket, where a horizontal push would close the opening.
    for (const [inset, drop, back] of [[.014, .052, .033], [.005, .046, .055], [.005, .057, -.012]]) {
      const arms = [1, -1].map(sign => {
        const wrist = new Vector3(sign * .204, .795, .317);
        const butt = wrist.clone().sub(new Vector3(sign * inset, drop, back));
        const tip = butt.clone().addScaledVector(new Vector3(-sign * .63, .44, .74).normalize(), .415);
        return { shoulder: new Vector3(sign * .11, 1.046, .18), elbow: wrist.clone().setZ(.117), wrist, butt, tip };
      });
      const field = new DrapeField(origin, new Quaternion(), arms, body, [.24, .24]);
      for (const [l, arm] of arms.entries()) {
        const weights = l ? { rightLower: 1 } : { leftLower: 1 };
        const axis = arm.tip.clone().sub(arm.butt).normalize();
        const side = new Vector3(0, 1, 0).cross(axis).normalize(), up = axis.clone().cross(side);
        const count = 16;
        const bands = Array.from({ length: 19 }, (_, j) => Array.from({ length: count }, (_, i) => {
          const angle = 2 * Math.PI * i / count, r = shape === 'straight' ? .047 : .044 + .043 * j / 18;
          const pt = new Vector3(r * Math.cos(angle), r * Math.sin(angle), .02 * j - .12).add(arm.wrist);
          return moved(field, pt, weights);
        }));
        const hit = new Vector3();
        let crossings = 0;
        for (let i = 0; i <= 8; i++) {
          const angle = i * Math.PI / 4, r = i ? .006 : 0;
          const from = arm.butt.clone().addScaledVector(side, r * Math.cos(angle)).addScaledVector(up, r * Math.sin(angle));
          const ray = new Ray(from, axis);
          for (let j = 1; j < bands.length; j++) {
            for (let k = 0; k < count; k++) {
              const next = (k + 1) % count, a = bands[j - 1], b = bands[j];
              if ((ray.intersectTriangle(a[k], a[next], b[next], false, hit)
                || ray.intersectTriangle(a[k], b[k], b[next], false, hit)) && hit.distanceTo(from) <= .415) crossings++;
            }
          }
        }
        expect(crossings).toBe(0);
        expect(Math.min(...bands[6].map(p => Math.hypot(p.x, p.z - origin.z)))).toBeGreaterThan(.165);
      }
    }
  });

  it('varies continuously across ordinary, partial and long extensions', () => {
    const arms = makeArms(), a = arms[0], axis = a.wrist.clone().sub(a.elbow).normalize();
    let last = a.wrist;
    for (let i = 1; i <= 260; i++) {
      const ext = i / 1000;
      const field = new DrapeField(origin, new Quaternion(), arms, body, [ext, 0]);
      const p = moved(field, a.wrist.clone().addScaledVector(axis, ext), { leftLower: 1 });
      expect(p.distanceTo(last)).toBeLessThan(.005);
      last = p;
    }
  });
});

function testSkin() {
  const rig = new NativeHumanoidRigAdapter();
  const root = new Group(), geo = new BufferGeometry();
  const upper = rig.humanoid.getRawBoneNode('rightUpperArm')! as Bone;
  const twist = new Bone();
  upper.add(twist);
  const chest = rig.humanoid.getRawBoneNode('chest')! as Bone;
  const head = rig.humanoid.getRawBoneNode('head')! as Bone;
  const hand = rig.humanoid.getRawBoneNode('rightHand')! as Bone;
  rig.root.updateMatrixWorld(true);
  geo.setAttribute('position', new Float32BufferAttribute([
    .04, .11, .06, .04, .11, .06, .04, .11, .06, .02, .01, .1, .06, .15, .08, .04, .05, .07,
  ], 3));
  geo.setAttribute('skinIndex', new Uint16BufferAttribute([
    0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, 0,
  ], 4));
  geo.setAttribute('skinWeight', new Float32BufferAttribute([
    .5, .5, 0, 0, .5, .5, 0, 0, .5, .5, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, .5, .5, 0, 0,
  ], 4));
  const morph = new Float32BufferAttribute(new Float32Array(18), 3);
  morph.setZ(2, .025);
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = [morph];
  geo.setIndex([0, 1, 2, 0, 3, 4, 2, 3, 5]);
  geo.setDrawRange(0, 6);
  const mesh = new SkinnedMesh(geo, new MeshBasicMaterial());
  root.add(mesh);
  root.scale.setScalar(.63);
  root.rotation.y = .42;
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton([twist, chest, head, hand]);
  mesh.bind(skeleton);
  mesh.morphTargetInfluences![0] = .45;
  const world = (i: number) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
  const cleanup = () => { skeleton.dispose(); mesh.material.dispose(); geo.dispose(); rig.dispose(); };
  return { mesh, root, geo, rig, world, twist, cleanup };
}

describe('display-only bind buffers', () => {
  it('matches a world offset through twist ancestry, blend weights, scale, morphs and disjoint draws', () => {
    const { mesh, root, geo, rig, world, twist, cleanup } = testSkin();
    const skin = new FabricSkin(root, rig.humanoid, false);
    const source = geo.attributes.position.array.slice();
    twist.rotation.z = .43;
    rig.root.updateMatrixWorld(true);
    const before = Array.from({ length: 6 }, (_, i) => world(i));
    const shift = new Vector3(.012, -.003, .008);
    const apply = () => skin.apply({ deform(point, w) {
      expect(w.rightUpper).toBe(.5);
      expect(w.torso).toBe(.5);
      point.add(shift);
    } });
    apply();
    const result = mesh.geometry, dispose = vi.spyOn(result, 'dispose');
    expect(result).not.toBe(geo);
    for (let i = 0; i < 6; i++) {
      const expected = i < 3 ? before[i].clone().add(shift) : before[i];
      expect(world(i).distanceTo(expected)).toBeLessThan(2e-7);
    }
    const first = result.attributes.position.array.slice();
    skin.apply({ deform: p => p.set(0, .1, .2) });
    skin.reset();
    expect(mesh.geometry).toBe(geo);
    apply();
    expect(result.attributes.position.array).toEqual(first);
    expect(geo.attributes.position.array).toEqual(source);
    skin.dispose();
    expect(dispose).toHaveBeenCalledOnce();
    expect(mesh.geometry).toBe(geo);
    cleanup();
  });

  it('keeps authored split normals at a bent cuff and clears the turn on release', () => {
    const { mesh, root, geo, rig, cleanup } = testSkin();
    const data = new Float32Array(18);
    data.set([1, 0, 0, 0, 0, 1, 0, 1, 0]);
    geo.setAttribute('normal', new Float32BufferAttribute(data, 3));
    const skin = new FabricSkin(root, rig.humanoid, true);
    const axis = new Vector3(0, 1, 0);
    skin.apply({ deform(p, _, turn) {
      p.y += .01;
      turn.setFromAxisAngle(axis, Math.PI / 2);
    } });
    const attr = mesh.geometry.attributes.normal;
    expect(new Vector3().fromBufferAttribute(attr, 0).distanceTo(new Vector3(0, 0, -1))).toBeLessThan(1e-6);
    expect(new Vector3().fromBufferAttribute(attr, 1).distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-6);
    skin.apply({ deform() {} });
    expect(attr.array).toEqual(data);
    expect(geo.attributes.normal.getX(0)).toBe(1);
    skin.dispose();
    cleanup();
  });

  it('shares only matching drawn corners in the current pose, including split normals', () => {
    const { mesh, geo, root, rig, cleanup } = testSkin();
    geo.morphAttributes.position![0].setZ(2, 0);
    const data = new Float32Array(18);
    data.set([1, 0, 0, 0, 0, 1, 0, 1, 0]);
    geo.setAttribute('normal', new Float32BufferAttribute(data, 3));
    geo.setDrawRange(0, 9);
    const masked = geo.clone();
    masked.setDrawRange(0, 3);
    const view = new SkinnedMesh(masked, mesh.material);
    const skeleton = new Skeleton(mesh.skeleton.bones, mesh.skeleton.boneInverses.map(m => m.clone()));
    view.bind(skeleton, mesh.bindMatrix);
    root.add(view);
    root.updateMatrixWorld(true);
    rig.root.updateMatrixWorld(true);
    const skin = new FabricSkin(root, rig.humanoid, true);
    const axis = new Vector3(0, 1, 0);
    const deform = vi.fn((p: Vector3, _w: FabricWeight, q: Quaternion) => {
      p.z += p.x + .01;
      q.setFromAxisAngle(axis, Math.PI / 2);
    });
    skin.apply({ deform });
    expect(deform).toHaveBeenCalledTimes(2);
    for (const key of ['position', 'normal']) {
      const a = mesh.geometry.attributes[key].array, b = view.geometry.attributes[key].array;
      expect(b.slice(0, 9)).toEqual(a.slice(0, 9));
      expect(b.slice(9)).toEqual(masked.attributes[key].array.slice(9));
    }
    const saved = view.geometry.attributes.position.array.slice();
    const before = skeleton.boneInverses[0].clone();
    skeleton.boneInverses[0].elements[12] += .25;
    deform.mockClear();
    skin.apply({ deform });
    expect(deform).toHaveBeenCalledTimes(3);
    expect(view.geometry.attributes.position.array).not.toEqual(saved);
    skeleton.boneInverses[0].copy(before);
    deform.mockClear();
    skin.apply({ deform });
    expect(deform).toHaveBeenCalledTimes(2);
    expect(view.geometry.attributes.position.array).toEqual(saved);
    skin.dispose();
    expect(view.geometry).toBe(masked);
    skeleton.dispose();
    masked.dispose();
    cleanup();
  });

  it('evaluates an independently morphed camera copy even on identical joints', () => {
    const { mesh, geo, root, rig, cleanup } = testSkin();
    const extra = geo.clone();
    const view = new SkinnedMesh(extra, mesh.material);
    view.bind(mesh.skeleton, mesh.bindMatrix);
    root.add(view);
    root.updateMatrixWorld(true);
    view.morphTargetInfluences![0] = 1;
    const skin = new FabricSkin(root, rig.humanoid, false);
    const deform = vi.fn((p: Vector3) => { p.x += p.z * .5; });
    skin.apply({ deform });
    expect(deform).toHaveBeenCalledTimes(4);
    expect(view.geometry.attributes.position.getX(2)).not.toBe(mesh.geometry.attributes.position.getX(2));
    skin.dispose();
    extra.dispose();
    cleanup();
  });

  it('counts clavicle support on the garment and skips the complete outfit over budget', () => {
    const { mesh, root, geo, rig, cleanup } = testSkin();
    const shoulder = rig.humanoid.getRawBoneNode('rightShoulder')! as Bone;
    const previous = mesh.skeleton.bones[0];
    mesh.skeleton.bones[0] = shoulder;
    const skin = new FabricSkin(root, rig.humanoid, false);
    const probe = vi.fn((_p: Vector3, w: FabricWeight) => expect(w.torso).toBeCloseTo(.5 + .65 * .5));
    skin.apply({ deform: probe });
    expect(probe).toHaveBeenCalledTimes(2);
    skin.dispose();
    mesh.skeleton.bones[0] = previous;

    const large = new BufferGeometry(), count = 350001;
    large.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    large.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(count * 4), 4));
    large.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(count * 4), 4));
    const extra = new SkinnedMesh(large, mesh.material);
    extra.bind(mesh.skeleton, mesh.bindMatrix);
    root.add(extra);
    const bounded = new FabricSkin(root, rig.humanoid, true);
    probe.mockClear();
    bounded.apply({ deform: probe });
    expect(probe).not.toHaveBeenCalled();
    expect(mesh.geometry).toBe(geo);
    expect(extra.geometry).toBe(large);
    bounded.dispose();
    large.dispose();
    cleanup();
  });

  it('skips a singular blend and unsupported absolute position morphs', () => {
    const { mesh, geo, root, rig, twist, cleanup } = testSkin();
    const source = geo.attributes.position.array.slice();
    twist.rotation.z = Math.PI;
    rig.root.updateMatrixWorld(true);
    const skin = new FabricSkin(root, rig.humanoid, false);
    skin.apply({ deform: p => p.addScalar(.02) });
    expect(mesh.geometry.attributes.position.array).toEqual(source);
    skin.dispose();
    geo.morphTargetsRelative = false;
    const absolute = new FabricSkin(root, rig.humanoid, false);
    absolute.apply({ deform: p => p.addScalar(.02) });
    expect(mesh.geometry).toBe(geo);
    absolute.dispose();
    cleanup();
  });
});

it('uses the same pose and contacts with a live long sleeve, restoring both views on mode changes', () => {
  const source = new NativeHumanoidRigAdapter(), { humanoid, root } = source;
  humanoid.resetNormalizedPose();
  humanoid.update();
  root.updateMatrixWorld(true);
  const spine = humanoid.getRawBoneNode('spine')! as Bone;
  const forearm = humanoid.getRawBoneNode('leftLowerArm')! as Bone;
  const hand = humanoid.getRawBoneNode('leftHand')!;
  const p = spine.getWorldPosition(new Vector3()), q = hand.getWorldPosition(new Vector3());
  const xyz: number[] = [], joints: number[] = [], weights: number[] = [];
  for (let i = 0; i < 48; i++) {
    const a = Math.PI * i / 24;
    for (const dist of [-.08, 0, .08]) {
      xyz.push(p.x + .14 * Math.cos(a), p.y + dist, p.z + .12 * Math.sin(a));
      xyz.push(q.x + .22 + dist, q.y + .065 * Math.cos(a), q.z + .065 * Math.sin(a));
      joints.push(0, 0, 0, 0, 1, 0, 0, 0);
      weights.push(1, 0, 0, 0, 1, 0, 0, 0);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geo.setAttribute('skinIndex', new Uint16BufferAttribute(joints, 4));
  geo.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  const skeleton = new Skeleton([spine, forearm]);
  const views = [0, 10].map(layer => {
    const mesh = new SkinnedMesh(geo, new MeshBasicMaterial());
    mesh.layers.set(layer);
    root.add(mesh);
    mesh.bind(skeleton);
    return mesh;
  });
  const rig = new NormalizedHumanoidRigAdapter(humanoid, root, 'authored-sleeve');
  const profile = rig.getProfile(), pose = createRestRigPose(profile), input = pose.slice();
  expect(profile.bodyGeometry?.source).toBe('mesh-estimate');
  expect(rig.sharedCuffExtensions[0]).toBeCloseTo(.30, 4);
  const skip = vi.spyOn(SleeveDrape.prototype, 'apply').mockImplementationOnce(() => {});
  rig.applyPose(pose, true);
  skip.mockRestore();
  const before = rig.getContactSamples(), wrist = hand.matrixWorld.clone();
  const clean = geo.attributes.position.array.slice();
  rig.applyPose(pose, true);
  const buffer = views[0].geometry.attributes.position.array.slice();
  expect(buffer).not.toEqual(clean);
  expect(views[1].geometry.attributes.position.array).toEqual(buffer);
  expect(views[0].geometry).not.toBe(views[1].geometry);
  expect(geo.attributes.position.array).toEqual(clean);
  expect(hand.matrixWorld).toEqual(wrist);
  expect(rig.getContactSamples()).toEqual(before);
  expect(pose).toEqual(input);
  const other = pose.slice();
  other.set(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .16).toArray(), 73);
  for (const legacy of [false, true]) {
    rig.applyPose(other, true);
    rig.applyPose(legacy ? pose.subarray(0, 73) : pose, legacy);
    for (const mesh of views) expect(mesh.geometry).toBe(geo);
    rig.applyPose(pose, true);
    expect(views[0].geometry.attributes.position.array).toEqual(buffer);
  }
  rig.dispose();
  for (const mesh of views) expect(mesh.geometry).toBe(geo);
  skeleton.dispose();
  source.dispose();
});
