import { clearance } from './cloth-envelope.mjs';
import { space, guards, gathered } from './sleeve-poses.mjs';
import { foldPair } from './sleeve-return.mjs';
import { narrowPass } from './sleeve-lane.mjs';
import { easeElbow } from './sleeve-arc.mjs';

export function polish(context, finish) {
  const { h, r, p, frame, earlier, shell, trial, seats, reaches, anchorOK, update, cues } = context;
  if (!finish) foldPair(context);
  const frames = [...earlier()];
  for (let i = 0; i <= 60; i++) frames.push(frame(i / 60));
  // Parallel hand holds can be offset by several tenths of a second.
  // Protect the other person's entire entry and exit, including the
  // change in the spare arm before this support starts.
  const overlap = [],
    loss = [0, 0];
  const start = h.start - h.end;
  for (let i = -34; i <= 79; i++) {
    const dt = i / 60;
    if (dt >= start && dt <= 1) continue;
    const f = frame(dt);
    f.obs = f.obs.filter(k => cues.withdrawals[k.id].some(a => f.t >= a.release - 0.3 && f.t <= a.release + 1));
    if (f.obs.length) overlap.push(f);
  }
  for (const side of [0, 1]) {
    const v = r.arms[side];
    let pad = h.pads[side];
    let selecting = false;
    const scanAll = frames.concat(overlap.filter(f => !pad || f.dt > 1));
    const sample = (f, setup = false) => {
      const arm = shell(p, trial(f.t));
      const own = f.dt >= start && f.dt <= 1;
      const seam = own ? clearance(arm, side, arm, 0.003, false, true) : null;
      const soft = seam?.gap ?? 0.003;
      let hard = own ? (clearance(arm, side, arm, 0.003)?.gap ?? 0.003) : 0.003;
      for (const other of f.obs) {
        const hit = clearance(
          arm,
          side,
          other,
          0.004,
          pad && f.dt <= 0.036 && other.id === h.visitor ? 'wrist' : false,
        );
        if (hit) hard = Math.min(hard, hit.gap);
      }
      if (setup) {
        f.hard = Math.min(selecting ? 0.00035 : 0.0014, hard);
        f.soft = hard < 0.00045 ? hard - 0.11 : soft;
      } else if (hard < f.hard - 0.00004 && f.hard > 0) return Infinity;
      const risk = Math.max(0.00055 - hard, 0);
      return risk * (2.1 + 68 * risk) + (0.003 - soft) ** 2;
    };
    // Spend effort only on actual near passes.
    if (!scanAll.some(f => sample(f, true) > 0.000007)) continue;
    // Try another location on the same back only if the upper sleeve
    // stays pinched during the transfer. Rebuild the cached reach.
    function shiftPalm() {
      if (!pad || !frames.some(f => f.dt <= 0.001 && sample(f, true) > 0.00007)) return false;
      selecting = h.side != null;
      // Front receivers have both palms loaded. Keep an alternate seat only
      // if it works through the swing. A rear supporter can re-route sooner.
      const active = frames.filter(f => (h.side == null ? f.dt < 0.79 : f.dt <= 0.036));
      let best = Infinity,
        choice;
      for (const f of active) sample(f, true);
      active.sort((a, b) => a.soft - b.soft);
      const prior = v.shoulder;
      const bends = [
        [0, 0],
        [0, 15],
        [10, -12],
        [-15, 12],
        [-18, -10],
        [-15, 0],
        [13, 10],
        [16, -9],
        [5, 15],
        [1, -13],
        [15, 0],
        [-5, 10],
      ];

      const rank = () => {
        let sum = 0,
          worst = 0;
        for (const f of active) {
          const val = sample(f);
          sum += val;
          worst = Math.max(worst, val);
          if (sum + 5 * worst >= best) return Infinity;
        }
        return sum + 5 * worst;
      };
      best = rank();

      poses: for (const alt of seats(h, side, true)) {
        const next = { ...pad, ...alt };
        h.pads[side] = next;
        update();
        for (const swivel of [0, 19, 37, 46, -15, -33, -49, 10, 29]) {
          next.swivel = swivel;
          for (const j of h.side == null ? [prior, ...bends] : [...bends, prior]) {
            v.shoulder = j;
            const score = rank();
            if (score + 0.000002 >= best) continue;
            if (!reaches(side) || !anchorOK(side)) continue;
            choice = { pad: structuredClone(next), j };
            best = score;
            if (score < 0.000004) break poses;
          }
        }
      }
      h.pads[side] = choice ? choice.pad : pad;
      v.shoulder = choice ? choice.j : prior;
      update();
      selecting = false;
      pad = h.pads[side];
      return !!choice;
    }

    const lift = [
      [-18, 15],
      [16, -13],
      [13, 13],
      [6, 7],
      [-17, -1],
      undefined,
      [-16, -9],
      [-16, 8],
      [14, 9],
      [-7, 14],
      [7, -9],
      [0, 0],
      [10, 15],
      [-10, -14],
    ];
    function change(scan, options, read, set, check = false) {
      const rank = () => {
        let high = 0,
          total = 0;
        for (const f of scan) {
          const val = sample(f, true);
          high = Math.max(high, val);
          total += val;
        }
        scan.sort((a, b) => a.soft - b.soft);
        return high * 5 + total;
      };
      let best = rank(),
        chosen = read();
      if (best < 0.00003) return;
      option: for (const candidate of options) {
        set(candidate);
        let high = 0,
          total = 0;
        for (const f of scan) {
          const val = sample(f);
          high = Math.max(high, val);
          total += val;
          if (total + 5 * high >= best) continue option;
        }
        if (check && !reaches(side)) continue;
        best = total + 5 * high;
        chosen = candidate;
        if (best < 0.000002) break;
      }
      set(chosen);
    }
    function refinePath(scan, values, write, steps, mins, maxs, loaded = false) {
      if (!scan.some(f => sample(f, true) > 0.000009)) return;
      for (const scale of [1, 0.5, 0.25]) {
        for (const [i, gap] of steps.entries()) {
          const base = values();
          const rows = [-1, 1].map(s => {
            const a = base.slice();
            a[i] = Math.max(mins[i], Math.min(maxs[i], base[i] + s * gap * scale));
            return a;
          });
          change(scan, rows, values, write, loaded);
        }
      }
    }
    if (!finish || (shiftPalm() && h.side != null)) {
      if (!pad) {
        // This spare hand may enter another person's envelope while
        // our own wrist is still on its way to the contact.
        const before = overlap.filter(f => f.dt < start);
        if (before.length)
          change(
            before,
            [0.055, 0.112, 0.18, 0.223],
            () => v.advance,
            a => (v.advance = a),
          );
      }
      const entry = frames.filter(f => f.dt <= 0.4);
      if (pad) {
        const swings = [];
        for (const a of [v.shoulder, ...lift]) {
          for (const pole of [pad.swivel, 0, 7, 14, 22, 28, 35, 40, 46, -7, -13, -20, -26, -33, -38, -47])
            swings.push([a, pole]);
        }
        const seated = frames.filter(f => f.dt <= (finish ? 0.036 : 0.79));
        const set = ([a, k]) => {
          v.shoulder = a;
          pad.swivel = k;
        };
        change(seated, swings, () => [v.shoulder, pad.swivel], set, true);
        refinePath(
          seated,
          () => [pad.swivel ?? 0, ...(v.shoulder ?? [0, 0])],
          a => set([a.slice(1), a[0]]),
          [13, 8, 7],
          [-49, -18, -14],
          [46, 18, 16],
          true,
        );
        const curves = [];
        const radii = [
          [0.09, 0],
          [0.164, 17],
          [0.055, 28],
          [0.04, -7],
          [0.148, -18],
          [0, 24],
        ];
        if (finish) radii.push([0, -33], [0.066, -42], [0.145, 42], [0, 0]);
        for (const g of [v.gather, ...gathered]) for (const [dip, d] of radii) curves.push([g, dip, d]);
        change(
          entry.filter(f => f.dt > 0),
          curves,
          () => [v.gather, v.dip, v.sweep],
          ([g, d, k]) => {
            v.gather = g;
            v.dip = d;
            v.sweep = k;
          },
        );
      }
      if (pad)
        refinePath(
          entry.filter(f => f.dt > 0),
          () => [...(v.gather ?? [-0.015, -0.115, 0.214, -14]), v.dip ?? 0.148, v.sweep ?? 0],
          a => {
            v.gather = a.slice(0, 4);
            v.dip = a[4];
            v.sweep = a[5];
          },
          [0.035, 0.04, 0.034, 17, 0.055, 18],
          [-0.11, -0.22, 0.13, -40, 0, finish ? -46 : -29],
          [0.11, -0.055, 0.262, 29, 0.193, finish ? 46 : 32],
        );
      if (!finish) {
        const stretch = scanAll.filter(f => f.dt <= v.settle + 0.305 && (!pad || f.dt >= 0.142));
        const shapes = [v.guard, ...space, ...guards];
        const poses = pad
          ? shapes.map(g => [v.shoulder, g])
          : [v.shoulder, ...lift].flatMap(sh => shapes.map(g => [sh, g]));
        change(
          stretch,
          poses,
          () => [v.shoulder, v.guard],
          ([sh, g]) => {
            v.shoulder = sh;
            v.guard = g;
          },
        );
        const lo = [-46, -12, 39, 4, -13, -37],
          hi = [84, 41, 137, 55, 14, 30],
          steps = [13, 8, 13, 9, 8, 12];
        refinePath(
          stretch,
          () => v.guard,
          a => (v.guard = a),
          steps,
          lo,
          hi,
        );
        const late = scanAll.filter(f => f.dt >= 0.486);
        const guardsBack = [v.shift, ...lift].flatMap(sh => shapes.map(g => [sh, [1.22, ...g]]));
        change(
          late,
          guardsBack,
          () => [v.shift, v.resume],
          ([sh, g]) => {
            v.shift = sh;
            v.resume = g;
          },
        );
        if (v.resume)
          refinePath(
            late,
            () => [...v.resume, ...(v.shift ?? [0, 0])],
            a => {
              v.resume = a.slice(0, 7);
              v.shift = a.slice(7);
            },
            [0.098, ...steps, 8, 9],
            [0.83, ...lo, -17, -14],
            [1.32, ...hi, 17, 15],
          );
      }
    }
    if (finish) loss[side] = easeElbow(context, side, frames.concat(overlap));
  }
  // Opening the second elbow may have freed a lane for the first.
  // Reuse its spline and protect the new clearance on the far side.
  if (finish && r.arms.every(a => a.bow)) loss[0] = easeElbow(context, 0, frames.concat(overlap));
  for (const [side, cost] of loss.entries()) narrowPass(context, side, frames, overlap, cost);
}
