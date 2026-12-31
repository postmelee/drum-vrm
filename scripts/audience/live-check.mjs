import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, LoopOnce, LoadingManager, Vector3, Quaternion } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { auditPalms, trackPalm } from './palm-audit.mjs';
import { liveOptions } from './live-options.mjs';
import { join } from 'node:path';
import { clubPlan, duration } from './club-bake.mjs';
import { centerZ } from '../../src/band/crowd/people.ts';
import { applyPose, makeRig } from './rig.mjs';

const { dir, reference, solos } = liveOptions();
const loader = new GLTFLoader(
  new LoadingManager().setURLModifier(() => {
    throw Error('Unexpected external request');
  }),
);
const plan = clubPlan(reference);
const rig = makeRig();
const footPads = [-0.078, 0.195].flatMap(z => [-0.056, 0.056].map(x => new Vector3(x, -0.095, z)));
const point = new Vector3(),
  target = new Vector3();

async function test(file, count, solo) {
  const buf = readFileSync(join(dir, file + '.glb'));
  const { scene, animations } = await loader.parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    '',
  );
  assert.equal(animations.length, 1);
  const [clip] = animations;
  const seconds = solo?.seconds ?? duration;
  assert.ok(Math.abs(clip.duration - seconds) < 1e-5);
  assert.equal(clip.tracks.length, 27 * count);
  const skins = [],
    bones = new Set();
  scene.traverse(o => {
    if (o.isSkinnedMesh) skins.push(o);
    if (o.isBone) bones.add(o.name);
  });
  assert.equal(skins.length, count);
  assert.equal(bones.size, 28 * count);
  const q = new Quaternion(),
    previous = new Quaternion();
  let seam = 0,
    keys = 0;
  for (const track of clip.tracks) {
    assert.ok(bones.has(track.name.split('.')[0]));
    assert.ok(track.validate());
    const { times, values } = track;
    const width = track.getValueSize();
    assert.equal(times[0], 0);
    assert.equal(times.at(-1), clip.duration);
    keys += times.length;
    for (let i = 0; i < times.length; i++) {
      if (i) assert.ok(times[i] > times[i - 1]);
      if (width === 4) {
        q.fromArray(values, 4 * i);
        assert.ok(Math.abs(q.length() - 1) < 1e-6);
        if (i) assert.ok(q.dot(previous) > 0, track.name);
        previous.copy(q);
      }
    }
    const sign = width === 4 && q.dot(previous.fromArray(values)) < 0 ? -1 : 1;
    for (let k = 0; k < width; k++) seam = Math.max(seam, Math.abs(values[k] - sign * values.at(k - width)));
  }
  console.log(file, { count, keys, seam });
  assert.ok(seam < 0.000001, 'loop boundary');
  const ids = skins.map(skin => (solo ? 0 : Number(/^P(\d+)_/.exec(skin.skeleton.bones[0].name)?.[1]) - 1));
  assert.equal(new Set(ids).size, count);
  if (file === 'Loops/Entrants') assert.deepEqual(new Set(ids), plan.visitors);
  const feet = skins.map(skin => {
    assert.equal(skin.parent, scene);
    assert.equal(skin.skeleton.bones.length, 28);
    const w = skin.geometry.attributes.skinWeight;
    for (let k = 0; k < w.count; k++) assert.ok(Math.abs(w.getX(k) + w.getY(k) + w.getZ(k) + w.getW(k) - 1) < 1e-5);
    return ['LeftFoot', 'RightFoot'].map(s => skin.skeleton.bones.find(b => b.name.endsWith(s)));
  });
  const mixer = new AnimationMixer(scene),
    action = mixer.clipAction(clip);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const frames = Math.round(seconds * (solo ? 480 : count < plan.people.length ? 240 : 120));
  let lowest = Infinity,
    err = 0,
    highest = 0,
    contacts = 0,
    near = 0;
  let min = Infinity;
  const markers = [];
  for (let i = 0; i <= frames; i++) {
    const t = (seconds * i) / frames;
    mixer.setTime(Math.min(t, clip.duration));
    scene.updateMatrixWorld(true);
    for (let j = 0; j < count; j++) {
      const { pose, mark } = solo ? { pose: solo.pose((solo.beats * i) / frames) } : plan.sample(ids[j], t);
      if (mark) {
        for (let k = 0; k < j; k++) {
          const other = markers[k];
          min = Math.min(min, (mark.x - other.x) ** 2 + (mark.z - other.z) ** 2);
        }
        markers[j] = mark;
      }
      const expected = applyPose(rig, pose);
      for (let k = 0; k < 2; k++) {
        const matrix = feet[j][k].matrixWorld;
        for (const pad of footPads) lowest = Math.min(lowest, point.copy(pad).applyMatrix4(matrix).y);
        point.setFromMatrixPosition(matrix);
        highest = Math.max(highest, point.y);
        const { pos, heel } = expected.feet[k];
        if (heel > 0) continue;
        target.copy(pos);
        if (mark) {
          const c = Math.cos(mark.yaw) * plan.people[ids[j]].scale,
            s = Math.sin(mark.yaw) * plan.people[ids[j]].scale;
          target.set(
            -mark.x - c * pos.x - s * pos.z,
            pos.y * plan.people[ids[j]].scale,
            centerZ - mark.z + s * pos.x - c * pos.z,
          );
        }
        const delta = point.distanceTo(target);
        err = Math.max(delta, err);
        contacts++;
        if (delta > 0.001) near++;
      }
    }
  }
  console.log(file, { frames, lowest, err, highest, contacts, near, ...(count > 1 ? { minGap: Math.sqrt(min) } : {}) });
  assert.ok(contacts > 0 && highest > 0.21);
  assert.ok(lowest > -0.001);
  assert.ok(err < 0.001);
  if (count > 1) assert.ok(Math.sqrt(min) > 0.45);
  if (file === 'Club') {
    // LoopOnce + clampWhenFinished paused the action at the seam. Rewind it before seeking the holds.
    action.reset().play();
    const byId = new Map(ids.map((id, i) => [id, skins[i]]));
    let samples = 0,
      separation = 0,
      gap = 0,
      penetration = 0;
    // Re-evaluate the loaded mesh at key and half-key times, plus the
    // exact pressure boundaries, including the one-handed supports.
    for (const h of plan.holds) {
      const fixed = {};
      const times = [h.start, h.end];
      for (let j = Math.ceil(h.start * 480); j < h.end * 480; j++) times.push(j / 480);
      for (const time of times) {
        mixer.setTime(time - plan.pad);
        scene.updateMatrixWorld(true);
        const hands = auditPalms(byId.get(h.guard), byId.get(h.visitor));
        for (const side of h.side == null ? ['left', 'right'] : [h.side ? 'right' : 'left']) {
          const hand = hands[side];
          fixed[side] ??= trackPalm(byId.get(h.guard), byId.get(h.visitor), side, hand.point);
          separation = Math.max(separation, fixed[side]());
          samples++;
          gap = Math.max(gap, hand.padGap);
          penetration = Math.max(penetration, hand.penetration);
        }
      }
    }
    console.log('Reimported palm contacts', { catches: plan.cues.catches.length, samples, gap, penetration, separation });
    assert.ok(separation < 0.001, 'GLB palm drift');
    assert.ok(gap < 0.001 && penetration < 0.001, 'GLB palm surface error');
  }
}
for (const move of solos) await test('Loops/' + move.name, 1, move);
await test('Loops/Entrants', plan.visitors.size);
await test('Club', plan.people.length);
