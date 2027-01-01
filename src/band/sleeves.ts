import { Matrix4, SkinnedMesh, Vector3 } from 'three';
import type { VRM } from '@pixiv/three-vrm';

interface Sample {
  index: number;
  x: number;
  radial: Vector3;
}

function layer(mesh: SkinnedMesh, origin: Vector3, axis: Vector3, length: number) {
  const samples: Sample[] = [];
  const p = new Vector3();
  const g = mesh.geometry;
  const vertices = new Set(g.index?.array ?? Array.from({ length: g.attributes.position.count }, (_, i) => i));
  mesh.skeleton.update();
  for (const index of vertices) {
    mesh.getVertexPosition(index, p).applyMatrix4(mesh.matrixWorld).sub(origin);
    const x = p.dot(axis);
    if (x < -0.68 * length || x > 0.65 * length) continue;
    p.addScaledVector(axis, -x);
    if (p.lengthSq() < (0.52 * length) ** 2) samples.push({ index, x, radial: p.clone() });
  }
  return samples;
}

// Some exporters merge clothing, skin and even disconnected triangles
// into one draw call. Weld coincident seams only inside a short band at
// the wrist. A sleeve sewn onto the upper arm can still have a free hem.
function shells(mesh: SkinnedMesh, points: Sample[], length: number) {
  const g = mesh.geometry;
  const band = points.filter(p => p.x >= -0.46 * length);
  const parent = new Map<number, number>();
  const seams = new Map<string, number>();
  for (const { index } of band) {
    const v = new Vector3().fromBufferAttribute(g.attributes.position, index);
    const key = [v.x, v.y, v.z].map(a => Math.round(a * 1e5)).join(',');
    if (!seams.has(key)) seams.set(key, index);
    parent.set(index, seams.get(key)!);
  }
  function root(i: number) {
    while (parent.get(i) !== i) {
      const p = parent.get(i)!;
      parent.set(i, parent.get(p)!);
      i = p;
    }
    return i;
  }
  const vertex = (i: number) => g.index ? g.index.getX(i) : i;
  const count = g.index?.count ?? g.attributes.position.count;
  for (let i = 0; i + 2 < count; i += 3) {
    let first: number | undefined;
    for (let j = 0; j < 3; j++) {
      const a = vertex(i + j);
      if (!parent.has(a)) continue;
      if (first === undefined) first = a;
      else parent.set(root(a), root(first));
    }
  }
  const groups = new Map<number, Sample[]>();
  for (const point of band) {
    const i = root(point.index);
    if (!groups.has(i)) groups.set(i, []);
    groups.get(i)!.push(point);
  }
  return [...groups.values()];
}

function covered(points: Sample[], length: number, stations = [-0.17, -0.07, 0.04, 0.14]) {
  return stations.every(x =>
    points.filter(p => Math.abs(p.x / length - x) < 0.06 && p.radial.length() < 0.12 * length).length >= 4,
  );
}

/** Only gather an independently skinned outer layer with a covered wrist
 * underneath. Require an annulus around the forearm as well as an overhang.
 * The fit only uses normalized landmarks and geometric measurements. */
export function longCuff(samples: Sample[], length: number, overhang = 0.12) {
  const base = samples.filter(p => p.x > -0.24 * length && p.x < -0.05 * length);
  if (base.length < 8 || base.some(p => p.radial.length() < 0.128 * length)) return false;
  const center = new Vector3();
  for (const p of base) center.add(p.radial);
  if (center.length() / base.length > 0.12 * length) return false;
  return samples.filter(p => p.x > overhang * length).length >= 12;
}

export function gatherSleeves(vrm: VRM) {
  const h = vrm.humanoid;
  vrm.scene.updateMatrixWorld(true);
  const changes = [];
  for (const side of ['left', 'right'] as const) {
    const wrist = h.getRawBoneNode(`${side}Hand`)!;
    const elbow = h.getRawBoneNode(`${side}LowerArm`)!;
    const origin = wrist.getWorldPosition(new Vector3());
    const axis = origin.clone().sub(elbow.getWorldPosition(new Vector3()));
    const length = axis.length();
    if (length < 0.12) continue;
    axis.normalize();
    const layers: { mesh: SkinnedMesh; slot: number; points: Sample[] }[] = [];
    vrm.scene.traverse(mesh => {
      if (!(mesh instanceof SkinnedMesh)) return;
      const slot = mesh.skeleton.bones.findIndex(b => b === elbow);
      if (slot < 0 || !mesh.skeleton.bones.some(b => b === wrist)) return;
      const points = layer(mesh, origin, axis, length);
      if (points.length) layers.push({ mesh, slot, points });
    });
    // Never gather a glove or a continuous skin. Require a distinct
    // layer covering the wrist through the base of the palm.
    const hems = layers.flatMap(({ mesh, slot, points }) => {
      if (longCuff(points, length) && layers.some(l => l.mesh !== mesh && covered(l.points, length)))
        return [{ mesh, slot, points, joined: false }];
      if (!covered(points, length)) return [];
      const groups = shells(mesh, points, length);
      return groups.filter(group => longCuff(group, length, 0.055) &&
        groups.some(other => other !== group && covered(other, length, [-0.27, -0.17, -0.07, 0.04, 0.14])))
        .map(group => ({ mesh, slot, points: group, joined: true }));
    });
    for (const { mesh, slot, points, joined } of hems) {
      const end = points.reduce((max, p) => Math.max(max, p.x), 0);
      if (end > 0.46 * length) continue;
      const g = (mesh.geometry = mesh.geometry.clone());
      const { position, skinWeight, skinIndex } = g.attributes;
      // Recover bind coordinates for a cuff that now follows the forearm.
      const inverse = new Matrix4()
        .multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse)
        .multiply(elbow.matrixWorld)
        .multiply(mesh.skeleton.boneInverses[slot])
        .multiply(mesh.bindMatrix)
        .invert();
      // A rolled cuff needs continuous inner coverage further up the arm.
      // Leave the fretting side free to turn around the neck. On the picking
      // side a low wrist at the bridge needs room for the edge of the hand.
      const roll = !joined && side === 'right' && layers.some(layer =>
        layer.mesh !== mesh && covered(layer.points, length, [-0.36, -0.27, -0.17, -0.07, 0.04, 0.14]));
      const start = (joined ? -0.42 : roll ? -0.66 : -0.55) * length;
      for (const { index, x, radial } of points) {
        if (x <= start) continue;
        const u = (x - start) / (end - start);
        const w = u * u * (3 - 2 * u);
        // Keep the order of the rings as the fabric gathers. Compress
        // the knit gradually to avoid an abrupt step at the upper seam.
        const along = joined ? start + u * (0.215 * length) :
          roll ? start + u * (0.325 * length) : x - w * (end + 0.1 * length);
        const taper = roll ? 0.325 * (0.35 * w + 0.65 * (1 - (1 - u) ** 2.2)) : 0.24 * w;
        const point = origin
          .clone()
          .addScaledVector(axis, along)
          .addScaledVector(radial, 1 - taper)
          .applyMatrix4(inverse);
        position.setXYZ(index, point.x, point.y, point.z);
        skinIndex.setXYZW(index, slot, 0, 0, 0);
        skinWeight.setXYZW(index, 1, 0, 0, 0);
      }
      // Recomputing a merged mesh's normals would flatten the face and hands.
      if (!joined) g.computeVertexNormals();
      g.computeBoundingSphere();
      changes.push({ side, overhang: end });
    }
  }
  return changes;
}
