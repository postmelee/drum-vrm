import assert from 'node:assert/strict';
import { Box3, Triangle, Vector3 } from 'three';

// Require a noncoplanar edge through the interior of a triangle. A grazing
// contact, shared seam or point on the perimeter is inconclusive.
export function crossesFace(a, b, face, tolerance = 1e-6) {
  const normal = face.getNormal(new Vector3());
  const start = normal.dot(a) - normal.dot(face.a);
  const end = normal.dot(b) - normal.dot(face.a);
  if (start * end >= 0 || Math.min(Math.abs(start), Math.abs(end)) < tolerance) return false;
  const point = new Vector3().lerpVectors(a, b, start / (start - end));
  const inside = (u, v) => {
    const side = new Vector3().subVectors(v, u).normalize();
    return normal.dot(side.cross(new Vector3().subVectors(point, u))) > tolerance;
  };
  return inside(face.a, face.b) && inside(face.b, face.c) && inside(face.c, face.a);
}

function triangles(mesh) {
  assert(mesh?.isMesh && mesh.visible && mesh.userData.rigTool, 'Missing stick mesh');
  mesh.updateWorldMatrix(true, false);
  const { index, attributes } = mesh.geometry;
  assert(index && index.count % 3 === 0, 'Expected indexed stick triangles');
  const points = Array.from({ length: attributes.position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrixWorld));
  return Array.from({ length: index.count / 3 }, (_, i) => {
    const p = [0, 1, 2].map(corner => points[index.getX(i * 3 + corner)]);
    return { face: new Triangle(...p), box: new Box3().setFromPoints(p) };
  });
}

// Only used on explicit review instants. This is a witness of intersection,
// not an estimate of depth, duration or minimum clearance.
export function sticksIntersect(root) {
  const left = triangles(root.getObjectByName('leftStick'));
  const right = triangles(root.getObjectByName('rightStick'));
  const crosses = ({ a, b, c }, f) => crossesFace(a, b, f) || crossesFace(b, c, f) || crossesFace(c, a, f);
  return left.some(l => right.some(r => l.box.intersectsBox(r.box) &&
    (crosses(l.face, r.face) || crosses(r.face, l.face))));
}
