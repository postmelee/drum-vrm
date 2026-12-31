import { Matrix4, Quaternion, Vector3 } from 'three';

import { prepareRear } from './rear-support.mjs';

// Build a height field along chest +Z, including raised ink and the hood.
// Coordinates here are the actual garment bind vertices, in metres.
function back({ geometry: g }) {
  const pos = g.attributes.position;
  const v = Array.from({ length: pos.count }, (_, i) => new Vector3().fromBufferAttribute(pos, i));
  const faces = [];
  for (let i = 0; i < g.index.count; i += 3) {
    const a = v[g.index.getX(i)],
      b = v[g.index.getX(i + 1)],
      c = v[g.index.getX(i + 2)];
    if ([a, b, c].some(p => Math.abs(p.x) > 0.32 || p.z > 0 || p.y < 1.17 || p.y > 1.56)) continue;
    const ux = b.x - a.x,
      uy = b.y - a.y,
      vx = c.x - a.x,
      vy = c.y - a.y;
    const area = ux * vy - uy * vx;
    if (Math.abs(area) < 1e-10) continue;
    faces.push({
      a,
      ux,
      uy,
      vx,
      vy,
      area,
      uz: b.z - a.z,
      vz: c.z - a.z,
      x0: Math.min(a.x, b.x, c.x),
      x1: Math.max(a.x, b.x, c.x),
      y0: Math.min(a.y, b.y, c.y),
      y1: Math.max(a.y, b.y, c.y),
    });
  }
  const at = (x, y) => {
    let z = Infinity;
    for (const f of faces) {
      if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1) continue;
      const u = ((x - f.a.x) * f.vy - (y - f.a.y) * f.vx) / f.area;
      const v = ((y - f.a.y) * f.ux - (x - f.a.x) * f.uy) / f.area;
      if (u >= 0 && v >= 0 && u + v <= 1) z = Math.min(z, f.a.z + u * f.uz + v * f.vz);
    }
    return z;
  };
  return { at, faces };
}

// Clip the hand triangles to the barycentric half planes of each garment
// triangle. Where two projections overlap, the available translation
// along +Z is linear, so we only need the vertices of the clipped polygon.
function allowance(f, points) {
  let poly = points.map(p => {
    const u = ((p.x - f.a.x) * f.vy - (p.y - f.a.y) * f.vx) / f.area;
    const v = ((p.y - f.a.y) * f.ux - (p.x - f.a.x) * f.uy) / f.area;
    return [u, v, 1 - u - v, f.a.z + u * f.uz + v * f.vz - p.z];
  });
  for (let j = 0; j < 3; j++) {
    if (!poly.length) return Infinity;
    let prev = poly.at(-1);
    const clipped = [];
    for (const cur of poly) {
      if (prev[j] < 0 !== cur[j] < 0) {
        const t = prev[j] / (prev[j] - cur[j]);
        clipped.push(cur.map((v, i) => prev[i] + t * (v - prev[i])));
      }
      if (cur[j] >= 0) clipped.push(cur);
      prev = cur;
    }
    poly = clipped;
  }
  let d = Infinity;
  for (const p of poly) d = Math.min(d, p[3]);
  return d;
}
function support(surface, triangles) {
  let d = Infinity,
    pad = Infinity;
  for (const { points, load } of triangles) {
    const p = points.map(v => v.placed);
    const [a, b, c] = p;
    const xmin = Math.min(a.x, b.x, c.x),
      xmax = Math.max(a.x, b.x, c.x),
      ymin = Math.min(a.y, b.y, c.y),
      ymax = Math.max(a.y, b.y, c.y);
    for (const f of surface) {
      if (xmax < f.x0 || xmin > f.x1 || ymax < f.y0 || ymin > f.y1) continue;
      const next = allowance(f, p);
      d = Math.min(d, next);
      if (load) pad = Math.min(pad, next);
    }
  }
  return { d, pad };
}

const rad = Math.PI / 180;
function place(sign, hand, surface, scale, x, y, cant) {
  const pad = [],
    byIndex = new Map(),
    triangles = [];
  const pos = hand.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const p = new Vector3().fromBufferAttribute(pos, i);
    if (p.x * sign < 0.755 || p.y > 1.445) continue;
    // Keep every rigid open-hand triangle, including the web of the
    // thumb. The blended forearm seam follows a separate rotation.
    const { skinIndex, skinWeight } = hand.geometry.attributes;
    const joints = [];
    for (let k = 0; k < 4; k++)
      if (skinWeight.getComponent(i, k) > 0) joints.push(hand.skeleton.bones[skinIndex.getComponent(i, k)].name);
    if (joints.some(j => j.endsWith('LowerArm'))) continue;
    const local = p.sub(new Vector3(sign * 0.755, 1.43, 0));
    const palm = joints.every(j => j.endsWith('Hand')) && local.y <= 0.000001;
    const entry = {
      palm,
      load: palm && local.y < -0.019,
      placed: new Vector3(),
      local: local.multiplyScalar(scale),
    };
    pad.push(entry);
    byIndex.set(i, entry);
  }
  const index = hand.geometry.index;
  for (let i = 0; i < index.count; i += 3) {
    const points = [0, 1, 2].map(k => byIndex.get(index.getX(i + k)));
    if (points.every(Boolean)) triangles.push({ points, load: points.every(v => v.palm) });
  }
  const candidates = [];
  const axis = new Vector3(0, 1, 0),
    lateral = new Vector3(1, 0, 0),
    rot = new Vector3(0, 0, 1);
  const up = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3(0, sign, 0), new Vector3(0, 0, -1), new Vector3(-sign, 0, 0)),
  );
  let high = -Infinity,
    best;
  // Settle the open palm from behind. Fit a tangent with several loaded
  // metacarpal points instead of balancing on a fingertip or the thumb.
  for (let angle = 5; angle <= 41; angle += 4) {
    for (let tilt = -5; tilt <= 11; tilt += 4) {
      const q = new Quaternion()
        .setFromAxisAngle(axis, -sign * angle * rad)
        .multiply(new Quaternion().setFromAxisAngle(lateral, tilt * rad))
        .multiply(new Quaternion().setFromAxisAngle(rot, -sign * cant * rad))
        .multiply(up);
      const wrist = new Vector3(sign * x, y, 0).sub(
        new Vector3(sign * 0.06, -0.026, 0).multiplyScalar(scale).applyQuaternion(q),
      );
      let depth = Infinity;
      const contacts = [];
      for (const { local, load } of pad) {
        const p = local.clone().applyQuaternion(q).add(wrist);
        const h = surface.at(p.x, p.y) - p.z;
        depth = Math.min(depth, h);
        if (load) contacts.push(h);
      }
      if (!Number.isFinite(depth)) continue;
      const score =
        contacts.reduce((sum, h) => sum + Math.exp((depth - h) / 0.0035), 0) - 0.018 * Math.abs(tilt - 3);
      candidates.push({ q, wrist, score: score - 0.008 * Math.abs(angle - 19), contacts, tilt, angle });
    }
  }
  for (const candidate of candidates.sort((a, b) => b.score - a.score).slice(0, 13)) {
    const { q, wrist, contacts, tilt, angle } = candidate;
    for (const p of pad) p.placed.copy(p.local).applyQuaternion(q).add(wrist);
    const { d, pad: touch } = support(surface.faces, triangles);
    const score =
      contacts.reduce((sum, h) => sum + Math.exp((d - h) / 0.0035), 0) -
      0.04 * Math.abs(tilt - 3) -
      0.019 * Math.abs(angle - 19) -
      1450 * (touch - d);
    if (score > high) {
      high = score;
      wrist.z += d + 0.00015;
      wrist.y -= 1.355;
      best = { wrist: wrist.toArray(), rotation: q.toArray() };
    }
  }
  if (!best) throw Error('No upper-back surface for both palms');
  return best;
}

export function fitCatches(people, cues, outfit, paths) {
  const mesh = new Map();
  const shape = i => {
    if (!mesh.has(i)) mesh.set(i, outfit(i).mesh);
    return mesh.get(i);
  };
  const surfaces = new Map();
  function seat(g, v, sign, rear = false) {
    if (!surfaces.has(v.style)) surfaces.set(v.style, back(shape(v.style)));
    return place(
      sign,
      shape(g.style),
      surfaces.get(v.style),
      g.scale / v.scale,
      0.091 + 0.004 * sign * g.roll,
      1.392 + 0.003 * sign * g.handed,
      rear ? -2 + 3 * sign * g.roll : 6 + 6 * g.mood + 3 * sign * g.roll,
    );
  }
  for (const e of cues.catches ?? []) {
    e.pads = [1, -1].map(sign => seat(people[e.guard], people[e.visitor], sign));
  }
  if (paths && cues.catches?.length) prepareRear(people, cues, paths, seat);
}
