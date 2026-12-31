import { at, before, ease, mix, sat, type HandFrame, type TabPart } from './model';
import { stringY } from './gear';
import { v } from './space';

// A stroke crosses the assigned courses in one direction. The width
// depends on the two neighbouring attacks and the strings to be traversed.
type Stroke = ReturnType<typeof strike>;

function strike(part: TabPart, scale: number, frame: HandFrame, index: number) {
  const attack = frame.notes.filter(n => !n.legato && !n.tie);
  const from = Math.min(...attack.map(n => n.string));
  const to = Math.max(...attack.map(n => n.string));
  const bass = part.kind === 'bass';
  const palm = attack.some(n => n.palm);
  const dead = attack.some(n => n.dead);
  const dir = frame.pick;
  // The beat and stroke supply repeatable differences in attack weight.
  const beat = Math.abs(frame.beat - Math.round(frame.beat));
  const stress =
    (1 - ease(beat * 2.4)) * 0.52 + (dir > 0 ? 0.26 : 0) + (1 - ease(Math.abs(frame.beat % 4))) * 0.22;
  const span = (to - from) / Math.max(1, part.strings - 1);
  const x = palm ? 0.047 : dead ? (bass ? 0.098 : 0.074) : bass ? 0.13 : 0.098;
  const centre = (from + to) * 0.5;
  const spacing = stringY(part.strings, 1, x, scale) - stringY(part.strings, 2, x, scale);
  const half = (to - from) * 0.5 * spacing;
  // There is room to follow through past the top and bottom string of
  // a full strum. A single note must clear the *next* wire on either side.
  const outer = from === 1 && to === part.strings && from !== to;
  const margin = outer
    ? 0.014 + 0.006 * stress
    : spacing * ((palm ? 0.46 : bass ? 0.42 : 0.54) + 0.11 * stress);
  const halfSweep = (Math.asin(half / (half + margin)) * 2) / Math.PI;
  const width = Math.min(
    0.032 / Math.max(0.01, halfSweep),
    (palm ? 0.042 : bass ? 0.052 : 0.046) + 0.028 * span + 0.008 * (1 - stress),
  );
  const rotation = (bass ? 0.99 : 0.96) - span * (palm ? 0.14 : 0.49);
  const strength = (0.52 + 0.28 * stress + 0.2 * span) * (palm ? 0.74 : 1);
  return {
    index,
    time: frame.time,
    beat: frame.beat,
    dir,
    x: x + (palm ? 0.001 : 0.004) * (stress - 0.5),
    centre,
    palm: +palm,
    dead,
    half,
    spacing,
    arc: half + margin,
    width,
    rotation,
    strength,
    span,
    rake: dir * (palm ? 0.057 : 0.075),
    air: false,
  };
}

function strokes(part: TabPart, scale: number) {
  const attacks: Stroke[] = [];
  for (const [index, f] of part.frames.entries()) {
    if (f.pick && f.notes.some(n => !n.legato && !n.tie)) attacks.push(strike(part, scale, f, index));
  }
  const list: Stroke[] = [];
  for (const [i, b] of attacks.entries()) {
    const a = attacks[i - 1];
    // Two consecutive downstrokes already have a silent upstroke in
    // their return path. When a pair of subdivisions is skipped during
    // a continuous rhythm, keep the forearm counting in the air.
    if (
      a &&
      b.index === a.index + 1 &&
      !a.palm &&
      !b.palm &&
      a.dir !== b.dir &&
      part.kind === 'guitar' &&
      Math.min(a.span, b.span) > 0 &&
      b.time - a.time < 0.86
    ) {
      const beats = b.beat - a.beat;
      const step = beats / 3;
      const supported = [0.25, 0.5].some(
        rate =>
          Math.abs(step - rate) < 0.015 &&
          [attacks[i - 2], attacks[i + 1]].some(
            f => f && Math.min(Math.abs(f.beat - a.beat), Math.abs(f.beat - b.beat)) < rate * 1.05,
          ),
      );
      if (supported)
        for (const u of [1 / 3, 2 / 3]) {
          list.push({
            ...a,
            time: mix(a.time, b.time, u),
            centre: mix(a.centre, b.centre, u),
            dir: u < 0.5 ? b.dir : a.dir,
            x: mix(a.x, b.x, u),
            arc: mix(a.arc, b.arc, u) * 0.74,
            strength: 0.36,
            rake: (u < 0.5 ? b.rake : a.rake) * 0.7,
            air: true,
          });
        }
    }
    list.push(b);
  }
  return list.map((f, i) => {
    const gap = Math.min(f.time - (list[i - 1]?.time ?? -Infinity), (list[i + 1]?.time ?? Infinity) - f.time);
    const limit =
      i > 0 && i + 1 < list.length && list[i - 1].dir !== f.dir && list[i + 1].dir !== f.dir ? 0.43 : 0.36;
    // Rapid changes have little time for the pick to turn over.
    // Present a shallower edge for fast passages.
    return {
      ...f,
      rake: f.rake * (0.56 + 0.44 * ease((gap - 0.09) / 0.115)),
      width: Math.min(f.width, gap * limit),
    };
  });
}

// The pendulum turns over at each side. Split its travel between the
// wrist pivot and the slower motor of the upper arm. All distances are
// in metres, with positive Y toward the thickest course.
function pose(
  x: number,
  y: number,
  z: number,
  swing: number,
  drive: number,
  palm: number,
  pressure: number,
  size: number,
  rake: number,
  bridge = 0,
) {
  const stroke = drive * swing;
  return { tip: v(x + 0.29 * stroke, y + swing, z), swing, stroke, mute: palm, bridge, pressure, size, rake };
}
const idle = (x: number) => pose(x, 0.024, 0.025, 0, 0, 0, 0, 0, 0);

// Keep the playing position at the saddles through nearby open notes.
// The two smooth tails combine without a cusp halfway between mutes.
// Use performed time so seeks and tempo changes need no previous state.
function bridgeWindow(strokes: Stroke[]) {
  const mutes = strokes.filter(s => s.palm);
  const release = (dt: number) => ease((dt - 0.3) / 0.5);
  return (t: number) => {
    const i = before(mutes, t, at);
    const past = mutes[i],
      future = mutes[i + 1];
    return 1 - (past ? release(t - past.time) : 1) * (future ? release(future.time - t) : 1);
  };
}

export function pickLane(part: TabPart, scale: number) {
  const list = strokes(part, scale);
  const atBridge = bridgeWindow(list);
  const near = 0.051;
  const along = (f: Stroke, bridge: number) => (f.palm ? f.x : mix(f.x, near, bridge));
  const centre = (s: Stroke, x: number) => stringY(part.strings, s.centre, x, scale);
  const high = (f: Stroke) => (f.air ? 0.012 : f.palm ? 0.0035 : 0.0048);
  const sample = (f: Stroke, u: number, bridge: number) => {
    const offset = -f.dir * Math.sin(Math.PI * 0.5 * u);
    const swing = f.arc * offset;
    const pivot = along(f, bridge);
    const x = pivot + 0.29 * f.rotation * swing;
    // Leave the string plane only after sweeping the outer course.
    // Start a gentle escape before the turnover, avoiding a jump in depth.
    const edge = Math.max(0, (Math.asin(f.half / f.arc) * 2) / Math.PI - 0.035);
    const depth = f.air
      ? 0.012
      : mix(-0.00165 - 0.0003 * f.strength, high(f), ease((Math.abs(u) - edge) / (1 - edge)));
    return pose(
      pivot,
      centre(f, x),
      depth,
      swing,
      f.rotation,
      f.palm,
      f.strength * (1 - 0.44 * ease(Math.abs(u))),
      f.span,
      f.rake,
      bridge,
    );
  };
  return (t: number) => {
    if (!list.length) return idle(0.09);
    const i = before(list, t, at);
    const bridge = atBridge(t);
    const a = list[i],
      b = list[i + 1];
    if (a && t - a.time <= a.width) return sample(a, (t - a.time) / a.width, bridge);
    if (b && b.time - t <= b.width) return sample(b, (t - b.time) / b.width, bridge);
    const after = a ? t - a.time - a.width : Infinity;
    const until = b ? b.time - t - b.width : Infinity;
    const flowing =
      a &&
      b &&
      (a.air ||
        b.air ||
        (part.kind === 'guitar' &&
          a.span > 0 &&
          b.span > 0 &&
          b.index === a.index + 1 &&
          b.beat - a.beat <= 1.01 &&
          b.time - a.time < 1.08 &&
          part.frames[a.index].end >= b.time - 0.09));
    if (!flowing && after + until > 0.49) {
      const f = after < until ? a : b;
      const u = ease(Math.min(after, until) / 0.182);
      const end = sample(f, after < until ? 1 : -1, bridge);
      const rest = idle(mix(part.kind === 'bass' ? 0.119 : 0.092, near, bridge));
      return {
        tip: end.tip.lerp(rest.tip, u),
        swing: end.swing * (1 - u),
        stroke: end.stroke * (1 - u),
        mute: f.palm * (1 - u),
        bridge,
        pressure: end.pressure * (1 - u),
        size: f.span * (1 - u),
        rake: f.rake * (1 - u),
      };
    }
    const w = ease(after / (after + until));
    const arc = 4 * w * (1 - w);
    const palm = mix(a.palm, b.palm, w);
    const repeated = a.dir === b.dir;
    const swing = mix(-a.dir * a.arc, b.dir * b.arc, w);
    const drive = mix(a.rotation, b.rotation, w);
    // During same-side turns allow a little extra follow-through. The
    // opposite return clears every string, including for repeated mutes.
    const extra = repeated ? 0 : -a.dir * arc * Math.min(0.005, (after + until) * 0.04);
    const ax = along(a, bridge),
      bx = along(b, bridge);
    const x = mix(ax, bx, w) + (0.002 + 0.001 * (1 - palm)) * arc;
    const y = mix(
      centre(a, ax - 0.29 * a.rotation * a.dir * a.arc),
      centre(b, bx + 0.29 * b.rotation * b.dir * b.arc),
      w,
    );
    const z = mix(high(a), high(b), w) + arc * (repeated ? 0.008 - 0.004 * palm : 0.0035);
    return pose(
      x,
      y,
      z,
      swing + extra,
      drive,
      palm,
      0.56 * mix(a.strength, b.strength, w) * (1 - 0.58 * arc),
      mix(a.span, b.span, w),
      mix(a.rake, b.rake, w),
      bridge,
    );
  };
}

export type StrokePose = ReturnType<ReturnType<typeof pickLane>>;
