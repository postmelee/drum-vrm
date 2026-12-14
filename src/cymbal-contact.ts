import * as THREE from 'three';
import { resolveContactEvent } from './contact-events';
import { evaluateHitResponse, type HitResponseBinding, type HitResponseTrack } from './hit-response';
import { solveBentChain } from './rig-humanoid';
import type { ContactEvent, KitPiece, PerformancePlan, Vec3 } from './types';

interface Mount {
  contacts: readonly ContactEvent[];
  response: HitResponseBinding;
  responseTrack: HitResponseTrack;
}
interface Correction {
  time: number;
  before: number;
  after: number;
  pivot: THREE.Vector3;
  tiltX: number;
  tiltZ: number;
}
export type CymbalContacts = [Correction[], Correction[]];
const FOLLOW_SECONDS = .08;

/** Bake the pre-existing tilt once at each strike. The hand should release
 * independently of the new impulse, even when the next stroke is very close. */
export function cymbalContacts(plan: PerformancePlan, mounts: readonly Mount[]): CymbalContacts {
  const mounted = new Map<ContactEvent, Mount>();
  for (const mount of mounts) {
    if (mount.response.mounted) for (const event of mount.contacts) mounted.set(event, mount);
  }
  const tracks: CymbalContacts = [[], []];
  for (const limb of [0, 1]) {
    const strokes = (plan.contactEvents ?? []).filter(e => e.limb === limb && e.status === 'planned')
      .sort((a, b) => a.time - b.time);
    strokes.forEach((event, index) => {
      const mount = mounted.get(event);
      if (!mount) return;
      const { time } = event;
      const { tiltX, tiltZ } = evaluateHitResponse(mount.responseTrack, time, { enabled: true, strength: 1 });
      if (Math.hypot(tiltX, tiltZ) < 1e-7) return;
      const pivot = mount.response.origin.clone().add(new THREE.Vector3(...event.mechanismOffset));
      tracks[limb].push({ time, pivot, tiltX, tiltZ,
        before: Math.min(FOLLOW_SECONDS, (time - (strokes[index - 1]?.time ?? -Infinity)) / 2),
        after: Math.min(FOLLOW_SECONDS, ((strokes[index + 1]?.time ?? Infinity) - time) / 2) });
    });
  }
  return tracks;
}

/** Rotate the entire tool about the raised mount, including the grip and
 * shoulder support normal. Carry the elbow plane, preserving both lengths.
 * Any unreachable remainder stays visible in the actual marker measurement. */
export function followCymbal(pose: Float32Array, tracks: CymbalContacts, time: number, strength: number): Float32Array {
  if (!strength) return pose;
  let result = pose;
  for (const limb of [0, 1]) {
    const track = tracks[limb];
    let lo = 0, hi = track.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (track[mid].time <= time) lo = mid + 1; else hi = mid; }
    const hit = lo && time - track[lo - 1].time < track[lo - 1].after ? track[lo - 1] : track[lo];
    if (!hit || time < hit.time - hit.before) continue;
    const dt = time - hit.time;
    const t = dt === 0 ? 1 : 1 - Math.abs(dt) / (dt < 0 ? hit.before : hit.after);
    if (!(t > 0)) continue;
    // Zero speed and acceleration at the edges and at impact.
    const gain = strength * THREE.MathUtils.smootherstep(t, 0, 1);
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(hit.tiltX * gain, 0, hit.tiltZ * gain));
    const base = limb * 12, tool = 57 + 4 * limb;
    const root = new THREE.Vector3().fromArray(pose, base);
    const elbow = new THREE.Vector3().fromArray(pose, base + 3);
    const wrist = new THREE.Vector3().fromArray(pose, base + 6);
    const offset = new THREE.Vector3().fromArray(pose, base + 9).sub(wrist).applyQuaternion(rotation);
    const goal = wrist.clone().sub(hit.pivot).applyQuaternion(rotation).add(hit.pivot);
    const arc = new THREE.Quaternion().setFromUnitVectors(wrist.clone().sub(root).normalize(), goal.clone().sub(root).normalize());
    const pole = elbow.clone().sub(root).applyQuaternion(arc);
    const middle = solveBentChain(root, goal, [root.distanceTo(elbow), elbow.distanceTo(wrist)], pole);
    if (result === pose) result = pose.slice();
    middle.toArray(result, base + 3);
    goal.toArray(result, base + 6);
    offset.add(goal).toArray(result, base + 9);
    new THREE.Quaternion().fromArray(pose, tool).premultiply(rotation).toArray(result, tool);
  }
  return result;
}

/** Measure against the displayed pivot, independently of the hand correction.
 * The event's reference point already includes pedal travel. */
export function mountedContact(event: ContactEvent, kit: readonly KitPiece[], binding: HitResponseBinding): ContactEvent {
  const resolved = resolveContactEvent(event, kit);
  if (!binding.mounted || !resolved) return event;
  const { position, quaternion } = binding.pivot;
  const rotate = (p: Vec3) => new THREE.Vector3(...p).applyQuaternion(quaternion).toArray();
  return { ...event, frame: 'world',
    localPoint: new THREE.Vector3(...resolved.position).sub(position).applyQuaternion(quaternion).add(position).toArray(),
    localNormal: resolved.normal && rotate(resolved.normal) };
}
