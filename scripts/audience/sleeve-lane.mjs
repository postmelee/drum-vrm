import { clearance } from './cloth-envelope.mjs';
import { easeElbow } from './sleeve-arc.mjs';

// When an upper sleeve is pinned between the wearer's ribs and a
// bystander's opening elbow, keep that elbow folded a little longer.
// Only alter an existing fold. Never take over a reaching or loaded arm.
function blockingArm({ h, p, trial, shell, cues }, side, frames) {
  let nearest;
  for (const { dt, t, obs } of frames) {
    if (dt <= 0.08 || dt > 0.75) continue;
    const m = shell(p, trial(t));
    const self = clearance(m, side, m, 0, false, true);
    if (!self || self.gap > -0.003) continue;
    for (const b of obs) {
      const hit = clearance(m, side, b, 0.012);
      if (!hit || hit.side < 0 || hit.gap >= (nearest?.gap ?? Infinity)) continue;
      const rows = cues.cover?.[2 * b.id + hit.side];
      const index = rows?.findIndex(x => x.end > t - 0.35 && x.end < t + 0.05);
      if (index == null || index < 0) continue;
      const end = h.end + Math.ceil((dt + 0.1) * 30) / 30;
      if ((rows[index + 1]?.start ?? Infinity) - end < 0.66) continue;
      const cover = rows[index];
      if (!cover.angles) continue;
      if (cues.withdrawals[b.id].some(a => a.release > cover.start - 1.63 && a.release < end + 1.27)) continue;
      nearest = { ...hit, cover, end };
    }
  }
  return nearest;
}

function holdFold({ people, acts, locate, shell }, { other, side, cover, end }) {
  const p = people[other];
  const before = { ...cover };
  const restore = () => Object.assign(cover, before);
  // Turning this elbow in may pinch a different sleeve. Include the
  // entire blend in and out of cover, and both sides of the corridor.
  const poses = [];
  for (let t = cover.start - 0.304; t < end + 0.35; t += 1 / 60) {
    const a = acts[other](t);
    if (a.solo || a.pose.support || a.pose.palms?.[side] || a.pose.push?.side === side) return;
    const pt = locate(other, t),
      obs = [];
    for (const q of people)
      if (p !== q) {
        const m = locate(q.id, t);
        if ((m.x - pt.x) ** 2 + (m.z - pt.z) ** 2 < 1.44 ** 2) obs.push(shell(q, acts[q.id](t)));
      }
    poses.push({ t, obs });
  }
  const clear = ({ t, obs }) => {
    const a = shell(p, acts[other](t));
    return !clearance(a, side, a, 0.0015, false, true) && !obs.some(b => clearance(a, side, b, 0.0015));
  };
  cover.end = end;
  for (const [reach, open] of [
    [0, 0],
    [0, 2],
    [4, 0],
    [7, 1],
    [7, 6],
    [-4, 2],
  ]) {
    cover.angles = before.angles.slice();
    cover.angles[0] += reach;
    cover.angles[1] += open;
    if (poses.every(clear)) return restore;
  }
  restore();
}

// Add resolution only after both arms have settled. Preserve the curve
// at subdivision and follow the moving obstacles at the new sample times.
export function narrowPass(context, side, frames, overlap, before) {
  if (before <= 0.0002) return;
  const { frame, h, r, shell, people, acts } = context;
  const dense = frames.slice();
  for (let i = 0; i < 39; i++) dense.push(frame((i + 0.5) / 60));
  for (let i = 0; i < 21; i++) dense.push(frame(((i + 0.5) * (h.start - h.end)) / 21));
  const rows = dense.concat(overlap);
  const hit = blockingArm(context, side, dense);
  const restore = hit && holdFold(context, hit);
  if (restore) {
    const bow = r.arms[side].bow;
    const updated = rows.map(f => ({
      ...f,
      obs: f.obs.map(o => (o.id === hit.other ? shell(people[o.id], acts[o.id](f.t)) : o)),
    }));
    if (easeElbow(context, side, updated, true) < before * 0.3) return;
    r.arms[side].bow = bow;
    restore();
  }
  easeElbow(context, side, rows, true);
}
