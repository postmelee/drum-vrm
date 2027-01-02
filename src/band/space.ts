import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

export type V = Vector3;
export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const turn = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

export function basis(x: V, z: V) {
  x.normalize();
  const y = z.cross(x).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
}
