import { MathUtils, Matrix3, Matrix4, Vector3, type Object3D, type SkinnedMesh } from 'three';
import type { VRMHumanoid } from '@pixiv/three-vrm';
import { forEachSkinRange } from './body-geometry';
import { separateLocks, type Strand } from './rig-locks';
import type { SeamVertex } from './rig-seam';

const { smoothstep: ramp, lerp, clamp } = MathUtils;

interface Lock extends Strand {
  front: number;
  side: number;
}

// Coordinates in upper-arm lengths, relative to the head in the bind.
// The front direction follows the rig (including a rotated VRM 0 root).
function headFrame(mesh: SkinnedMesh, humanoid: VRMHumanoid) {
  const { bones, boneInverses } = mesh.skeleton;
  const head = humanoid.getRawBoneNode('head');
  if (!head) return;
  const ids = new Map<Object3D, number>(bones.map((bone, i) => [bone, i]));
  const at = (node: Object3D | null) => node ? ids.get(node) ?? -1 : -1;
  const pivot = (i: number) => {
    const m = boneInverses[i];
    if (m?.determinant()) return new Vector3().setFromMatrixPosition(m.clone().invert());
  };
  const centre = pivot(at(head));
  const left = pivot(at(humanoid.getRawBoneNode('leftUpperArm')));
  const right = pivot(at(humanoid.getRawBoneNode('rightUpperArm')));
  const a = pivot(at(humanoid.getRawBoneNode('leftLowerArm')));
  const b = pivot(at(humanoid.getRawBoneNode('rightLowerArm')));
  if (!centre || !left || !right || !a || !b) return;
  const l = left.distanceTo(a), r = right.distanceTo(b), size = (l + r) * .5;
  if (!(l > 1e-8 && r > 1e-8 && Number.isFinite(size))) return;
  const across = right.clone().sub(left).normalize();
  const front = centre.clone().sub(left).cross(across).normalize();
  const up = across.clone().cross(front).normalize();
  if (!(up.lengthSq() > .99)) return;
  const pose = new Matrix4().makeBasis(across, up, front).scale(new Vector3(size, size, size)).setPosition(centre);
  return { head, pose, pivot, at, inverse: boneInverses[at(head)] };
}

// Keep the rigid parts of a lock with its spring-weighted tip. A shared
// buffer or a head weight alone doesn't identify hair. Connect only drawn
// triangles in the eligible skin, welding duplicate texture seams.
function connected(mesh: SkinnedMesh, locks: Map<number, Lock>, tips: Set<Lock>) {
  const links = new Map<Lock, Lock>();
  const root = (p: Lock) => {
    let q = p;
    while (links.has(q)) q = links.get(q)!;
    while (q !== p) {
      const next = links.get(p)!;
      links.set(p, q);
      p = next;
    }
    return q;
  };
  const weld = new Map<string, Lock>();
  for (const lock of locks.values()) {
    const { x, y, z } = lock.bind;
    // Do not join a separate skin just because it touches this corner.
    let key = x + '/' + y + '/' + z;
    for (const { bone, weight } of lock.vertex.joints) key += '/' + bone + '/' + weight;
    const first = weld.get(key);
    if (first) {
      links.set(lock, first);
      first.vertex.copies.push(lock.vertex.index);
    } else weld.set(key, lock);
  }
  const blocked = new Set<Lock>();
  const index = mesh.geometry.index;
  const at = (i: number) => locks.get(index ? index.getX(i) : i);
  forEachSkinRange(mesh, (start, end) => {
    for (let i = start; i + 2 < end; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2);
      if (!a || !b || !c) {
        // Keep a sheet sewn to an expression or an articulated face
        // in its original skin, including its rigid neighbours.
        if (a) blocked.add(a);
        if (b) blocked.add(b);
        if (c) blocked.add(c);
        continue;
      }
      const p = root(a), q = root(b), r = root(c);
      if (p !== q) links.set(q, p);
      if (p !== r) links.set(r, p);
    }
  });
  const attached = new Set<Lock>();
  for (const p of locks.values()) if (p.bind.y > 0) attached.add(root(p));
  const keep = new Set(Array.from(tips, root).filter(p => attached.has(p)));
  for (const p of blocked) keep.delete(root(p));
  const points = [...weld.values()].filter(p => keep.has(root(p)) && p.bind.y < .72 && p.bind.y > -1.22);
  if (points.some(p => -p.bind.y * p.front > .30)) {
    separateLocks(mesh, points, points.map(p => root(p).vertex.index));
  }
  return points;
}

export function headLocks(mesh: SkinnedMesh, humanoid: VRMHumanoid, springs: ReadonlySet<Object3D>, candidates: SeamVertex[]) {
  const basis = headFrame(mesh, humanoid);
  if (!basis) return;
  const { head, pose, pivot, at, inverse } = basis;
  const human = new Set(Object.values(humanoid.rawHumanBones).map(h => h.node));
  const local = pose.clone().invert();
  const neck = humanoid.getRawBoneNode('neck');
  const fixed = { front: 0, side: 0, rear: 0, flank: 0, spring: 0 };
  const groups = mesh.skeleton.bones.map(bone => {
    if (bone === head || bone === neck) return fixed;
    let first: Object3D | undefined;
    let p: Object3D | null = bone;
    for (; p && p !== head; p = p.parent) {
      if (human.has(p)) return;
      if (springs.has(p)) first = p;
    }
    if (p !== head) return;
    if (!first) return fixed;
    const point = pivot(at(first));
    if (!point) return;
    const { x, y, z } = point.applyMatrix4(local);
    if (!Number.isFinite(y) || !Number.isFinite(z)) return;
    const spring = 1 - ramp(y, .62, .88);
    const rear = ramp(-z, .27, .38) * spring;
    return { front: ramp(z, .08, .245) * spring, rear, flank: rear * ramp(Math.abs(x), .18, .43),
      side: ramp(z, -.27, -.06) * (1 - ramp(z, .10, .24)) * spring, spring };
  });
  if (!groups.some(g => g?.spring)) return;
  const locks = new Map<number, Lock>(), tips = new Set<Lock>();
  const position = mesh.geometry.getAttribute('position');
  local.multiply(mesh.bindMatrix);
  for (const vertex of candidates) {
    if (vertex.joints.some(j => !groups[j.bone])) continue;
    const bind = new Vector3().fromBufferAttribute(position, vertex.index).applyMatrix4(local);
    if (!Number.isFinite(bind.lengthSq())) continue;
    let front = 0, side = 0, rear = 0, flank = 0, movable = 0, collar = 0;
    for (const { bone, weight } of vertex.joints) {
      const group = groups[bone]!;
      front += group.front * weight;
      side += group.side * weight;
      rear += group.rear * weight;
      flank += group.flank * weight;
      movable += group.spring * weight;
      if (mesh.skeleton.bones[bone] === neck) collar += weight;
    }
    if (collar > .35) continue;
    const lock = { vertex, bind, front, side, rear, flank };
    locks.set(vertex.index, lock);
    if (movable > .5 && bind.y < -.08 && bind.y > -.82) tips.add(lock);
  }
  if (!tips.size) return;
  const points = connected(mesh, locks, tips);
  if (points.length) return new HairDrape(head, inverse.clone().multiply(pose), points);
}

// A continuous upper envelope at four points across each shoulder.
// Measuring the draped surface (including the actual trim) lets the hair
// respond before a seam crosses it, without retaining a simulation state.
class Shoulder {
  back = -2;
  outside = -2;
  collar = -2;
  sleeve = -2;
  raised = -2;
  forward = -2;
  inside = 2;

  reset() {
    this.back = this.outside = this.collar = this.sleeve = this.raised = this.forward = -2;
    this.inside = 2;
  }

  sample(x: number, y: number, z: number, arm: number) {
    const height = (a: number, b: number) => y - 1.9 * ((x - a) ** 2 + (z - b) ** 2);
    this.back = Math.max(this.back, height(.38, -.20));
    this.outside = Math.max(this.outside, height(.60, -.05));
    this.collar = Math.max(this.collar, height(.38, .24));
    this.sleeve = Math.max(this.sleeve, height(.63, .19));
    if (arm <= .5) return;
    this.raised = Math.max(this.raised, y - 1.8 * ((x - .52) ** 2 + (z - .20) ** 2));
    this.forward = Math.max(this.forward, y - 1.8 * ((x - .52) ** 2 + (z - .45) ** 2));
    // An arm can approach from the side before it rises above the collar.
    this.inside = Math.min(this.inside, x + 1.8 * ((y + .30) ** 2 + (z - .60) ** 2));
  }
}

// These weights belong to the original pattern. In particular, crossing
// the centre line while the head turns cannot switch a lock to the other arm.
function pattern({ vertex, bind, front, side, spacing }: Lock) {
  const { x, y, z } = bind, lateral = Math.abs(x);
  const anchor = 1 - ramp(y, -.27, .26) * ramp(z, -.20, .075) * (1 - front) * (1 - side);
  return {
    vertex, front, side, spacing, sign: Math.sign(x), across: ramp(x, -.26, .26),
    outer: ramp(lateral, .32, .64), forward: ramp(z, -.20, .23),
    reach: ramp(-y, -.72, -.35) * ramp(y, -1.22, -.82),
    short: ramp(-y, -.03, .43) * Math.min(1, front + side),
    end: ramp(-y, -.02, .28) * ramp(z, .18, .40),
    edge: ramp(z, -.56, -.18), behind: lerp(.87, 1, ramp(z, -.65, 0)),
    tip: 1 - .80 * front * ramp(y, -.30, .10),
    cheek: .085 * ramp(y, -.33, .13) * (1 - ramp(y, .08, .26))
      * ramp(lateral, .10, .26) * (1 - ramp(lateral, .25, .59)) * ramp(z, -.16, .22) * (1 - side),
    spread: .032 * ramp(-y, -.38, .12),
    anchor: anchor * (1 - .62 * side * ramp(y, -.16, .45)),
  };
}

export class HairDrape {
  readonly points: ReturnType<typeof pattern>[];
  readonly count: number;
  private readonly toHead = new Matrix4();
  private readonly toWorld = new Matrix3();
  private readonly left = new Shoulder();
  private readonly right = new Shoulder();

  private readonly overhang: number;

  constructor(private readonly head: Object3D, private readonly basis: Matrix4, points: Lock[]) {
    this.points = points.map(pattern);
    this.count = points.reduce((n, p) => n + p.vertex.copies.length, 0);
    // A short fringe can ride the collar without swinging around it.
    const depth = points.reduce((d, p) => Math.max(d, -p.bind.y * p.front), 0);
    this.overhang = ramp(depth, .30, .50);
  }

  begin(mesh: SkinnedMesh) {
    const m = this.toHead.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse)
      .multiply(this.head.matrixWorld).multiply(this.basis);
    const scale = m.getMaxScaleOnAxis();
    if (!(scale > 1e-9 && Math.abs(m.determinant()) > 1e-4 * scale ** 3)) return false;
    this.toWorld.setFromMatrix4(m);
    m.invert();
    this.left.reset();
    this.right.reset();
    return true;
  }

  sample(world: Vector3, vertex: SeamVertex) {
    const { x, y, z } = world.applyMatrix4(this.toHead);
    this.left.sample(-x, y, z, vertex.leftUpper);
    this.right.sample(x, y, z, vertex.rightUpper);
  }

  offset(point: ReturnType<typeof pattern>, world: Vector3, amount: number) {
    const { left: a, right: b, overhang } = this;
    const { front, side, across: u, outer, reach } = point;
    const nape = lerp(a.back, b.back, u), outside = lerp(a.outside, b.outside, u);
    const collar = lerp(a.collar, b.collar, u), sleeve = lerp(a.sleeve, b.sleeve, u);
    const top = lerp(lerp(nape, outside, outer), lerp(collar, sleeve, outer), point.forward);
    const local = clamp(.415 + top, 0, .20) * point.short;
    if (!overhang) return world.set(0, local * reach * amount, 0).applyMatrix3(this.toWorld);

    // Sample longer locks as a unit. Neighbouring corners on opposite
    // sides of one curl must not chase different shoulder heights.
    const { y, z } = world.applyMatrix4(this.toHead);
    const pressure = ramp(collar, -.465, -.26);
    const forward = lerp(a.forward, b.forward, u), raised = lerp(a.raised, b.raised, u);
    const high = ramp(forward, -.255, .04);
    const close = 1 - ramp(lerp(a.inside, b.inside, u), .40, .68);
    const lift = ramp(raised, -.27, -.015) * ramp(-y, -.45, .24);
    const flank = lerp(outside, sleeve, .70) + .047;
    const edge = lerp(top + .055 * outer, flank, side);
    const height = lerp(nape + .019, edge, point.edge);
    const rise = clamp(.366 + height, 0, .285) * ramp(-y, -.56, .46) * point.behind;

    // Pivot the front lock about the cheek. An approaching arm can
    // guide the hanging end inward while keeping the root near the face.
    const drop = Math.max(0, .30 - y);
    const angle = clamp(.375 + .23 * (collar + .20), 0, .415) * pressure * ramp(drop, 0, .60);
    const sin = Math.sin(angle), loss = 1 - Math.cos(angle);
    // A sleeve reaching up in front of the face can trap a long end.
    // Compare the two heights to distinguish this from a raised shoulder.
    const trap = ramp(forward, -.045, .115) * ramp(forward - raised, .12, .18) * point.end;
    const swing = drop * sin - (z - .32) * loss - .10 * trap;
    const curl = drop * loss + (z - .32) * sin + (.055 * pressure + .07 * high) * ramp(-y, -.4, .22);
    const tuck = (.055 * close + .12 * high) * ramp(-y, -.28, .34) * point.tip + .04 * trap;

    // Spread side locks behind the lifting sleeve. Share the turn
    // across the nape, diminishing it towards the crown and long tails.
    const x = -front * tuck + side * (point.spread * pressure + .095 * lift) + point.cheek * pressure;
    const up = (lerp(rise, curl, front) + .055 * side * lift) * point.anchor;
    world.set(x * point.sign, up, front * swing - .13 * side * lift)
      .clampLength(0, .45).multiplyScalar(overhang);
    world.y += local * (1 - overhang);
    world.multiplyScalar(reach);
    if (point.spacing) world.addScaledVector(point.spacing, overhang);
    return world.multiplyScalar(amount).applyMatrix3(this.toWorld);
  }
}
