import { Vector3 } from 'three';
import { applyPose } from './rig.mjs';
import { clearance } from './cloth-envelope.mjs';
import { arcPose, elbowBasis, splitElbowArc } from '../../src/band/crowd/withdrawal.ts';

// Isolate only the channels a single arm trial writes. Nearby poses
// are cached and must remain unchanged across all small perturbations.
export function isolate(a, side) {
  const x = a.pose;
  const arms = x.arms.slice();
  arms[side] = arms[side].slice();
  const shoulders = x.shoulders?.slice() ?? [];
  if (shoulders[side]) shoulders[side] = shoulders[side].slice();
  return { mark: a.mark, pose: { ...x, arms, shoulders, push: x.push ? { ...x.push } : undefined } };
}

// Limits on the *change* at each control point. First adjust angles
// in degrees, then the returning wrist in shoulder space (metres),
// and finally yaw, roll and lean (degrees) on the released torso.
const sides = ['Left', 'Right'];
const returnSpan = [16, 18, 18, 14, 19, 16, 15, 37, 0.095, 0.075, 0.083, 13, 9, 10];
// Only a narrow passage needs this extra motion. Sample the posed
// sleeves and the actual wrist limits after each proposed correction.
export function easeElbow({ h, p, r, shell, rig, trial, reaches, cues }, side, frames, fine = false) {
  const span = returnSpan;
  const axis = new Vector3();
  const v = r.arms[side],
    pad = h.pads[side],
    start = h.start - h.end;
  const rows = frames.filter(f => f.dt > -0.6 && f.dt < 1.2 && !trial(f.t).solo && !trial(f.t).pose.support);
  if (fine) v.bow = splitElbowArc(v.bow ?? Array.from({ length: 9 }, () => span.map(() => 0)));
  const length = v.bow?.length ?? 9;
  const zeros = () => Array.from({ length }, () => span.map(() => 0));
  // First the upper sleeve, then the cuff and surrounding people.
  // Also keep a loaded palm inside the original reach and bend limits.
  let neighbours = false;
  const gaps = (f, step) => {
    const a = trial(f.t);
    if (step) arcPose(a.pose, side, step, f.t - r.turnAt);
    const m = shell(p, a);
    const use = f.dt >= start && f.dt <= 1;
    const g = (b, braced = false, deep = false) => clearance(m, side, b, 0.03, braced, deep)?.gap ?? 0.03;
    const d = use ? [g(m, false, true), g(m)] : [0.03, 0.03];
    for (const other of f.obs) d.push(g(other, pad && f.dt <= 0.036 && other.id === h.visitor ? 'wrist' : false));
    // After clearing the sleeve, keep that clearance and try to open
    // a gap to the nearest neighbour too. A protected starting gap can
    // itself be negative after reseating a palm. Allow for a small
    // overlap of the convex shells before spending another iteration.
    if (neighbours)
      d.unshift(use && f.dt > 0.036 ? Math.min(0.03, ...d.slice(2)) + (fine ? -0.0005 : 0.001) : 0.03);
    // Turning the torso moves the opposite arm too. Protect the other
    // person's approach until their own recovery has finished.
    if (f.t > r.turnAt && f.dt <= 1.14) {
      d.push(clearance(m, 1 - side, m, 0.03, false, true)?.gap ?? 0.03);
      for (const b of f.obs) {
        d.push(clearance(m, 1 - side, b, 0.03)?.gap ?? 0.03);
        if (cues.withdrawals[b.id].some(a => f.t >= a.release - 0.3 && f.t <= a.release + 1)) {
          for (const s of [0, 1]) d.push(clearance(b, s, m, 0.03)?.gap ?? 0.03);
        }
      }
    }
    if (pad && f.dt <= 0.001 && use) {
      applyPose(rig, a.pose);
      const hand = rig.bones[sides[side] + 'Hand'];
      const wrist = (axis.set(1, 0, 0).applyQuaternion(hand.quaternion).x - 0.12) * 0.07;
      const len = rig.bones[sides[side] + 'UpperArm'].getWorldPosition(axis).distanceTo(a.pose.palms[side].target);
      const reach = rig.bones[sides[side] + 'LowerArm'].position.length() + hand.position.length() - 0.004;
      d.push(wrist, reach - len, len - 0.136);
    }
    return d;
  };
  const limits = new Map();
  const score = (first = false) => {
    let peak = 0,
      sum = 0;
    for (const f of rows) {
      const d = (f.d = gaps(f));
      if (first)
        limits.set(
          f,
          d.map(x => Math.min(fine ? 0.00062 : 0.0014, x)),
        );
      const guard = limits.get(f);
      for (let j = 0; j < d.length; j++) {
        const z = j === 0 ? Math.max(0, 0.002 - d[0]) : Math.max(0, guard[j] - d[j]) * 15;
        peak = Math.max(peak, z);
        sum += z * z;
      }
    }
    return 5 * peak * peak + sum;
  };
  function adjust() {
    const before = v.bow;
    let best = score(true);
    if (best < 0.000009) return best;
    const initial = best;
    const basis = new Map(rows.map(f => [f, Array.from({ length }, (_, i) => elbowBasis(f.dt, i, length))]));
    v.bow = before ?? zeros();
    for (let count = 0; count < 16 && best > 0.000002; count++) {
      const saved = v.bow;
      const planes = linearize(rows, gaps, limits, basis);
      const step = project(planes, saved, zeros);
      let better;
      const base = best;
      for (const scale of [1, 0.65, 0.36, 0.18, 0.09, 0.045]) {
        v.bow = saved.map((knot, n) => knot.map((deg, i) => deg + span[i] * scale * step[n][i]));
        const cost = score();
        if (best > cost && (!pad || reaches(side))) {
          best = cost;
          better = v.bow;
          if (best < base * 0.25) break;
        }
      }
      v.bow = better ?? saved;
      if (!better || best > base * 0.9997) break;
      score();
    }
    if (best === initial) v.bow = before;
    return best;
  }
  const pinch = adjust();
  neighbours = true;
  return Math.max(pinch, adjust());
}

// Approximate the change in each nearby gap with symmetric joint
// perturbations, then carry its gradient to the active spline knots.
export function linearize(rows, gaps, limits, limitsByFrame, span = returnSpan) {
  const planes = [];
  for (const f of rows) {
    const d = f.d;
    if (Math.min(...d) > 0.009) continue;
    const basis = limitsByFrame.get(f);
    const grad = d.map(() => []);
    for (let i = 0; i < span.length; i++) {
      const step = span.map((x, j) => (i === j ? x * 0.014 : 0));
      const a = gaps(f, step),
        b = gaps(
          f,
          step.map(v => -v),
        );
      for (let j = 0; j < d.length; j++) grad[j].push((a[j] - b[j]) / 0.028);
    }
    for (let j = 0; j < d.length; j++)
      if (d[j] < 0.009) {
        const normal = grad[j];
        const size = basis.reduce((s, x) => s + x * x, 0) * normal.reduce((s, x) => s + x * x, 0);
        if (size < 1e-9) continue;
        const bias = (j === 0 ? 0.003 : Math.min(limits.get(f)[j] + 0.001, 0.0028)) - d[j];
        planes.push({ basis, normal, size, bias, hard: !!j });
      }
  }
  return planes;
}

// Project the candidate onto the local separation planes. Repeat with
// decreasing upper-sleeve weight so cuff and wrist clearance take priority.
export function project(planes, saved, zeros, span = returnSpan) {
  planes.sort((a, b) => Number(a.hard) - Number(b.hard));
  const step = zeros();
  const bound = 0.39;
  for (let sweep = 0; sweep < 22; sweep++) {
    for (const { basis, normal, size, bias, hard } of planes) {
      let loss = bias;
      for (let l = 0; l < step.length; l++)
        if (basis[l]) for (let i = 0; i < span.length; i++) loss -= basis[l] * normal[i] * step[l][i];
      if (loss <= 0) continue;
      const k = ((hard ? 0.95 : sweep < 14 ? 0.68 : sweep < 18 ? 0.22 : 0.035) * loss) / size;
      for (let l = 0; l < step.length; l++)
        if (basis[l])
          for (let i = 0; i < span.length; i++) {
            const lo = Math.max(-bound, -1 - saved[l][i] / span[i]),
              hi = Math.min(bound, 1 - saved[l][i] / span[i]);
            step[l][i] = Math.max(lo, Math.min(hi, step[l][i] + basis[l] * normal[i] * k));
          }
    }
  }
  return step;
}
