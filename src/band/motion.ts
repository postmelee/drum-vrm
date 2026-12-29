import { v, type V } from './space';
import { at, before, ease, mix, sat, type TabPart, type HandFrame, type StringNote } from './model';
import { stringY, type StringContact } from './gear';

export const fretX = (scale: number, fret: number) => scale * 2 ** (-fret / 12);
export function behindWire(scale: number, fret: number) {
  const x = fretX(scale, fret);
  return x + Math.min(0.006, (fretX(scale, fret - 1) - x) * 0.26);
}
function displacement(n: StringNote, u: number, age: number, strings: number, vibratoDirection: number) {
  let semitones = 0;
  if (n.bend.length) {
    const k = Math.max(
      0,
      before(n.bend, u, p => p[0]),
    );
    const [p, a] = n.bend[k],
      [q, b] = n.bend[k + 1] ?? n.bend[k];
    semitones = mix(a, b, ease((u - p) / Math.max(q - p, 1e-6)));
  }
  return (
    (n.string <= strings / 2 ? -1 : 1) * 0.004 * semitones +
    (n.vibrato ? vibratoDirection * 0.0014 * Math.sin(age * 32) * ease(age / 0.06) : 0)
  );
}
export function timeIn(frames: HandFrame[], t: number) {
  const i = Math.max(0, before(frames, t, at)),
    a = frames[i],
    b = frames[i + 1] ?? a;
  const gap = b.time - a.time;
  const shift = Math.abs(a.position - b.position);
  const legato = b.notes.some(n => n.legato);
  const slide = a.notes.some(n => n.slide === 1 || n.slide === 2);
  const rest = Math.max(0, b.time - a.end);
  const releaseSlide = a.notes.some(n => n.slide === 3 || n.slide === 4);
  // A long rest gives the wrist time to return from the end of a slide.
  // Finish the change at the next attack, without drifting for the whole gap.
  const relaxed =
    Math.min(rest, 0.52, 0.19 + 0.043 * shift + (releaseSlide ? 0.115 : 0)) * ease((rest - 0.1) / 0.32);
  const window = Math.max(relaxed, Math.min(gap * 0.68, (legato ? 0.053 : 0.08) + Math.min(0.24, 0.023 * shift)));
  const begin = slide ? a.time + 0.5 * Math.min(gap, a.end - a.time) : b.time - window;
  const move = b === a ? 0 : ease((t - begin) / Math.max(0.001, b.time - begin));
  const press = t >= a.time && t < a.end;
  const weight = 1 - ease(Math.min(Math.max(a.time - t, t - a.end), Math.max(b.time - t, t - b.end)) / 0.45);
  return { i, a, b, move, press, weight };
}

interface Point {
  tip: V;
  barre: number;
  pressed: boolean;
  first: number;
  last: number;
}
function stops(frame: HandFrame, t: number, part: TabPart, scale: number, handWidth: number) {
  const { notes, time, end } = frame;
  const u = sat((t - time) / Math.max(0.001, end - time));
  const fingers: Point[] = [];
  const contacts: StringContact[] = [];
  const distance = (f: number) => behindWire(scale, f + part.capo);
  const offset = part.strings / 2 + 0.5;
  // Roll a double-stop as a unit even when it straddles the board centre.
  // Alternating directions there would have the same hand pulling apart.
  const vibrato = notes.filter(n => n.vibrato && n.fret > 0);
  const direction = vibrato.reduce((sum, n) => sum + n.string - offset, 0) <= 0 ? -1 : 1;
  for (const n of notes) {
    const bend = n.fret && !n.dead ? displacement(n, u, t - time, part.strings, direction) : 0;
    const fret = n.fret || (n.dead ? frame.position : 0);
    let x = fret ? distance(fret) : fretX(scale, part.capo);
    // AlphaTab's simple slide spans three semitones and one quarter of
    // the note. A low entrance may only use the available fretboard.
    if (n.into && fret)
      x = distance(mix(Math.min(36 - part.capo, Math.max(1, fret - 3 * n.into)), fret, ease(u / 0.25)));
    if ((n.slide === 3 || n.slide === 4) && u >= 0.75)
      x = distance(
        mix(fret, Math.min(36 - part.capo, Math.max(1, fret + (n.slide === 3 ? 3 : -3))), ease((u - 0.75) / 0.25)),
      );
    // Stagger fingers sharing a fret, leaving the full barre in one line.
    if (n.finger >= 1 && !n.dead && fret) {
      const adjacent = notes.filter(k => k.fret === n.fret && k.finger > 0 && !k.dead);
      const rank = Array.from(new Set(adjacent.map(k => k.finger))).sort((a, b) => a - b);
      if (rank.length > 1) {
        const p = fret + part.capo;
        const clearance = Math.max(0.001, (fretX(scale, p - 1) - fretX(scale, p)) * 0.64);
        const span = Math.min(0.009 * (rank.length - 1), clearance);
        x += span * (0.77 - rank.indexOf(n.finger) / (rank.length - 1));
      }
    }
    contacts.push({
      string: n.string,
      x,
      bend,
      dead: n.dead,
      amplitude: n.dead
        ? 0
        : 0.0012 *
          Math.exp(-Math.max(0, t - time) * (n.palm ? 35 : 9)) *
          Math.sin((t - time) * (130 + 23 * n.string)),
    });
  }
  for (let f = 1; f <= 4; f++) {
    const assigned = notes.filter(n => n.finger === f);
    const first = Math.min(...assigned.map(n => n.string)),
      last = Math.max(...assigned.map(n => n.string));
    const idx = notes.findIndex(n => n.finger === f && n.string === first);
    const active = idx !== -1,
      c = contacts[idx];
    const x = active ? c.x : distance(frame.position + f - 1);
    const y = stringY(part.strings, active ? first : offset, x, scale) + (c?.bend ?? 0);
    const barre = assigned.length > 1 ? y - stringY(part.strings, last, x, scale) : 0;
    const z = active ? (notes[idx].dead ? 0.007 : 0.0035) : 0.022 + 0.005 * Math.abs(f - 2);
    fingers.push({ tip: v(x, y, z), barre, pressed: active, first, last });
  }
  const xs = fingers.flatMap(({ pressed, tip }, i) => (pressed ? [tip.x - ((1.5 - i) * handWidth) / 3] : []));
  const center = xs.length ? (Math.min(...xs) + Math.max(...xs)) * 0.5 : distance(frame.position + 1.45);
  const heights = fingers.flatMap(p => (p.pressed ? [p.tip.y] : []));
  const reach = heights.length ? Math.max(...heights) : 0;
  // Park spare fingertips over nearby strings instead of reaching across a new position.
  fingers.forEach(({ tip, pressed }, i) => {
    if (!pressed) {
      tip.x = mix(tip.x, center + ((1.5 - i) * handWidth) / 3, 0.63);
      tip.y = reach * 0.48 - (i - 1.5) * 0.002;
    }
  });
  // Transfer the common excursion of a bend to the wrist. Keep the
  // individual differences (for example an anchored note) in the digits.
  const bends = contacts.filter((_, i) => notes[i].finger > 0).map(c => c.bend);
  const shared = bends.reduce((a, b) => a + b, 0) / Math.max(1, bends.length);
  return { fingers, center, reach, contacts, shared };
}

export function fretting(part: TabPart, scale: number, t: number, handWidth: number) {
  const { a, b, move, press } = timeIn(part.frames, t);
  const prev = stops(a, t, part, scale, handWidth),
    next = stops(b, b.time, part, scale, handWidth);
  const lift = 4 * move * (1 - move);
  const fingers = prev.fingers.map((p, i) => {
    const q = next.fingers[i];
    const slide = a.notes.some(n => n.finger === i + 1 && (n.slide === 1 || n.slide === 2));
    const held = p.pressed && q.pressed && p.first === q.first && Math.abs(p.tip.x - q.tip.x) < 0.001;
    const tip = p.tip.clone().lerp(q.tip, move);
    if (!slide && !held) tip.z += 0.014 * lift;
    const idle = a === b ? Math.max(a.time - t, t - a.end) : Math.max(a.time - t, Math.min(t - a.end, b.time - t));
    if (!press) tip.z += 0.01 * ease(idle / 0.12);
    return {
      tip,
      barre: mix(p.barre, q.barre, move),
      pressed: p.pressed && press && (slide || held || move < 0.002),
      load: mix(+p.pressed, +q.pressed, move),
      first: p.first,
      last: p.last,
    };
  });
  const contacts = press ? prev.contacts : [];
  // Contact pressure is separate from attack timing. A hand changing
  // position lets go of the old fret, crosses in the air, then seats
  // the next wire. Lifting a barre can retain its first bearing point.
  const departure = sat(1 - move / 0.06);
  const arrival = 1 - sat((1 - move) / 0.066) ** 2;
  const retained = (n: StringNote) => {
    if (n.finger <= 0 || !fingers[n.finger - 1].pressed) return false;
    const source = prev.fingers[n.finger - 1],
      dest = next.fingers[n.finger - 1];
    return !move || n.slide === 1 || n.slide === 2 || (source.first === dest.first && n.string <= dest.last);
  };
  for (const c of contacts) {
    const n = a.notes.find(n => n.string === c.string)!;
    if (move > 0 && n.finger > 0) {
      const dest = b.notes.find(k => k.string === c.string && k.finger === n.finger);
      if (!retained(n)) {
        c.load = departure;
        c.amplitude *= departure;
        c.bend *= departure;
      } else if (dest && dest.dead !== n.dead) {
        c.seat = n.dead ? move : 1 - move;
        c.dead = false;
        c.amplitude *= c.seat;
      }
    }
    if (n.finger < 1) continue;
    const finger = fingers[n.finger - 1];
    if (n.slide === 1 || n.slide === 2) c.x = finger.tip.x;
    // Keep the displaced wire at the pad as a hold releases into the
    // next stroke or prepares the next bend.
    if (finger.pressed && n.string === finger.first && move > 0)
      c.bend = finger.tip.y - stringY(part.strings, n.string, c.x, scale);
  }
  if (arrival > 0 && t < b.time && (press || b.time - t < 0.04)) {
    for (const target of next.contacts) {
      const dest = b.notes.find(n => n.string === target.string)!;
      if (dest.finger < 1) continue;
      const current = a.notes.find(n => n.string === target.string);
      if (current && retained(current)) continue;
      const prior = contacts.findIndex(c => c.string === target.string);
      // Approach silently. The next attack alone starts the vibration.
      const landing = {
        ...target,
        landingFinger: dest.finger,
        amplitude: 0,
        bend: target.bend * arrival,
        load: arrival,
      };
      if (prior === -1) contacts.push(landing);
      else contacts[prior] = landing;
    }
  }
  const heldStrings = a.notes.filter(retained).map(n => n.string);
  return {
    fingers,
    heldStrings,
    center: mix(prev.center, next.center, move),
    reach: mix(prev.reach, next.reach, move),
    shared: mix(prev.shared, next.shared, move),
    contacts,
  };
}

function strum(part: TabPart, scale: number, f: HandFrame) {
  const attack = f.notes.filter(n => !n.legato && !n.tie);
  const from = Math.min(...attack.map(n => n.string)),
    to = Math.max(...attack.map(n => n.string));
  const muted = attack.some(n => n.palm || n.dead);
  const x = muted ? 0.048 : part.kind === 'bass' ? 0.134 : 0.105;
  const y = (n: number) => stringY(part.strings, n, x, scale);
  const half = (y(from) - y(to)) * 0.5;
  const arc = half + (muted ? 0.007 : part.kind === 'bass' ? 0.009 : 0.011);
  return {
    time: f.time,
    x,
    y: (y(from) + y(to)) * 0.5,
    arc,
    dir: f.pick,
    muted,
    width: Math.min(0.037, 0.011 + half * 0.86),
  };
}

/** Analytic attack-centred sweep. Upstrokes and downstrokes traverse opposite
 * arcs, lifting clear before a repeated downstroke. No new pick for a slur. */
export function pickLane(part: TabPart, scale: number) {
  const strikes = part.frames
    .filter(f => f.pick !== 0 && f.notes.some(n => !n.legato && !n.tie))
    .map(f => strum(part, scale, f));
  return (t: number) => {
    if (!strikes.length) return { tip: v(0.09, 0, 0.01), roll: 0, mute: 0 };
    const i = before(strikes, t, at);
    const a = strikes[Math.max(0, i)],
      b = strikes[Math.min(strikes.length - 1, i + 1)];
    const da = i < 0 ? Infinity : t - a.time,
      db = i === strikes.length - 1 ? Infinity : b.time - t;
    const tail = Math.min(a.width, (b.time - a.time) * 0.34 || a.width);
    const lead = Math.min(b.width, (b.time - a.time) * 0.34 || b.width);
    if (da <= tail || db <= lead) {
      const f = da <= tail ? a : b,
        u = (t - f.time) / (da <= tail ? tail : lead);
      const offset = -f.dir * Math.sin(u * Math.PI * 0.5);
      // Keep the leading edge below the outermost courses of a wide chord.
      // Smooth the return at both ends of the arc to avoid a depth jerk.
      const depth = -0.0016 + 0.0076 * ease((Math.abs(u) - 0.66) / 0.34);
      return { tip: v(f.x, f.y + f.arc * offset, depth), roll: offset * 0.31, mute: +f.muted };
    }
    const gap = b.time - a.time - tail - lead;
    const local = da - tail;
    const pause = gap > 0.38 || !Number.isFinite(da + db);
    const w = pause ? ease(1 - (db - lead) / 0.16) : ease(local / gap);
    const arc = 4 * w * (1 - w),
      sweep = mix(-a.dir, b.dir, w);
    const wait = pause ? Math.min(ease(local / 0.18), ease((db - lead) / 0.16)) : 0;
    const y = mix(a.y - a.dir * a.arc, b.y + b.dir * b.arc, w);
    return {
      tip: v(mix(a.x, b.x, w) + arc * 0.009, mix(y, 0.028, wait), 0.006 + 0.012 * arc + 0.018 * wait),
      roll: mix(sweep * 0.31, 0.13, wait),
      mute: mix(+a.muted, +b.muted, w),
    };
  };
}

/** Reserve arm reach across a position change. A guitar has inertia, so
 * it should settle before a quick slide pulls the wrist towards the nut.
 * A symmetric speed envelope is independent of seeks and playback rate. */
export function supportCurve(duration: number, need: (t: number) => number) {
  const rate = 60,
    maxStep = 0.21 / rate;
  const count = 1 + Math.ceil(duration * rate);
  const required = Float64Array.from({ length: count }, (_, i) => need(i / rate));
  for (let i = 1; i < count; i++) required[i] = Math.max(required[i], required[i - 1] - maxStep);
  for (let i = count - 2; i >= 0; i--) required[i] = Math.max(required[i], required[i + 1] - maxStep);
  // Smooth the change of direction at the peak. The 32 mm reserve covers
  // the resulting small (<8 mm) loss of support at an isolated maximum.
  const width = 5;
  const support = required.map((_, i) => {
    let value = 0;
    for (let k = -width; k <= width; k++)
      value += required[Math.max(0, Math.min(count - 1, i + k))] * (width + 1 - Math.abs(k));
    return value / (width + 1) ** 2;
  });
  return (time: number) => {
    const at = Math.max(0, Math.min(count - 1, time * rate));
    const i = Math.floor(at);
    return mix(support[i], support[Math.min(count - 1, i + 1)], at - i);
  };
}

/** A pick crossing a gap between two stopped courses also sweeps an
 * unwritten string. Rest a free pad lightly on that string if the hand
 * has room. This creates no score event, sound, pick or displayed note. */
export function dampSkipped(part: TabPart) {
  const touches: { string: number; finger: number }[][] = [];
  const frames = part.frames.map(frame => {
    const held = frame.notes;
    const notes = held.slice();
    const struck = held.filter(n => !n.tie && !n.legato).sort((a, b) => a.string - b.string);
    const gaps: { string: number; finger: number }[] = [];
    for (let i = 1; i < struck.length; i++) {
      const a = struck[i - 1],
        b = struck[i];
      for (let string = a.string + 1; string < b.string; string++) {
        if (held.some(n => n.string === string)) continue;
        const gap = { string, finger: 0 };
        gaps.push(gap);
        if (
          b.string !== a.string + 2 ||
          !a.fret ||
          !b.fret ||
          a.dead ||
          b.dead ||
          a.finger === b.finger ||
          a.bend.length ||
          b.bend.length
        )
          continue;
        const [low, high] = a.finger < b.finger ? [a, b] : [b, a];
        if (high.fret <= low.fret || high.fret - low.fret > 4) continue;
        const free = (finger: number) => finger > 0 && !notes.some(n => n.finger === finger);
        // Prefer the finger between an octave pair. If both digits are
        // adjacent, rest an earlier finger one fret behind the lower note.
        const finger = [low.finger + 1, high.finger - 1, low.finger - 1].find(f => f < high.finger && free(f));
        if (!finger) continue;
        const fret =
          finger < low.finger
            ? low.fret - 1
            : Math.round(mix(low.fret, high.fret, (finger - low.finger) / (high.finger - low.finger)));
        if (fret <= 0) continue;
        gap.finger = finger;
        notes.push({
          string,
          fret,
          finger,
          dead: true,
          tie: false,
          legato: false,
          slide: 0,
          hammer: false,
          palm: false,
          bend: [],
          vibrato: false,
          into: 0,
        });
      }
    }
    touches.push(gaps);
    return notes.length === held.length ? frame : { ...frame, notes };
  });
  return { posePart: { ...part, frames }, touches };
}
