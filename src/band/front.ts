import type { VRMExpressionMorphTargetBind } from '@pixiv/three-vrm';
import type { PlayerRig } from './human';
import type { Phrasing } from './phrasing';
import { at, before, ease, sat, type Voice } from './model';
import { turn, v, type V } from './space';
import { microphone } from './vocal';

// Treat a tied note as one breath. Allow a gap between mouth releases
// without sending the head back to the instrument between syllables.
export function vocalCurve(voice: Voice[]) {
  if (!voice.length) throw Error('Missing vocal line.');
  const phrases: { time: number; end: number }[] = [];
  const notes: Voice[] = [];
  let low = Infinity,
    high = -Infinity;
  for (const n of voice) {
    const p = phrases.at(-1);
    if (!p || n.time > p.end + 1.07) phrases.push({ time: n.time, end: n.end });
    else p.end = Math.max(n.end, p.end);
    const last = notes.at(-1);
    if (last && n.tie && last.pitch === n.pitch && n.time <= last.end + 0.06)
      last.end = Math.max(last.end, n.end);
    else notes.push({ ...n });
    low = Math.min(low, n.pitch);
    high = Math.max(high, n.pitch);
  }
  // Different vocal tracks can overlap. A short note may finish before
  // an earlier sustain. Keep the search bounded even when seeking backwards.
  let furthest = -Infinity;
  const soundingUntil = notes.map(n => (furthest = Math.max(furthest, n.end)));
  return (t: number) => {
    let focus = 0,
      open = 0,
      active = false;
    for (let j = before(phrases, t + 0.74, at); j >= 0 && phrases[j].end > t - 0.77; j--) {
      const p = phrases[j];
      focus = Math.max(focus, ease((t + 0.74 - p.time) / 0.65) * ease((p.end + 0.77 - t) / 0.65));
    }
    for (let i = before(notes, t + 0.055, at); i >= 0 && soundingUntil[i] > t - 0.084; i--) {
      const n = notes[i],
        age = t - n.time;
      active ||= age >= 0 && t < n.end;
      const pitch = (n.pitch - low) / Math.max(1, high - low);
      const envelope = ease((age + 0.055) / 0.103) * ease((n.end - t + 0.084) / 0.126);
      const attack = Math.exp(-((age - 0.08) ** 2) / 0.0049);
      const vowel = 0.42 + 0.25 * pitch + 0.24 * attack + 0.048 * Math.sin(16 * age);
      open = Math.max(open, envelope * vowel);
    }
    return { focus, open, active };
  };
}

// Estimate the front of the lips once in neutral head coordinates. Many
// primitives use the same morph array. Body or eye motion must not drag
// the microphone around on stage. A rig without an aa morph uses a head
// height estimate and still gets the same body and hand choreography.
function mouthOffset(rig: PlayerRig) {
  rig.root.updateMatrixWorld(true);
  const head = rig.head.matrixWorld.clone().invert();
  const p = v();
  const xs: number[] = [],
    ys: number[] = [],
    zs: number[] = [];
  const seen = new Set<unknown>();
  for (const bind of rig.vrm.expressionManager?.getExpression('aa')?.binds ?? []) {
    if (!('primitives' in bind) || !('index' in bind)) continue;
    const { primitives, index } = bind as VRMExpressionMorphTargetBind;
    for (const mesh of primitives) {
      const g = mesh.geometry;
      const delta = g.morphAttributes.position?.[index];
      if (!delta || seen.has(delta)) continue;
      seen.add(delta);
      for (let i = 0; i < delta.count; i++) {
        p.fromBufferAttribute(delta, i);
        if (!g.morphTargetsRelative) p.sub(v().fromBufferAttribute(g.attributes.position, i));
        if (p.lengthSq() < 1e-6) continue;
        mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).applyMatrix4(head);
        if (Math.abs(p.x) > 0.07 || Math.abs(p.y) > 0.13 || p.z < 0.015 || p.z > 0.21) continue;
        xs.push(p.x);
        ys.push(p.y);
        zs.push(p.z);
      }
    }
  }
  const sample = (a: number[], u: number) => a.sort((a, b) => a - b)[Math.floor((a.length - 1) * u)];
  if (ys.length >= 6) return v(sample(xs, 0.5), sample(ys, 0.5), sample(zs, 0.975));
  const eye = rig.vrm.humanoid.getNormalizedBoneNode('leftEye');
  const y = eye ? eye.getWorldPosition(v()).applyMatrix4(head).y : 0.055;
  return v(0, y - 0.057, 0.093).multiplyScalar(Math.max(0.73, Math.min(1.4, rig.hipHeight / 0.87)));
}

export function singAndPlay(rig: PlayerRig, voice: Voice[]) {
  const cue = vocalCurve(voice);
  const offset = mouthOffset(rig);
  const mouth = () =>
    offset
      .clone()
      .applyQuaternion(rig.sideQ.clone().multiply(rig.head.getWorldQuaternion(rig.sideQ.clone())))
      .add(rig.local(rig.head));
  function face(phrase: Phrasing, beat: number, focus: number) {
    if (!focus) return;
    const turnToStand = turn(
      -0.046 + 0.22 * phrase.nod - 0.035 * phrase.breath,
      -0.073 + 0.035 * phrase.balance + 0.039 * Math.sin(beat * 0.72),
      -0.047 * phrase.stress + 0.034 * phrase.breath,
    );
    const normal = rig.sideQ.clone().multiply(rig.head.getWorldQuaternion(rig.sideQ.clone()));
    rig.orient(rig.head, normal.slerp(turnToStand, focus));
  }
  // Reuse the strap fit pass. Translate the upper body, the hanging
  // instrument and its output jack together before planting both feet.
  const samples: { time: number; lip: V; focus: number }[] = [];
  const center = v();
  let weight = 0;
  function measure(time: number) {
    const { focus } = cue(time);
    const lip = mouth();
    center.addScaledVector(lip, focus ** 4);
    weight += focus ** 4;
    samples.push({ time, lip, focus });
  }
  function settle() {
    if (!weight) throw Error('Vocal line falls outside the performance.');
    center.multiplyScalar(1 / weight).add(v(-0.004, -0.002, 0.033));
    const ball = center.clone().add(v(-0.016, -0.012, 0.069));
    const grip = ball.clone().add(v(-0.055, -0.039, 0.109));
    const grille = microphone(rig, v(-0.45, 0.018, 0.565), grip, ball, true);
    const deltas = samples.map(({ lip, focus }) =>
      center
        .clone()
        .sub(lip)
        .multiply(v(0.83, 0.54, 0.91))
        .clamp(v(-0.081, -0.013, -0.04), v(0.081, 0.009, 0.049))
        .multiplyScalar(focus),
    );
    const curve = deltas.map((d, i) => {
      const tap = (j: number) => deltas[Math.min(deltas.length - 1, Math.max(0, i + j))];
      return d
        .clone()
        .multiplyScalar(3)
        .addScaledVector(tap(-1), 2)
        .addScaledVector(tap(1), 2)
        .add(tap(-2))
        .add(tap(2))
        .multiplyScalar(1 / 9);
    });
    const stance = (t: number) => {
      const i = Math.max(0, before(samples, t, at));
      if (i + 1 === samples.length) return curve[i].clone();
      const w = sat((t - samples[i].time) / (samples[i + 1].time - samples[i].time));
      return curve[i].clone().lerp(curve[i + 1], w);
    };
    return { grille, stance, mouth, rig, cue, active: (t: number) => cue(t).active };
  }
  return { cue, face, measure, settle };
}
