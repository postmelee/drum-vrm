import type { Object3D, Vector3 } from 'three';

type FloorPoint = { x: number; z: number };
type Locate = (id: number, t: number) => FloorPoint;
type SideActor = {
  id: number;
  bones: Record<string, Object3D>;
  pose(t: number, natural: boolean): void;
};
export function follow(id: number, t: number, path: Locate, centre: FloorPoint): Vector3;
export function planSideFrame(
  event: { lo: number; hi: number },
  pair: SideActor[],
  path: Locate,
  centre: FloorPoint,
  direction: Vector3,
  fov: number,
): (t: number, aspect: number) => number;
