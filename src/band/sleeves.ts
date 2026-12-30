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

/** Only gather an independently skinned outer layer with a covered wrist
 * underneath. Require an annulus around the forearm as well as an overhang.
 * The fit only uses normalized landmarks and geometric measurements. */
export function longCuff(samples: Sample[], length: number) {
  const base = samples.filter(p => p.x > -0.24 * length && p.x < -0.05 * length);
  if (base.length < 8 || base.some(p => p.radial.length() < 0.128 * length)) return false;
  const center = new Vector3();
  for (const p of base) center.add(p.radial);
  if (center.length() / base.length > 0.12 * length) return false;
  return samples.filter(p => p.x > 0.12 * length).length >= 12;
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
    // A glove, a one-piece mesh or a sleeve hiding a missing arm cannot
    // safely be pulled back. Require another continuous wrist and palm.
    if (
      !layers.some(({ points }) =>
        [-0.17, -0.07, 0.04, 0.14].every(
          x =>
            points.filter(p => Math.abs(p.x / length - x) < 0.06 && p.radial.length() < 0.12 * length).length >=
            4,
        ),
      )
    )
      continue;
    for (const { mesh, slot, points } of layers) {
      if (!longCuff(points, length)) continue;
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
      const roll =
        side === 'right' &&
        layers.some(
          layer =>
            layer.mesh !== mesh &&
            [-0.36, -0.27, -0.17, -0.07, 0.04, 0.14].every(
              x =>
                layer.points.filter(p => Math.abs(p.x / length - x) < 0.06 && p.radial.length() < 0.12 * length)
                  .length >= 4,
            ),
        );
      const start = (roll ? -0.66 : -0.55) * length;
      for (const { index, x, radial } of points) {
        if (x <= start) continue;
        const u = (x - start) / (end - start);
        const w = u * u * (3 - 2 * u);
        // Keep the order of the rings as the fabric gathers. Compress
        // the knit gradually to avoid an abrupt step at the upper seam.
        const along = roll ? start + u * (0.325 * length) : x - w * (end + 0.1 * length);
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
      g.computeVertexNormals();
      g.computeBoundingSphere();
      changes.push({ side, overhang: end });
    }
  }
  return changes;
}
