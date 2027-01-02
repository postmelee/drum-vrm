import { Matrix4, Vector3 } from 'three';
import { applyPose, makeRig } from './rig.mjs';
import { sleeveEdge } from './sleeve-limits.mjs';

// A sleeve can be considerably wider than the arm. Split the actual bind
// triangles into short overlapping convex patches. Include all three vertices
// of every face, including those shared with another patch. No rendered scale,
// skin weights or geometry are altered for clearance.
function cut(mesh, edge) {
  const { position: p, skinWeight: w, skinIndex: k } = mesh.geometry.attributes;
  const ix = mesh.geometry.index.array;
  const { bones, boneInverses } = mesh.skeleton;
  const nodes = bones.map(b => b.name);
  const vertices = [];
  const roots = Array.from({ length: p.count }, (_, i) => i);
  function root(i) {
    while (roots[i] !== i) {
      roots[i] = roots[roots[i]];
      i = roots[i];
    }
    return i;
  }
  for (let f = 0; f < ix.length; f += 3) {
    const r = root(ix[f]);
    roots[root(ix[f + 1])] = r;
    roots[root(ix[f + 2])] = r;
  }
  const arms = new Map();
  for (let i = 0; i < p.count; i++) {
    const bind = new Vector3().fromBufferAttribute(p, i);
    const skin = [];
    for (let j = 0; j < 4; j++) {
      const weight = w.getComponent(i, j);
      if (!weight) continue;
      const bone = k.getComponent(i, j);
      if (/(Shoulder|UpperArm|LowerArm|Hand|Grip|Tips|Thumb)$/.test(nodes[bone]))
        arms.set(root(i), nodes[bone].startsWith('Left') ? 0 : 1);
      const v = bind.clone().applyMatrix4(boneInverses[bone]);
      skin.push({ bone, weight, x: v.x * weight, y: v.y * weight, z: v.z * weight });
    }
    vertices.push({ bind, skin });
  }
  // Clip in bind space before posing. A triangle spanning the elbow can
  // straddle the armpit seam exclusion. Its distal edge still counts.
  const edges = new Map();
  function distal(i, j) {
    const a = vertices[i],
      b = vertices[j];
    const x = Math.abs(a.bind.x),
      y = Math.abs(b.bind.x);
    if (x >= edge === y >= edge) return;
    const key = Math.min(i, j) * p.count + Math.max(i, j);
    if (!edges.has(key)) {
      const t = (edge - x) / (y - x);
      const blend = (skin, k) =>
        skin.map(({ bone, x, y, z, weight }) => ({ bone, x: x * k, y: y * k, z: z * k, weight: weight * k }));
      edges.set(key, vertices.length);
      vertices.push({ skin: [...blend(a.skin, 1 - t), ...blend(b.skin, t)] });
    }
    return edges.get(key);
  }
  const pieces = new Map();
  for (let j = 0; j < ix.length; j += 3) {
    const v = [ix[j], ix[j + 1], ix[j + 2]];
    const mid = new Vector3();
    for (const i of v) mid.add(vertices[i].bind);
    mid.divideScalar(3);
    const side = arms.get(root(v[0])) ?? -1;
    // Separate the sleeve cap, upper arm, elbow, cuff, palm and fingers.
    // Small cuffs need their own envelope beside a loaded wrist.
    const x = Math.abs(mid.x);
    const band =
      side >= 0
        ? x < 0.226
          ? 0
          : x < 0.333
            ? 1
            : x < 0.438
              ? 2
              : x < 0.548
                ? 3
                : x < 0.692
                  ? 4
                  : x < 0.755
                    ? 5
                    : x < 0.836
                      ? 6
                      : 7
        : Math.floor(mid.y / 0.15);
    const key =
      side >= 0
        ? side + '-' + band
        : 'body' +
          band +
          '-' +
          (mid.y < 0.91
            ? Math.sign(mid.x)
            : mid.y > 1.19 && mid.y < 1.54 && mid.z < -0.132
              ? 'hood'
              : mid.y > 1.55
                ? ''
                : (mid.z > 0 ? 'front' : 'back') + Math.sign(mid.x));
    if (!pieces.has(key)) pieces.set(key, { side, band, ids: new Set(), outer: new Set() });
    const part = pieces.get(key);
    for (const [n, i] of v.entries()) {
      part.ids.add(i);
      if (side < 0) continue;
      if (Math.abs(vertices[i].bind.x) >= edge) part.outer.add(i);
      const id = distal(i, v[(n + 1) % 3]);
      if (id != null) part.outer.add(id);
    }
  }
  return {
    nodes,
    patches: Array.from(pieces.values(), ({ side, band, ids, outer }) => {
      const links = new Map();
      const points = Array.from(ids, i => {
        const skin = vertices[i].skin;
        for (const { bone, weight, x, y, z } of skin) {
          if (!links.has(bone)) {
            const a = {};
            reset(a);
            links.set(bone, a);
          }
          extend(links.get(bone), x / weight, y / weight, z / weight);
        }
        return skin;
      });
      const extra = outer.size && [...outer].some(i => i >= p.count);
      return {
        side,
        band,
        points,
        links: Array.from(links, ([bone, b]) => ({
          bone,
          x: (b.hx + b.lx) / 2,
          y: (b.hy + b.ly) / 2,
          z: (b.hz + b.lz) / 2,
          w: (b.hx - b.lx) / 2,
          h: (b.hy - b.ly) / 2,
          d: (b.hz - b.lz) / 2,
        })),
        distal: !outer.size ? false : extra ? Array.from(outer, i => vertices[i].skin) : true,
      };
    }),
  };
}

function reset(a) {
  a.lx = a.ly = a.lz = Infinity;
  a.hx = a.hy = a.hz = -Infinity;
}
function extend(a, x, y, z, r = 0) {
  a.lx = Math.min(a.lx, x - r);
  a.ly = Math.min(a.ly, y - r);
  a.lz = Math.min(a.lz, z - r);
  a.hx = Math.max(a.hx, x + r);
  a.hy = Math.max(a.hy, y + r);
  a.hz = Math.max(a.hz, z + r);
}
function apart(a, b, m) {
  return (
    a.lx > b.hx + m || b.lx > a.hx + m || a.ly > b.hy + m || b.ly > a.hy + m || a.lz > b.hz + m || b.lz > a.hz + m
  );
}

// Bound unvisited patches by the union of the influencing joint boxes.
// A convex combination of skinned vertices stays inside that bound.
// Only nearby patches need the full linear blend.
function patch(piece, matrices) {
  const a = { side: piece.side, band: piece.band, piece, matrices, points: null, distal: null, elbow: null };
  reset(a);
  for (const { bone, x, y, z, w, h, d } of piece.links) {
    const m = matrices[bone];
    const px = m[12] + x * m[0] + y * m[4] + z * m[8],
      py = m[13] + x * m[1] + y * m[5] + z * m[9],
      pz = m[14] + x * m[2] + y * m[6] + z * m[10];
    const rx = w * Math.abs(m[0]) + h * Math.abs(m[4]) + d * Math.abs(m[8]) + 0.00001;
    const ry = w * Math.abs(m[1]) + h * Math.abs(m[5]) + d * Math.abs(m[9]) + 0.00001;
    const rz = w * Math.abs(m[2]) + h * Math.abs(m[6]) + d * Math.abs(m[10]) + 0.00001;
    extend(a, px - rx, py - ry, pz - rz);
    extend(a, px + rx, py + ry, pz + rz);
  }
  return a;
}
function deform(a) {
  if (a.points) return;
  const { piece, matrices } = a;
  reset(a);
  const v = (a.points = new Float64Array(piece.points.length * 3));
  let i = 0;
  for (const skin of piece.points) {
    let px = 0,
      py = 0,
      pz = 0;
    for (const { bone, x, y, z, weight } of skin) {
      const m = matrices[bone];
      px += x * m[0] + y * m[4] + z * m[8] + weight * m[12];
      py += x * m[1] + y * m[5] + z * m[9] + weight * m[13];
      pz += x * m[2] + y * m[6] + z * m[10] + weight * m[14];
    }
    v[i++] = px;
    v[i++] = py;
    v[i++] = pz;
    extend(a, px, py, pz);
  }
}

function support(v, x, y, z) {
  let h = -Infinity;
  for (let i = 0; i < v.length; i += 3) h = Math.max(h, x * v[i] + y * v[i + 1] + z * v[i + 2]);
  return h;
}
const axes = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++)
      if (x > 0 || (!x && (y > 0 || (!y && z > 0)))) axes.push(new Vector3(x, y, z).normalize());

// The largest gap along *any* of these directions bounds clearance from
// below. Refine the best plane on the unit sphere for oblique gestures.
// A negative result is a conservative cost, not a measurement of intrusion.
const principal = axes.filter(v => v.x * v.y === 0 && v.y * v.z === 0 && v.z * v.x === 0);
function plane(a, b, limit) {
  let gap = -Infinity,
    bx = 0,
    by = 0,
    bz = 0;
  function offer(x, y, z) {
    const d = -support(a.points, -x, -y, -z) - support(b.points, x, y, z);
    if (d > gap) {
      gap = d;
      bx = x;
      by = y;
      bz = z;
    }
  }
  const x = a.lx + a.hx - b.lx - b.hx,
    y = a.ly + a.hy - b.ly - b.hy,
    z = a.lz + a.hz - b.lz - b.hz;
  const h = Math.hypot(x, y, z);
  if (h > 1e-8) offer(x / h, y / h, z / h);
  for (const v of axes) {
    if (gap >= limit) return gap;
    const s = x * v.x + y * v.y + z * v.z >= 0 ? 1 : -1;
    offer(s * v.x, s * v.y, s * v.z);
  }
  for (let step = 0.38; gap < limit && step > 0.011; step *= 0.5) {
    const x = bx,
      y = by,
      z = bz;
    for (const v of principal) {
      if (Math.abs(v.x * x + v.y * y + v.z * z) > 0.94) continue;
      for (const sign of [-1, 1]) {
        const p = x + v.x * step * sign,
          q = y + v.y * step * sign,
          r = z + v.z * step * sign;
        const d = 1 / Math.sqrt(p * p + q * q + r * r);
        offer(p * d, q * d, r * d);
        if (gap >= limit) return gap;
      }
    }
  }
  return gap;
}

export function envelopes(dress) {
  const catalog = new Map(),
    rig = makeRig(),
    place = new Matrix4(),
    size = new Vector3();
  return (p, { mark, pose }) => {
    if (!catalog.has(p.style)) {
      const mesh = dress(p.style).mesh;
      const suit = cut(mesh, 0.54),
        sleeve = cut(mesh, sleeveEdge);
      suit.patches.forEach((patch, i) => (patch.elbow = sleeve.patches[i].distal));
      suit.head = suit.nodes.indexOf('Head');
      suit.wrists = ['LeftHand', 'RightHand'].map(n => suit.nodes.indexOf(n));
      catalog.set(p.style, suit);
    }
    const { nodes, patches, head, wrists } = catalog.get(p.style);
    applyPose(rig, pose);
    place.makeRotationY(mark.yaw).scale(size.setScalar(p.scale)).setPosition(mark.x, 0, mark.z);
    const matrices = nodes.map(
      name => new Matrix4().multiplyMatrices(place, rig.bones[name].matrixWorld).elements,
    );
    const body = patches.map(piece => patch(piece, matrices));
    const bounds = {};
    reset(bounds);
    const arms = [[], []];
    for (const a of body) {
      extend(bounds, a.lx, a.ly, a.lz);
      extend(bounds, a.hx, a.hy, a.hz);
      if (a.side >= 0) arms[a.side].push(a);
    }
    return {
      id: p.id,
      body,
      arms,
      bounds,
      scale: p.scale,
      head: matrices[head],
      wrists: wrists.map(k => matrices[k]),
    };
  };
}

// Test one moving arm against every part of another posed costume. Hard
// contact between the pad and its original shirt is checked separately.
export function clearance(mover, side, other, margin, contact = false, elbow = false) {
  let value = margin,
    hit;
  for (const part of mover.arms[side]) {
    if (mover !== other && apart(part, other.bounds, margin)) continue;
    let a = part;
    if (mover === other) {
      const key = elbow ? 'elbow' : 'distal';
      const points = part.piece[key];
      if (!points) continue;
      if (points !== true) a = part[key] ??= { ...part, piece: { ...part.piece, points }, points: null };
    }
    for (const b of other.body) {
      if (a === b || apart(a, b, margin)) continue;
      if (mover === other && b.side === side) continue;
      if (contact && a.band >= (contact === 'wrist' ? 6 : 5) && b.side === -1 && b.band >= 7 && b.band <= 10)
        continue;
      if (!a.points) {
        deform(a);
        if (apart(a, b, margin)) continue;
      }
      if (!b.points) {
        deform(b);
        if (apart(a, b, margin)) continue;
      }
      const d = plane(a, b, margin);
      if (d < value) {
        value = d;
        hit = { gap: d, other: other.id, band: a.band, touch: b.band, side: b.side };
      }
    }
  }
  return hit;
}
