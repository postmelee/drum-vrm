import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, LoopOnce, Vector3, Quaternion } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { routines, places, sampleRate } from './bake.mjs';
import { solos } from './duel.mjs';
import { makeRig, applyPose } from './rig.mjs';

const loader = new GLTFLoader();
loader.manager.setURLModifier(() => {
  throw Error('Expected embedded buffers only');
});
const base = '.local/audience.noindex/Show/';
const point = new Vector3();
const rig = makeRig();

function checkTrack(track, sec, hz) {
  assert.ok(track.validate(), track.name);
  const times = track.times,
    values = track.values;
  const quaternion = track.name.endsWith('.quaternion');
  const n = quaternion ? 4 : 3;
  assert.equal(track.getValueSize(), n);
  assert.equal(times.length, Math.round(hz * sec) + 1);
  assert.equal(times[0], 0);
  assert.equal(times.at(-1), sec);
  for (let j = 0; j < times.length; j++) {
    if (j > 0) assert.ok(times[j] > times[j - 1]);
    if (!quaternion) continue;
    const q = new Quaternion().fromArray(values, j * 4);
    assert.ok(Math.abs(q.length() - 1) < 1e-6);
    if (j > 0) assert.ok(q.dot(new Quaternion().fromArray(values, j * 4 - 4)) > 0.985, track.name);
  }
  const a = values.slice(0, n),
    b = values.slice(-n);
  const sign = quaternion && a.reduce((sum, v, j) => sum + v * b[j], 0) < 0 ? -1 : 1;
  for (let j = 0; j < n; j++) assert.ok(Math.abs(a[j] - b[j] * sign) < 1e-6, track.name + ' seam');
}

const data = [];
for (const file of ['Cap', 'Beanie', 'Pit', 'Duel', ...routines.map(r => 'Loops/' + r.name)]) {
  const { scene, animations } = await loader.parseAsync(Uint8Array.from(readFileSync(base + file + '.glb')).buffer, '');
  const group = file === 'Pit' || file === 'Duel';
  const many = file === 'Cap' || file === 'Beanie';
  const skins = [];
  scene.traverse(o => {
    if (o.isSkinnedMesh) skins.push(o);
  });
  assert.equal(skins.length, group ? (file === 'Pit' ? 6 : 2) : 1);
  assert.equal(animations.length, many ? 7 : 1);
  for (const mesh of skins) {
    assert.equal(mesh.parent, scene);
    assert.equal(mesh.skeleton.bones.length, 28);
    const { skinWeight: w } = mesh.geometry.attributes;
    for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-5);
  }
  for (const clip of animations) {
    const source = routines.find(r => r.name === clip.name);
    assert.ok(group ? clip.name === file : !!source);
    if (!many && !group) assert.equal(file, 'Loops/' + source.name);
    assert.equal(clip.tracks.length, 27 * skins.length);
    const hz = sampleRate(file === 'Duel' ? solos[0] : (source ?? routines[0]));
    for (const track of clip.tracks) {
      assert.ok(scene.getObjectByName(track.name.split('.')[0])?.isBone);
      checkTrack(track, clip.duration, hz);
    }
    const mixer = new AnimationMixer(scene);
    const action = mixer.clipAction(clip);
    action.loop = LoopOnce;
    action.clampWhenFinished = true;
    action.play();
    // Sample both the keys and the interpolated pose halfway between.
    let min = Infinity,
      error = 0,
      planted = 0,
      peak = 0;
    const performers = skins.map((skin, index) => {
      const prefix = group ? 'P' + (index + 1) + '_' : '';
      const feet = ['LeftFoot', 'RightFoot'].map(name => skin.skeleton.getBoneByName(prefix + name));
      const parent = skin.skeleton.getBoneByName(prefix + 'Hips').parent;
      const routine = file === 'Duel' ? solos[index] : file === 'Pit' ? routines[index] : source;
      const beats = file === 'Pit' ? 8 : routine.beats;
      const phase = file === 'Pit' ? places[index][4] : 0;
      return { feet, parent, routine, beats, phase };
    });
    const count = Math.round(clip.duration * hz * 2);
    const pads = [-0.078, 0.195].flatMap(z => [-0.056, 0.056].map(x => new Vector3(x, -0.095, z)));
    for (let i = 0; i <= count; i++) {
      mixer.setTime((i / count) * clip.duration);
      scene.updateMatrixWorld(true);
      for (const { feet, parent, routine, beats, phase } of performers) {
        const p = routine.pose(phase + (beats * i) / count);
        const result = applyPose(rig, p);
        for (const [side, foot] of feet.entries()) {
          for (const pad of pads) min = Math.min(min, point.copy(pad).applyMatrix4(foot.matrixWorld).y);
          const actual = point.setFromMatrixPosition(foot.matrixWorld);
          peak = Math.max(peak, actual.y);
          const target = result.feet[side];
          if (target.heel !== 0) continue;
          error = Math.max(error, actual.distanceTo(target.pos.applyMatrix4(parent.matrixWorld)));
          planted++;
        }
      }
    }
    mixer.stopAllAction();
    assert.ok(planted > 0);
    assert.ok(peak > 1e-3 && peak < 1.32);
    assert.ok(min > -0.001, file + ' floor ' + min);
    assert.ok(error < 0.001, file + ' contact ' + error);
    data.push({ file, clip: clip.name, count: count + 1, planted, minYmm: min * 1e3, errorMM: error * 1e3, peak });
  }
}
console.table(data);
console.log(
  'GLB poses tested',
  data.reduce((n, r) => n + r.count, 0),
);
