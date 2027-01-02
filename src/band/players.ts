import { adjacentFingers } from './finger-audit';
import * as T from 'three';
import { highestFret, type InstrumentId } from './gear/catalog';
import { createModel, pickingFor } from './gear/model-instrument';
import { handProfile } from './fret-profile';
import { collectPalm } from './palm';
import { gatherSleeves } from './sleeves';
import { arched, blankGrip, fitPads, collectPads, padGap, clearance, type FitCache } from './skin-fit';
import { pickingArm } from './picking-arm';
import { singAndPlay } from './front';
import { phrasing } from './phrasing';
import { beatAt, mix, ease, type Show, type TabPart } from './model';
import { createAmp, createCable, createInstrument, stringY } from './gear';
import { FLOOR, PlayerRig, enableShadows, type Placement } from './human';
import {
  timeIn,
  dampSkipped,
  pickLane as planPick,
  fretting,
  fretPole,
  supportCurve,
  travelReserve,
} from './motion';
import { basis, turn, v, type V } from './space';
import { createStrap, playingPosition, strapRelief, suspension } from './strap';
import { plectrum } from './gear/plectrum';

export function stringPlayer(
  scene: T.Scene,
  rig: PlayerRig,
  part: TabPart,
  index: number,
  show: Show,
  ampPos: number,
  instrument: InstrumentId = 'original',
) {
  const bass = part.kind === 'bass',
    seed = rig.seed;
  const sleeves = gatherSleeves(rig.vrm);
  const last = part.frames.at(-1)!;
  const pickLane = pickingFor(instrument, planPick);
  const minFrets = Math.max(22, highestFret(part));
  const gear =
    instrument === 'original'
      ? { ...createInstrument(part.kind, index, part.strings, minFrets), frets: minFrets }
      : createModel(instrument);
  const { root, scale, frets } = gear;
  const pick = plectrum();
  root.add(pick);
  rig.root.add(root);
  const amp = createAmp(part.kind, index);
  scene.add(rig.root, amp.root);
  function placeAmp(x: number) {
    amp.root.position.set(x, FLOOR, 0.23);
    amp.root.rotation.y = -Math.sign(x) * 0.14;
    return amp.root.localToWorld(amp.jack.clone());
  }
  enableShadows(amp.root);
  enableShadows(root);
  let right = pickLane(part, scale);
  const play = pickingArm(
    rig,
    root,
    pick,
    bass,
    sleeves.some((s) => s.side === 'right'),
  );
  const { drop: strapDrop, neckPitch } = playingPosition(rig.armLength, bass);
  const leadSinger = show.vocalPlayer === index ? singAndPlay(rig, show.voice) : undefined;
  const followScore = phrasing(part, seed);
  let { posePart, touches } = dampSkipped(part, frets);
  const source = part, prepared = posePart;
  const fretFocus = new T.Object3D();
  root.add(fretFocus);
  // Leave room for the fretting wrist to turn around the neck. A fixed
  // distance from full extension asks too much of shorter arms at the nut.
  const fitHand = handProfile(rig.fingers.left);
  const longNeck = ease((scale / rig.armLength - 1.89) / 0.24);
  const reachReserve = rig.armLength * (0.84 - 0.045 * longNeck);
  let fits = part.frames.map(() => blankGrip());
  const sizes = part.frames.map((f) => f.notes.length / part.strings);
  function poseAt(t: number) {
    const { i, move, weight } = timeIn(source.frames, t);
    const grip = fretting(prepared, scale, t, rig.fingerWidth);
    const beat = beatAt(show, t);
    const phrase = followScore(t, beat, weight);
    const q = turn(
      (bass ? -0.134 : -0.18) + phrase.slant,
      (bass ? -0.056 : -0.096) + phrase.yaw,
      neckPitch + phrase.pitch,
    );
    const body = v(
      (bass ? -0.071 : -0.093) + phrase.boardX,
      rig.hipHeight - strapDrop - (bass ? 0.058 : 0.066) + phrase.boardY,
      (bass ? 0.292 : sleeves.length ? 0.274 : 0.263) + phrase.boardZ,
    );
    // Reserve reach using measured lengths. The same transform drives the
    // strings, thumb rest, pick and precomputed jack at every sample.
    const near = rig.shoulder.clone().add(v(phrase.sway, -0.065, 0.061));
    const test = v(
      grip.center - rig.handLength * 0.16,
      -rig.handLength * 0.55 - 0.038,
      -rig.handLength * 0.81 + 0.021,
    )
      .applyQuaternion(q)
      .add(body);
    const delta = test.sub(near);
    const extra = delta.length() - reachReserve;
    const correction = (extra + Math.hypot(extra, 0.015)) * 0.5;
    return {
      q,
      body,
      delta,
      correction,
      stance: undefined as V | undefined,
      beat,
      weight,
      i,
      move: grip.parkedMove ?? move,
      phrase,
      force: mix(sizes[i], sizes[Math.min(i + 1, sizes.length - 1)], move),
      grip,
    };
  }
  const duration = Math.max(show.duration, last.end) + 2;
  let relief = v();
  const support = supportCurve(duration, (t) => poseAt(t).correction);
  function supported(t: number) {
    const p = poseAt(t);
    // Use a stable direction across the waist. Let a fret shift change
    // the amount of lift without snapping the jack towards the shoulder.
    p.delta.z *= 0.08;
    const line = p.delta.normalize().lerp(v(0.846 + 0.062 * longNeck, -0.53 + 0.125 * longNeck, 0.048 + 0.12 * longNeck), 0.84);
    p.body.addScaledVector(line, -support(t)).add(relief);
    return p;
  }
  function wear(t: number, p: ReturnType<typeof poseAt>, energy: number, accent: number) {
    const { q, body, beat, weight, phrase } = p;
    root.position.copy(body);
    root.quaternion.copy(q);
    const cue = leadSinger?.cue(t);
    rig.begin(
      t,
      beat,
      0.55 * (0.44 + 0.56 * weight) * energy + 0.45 * phrase.drive,
      0.32 * accent + 0.68 * phrase.kick,
      phrase.glance,
      cue?.open,
      0,
      phrase,
      p.stance,
    );
    if (leadSinger && cue) leadSinger.face(phrase, beat, cue.focus);
  }
  // Sample the recorded stroke envelope before measuring the sling.
  // Corrections to an individual note never move the bridge or cable.
  const distances = Array.from({ length: Math.ceil(duration * 6) }, (_, i) => {
    const t = i / 6, pose = supported(t);
    wear(t, pose, 0.67, 0.4);
    return play.target(right(t), pose.force, 0.67).wrist.sub(rig.local(rig.arms.right.a));
  });
  relief = strapRelief(rig.arms.right.lengths, distances, bass);
  wear(0, supported(0), 0.67, 0.4);
  rig.vrm.humanoid.update();
  const strap = createStrap(rig, root, gear.strap, bass);
  const lift = suspension(duration, (t) => {
    wear(t, supported(t), 0.67, 0.4);
    leadSinger?.measure(t);
    return strap.measure();
  });
  const vocal = leadSinger?.settle();
  function mount(t: number) {
    const p = supported(t);
    p.body.y += lift(t);
    p.stance = vocal?.stance(t);
    if (p.stance) p.body.add(p.stance);
    return p;
  }
  const jackAt = (t: number) => {
    const { q, body } = mount(t);
    return rig.world(gear.jack.clone().applyQuaternion(q).add(body));
  };
  const cable = createCable(duration, jackAt, placeAmp(ampPos), FLOOR, index + 1, rig.root);
  scene.add(cable.root);
  function relocate(slot: Placement, ampX: number) {
    rig.place(slot);
    cable.reroute(placeAmp(ampX));
  }

  const readPads = collectPads(rig.vrm);
  function update(t: number, energy: number, accent: number, perform = true) {
    const pose = mount(t);
    if (part !== source) {
      pose.grip = fretting(posePart, scale, t, rig.fingerWidth);
      pose.move = pose.grip.parkedMove ?? timeIn(part.frames, t).move;
    }
    const { q, body, force, grip, i: gripIndex, move } = pose;
    wear(t, pose, energy, accent);
    const point = (p: V) => p.clone().applyQuaternion(q).add(body);
    const axis = (p: V) => p.clone().applyQuaternion(q);
    const { center, reach, fingers, contacts, resting } = grip;
    const start = fits[gripIndex],
      end = fits[Math.min(gripIndex + 1, fits.length - 1)];
    fingers.forEach(({ tip, progress }, i) => {
      tip.y += (1 - resting) * mix(start.side?.[i] ?? 0, end.side?.[i] ?? 0, progress);
      tip.z += (1 - resting) * mix(start.depth[i], end.depth[i], progress);
    });
    const stroke = right(t);
    // The vibrating course leaves the blade after it is released. While
    // loading it, the pick suppresses free oscillation near the contact.
    const tip = stroke.tip;
    for (const c of contacts) {
      const gap = Math.abs(stringY(part.strings, c.string, tip.x, scale) - tip.y);
      c.amplitude *= Math.max(ease((gap - 0.0015) / 0.0035), ease((tip.z - 0.001) / 0.003));
    }
    gear.update(t, contacts);
    fretFocus.position.set(center, 0, 0.008);
    const { from, to, flat } = grip.bearing;
    // Roll the knuckles away from the speaking strings while the index
    // flattens. This leaves the little finger room to curl over a barre.
    const lh = basis(
      v(0.22 + 0.32 * flat, 0.5 + 0.13 * flat, 0.84 - 0.1 * flat),
      v(1, 0.06 - 0.75 * flat, -0.16 - 0.108 * flat),
    );
    // Let the wrist approach from behind the neck. Load the fingertips
    // without folding the whole hand upwards to align each knuckle.
    const [tilt, drop, follow, depth, thumbY, thumbZ, tuckLimit, bank, yaw] = start.shape.map((value, i) =>
      mix(mix(value, end.shape[i], move), arched[i], resting),
    );
    // Turn the metacarpals towards the line of the forearm when the
    // calibrated grip allows it. Ease back before laying down a barre.
    const unwind = mix(mix(start.unwind, end.unwind, move), 1, resting);
    // The little finger reaches across the neck with a small turn of
    // the palm. Shift support towards the nut when the index is free,
    // especially when the middle digit carries the opposite end.
    const [first, middle, ring, little] = fingers;
    const lead = (1 - first.load) * little.load * (1 - flat);
    const solo = bass ? (1 - middle.load) * (1 - ring.load) * ease((little.tip.y - 0.006) / 0.009) : 0;
    const reachOut = lead * (middle.load + solo);
    const turnIn = 0.06 * reachOut + 0.12 * lead * solo;
    // With two courses under the index, let the palm turn and carry
    // the last knuckle forward. Fade this support on a full barre.
    const shortBar = (bar: typeof from) =>
      bar.index === 0 ? ease(Math.min(2 * bar.flat, 4 * (1 - bar.flat))) : 0;
    const cradle = mix(shortBar(from), shortBar(to), move) * middle.load * ring.load * (1 - little.load);
    lh.premultiply(
      turn(
        tilt + 0.17 * unwind + 0.08 * cradle,
        yaw - 0.08 * cradle,
        bank - 0.128 * unwind - turnIn + 0.12 * cradle,
      ),
    );
    const digits = rig.fingers.left;
    const offsets = digits.map((d) => d.offset.clone().applyQuaternion(lh));
    const length = digits.map((d) => d.limb.lengths[0] + d.limb.lengths[1] + d.tip);
    const frame = part.frames[gripIndex];
    const moving =
      t > frame.time &&
      t < frame.end &&
      (frame.notes.some((m) => m.slide || m.into || m.bend.length || m.vibrato) || move > 0);
    const loaded =
      moving && fingers.some((f) => f.pressed)
        ? fingers.map((f, i) =>
            f.pressed
              ? frame.notes.filter((n) => n.finger === i + 1 && grip.heldStrings.includes(n.string))
              : [],
          )
        : [];
    // Protect an open course or a lower note beneath an incoming hammer.
    // Seat just the arriving digit, keeping the rest off the live wire.
    const ringing =
      moving && move > 0
        ? frame.notes
            .filter((n) => !n.dead && (!n.fret || grip.heldStrings.includes(n.string) || contacts.some((c) => c.string === n.string && c.tap)))
            .map((n) => ({
              owner: n.finger, course: n.string,
              line: gear.update.speakingSurface(n.string, n.fret + part.capo > 0),
              landing: contacts.find((c) => c.string === n.string)?.landingFinger,
            }))
        : [];
    // Interpolate the two *loaded* wrist bearings, never an airborne
    // fingertip. A short barre and a long barre can trade digits.
    const supportPoint = (bar: typeof from, fit: typeof start) => {
      const index = bar.index;
      const span = length[index + 1];
      const tuck = Math.min(tuckLimit, span * 0.23);
      return bar.tip
        .clone()
        .sub(offsets[index + 1])
        .add(
          v(
            center - bar.center - tuck,
            -span + 0.00015 + 0.13 * tuck,
            0.002 + fit.slope[index] + fit.depth[index],
          ),
        );
    };
    // Keep the thumb behind the neck on upward bends. The palm moves
    // only part of the distance that the third and fourth digits push.
    const shared = grip.shared - Math.max(0, grip.shared) * 0.81;
    const base = v(center, -drop + reach * follow + shared - grip.shared * follow, depth - 0.004 * unwind)
      .sub(offsets[2])
      .multiplyScalar(1 - flat);
    if (from.flat) base.addScaledVector(supportPoint(from, start), from.flat * (1 - move));
    if (to.flat) base.addScaledVector(supportPoint(to, end), to.flat * move);
    // Trace the underside of the neck when rolling on or off the index.
    base.y -= 0.0085 * 4 * move * (1 - move) * Math.abs(from.flat - to.flat);
    // Release a chord with the wrist as well as the fingers. Forcing
    // every pad to curl by the entire lift can fold neighbours together.
    base.z += 0.8 * grip.release * (1 - resting);
    base.x += 0.004 * reachOut + 0.002 * lead * middle.load * (1 - ring.load);
    base.addScaledVector(v(-0.006, 0.004, -0.004), cradle);
    // A moving finger sees a different fret crown and pad angle between
    // cached grips. Resolve only the loaded digits against the current wire.
    const inverse = q.clone().invert();
    // Record the available bend when fitting this grip. The two
    // cached endpoints are enough to reconstruct a mid-flight pose.
    const spare = !perform && t === frame.time ? new Array<number>(4) : undefined;
    for (let pass = 0; pass <= 5; pass++) {
      const wrist = base.clone();
      // Project the wrist into the overlap of the active digits' reachable
      // volumes. Neither an arm nor a phalanx changes its rest length.
      for (let step = 0; step < 12; step++) {
        let extra = 0;
        for (const [i, f] of fingers.entries())
          if (f.load > 0.001) {
            const goal = f.tip
              .clone()
              .sub(offsets[i + 1])
              .sub(wrist);
            const distance = goal.length();
            const curl = i === 0 ? 0.001 * unwind * (1 - f.roll) * (1 - flat) * f.load * f.load : 0;
            const max = length[i + 1] - 0.0001 - curl + 0.033 * (1 - f.load);
            if (distance > max) {
              wrist.addScaledVector(goal, (distance - max) / distance);
              extra = Math.max(extra, distance - max);
            }
          }
        if (extra < 0.00001) break;
      }
      const x = wrist.x + offsets[2].x;
      rig.solve(
        rig.arms.left,
        point(wrist),
        v(0.16, -0.67, -0.21).addScaledVector(axis(v(0.22, 0.5, 0.84)), -0.63),
        q.clone().multiply(lh),
      );
      // The thumb supports the neck between index and middle. As the
      // hand opens, extend its last joint and follow the rear contour.
      const back = mix(start.back ?? 0, end.back ?? 0, move) * (1 - resting);
      const rear = thumbZ + back + 0.0042 * unwind - 0.00775 * unwind * (1 - unwind) - 0.002 * flat * unwind;
      const thumb = point(v(x + 0.02 - 0.004 * unwind, thumbY + 0.023 * unwind, rear));
      rig.digit('left', 0, thumb, axis(v(0.25, 0, -1)), 0.009 * unwind);
      fingers.forEach((f, i) => {
        const dest = point(f.tip);
        const freeSide = i === 3 && !f.pressed ? cradle : 0;
        if (freeSide) dest.addScaledVector(axis(v(-0.004, 0.008, -0.003)), freeSide);
        // Ease unused fingers out of full extension. Keep their height
        // over the strings and their own motion relative to the hand.
        if (!f.pressed && (f.load < 1 || (f.progress > 0 && f.progress < 1))) {
          const base = rig.local(digits[i + 1].limb.a);
          const line = dest.clone().sub(base).applyQuaternion(inverse);
          let limit = length[i + 1] * (0.79 + 0.21 * f.load);
          if (perform && start.slack && end.slack)
            limit = Math.min(limit, length[i + 1] - travelReserve(start.slack[i], end.slack[i], f.progress));
          const radial = Math.hypot(line.x, line.y);
          const allowed = Math.sqrt(Math.max(limit * limit - line.z * line.z, 0));
          if (radial > allowed) {
            line.z = 0;
            dest.addScaledVector(line.applyQuaternion(q), allowed / radial - 1);
          }
        }
        const localPole = fretPole(i, f, fingers[2].load);
        localPole.x -= 0.12 * freeSide;
        const pole = axis(localPole);
        const actual = rig.digit('left', i + 1, dest, pole, f.straight);
        if (spare) spare[i] = Math.max(0, length[i + 1] - actual.distanceTo(rig.local(digits[i + 1].limb.a)));
        if (f.pressed) rig.tipError = Math.max(rig.tipError, actual.distanceTo(dest));
      });
      if ((!loaded.length && !ringing.length) || pass === 5) break;
      rig.vrm.humanoid.update();
      rig.root.updateMatrixWorld(true);
      const faces = readPads(root);
      let changed = false;
      if (ringing.length) {
        for (const [i, f] of fingers.entries()) {
          if (f.pressed) {
            // An anchor can lean across the next course while another
            // finger changes fret. Roll the pad sideways and then resolve
            // pressure against the original, unshifted wire.
            if (loaded[i]?.length === 1 && pass < 3) {
              const here = loaded[i][0].string;
              for (const wire of ringing) {
                if (Math.abs(wire.course - here) !== 1 || wire.owner === i + 1) continue;
                const miss = clearance(wire.line, faces[i]);
                if (miss < 0.00012) {
                  f.tip.y += Math.sign(wire.course - here) * Math.min(0.00068, (0.00025 - miss) * 1.1);
                  changed = true;
                }
              }
            }
            continue;
          }
          let gap = Infinity;
          for (const wire of ringing) {
            if (wire.owner === i + 1) continue;
            gap = Math.min(gap, clearance(wire.line, faces[i]) + (wire.landing === i + 1 ? 0.0009 : 0));
          }
          if (gap < 0.00014) {
            f.tip.z += Math.min(0.0025, (0.0002 - gap) * 1.14);
            changed = true;
          }
        }
      }
      for (const [i, notes] of loaded.entries()) {
        if (!notes.length) continue;
        const projected = notes.map((n) => padGap(faces[i], gear.update.pads[n.string - 1]));
        if (!projected.every(Number.isFinite)) continue;
        const gap = (Math.min(...projected) + Math.max(...projected)) * 0.5;
        if (Math.abs(gap) < 0.00008) continue;
        fingers[i].tip.z -= Math.max(-0.0025, Math.min(0.0025, (pass < 1 ? 0.85 : 0.48) * gap));
        changed = true;
      }
      if (!changed) break;
    }
    if (!perform) {
      if (spare) start.slack = spare;
      rig.vrm.humanoid.update();
      return;
    }
    play(stroke, force, energy);
    rig.finish();
    strap.update();
    cable.update(t);
  }
  // Symmetric look-ahead prevents a camera from following individual
  // finger changes or inheriting the full amplitude of every downbeat.
  const strokeCenter = instrument === '4001' ? 0.084 : bass ? 0.129 : 0.078;
  function cameraTarget(t: number, fret: boolean) {
    const point = v();
    let total = 0;
    for (let i = -6; i <= 6; i++) {
      const w = 1 + Math.cos((i * Math.PI) / 7);
      const { grip, q, body } = mount(t + i * 0.052);
      const x = fret ? 0.86 * grip.center + 0.14 * (bass ? 0.57 : 0.45) : strokeCenter;
      point.addScaledVector(
        v(x, fret ? 0 : 0.024, fret ? 0.005 : 0.017)
          .applyQuaternion(q)
          .add(body),
        w,
      );
      total += w;
    }
    return rig.world(point.multiplyScalar(1 / total));
  }
  // Follow the lane through a change of technique. Counter the fast
  // individual sweeps so the strings stay still under a close-up.
  function pickCentre(t: number) {
    const point = v();
    let sum = 0;
    for (let k = -6; k <= 6; k++) {
      const w = 1 + Math.cos(k * Math.PI / 7);
      const { tip, swing } = right(t + k * 0.036);
      point.addScaledVector(v(tip.x - 0.008, (tip.y - swing) * 0.48 + 0.005, 0.032), w);
      sum += w;
    }
    return root.localToWorld(point.divideScalar(sum));
  }
  const checkPalm = collectPalm(rig.vrm, root, part.strings, scale, frets);
  const adjacent = adjacentFingers(rig, root);
  const memory: FitCache = new Map();
  function calibrate() {
    return fitPads(
      readPads,
      rig.root,
      root,
      gear.update,
      posePart,
      fits,
      (t) => update(t, 0.67, 0.4, false),
      () => {
        const wrist = rig.local(rig.arms.left.end);
        const angle =
          (wrist
            .clone()
            .sub(rig.local(rig.arms.left.b))
            .angleTo(rig.local(rig.fingers.left[2].limb.a).sub(wrist)) *
            180) /
          Math.PI;
        return { ...checkPalm(), angle, reach: rig.reachError };
      },
      adjacent.read,
      memory,
      fitHand,
    );
  }
  let calibration = calibrate();

  // Only validated finger assignments and directions may change. Keep the
  // prepared body, strap, cable, singing stance and camera path continuous.
  // All consumers (TAB, motion and audits) see the same applied revision.
  function replace(next: TabPart) {
    if (next === part) return;
    const old = { part, right, fits, posePart, touches, calibration };
    try {
      right = pickLane(next, scale);
      const changed = next.frames.some((f, i) =>
        f.position !== part.frames[i].position ||
        f.notes.some((n, j) => n.finger !== part.frames[i].notes[j].finger),
      );
      part = next;
      ({ posePart, touches } = dampSkipped(part, frets));
      if (changed) {
        fits = part.frames.map(() => blankGrip());
        calibration = calibrate();
      }
    } catch (error) {
      ({ part, right, fits, posePart, touches, calibration } = old);
      throw error;
    }
  }
  return {
    root,
    rig,
    sleeves,
    vocal,
    get posePart() { return posePart; },
    get touches() { return touches; },
    scale,
    frets,
    wire: gear.update,
    update,
    pick,
    fretFocus,
    get part() { return part; },
    replace,
    jackAt,
    relocate,
    cameraTarget,
    pickCentre,
    get calibration() { return calibration; },
  };
}
