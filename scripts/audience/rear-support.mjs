import { Vector3 } from 'three';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { applyPose, makeRig } from './rig.mjs';
import { fitFront } from './front-support.mjs';

// Assign a single free hand to a front-facing link. A person turning
// away from the squeeze takes it with a shoulder instead. Do not book
// a second palm on an occupied shoulder in a branching pressure wave.
export function prepareRear(people, cues, paths, seat) {
  const body = choreograph(people, cues, paths);
  const busy = people.map(p => cues.catches.filter(e => [e.guard, e.visitor].includes(p.id)).map(e => e.start));
  for (const e of cues.catches) {
    const used = new Set();
    for (const r of e.relays.slice().sort((a, b) => a.depth - b.depth || b.impulse - a.impulse)) {
      const { to, from, time, nx, nz, impulse } = r;
      if (impulse < 13 || busy[to].some(t => Math.abs(t - time) < 1.52)) continue;
      if ([to, from].some(id => cues.solos[id].some(s => s.start < time + 0.75 && s.end > time - 0.75))) continue;
      const g = body[to](time).mark,
        v = body[from](time).mark;
      const toward = Math.PI + Math.atan2(nx, nz);
      const look = e.relays.find(h => h.to === from)?.support;
      const yaw = look ? Math.PI + Math.atan2(look.nx, look.nz) : v.yaw;
      if (Math.abs(g.yaw - toward) > 1.84 || Math.cos(yaw - toward) < 0.37) continue;
      const lateral = (g.x - v.x) * Math.cos(yaw) - (g.z - v.z) * Math.sin(yaw);
      let side = Math.abs(lateral) < 0.075 ? (people[to].handed === 1 ? 0 : 1) : lateral > 0 ? 0 : 1;
      if (used.has(2 * from + side)) {
        if (Math.abs(lateral) > 0.146 || used.has(2 * from + 1 - side)) continue;
        side = 1 - side;
      }
      const start = Math.max(r.hit, time - 0.047 - 0.02 * people[to].shift);
      const end = start + 0.136 + 0.041 * people[to].mood + (0.053 * impulse) / (impulse + 72);
      const pad = seat(people[to], people[from], side === 0 ? 1 : -1, true);
      r.support = {
        guard: to,
        visitor: from,
        start,
        time,
        end,
        nx,
        nz,
        impulse,
        side,
        pads: side ? [null, pad] : [pad, null],
      };
      busy[to].push(time);
      used.add(2 * from + side);
    }
  }
}

// Select a whole-body response, never stretch the arm or snap the wrist
// back to the skin. In depth order each neighbour sees the previous
// person's finished posture. One knee and lean correction holds across
// the window, so it cannot jitter when the limiting sample changes.
export function fitHolds(people, cues, paths, fit = false) {
  fitFront(people, cues, paths);
  const frames = choreograph(people, cues, paths);
  const rig = makeRig(),
    shoulder = new Vector3(),
    dir = new Vector3();
  function evaluate(s, steps) {
    const { guard, side, start, end } = s;
    const n = side ? 'Right' : 'Left';
    let risk = 0;
    for (let i = 0; i <= steps; i++) {
      const t = start + ((end - start) * i) / steps;
      const { pose } = frames[guard](t);
      applyPose(rig, pose);
      const target = pose.palms?.[side]?.target;
      if (!target) return Infinity;
      const d = rig.bones[n + 'UpperArm'].getWorldPosition(shoulder).distanceTo(target);
      if (d < 0.174 || d > 0.55 || target.z < 0.112 || (target.x - shoulder.x) * (side ? -1 : 1) < -0.284)
        return Infinity;
      const extension = Math.acos(
        Math.min(1, dir.set(1, 0, 0).applyQuaternion(rig.bones[n + 'Hand'].quaternion).x),
      );
      if (extension > 1.45) return Infinity;
      risk = Math.max(risk, (extension - 1.15) * 1.8, (d - 0.486) * 7.4, (0.24 - d) * 7);
    }
    return risk;
  }
  for (const e of cues.catches ?? []) {
    for (const r of e.relays.slice().sort((a, b) => a.depth - b.depth)) {
      const s = r.support;
      if (!s?.pads) continue;
      if (fit) {
        let best = Infinity,
          stance;
        for (const [sink, reach] of [
          [0, 0],
          [0.046, 0],
          [0.082, 0.021],
          [0.023, 0.037],
          [0.066, 0.052],
          [0.116, 0.056],
          [0.099, 0.079],
          [0.026, -0.036],
          [-0.027, -0.028],
        ]) {
          s.stance = [sink, reach];
          const score = evaluate(s, 6) + 1.6 * Math.abs(sink) + 2 * Math.abs(reach);
          if (score < best) {
            best = score;
            stance = s.stance;
          }
          if (best < 0.025) break;
        }
        s.stance = stance;
      }
      if (!Number.isFinite(evaluate(s, 24))) delete s.pads;
    }
  }
}
