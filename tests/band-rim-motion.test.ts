import { describe, expect, it } from 'vitest';
import { AnimationMixer, LoadingManager, LoopOnce, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { exportCatch } from '../scripts/audience/rim-clip.mjs';
import type { Catch } from '../src/band/crowd/rim-pressure';
import type { Response } from '../src/band/crowd/drive';
import type { Show } from '../src/band/model';
import type { Shot } from '../src/band/director';
import { floorCuts } from '../src/band/audience';
import { coverArm } from '../src/band/crowd/neighbours';
import { applyPose } from '../scripts/audience/floor-rig.mjs';
import { planWithdrawals } from '../scripts/audience/withdrawals.mjs';
import { envelopes, clearance } from '../scripts/audience/cloth-envelope.mjs';
import {
  turnAside,
  drawIn,
  arcPose,
  elbowBasis,
  splitElbowArc,
  preparation,
  recoverySeconds,
  groupWindow,
  type Withdrawal,
} from '../src/band/crowd/withdrawal';
import { planRoutes } from '../scripts/audience/rim-clearance.mjs';
import { fitFront } from '../scripts/audience/front-support.mjs';
import { fitCatches } from '../scripts/audience/back-contact.mjs';
import { outfit } from '../scripts/audience/live-assets.mjs';
import { auditPalms } from '../scripts/audience/palm-audit.mjs';
import { listeners } from '../src/band/crowd/people.ts';
import { choreograph } from '../src/band/crowd/choreography.ts';
import { pathRate, pathReader } from '../src/band/crowd/flow.ts';
import { hz } from '../src/band/crowd/drive.ts';
import { rimPlan, rimFrame } from '../src/band/crowd/rim-camera.ts';

function fixture(styles = [0, 1, 3], scales = [1, 1, 1]) {
  const people = listeners(4 + styles.length).slice(4);
  const count = pathRate * 7 + 1;
  const paths = new Int16Array(2 * count * people.length);
  for (const [i, p] of people.entries()) {
    Object.assign(p, { id: i, scale: scales[i], style: styles[i], x: 0, z: 9 + i * 0.6, yaw: 0 });
    for (let j = 0; j < count; j++) {
      const t = j / pathRate;
      const k = 2 * (count * i + j);
      paths[k] = Math.round(140 * Math.sin(t * 5));
      // Optional fourth person stands alongside the left elbow.
      if (i === 3) {
        paths[k] -= 1080;
        paths[k + 1] = 19240;
        continue;
      }
      const v = 9 + 0.068 * Math.cos(15 * (t - 3.12));
      paths[k + 1] = Math.round(2000 * (i ? 9.635 + (i - 1) * 0.556 + 0.02 * Math.sin(t * 9) : v));
    }
  }
  const drive = Array(7 * hz).fill(0.63);
  const e: Catch = {
    visitor: 0,
    guard: 1,
    start: 3,
    time: 3.13,
    end: 3.26,
    nx: 0,
    nz: 1,
    speed: 2.2,
    cross: -0.4,
    impulse: 205,
    relays: [{ from: 1, to: 2, hit: 3.04, time: 3.08, depth: 1, impulse: 120, nx: 0, nz: 1 }],
  };
  const q: Response = {
    beat: drive.map((_, i) => (i * 1.94) / hz),
    drive,
    impact: drive,
    open: drive,
    bursts: [],
    catches: [e],
    solos: people.map(() => []),
  };
  fitCatches(people, q, outfit, paths);
  const acts = choreograph(people, q, paths);
  const models = people.map(p => outfit(p.style));
  function draw(t: number, sample = acts) {
    for (const [i, r] of models.entries()) {
      const { mark, pose } = sample[i](t);
      r.root.position.setScalar(0);
      r.root.scale.setScalar(1);
      r.root.quaternion.identity();
      applyPose(r, pose);
      r.root.rotation.y = mark.yaw;
      r.root.position.set(mark.x, 0, mark.z);
      r.root.scale.setScalar(people[i].scale);
      r.root.updateMatrixWorld(true);
    }
    return auditPalms(models[1].mesh, models[0].mesh);
  }
  return { q, paths, e, people, models, acts, draw };
}
describe('recovering into the crowd', () => {
  it('changes the elbow route and turn with the available space, preserving contact, timing and plants', () => {
    const { people, q, paths, e, draw, acts } = fixture([0, 1, 3, 4], [1, 1, 1, 1]);
    const clean = structuredClone(q);
    const clock = [e.start, e.time, e.end];
    const path = paths.slice();
    const at = e.end + 0.31;
    const before = acts[e.guard](at);
    const shell = envelopes(outfit);
    // A low elbow can meet the adjacent sleeve while a hand tucks inside the jacket.
    const near = (sample: typeof acts, t: number) => {
      const a = shell(people[e.guard], sample[e.guard](t));
      const b = shell(people[3], sample[3](t));
      return [a, b].map(o => clearance(a, 0, o, 0.05)?.gap ?? 0.05);
    };
    expect(near(acts, e.end + 0.15)[1]).toBeLessThan(-0.02);
    expect(near(acts, at)[0]).toBeLessThan(-0.02);

    planWithdrawals(people, q, paths, outfit);
    const packed = JSON.parse(JSON.stringify(q)) as Response;
    const next = choreograph(people, packed, paths);
    expect(paths).toEqual(path);
    expect([e.start, e.time, e.end]).toEqual(clock);
    const now = next[e.guard](at);
    expect(now.mark).toEqual(before.mark);
    expect(now.pose.feet).toEqual(before.pose.feet);
    expect(now.pose.hip).toEqual(before.pose.hip);
    expect(Math.abs(now.pose.yaw - before.pose.yaw)).toBeGreaterThan(5);
    for (const t of clock) {
      const { left, right } = draw(t, next);
      for (const pad of [left, right]) {
        expect(pad.padGap).toBeLessThan(0.001);
        expect(pad.penetration).toBeLessThan(0.001);
      }
    }
    for (let i = 0; i <= 72; i++) {
      const [own, other] = near(next, e.end + i / 120);
      expect(own).toBeGreaterThan(0);
      expect(other).toBeGreaterThan(0);
    }
    // A one-handed supporter also protects their *free* elbow.
    const rear = e.relays[0].support!;
    expect(packed.withdrawals![rear.guard][0].arms.map(a => a?.loaded)).toEqual(rear.pads!.map(Boolean));
    // The late pressure on the rear supporter extends the common clip.
    const { lo, hi } = groupWindow(e);
    expect(lo).toBeCloseTo(e.start - preparation);
    expect(hi).toBeCloseTo(
      Math.max(e.end, ...e.relays.map(x => Math.max(x.time, x.support?.end ?? 0))) + recoverySeconds,
    );
    for (const h of [e, rear]) {
      const [lead, follow] = packed.withdrawals![h.guard][0].swings!;
      expect(lead.at - lead.width).toBeCloseTo(lo, 12);
      expect(follow.at + follow.width).toBeCloseTo(hi, 12);
      expect(follow.width).toBeGreaterThanOrEqual(1.07);
      const tail = hi + follow.tail * 0.52,
        mid = next[h.guard](tail);
      next[h.guard](lo);
      expect(next[h.guard](tail)).toEqual(mid);
    }
    next[e.guard](5.4);
    next[e.guard](0.93);
    expect(next[e.guard](at)).toEqual(now);
    const restored = hi + packed.withdrawals![e.guard][0].swings![1].tail + 1 / 60;
    expect(next[e.guard](restored)).toEqual(acts[e.guard](restored));
    // Move only the bystander, leaving everyone's timing and scale intact.
    for (let i = (3 * path.length) / 4; i < path.length; i += 2) path[i] -= 3520;
    planWithdrawals(people, clean, path, outfit);
    const open = choreograph(people, clean, path)[e.guard](at);
    expect(Math.abs(open.pose.yaw - before.pose.yaw)).toBeLessThan(Math.abs(now.pose.yaw - before.pose.yaw));
    expect(open.pose.arms[0]).not.toEqual(now.pose.arms[0]);
  }, 20000);
  it('follows one bounded elbow arc across seek points, without turning under a second palm', () => {
    const { acts, e } = fixture();
    const offsets = [3, -1, 6, 2, 4, 2, -3, 5, 0.019, -0.02, 0.018, 9, -4, 3];
    const locked = e.end + 0.115;
    const sample: Withdrawal = {
      release: e.end,
      turnAt: locked,
      turn: [0, 0, 0],
      arms: [
        {
          loaded: true,
          delay: 0.02,
          settle: 0.57,
          guard: [18, 23, 90, 28, 1, -9],
          bow: Array.from({ length: 9 }, () => offsets.slice()),
        },
        null,
      ],
    };
    const plain = structuredClone(sample);
    delete plain.arms[0]!.bow;
    function poseAt(dt: number, r: Withdrawal) {
      const t = e.end + dt,
        pose = acts[e.guard](t).pose;
      turnAside(pose, t, [r]);
      drawIn(pose, t, [r]);
      return pose;
    }
    // The offline linearization and the two-pass player must give the
    // same result. The recording time may arrive in either direction.
    for (const dt of [0.2, -0.104, 0, 0.63, 0.07, 0.2]) {
      const actual = poseAt(dt, sample);
      const expected = poseAt(dt, plain);
      if (e.end + dt <= locked) expect(actual.yaw).toBe(expected.yaw);
      const target = expected.palms?.[0]?.target.toArray();
      arcPose(expected, 0, offsets, e.end + dt - locked);
      expect(actual.arms[0].every((u, j) => Math.abs(u - expected.arms[0][j]) < 1e-10)).toBe(true);
      expect(actual.roll).toBeCloseTo(expected.roll, 10);
      expect(actual.yaw).toBeCloseTo(expected.yaw, 10);
      expect(actual.shoulders![0]![1]).toBeCloseTo(-3, 10);
      expect(actual.palms?.[0]?.target.toArray()).toEqual(target);
      if (actual.palms?.[0]) {
        expect(actual.palms[0].swivel).toBeCloseTo(expected.palms![0]!.swivel!, 10);
        if (dt > 0) expect(actual.palms[0].gather![0]).toBeCloseTo(expected.palms![0]!.gather![0], 10);
      }
    }
    expect(poseAt(1.5, sample)).toEqual(poseAt(1.5, plain));
  });

  it('fades the local elbow correction smoothly at either end and stays inside its angle bounds', () => {
    const weight = (dt: number) =>
      Array.from({ length: 9 }, (_, k) => elbowBasis(dt, k)).reduce((a, b) => a + b, 0);
    for (let i = -150; i < 344; i++) {
      const x = weight(i / 240);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1 + 1e-12);
    }
    for (const edge of [-0.6, 1.2]) {
      expect(weight(edge)).toBeLessThan(1e-12);
      expect(Math.abs(weight(edge + 0.0001) - weight(edge - 0.0001)) / 0.0002).toBeLessThan(1e-5);
    }
    for (let n = 0; n < 9; n++) {
      const at = (n - 2) * 0.15;
      const before = elbowBasis(at - 0.00005, n);
      const next = elbowBasis(at + 0.00005, n);
      expect(next).toBeCloseTo(before, 12);
    }
  });

  it('refines a tight elbow path without retiming or displacing either end', () => {
    const coarse = Array.from({ length: 9 }, (_, i) => [Math.sin(i) * 16, i === 3 ? 0.105 : 0, (i - 2) * 4]);
    const fine = splitElbowArc(coarse);
    expect(fine).toHaveLength(21);
    const at = (dt: number, knots: number[][], axis: number) =>
      knots.reduce((x, k, n) => x + k[axis] * elbowBasis(dt, n, knots.length), 0);
    for (let i = -165; i <= 300; i++)
      for (let axis = 0; axis < 3; axis++) {
        expect(at(i / 240, fine, axis)).toBeCloseTo(at(i / 240, coarse, axis), 11);
      }
    fine[10][0] += 2;
    for (const t of [-0.4, 0.1, 0.5, 0.96]) expect(at(t, fine, 0)).toBeCloseTo(at(t, coarse, 0), 12);
    expect(at(0.3, fine, 0)).toBeGreaterThan(at(0.3, coarse, 0));
  });

  it('leaves an unoccupied rim and floor-hand support alone', () => {
    const { q, people, paths, e, acts } = fixture();
    const pose = acts[1](e.end + 0.3).pose;
    pose.support = { side: 1, x: 0, z: 0.1, weight: 1 };
    const copy = structuredClone(pose);
    const sample: Withdrawal = {
      release: e.end,
      turnAt: e.end,
      turn: [15, 4, 7],
      arms: [{ loaded: true, delay: 0, settle: 0.5, guard: [9, 12, 89, 23, 6, 6] }, null],
    };
    turnAside(pose, e.end + 0.3, [sample]);
    drawIn(pose, e.end + 0.3, [sample]);
    expect(pose.arms).toEqual(copy.arms);
    expect(pose.yaw).toBe(copy.yaw);
    q.catches = [];
    planWithdrawals(people, q, paths, outfit);
    expect(q.withdrawals?.flat() ?? []).toHaveLength(0);
  });
});

describe('paired skin contact', () => {
  for (const [styles, scales] of [
    [
      [0, 1, 3],
      [1, 1, 1],
    ],
    [
      [10, 11, 2],
      [0.94, 0.99, 1.025],
    ],
    [
      [3, 6, 9],
      [1.01, 0.95, 1.06],
    ],
  ]) {
    it('seats opposing palms on moving shirts across styles ' + styles.join('/'), () => {
      const { e, models, draw } = fixture(styles, scales);
      const rear = e.relays[0].support!;
      expect(rear.pads?.filter(Boolean)).toHaveLength(1);
      const before = draw(e.time);
      let samples = 0;
      for (let i = 0; i <= 24; i++) {
        const t = e.start + ((e.end - e.start) * i) / 24;
        const { left, right } = draw(t);
        expect(left.bind[0]).toBeGreaterThan(0.018);
        expect(right.bind[0]).toBeLessThan(-0.018);
        const pads = [left, right];
        if (t >= rear.start && t <= rear.end) {
          const other = auditPalms(models[2].mesh, models[1].mesh);
          pads.push(rear.side ? other.right : other.left);
          samples++;
        }
        for (const pad of pads) {
          expect(pad.padGap).toBeLessThan(0.001);
          expect(pad.penetration).toBeLessThan(0.001);
          expect(pad.bind[1]).toBeGreaterThan(1.3);
          expect(pad.bind[1]).toBeLessThan(1.48);
        }
        const bones = models[1].bones;
        for (const side of ['Left', 'Right']) {
          expect(bones[side + 'LowerArm'].position.length()).toBeCloseTo(0.305, 9);
          expect(bones[side + 'Hand'].position.length()).toBeCloseTo(0.26, 9);
          expect(bones[side + 'Grip'].quaternion.w).toBeCloseTo(1, 8);
        }
      }
      expect(samples).toBeGreaterThan(5);
      draw(6);
      draw(0.3);
      expect(draw(e.time)).toEqual(before);
    });
  }
  it('leans into a longer reach, preserving shirt contact without scaling the arms', () => {
    const { q, people, paths, e, draw } = fixture();
    // Move the visitor 90 mm away without moving the receiver or the support.
    for (let j = 1; j < paths.length / 3; j += 2) paths[j] -= 180;
    fitFront(people, q, paths);
    expect(q.catches).toHaveLength(1);
    expect(e.stance).toBeDefined();
    for (const t of [e.start, e.time, e.end]) {
      const pair = draw(t);
      for (const palm of [pair.left, pair.right]) {
        expect(palm.padGap).toBeLessThan(0.001);
        expect(palm.penetration).toBeLessThan(0.001);
      }
    }
  });

  it('keeps a balance cue without exporting phantom hand contacts when the partner is unreachable', () => {
    const { q, people, paths, e } = fixture();
    for (let j = 1; j < paths.length / 3; j += 2) paths[j] -= 1600;
    fitFront(people, q, paths);
    expect(q.catches).toHaveLength(0);
    expect(q.yields).toEqual([e]);
    expect(q.yields![0].impulse).toBe(205);
    expect(e.pads).toBeUndefined();
    expect(e.relays.every(r => !r.support)).toBe(true);
    expect(choreograph(people, q, paths)[e.guard](e.time).pose.palms).toBeUndefined();
    expect(rimPlan(q, pathReader(paths, people.length), people.length)).toEqual([]);
  });

  for (const supported of [true, false]) {
    it('delays the actual rear recoil and replants a foot with hand support ' + supported, () => {
      const { e, people, q, paths, models } = fixture();
      const link = e.relays[0];
      if (!supported) delete link.support;
      // Keep all travel and preparation, zero only the transmitted load.
      const control = structuredClone(q);
      const quiet = control.catches![0].relays[0];
      quiet.impulse = 0;
      if (quiet.support) quiet.support.impulse = 0;
      const actors = [q, control].map(data => choreograph(people, data, paths)[link.to]);
      const model = models[link.to];
      function separation(dt: number, name: string) {
        const [a, b] = actors.map(act => {
          const { pose, mark } = act(link.time + dt);
          applyPose(model, pose);
          return model.bones[name].getWorldPosition(new Vector3()).applyAxisAngle(new Vector3(0, 1, 0), mark.yaw);
        });
        return a.sub(b);
      }
      expect(separation(-0.016, 'UpperChest').length()).toBeLessThan(0.001);
      expect(separation(0.095, 'UpperChest').z).toBeGreaterThan(0.01);
      const swing = Array.from({ length: 12 }, (_, k) =>
        Math.max(...['LeftFoot', 'RightFoot'].map(n => separation(0.1 + 0.05 * k, n).length())),
      );
      expect(Math.max(...swing)).toBeGreaterThan(0.01);
    });
  }

  it('can swivel the receiving elbow and change the approach without peeling the palm off the shirt', () => {
    const { e, draw, models } = fixture();
    const elbow = () => models[e.guard].bones.LeftLowerArm.getWorldPosition(new Vector3());
    draw(e.time);
    const straight = elbow();
    draw(e.start - 0.2);
    const original = elbow();
    Object.assign(e.pads![0], { before: [22, -10, 0.062], after: [16, -12], swivel: -18 });
    draw(e.start - 0.2);
    expect(elbow().distanceTo(original)).toBeGreaterThan(0.01);
    for (const t of [e.start, e.time, e.end]) {
      const { left, right } = draw(t);
      for (const pad of [left, right]) {
        expect(pad.padGap).toBeLessThan(0.001);
        expect(pad.penetration).toBeLessThan(0.001);
      }
      if (t === e.time) expect(elbow().distanceTo(straight)).toBeGreaterThan(0.02);
    }
  });
  it('routes the receiving elbow around a bystander without moving either palm seat', () => {
    const { q, paths, people, e, draw, models } = fixture([0, 1, 3, 4], [1, 1, 1, 1]);
    const at = (id: number, name: string) => models[id].bones[name].getWorldPosition(new Vector3());
    function spacing(t: number) {
      draw(t);
      const shoulder = at(3, 'RightUpperArm');
      const sleeve = shoulder.clone().lerp(at(3, 'RightLowerArm'), 0.54);
      const elbow = at(e.guard, 'LeftLowerArm');
      return Math.min(elbow.distanceTo(shoulder), elbow.distanceTo(sleeve));
    }
    const times = [e.start - 0.125, e.time, e.end + 0.15];
    const prior = times.map(spacing);
    planRoutes(people, q, paths);
    times.forEach((t, i) => expect(spacing(t)).toBeGreaterThan(prior[i] + 0.01));
    for (const t of [e.start, e.time, e.end]) {
      const { left, right } = draw(t);
      for (const pad of [left, right]) {
        expect(pad.padGap).toBeLessThan(0.001);
        expect(pad.penetration).toBeLessThan(0.001);
      }
    }
    const saved = structuredClone(e.pads);
    planRoutes(people, q, paths);
    expect(e.pads).toEqual(saved);
    // Moving the bystander out of reach must clear the previous detour.
    for (let i = (3 * paths.length) / 4; i < paths.length; i += 2) paths[i] -= 4000;
    planRoutes(people, q, paths);
    for (const seat of e.pads!) {
      expect(seat.swivel).toBeUndefined();
      expect(seat.before).toBeUndefined();
      expect(seat.after).toBeUndefined();
    }
  });
  it('retains two palms, rear support and real contact times after an isolated GLB round trip', async () => {
    const { people, acts, e } = fixture();
    const lo = 2.771,
      hi = 3.643;
    const bytes = await exportCatch({ ...e, lo, hi }, people, acts, true);
    const loader = new GLTFLoader(
      new LoadingManager().setURLModifier(() => {
        throw Error('An isolated catch must not fetch a resource.');
      }),
    );
    const { scene, animations } = await loader.parseAsync(bytes, '');
    expect(animations).toHaveLength(1);
    const clip = animations[0];
    expect(clip.duration).toBeCloseTo(hi - lo, 6);
    expect(clip.tracks).toHaveLength(3 * 27);
    const { contact, compression, release, relays } = scene.userData;
    expect([contact, compression, release]).toEqual([e.start - lo, e.time - lo, e.end - lo]);
    const hand = e.relays[0].support!;
    expect(relays).toMatchObject([
      {
        from: 'P002',
        to: 'P003',
        palm: hand.side ? 'right' : 'left',
        touch: hand.start - lo,
        release: hand.end - lo,
      },
    ]);
    const skins = new Map<number, SkinnedMesh>();
    scene.traverse(o => {
      if (o instanceof SkinnedMesh) {
        expect(o.skeleton.bones).toHaveLength(28);
        skins.set(Number(o.skeleton.bones[0].name.slice(1, 4)) - 1, o);
      }
    });
    expect(skins.size).toBe(3);
    const mixer = new AnimationMixer(scene);
    mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    for (const [h, sides] of [
      [e, ['left', 'right']],
      [hand, [hand.side ? 'right' : 'left']],
    ] as const) {
      for (const t of [h.time, h.start, h.end, (h.start + h.end) / 2]) {
        mixer.setTime(t - lo);
        scene.updateMatrixWorld(true);
        const pair = auditPalms(skins.get(h.guard)!, skins.get(h.visitor)!);
        for (const side of sides) {
          expect(pair[side].padGap).toBeLessThan(0.001);
          expect(pair[side].penetration).toBeLessThan(0.001);
        }
      }
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
  });
  it('does not tuck a loaded wrist or let another posture linger after the hold', () => {
    const { acts, e } = fixture();
    const pose = acts[e.guard](e.time).pose;
    const prior = structuredClone(pose.arms);
    const request = { start: e.start, end: e.end, angles: [0, 8, 127, 25, 0, 2] };
    coverArm(pose, 0, e.time, request);
    expect(pose.arms).toEqual(prior);
    expect(acts[e.guard](e.end + 0.6).pose.palms).toBeUndefined();
    const next = acts[0](1).pose;
    coverArm(next, 1, e.time, request);
    next.arms[1].forEach((angle, i) => expect(angle).toBeCloseTo(request.angles[i], 10));
    expect(acts[0](1).pose.arms[1]).not.toEqual(request.angles);
  });
  it('keeps both hands in the close shot, preserves cut times and protects the singer', () => {
    const { e, q, paths } = fixture();
    const plan = rimPlan(q, pathReader(paths, 3), 3);
    expect(plan).toHaveLength(1);
    const { eye, aim } = rimFrame(plan, e.time);
    expect(eye.z).toBeGreaterThan(aim.z);
    expect(aim.distanceTo(new Vector3(0, 0.32, 9.32))).toBeLessThan(0.16);
    expect(rimFrame(plan, 0).eye).toEqual(rimFrame([], 0).eye);
    const cuts: Shot[] = [0, 1, 4.5, 5.4].map((time, i) => ({
      time,
      end: [1, 4.5, 5.4, 7][i],
      lens: 'wide',
      player: 0,
      side: 1,
    }));
    const show: Pick<Show, 'sync'> = {
      sync: [
        { midi: 0, video: 0 },
        { midi: 7, video: 7 },
      ],
    };
    const copy = structuredClone(cuts);
    copy[1].lens = 'vocal';
    for (const shots of [cuts, copy]) floorCuts(shots, q, show, { events: [], rim: plan });
    expect(cuts[1].lens).toBe('rim');
    expect(cuts.map(s => s.time)).toEqual([0, 1, 4.5, 5.4]);
    expect(copy[1].lens).toBe('vocal');
  });
});
