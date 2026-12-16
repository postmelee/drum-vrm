import { expect, it } from 'vitest';
import { Object3D, Vector3 } from 'three';
import { fitThumbToShaft, wrapFinger } from '../src/shaft-grip';

it.each([-1, 1])('distributes curl across a short finger without clipping the shaft (side %i)', side => {
  const base = new Vector3(.029, 0, 0), shaft = new Vector3(0, 0, 1);
  const lengths = [.027, .014, .010], clearance = .0125;
  const dirs = wrapFinger(base, new Vector3(), shaft, new Vector3(0, side, 0), lengths, clearance);
  expect(dirs[0].angleTo(dirs[1])).toBeGreaterThan(.4);
  expect(dirs[1].angleTo(dirs[2])).toBeLessThanOrEqual(70 * Math.PI / 180 + 1e-9);
  const point = base.clone();
  for (const [i, dir] of dirs.entries()) {
    expect(dir.length()).toBeCloseTo(1, 10);
    const closest = Math.max(0, Math.min(lengths[i], -point.dot(dir)));
    expect(point.clone().addScaledVector(dir, closest).length()).toBeGreaterThanOrEqual(clearance - 1e-9);
    point.addScaledVector(dir, lengths[i]);
  }
});

it('balances pad opposition and distal alignment without changing joint lengths',()=>{
  const root=new Object3D(),joints=[new Object3D(),new Object3D(),new Object3D()],pad=new Object3D();
  root.add(joints[0]);joints[0].add(joints[1]);joints[1].add(joints[2]);joints[2].add(pad);
  joints[1].position.set(.03,0,0);joints[2].position.set(.025,0,0);pad.position.set(.018,0,0);
  const positions=[...joints,pad].map(node=>node.position.clone()),target=new Vector3(.05,.035,0),shaft=new Vector3(.8,.6,0);
  root.updateMatrixWorld(true);const before=pad.getWorldPosition(new Vector3()).distanceTo(target);
  fitThumbToShaft(joints,pad,target,shaft);
  expect(pad.getWorldPosition(new Vector3()).distanceTo(target)).toBeLessThan(before*.4);
  const axis=pad.getWorldPosition(new Vector3()).sub(joints[2].getWorldPosition(new Vector3())).normalize();
  expect(axis.dot(shaft)).toBeGreaterThan(.8);
  [...joints,pad].forEach((node,i)=>expect(node.position.toArray()).toEqual(positions[i].toArray()));
});
