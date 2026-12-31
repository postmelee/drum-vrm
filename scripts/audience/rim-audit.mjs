import { Quaternion, Vector3 } from 'three';
import { coverRisk } from './rim-clearance.mjs';
import { loadFloor } from './load-floor.mjs';
import { outfit } from './live-assets.mjs';
import { applyPose } from './rig.mjs';
import { auditPalms, trackPalm } from './palm-audit.mjs';
import { listeners } from '../../src/band/crowd/people.ts';
import { pathReader, pitShape } from '../../src/band/crowd/flow.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';

const people = listeners();
const { cues, paths, duration } = loadFloor(process.argv[2] ?? 'take');
const path = pathReader(paths, people.length),
  acts = choreograph(people, cues, paths);
const events = cues.catches ?? [],
  links = events.flatMap(h => h.relays);
const byStyle = new Map();
const fps = 120,
  up = new Vector3(0, 1, 0);
const report = {
  fps,
  duration,
  catches: events.length,
  balanceOnly: cues.yields?.length ?? 0,
  guards: new Set(events.map(h => h.guard)).size,
  visitors: new Set(events.map(h => h.visitor)).size,
  transfers: links.length,
  coverage: {
    gestures: cues.cover?.flat().length ?? 0,
    before: coverRisk(people, { ...cues, cover: undefined }, paths),
    after: coverRisk(people, cues, paths),
  },
  atLeastTwo: events.filter(e => e.relays.some(r => r.depth >= 2)).length,
  atLeastThree: events.filter(e => e.relays.some(r => r.depth >= 3)).length,
  handsBehind: links.filter(h => h.support?.pads).length,
  rows: {},
  measures: {},
  events: [],
};
function rigFor(id, other) {
  const style = people[id].style,
    key = 2 * style + Number(other);
  if (!byStyle.has(key)) byStyle.set(key, outfit(style));
  return byStyle.get(key);
}
function poseAt(rig, id, t) {
  const { mark, pose } = acts[id](t);
  rig.root.position.setScalar(0);
  rig.root.scale.setScalar(1);
  rig.root.quaternion.identity();
  applyPose(rig, pose);
  rig.root.rotation.y = mark.yaw;
  rig.root.position.set(mark.x, 0, mark.z);
  rig.root.scale.setScalar(people[id].scale);
  rig.root.updateMatrixWorld(true);
  return pose;
}
function measure(label, v, h, t, ceiling) {
  if (!Number.isFinite(v)) throw Error(label + ' at ' + t);
  const m = (report.measures[label] ??= { samples: 0, worst: -Infinity, ceiling, failures: 0 });
  m.samples++;
  if (v > m.worst) Object.assign(m, { worst: v, t, guard: h.guard, visitor: h.visitor });
  if (v > ceiling) m.failures++;
}
function inspect(h) {
  const { guard, visitor, start, end } = h;
  const g = rigFor(guard, false),
    v = rigFor(visitor, true);
  const one = h.side != null;
  const sides = one ? [h.side] : [0, 1],
    prefix = one ? 'rear' : 'rim';
  const lo = Math.max(0, start - 0.31),
    hi = Math.min(duration, end + 0.31);
  const times = new Set([start, h.time, end]);
  for (let k = Math.ceil(lo * fps); k < hi * fps; k++) times.add(k / fps);
  const tracks = [],
    last = {},
    bends = [[], []];
  for (const t of [...times].sort((a, b) => a - b)) {
    const pose = poseAt(g, guard, t);
    poseAt(v, visitor, t);
    const palms = auditPalms(g.mesh, v.mesh);
    for (const side of sides) {
      const s = side ? 'Right' : 'Left';
      const p = side ? palms.right : palms.left;
      const arm = g.bones[s + 'UpperArm'],
        forearm = g.bones[s + 'LowerArm'],
        wrist = g.bones[s + 'Hand'];
      for (const b of [arm, forearm, wrist]) {
        if (last[b.name]) measure(prefix + 'JointStepRadians', b.quaternion.angleTo(last[b.name]), h, t, 0.45);
        last[b.name] = b.quaternion.clone();
      }
      if (t < start || t > end) {
        measure(prefix + 'TransitionDepth', p.penetration, h, t, 0.001);
        continue;
      }
      if (pose.palms?.[side]?.weight !== 1) throw Error('Unloaded palm at ' + t);
      tracks[side] ??= trackPalm(g.mesh, v.mesh, side ? 'right' : 'left', p.point);
      measure(prefix + 'MaterialSeparation', tracks[side](), h, t, 0.001);
      measure(prefix + 'Gap', p.padGap, h, t, 0.001);
      measure(prefix + 'Depth', p.penetration, h, t, 0.001);
      measure(prefix + 'BackHeightError', Math.abs(p.bind[1] - 1.386), h, t, 0.073);
      measure(
        prefix + 'WristBendDegrees',
        (Math.acos(new Vector3(1, 0, 0).applyQuaternion(wrist.quaternion).x) * 180) / Math.PI,
        h,
        t,
        85,
      );
      const expected = pose.palms[side].target
        .clone()
        .multiplyScalar(people[guard].scale)
        .applyAxisAngle(up, g.root.rotation.y)
        .add(g.root.position);
      measure(
        prefix + 'EndEffectorError',
        wrist.getWorldPosition(new Vector3()).distanceTo(expected),
        h,
        t,
        0.0001,
      );
      bends[side].push((new Quaternion().angleTo(forearm.quaternion) * 180) / Math.PI);
    }
  }
  return sides.map(i => Math.max(...bends[i]) - Math.max(bends[i][0], bends[i].at(-1)));
}

for (const e of events) {
  const { start, time, end, guard, visitor, nx, nz } = e;
  if (!(start < time && time < end && end <= duration && e.impulse > 0))
    throw Error('Invalid contact times or load');
  const rows = new Map([[guard, { depth: 0, time: start, available: e.impulse }]]);
  const step = inspect(e);
  const { cx, cz } = pitShape(start);
  const p = path(visitor, time);
  const r = Math.hypot(p.x - cx, p.z - cz);
  let inward = -Infinity,
    radial = -Infinity;
  for (let j = 0; j <= 39; j++) {
    const b = path(visitor, end + j / 60);
    inward = Math.max(inward, (p.x - b.x) * nx + (p.z - b.z) * nz);
    radial = Math.max(radial, r - Math.hypot(b.x - cx, b.z - cz));
  }
  measure('outwardOnly', inward <= 0 ? 1 : 0, e, time, 0);
  for (const r of e.relays) {
    const parent = rows.get(r.from);
    if (
      !parent ||
      r.depth !== parent.depth + 1 ||
      rows.has(r.to) ||
      r.time <= parent.time ||
      r.time < r.hit ||
      r.hit < start ||
      !(r.impulse > 0) ||
      parent.available + 1e-5 < r.impulse
    )
      throw Error('Broken transfer at ' + r.time);
    parent.available -= r.impulse;
    rows.set(r.to, { depth: r.depth, time: r.time, available: r.impulse * 0.86 });
    const row = (report.rows[r.depth] ??= { count: 0, minDelay: Infinity, maxDelay: 0, hands: 0 });
    row.count++;
    row.minDelay = Math.min(row.minDelay, r.time - start);
    row.maxDelay = Math.max(row.maxDelay, r.time - start);
    const a = path(r.from, r.hit),
      b = path(r.to, r.hit);
    const radius = id => Math.max(0.251, 0.282 * people[id].scale);
    measure(
      'interpolatedGapAtTransfer',
      Math.hypot(a.x - b.x, a.z - b.z) - radius(r.from) - radius(r.to),
      e,
      r.hit,
      0.08,
    );
    if (r.support?.pads) {
      row.hands++;
      inspect(r.support);
    }
  }
  report.events.push({
    start,
    time,
    end,
    guard,
    visitor,
    step,
    inward,
    radial,
    impulse: e.impulse,
    relays: e.relays.map(({ depth, from, to, hit, time, impulse, support }) => ({
      depth,
      from,
      to,
      hit,
      time,
      impulse,
      hand: support?.pads ? support.side : null,
    })),
  });
}
console.log(JSON.stringify(report, null, 2));
if (Object.values(report.measures).some(m => m.failures)) process.exitCode = 1;
