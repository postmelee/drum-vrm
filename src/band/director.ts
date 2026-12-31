import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Hit } from '../types';
import { at, before, ease, sat, type Show, type HandFrame } from './model';
import { v } from './space';
import { gripView } from './grip-camera';
import type { stringPlayer } from './players';
import type { singer } from './vocal';
import { rimFrame } from './crowd/rim-camera';
import { dancerFrame } from './crowd/dancer-camera';
import { contactFrame, type ContactCamera } from './crowd/contact-camera';

type Strings = ReturnType<typeof stringPlayer>;
type Vocals = Pick<ReturnType<typeof singer>, 'rig' | 'active'>;
export type Lens =
  | 'wide'
  | 'room'
  | 'pit'
  | 'rail'
  | 'floor'
  | 'contact'
  | 'rim'
  | 'dancer'
  | 'drums'
  | 'overhead'
  | 'vocal'
  | 'portrait'
  | 'fret'
  | 'pick'
  | 'grip'
  | 'hands'
  | 'pedal'
  | 'pair';
export type View = { lens: Lens; player: number };
export type Shot = View & { time: number; end: number; side: number };

function activity<T extends { time: number }>(events: T[], time: number, end: number) {
  return events.slice(before(events, time - 0.0001, at) + 1, before(events, end - 0.0001, at) + 1);
}

// Reserve one detailed view of a recognisable right-hand texture.
// Read the planned strokes. Six single notes, an inferred rest or a
// muted legato finger change do not by themselves warrant this cut.
function pickFeature(notes: HandFrame[]) {
  const attacks = notes.filter(f => f.pick && f.notes.some(n => !n.tie && !n.legato));
  const mute = attacks.filter(f => f.notes.some(n => n.palm && !n.tie && !n.legato)).length;
  if (mute >= 6 && mute * 2 >= attacks.length) return 'mute';
  const steps = [0, 1, 1.5, 2.5, 3, 3.5];
  const direction = [1, 1, -1, -1, 1, -1];
  if (
    attacks.some((start, k) =>
      steps.every((beat, j) => {
        const f = attacks[k + j];
        return (
          f &&
          f.pick === direction[j] &&
          Math.abs(f.beat - start.beat - beat) < 0.016 &&
          f.notes.filter(n => !n.tie && !n.legato && !n.palm).length >= 2
        );
      }),
    )
  )
    return 'syncopation';
}

// Generate an edit once, from bars and local activity. Let a new voice,
// fill, lead line or isolated passage take priority over the rotation.
export function cutList(show: Pick<Show, 'bars' | 'voice' | 'parts' | 'vocalPlayer'>, hits: Hit[]) {
  const shots: Shot[] = [];
  const end = show.bars.at(-1)!;
  const seen = new Map<string, number>();
  const featured = new Set<string>();
  const identity = ({ lens, player }: View) =>
    ['fret', 'pick', 'portrait'].includes(lens)
      ? 'part' + player
      : ['overhead', 'hands', 'pedal'].includes(lens)
        ? 'drums'
        : ['room', 'pair'].includes(lens)
          ? 'wide'
          : lens;
  for (let i = 0; i < show.bars.length; ) {
    const time = show.bars[i];
    let count = shots.length % 7 === 3 ? 3 : 2;
    if (show.bars[i + count] && show.bars[i + count] - time < 2.95) count++;
    // If the front line drops out before the coda, show the exposed
    // drum fill. Keep the last bar and the recorded tail in the room.
    const nextBar = show.bars[i + 1];
    if (
      i > 0 &&
      shots.at(-1)?.lens !== 'drums' &&
      end - time < 6 &&
      nextBar &&
      end - nextBar >= 1.4 &&
      !activity(show.voice, time, nextBar).length &&
      show.parts.every(p => !activity(p.frames, time, nextBar).some(f => f.pick)) &&
      activity(hits, time, nextBar).length >= 5
    ) {
      shots.push({ lens: 'drums', player: 0, time, end: nextBar, side: -1 });
      i++;
      continue;
    }
    if (end - time < 6 || i === 0) {
      shots.push({
        lens: 'wide',
        player: 0,
        time: i === 0 ? -1 : time,
        end: i === 0 ? (show.bars[count] ?? end) : end + 6,
        side: i === 0 ? -1 : 1,
      });
      if (i > 0) break;
      seen.set('wide', time);
      i += count;
      continue;
    }
    const stop = show.bars[i + count] ?? end;
    let choice: View = { lens: 'room', player: 0 },
      best = -Infinity;
    function offer(lens: Lens, value: number, player = 0) {
      const view = { lens, player },
        id = identity(view);
      const dt = time - (seen.get(id) ?? -16);
      const score = value + 0.16 * Math.min(dt, 26) - (identity(shots.at(-1)!) === id ? 6 : 0);
      if (score > best) {
        best = score;
        choice = view;
      }
    }
    const voices = activity(show.voice, time, stop);
    const drums = activity(hits, time, stop);
    const toms = drums.filter(h => h.instrument.startsWith('tom')).length;
    const fills = toms + drums.filter(h => h.instrument === 'crash').length;
    if (voices.length) {
      const prev = show.voice[before(show.voice, time - 0.0001, at)];
      offer('vocal', 2.6 + sat(voices.length / 7) + (prev && prev.end > time - 1 ? 0 : 3));
    }
    if (drums.length) {
      const count = shots.filter(s => identity(s) === 'drums').length;
      const kick = drums.filter(h => h.instrument === 'kick').length;
      const view = (
        [
          'drums',
          'overhead',
          'hands',
          'drums',
          'overhead',
          kick >= 5 && fills <= 2 ? 'pedal' : 'hands',
        ] as const
      )[count % 6];
      offer(view, 1.7 + Math.min(2.2, fills * 0.64) + sat(drums.length / 30));
    }
    const rooms = shots.filter(s => identity(s) === 'wide').length;
    const pair = show.parts.length >= 2 && rooms % 3 !== 1;
    const lastFull = shots.filter(s => s.lens === 'wide' || s.lens === 'room').at(-1)!;
    const away = time - lastFull.time;
    const establish = away > 26;
    const nextFull = lastFull.lens === 'wide' ? 'room' : 'wide';
    offer(
      pair && !establish ? 'pair' : nextFull,
      1.48 + Math.min(1, drums.length / 22) + Math.min(6, Math.max(0, (away - 25) * 0.47)),
    );
    const techniques = new Map<number, string>();
    show.parts.forEach((p, j) => {
      const notes = activity(p.frames, time, stop);
      if (!notes.length) return;
      const gestures = notes.filter(f =>
        f.notes.some(n => n.bend.length || n.slide || n.hammer || n.vibrato),
      ).length;
      const lead =
        p.kind === 'guitar' && notes.some(f => f.notes.length === 1 && f.notes.some(n => n.fret > 7));
      const repeat = shots.filter(
        s => s.player === j && ['portrait', 'fret', 'pick'].includes(s.lens),
      ).length;
      const lens =
        gestures && repeat % 2 === 0
          ? 'fret'
          : (['portrait', 'fret', 'portrait', 'pick'] as const)[repeat % 4];
      const cue = pickFeature(notes);
      const focus = cue && !featured.has(j + cue);
      if (cue) techniques.set(j, cue);
      offer(
        focus ? 'pick' : lens,
        (focus && cue === 'syncopation' ? 5.8 : 1.1) +
          (p.kind === 'bass' ? 0.28 : 0) +
          sat(notes.length / 12) +
          Math.min(1.5, 0.35 * gestures) +
          (lead ? 1.85 : 0) +
          (!voices.length ? 0.68 : 0),
        j,
      );
    });
    if (choice.lens === 'pick' && techniques.has(choice.player))
      featured.add(choice.player + techniques.get(choice.player)!);
    seen.set(identity(choice), time);
    let side = shots.length % 2 ? -1 : 1;
    // A global alternation can repeat the same angle for every vocal
    // shot. Alternate within each recurring set-up on the shared stage.
    if (show.vocalPlayer !== undefined && ['vocal', 'pair', 'portrait', 'pick'].includes(choice.lens)) {
      const previous = shots.filter(s => s.lens === choice.lens && s.player === choice.player).at(-1);
      side = previous ? -previous.side : 1;
    }
    shots.push({ ...choice, time, end: stop, side });
    i += count;
  }
  return shots;
}

export function direct(
  camera: PerspectiveCamera,
  shots: Shot[],
  players: Strings[],
  vocals: Vocals | undefined,
  t: number,
  manual?: View,
  kit?: readonly { id: string; position: readonly number[] }[],
  audience = false,
  aperture = 0,
  contact?: ContactCamera,
  seconds = t,
) {
  const i = Math.max(0, before(shots, t, at));
  const shot = shots[i],
    { lens, player } = manual ?? shot;
  const u = manual ? 0.5 : ease((t - shot.time) / Math.max(0.1, shot.end - shot.time));
  const sign = manual ? 1 : shot.side,
    drift = sign * (u - 0.5);
  let aim: Vector3, eye: Vector3, fov: number;
  function center(id: string, fallback: Vector3) {
    const p = kit?.find(k => k.id === id)?.position;
    return p ? v(-p[0], p[1], p[2]) : fallback;
  }
  if (lens === 'vocal' && vocals) {
    const { rig } = vocals;
    const head = rig.head.getWorldPosition(v());
    const shared = players.some(p => p.rig === rig);
    const close = !manual && (i % 3 === 1 || (shared && sign < 0 && i % 4 === 3));
    aim = rig.world(v(0.04, rig.hipHeight + 0.201, 0.071)).lerp(head, 0.39);
    if (close) aim.lerp(head, shared ? 0.55 : 0.36);
    else if (shared) aim = rig.world(v(0.084, rig.hipHeight + 0.093, 0.17)).lerp(head, 0.23);
    if (shared) {
      // A straight view down the microphone can hide both lip and eye
      // movements. Cross the boom on a higher, more oblique sightline.
      const relative =
        sign > 0
          ? v(1.03 + 0.39 * drift, 0.17 - 0.26 * drift, 1.51 + 0.18 * drift)
          : v(-1.27 + 0.24 * drift, 0.35 + 0.18 * drift, 1.23 + 0.24 * drift);
      eye = aim.clone().add(relative);
    } else eye = aim.clone().add(v(sign * 0.64 + drift * 0.59, 0.05 - drift * 0.33, 1.67 + 0.28 * drift));
    fov = close ? (shared ? 21 : 24) : shared ? 34 : 31;
  } else if (lens === 'hands') {
    aim = center('hihat', v(0.49, 0.955, 0.43)).lerp(center('snare', v(0.076, 0.825, 0.631)), 0.73);
    aim.y += 0.1;
    eye = aim.clone().add(v(0.52 + 0.34 * drift, 1.16 + 0.33 * drift, -0.33 - 0.29 * drift));
    fov = 33;
  } else if (lens === 'pedal') {
    aim = center('kick', v(-0.2, 0.08, 0.62)).add(v(0, 0.105, -0.04));
    eye = aim.clone().add(v(-0.96 + 0.14 * drift, 0.18 - 0.085 * drift, -0.43 - 0.32 * drift));
    fov = 30;
  } else if (lens === 'pair' && players.length > 1) {
    // Pair neighbouring people on stage, including a shared lead exactly once.
    const lineup: { rig: Strings['rig'] }[] = [...players];
    if (vocals && !players.some(p => p.rig === vocals.rig)) lineup.push(vocals);
    lineup.sort((a, b) => a.rig.root.position.x - b.rig.root.position.x);
    const k = sign < 0 ? 0 : lineup.length - 2;
    const [first, second] = [lineup[k], lineup[k + 1]];
    const a = first.rig.world(v(0.08, first.rig.hipHeight + 0.14, 0.06));
    const b = second.rig.world(v(0.08, second.rig.hipHeight + 0.14, 0.06));
    const across = lineup.length === 2 || Math.abs(b.x - a.x) > 2.05;
    aim = a.clone().lerp(b, 0.5 + drift * (across ? 0.048 : 0.12));
    if (across) aim.x += 0.22;
    eye = aim
      .clone()
      .add(v(sign * (0.68 + drift * 0.86), 0.13 - drift * 0.75, 2.42 + a.distanceTo(b) * 0.61));
    fov = across ? 35 : 31;
  } else if (lens === 'drums') {
    aim = v(0.013, 1.088, 0.33);
    eye = v(-sign * (1.12 + 0.47 * drift), 1.96 + 0.29 * u, 1.89 - 0.28 * u);
    fov = 37;
  } else if (lens === 'overhead') {
    aim = v(0.02, 0.97, 0.47);
    eye = v(0.43 * drift, 3.15, 0.94 + 0.4 * drift);
    fov = 43;
  } else if (lens === 'grip' && players[player]) {
    const p = players[player];
    const grip = gripView(p, t, drift);
    aim = grip.aim;
    fov = 26;
    const distance = grip.height / (2 * Math.tan(fov * Math.PI / 360));
    eye = grip.direction.applyQuaternion(p.root.getWorldQuaternion(new Quaternion()))
      .multiplyScalar(distance).add(aim);
  } else if (['fret', 'portrait', 'pick'].includes(lens) && players[player]) {
    const p = players[player],
      rig = p.rig;
    if (lens === 'portrait') {
      aim = rig.world(v(0.082, rig.hipHeight + 0.15, 0.04));
      eye = rig.world(v(sign * 0.48 + drift * 0.51, rig.hipHeight + 0.06 + drift * 0.5, 2.09 - 0.26 * u));
      if (vocals?.rig === rig) {
        eye = rig.world(
          sign > 0
            ? v(1.04 + drift * 0.54, rig.hipHeight + 0.22 + drift * 0.45, 1.87 - 0.23 * u)
            : v(-1.37 + drift * 0.54, rig.hipHeight + 0.48 + drift * 0.38, 1.52 - 0.19 * u),
        );
      }
      fov = 35;
    } else {
      const fret = lens === 'fret';
      // Follow the instrument more than the hand. Avoid punching in or
      // jerking the lens back and forth on fast position changes.
      aim = p.cameraTarget(t, fret);
      const relative = fret
        ? v(0.16 * sign + drift * 0.27, 0.063 + 0.11 * u, 0.69 - 0.1 * u)
        : sign < 0
          ? v(0.172 - 0.128 * drift, -0.125 + 0.106 * drift, 0.468 + 0.055 * drift)
          : v(0.383 + drift * 0.096, -0.218 + 0.097 * drift, 0.325 - drift * 0.118);
      eye = aim.clone().add(relative.applyQuaternion(p.root.getWorldQuaternion(p.root.quaternion.clone())));
      fov = fret ? 28 : 29 - u * 2;
    }
  } else if (lens === 'rim') {
    if (!audience) throw Error('This camera needs an audience.');
    ({ eye, aim, fov } = rimFrame(contact?.rim, seconds, manual ? 0 : sign));
  } else if (lens === 'dancer') {
    if (!audience) throw Error('This camera needs an audience.');
    ({ eye, aim, fov } = dancerFrame(contact?.dancers, seconds, manual ? 0 : sign));
  } else if (lens === 'contact') {
    if (!audience) throw Error('This camera needs an audience.');
    ({ eye, aim, fov } = contactFrame(contact, seconds, manual ? 0 : sign));
  } else if (lens === 'pit' || lens === 'rail' || lens === 'floor') {
    if (!audience) throw Error('This camera needs an audience.');
    // A held camera sweeps continuously through edits. A directed shot
    // eases between the same two limits, reflected by its saved side.
    // Two adjacent edits on the same side can follow the opening
    // all the way through a bar line without restarting the camera.
    let start = i,
      stop = i;
    const matches = (s: Shot) => s?.lens === lens && s.side === sign;
    while (start > 0 && matches(shots[start - 1])) start--;
    while (stop + 1 < shots.length && matches(shots[stop + 1])) stop++;
    const travel = ease((t - shots[start].time) / Math.max(0.1, shots[stop].end - shots[start].time));
    const move = manual ? 0.5 * Math.sin(t * (lens === 'rail' ? 0.8 : 0.52)) : travel - 0.5;
    if (lens === 'floor') {
      // Descend to the back edge of the pit only after it has cleared.
      // Carry the upward drift into the return of the surrounding rows.
      const inside = ease((aperture - 0.34) / 0.61);
      const sway = 0.094 * Math.sin(1.67 * t) + 0.044 * Math.sin(3.48 * t);
      eye = v(
        sign * 0.73 * move + sway,
        2.95 - 1.745 * inside + 0.033 * Math.sin(4.63 * t),
        11.24 - 1.05 * inside - 0.21 * move,
      );
      aim = v(sign * 0.21 * move, 0.15 + 0.04 * Math.cos(t * 1.7), 4.8 + 2.15 * inside);
      fov = 46 + 13 * inside;
    } else if (lens === 'pit') {
      // Keep the stage lip across the upper third, under the ceiling.
      aim = v(0.11 * sign, -0.08, 7.36);
      eye = v(sign * (4.1 + 0.9 * move), 5.38 - 0.31 * move, 13.98 - 0.5 * move);
      fov = 44.5;
    } else {
      // Track along the apron looking out over the front rows. Arc down
      // toward the nearest dancers in the middle of the pass.
      const dip = 1 - 4 * move * move;
      aim = v(sign * move, -0.06 + 0.05 * dip, 7.79 - 0.03 * dip);
      eye = v(sign * 3.05 * move, 2.87 - 0.13 * dip, 4.55 + 0.1 * dip);
      fov = 52 - 0.6 * dip;
    }
  } else if (audience && lens === 'room') {
    // Keep the view under the ceiling lip at the front of the stage.
    aim = v(-0.1 * sign, -0.05, 4.56);
    eye = v(sign * (5.27 + 1.07 * drift), 4.55 - 0.6 * drift, 11.91 - 0.52 * drift);
    fov = 37;
  } else if (audience && lens === 'wide') {
    aim = v(0.1, 0.26, 3.02);
    eye = v(0.07 + 1.8 * drift, 4.35 + 0.86 * drift, 11.28 + 0.59 * drift);
    fov = 35;
  } else if (lens === 'room') {
    aim = v(sign > 0 ? 0.26 : -0.06, 0.69, 1.68);
    eye = v(sign * (3.18 + 1.26 * drift), 1.65 - 0.82 * drift, 7.06 - 0.56 * drift);
    fov = sign > 0 ? 40 : 38;
  } else {
    aim = v(0.11, 0.65, 1.63);
    eye = v(0.23 + drift * 1.8, 1.51 + 0.95 * drift, 8.63 + 0.58 * drift);
    fov = 33;
    if (players.length === 1) {
      aim.x = vocals ? -0.19 : -0.6;
      eye.x += aim.x;
      fov = 26;
    }
  }
  camera.position.copy(eye);
  camera.fov = fov;
  camera.up.set(0, 1, 0);
  if (lens === 'grip' && players[player])
    camera.up.applyQuaternion(players[player].root.getWorldQuaternion(new Quaternion()));
  camera.lookAt(aim);
  camera.updateProjectionMatrix();
  return { i, aim, focus: eye.distanceTo(aim), lens, player };
}
export function viewsFor(show: Pick<Show, 'parts' | 'voice'>, audience = false) {
  const all: View[] = [
    { lens: 'wide', player: 0 },
    { lens: 'room', player: 0 },
  ];
  all.push({ lens: 'drums', player: 0 }, { lens: 'overhead', player: 0 });
  all.push({ lens: 'hands', player: 0 }, { lens: 'pedal', player: 0 });
  if (show.parts.length > 1) all.push({ lens: 'pair', player: 0 });
  if (show.voice.length) all.push({ lens: 'vocal', player: 0 });
  show.parts.forEach((_, player) => {
    for (const lens of ['portrait', 'fret', 'pick'] as const) all.push({ lens, player });
  });
  show.parts.forEach((_, player) => all.push({ lens: 'grip', player }));
  // Keep the indices of all stage views stable when a take is rebuilt with a crowd.
  if (audience) {
    for (const lens of ['pit', 'rail', 'floor', 'contact', 'dancer', 'rim'] as const)
      all.push({ lens, player: 0 });
  }
  return all;
}

export function saveCuts(show: Pick<Show, 'midiHash'>, shots: Shot[]) {
  return {
    version: 1,
    midiHash: show.midiHash,
    cuts: shots.map(({ time, lens, player, side }) => ({ time, lens, player, side })),
  };
}

export function restoreCuts(
  data: unknown,
  show: Pick<Show, 'midiHash' | 'voice' | 'parts'>,
  original: Shot[],
  audience = false,
) {
  const doc = data as ReturnType<typeof saveCuts>;
  if (
    doc?.version !== 1 ||
    doc.midiHash !== show.midiHash ||
    !Array.isArray(doc.cuts) ||
    doc.cuts.length !== original.length
  )
    throw Error('Choose a cut list from this score.');
  const views = viewsFor(show, audience);
  return original.map((s, i) => {
    const c = doc.cuts[i];
    const view = views.find(v => v.lens === c?.lens && v.player === c?.player);
    if (!view || s.time !== c.time || ![1, -1].includes(c.side)) throw Error('Invalid camera cut ' + (i + 1));
    return { ...s, ...view, side: c.side };
  });
}
