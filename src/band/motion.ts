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
      before(n.bend, u, (p) => p[0]),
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
// A change of barre is also a change of wrist bearing, even when the
// hand stays at the same fret. Reserve time for that rotation.
function barKey(frame: HandFrame) {
  let key = 0;
  for (const n of frame.notes) {
    if (n.finger <= 0) continue;
    // A short stop opening into a longer barre on the same finger
    // changes the hand's bearing too. Reserve one count per course.
    if (frame.notes.some((m) => m !== n && m.finger === n.finger)) key += 1 << (4 * (n.finger - 1));
  }
  return key;
}

export function timeIn(frames: HandFrame[], t: number) {
  const i = Math.max(0, before(frames, t, at)),
    a = frames[i],
    b = frames[i + 1] ?? a;
  const gap = b.time - a.time;
  const shift = Math.abs(a.position - b.position);
  const legato = b.notes.some((n) => n.legato);
  const tap =
    legato && a.notes.some((n) => n.hammer && b.notes.some((m) => m.string === n.string && m.legato));
  const shortTouch = a.notes.length > 0 && a.notes.every((n) => n.dead);
  const slide = a.notes.some((n) => n.slide === 1 || n.slide === 2);
  const rest = Math.max(0, b.time - a.end);
  const releaseSlide = a.notes.some((n) => n.slide === 3 || n.slide === 4);
  // A long rest gives the wrist time to return from the end of a slide.
  // Finish the change at the next attack, without drifting for the whole gap.
  const relaxed =
    Math.min(rest, 0.52, 0.19 + 0.043 * shift + (releaseSlide ? 0.115 : 0)) * ease((rest - 0.1) / 0.32);
  // The position number alone misses a complete exchange of digits
  // across the neck, including a first stop after an open bass note.
  const digits = (f: HandFrame) =>
    f.notes.reduce((mask, n) => (n.finger > 0 ? mask | (1 << n.finger) : mask), 0);
  const swap = digits(a) !== digits(b);
  const spread = (f: HandFrame) => {
    const held = f.notes.filter((n) => n.finger > 0);
    return held.reduce((sum, n) => sum + n.string, 0) / Math.max(1, held.length);
  };
  const travel =
    !legato && swap
      ? 0.112 + 0.043 * ease(Math.abs(spread(a) - spread(b)) / 3) + 0.011 * Math.min(5, shift)
      : 0;
  const window = Math.max(
    relaxed,
    // Prepare a hammer while the first note is still held. A short
    // dead stroke can release its fingers earlier than a ringing chord.
    tap ? Math.min(gap * 0.55, 0.103) : 0,
    shortTouch && swap ? Math.min(gap * 0.84, 0.102) : 0,
    Math.min(0.68 * gap, travel),
    Math.min(gap * 0.78, barKey(a) !== barKey(b) ? 0.168 + Math.min(0.14, 0.021 * shift) : 0),
    Math.min(gap * 0.68, (legato ? 0.053 : 0.08) + Math.min(0.24, 0.023 * shift)),
  );
  // A strum centres on the written time. Seat the next grip before the
  // first course passes the blade, including the outer strings of a barre.
  const chord = b.pick && b.notes.filter((n) => !n.tie && !n.legato).length > 1;
  const ahead = chord && !slide && !releaseSlide ? Math.min(0.033, 0.18 * gap) : 0;
  const begin = slide
    ? a.time + 0.5 * Math.min(gap, a.end - a.time)
    : b.time - window - Math.min(ahead, Math.max(0, gap * 0.72 - window));
  const duration = Math.max(0.001, b.time - ahead - begin);
  const phase = b === a ? 0 : sat((t - begin) / duration);
  const move = ease(phase);
  const press = t >= a.time && t < a.end;
  const weight = 1 - ease(Math.min(Math.max(a.time - t, t - a.end), Math.max(b.time - t, t - b.end)) / 0.45);
  return { i, a, b, move, press, weight, duration, phase, ahead, slide };
}

interface Point {
  tip: V;
  fret?: number;
  barre: number;
  pressed: boolean;
  first: number;
  last: number;
}
// A lower stopped finger can stay on the same course below a hammer-on.
// This is a support point behind the sounding length, never a second note.
export function hammerSupport(source: HandFrame | undefined, frame: HandFrame) {
  if (!source || source.end < frame.time - 0.001) return;
  for (const n of source.notes) {
    if (!n.hammer || n.dead || n.finger < 1 || !n.fret || n.slide || n.bend.length || n.vibrato) continue;
    if (
      source.notes.some((m) => m !== n && m.finger === n.finger) ||
      frame.notes.some((m) => m.finger === n.finger)
    )
      continue;
    const dest = frame.notes.find((m) => m.legato && n.string === m.string);
    if (
      !dest ||
      dest.dead ||
      dest.finger <= n.finger ||
      dest.fret <= n.fret ||
      dest.fret - n.fret > dest.finger - n.finger + 1
    )
      continue;
    return n;
  }
}
// The selected physical neck can be shorter than the input format limit.
type FretboardPart = TabPart & { boardFrets?: number };

function stops(
  frame: HandFrame,
  t: number,
  part: FretboardPart,
  scale: number,
  handWidth: number,
  source?: HandFrame,
) {
  const { notes, time, end } = frame;
  const u = sat((t - time) / Math.max(0.001, end - time));
  const fingers: Point[] = [];
  const contacts: StringContact[] = [];
  const distance = (f: number) => behindWire(scale, f + part.capo);
  // A simple slide has no written destination. Limit a chord's travel
  // as a unit so the outer finger cannot slide past a neighbour at the
  // nut. Independent directions and linked slides keep their own paths.
  const slideEdge = (fret: number, field: 'into' | 'slide', code: number) => {
    const lower = field === 'into' ? code === 1 : code === 4;
    let travel = 3;
    for (const n of notes) {
      if (n[field] !== code) continue;
      const stop = n.fret || (n.dead ? frame.position : 0);
      if (stop)
        travel = Math.min(travel, Math.max(0, lower ? stop - 1 : (part.boardFrets ?? 36) - part.capo - stop));
    }
    return fret + (lower ? -travel : travel);
  };
  const offset = part.strings / 2 + 0.5;
  // Roll a double-stop as a unit even when it straddles the board centre.
  // Alternating directions there would have the same hand pulling apart.
  const vibrato = notes.filter((n) => n.vibrato && n.fret > 0);
  const direction = vibrato.reduce((sum, n) => sum + n.string - offset, 0) <= 0 ? -1 : 1;
  for (const n of notes) {
    const bend = n.fret && !n.dead ? displacement(n, u, t - time, part.strings, direction) : 0;
    const fret = n.fret || (n.dead ? frame.position : 0);
    let position = fret;
    // AlphaTab's simple slide spans three semitones and one quarter of
    // the note. A low entrance may only use the available fretboard.
    if (n.into && fret) position = mix(slideEdge(fret, 'into', n.into), fret, ease(u / 0.25));
    if ((n.slide === 3 || n.slide === 4) && fret && u >= 0.75)
      position = mix(fret, slideEdge(fret, 'slide', n.slide), ease((u - 0.75) / 0.25));
    let x = position ? distance(position) : fretX(scale, part.capo);
    // Stagger fingertips within the moving fret, including light damping
    // contacts. A single finger spanning several strings stays in one line.
    if (n.finger >= 1 && fret) {
      const adjacent = notes.filter(
        (k) => (k.fret || (k.dead ? frame.position : 0)) === fret && k.finger > 0,
      );
      const rank = Array.from(new Set(adjacent.map((k) => k.finger))).sort((a, b) => a - b);
      if (rank.length > 1) {
        const wire = fretX(scale, position + part.capo);
        const gap = fretX(scale, position + part.capo - 1) - wire;
        const span = Math.min(Math.min(0.015, handWidth * 0.37) * (rank.length - 1), gap * 0.77);
        const nearest = Math.max(x - 0.17 * span, Math.min(x, wire + 0.003));
        // Leave space for a neighbouring grip near the nut-side wire.
        const crowded = notes.some((k) => k.fret === fret - 1 && k.finger > 0);
        // On short frets, reserve room on both sides of the lower stop.
        // Splitting the distance leaves a diagonal between adjacent pads.
        const lane = distance(position - 1) - nearest;
        const room = crowded
          ? Math.min(span, Math.max(lane / rank.length, lane - Math.max(0.0115, handWidth * 0.26)))
          : Math.min(span, wire + gap * 0.92 - nearest);
        x = nearest + room * (1 - rank.indexOf(n.finger) / (rank.length - 1));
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
    const assigned = notes.filter((n) => n.finger === f);
    const first = Math.min(...assigned.map((n) => n.string)),
      last = Math.max(...assigned.map((n) => n.string));
    const idx = notes.findIndex((n) => n.finger === f && n.string === first);
    const active = idx !== -1,
      c = contacts[idx];
    const x = active ? c.x : distance(frame.position + f - 1);
    const y = stringY(part.strings, active ? first : offset, x, scale) + (c?.bend ?? 0);
    const barre = assigned.length > 1 ? y - stringY(part.strings, last, x, scale) : 0;
    const z = active && notes[idx].dead ? 0.007 : 0.0035;
    const firstNote = notes[idx];
    const fret =
      firstNote && !firstNote.dead && !firstNote.into && !firstNote.slide ? firstNote.fret : undefined;
    fingers.push({ tip: v(x, y, z), fret, barre, pressed: active, first, last });
  }
  const support = hammerSupport(source, frame);
  if (support) {
    const x = distance(support.fret),
      y = stringY(part.strings, support.string, x, scale);
    fingers[support.finger - 1] = {
      tip: v(x, y, 0.0035),
      barre: 0,
      pressed: true,
      first: support.string,
      last: support.string,
    };
  }
  const xs = fingers.flatMap(({ pressed, tip }, i) => (pressed ? [tip.x - ((1.5 - i) * handWidth) / 3] : []));
  const center = xs.length ? (Math.min(...xs) + Math.max(...xs)) * 0.5 : distance(frame.position + 1.45);
  const heights = fingers.flatMap((p) => (p.pressed ? [p.tip.y] : []));
  const reach = heights.length ? Math.max(...heights) : 0;
  // Relax around the actual grip. Spread one knuckle width from the
  // nearest stopped finger, or share the space between two anchors.
  const pitch = handWidth / 3;
  const anchors = fingers.flatMap((f, i) => (f.pressed ? [i] : []));
  fingers.forEach(({ tip, pressed }, i) => {
    if (pressed) return;
    const left = anchors.filter((j) => j < i).at(-1);
    const right = anchors.find((j) => j > i);
    const base = center + (1.5 - i) * pitch;
    let aim = base,
      lift = 0;
    if (left != null && right != null) {
      const step = (fingers[left].tip.x - fingers[right].tip.x) / (right - left);
      aim = fingers[left].tip.x - (i - left) * step;
      // A cramped gap calls for a higher curl above the loaded pads.
      lift = 0.022 * ease(1 - step / pitch);
    } else if (left != null) aim = fingers[left].tip.x - (i - left) * pitch * 1.07;
    else if (right != null) aim = fingers[right].tip.x + (right - i) * pitch * 1.07;
    const clamped = Math.min(base + pitch * 0.65, Math.max(base - pitch * 0.65, aim));
    tip.x = mix(mix(tip.x, base, 0.63), clamped, 0.71) + [0.0025, 0, 0, -0.002][i];
    if (left == null && right != null) tip.x = Math.max(tip.x, fingers[right].tip.x + (right - i) * pitch);
    if (right == null && left != null) tip.x = Math.min(tip.x, fingers[left].tip.x - (i - left) * pitch);
    tip.y = reach * 0.44 - [0.006, 0.004, 0.0075, 0.015][i];
    tip.z = [0.014, 0.0137, 0.013, 0.014][i] + lift;
  });
  // Transfer the common excursion of a bend to the wrist. Keep the
  // individual differences (for example an anchored note) in the digits.
  const bends = contacts.filter((_, i) => notes[i].finger > 0).map((c) => c.bend);
  const shared = bends.reduce((a, b) => a + b, 0) / Math.max(1, bends.length);
  let index = 0;
  fingers.forEach((p, i) => {
    if (p.barre > fingers[index].barre) index = i;
  });
  const bar = { index, center, tip: fingers[index].tip, flat: ease((fingers[index].barre - 0.002) / 0.01) };
  return { fingers, center, reach, contacts, shared, bar };
}

// Let free digits prepare first. Release the moving pad just before
// travelling and lead the strum with the fingers it will reach first.
// A held stop and a connected slide always follow the wrist clock.
function transition(p: Point, q: Point, i: number, part: TabPart, clock: ReturnType<typeof timeIn>) {
  const { a, b, phase, move, duration } = clock;
  const slide = a.notes.some((n) => n.finger === i + 1 && (n.slide === 1 || n.slide === 2));
  // Staggering two fingertips within a fret moves the resting point as a
  // neighbour joins or leaves. Roll the pad along the same stopped string.
  const held =
    p.pressed &&
    q.pressed &&
    p.first === q.first &&
    ((p.fret !== undefined && p.fret === q.fret) || Math.abs(p.tip.x - q.tip.x) < 0.001);
  if (slide || held || (!p.pressed && !q.pressed))
    return { progress: move, height: 0, anchor: held || slide };
  const guide = p.pressed && q.pressed && p.first === q.first;
  const hammer = b.notes.some((n) => n.finger === i + 1 && n.legato);
  const across =
    q.pressed && b.pick
      ? (b.pick > 0 ? q.first - 1 : part.strings - q.last) / Math.max(1, part.strings - 1)
      : 0;
  const chord = b.notes.filter((n) => !n.tie && !n.legato).length > 1;
  // Release the outside finger early when a neighbour remains planted
  // on the same fret. A whole-hand mute can release as a single unit.
  const together = p.pressed && (a.notes.every(n => n.dead) ||
    a.notes.some(n => n.finger > 0 && n.finger < i + 1 && n.fret === p.fret));
  const delay = hammer
    ? 0.22
    : p.pressed
      ? Math.min(0.22, (together ? 0.002 : 0.004 + 0.003 * i) / duration)
      : Math.min(0.12, (0.002 * i) / duration);
  const lead = !hammer && q.pressed && chord ? Math.min(0.14, (0.001 + 0.009 * (1 - across)) / duration) : 0;
  // On a large shift the whole hand travels as one. A finger must not
  // reach the target while the wrist is still several frets behind.
  const freedom = 1 - 0.87 * ease((Math.abs(b.position - a.position) - 1) / 4);
  const progress = ease((phase - delay * freedom) / (1 - (delay + lead) * freedom));
  // Use a low guide lift along a string and a higher arc between courses.
  // A parked finger is already clear of the wires.
  const crossing = Math.abs(p.tip.y - q.tip.y);
  const arc = p.pressed && q.pressed ? (guide ? 0.0045 : 0.007 + 0.005 * ease(crossing / 0.024)) : 0.002;
  return { progress, height: 4 * progress * (1 - progress) * arc, anchor: false };
}

// Near full extension the square of the bend angle is proportional to
// the distance left before a finger is straight. Interpolate its square
// root, keeping a small curl through the transfer. Both endpoints are
// free of this guard so the measured pad contacts stay unchanged.
export function travelReserve(from: number, to: number, phase: number) {
  const p = sat(phase);
  const opening = mix(Math.sqrt(from), Math.sqrt(to), p);
  const weight = ease(Math.min(p, 1 - p) / 0.08);
  const curl = Math.min(0.014, Math.max(0, opening * opening - 0.001));
  return Math.max(0.0035 * 4 * p * (1 - p), weight * curl);
}

// Index through little finger are numbered 0 to 3 here. Leave room
// beside a loaded ring finger, especially as the little finger curls.
// A full barre stays parallel to the fret regardless of its neighbours.
export function fretPole(index: number, finger: { load: number; roll: number }, ringLoad: number) {
  const { load, roll } = finger;
  const spread = index === 3 ? ringLoad * (0.25 + 0.75 * load) : 0;
  const fan = (0.09 * (1.5 - index) - 0.04 * spread) * (1 - roll);
  return v(0.02 + fan + roll, 0.25, 1 - roll * 0.92);
}

export function fretting(part: FretboardPart, scale: number, t: number, handWidth: number) {
  const clock = timeIn(part.frames, t);
  const { a, b, press } = clock;
  // Only the left-hand shape changes in the quiet part of a long rest.
  // Exchange grips while the fingers are parked, so the old release
  // slide never reappears on the way back to the strings.
  const rest = b.time - a.end;
  const parking = !clock.slide && t >= a.end && rest > 1.42;
  const releaseDelay = 0.08,
    releaseDuration = 0.54;
  const prepareDelay = 0.065,
    prepareDuration = 0.45;
  const lead = prepareDelay + prepareDuration;
  const transfer = Math.min(0.48, rest - releaseDelay - releaseDuration - lead);
  const move = parking ? ease(1 - (b.time - t - lead) / transfer) : clock.move;
  const previous = part.frames[clock.i - 1];
  const prev = stops(a, t, part, scale, handWidth, previous),
    next = stops(b, b.time, part, scale, handWidth, a === b ? previous : a);
  const idle = a === b ? Math.max(a.time - t, t - a.end)
    : Math.max(a.time - t, Math.min(t - a.end, b.time - t - clock.ahead));
  const release = press ? 0 : 0.008 * ease(idle / 0.12);
  const fingers = prev.fingers.map((p, i) => {
    const q = next.fingers[i];
    const { progress, height, anchor } = parking
      ? { progress: move, height: 0, anchor: false }
      : transition(p, q, i, part, clock);
    const tip = p.tip.clone().lerp(q.tip, progress);
    tip.z += height;
    if (!anchor && p.pressed && q.pressed && p.first !== q.first) {
      // Clear the previous string before the lateral transfer. Approach
      // nearly vertically, especially when skipping multiple courses.
      tip.y = mix(p.tip.y, q.tip.y, ease(progress));
    }
    tip.z += release * mix(+p.pressed, +q.pressed, progress);
    // Keep a two-string stop arched until the index has to lie flat.
    const roll = (p: Point) => ease((p.barre - 0.002) / 0.011);
    return {
      tip,
      barre: mix(p.barre, q.barre, move),
      roll: mix(roll(p), roll(q), move),
      straight: mix(Math.min(0.012, p.barre), Math.min(0.012, q.barre), move),
      pressed: p.pressed && press && (anchor || progress < 0.002),
      progress,
      load: mix(+p.pressed, +q.pressed, progress),
      first: p.first,
      last: p.last,
    };
  });
  const contacts = press ? prev.contacts : [];
  // Contact pressure is separate from attack timing. A hand changing
  // position lets go of the old fret, crosses in the air, then seats
  // the next wire. Lifting a barre can retain its first bearing point.
  const retained = (n: StringNote) => {
    if (n.finger <= 0 || !fingers[n.finger - 1].pressed) return false;
    const source = prev.fingers[n.finger - 1],
      dest = next.fingers[n.finger - 1];
    return !move || n.slide === 1 || n.slide === 2 || (source.first === dest.first && n.string <= dest.last);
  };
  for (const c of contacts) {
    const n = a.notes.find((n) => n.string === c.string)!;
    if (move > 0 && n.finger > 0) {
      const dest = b.notes.find((k) => k.string === c.string && k.finger === n.finger);
      if (!retained(n)) {
        const departure = sat(1 - Math.max(move, fingers[n.finger - 1].progress) / 0.06);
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
    if (n.slide === 1 || n.slide === 2 || (move > 0 && retained(n))) c.x = finger.tip.x;
    // Keep the displaced wire at the pad as a hold releases into the
    // next stroke or prepares the next bend.
    if (finger.pressed && n.string === finger.first && move > 0)
      c.bend = finger.tip.y - stringY(part.strings, n.string, c.x, scale);
  }
  if (clock.move > 0 && t < b.time && (press || b.time - t < 0.04)) {
    for (const target of next.contacts) {
      const dest = b.notes.find((n) => n.string === target.string)!;
      if (dest.finger < 1) continue;
      const j = dest.finger - 1;
      const progress = parking
        ? transition(prev.fingers[j], next.fingers[j], j, part, clock).progress
        : fingers[j].progress;
      const arrival = 1 - sat((1 - progress) / 0.066) ** 2;
      if (arrival <= 0) continue;
      const current = a.notes.find((n) => n.string === target.string);
      const prior = contacts.findIndex((c) => c.string === target.string);
      if (current && retained(current)) {
        if (
          prior >= 0 &&
          current.hammer &&
          dest.legato &&
          dest.fret > current.fret &&
          dest.finger !== current.finger
        ) {
          contacts[prior].tap = { x: target.x, load: arrival };
          contacts[prior].landingFinger = dest.finger;
        }
        continue;
      }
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
  const heldStrings = a.notes.filter(retained).map((n) => n.string);
  // After a release slide, don't leave the arm extended at the nut
  // through a long rest. Settle midway up the neck, lighten the grip,
  // then prepare the entry before taking pressure again.
  const relax = parking
    ? ease((t - a.end - releaseDelay) / releaseDuration) * ease((b.time - t - prepareDelay) / prepareDuration)
    : 0;
  const home = behindWire(scale, Math.min(22, part.capo + (part.kind === 'bass' ? 5 : 6)));
  const center = mix(mix(prev.center, next.center, move), home, relax);
  if (relax > 0) {
    for (const [i, f] of fingers.entries()) {
      f.tip.lerp(
        v(home + (1.5 - i) * handWidth * 0.36, (1 - i) * 0.003, 0.014 + Math.abs(i - 1) * 0.002),
        relax,
      );
      f.load *= 1 - relax;
      f.straight *= 1 - relax;
      f.roll *= 1 - relax;
      f.barre *= 1 - relax;
    }
  }
  if (parking && t > a.end && move < 1) {
    // As pressure leaves the strings, return each digit to its own lane.
    const spread = ease((t - a.end) / 0.12) * (1 - move);
    fingers.forEach(({ tip }, i) => {
      tip.x = mix(tip.x, center + (1.5 - i) * handWidth * 0.36, spread);
    });
  }
  if (!parking && move > 0 && move < 1) {
    // Let airborne fingers pass side by side without moving a planted
    // pad. Repeated strokes of the same grip need no sideways motion.
    const distance = Math.max(...prev.fingers.map((f, i) => f.tip.distanceTo(next.fingers[i].tip)));
    const travel = 4 * move * (1 - move) * ease(distance / 0.012);
    for (let i = 1; i < fingers.length; i++) {
      const l = fingers[i - 1],
        r = fingers[i];
      const gap = l.tip.x - r.tip.x;
      const open = travel * Math.min(0.008, Math.max(0, handWidth * 0.265 - gap));
      if (!l.pressed) l.tip.x += open * (1 - l.load);
      if (!r.pressed) r.tip.x -= open * (1 - r.load);
    }
    // Let the little finger approach from outside the ring finger.
    // Do not leave a planted string until its own release.
    if (!fingers[3].pressed && next.fingers[2].pressed && next.fingers[3].pressed) {
      const gap = next.fingers[2].tip.x - next.fingers[3].tip.x;
      fingers[3].tip.x -= Math.min(0.0018, Math.max(0, handWidth * 0.26 - gap)) *
        ease(move / 0.25) * ease((1 - move) / 0.065);
    }
    // Make room for the bending ring finger as the index rolls across a
    // barre. The short outer finger traces a shallow outward arc.
    const little = fingers[3];
    if (!little.pressed) {
      // On the way to or from a stop beside a loaded ring finger, make
      // room for the middle joint. Both resting positions stay unchanged.
      const opening = 4 * little.load * (1 - little.load) * fingers[2].load;
      little.tip.x -= Math.min(0.003, handWidth * 0.075) * opening;
      const roll = ease(Math.abs(prev.bar.flat - next.bar.flat) / 0.5);
      const arc = travel * roll * fingers[2].load * (1 - little.load);
      little.tip.x -= 0.007 * arc;
      little.tip.y -= 0.003 * arc;
    }
  }
  const support = (bar: typeof prev.bar) => (relax ? { ...bar, flat: bar.flat * (1 - relax) } : bar);
  return {
    fingers,
    heldStrings,
    release,
    parkedMove: parking ? move : undefined,
    // The wrist unrolls before the hand travels back up the neck.
    // Leave any pressure or connected slide on the authored clock.
    resting: parking ? ease((t - a.end) / 0.2) * ease((b.time - t - prepareDelay) / prepareDuration) : 0,
    bearing: {
      from: support(prev.bar),
      to: support(next.bar),
      flat: mix(prev.bar.flat, next.bar.flat, move) * (1 - relax),
    },
    center,
    reach: mix(prev.reach, next.reach, move) * (1 - relax),
    shared: mix(prev.shared, next.shared, move) * (1 - relax),
    contacts,
  };
}

export { pickLane } from './picking';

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
export function dampSkipped(part: TabPart, boardFrets?: number) {
  const touches: { string: number; finger: number }[][] = [];
  const frames = part.frames.map((frame) => {
    const held = frame.notes;
    const notes = held.slice();
    const struck = held.filter((n) => !n.tie && !n.legato).sort((a, b) => a.string - b.string);
    const gaps: { string: number; finger: number }[] = [];
    for (let i = 1; i < struck.length; i++) {
      const a = struck[i - 1],
        b = struck[i];
      for (let string = a.string + 1; string < b.string; string++) {
        if (held.some((n) => n.string === string)) continue;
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
        const free = (finger: number) => finger > 0 && !notes.some((n) => n.finger === finger);
        // Prefer the finger between an octave pair. If both digits are
        // adjacent, rest an earlier finger one fret behind the lower note.
        const finger = [low.finger + 1, high.finger - 1, low.finger - 1].find(
          (f) => f < high.finger && free(f),
        );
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
  return { posePart: { ...part, frames, boardFrets }, touches };
}
