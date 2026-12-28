import { afterEach, describe, expect, it } from 'vitest';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Skeleton,
  SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { FabricSkin } from '../src/rig-skin';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const dispose of cleanups.splice(0)) dispose(); });

// Two panels at the shoulder, a lock crossing the collar and a rigid
// neighbour sharing the same buffer. No asset or material names.
function scene({ scale = 1, split = true, reverse = false, spring = true, mask = false, morph = false, sewn = false, short = false,
  fringe = false, splitTip = false, touch = false, coat = true } = {}) {
  const rig = new NativeHumanoidRigAdapter();
  rig.root.traverse(node => {
    node.position.set(0, 0, 0);
    node.scale.set(1, 1, 1);
    node.quaternion.identity();
  });
  const raw = rig.humanoid;
  const head = raw.getRawBoneNode('head')! as Bone;
  const left = raw.getRawBoneNode('leftUpperArm')! as Bone;
  const right = raw.getRawBoneNode('rightUpperArm')! as Bone;
  const elbow = raw.getRawBoneNode('leftLowerArm')! as Bone;
  const other = raw.getRawBoneNode('rightLowerArm')! as Bone;
  const chest = raw.getRawBoneNode('upperChest')! as Bone;
  left.position.set(-.10, -.045, 0);
  right.position.set(.10, -.045, 0);
  elbow.position.x = -.20;
  other.position.x = .20;
  const lock = new Bone();
  lock.position.set(-.09, .065, -.06);
  head.add(lock);
  rig.root.updateMatrixWorld(true);
  const skeleton = new Skeleton([chest, left, elbow, right, other, head, lock]);
  const material = new MeshBasicMaterial();
  const root = new Group();
  const sources: BufferGeometry[] = [];
  const mesh = (xyz: number[], bones: number[], triangles: number[]) => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    geo.setAttribute('skinIndex', new Uint16BufferAttribute(bones.flatMap(k => [k, 0, 0, 0]), 4));
    geo.setAttribute('skinWeight', new Float32BufferAttribute(bones.flatMap(() => [1, 0, 0, 0]), 4));
    geo.setIndex(triangles);
    const skin = new SkinnedMesh(geo, material);
    skin.bind(skeleton);
    root.add(skin);
    sources.push(geo);
    return skin;
  };
  const points: number[] = [], ids: number[] = [], faces: number[] = [];
  for (const layer of [0, 1]) for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    const k = ids.length;
    points.push(-.10 + (x - 2) * .009, -.045 + (y - 2) * .009, -.045 + layer * .004);
    ids.push(layer);
    if (x && y) faces.push(k - 6, k - 5, k, k - 6, k, k - 1);
  }
  if (split) {
    if (coat) mesh(points, ids, faces);
    points.length = ids.length = faces.length = 0;
  }
  const start = ids.length;
  const y = short ? .022 : fringe ? -.051 : -.085;
  points.push(-.08, .065, -.065, -.11, .065, -.055, -.085, y, -.06,
    -.095, -.042, -.032, -.06, .07, -.04, -.06, -.054, -.04, -.08, -.055, -.06);
  ids.push(5, 5, 6, 5, 5, 5, 5);
  faces.push(...(mask ? [0, 1, 3] : [0, 1, 2, 0, 2, 3]).map(k => k + start), start + 4, start + 5, start + 6);
  if (splitTip || touch) {
    // An identical UV seam continues the tip. A different joint at
    // exactly the same location belongs to an independent ornament.
    points.push(-.085, y, -.06);
    ids.push(splitTip ? 6 : 5);
    faces.push(start + 7, start + 4, start + 5);
  }
  const hair = mesh(points, ids, faces);
  const original = hair.geometry;
  if (morph || sewn) {
    original.morphTargetsRelative = true;
    const delta = new Float32BufferAttribute(new Float32Array(points.length), 3);
    delta.setZ(start + (sewn ? 3 : 2), .006);
    original.morphAttributes.position = [delta];
    hair.updateMorphTargets();
  }
  if (reverse) root.children.reverse();
  const skin = new FabricSkin(root, raw, false, [.20 * scale, .20 * scale], spring ? new Set([lock]) : undefined);
  function apply(angle: number, height = 0, forward = 0) {
    left.rotation.y = angle;
    left.position.y = -.045 + height;
    left.position.z = -forward;
    rig.root.scale.setScalar(scale);
    rig.root.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
    skin.apply({ deform() {} });
  }
  const point = (k: number) => new Vector3().fromBufferAttribute(hair.geometry.attributes.position, start + k);
  const pos = () => hair.geometry.attributes.position.array.slice();
  cleanups.push(() => {
    skin.dispose();
    skeleton.dispose();
    sources.forEach(g => g.dispose());
    material.dispose();
    rig.dispose();
  });
  return { original, hair, point, pos, skin, apply, frame: rig.root, lock, head };
}

describe('head locks above the finished shoulder', () => {
  it('pivots the tip, carries its own rigid seam and preserves an adjacent panel', () => {
    const { original, hair, point, pos, skin, apply, lock } = scene();
    const bind = pos(), orientation = lock.quaternion.clone();
    const end = point(2), yoke = point(3), independent = point(5);
    apply(0);
    expect(pos()).toEqual(bind);
    apply(.4);
    expect(point(2).z).toBeLessThan(end.z - .02);
    expect(point(2).distanceTo(end)).toBeLessThanOrEqual(.09);
    expect(point(3).y).toBeGreaterThan(yoke.y);
    expect(point(5)).toEqual(independent);
    expect(lock.quaternion.equals(orientation)).toBe(true);
    expect(original.attributes.position.array).toEqual(bind);
    expect(hair.geometry.index).toBe(original.index);
    expect(hair.geometry.attributes.skinWeight).toBe(original.attributes.skinWeight);
    const pose = pos();
    apply(.73, .065);
    expect(pos()).not.toEqual(pose);
    skin.reset();
    expect(hair.geometry).toBe(original);
    apply(.4);
    expect(pos()).toEqual(pose);
    apply(0);
    expect(pos()).toEqual(bind);
  });

  it('measures the same posed panels across draw order, units and world turns', () => {
    const base = scene();
    base.apply(.55, .02);
    for (const options of [{ reverse: true }, { split: false }, { scale: .5 }, { scale: 1.8 }]) {
      const s = scene(options);
      s.frame.position.set(.4, -.2, .13);
      s.frame.rotation.set(.40, -.67, .28);
      s.apply(.55, .02);
      for (let i = 0; i < 7; i++) expect(s.point(i).distanceTo(base.point(i))).toBeLessThan(1e-6);
    }
  });

  it('welds a split texture seam without pulling an independent joint at the same bind point', () => {
    const joined = scene({ splitTip: true });
    const loose = scene({ touch: true });
    for (const s of [joined, loose]) {
      const first = s.point(5);
      s.apply(.45);
      expect(s.point(5).equals(first)).toBe(s === loose);
    }
    expect(joined.point(7)).toEqual(joined.point(2));
    expect(loose.point(7)).not.toEqual(loose.point(2));
  });

  it('guides a front end behind a sleeve raised across the face, then releases it on seek', () => {
    const { apply, point, pos } = scene();
    const crown = point(0);
    apply(.45, .075);
    const high = point(2), raised = pos();
    // In front but still below the onset of the additional turn.
    apply(.45, .075, .073);
    expect(point(2).z).toBeCloseTo(high.z, 6);
    apply(.45, .075, .09);
    expect(point(2).z).toBeGreaterThan(high.z + .004);
    expect(point(2).x).toBeGreaterThan(high.x);
    expect(point(0)).toEqual(crown);
    const near = pos();
    apply(.45, .075);
    expect(pos()).toEqual(raised);
    apply(.45, .075, .09);
    expect(pos()).toEqual(near);
  });

  it('only raises short ends, resets the contact samples and skips a singular head frame', () => {
    const { apply, point, pos, head } = scene({ fringe: true });
    const bind = pos(), tip = point(2);
    apply(.43);
    const posed = pos();
    expect(point(2).y).toBeGreaterThan(tip.y);
    expect(point(2).y - tip.y).toBeLessThanOrEqual(.20 * .20 + 1e-7);
    expect(point(2).x).toEqual(tip.x);
    expect(point(2).z).toEqual(tip.z);
    head.scale.setScalar(0);
    apply(.43);
    expect(pos()).toEqual(bind);
    head.scale.setScalar(1);
    head.position.y += .028;
    apply(.43);
    expect(point(2).y).toBeLessThan(tip.y + .20 * .20);
    expect(pos()).not.toEqual(posed);
    head.position.y -= .028;
    apply(.43);
    expect(pos()).toEqual(posed);
  });

  it('requires a drawn low spring tip and leaves a position morph untouched', () => {
    for (const opts of [{ spring: false }, { mask: true }, { morph: true }, { sewn: true }, { short: true }, { coat: false }]) {
      const { original, hair, apply, pos } = scene(opts);
      const before = pos();
      apply(.6);
      expect(pos()).toEqual(before);
      expect(hair.geometry).toBe(original);
    }
  });
});
