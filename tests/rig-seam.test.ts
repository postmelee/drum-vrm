import { afterEach, describe, expect, it } from 'vitest';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Ray, Skeleton,
  SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { FabricSkin } from '../src/rig-skin';

const cleanup: (() => void)[] = [];
afterEach(() => { for (const dispose of cleanup.splice(0)) dispose(); });

// Two small right-angle panels at each shoulder. On the left the arm's
// vertical edge can be pulled through the horizontal jacket by the pose.
// On the right the panels can be made to cross in the authored bind itself.
function panels(options: { layered?: boolean; hidden?: boolean; morph?: boolean; length?: number;
  sleeveX?: number; collar?: boolean; incomplete?: boolean; duplicate?: boolean;
  indexed?: boolean; trim?: 'sewn' | 'linked'; crowded?: boolean } = {}) {
  const rig = new NativeHumanoidRigAdapter();
  const bone = (name: 'upperChest' | 'leftShoulder' | 'rightShoulder' | 'leftUpperArm' | 'leftLowerArm' | 'rightUpperArm' | 'rightLowerArm') =>
    rig.humanoid.getRawBoneNode(name)! as Bone;
  const left = bone('leftUpperArm'), right = bone('rightUpperArm');
  const chest = bone('upperChest');
  rig.root.updateMatrixWorld(true);
  const positions: number[] = [], indices: number[] = [], weights: number[] = [];
  for (const [i, upper] of [left, right].entries()) {
    const x = i && options.layered ? .002 : options.sleeveX ?? .025;
    const p = upper.getWorldPosition(new Vector3());
    for (const [k, [a, b, c]] of [
      [-.018, -.01, 0], [.018, -.01, 0], [0, .018, 0],
      [x, 0, -.01], [x, 0, .01], [x + .014, .012, .01],
    ].entries()) {
      positions.push(p.x + a, p.y + b, p.z + c);
      indices.push(k < 3 ? (options.collar ? 5 + i : 0) : 1 + i, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
  }
  if (options.duplicate) {
    positions.push(...positions.slice(9, 18));
    indices.push(...indices.slice(12, 24));
    weights.push(...weights.slice(12, 24));
  }
  if (options.trim) {
    // A horizontal trim triangle pierces only the sleeve at rest.
    const o = left.getWorldPosition(new Vector3());
    for (const [x, y] of [[.019, -.005], [.041, -.005], [.033, .015]]) {
      positions.push(o.x + x, o.y + y, o.z);
      indices.push(1, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
  }
  const source = new BufferGeometry();
  source.setAttribute('position', new Float32BufferAttribute(positions, 3));
  source.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  source.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  if (options.indexed || options.trim || options.crowded) {
    const draw = Array.from({ length: positions.length / 3 }, (_, i) => i);
    if (options.trim === 'linked') draw.push(1, 2, 12);
    if (options.crowded) for (let n = 0; n < 4798; n++) draw.push(0, 1, 2);
    source.setIndex(draw);
  }
  if (options.morph) {
    const offsets = new Float32BufferAttribute(new Float32Array(positions.length), 3);
    offsets.setY(3, .002);
    source.morphTargetsRelative = true;
    source.morphAttributes.position = [offsets];
  }
  source.addGroup(0, 6, 0);
  source.addGroup(6, 6, 1);
  if (options.duplicate || options.trim) source.addGroup(12, options.trim === 'linked' ? 6 : 3, 0);
  if (options.crowded) source.addGroup(12, 4798 * 3, 0);
  const materials = [new MeshBasicMaterial(), new MeshBasicMaterial({ visible: !options.hidden })];
  const mesh = new SkinnedMesh(source, materials);
  const root = new Group();
  root.add(mesh);
  const bones = [chest, left, right];
  if (!options.incomplete) bones.push(bone('leftLowerArm'), bone('rightLowerArm'));
  if (options.collar) bones.push(bone('leftShoulder'), bone('rightShoulder'));
  const skeleton = new Skeleton(bones);
  mesh.bind(skeleton);
  const world = (i: number) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
  const skin = new FabricSkin(root, rig.humanoid, false, [options.length ?? .30, .30]);
  const pose = (x: number) => {
    left.position.x = .10 + x;
    rig.root.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
  };
  const apply = () => skin.apply({ deform() {} });
  const cut = () => {
    const a = world(3), b = world(4);
    const hit = new Ray(a, b.clone().sub(a).normalize())
      .intersectTriangle(world(0), world(1), world(2), false, new Vector3());
    return !!hit && hit.distanceTo(a) < b.distanceTo(a);
  };
  cleanup.push(() => {
    skin.dispose(); skeleton.dispose(); source.dispose(); materials.forEach(m => m.dispose()); rig.dispose();
  });
  return { rig, mesh, skin, source, world, pose, apply, cut };
}

describe('shoulder seam support', () => {
  it('clears a pose-induced crossing without changing the joint, source or duplicated corners', () => {
    const { rig, pose, world, mesh, skin, source, apply, cut } = panels({ duplicate: true });
    pose(-.023);
    const joint = rig.humanoid.getRawBoneNode('leftUpperArm')!;
    const before = joint.matrixWorld.clone(), base = world(3);
    expect(cut()).toBe(true);
    apply();
    expect(cut()).toBe(false);
    expect(joint.matrixWorld.equals(before)).toBe(true);
    expect(world(3).distanceTo(base)).toBeGreaterThan(.005);
    expect(world(12).equals(world(3))).toBe(true);
    const snapshot = mesh.geometry.attributes.position.array.slice();
    pose(.035);
    apply();
    pose(-.023);
    apply();
    expect(mesh.geometry.attributes.position.array).toEqual(snapshot);
    skin.reset();
    expect(mesh.geometry).toBe(source);
    expect(world(3).equals(base)).toBe(true);
  });

  it('transports local motion through a common rotation and keeps rigid details intact', () => {
    const { rig, mesh, source, apply, pose, world, skin, cut } = panels({ indexed: true });
    rig.root.rotation.set(.35, -.2, .4);
    rig.root.position.set(.17, .23, -.28);
    rig.root.scale.setScalar(.6);
    pose(0);
    apply();
    expect(mesh.geometry.attributes.position.array).toEqual(source.attributes.position.array);
    const shift = new Vector3(.002, -.005, .004), base = world(0);
    skin.apply({ deform(p) { p.add(shift); } });
    expect(world(0).distanceTo(base.add(shift))).toBeLessThan(2e-7);
    pose(-.023);
    apply();
    expect(cut()).toBe(false);
  });

  it('blends the current drape displacement and bounds only its extra correction', () => {
    const { world, skin, apply } = panels({ length: .1 });
    const a = world(0), b = world(3);
    skin.apply({ deform(p, w) { p.y += w.leftUpper * .1; } });
    expect(world(3).y - b.y).toBeCloseTo(.094, 6);
    expect(world(0).y - a.y).toBeGreaterThan(0);
    expect(world(0).y - a.y).toBeLessThanOrEqual(.006001);
    apply();
    expect(world(3).equals(b)).toBe(true);
  });

  it('lets weak sleeve influence guide the collar more than the rib panel', () => {
    const travel = (sleeveX: number, collar: boolean) => {
      const { world, pose, apply } = panels({ sleeveX, collar });
      const initial = world(1);
      pose(-.020);
      apply();
      return initial.x - world(1).x;
    };
    // At 5.16% arm influence the 20 mm motion carries a collar corner
    // just over a millimetre. The same patch moves a rib corner less.
    expect(travel(.079, true)).toBeCloseTo(.001033, 5);
    expect(travel(.079, false)).toBeCloseTo(.000283, 5);
    expect(travel(.092, true)).toBe(0);
  });

  it('preserves a layered garment as a unit and ignores hidden panels', () => {
    for (const hidden of [false, true]) {
      const { pose, apply, cut } = panels({ layered: true, hidden, indexed: true });
      pose(-.023);
      apply();
      expect(cut()).toBe(!hidden);
    }
  });

  it('evaluates a masked view separately when the omitted panel changes seam eligibility', () => {
    const { rig, mesh, pose, source, cut } = panels({ layered: true, indexed: true });
    const hidden = new MeshBasicMaterial({ visible: false });
    const masked = new SkinnedMesh(source, [mesh.material[0], hidden]);
    masked.bind(mesh.skeleton, mesh.bindMatrix);
    const root = mesh.parent!;
    root.add(masked);
    const both = new FabricSkin(root, rig.humanoid, false, [.30, .30]);
    cleanup.unshift(() => { both.dispose(); hidden.dispose(); });
    pose(-.023);
    both.apply({ deform() {} });
    // The right sleeve already crosses in the full garment. In the copy
    // only the left sleeve is drawn, so it can move just as it does alone.
    expect(cut()).toBe(true);
    const separate = panels({ layered: true, hidden: true, indexed: true });
    separate.pose(-.023);
    separate.apply();
    expect(separate.cut()).toBe(false);
    expect(masked.geometry.attributes.position.array).toEqual(separate.mesh.geometry.attributes.position.array);
  });

  it('pins authored sleeve trim, preserving both sides if a trim corner belongs to the jacket', () => {
    for (const trim of ['sewn', 'linked'] as const) {
      const { world, pose, apply } = panels({ trim });
      pose(-.016);
      const fixed = [3, 4, 5, 12, 13, 14];
      const before = fixed.map(world), nearby = world(1);
      apply();
      expect(fixed.map(world)).toEqual(before);
      if (trim === 'sewn') expect(world(1).distanceTo(nearby)).toBeGreaterThan(.002);
      else expect(world(1)).toEqual(nearby);
    }
  });

  it('leaves the previous drape intact when a draw cannot be safely corrected', () => {
    for (const options of [{ incomplete: true }, { morph: true }, { length: NaN }, { length: Infinity }, { crowded: true }]) {
      const { pose, skin, cut, world } = panels(options);
      pose(-.023);
      const base = world(3);
      skin.apply({ deform(p) { p.y += .002; } });
      expect(cut()).toBe(true);
      expect(world(3).y - base.y).toBeCloseTo(.002, 6);
    }
  });
});
