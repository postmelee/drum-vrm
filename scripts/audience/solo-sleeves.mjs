import { ease } from '../../src/band/model.ts';
import { AnimationMixer, LoopOnce } from 'three';
import { bake } from './bake.mjs';
import { soloProbeTimes } from './sleeve-limits.mjs';
import { outfit } from './live-assets.mjs';
import { inspectBakedSleeves, inspectSleeves } from './sleeve-surface.mjs';

const unloaded = { guard: 0, pads: [false, false] };

// Check actual quaternion interpolation. Sampling the input curve at
// the same time would miss crossings that appear only after pose IK.
function firstBakedCrossing(move, style) {
  const clip = bake(move);
  const { root, mesh } = outfit(style);
  const inspect = inspectBakedSleeves([{ id: 0, style, scale: 1 }], new Map([[0, mesh]]));
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  for (const time of soloProbeTimes(clip)) {
    mixer.setTime(time);
    root.updateMatrixWorld(true);
    const [hit] = inspect(unloaded, time).hits;
    if (hit) return { hit, u: Math.min(1, time / move.seconds) };
  }
}

// A periodic cubic B-spline spreads a clearance adjustment over the
// approach and recovery, with matching velocity and acceleration at the edit.
function clearanceCurve(seconds, frames, plants, limit = 18) {
  const n = Math.max(4, Math.round(seconds / 0.058));
  const knots = new Float64Array(n);
  function value(u) {
    const x = n * u,
      k = Math.floor(x),
      t = x - k,
      s = 1 - t;
    const knot = i => knots[(k + i + n) % n];
    return (
      (s ** 3 * knot(-1) +
        (4 - 6 * t * t + 3 * t ** 3) * knot(0) +
        (4 - 6 * s * s + 3 * s ** 3) * knot(1) +
        t ** 3 * knot(2)) /
      6
    );
  }
  function angle(u) {
    // Leave the full hand plant and one neighbouring sample untouched.
    let gap = 1;
    for (const plant of plants) {
      const d = Math.abs(u - plant);
      gap = Math.min(gap, d, 1 - d);
    }
    return value(u) * ease(((gap - 1 / frames) * seconds) / 0.084);
  }
  function lift(u) {
    // Raise just the nearest controls by the amount needed at this key.
    // Bound the change to preserve the recorded arm swing.
    const k = Math.round(n * u);
    const target = Math.min(limit, value(u) + 1);
    let changed = false;
    for (let i = k - 1; i <= k + 1; i++) {
      const j = (i + n) % n;
      if (knots[j] < target) {
        knots[j] = target;
        changed = true;
      }
    }
    return changed;
  }
  return { angle, lift };
}

// Work on the closed solo, including its two-foot transfer. This never
// edits the capture bank, foot targets, or bone lengths.
export function fitSoloSleeves(move, style) {
  const { seconds, beats } = move;
  const frames = seconds * move.sampleRate;
  const plants = [[], []];
  const keys = Array.from({ length: Math.ceil(frames) }, (_, i) => {
    const p = move.pose((beats * i) / frames);
    if (p.support) plants[p.support.side].push(i / frames);
    return p;
  });
  const frame = { mark: { x: 0, z: 0, yaw: 0 } };
  const inspect = inspectSleeves([{ id: 0, style, scale: 1 }], [() => frame]);

  function solve(tuck) {
    const curves = plants.map(times => ({
      out: clearanceCurve(seconds, frames, times),
      forward: clearanceCurve(seconds, frames, times, 16),
      bend: tuck ? clearanceCurve(seconds, frames, times) : undefined,
    }));
    function adjust(p, u) {
      let shoulders;
      const arms = p.arms.map((arm, side) => {
        if (p.support?.side === side) return arm;
        const angle = curves[side].out.angle(u);
        const forward = curves[side].forward.angle(u);
        if (forward) {
          shoulders ??= p.shoulders?.slice() ?? [];
          const [turn, lift] = p.shoulders?.[side] ?? [0, 0];
          shoulders[side] = [turn - forward, lift];
        }
        const bend = Math.min(Math.max(0, 145 - arm[2]), curves[side].bend?.angle(u) ?? 0);
        if (!angle && !bend) return arm;
        const adjusted = arm.slice();
        adjusted[1] += angle;
        adjusted[2] += bend;
        return adjusted;
      });
      if (shoulders) return { ...p, arms, shoulders };
      return arms.every((a, i) => a === p.arms[i]) ? p : { ...p, arms };
    }
    function lift({ side, from, to }, p, u, pass) {
      if (p.support?.side !== side && pass < 6) {
        const { out, bend, forward } = curves[side];
        const knee = /Leg$/.test(to) && /(LowerArm|Hand|Grip|Tips|Thumb)$/.test(from);
        if ((knee && bend?.lift(u)) || out.lift(u)) return true;
        // A wider arm can point straight at an advancing knee. Discard
        // that route and fold the forearm and hand clear of the cloth.
        if (knee && !tuck) return false;
        // If the hem still catches on the chest, roll the clavicle
        // forward without changing the swing or the support target.
        if (/UpperArm$/.test(from) && /Chest$/.test(to) && forward.lift(u)) return true;
      }
      throw Error(`${move.name} ${from} crosses ${to} at ${(u * seconds).toFixed(4)} s`);
    }
    // Revisit affected samples. A later correction also affects the lead-in,
    // and a loose shirt can intersect at more than one range of arm angles.
    for (let pass = 0; ; pass++) {
      let changed = false;
      for (const [i, p] of keys.entries()) {
        const u = i / frames;
        frame.pose = adjust(p, u);
        if (pass && frame.pose === p) continue;
        for (;;) {
          const [hit] = inspect(unloaded, u * seconds).hits;
          if (!hit) break;
          if (!lift(hit, p, u, pass)) return solve(true);
          changed = true;
          frame.pose = adjust(p, u);
        }
      }
      if (changed) continue;
      const fitted = pass ? { ...move, pose: beat => adjust(move.pose(beat), beat / beats) } : move;
      const baked = firstBakedCrossing(fitted, style);
      if (!baked) return fitted;
      if (!lift(baked.hit, move.pose(baked.u * beats), baked.u, pass)) return solve(true);
    }
  }
  return solve(false);
}
