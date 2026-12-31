import { Box3, Matrix4, Ray, Triangle, Vector3 } from 'three';
import { applyPose } from './rig.mjs';
import { auditPalms } from './palm-audit.mjs';
import { outfit } from './live-assets.mjs';
import { sleeveEdge } from './sleeve-limits.mjs';

// Measured in the audience T-pose, metres from the centreline.
// The shirt joins the sleeve nearer the shoulder. Include the short
// sleeve hem, the exposed upper arm, elbow, forearm, cuff and hand.
export const distal = sleeveEdge;
export const palmSeconds = 0.03;
// The facing hand can start compressing the assigned shirt just before
// the first fully loaded pose. Opt in explicitly when sampling approach.
// The same face classification and depth limit still apply.
export const arrivalSeconds = 1 / 240;
export const depthLimit = 0.001;
const armBone = /^(Left|Right)(Shoulder|UpperArm|LowerArm|Hand|Grip|Tips|Thumb)$/;

// Group short runs of neighbouring triangles in the bind pose. Each
// evaluated pose refits the boxes from the actual skinned vertices.
function split(faces) {
  const node = { faces, box: new Box3(), tick: 0 };
  if (faces.length <= 12) return node;
  const size = new Vector3();
  for (const f of faces) for (const v of f.vertices) node.box.expandByPoint(v.bind);
  node.box.getSize(size);
  const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const centre = f => f.vertices[0].bind[axis] + f.vertices[1].bind[axis] + f.vertices[2].bind[axis];
  faces.sort((a, b) => centre(a) - centre(b));
  const n = faces.length >> 1;
  node.children = [split(faces.slice(0, n)), split(faces.slice(n))];
  return node;
}

function fit(node, target) {
  if (node.tick === target.tick) return;
  node.box.makeEmpty();
  if (node.children) {
    for (const child of node.children) {
      fit(child, target);
      node.box.union(child.box);
    }
  } else {
    const { mesh } = target;
    for (const f of node.faces) {
      for (const v of f.vertices)
        if (v.tick !== target.tick) {
          mesh.getVertexPosition(v.index, v.world).applyMatrix4(mesh.matrixWorld);
          v.tick = target.tick;
        }
      node.box.union(f.box.setFromPoints(f.points));
    }
  }
  node.tick = target.tick;
}

// Select whole connected pieces, including the shoulder end of a sleeve
// whose top ring may use torso skin weights exclusively. No material,
// performer name or order of drawing is used to identify an arm.
function prepare(style) {
  const rig = outfit(style);
  const { geometry, skeleton, bindMatrix } = rig.mesh;
  if (!bindMatrix.equals(new Matrix4())) throw Error('Expected audience mesh in rig space.');
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const ids = geometry.index.array;
  const roots = Array.from({ length: position.count }, (_, i) => i);
  function root(i) {
    while (i !== roots[i]) {
      roots[i] = roots[roots[i]];
      i = roots[i];
    }
    return i;
  }
  for (let i = 0; i < ids.length; i += 3) {
    const part = root(ids[i]);
    roots[root(ids[i + 1])] = part;
    roots[root(ids[i + 2])] = part;
  }
  const pieces = new Map(),
    vertices = [];
  const reach = skeleton.bones.map(bone => {
    let d = 0;
    for (let b = bone; b.name !== 'Hips'; b = b.parent) d += b.position.length();
    return d;
  });
  let radius = 0;
  for (let i = 0; i < position.count; i++) {
    const key = root(i);
    if (!pieces.has(key)) pieces.set(key, { side: -1, faces: [], bounds: new Map() });
    const component = pieces.get(key);
    const bind = new Vector3().fromBufferAttribute(position, i);
    const joints = [];
    let length = 0,
      sum = 0;
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i, k);
      if (!weight) continue;
      if (!(weight > 0)) throw Error('Invalid audience skin influence.');
      const j = skinIndex.getComponent(i, k);
      const bone = skeleton.bones[j];
      if (armBone.test(bone.name)) {
        const side = bone.name.startsWith('Left') ? 0 : 1;
        if (component.side >= 0 && component.side !== side) throw Error('Joined audience arms.');
        component.side = side;
      }
      // A vertex lies within the weighted reach of its bones from the hip.
      const r = bind.clone().applyMatrix4(skeleton.boneInverses[j]).length();
      component.bounds.set(bone, Math.max(component.bounds.get(bone) ?? 0, r));
      length += weight * (reach[j] + r);
      sum += weight;
      joints.push({ name: bone.name, weight });
    }
    if (!Number.isFinite(length) || Math.abs(sum - 1) > 1e-6) throw Error('Invalid audience skin weights.');
    radius = Math.max(radius, length);
    // Only faces covered by auditPalms can use its depth exception.
    const chest =
      Math.abs(bind.x) <= 0.33 &&
      bind.y >= 1.16 &&
      bind.y <= 1.55 &&
      joints.some(j => /(Chest|Shoulder|UpperArm)$/.test(j.name));
    const hand = Math.abs(bind.x) >= 0.74 && joints.some(j => /(Hand|Grip|Tips|Thumb)$/.test(j.name));
    vertices.push({ index: i, bind, world: new Vector3(), tick: 0, joints, component, chest, hand });
  }
  const arm = [[], []];
  for (let i = 0; i < ids.length; i += 3) {
    const tri = [vertices[ids[i]], vertices[ids[i + 1]], vertices[ids[i + 2]]];
    const part = tri[0].component;
    const weights = new Map();
    for (const v of tri) for (const j of v.joints) weights.set(j.name, (weights.get(j.name) ?? 0) + j.weight);
    const name = [...weights].sort((a, b) => b[1] - a[1])[0][0];
    const f = {
      face: i / 3,
      name,
      vertices: tri,
      points: tri.map(v => v.world),
      box: new Box3(),
      hand: tri.every(v => v.hand) && /(Hand|Grip|Tips|Thumb)$/.test(name),
      back: part.side < 0 && tri.every(v => v.chest) && tri[0].bind.z + tri[1].bind.z + tri[2].bind.z < 0,
      proximal: tri.every(v => Math.abs(v.bind.x) < distal),
    };
    part.faces.push(f);
    if (part.side >= 0) arm[part.side].push(f);
  }
  if (arm.some(f => !f.length)) throw Error('Missing audience arm.');
  const parts = Array.from(pieces.values(), p => ({
    side: p.side,
    tree: split(p.faces),
    joints: Array.from(p.bounds, ([bone, r]) => ({ bone, r })),
  }));
  return { rig, mesh: rig.mesh, tick: 0, radius, arms: arm.map(split), parts };
}

function pose(target, person, frame) {
  if (frame.mesh) {
    target.mesh = frame.mesh;
    // Only the broad phase uses these joint centres.
    for (const [name, b] of frame.bones) target.rig.bones[name].matrixWorld.copy(b.matrixWorld);
    target.tick++;
    return;
  }
  const { root } = target.rig;
  root.position.setScalar(0);
  root.quaternion.identity();
  root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  applyPose(target.rig, frame.pose);
  root.rotation.y = frame.mark.yaw;
  root.position.set(frame.mark.x, 0, frame.mark.z);
  root.scale.setScalar(person.scale);
  root.updateMatrixWorld(true);
  target.tick++;
}

// Every skinned vertex is a convex combination of positions inside its
// influencing joint spheres. Their shared box bounds the entire piece.
const centre = new Vector3(),
  jointBox = new Box3(),
  cover = new Box3();
function overlaps(piece, target, box, scale) {
  if (piece.tree.tick !== target.tick) {
    cover.makeEmpty();
    for (const { bone, r } of piece.joints) {
      centre.setFromMatrixPosition(bone.matrixWorld);
      jointBox.min.copy(centre);
      jointBox.max.copy(centre);
      cover.union(jointBox.expandByScalar(r * scale + 0.0001));
    }
    if (!box.intersectsBox(cover)) return false;
    fit(piece.tree, target);
  }
  return box.intersectsBox(piece.tree.box);
}

// A triangle intersection can start on either face. For a seam-spanning
// triangle, recover the bind coordinate of the actual crossing.
const ray = new Ray(),
  point = new Vector3(),
  bary = new Vector3(),
  triangle = new Triangle();
function pierces(a, b, own) {
  for (let k = 0; k < 3; k++) {
    ray.origin.copy(a[k]);
    ray.direction.subVectors(a[(k + 1) % 3], a[k]);
    const span = ray.direction.lengthSq();
    if (span < 1e-20) continue;
    ray.direction.normalize();
    if (!ray.intersectTriangle(b[0], b[1], b[2], false, point) || point.distanceToSquared(a[k]) > span + 1e-16)
      continue;
    if (!own) return true;
    if (!triangle.set(...own.points).getBarycoord(point, bary)) continue;
    const [u, v, w] = own.vertices;
    if (Math.abs(u.bind.x * bary.x + v.bind.x * bary.y + w.bind.x * bary.z) >= distal) return true;
  }
  return false;
}

function firstCrossing(arm, part, self, accept) {
  if (!arm.box.intersectsBox(part.box)) return;
  if (arm.children || part.children) {
    const left = !!arm.children;
    for (const child of left ? arm.children : part.children) {
      const hit = left ? firstCrossing(child, part, self, accept) : firstCrossing(arm, child, self, accept);
      if (hit) return hit;
    }
    return;
  }
  for (const a of arm.faces) {
    if ((self && a.proximal) || !a.box.intersectsBox(part.box)) continue;
    for (const b of part.faces) {
      if (!a.box.intersectsBox(b.box)) continue;
      const own = self ? a : null;
      if (!(pierces(a.points, b.points, own) || pierces(b.points, a.points, own))) continue;
      if (a.hand && b.back && accept()) continue;
      return { from: a.name, to: b.name, armFace: a.face, otherFace: b.face, point: point.toArray() };
    }
  }
}

// The reimport check uses original mesh connectivity only to identify
// body parts. Deform vertices from the actual decoded skin and its joint
// transforms. Fail closed on a different topology or rig binding order.
export function inspectBakedSleeves(people, skins) {
  const acts = [],
    templates = new Map();
  function same(a, b) {
    if (a?.length !== b.length || a.some((v, i) => !(Math.abs(v - b[i]) < 2e-6)))
      throw Error('Unexpected audience skin geometry.');
  }
  for (const { id, style } of people) {
    const mesh = skins.get(id);
    if (!mesh) throw Error('Missing baked audience member ' + id);
    if (!templates.has(style)) templates.set(style, outfit(style).mesh);
    const template = templates.get(style);
    same(mesh.geometry.index?.array, template.geometry.index.array);
    for (const k of ['position', 'skinIndex', 'skinWeight'])
      same(mesh.geometry.attributes[k]?.array, template.geometry.attributes[k].array);
    const bones = mesh.skeleton.bones.map(b => [b.name.replace(/^P\d+_/, ''), b]);
    if (
      bones.length !== template.skeleton.bones.length ||
      bones.some(([name], i) => name !== template.skeleton.bones[i].name)
    )
      throw Error('Unexpected audience skeleton.');
    const hip = new Map(bones).get('Hips');
    const source = { mesh, bones, hip };
    acts[id] = () => source;
  }
  return inspectSleeves(people, acts);
}

function withinReach(next, scale, area, radius) {
  let x, z;
  if (next.mesh) {
    const m = next.hip.matrixWorld.elements;
    x = m[12];
    z = m[14];
  } else {
    // Leg solving can change pelvis height but preserves horizontal travel.
    const { mark, pose: p } = next,
      cos = Math.cos(mark.yaw),
      sin = Math.sin(mark.yaw);
    x = mark.x + scale * (p.hip[0] * cos + p.hip[2] * sin);
    z = mark.z + scale * (p.hip[2] * cos - p.hip[0] * sin);
  }
  const dx = Math.max(0, area.min.x - x, x - area.max.x),
    dz = Math.max(0, area.min.z - z, z - area.max.z);
  return dx * dx + dz * dz <= (radius * scale + 0.0001) ** 2;
}

// Even identical outfits need separate skeletons for a pair. At most two
// instances per style are needed because the caller receives numeric hits.
export function inspectSleeves(people, acts) {
  function pool() {
    const cache = new Map();
    const entries = [];
    for (const person of people) {
      const { id, style } = person;
      if (!cache.has(style)) cache.set(style, prepare(style));
      entries[id] = { person, target: cache.get(style) };
    }
    return entries;
  }
  const sources = pool(),
    others = pool(),
    area = new Box3();
  return (h, t, approach = false) => {
    const { target: a, person: guard } = sources[h.guard];
    pose(a, guard, acts[h.guard](t));
    area.makeEmpty();
    for (const arm of a.arms) {
      fit(arm, a);
      area.union(arm.box);
    }
    const hits = [],
      contacts = [];
    for (const person of people) {
      const { id, scale } = person;
      const self = id === h.guard;
      const b = self ? a : others[id].target;
      if (!self) {
        const next = acts[id](t);
        if (!withinReach(next, scale, area, b.radius)) continue;
        pose(b, person, next);
      }
      let palms;
      for (const [side, arm] of a.arms.entries()) {
        const loaded = !!h.pads[side];
        const accept = () => {
          if (
            !loaded ||
            id !== h.visitor ||
            t < h.start - (approach ? arrivalSeconds : 0) ||
            t > h.end + palmSeconds
          )
            return false;
          palms ??= auditPalms(a.mesh, b.mesh);
          const depth = palms[side ? 'right' : 'left'].penetration;
          if (depth > depthLimit) return false;
          contacts[side] = depth;
          return true;
        };
        for (const part of b.parts) {
          if ((self && part.side === side) || !overlaps(part, b, arm.box, scale)) continue;
          const hit = firstCrossing(arm, part.tree, self, accept);
          if (hit) {
            hits.push({ side, loaded, other: id, self, ...hit });
            break;
          }
        }
      }
    }
    return { hits, contacts };
  };
}
