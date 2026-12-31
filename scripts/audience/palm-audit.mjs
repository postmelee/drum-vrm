import { Line3, Matrix4, Triangle, Vector3 } from 'three';

// Independent of the catch planner and its IK targets. Identify triangles
// in bind space so they follow the same vertices through turns, scaling
// and GLB playback.
const surfaces = new WeakMap();
const patchRadiusSq = 0.003 ** 2;
function surface(mesh, region) {
  let cache = surfaces.get(mesh);
  if (!cache || cache.geometry !== mesh.geometry) {
    cache = { geometry: mesh.geometry };
    surfaces.set(mesh, cache);
  }
  if (cache[region]) return cache[region];

  const {
    attributes: { position, skinIndex, skinWeight },
    index,
  } = mesh.geometry;
  const names = mesh.skeleton.bones.map(b => b.name.replace(/^P\d+_/, ''));
  const back = region === 'back';
  const vertices = new Map(),
    faces = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i);
    if (back ? Math.abs(x) > 0.33 || y < 1.16 || y > 1.55 : (region === 'Left' ? x : -x) < 0.74) continue;
    const joints = [];
    for (let k = 0; k < 4; k++) {
      if (skinWeight.getComponent(i, k) > 0) joints.push(names[skinIndex.getComponent(i, k)]);
    }
    if (
      back
        ? !joints.some(n => /(Chest|Shoulder|UpperArm)$/.test(n))
        : !joints.some(n => n.startsWith(region) && /(Hand|Grip|Thumb|Tips)$/.test(n))
    )
      continue;

    // Metacarpal rings, palmar half only. A fingertip or protruding thumb
    // can touch first and must not count as a planted palm.
    const pad = !back && Math.abs(x) >= 0.765 && y <= 1.430001;
    const digit = !back && joints.some(n => /(Grip|Thumb|Tips)$/.test(n));
    vertices.set(i, {
      index: i,
      bind: new Vector3().fromBufferAttribute(position, i),
      posed: new Vector3(),
      pad,
      digit,
      links: [],
    });
  }
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const ids = [i, i + 1, i + 2].map(k => vertices.get(index ? index.getX(k) : k));
    if (!ids.every(Boolean)) continue;
    const bind = ids.map(v => v.bind);
    if (back && bind[0].z + bind[1].z + bind[2].z >= 0) continue;
    const p = ids.map(v => v.posed);
    if (!back) for (const v of ids) v.links.push(...ids);
    faces.push({
      p,
      bind,
      ids,
      tri: new Triangle(...p),
      edges: p.map((v, k) => new Line3(v, p[(k + 1) % 3])),
    });
  }
  if (!back) {
    // Finger roots can be weighted entirely to Hand. They belong to
    // separate connected surfaces with their own points of contact.
    const queue = [...vertices.values()].filter(v => v.digit);
    while (queue.length)
      for (const v of queue.pop().links)
        if (!v.digit) {
          v.digit = true;
          queue.push(v);
        }
    for (const f of faces) f.pad = f.ids.every(v => v.pad && !v.digit);
    for (const v of vertices.values()) v.links.length = 0;
  }
  if (!faces.length || (!back && !faces.some(f => f.pad))) throw Error('Missing audience surface: ' + region);
  return (cache[region] = { vertices, faces });
}

function deform(mesh, region, view) {
  const { vertices, faces } = surface(mesh, region);
  const matrix = new Matrix4().multiplyMatrices(view, mesh.matrixWorld);
  for (const [i, v] of vertices) mesh.getVertexPosition(i, v.posed).applyMatrix4(matrix);
  for (const face of faces) {
    const [a, b, c] = face.p;
    face.x0 = Math.min(a.x, b.x, c.x);
    face.x1 = Math.max(a.x, b.x, c.x);
    face.y0 = Math.min(a.y, b.y, c.y);
    face.y1 = Math.max(a.y, b.y, c.y);
    face.z0 = Math.min(a.z, b.z, c.z);
    face.z1 = Math.max(a.z, b.z, c.z);
  }
  return faces;
}

// On overlapping projected triangles the depth difference is linear.
// Its extreme values occur at vertices or crossings of projected edges.
// Include both, e.g. a raised seam across the *middle* of the palm.
function profile(hand, shirt, span) {
  span.lo = Infinity;
  span.hi = -Infinity;
  function add(x, y, z, d) {
    if (d < span.lo) {
      span.lo = d;
      span.low.set(x, y, z);
    }
    if (d > span.hi) {
      span.hi = d;
      span.high.set(x, y, z);
    }
  }
  function corners(points, [a, b, c], sign) {
    const ux = b.x - a.x,
      uy = b.y - a.y,
      vx = c.x - a.x,
      vy = c.y - a.y;
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-15) return;
    for (const p of points) {
      const dx = p.x - a.x,
        dy = p.y - a.y;
      const u = (dx * vy - dy * vx) / det,
        v = (ux * dy - uy * dx) / det;
      if (u < -1e-10 || v < -1e-10 || u + v > 1 + 1e-10) continue;
      const z = a.z + u * (b.z - a.z) + v * (c.z - a.z);
      add(p.x, p.y, sign > 0 ? z : p.z, sign * (p.z - z));
    }
  }
  corners(hand.p, shirt.p, 1);
  corners(shirt.p, hand.p, -1);
  for (const { start: a, end: b } of hand.edges) {
    const ux = b.x - a.x,
      uy = b.y - a.y;
    for (const { start: c, end: d } of shirt.edges) {
      const vx = d.x - c.x,
        vy = d.y - c.y;
      const det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-15) continue;
      const dx = c.x - a.x,
        dy = c.y - a.y;
      const u = (dx * vy - dy * vx) / det,
        v = (dx * uy - dy * ux) / det;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const z = c.z + v * (d.z - c.z);
      add(a.x + u * ux, a.y + u * uy, z, a.z + u * (b.z - a.z) - z);
    }
  }
}

function measure(faces, back, world) {
  const point = new Vector3(),
    bind = new Vector3(),
    p = new Vector3(),
    q = new Vector3();
  // Any single pad vertex gives an upper bound for both minima. Discard
  // distant faces, retaining every potential depth overlap regardless of
  // distance (a hand can be completely embedded in a shirt).
  const seed = faces.find(f => f.pad).p[0];
  let boundSq = Infinity,
    x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (const h of faces) {
    x0 = Math.min(x0, h.x0);
    y0 = Math.min(y0, h.y0);
    z0 = Math.min(z0, h.z0);
    x1 = Math.max(x1, h.x1);
    y1 = Math.max(y1, h.y1);
    z1 = Math.max(z1, h.z1);
  }
  for (const s of back) boundSq = Math.min(boundSq, seed.distanceToSquared(s.tri.closestPointToPoint(seed, p)));
  const r = Math.sqrt(Math.max(boundSq, patchRadiusSq));
  const candidates = back.filter(
    s =>
      s.x1 >= x0 - r &&
      s.x0 <= x1 + r &&
      s.y1 >= y0 - r &&
      s.y0 <= y1 + r &&
      s.z0 <= z1 + r &&
      (s.z1 >= z0 - r || (s.x1 >= x0 && s.x0 <= x1 && s.y1 >= y0 && s.y0 <= y1)),
  );
  const patch = new Set();
  const span = { low: new Vector3(), high: new Vector3() };
  let nearest = Infinity,
    padNearest = Infinity,
    penetration = 0,
    padPenetration = 0;
  function record(h, s, d2, hit) {
    nearest = Math.min(nearest, d2);
    if (!h.pad || d2 >= padNearest) return;
    padNearest = d2;
    point.copy(hit);
    s.tri.getInterpolation(hit, ...s.bind, bind);
  }
  for (const h of faces)
    for (const s of candidates) {
      const dx = Math.max(0, h.x0 - s.x1, s.x0 - h.x1),
        dy = Math.max(0, h.y0 - s.y1, s.y0 - h.y1);
      const dz = Math.max(0, h.z0 - s.z1, s.z0 - h.z1);
      if (!dx && !dy && h.z1 >= s.z0) {
        profile(h, s, span);
        penetration = Math.max(penetration, span.hi);
        if (h.pad) padPenetration = Math.max(padPenetration, span.hi);
        if (span.hi >= 0 && span.lo <= 0) {
          const t = span.hi === span.lo ? 0 : span.hi / (span.hi - span.lo);
          record(h, s, 0, p.lerpVectors(span.high, span.low, t));
        }
      }
      // After testing for intersections, the closest features are either
      // a vertex and a triangle, or a pair of edges (including skew edges).
      const limit = h.pad ? Math.max(padNearest, patchRadiusSq) : nearest;
      if (dx * dx + dy * dy + dz * dz > limit) continue;
      for (const v of h.p) {
        const d2 = v.distanceToSquared(s.tri.closestPointToPoint(v, p));
        record(h, s, d2, p);
        if (h.pad && d2 <= patchRadiusSq) patch.add(v);
      }
      for (const v of s.p) record(h, s, v.distanceToSquared(h.tri.closestPointToPoint(v, p)), v);
      for (const a of h.edges) for (const b of s.edges) record(h, s, a.distanceSqToLine3(b, p, q), q);
    }
  if (!Number.isFinite(padNearest + nearest + penetration)) throw Error('Invalid skinned geometry');
  return {
    gap: Math.sqrt(nearest),
    penetration,
    padGap: Math.sqrt(padNearest),
    padPenetration,
    point: point.applyMatrix4(world).toArray(),
    bind: bind.toArray(),
    patch: patch.size,
  };
}

// A closest-point gap can stay zero while a palm slides across a shirt.
// Fix two material points at loading. Re-skin exactly those triangle
// coordinates in every later pose, even if the closest faces change.
function pin(mesh, region, anchor) {
  const p = new Vector3();
  let best = Infinity,
    indices,
    weights;
  for (const face of deform(mesh, region, new Matrix4())) {
    if (region !== 'back' && !face.pad) continue;
    face.tri.closestPointToPoint(anchor, p);
    const distance = anchor.distanceToSquared(p);
    if (distance >= best) continue;
    const bary = face.tri.getBarycoord(p, new Vector3());
    if (!bary) continue;
    best = distance;
    indices = face.ids.map(v => v.index);
    weights = bary.toArray();
  }
  if (!weights) throw Error('Missing contact patch: ' + region);
  const point = new Vector3();
  return () => {
    point.setScalar(0);
    for (let i = 0; i < 3; i++) point.addScaledVector(mesh.getVertexPosition(indices[i], p), weights[i]);
    return point.applyMatrix4(mesh.matrixWorld);
  };
}

export function trackPalm(catcherMesh, visitorMesh, side, point) {
  const anchor = new Vector3().fromArray(point);
  const palm = pin(catcherMesh, side === 'left' ? 'Left' : 'Right', anchor);
  const shirt = pin(visitorMesh, 'back', anchor);
  return () => palm().distanceTo(shirt());
}

// Pass two posed skins with up-to-date world matrices. Both measures are
// in metres. Gap is Euclidean. Penetration measures depth behind the visible
// back along UpperChest +Z, deliberately conservative on a fold or hood.
// point and bind identify the nearest shirt location to the metacarpal pad.
export function auditPalms(catcherMesh, visitorMesh) {
  const chest = visitorMesh.skeleton.bones.find(b => b.name.endsWith('UpperChest'));
  if (!chest) throw Error('Missing audience UpperChest');
  const world = new Matrix4().extractRotation(chest.matrixWorld).copyPosition(chest.matrixWorld);
  const view = world.clone().invert();
  const back = deform(visitorMesh, 'back', view);
  return {
    left: measure(deform(catcherMesh, 'Left', view), back, world),
    right: measure(deform(catcherMesh, 'Right', view), back, world),
  };
}
