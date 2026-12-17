import { MathUtils, Quaternion, Vector3 } from 'three';
import { STICK_PROFILE } from './stick-geometry';
import type { Hit, KitPiece, Vec3 } from './types';

interface Roll { start: number; end: number; x: number; strength: number }

/** Keep the upper arm steady across a phrase. Index alternating centers
 * once on the sorted hand lane, ignoring foot strikes. */
export function snareRolls(hands: readonly Hit[]) {
  const rolls: Roll[] = [];
  for (let i = 0; i < hands.length;) {
    const first = hands[i++];
    if (first.instrument !== 'snare' || first.articulation !== 'center') continue;
    let last = first, count = 1, sum = first.velocity;
    while (i < hands.length) {
      const next = hands[i], dt = next.time - last.time;
      if (next.instrument !== 'snare' || next.pieceId !== first.pieceId || next.articulation !== 'center'
        || next.limb === last.limb || dt < .04 || dt > .1125) break;
      sum += next.velocity;
      last = next;
      count++;
      i++;
    }
    if (count < 4) continue;
    const strength = MathUtils.smoothstep(sum / count, 48, 88);
    if (strength) rolls.push({ start: first.time, end: last.time, x: first.target[0], strength });
  }
  return rolls;
}

export function snareRollAt(rolls: readonly Roll[], time: number) {
  let lo = 0, hi = rolls.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rolls[mid].end <= time - .32) lo = mid + 1;
    else hi = mid;
  }
  // Keep the original grip through the pickup and last release. Adjacent
  // runs can share this protection even though their elbow arcs are disjoint.
  let hold = 0, weight = 0, x = 0;
  for (; lo < rolls.length && rolls[lo].start < time + .32; lo++) {
    const roll = rolls[lo], inside = Math.min(time - roll.start, roll.end - time);
    hold = Math.max(hold, roll.strength * (1 - MathUtils.smoothstep(-inside, .20, .32)));
    if (inside > 0) {
      weight = roll.strength * MathUtils.smoothstep(inside, 0, .12);
      x = roll.x;
    }
  }
  if (hold) return { x, weight, hold };
}

const WINDOW = .065;
const [s0, r0] = STICK_PROFILE.terminal.at(-2)!;
const [s1, r1] = STICK_PROFILE.terminal.at(-1)!;
const taper = (r1 - r0) / (s1 - s0), k = 1 + taper * taper;
const [a, ra] = STICK_PROFILE.terminal.at(-3)!;
const minimumPitch = Math.asin((ra + (.020 - a) * (r0 - ra) / (s0 - a)) / .020);

/** A yaw change at a central rimshot must preserve the slope from the
 * supported bead section to the cylindrical shaft over the near hoop.
 * The measured head centre can be slightly off the hoop's symmetry axis. */
export function carryBeadPitch(piece: KitPiece, point: Vec3, source: Quaternion, tool: Quaternion, weight: number) {
  const g = piece.geometry, hoop = g?.hoop;
  if (!g || !hoop || g.source !== 'procedural') return;
  const scale = piece.radius / g.referenceRadius, radius = hoop.radius * scale;
  const up = new Vector3(...g.surface.normal).normalize();
  const delta = new Vector3(...piece.position).addScaledVector(new Vector3(...hoop.center), scale)
    .sub(new Vector3(...point));
  const drop = -delta.dot(up);
  const height = hoop.tubeRadius * scale + r1 - STICK_PROFILE.terminal[STICK_PROFILE.beadStation][1];
  const difference = (axis: Vector3) => {
    const heading = axis.clone().addScaledVector(up, -axis.dot(up)).normalize();
    const along = delta.dot(heading), across = delta.dot(heading.cross(up));
    const reach = along + Math.sqrt(Math.max(0, radius * radius - across * across));
    if (reach <= s1 || height >= reach) return;
    const pitch = Math.asin(height / Math.hypot(reach, drop)) - Math.atan2(drop, reach);
    return Math.asin(MathUtils.clamp(axis.dot(up), -1, 1)) - pitch;
  };
  const axis = new Vector3(0, 0, -1).applyQuaternion(tool);
  const before = difference(new Vector3(0, 0, -1).applyQuaternion(source));
  const after = difference(axis);
  if (before === undefined || after === undefined) return;
  const correction = MathUtils.clamp(before - after, -.065, .065) * weight;
  const pivot = axis.cross(up);
  if (pivot.lengthSq() > 1e-8) tool.premultiply(new Quaternion().setFromAxisAngle(pivot.normalize(), correction));
}

/** On the last taper segment the distance from a point of the hoop's
 * centreline to the stick equals the tube radius when radial = m*axial+h.
 * Solve for axial, then find the highest supporting pitch on the near arc. */
function supportPitch(shaft: Vector3, up: Vector3, delta: Vector3, radius: number, tube: number) {
  const heading = shaft.clone().addScaledVector(up, -shaft.dot(up)).normalize();
  const along = delta.dot(heading), across = delta.dot(heading.cross(up)), y = delta.dot(up);
  if (Math.abs(across) >= radius || along >= 0) return;
  const h = r0 - taper * s0 + tube * Math.sqrt(k);
  const required = (z: number) => {
    const x = along + Math.sqrt(Math.max(0, radius * radius - (z - across) ** 2));
    if (x <= 0) return -Infinity;
    const span = x*x + y*y, axial = (Math.sqrt(Math.max(0, (span + z*z) * k - h*h)) - taper*h) / k;
    const back = axial + taper * tube / Math.sqrt(k);
    if (back < s0 || back > s1 || axial * axial > span) return -Infinity;
    return Math.atan2(y, x) + Math.acos(axial / Math.sqrt(span));
  };
  // Limit this transfer to a local, interior contact on the taper.
  let lo = -.008, hi = .008;
  if (!Number.isFinite(required(0))) return;
  for (let i = 0; i < 18; i++) {
    const step = (hi - lo) / 3;
    if (required(lo + step) > required(hi - step)) hi -= step;
    else lo += step;
  }
  if (Math.abs(lo + hi) >= .0159) return;
  const pitch = required((lo + hi) / 2);
  if (pitch >= minimumPitch && pitch <= .42) return pitch;
}

/** Carry the reference pitch residual across a shared grip's yaw.
 * Use the existing sorted grip lane. Leaving the tip fixed alone can
 * move the tapered contact several millimetres along the hoop. */
export function carryRimPitch(hits: readonly Hit[], kit: readonly KitPiece[], limb: number,
  time: number, pose: Float32Array, tool: Quaternion, offset: Vector3) {
  let low = 0, high = hits.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (hits[mid].time < time - WINDOW) low = mid + 1;
    else high = mid;
  }
  let hit: Hit | undefined;
  for (let i = low; i < hits.length && hits[i].time <= time + WINDOW; i++) {
    const h = hits[i];
    if (h.limb !== limb) continue;
    if (hit && Math.abs(hit.time - time) <= Math.abs(h.time - time)) continue;
    hit = h;
  }
  if (!hit || hit.instrument !== 'snare' || hit.articulation !== 'rimshotEdge') return;
  const id = hit.pieceId ?? hit.instrument;
  const snare = kit.find(p => p.id === id), g = snare?.geometry, rim = g?.hoop;
  if (!snare || !g || !rim || g.source !== 'procedural') return;
  const scale = snare.radius / g.referenceRadius;
  const delta = new Vector3(...snare.position).addScaledVector(new Vector3(...rim.center), scale).sub(new Vector3(...hit.target));
  const up = new Vector3(...g.surface.normal);
  const shaft = new Vector3(0, 0, -1).applyQuaternion(tool);
  const source = new Vector3(0, 0, -1).applyQuaternion(new Quaternion().fromArray(pose, 57 + 4 * limb));
  const before = supportPitch(source, up, delta, rim.radius * scale, rim.tubeRadius * scale);
  const after = supportPitch(shaft, up, delta, rim.radius * scale, rim.tubeRadius * scale);
  if (before === undefined || after === undefined) return;
  // Retain the original angular error. A rejected reference stroke must
  // never be snapped to a newly fabricated contact by the adapter.
  const residual = Math.asin(MathUtils.clamp(source.dot(up), -1, 1)) - before;
  const desired = after + residual;
  const correction = desired - Math.asin(MathUtils.clamp(shaft.dot(up), -1, 1));
  if (desired < minimumPitch || Math.abs(correction) > .065) return;
  const elapsed = Math.abs(time - hit.time);
  // A fast approach can rotate through 10 rad/s. Keep the strict impact
  // tolerance but let the transfer build before the last fraction of a frame.
  const tolerance = .00003;
  const valid = 1 - MathUtils.smoothstep(Math.abs(residual), .000016 + elapsed * 12, tolerance + elapsed * 18);
  // Ease out as the taper runs out of head clearance on either side of
  // impact. Keep full support throughout the accepted contact tolerance.
  const room = after - minimumPitch - tolerance;
  const support = room > 0 ? MathUtils.smoothstep(desired - minimumPitch, 0, room) : 1;
  const angle = correction * valid * support * (1 - MathUtils.smoothstep(elapsed, 0, WINDOW));
  if (!angle) return;
  const swing = new Quaternion().setFromAxisAngle(shaft.cross(up).normalize(), angle);
  tool.premultiply(swing);
  offset.applyQuaternion(swing);
}
