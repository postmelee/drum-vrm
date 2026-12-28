import { afterEach, describe, expect, it } from 'vitest';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Ray, Skeleton,
  SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { NativeHumanoidRigAdapter } from '../src/rig-humanoid';
import { FabricSkin } from '../src/rig-skin';
import { pleatOffsets, trimOffsets, type Panel } from '../src/rig-trim';

const cleanup: (() => void)[] = [];
afterEach(() => { for (const dispose of cleanup.splice(0)) dispose(); });

// Two parallel sheets with independent skinning. The centre corners
// are 4 mm apart. Moving the arm 10 mm toward the chest inverts them.
function sheets({ morph = false, repeats = 1, crossing = false, elbow = false, right = false, cuffs = false, remote = false, flat = false, taper = false } = {}) {
  const rig = new NativeHumanoidRigAdapter();
  type Joint = 'upperChest' | 'leftUpperArm' | 'leftLowerArm' | 'rightUpperArm' | 'rightLowerArm';
  const bone = (name: Joint) => rig.humanoid.getRawBoneNode(name)! as Bone;
  const arm = bone(right ? 'rightUpperArm' : 'leftUpperArm');
  const forearm = bone(right ? 'rightLowerArm' : 'leftLowerArm');
  // The native adapter starts in a seated playing pose. Use a straight
  // bind arm for the signed distance checks at the elbow.
  if (elbow) rig.root.traverse(node => node.quaternion.identity());
  rig.root.updateMatrixWorld(true);
  const o = arm.getWorldPosition(new Vector3());
  const positions: number[] = [], indices: number[] = [], weights: number[] = [], triangles: number[] = [];
  for (const side of [0, 1]) for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    const i = positions.length / 3;
    const height = crossing && i === 37 ? -.0005 : .004 * side;
    positions.push(o.x + (x - 2) * .009, o.y + (y - 2) * .009, o.z + height);
    indices.push(side, 0, 0, 0);
    weights.push(1, 0, 0, 0);
    if (x && y) triangles.push(i - 6, i - 5, i, i - 6, i, i - 1);
  }
  const firstLink = triangles.length;
  const joint = forearm.getWorldPosition(new Vector3());
  const sign = Math.sign(joint.x - o.x);
  if (elbow) {
    // Split corners across a UV seam. Multiple influences may still
    // belong to just one part of the arm.
    const centre = remote ? o : joint;
    for (let i = 0; i < 2; i++) {
      positions.push(centre.x + sign * .026, centre.y + .045, centre.z);
      indices.push(2, 2, 3, 0);
      weights.push(.9, right ? .0995 : .1, right ? .0005 : 0, 0);
    }
    for (const z of [-.012, .012]) {
      positions.push(centre.x - sign * .01, centre.y + .045, centre.z + (flat ? 0 : z));
      indices.push(1, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    // A fold on the inside of the elbow and a distant cuff.
    for (const u of [.11, .115, .24]) {
      positions.push(centre.x + sign * u, centre.y + .08, centre.z + (u === .115 ? .012 : 0));
      indices.push(2, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
    triangles.push(52, 53, 50, 53, 52, 51, 52, 50, 54, 53, 55, 51, 54, 55, 56);
    if (taper) {
      // Points 58 and 59 sit the same distance from the seam. The
      // last one lies farther along the forearm.
      const size = joint.distanceTo(o);
      for (const [u, d] of [[0, .22], [0, .42], [.18, .42]]) {
        positions.push(centre.x + sign * (.026 + u * size),
          centre.y + .045 + Math.sqrt(d * d - u * u) * size, centre.z);
        indices.push(2, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
      triangles.push(57, 58, 59);
    }
  }
  const source = new BufferGeometry();
  source.setAttribute('position', new Float32BufferAttribute(positions, 3));
  source.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
  source.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
  source.setIndex(Array.from({ length: repeats }, () => triangles).flat());
  if (morph) {
    const offsets = new Float32BufferAttribute(new Float32Array(positions.length), 3);
    offsets.setZ(25, .001);
    source.morphTargetsRelative = true;
    source.morphAttributes.position = [offsets];
  }
  const skeleton = new Skeleton([bone('upperChest'), arm, forearm, bone(right ? 'leftLowerArm' : 'rightLowerArm')]);
  const material = new MeshBasicMaterial();
  const root = new Group();
  const make = (geo: BufferGeometry) => {
    const mesh = new SkinnedMesh(geo, material);
    mesh.bind(skeleton);
    root.add(mesh);
    return mesh;
  };
  const full = make(source);
  const copy = make(source);
  // Keep the corners and omit an interior triangle or both elbow faces.
  const partial = source.clone();
  partial.setIndex(triangles.filter((_, i) => elbow ? i < firstLink || i >= firstLink + 6 : i < 24 || i >= 27));
  const masked = make(partial);
  const skin = new FabricSkin(root, rig.humanoid, cuffs, [.30, .24]);
  const z = arm.position.z, yaw = arm.rotation.y;
  function pose(travel: number, twist = 0) {
    arm.position.z = z + travel;
    arm.rotation.y = yaw + twist;
    rig.root.updateMatrixWorld(true);
    root.updateMatrixWorld(true);
  }
  const initial = forearm.position.x;
  const pull = (amount: number) => { forearm.position.x = initial + amount; pose(0); };
  const bend = (angle: number) => { forearm.rotation.z = sign * angle; pose(0); };
  const apply = () => skin.apply({ deform() {} });
  const gap = () => full.getVertexPosition(37, new Vector3()).z - full.getVertexPosition(12, new Vector3()).z;
  cleanup.push(() => { skin.dispose(); skeleton.dispose(); source.dispose(); partial.dispose(); material.dispose(); rig.dispose(); });
  return { frame: rig.root, skin, source, partial, full, masked, copy, pose, pull, gap, apply, bend, joint, sign };
}

describe('dense shoulder layers', () => {
  it('transports the pose to each original point without shrinking a rigid patch', () => {
    const { full, source, pose, gap, skin, apply } = sheets();
    const initial = source.attributes.position.array.slice();
    pose(0);
    apply();
    expect(full.geometry.attributes.position.array).toEqual(initial);
    skin.apply({ deform(p) { p.y += .01; } });
    for (let i = 0; i < initial.length; i += 3) {
      expect(full.geometry.attributes.position.getY(i / 3)).toBeCloseTo(initial[i + 1] + .01, 6);
    }
    skin.reset();
    pose(-.01);
    expect(gap()).toBeCloseTo(-.006, 6);
    apply();
    expect(gap()).toBeGreaterThan(.003);
    const posed = full.geometry.attributes.position.array.slice();
    pose(.023, .65);
    apply();
    pose(-.01);
    apply();
    expect(full.geometry.attributes.position.array).toEqual(posed);
    expect(source.attributes.position.array).toEqual(initial);
    skin.reset();
    expect(full.geometry).toBe(source);
    expect(gap()).toBeCloseTo(-.006, 6);
  });

  it('limits extra travel even if the sheets are forced far through one another', () => {
    const { pose, gap, apply } = sheets();
    pose(-.2);
    const original = gap();
    apply();
    expect(gap() - original).toBeCloseTo(2 * .15 * .30, 6);
  });

  it('counts unique triangles for two-sided sheets and observes the input budget', () => {
    for (const repeats of [75, 149, 150]) {
      // 64 different triangles, from 4,800 to 9,600 references.
      const { pose, gap, apply } = sheets({ repeats });
      pose(-.01);
      apply();
      if (repeats < 150) expect(gap()).toBeGreaterThan(.003);
      else expect(gap()).toBeCloseTo(-.006, 6);
    }
  });

  it('introduces space at a crossed trim gradually on rotation and restores bind on return', () => {
    const { pose, gap, apply, source, full } = sheets({ crossing: true });
    const initial = source.attributes.position.array.slice();
    const take = (angle: number) => { pose(0, angle); apply(); return gap(); };
    expect(take(0)).toBeCloseTo(-.0005, 6);
    expect(full.geometry.attributes.position.array).toEqual(initial);
    const small = take(.005), near = take(.04), active = take(.10);
    expect(small).toBeCloseTo(-.0005, 6);
    expect(near).toBeGreaterThan(small);
    expect(near).toBeLessThan(active);
    expect(active).toBeGreaterThan(.001);
    expect(take(.04)).toEqual(near);
    take(0);
    expect(full.geometry.attributes.position.array).toEqual(initial);
  });

  it('keeps the same local trim when the entire skeleton turns and translates', () => {
    const { full, source, pose, apply, frame } = sheets({ crossing: true });
    const positions = () => full.geometry.attributes.position.array.slice();
    pose(0, .08);
    apply();
    const bent = positions();
    expect(bent).not.toEqual(source.attributes.position.array);
    frame.position.set(.8, -.45, .17);
    frame.rotation.set(.55, -.48, .17);
    pose(0);
    apply();
    expect(positions()).toEqual(source.attributes.position.array);
    pose(0, .08);
    apply();
    const turned = positions();
    for (let i = 0; i < bent.length; i++) expect(turned[i]).toBeCloseTo(bent[i], 6);
  });

  it('leaves a long cuff with its own forearm correction', () => {
    const { full, pull, apply } = sheets({ elbow: true, cuffs: true });
    const tip = () => full.getVertexPosition(50, new Vector3());
    pull(.16);
    const before = tip();
    apply();
    expect(tip()).toEqual(before);
  });

  it('shares an elbow bend across a UV seam only where both upper-arm supports are drawn', () => {
    const { full, copy, masked, apply, source, pull, skin } = sheets({ elbow: true });
    const tip = (mesh: SkinnedMesh, index = 50) => mesh.getVertexPosition(index, new Vector3());
    const original = source.attributes.position.array.slice();
    pull(.01);
    const mild = tip(full);
    apply();
    const eased = tip(full).distanceTo(mild);
    expect(eased).toBeGreaterThan(.001);
    expect(eased).toBeLessThan(.01);
    skin.reset();
    pull(.22);
    const taut = tip(full);
    apply();
    const corrected = tip(full);
    expect(corrected.x).toBeLessThan(taut.x);
    expect(corrected.distanceTo(taut)).toBeCloseTo(.24 * .30, 6);
    expect(tip(full, 51)).toEqual(corrected);
    expect(tip(copy)).toEqual(corrected);
    expect(tip(masked).distanceTo(taut)).toBeLessThan(1e-7);
    pull(0);
    apply();
    expect(full.geometry.attributes.position.array).toEqual(original);
    expect(source.attributes.position.array).toEqual(original);
    pull(.22);
    apply();
    expect(tip(full)).toEqual(corrected);
    skin.reset();
    expect(tip(full)).toEqual(taut);
  });

  it('uses the right arm length even with a trace of left arm weight on a right elbow', () => {
    const { full, pull, apply } = sheets({ elbow: true, right: true });
    pull(.22);
    const tip = () => full.getVertexPosition(50, new Vector3());
    const before = tip();
    apply();
    expect(tip().distanceTo(before)).toBeCloseTo(.24 * .24, 6);
  });

  it('gives the hinge room without carrying the same displacement down the sleeve', () => {
    const { full, pull, apply, skin } = sheets({ elbow: true, taper: true });
    const read = () => [50, 57, 58, 59].map(i => full.getVertexPosition(i, new Vector3()));
    const travel = (amount: number) => {
      skin.reset();
      pull(amount);
      const before = read();
      apply();
      return read().map((p, i) => p.distanceTo(before[i]));
    };
    const mild = travel(.04);
    expect(mild[2]).toBeGreaterThan(.0002);
    expect(mild[3]).toBeLessThan(1e-7);
    const strong = travel(.40);
    expect(strong[0]).toBeCloseTo(.24 * .30, 6);
    expect(strong[1]).toBeCloseTo(.20 * .30, 6);
    expect(strong[3]).toBeLessThan(1e-7);
    expect(travel(.04)).toEqual(mild);
  });

  it('keeps the inside of the folded sleeve on its own side and leaves the cuff alone', () => {
    for (const right of [false, true]) {
      const { full, joint, sign, bend, apply, skin, source } = sheets({ elbow: true, right });
      const point = (i: number) => full.getVertexPosition(i, new Vector3());
      const angle = 2.1;
      const across = new Vector3(sign * Math.cos(angle / 2), Math.sin(angle / 2), 0);
      const gap = () => point(54).sub(joint).dot(across);
      bend(angle);
      const cuff = point(56);
      expect(gap()).toBeLessThan(0);
      apply();
      expect(gap()).toBeGreaterThan(0);
      expect(point(56)).toEqual(cuff);
      const posed = full.geometry.attributes.position.array.slice();
      bend(Math.PI);
      apply();
      expect(full.geometry.attributes.position.array.every(Number.isFinite)).toBe(true);
      bend(0);
      apply();
      expect(full.geometry.attributes.position.array).toEqual(source.attributes.position.array);
      bend(angle);
      apply();
      expect(full.geometry.attributes.position.array).toEqual(posed);
      skin.reset();
      expect(gap()).toBeLessThan(0);
    }
  });

  it('turns both sides of a hard seam around a deep hinge without losing the inside radius', () => {
    for (const right of [false, true]) {
      const { full, joint, sign, skin, bend, apply, copy, masked, frame, source } = sheets({ elbow: true, right });
      const point = (i: number) => full.getVertexPosition(i, new Vector3());
      for (const angle of [1.95, 2.28, 2.40]) {
        skin.reset();
        bend(angle);
        const raw = point(50);
        apply();
        const through = new Vector3(sign * Math.cos(angle / 2), Math.sin(angle / 2), 0);
        const inside = new Vector3(-sign * Math.sin(angle / 2), Math.cos(angle / 2), 0);
        const projected = [52, 50].map(i => point(i).sub(joint));
        expect(projected[0].dot(through)).toBeLessThan(0);
        expect(projected[1].dot(through)).toBeGreaterThan(0);
        // The 45 mm inside radius must survive the turn. A direct
        // average of the two transforms shrinks it below 25 mm.
        for (const p of projected) expect(p.dot(inside)).toBeGreaterThan(.031);
        expect(point(50).distanceTo(raw)).toBeLessThanOrEqual(.28 * (right ? .24 : .30) + 1e-7);
        expect(copy.getVertexPosition(51, new Vector3())).toEqual(point(50));
        expect(masked.getVertexPosition(50, new Vector3()).distanceTo(raw)).toBeLessThan(1e-7);
      }
      const poses = [50, 51, 52, 53, 54, 55].map(point);
      frame.position.set(.6, -.22, -.37);
      frame.rotation.set(.19, -.45, .91);
      bend(2.40);
      apply();
      poses.forEach((p, i) => expect(p.applyMatrix4(frame.matrixWorld).distanceTo(point(i + 50))).toBeLessThan(1e-6));
      skin.reset();
      expect(full.geometry).toBe(source);
    }
  });

  it('fades the turn near both singular poses and reconstructs a twisted fold after a seek', () => {
    const { full, source, pose, bend, apply } = sheets({ elbow: true });
    const draw = (angle: number) => {
      bend(angle);
      pose(0, .43);
      apply();
      const row = [50, 51, 52, 53, 54, 55, 56].map(i =>
        new Vector3().fromBufferAttribute(full.geometry.attributes.position, i));
      expect(row.every(p => Number.isFinite(p.lengthSq()))).toBe(true);
      expect(row[0]).toEqual(row[1]);
      expect(row[6]).toEqual(new Vector3().fromBufferAttribute(source.attributes.position, 56));
      return row;
    };
    const reference = draw(2.16);
    for (const angle of [0, Math.PI]) {
      const edge = draw(angle);
      for (const offset of [-1e-6, 1e-6]) {
        draw(angle + offset).forEach((p, i) => expect(p.distanceTo(edge[i])).toBeLessThan(1e-5));
      }
    }
    expect(draw(2.16)).toEqual(reference);
  });

  it('ignores distant or collapsed elbow faces and keeps a common rigid turn intact', () => {
    for (const options of [{ remote: true }, { flat: true }, { morph: true }]) {
      const { full, source, apply, pull } = sheets({ elbow: true, ...options });
      pull(.16);
      apply();
      expect(full.geometry.attributes.position.getX(50)).toBe(source.attributes.position.getX(50));
    }
    const { full, source, frame, pose, apply } = sheets({ elbow: true });
    frame.rotation.set(1, -.73, .34);
    frame.position.set(1.2, -.2, .77);
    pose(0);
    apply();
    expect(full.geometry.attributes.position.array).toEqual(source.attributes.position.array);
  });

  it('shares an identical view but evaluates a masked draw with its own panel coverage', () => {
    const { full, copy, masked, partial, pose, apply, skin } = sheets();
    pose(-.011, .55);
    apply();
    expect(copy.geometry.attributes.position.array).toEqual(full.geometry.attributes.position.array);
    expect(masked.geometry.attributes.position.array).not.toEqual(full.geometry.attributes.position.array);
    skin.reset();
    expect(masked.geometry).toBe(partial);
  });

  it('excludes a position morph even at zero influence', () => {
    const { source, full, pose, apply, gap } = sheets({ morph: true });
    pose(-.01);
    apply();
    expect(full.geometry.attributes.position.array).toEqual(source.attributes.position.array);
    expect(gap()).toBeCloseTo(-.006, 6);
  });
});

function crease() {
  const bind = [
    new Vector3(-.10, -.10, 0), new Vector3(.10, -.10, 0), new Vector3(0, .10, 0),
    new Vector3(-.04, -.04, -.002), new Vector3(0, .04, .002), new Vector3(.04, -.04, .002),
  ];
  const panels: Panel[] = [{ corners: [0, 1, 2], sleeve: false }, { corners: [3, 4, 5], sleeve: false }];
  const cut = (offsets?: Vector3[]) => {
    const p = bind.map((v, i) => offsets ? v.clone().add(offsets[i]) : v.clone());
    const ray = new Ray(p[3], p[4].clone().sub(p[3]).normalize());
    const hit = ray.intersectTriangle(p[0], p[1], p[2], false, new Vector3());
    return !!hit && hit.distanceTo(p[3]) < p[3].distanceTo(p[4]);
  };
  return { bind, panels, cut };
}

describe('bind-space folds and trim', () => {
  it('opens the turned edge of one sheet while leaving an unrelated seam connected', () => {
    const { bind, panels, cut } = crease();
    expect(cut()).toBe(true);
    expect(cut(pleatOffsets(bind, panels))).toBe(true);
    panels.push({ corners: [0, 1, 3], sleeve: false });
    const shifts = pleatOffsets(bind, panels)!;
    expect(cut(shifts)).toBe(false);
    expect(Math.max(...shifts.map(v => v.length()))).toBeLessThanOrEqual(.00800001);
    expect(cut()).toBe(true);
  });

  it('opens a narrow gap without reversing the panels or moving a distant sheet', () => {
    const { bind, panels } = crease();
    for (const i of panels[1].corners) bind[i].z = .002;
    const offsets = pleatOffsets(bind, panels)!;
    expect(Math.max(...offsets.slice(0, 3).map(v => v.z))).toBeLessThan(0);
    expect(Math.min(...offsets.slice(3).map(v => v.z))).toBeGreaterThan(0);
    expect(offsets.every(v => v.length() <= .004)).toBe(true);
    for (const i of panels[1].corners) bind[i].z = .05;
    expect(pleatOffsets(bind, panels)!.every(v => v.lengthSq() === 0)).toBe(true);
    panels[1].sleeve = true;
    expect(trimOffsets(bind, panels)).toBeUndefined();
  });

  it('skips a common stitch and a degenerate face even with distinct indices', () => {
    const { bind, panels } = crease();
    panels[1].sleeve = true;
    bind[3].copy(bind[0]);
    expect(trimOffsets(bind, panels)).toBeUndefined();
    bind[3].copy(bind[4]);
    expect(trimOffsets(bind, panels)).toBeUndefined();
  });

  it('separates a shallow trim crossing without displacing an authored same-panel anchor', () => {
    const { bind, panels, cut } = crease();
    expect(trimOffsets(bind, panels)).toBeUndefined();
    panels[1].sleeve = true;
    const first = trimOffsets(bind, panels)!;
    expect(cut(first)).toBe(false);
    expect(first).toEqual(trimOffsets(bind, panels));
    expect(first.every(v => v.length() <= .04200001)).toBe(true);
    expect(cut()).toBe(true);
  });
});
