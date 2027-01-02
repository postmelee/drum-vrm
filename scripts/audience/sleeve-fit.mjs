import { Vector3 } from 'three';
import { auditPalms, trackPalm } from './palm-audit.mjs';
import { alternatePads } from './back-contact.mjs';
import { turnAside, drawIn } from '../../src/band/crowd/withdrawal.ts';
import { applyPose, makeRig } from './rig.mjs';
import { clearance } from './cloth-envelope.mjs';
import { gathered, guards, turns } from './sleeve-poses.mjs';
import { rejoinDance } from './sleeve-return.mjs';
import { polish } from './sleeve-detail.mjs';
import { finishExit, fitPassage } from './sleeve-passage.mjs';

const sides = ['Left', 'Right'];

// The path, beat, foot plants, pressure response and contacting partner
// are fixed over one search. Copy the channels the search is allowed to
// change. No sampled base frame is reused once a neighbour moves.
function trialPoses(h, acts, cues) {
  const cache = new Map(),
    act = acts[h.guard];
  return t => {
    let frame = cache.get(t);
    if (!frame) {
      frame = act(t, true);
      cache.set(t, frame);
    }
    if (frame.solo) return frame;
    const source = frame.pose;
    const pose = { ...source, head: source.head.slice(), arms: source.arms.map(a => a.slice()) };
    if (source.shoulders) pose.shoulders = source.shoulders.slice();
    if (source.push) pose.push = { ...source.push };
    if (source.palms)
      pose.palms = source.palms.map(
        (p, i) =>
          p && {
            ...p,
            swivel: t >= h.start - 0.3 && t <= h.end + 0.436 ? h.pads[i]?.swivel : p.swivel,
          },
      );
    const row = cues.withdrawals[h.guard];
    turnAside(pose, t, row);
    drawIn(pose, t, row);
    return { pose, mark: frame.mark };
  };
}

// Keep the neighbours fixed only while fitting this one listener. The
// next search observes the previous person's entire new motion.
export function sleeveFitter(people, cues, acts, locate, shell, dress) {
  const rig = makeRig(),
    axis = new Vector3(),
    seats = alternatePads(people, dress);
  // An alternate upper-back tangent can move the thumb behind a
  // folded hood. Check the dressed, posed pair, including the wrist seam.
  const models = new Map();
  function anchorOK(h, side, trial) {
    const at = (id, slot, { mark, pose }) => {
      const q = people[id],
        key = 2 * q.style + slot;
      if (!models.has(key)) models.set(key, dress(q.style));
      const model = models.get(key),
        root = model.root;
      root.position.setScalar(0);
      root.scale.setScalar(1);
      root.quaternion.identity();
      applyPose(model, pose);
      root.rotation.y = mark.yaw;
      root.position.set(mark.x, 0, mark.z);
      root.scale.setScalar(q.scale);
      root.updateMatrixWorld(true);
      return model.mesh;
    };
    // A sleeve can carry the back of a shirt sideways even when the
    // closest triangles keep touching. Follow one pair of material
    // points from first load before accepting a new tangent.
    let held;
    const hand = side ? 'right' : 'left';
    const check = [h.start, h.time, h.end];
    for (let t = h.start + 1 / 60; t < h.end; t += 1 / 60) check.push(t);
    for (const [k, t] of check.entries()) {
      const a = at(h.guard, 0, trial(t)),
        b = at(h.visitor, 1, acts[h.visitor](t));
      if (held && held() > 0.00085) return false;
      if (k >= 3) continue;
      const palm = auditPalms(a, b)[hand];
      held ??= trackPalm(a, b, hand, palm.point);
      if (palm.penetration > 0.0006 || palm.padGap > 0.0006 || Math.abs(palm.bind[1] - 1.386) > 0.07) return false;
    }
    return true;
  }
  function reaches(h, side, trial) {
    const { start, end } = h,
      n = Math.ceil(120 * (end - start));
    const hand = rig.bones[sides[side] + 'Hand'];
    for (let i = -1; i <= n; i++) {
      const { pose } = trial(i === -1 ? h.time : start + ((end - start) * i) / n);
      applyPose(rig, pose);
      if (!pose.palms?.[side] || hand.getWorldPosition(axis).distanceToSquared(pose.palms[side].target) > 1e-10)
        return false;
      if (axis.set(1, 0, 0).applyQuaternion(hand.quaternion).x < 0.12) return false;
    }
    return true;
  }
  return ({ h, r, p, switchable }, refine, rejoin = false) => {
    const mode = { strict: false };
    let trial = trialPoses(h, acts, cues);
    function frame(dt) {
      const t = h.end + dt,
        center = locate(p.id, t),
        obs = [];
      for (const q of people)
        if (p !== q) {
          const pos = locate(q.id, t);
          if ((pos.x - center.x) ** 2 + (pos.z - center.z) ** 2 < 1.44 ** 2) obs.push(shell(q, acts[q.id](t)));
        }
      return { dt, t, obs, bad: 0 };
    }
    // Include two late guard changes and the first 17 ms of release.
    const steps = refine ? 60 : 30;
    const slice = rejoin
      ? []
      : [
          ...new Set([
            0.45,
            0.526,
            0.017,
            ...Array.from({ length: Math.ceil(0.6 * steps) + 1 }, (_, i) => i / steps),
          ]),
        ]
          .sort((a, b) => a - b)
          .map(frame);
    const loaded = [];
    function earlier() {
      if (!loaded.length) {
        const span = h.end - h.start,
          n = Math.ceil((refine ? 96 : 36) * span);
        for (let i = 0; i < n; i++) loaded.push(frame(span * (i / n - 1)));
        loaded.push(frame(h.time - h.end));
      }
      return loaded;
    }
    function assess(frames, which, cut = Infinity, hold = false, trace = null) {
      let peak = 0,
        sum = 0;
      for (const row of frames) {
        const { dt, t, obs } = row;
        const arm = shell(p, trial(t));
        let prev = 0;
        for (const side of which) {
          const touching = h.pads[side] && dt <= 0.036;
          const home = dt <= 0.99 ? clearance(arm, side, arm, 0.004) : undefined;
          // Fit the free elbow separately so it cannot block the initial reach.
          const ignore = hold && dt < 0.02 && home?.side >= 0 && !h.pads[1 - side];
          let loss = !ignore && home ? (0.004 - home.gap) * (hold && dt < 0.025 ? 0.56 : 0.93) : 0;
          if ((mode.strict || !home) && dt <= 0.99) {
            const seam = clearance(arm, side, arm, 0.003, false, true);
            if (seam) {
              const d = 0.003 - seam.gap;
              loss = mode.strict
                ? Math.max(loss, d)
                : refine
                  ? (0.0055 * d) / (d + 0.009)
                  : (0.013 * d) / (d + 0.014);
              if (trace) trace.push({ dt, actorSide: side, soft: true, ...seam });
            }
          }
          if (trace && home) trace.push({ dt, actorSide: side, ...home });
          for (const b of obs) {
            const v = clearance(arm, side, b, 0.008, touching && b.id === h.visitor);
            if (v) {
              loss = Math.max(loss, 0.008 - v.gap);
              if (trace) trace.push({ dt, side, obstacleArm: v.side, ...v, actorSide: side });
            }
          }
          // Give the transfer itself more weight than the first free swing.
          const strong = dt >= -0.06 && dt <= 0.601;
          loss *= strong ? 1.67 : 1;
          peak = Math.max(peak, loss);
          sum += loss * loss;
          prev = Math.max(prev, loss);
          if (peak * 5 * peak + sum > cut) return Infinity;
        }
        if (!Number.isFinite(cut)) row.bad = prev;
      }
      return 5 * peak * peak + sum;
    }
    function pick(when, which, options, read, set, hold = false) {
      let chosen = read();
      let best = assess(when, which, Infinity, hold);
      if (best < 1e-7) return;
      when.sort((a, b) => b.bad - a.bad);
      for (const option of options) {
        if (option === chosen) continue;
        set(option);
        const v = assess(when, which, best, hold);
        if (v < best && (!hold || reaches(h, which[0], trial))) {
          chosen = option;
          best = v;
          if (v < 1e-7) break;
        }
      }
      set(chosen);
    }
    function fitLoaded() {
      for (const [side, pad] of h.pads.entries())
        if (pad) {
          const f = [...earlier(), ...slice.filter(x => x.dt < 0.023)];
          const zero = pad.swivel;
          pick(
            f,
            [side],
            [0, 7, 13, 20, 26, 32, 38, 46, -7, -15, -21, -26, -33, -40, -48],
            () => zero,
            v => {
              if (v === undefined) delete pad.swivel;
              else pad.swivel = v;
            },
            true,
          );
        }
    }
    function fitSide(side) {
      const path = r.arms[side];
      if (path.loaded) {
        pick(
          slice.filter(x => x.dt > 0.002 && x.dt < 0.346),
          [side],
          gathered,
          () => path.gather,
          v => {
            if (v) path.gather = v;
            else delete path.gather;
          },
        );
      }
      const test = path.loaded ? slice.filter(x => x.dt > 0.213) : [...earlier(), ...slice];
      pick(
        test,
        [side],
        guards,
        () => path.guard,
        v => (path.guard = v),
      );
    }
    function shoulders() {
      for (const [side, arm] of r.arms.entries()) {
        const times = [...earlier(), ...slice];
        if (assess(times, [side]) < 0.00001) continue;
        const lift = [
          null,
          [7, 0],
          [-7, 0],
          [0, 9],
          [11, 7],
          [-11, 6],
          [13, -5],
          [-14, -5],
          [0, -11],
          [4, 14],
          [-4, 14],
          [16, 0],
          [-16, 0],
        ];
        pick(
          times,
          [side],
          lift,
          () => arm.shoulder,
          v => {
            if (v) arm.shoulder = v;
            else delete arm.shoulder;
          },
          arm.loaded,
        );
      }
    }
    function offerShoulder() {
      if (!refine || h.side == null) return;
      const when = [...earlier(), ...slice.filter(f => f.dt < 0.096)];
      const original = h.side;
      const cost = () => assess(when, [h.side]);
      if (cost() < 0.00008) return;
      mode.strict = true;
      const current = cost();
      const pads = h.pads,
        arms = r.arms;
      const reset = () => {
        h.side = original;
        h.pads = pads;
        r.arms = arms;
        trial = trialPoses(h, acts, cues);
      };
      const options = [
        [0, [0, 0]],
        [16, [0, 0]],
        [30, [0, 0]],
        [0, [-16, -9]],
        [16, [-16, -9]],
        [30, [-16, -9]],
        [45, [-16, -9]],
        [-16, [-16, -9]],
        [45, [0, 0]],
        [-16, [0, 0]],
      ];
      const stop = Math.min(0.00004, current * 0.16);
      when.sort((a, b) => b.bad - a.bad);
      for (const side of switchable ? [original, 1 - original] : [original]) {
        h.side = side;
        r.arms = structuredClone(arms);
        if (side !== original) {
          const a = r.arms;
          a.reverse();
          [a[0].delay, a[1].delay] = [a[1].delay, a[0].delay];
        }
        for (const pad of seats(h, side)) {
          h.pads = side ? [null, pad] : [pad, null];
          trial = trialPoses(h, acts, cues);
          for (const [swivel, shoulder] of options) {
            pad.swivel = swivel;
            r.arms[side].shoulder = shoulder;
            if (assess(when, [side], stop) >= stop || !reaches(h, side, trial) || !anchorOK(h, side, trial))
              continue;
            mode.strict = false;
            return;
          }
        }
      }
      reset();
      mode.strict = false;
    }
    function body() {
      const scan = slice.filter(x => x.t > r.turnAt);
      pick(
        scan,
        [0, 1],
        turns,
        () => r.turn,
        v => (r.turn = v),
      );
    }

    // Most sweeps clear with the first pass. Vary one whole arm path
    // rather than displacing a finger at the instant it would penetrate.
    function trim(frames, sides, get, set, step, lo, hi, hold = false) {
      if (assess(frames, sides, Infinity, hold) < 0.000002) return;
      for (const scale of [1, 0.5, 0.25]) {
        for (const [axis, d] of step.entries()) {
          const base = get();
          const list = [];
          for (const sign of [-1, 1]) {
            const row = [...base];
            row[axis] = Math.max(lo[axis], Math.min(hi[axis], base[axis] + sign * scale * d));
            if (row[axis] !== base[axis]) list.push(row);
          }
          pick(frames, sides, list, get, set, hold);
          if (!frames.some(f => f.bad > 0.00015)) return;
        }
      }
    }
    function detail() {
      for (const side of [0, 1]) {
        const v = r.arms[side];
        const scan = [...earlier(), ...slice];
        if (assess(scan, [side]) < 0.000015) continue;
        if (v.loaded) {
          const pad = h.pads[side];
          const load = scan.filter(f => f.dt < 0.05);
          if (assess(load, [side]) > 0.00001) {
            trim(
              load,
              [side],
              () => [pad.swivel ?? 0, ...(v.shoulder ?? [0, 0])],
              a => {
                pad.swivel = a[0];
                v.shoulder = a.slice(1);
              },
              [11, 9, 7],
              [-49, -18, -14],
              [46, 18, 16],
              true,
            );
          }
          pick(
            scan.filter(f => f.dt > 0 && f.dt < 0.34),
            [side],
            [0.073, 0.113, 0.171, 0.044, 0.189, 0],
            () => v.dip,
            a => (v.dip = a),
          );
          const enter = scan.filter(f => f.dt > 0 && f.dt < 0.343);
          v.gather ??= [-0.015, -0.115, 0.214, -14];
          pick(
            enter,
            [side],
            [0, 11, -11, 19, -19, 27, -27],
            () => v.sweep,
            x => (v.sweep = x),
          );
          trim(
            enter,
            [side],
            () => v.gather,
            a => (v.gather = a),
            [0.036, 0.042, 0.04, 16],
            [-0.105, -0.22, 0.135, -38],
            [0.098, -0.055, 0.26, 25],
          );
        }
        const exit = v.loaded ? scan.filter(f => f.dt > 0.146) : scan;
        pick(
          exit.filter(f => f.dt > 0.47),
          [side],
          [0.583, 0.627, 0.675, 0.469],
          () => v.settle,
          x => (v.settle = x),
        );
        trim(
          exit,
          [side],
          () => v.guard,
          a => (v.guard = a),
          [12, 7, 12, 9, 7, 13],
          [-29, -9, 39, 5, -12, -34],
          [64, 32, 137, 53, 14, 26],
        );
      }
      const scan = slice.filter(x => x.t > r.turnAt);
      if (assess(scan, [0, 1]) > 0.00002)
        trim(
          scan,
          [0, 1],
          () => r.turn,
          v => (r.turn = v),
          [11, 4, 5],
          [-26, -10, -10],
          [26, 10, 10],
        );
    }

    const shared = { h, r, p, cues, refine, frame, earlier, assess, pick, trim, mode };
    const context = {
      ...shared,
      people,
      acts,
      locate,
      shell,
      rig,
      trial: t => trial(t),
      seats,
      update: () => {
        trial = trialPoses(h, acts, cues);
      },
      anchorOK: side => anchorOK(h, side, trial),
      reaches: side => reaches(h, side, trial),
    };
    return {
      resume: () => rejoinDance(shared),
      polish: finish => polish(context, finish),
      passage: (tasks, lead = false) => fitPassage(context, tasks, lead),
      finishExit: tasks => finishExit(context, tasks),
      fit() {
        if (refine) offerShoulder();
        if (refine && assess([...earlier(), ...slice], [0, 1]) < 0.000006) return;
        fitLoaded();
        const order = h.pads[1] ? [1, 0] : [0, 1];
        for (const i of order) fitSide(i);
        body();
        for (const i of order.reverse()) fitSide(i);
        if (refine) {
          shoulders();
          detail();
        }
        if (refine) {
          const test = [...earlier(), ...slice];
          if (assess(test, [0, 1]) > 0.00014) {
            body();
            detail();
          }
        }
      },
      report() {
        const trace = [];
        const penalty = assess([...earlier(), ...slice], [0, 1], Infinity, false, trace);
        return { id: p.id, release: r.release, penalty, trace };
      },
    };
  };
}
