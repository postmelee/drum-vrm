import { Box3, Matrix4, Vector3, type Object3D } from 'three';
import type { PlayerRig, Side } from './human';
import type { Surfaces } from './skin-fit';

type Face = Surfaces[number][number];
type Region = { box: Box3; face: Face };
type Peak = { frame: number; seconds: number; pairs: number };

// The neighbouring digits share skin at the base. Exclude the web from
// the comparison and retain only the part of each surface we can assign.
function region() {
  const center = new Vector3();
  const bounds = new Box3();
  const slots: Region[] = [];
  const visible: Region[] = [];
  function update(faces: Face[], knuckle: Vector3) {
    visible.length = 0;
    bounds.makeEmpty();
    for (const [i, face] of faces.entries()) {
      center
        .addVectors(face[0], face[1])
        .add(face[2])
        .multiplyScalar(1 / 3);
      if (center.distanceToSquared(knuckle) < 0.012 ** 2) continue;
      const slot = (slots[i] ??= { box: new Box3(), face });
      slot.face = face;
      slot.box.setFromPoints(face);
      bounds.union(slot.box);
      visible.push(slot);
    }
  }
  return { update, visible, bounds };
}

// Möller–Trumbore on a finite edge, in instrument space (metres).
// Skip coplanar faces and contacts confined to a shared endpoint.
function edgeTest() {
  const d = new Vector3(),
    ab = new Vector3(),
    ac = new Vector3();
  const h = new Vector3(),
    s = new Vector3(),
    j = new Vector3();
  return ([a, b, c]: Face, from: Vector3, to: Vector3) => {
    d.subVectors(to, from);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    h.crossVectors(d, ac);
    const det = ab.dot(h);
    if (Math.abs(det) < 1e-16) return false;
    s.subVectors(from, a);
    const u = s.dot(h) / det;
    if (u < 0 || u > 1) return false;
    j.crossVectors(s, ab);
    const v = d.dot(j) / det;
    if (v < 0 || v > 1 - u) return false;
    const t = ac.dot(j) / det;
    return t > 1e-6 && t < 1 - 1e-6;
  };
}

/** Skin intersections are a comparison aid for the same mesh. Resolution
 * and tessellation change the count even for identical physical contact. */
export function fingerAudit(firstDigit: 0 | 1 = 1) {
  const digits = Array.from({ length: 5 - firstDigit }, region);
  const hits = edgeTest();
  const crosses = (a: Face, [p, q, r]: Face) => hits(a, p, q) || hits(a, q, r) || hits(a, r, p);
  const result = Array.from({ length: digits.length - 1 }, (_, i) => ({
    fingers: [i + firstDigit, i + firstDigit + 1],
    sampled: 0,
    intersecting: 0,
    histogram: {} as Record<number, number>,
    peak: null as Peak | null,
  }));

  function read(frame: number, seconds: number, surfaces: Surfaces, knuckles: Vector3[]) {
    digits.forEach((digit, i) => digit.update(surfaces[i], knuckles[i]));
    let maximum = 0;
    for (const [i, pair] of result.entries()) {
      const a = digits[i],
        b = digits[i + 1];
      if (!a.visible.length || !b.visible.length) continue;
      let pairs = 0;
      if (a.bounds.intersectsBox(b.bounds)) {
        for (const x of a.visible) {
          if (!x.box.intersectsBox(b.bounds)) continue;
          for (const y of b.visible) {
            if (!x.box.intersectsBox(y.box)) continue;
            if (crosses(x.face, y.face) || crosses(y.face, x.face)) pairs++;
          }
        }
      }
      pair.sampled++;
      pair.histogram[pairs] = (pair.histogram[pairs] ?? 0) + 1;
      if (pairs > 0) pair.intersecting++;
      if (pairs > (pair.peak?.pairs ?? 0)) pair.peak = { frame, seconds, pairs };
      maximum = Math.max(maximum, pairs);
    }
    return maximum;
  }
  return { read, result };
}

// The fitting pass and the frame audit use the same skin, coordinate
// transform and web exclusion. Both callers have updated the world matrices.
export function adjacentFingers(rig: PlayerRig, instrument: Object3D, side: Side = 'left', first: 0 | 1 = 1) {
  const skin = fingerAudit(first);
  const inverse = new Matrix4();
  const fingers = rig.fingers[side].slice(first);
  const knuckles = fingers.map(() => new Vector3());
  function read(faces: Surfaces, frame = 0, seconds = 0) {
    inverse.copy(instrument.matrixWorld).invert();
    fingers.forEach(({ limb }, i) =>
      knuckles[i].setFromMatrixPosition(limb.a.matrixWorld).applyMatrix4(inverse),
    );
    return skin.read(frame, seconds, faces, knuckles);
  }
  return { read, result: skin.result };
}
