import * as T from 'three';
import { highestFret, type InstrumentId } from './gear/catalog';
import { createModel, pickingFor } from './gear/model-instrument';
import { collectPalm } from './palm';
import { gatherSleeves } from './sleeves';
import { blankGrip, fitPads, collectPads, padGap } from './skin-fit';
import { solveBentChain } from '../rig-humanoid';
import { beatAt, mix, ease, sat, type Show, type TabPart } from './model';
import { createAmp, createCable, createInstrument } from './gear';
import { FLOOR, PlayerRig, enableShadows } from './human';
import { timeIn, dampSkipped, pickLane as planPick, fretting, supportCurve } from './motion';
import { basis, turn, v, type V } from './space';

// A continuous ribbon along both buttons, the shoulder and the back.
function strap(parent: T.Group) {
  const count = 48;
  const g = new T.PlaneGeometry(0.05, 1, 1, count);
  const web = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0x342725, roughness: 0.74, side: T.DoubleSide }));
  web.frustumCulled = false;
  parent.add(web);
  const pos = g.getAttribute('position');
  return (a: V, b: V, shoulder: V) => {
    const s = shoulder.clone().add(v(-0.009, 0.034, 0));
    const path = new T.CatmullRomCurve3([
      a,
      a.clone().add(v(-0.01, 0.064, -0.136)),
      v(-0.162, s.y - 0.235, -0.141),
      s.clone().add(v(-0.037, -0.046, -0.094)),
      s,
      s.clone().add(v(0.008, -0.019, 0.067)),
      s
        .clone()
        .lerp(b, 0.46)
        .add(v(0.012, 0.018, 0.062)),
      b
        .clone()
        .lerp(s, 0.18)
        .add(v(0.004, 0.006, 0.028)),
      b,
    ]);
    const normal = v(1, 0, 0);
    for (let i = 0; i <= count; i++) {
      const u = i / count,
        p = path.getPoint(u),
        d = path.getTangent(u);
      // Parallel transport a continuous width axis along the webbing.
      const side = normal.addScaledVector(d, -d.dot(normal)).normalize().clone().multiplyScalar(0.024);
      pos.setXYZ(i * 2, p.x - side.x, p.y - side.y, p.z - side.z);
      pos.setXYZ(i * 2 + 1, p.x + side.x, p.y + side.y, p.z + side.z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
  };
}
function plectrum() {
  const s = new T.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(-0.022, 0.02, -0.012, 0.026);
  s.quadraticCurveTo(0.007, 0.034, 0.013, 0.025);
  s.quadraticCurveTo(0.015, 0.018, 0, 0);
  const g = new T.ExtrudeGeometry(s, { depth: 0.001, bevelEnabled: false });
  g.rotateX(0.72);
  return new T.Mesh(g, new T.MeshStandardMaterial({ color: 0xffdda0, roughness: 0.33 }));
}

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
  const gear = instrument === 'original'
    ? { ...createInstrument(part.kind, index, part.strings, minFrets), frets: minFrets }
    : createModel(instrument);
  const { root, scale, frets } = gear;
  const attach = strap(rig.root),
    pick = plectrum();
  root.add(pick);
  rig.root.add(root);
  const amp = createAmp(part.kind, index);
  const stageSide = Math.sign(ampPos);
  amp.root.position.set(ampPos, FLOOR, 0.23);
  amp.root.rotation.y = -stageSide * 0.14;
  scene.add(rig.root, amp.root);
  const socket = amp.root.localToWorld(amp.jack.clone());
  enableShadows(amp.root);
  enableShadows(root);
  const right = pickLane(part, scale);
  const { posePart, touches } = dampSkipped(part);
  const fretFocus = new T.Object3D();
  root.add(fretFocus);
  const reachReserve = rig.armLength - 0.032;
  const fits = part.frames.map(() => blankGrip());
  const sizes = part.frames.map(f => f.notes.length / part.strings);
  function poseAt(t: number) {
    const { i, a, b, move, weight } = timeIn(part.frames, t);
    const grip = fretting(posePart, scale, t, rig.fingerWidth);
    const beat = beatAt(show, t),
      phase = beat * Math.PI * 2 - 0.25 + seed * 0.23;
    const beatWeight = 0.35 + 0.6 * weight,
      slow = 0.79 * Math.sin(phase * 0.125 + seed) + 0.3 * Math.sin(phase / 19 + 2 * seed);
    const wave = 0.78 * Math.cos(phase - 0.5) + 0.21 * Math.cos(phase * 0.5 + seed);
    const sway = slow * (0.024 + 0.022 * beatWeight);
    const pitch = (bass ? 0.405 : 0.294) + 0.058 * slow + 0.022 * wave * beatWeight;
    const q = turn(-0.113 + 0.022 * Math.cos(phase * 0.25), 0.031 + 0.055 * slow, pitch);
    const body = v(
      (bass ? -0.112 : -0.148) + sway,
      rig.hipHeight - (bass ? 0.058 : 0.066) + 0.009 * wave - 0.01 * Math.sin(phase * 0.5 + seed),
      (bass ? 0.26 : sleeves.length ? 0.268 : 0.262) + 0.011 * Math.sin(phase * 0.25 + seed),
    );
    // Reserve reach using measured lengths. The same transform drives the
    // strings, thumb rest, pick and precomputed jack at every sample.
    const near = rig.shoulder.clone().add(v(sway, -0.065, 0.061));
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
      beat,
      weight,
      i,
      move,
      shift: Math.abs(b.position - a.position),
      change: move * (1 - move) * 4,
      force: mix(sizes[i], sizes[Math.min(i + 1, sizes.length - 1)], move),
      grip,
    };
  }
  const duration = Math.max(show.duration, last.end) + 2;
  const support = supportCurve(duration, t => poseAt(t).correction);
  function mount(t: number) {
    const pose = poseAt(t);
    // Lift the neck towards the fretting shoulder without pulling the
    // instrument through the waist. Preserve most of the strap standoff.
    pose.delta.z *= 0.08;
    pose.body.addScaledVector(pose.delta.normalize(), -support(t));
    return pose;
  }
  const jackAt = (t: number) => {
    const { q, body } = mount(t);
    return rig.world(gear.jack.clone().applyQuaternion(q).add(body));
  };
  const cable = createCable(duration, jackAt, socket, FLOOR, index + 1, rig.root);
  scene.add(cable.root);

  const readPads = collectPads(rig.vrm);
  function update(t: number, energy: number, accent: number, refine = true) {
    const { q, body, beat, weight, shift, change, force, grip, i: gripIndex, move } = mount(t);
    root.position.copy(body);
    root.quaternion.copy(q);
    const point = (p: V) => p.clone().applyQuaternion(q).add(body);
    const axis = (p: V) => p.clone().applyQuaternion(q);
    const glance =
      0.48 +
      0.37 * Math.sin(beat * 0.38 + seed) +
      0.22 * Math.sin(beat * 0.157 - seed) +
      0.32 * change * sat(shift / 3);
    rig.begin(t, beat, (0.44 + 0.56 * weight) * energy, accent, glance, 0, 0, true);
    const { center, reach, fingers, contacts } = grip;
    const start = fits[gripIndex],
      end = fits[Math.min(gripIndex + 1, fits.length - 1)];
    fingers.forEach(({ tip }, i) => {
      tip.z += mix(start.depth[i], end.depth[i], move);
    });
    const { tip, roll, mute } = right(t);
    gear.update(t, contacts);
    fretFocus.position.set(center, 0, 0.008);
    const barre = Math.max(...fingers.map(f => f.barre));
    const flat = ease((barre - 0.002) / 0.01);
    // Roll the knuckles away from the speaking strings while the index
    // flattens. This leaves the little finger room to curl over a barre.
    const lh = basis(
      v(0.22 + 0.32 * flat, 0.5 + 0.13 * flat, 0.84 - 0.1 * flat),
      v(1, 0.06 - 0.75 * flat, -0.16 - 0.108 * flat),
    );
    // Let the wrist approach from behind the neck. Load the fingertips
    // without folding the whole hand upwards to align each knuckle.
    const [tilt, drop, follow, depth, thumbY, thumbZ, tuckLimit, bank, yaw] = start.shape.map((value, i) =>
      mix(value, end.shape[i], move),
    );
    lh.premultiply(turn(tilt, yaw, bank));
    const digits = rig.fingers.left;
    const offsets = digits.map(d => d.offset.clone().applyQuaternion(lh));
    const length = digits.map(d => d.limb.lengths[0] + d.limb.lengths[1] + d.tip);
    const frame = part.frames[gripIndex];
    const moving =
      refine &&
      t > frame.time &&
      t < frame.end &&
      (frame.notes.some(m => m.slide || m.into || m.bend.length || m.vibrato) || move > 0);
    const loaded =
      moving && fingers.some(f => f.pressed)
        ? fingers.map((f, i) =>
            f.pressed ? frame.notes.filter(n => n.finger === i + 1 && grip.heldStrings.includes(n.string)) : [],
          )
        : [];
    // A moving finger sees a different fret crown and pad angle between
    // cached grips. Resolve only the loaded digits against the current wire.
    for (let pass = 0; pass <= 5; pass++) {
      const wrist = v(center, -drop + reach * follow + grip.shared * (1 - follow), depth).sub(offsets[2]);
      const barIndex = fingers.reduce((a, f, i) => (f.barre > fingers[a].barre ? i : a), 0);
      // Bring the index base toward the bridge. The distal bearing surface
      // remains beside the fret as the other digits arch above thinner strings.
      const slope = mix(start.slope[barIndex], end.slope[barIndex], move);
      const span = length[barIndex + 1];
      const tuck = Math.min(tuckLimit, span * 0.23);
      const bar = fingers[barIndex].tip
        .clone()
        .sub(offsets[barIndex + 1])
        .add(v(-tuck, -span + 0.00015 + 0.5 * tuck, 0.002 + slope));
      // Ease the palm back from the shoulder of the neck as a flattened
      // finger travels to a new position, keeping the thumb behind it.
      if (!fingers[barIndex].pressed) bar.z -= 0.006 * 4 * move * (1 - move) * ease((move - 0.5) * 2);
      wrist.lerp(bar, flat);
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
            const max = length[i + 1] - 0.0001 + 0.033 * (1 - f.load);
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
      rig.digit('left', 0, point(v(x + 0.02, thumbY, thumbZ)), axis(v(0.25, 0, -1)));
      fingers.forEach((f, i) => {
        const dest = point(f.tip);
        const roll = ease((f.barre - 0.002) / 0.006);
        const actual = rig.digit('left', i + 1, dest, axis(v(0.02 + roll, 0.25, 1 - roll * 0.92)), f.barre);
        if (f.pressed) rig.tipError = Math.max(rig.tipError, actual.distanceTo(dest));
      });
      if (!loaded.length || pass === 5) break;
      rig.vrm.humanoid.update();
      rig.root.updateMatrixWorld(true);
      const faces = readPads(root);
      let changed = false;
      for (const [i, notes] of loaded.entries()) {
        if (!notes.length) continue;
        const projected = notes.map(n => padGap(faces[i], gear.update.pads[n.string - 1], notes.length > 1));
        if (!projected.every(Number.isFinite)) continue;
        const gap = (Math.min(...projected) + Math.max(...projected)) * 0.5;
        if (Math.abs(gap) < 0.00008) continue;
        fingers[i].tip.z -= Math.max(-0.0025, Math.min(0.0025, (pass < 1 ? 0.85 : 0.48) * gap));
        changed = true;
      }
      if (!changed) break;
    }
    if (!refine) {
      rig.vrm.humanoid.update();
      return;
    }
    pick.position.copy(tip);
    pick.rotation.z = roll * 0.8;
    const pinch = v(-0.004, 0.014, 0.012).applyQuaternion(pick.quaternion).add(tip);
    const anchor = [point(pinch.clone().add(v(0.005, 0.003, 0.006))), point(pinch)];
    // A thicker jacket needs more clearance at the upper bout.
    const loose = sleeves.some(s => s.side === 'right');
    const loosePole = instrument === 'tl62b' ? 1.05 : 0.974;
    const pole = bass ? v(-0.95, -0.34, 0.65) : v(-0.95, -0.24, loose ? loosePole : 0.755);
    const palm = q.clone().multiply(basis(v(-0.64 - roll * 0.32, 1, 0.018), v(1, 0.44, 0.01)));
    const pickHand = point(tip.clone().add(v(-0.047 - roll * 0.021, 0.051 - 0.013 * mute, 0.079 - 0.013 * mute)));
    const arm = rig.arms.right;
    const shoulder = rig.local(arm.a);
    const forward = rig.fingers.right[2].offset.clone().applyQuaternion(palm).normalize();
    const hand = pickHand.clone(),
      stance = palm.clone();
    // Distribute the stroke over elbow, wrist and grip. Reserve enough
    // thumb and index flexion to keep the rotating pick between their pads.
    for (let k = 0; k < 3; k++) {
      const elbow = solveBentChain(shoulder, hand.clone(), arm.lengths, pole);
      const line = hand.clone().sub(elbow).normalize();
      const aligned = new T.Quaternion().setFromUnitVectors(forward, line).multiply(palm);
      stance.copy(palm).slerp(aligned, 0.54);
      hand.copy(pickHand);
      for (let j = 0; j < 4; j++) {
        const i = j % 2,
          d = rig.fingers.right[i];
        const delta = anchor[i].clone().sub(d.offset.clone().applyQuaternion(stance)).sub(hand);
        const length = d.limb.lengths[0] + d.limb.lengths[1] + d.tip - (i ? 0.004 : 0.002);
        if (delta.length() > length) hand.addScaledVector(delta, 1 - length / delta.length());
      }
    }
    rig.solve(arm, hand, pole, stance);
    const thumb = rig.digit('right', 0, anchor[0], axis(v(1, 0.5, 0.3)));
    const indexTip = rig.digit('right', 1, anchor[1], axis(v(0.25, -0.95, 0.5)));
    rig.pinchError = Math.max(thumb.distanceTo(anchor[0]), indexTip.distanceTo(anchor[1]));
    for (let i = 2; i <= 4; i++) {
      const anchor = rig.local(rig.fingers.right[i].limb.a);
      const d = axis(v(-0.013 + 0.003 * i, -0.008 - 0.009 * force, -0.031));
      rig.digit('right', i, anchor.add(d), axis(v(0.28, -1, 0.2)));
    }
    rig.finish();
    attach(point(gear.strap[0]), point(gear.strap[1]), rig.local(rig.arms.left.a));
    cable.update(t);
  }
  // Symmetric look-ahead prevents a camera from following individual
  // finger changes or inheriting the full amplitude of every downbeat.
  function cameraTarget(t: number, fret: boolean) {
    const point = v();
    let total = 0;
    for (let i = -6; i <= 6; i++) {
      const w = 1 + Math.cos((i * Math.PI) / 7);
      const { grip, q, body } = mount(t + i * 0.052);
      const x = fret ? 0.86 * grip.center + 0.14 * (bass ? 0.57 : 0.45) : 0.081;
      point.addScaledVector(v(x, 0, 0.005).applyQuaternion(q).add(body), w);
      total += w;
    }
    return rig.world(point.multiplyScalar(1 / total));
  }
  const checkPalm = collectPalm(rig.vrm, root, part.strings, scale, frets);
  const calibration = fitPads(
    readPads,
    rig.root,
    root,
    gear.update,
    posePart,
    fits,
    t => update(t, 0.67, 0.4, false),
    () => {
      const wrist = rig.local(rig.arms.left.end);
      const angle =
        (wrist.clone().sub(rig.local(rig.arms.left.b)).angleTo(rig.local(rig.fingers.left[2].limb.a).sub(wrist)) *
          180) /
        Math.PI;
      return { ...checkPalm(), angle, reach: rig.reachError };
    },
  );
  return {
    root,
    rig,
    sleeves,
    posePart,
    touches,
    scale,
    frets,
    wire: gear.update,
    update,
    pick,
    fretFocus,
    part,
    jackAt,
    cameraTarget,
    calibration,
  };
}
