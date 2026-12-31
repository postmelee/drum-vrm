import { clearance } from './cloth-envelope.mjs';
import { reachSeconds } from '../../src/band/crowd/withdrawal.ts';

// Last resort for a sleeve pinned from both sides. Look up the actual
// blocking elbow in the dense part of the hand path. Only a bystander
// who was already making room may change to an overhead gesture.
function obstruction({ people, acts, locate, shell, cues }, { p, h }, side) {
  let worst;
  for (let i = -36; i <= 66; i++) {
    const t = (i < 0 ? h.start : h.end) + i / 120,
      pt = locate(p.id, t);
    const a = shell(p, acts[p.id](t));
    for (const q of people) {
      if (q === p || q.id === h.visitor) continue;
      const z = locate(q.id, t);
      if ((z.x - pt.x) ** 2 + (z.z - pt.z) ** 2 > 1.44 ** 2) continue;
      const hit = clearance(a, side, shell(q, acts[q.id](t)), worst?.gap ?? 0.004);
      if (!hit || hit.side < 0) continue;
      const rows = cues.cover?.[2 * q.id + hit.side];
      const index = rows?.findIndex(v => v.start - 0.304 < t && t < v.end + 0.35);
      if (index == null || index < 0 || rows[index].bend) continue;
      worst = { ...hit, rows, index };
    }
  }
  return worst;
}

// Fold the forearm above the shoulder as pressure arrives. The palm
// follows a shorter inside path during the descent. These spline controls
// describe relative angles, including the shoulder, in arcPose order.
const bend = [
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0],
  [-4, -3, 7, 5, 4, 3, -1],
  [10, 3, -14, -1, 0, 4, 4],
  [1, 2, 6, -8, 5, 0, 1],
  [-8, -2, 13, 3, -3, 1, -4],
  [-11, 30, 38, -12, -25, -3, 3],
  [-11, 30, 38, -12, -25, -3, 3],
];
export function offerLift(ctx, task, hand) {
  const pinch = obstruction(ctx, task, hand);
  if (!pinch) return;
  const { rows, index, other, side } = pinch;
  const { h } = task;
  const { people, locate, shell, cues, acts } = ctx;
  const cover = rows[index];
  const start = Math.min(h.start - 0.41, cover.start);
  const end = Math.max(h.end + 0.95, cover.end);
  if (
    end - start > 2.3 ||
    (rows[index - 1]?.end ?? -Infinity) + 0.654 > start ||
    (rows[index + 1]?.start ?? Infinity) - 0.654 < end
  )
    return;
  if (cues.withdrawals[other].some(a => a.release > start - 1.65 && a.release < end + 1.65)) return;
  const observer = people[other];
  const stage = [];
  for (let t = start - 0.304; t < end + 0.35; t += 1 / 120) {
    const original = acts[other](t);
    if (original.solo || original.pose.support || original.pose.palms?.[side] || original.pose.push?.side === side)
      return;
    const pt = locate(other, t),
      obs = [];
    for (const q of people)
      if (q !== observer) {
        const z = locate(q.id, t);
        if ((pt.x - z.x) ** 2 + (pt.z - z.z) ** 2 < 1.44 ** 2) obs.push(shell(q, acts[q.id](t)));
      }
    const measure = a => {
      const m = shell(observer, a);
      const gap = b => clearance(m, side, b, 0.01, false, true)?.gap ?? 0.01;
      return [gap(m), ...obs.map(gap)];
    };
    const active = t >= h.start - reachSeconds && t <= h.end + 0.975;
    const prior = measure(original);
    stage.push({ t, active, prior, measure, parts: [other, ...obs.map(b => b.id)] });
  }
  const saved = { ...cover };
  for (const angles of [
    [128, 0, 82, 10, 0, -2],
    [136, 9, 58, 0, -4, 2],
    [134, -8, 96, -16, -7, 4],
  ]) {
    Object.assign(cover, { angles, start, end, bend });
    let okay = true;
    const recovered = new Map();
    for (const { t, active, prior, measure, parts } of stage) {
      const distances = measure(acts[other](t));
      for (const [i, d] of distances.entries()) {
        // Keep the whole raised arm clear while the hands are busy.
        // In either fade reject a new overlap, including on the far side.
        if (active ? d < 0.0015 : d < 0 && prior[i] >= 0) {
          okay = false;
          break;
        }
        const amount = Math.min(0, prior[i] - 0.002) ** 2 - Math.min(0, d - 0.002) ** 2;
        recovered.set(parts[i], (recovered.get(parts[i]) ?? 0) + amount);
      }
      if (!okay) break;
    }
    // A negative separating-plane estimate can be a pre-existing
    // touch. Each affected person's integrated penalty must also fall
    // or remain unchanged. Preserve the earlier gesture otherwise.
    if (okay && [...recovered.values()].every(x => x >= 0)) return true;
  }
  delete cover.bend;
  Object.assign(cover, saved);
}
