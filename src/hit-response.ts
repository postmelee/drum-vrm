import { msg } from './i18n';
import * as THREE from 'three';
import { sampleHihatOpening } from './contact-events';
import { CYMBAL_CHOKE_SECONDS, isCymbalChoke } from './studio-time';
import { pieceInstrument, type ContactEvent, type HihatMotionTrack, type Hit, type Instrument, type KitPiece, type Vec3 } from './types';

export interface HitResponseSettings { enabled: boolean; strength: number; }
export interface ResponseSample { scale: number; tiltX: number; tiltZ: number; }
interface ResponseAnchor {
  time: number; impulse: number; pulse: number;
  x: number; z: number; vx: number; vz: number; closed: boolean; choke: number; damped: boolean;
}
interface Swing { frequency: number; damping: number; limit: number; }
export interface HitResponseTrack {
  readonly anchors: readonly ResponseAnchor[]; readonly cymbal: boolean;
  readonly swing?: Swing;
  readonly hat?: { motion?: HihatMotionTrack; radius: number; travel: number };
}
// Display tuning, in radians per second, inverse seconds and radians. A heavy
// ride rocks less than a crash. The top hat has a much shorter free decay.
const CRASH = { frequency: 24, damping: 4.4, limit: .16 };
const RIDE = { frequency: 32, damping: 7, limit: .075 };
const HAT = { frequency: 43, damping: 10, limit: .08 };
const CLOSED_HAT = { frequency: 65, damping: 40 };
const TAU = .045;
const REST: ResponseSample = Object.freeze({ scale: 1, tiltX: 0, tiltZ: 0 });

export function validateHitResponse(settings: HitResponseSettings): HitResponseSettings {
  if (typeof settings.enabled !== 'boolean' || !Number.isFinite(settings.strength) || settings.strength < 0 || settings.strength > 1) {
    throw new Error(msg("Hit response strength must be between 0% and 100%.", "타격 반응 강도는 0–100% 범위여야 합니다."));
  }
  return { ...settings };
}

type Strike = Pick<Hit, 'id' | 'time' | 'velocity' | 'articulation'> & { x?: number; z?: number };
const decayRate = (oscillator: { damping: number }, damped: boolean) =>
  damped ? 6 / CYMBAL_CHOKE_SECONDS : oscillator.damping;
/** Bake damped impulse sums once. Evaluation is O(log N), including dense rolls. */
export function createHitResponseTrack(hits: readonly Strike[], instrument: Instrument, piece?: KitPiece, motion?: HihatMotionTrack): HitResponseTrack {
  const swing = instrument === 'crash' ? CRASH : instrument === 'ride' ? RIDE
    : instrument === 'hihat' || instrument === 'openHat' ? HAT : undefined;
  const geometry = piece?.geometry;
  const radius = geometry && piece ? geometry.surface.radius * piece.radius / geometry.referenceRadius : piece?.radius ?? .18;
  const hat = swing === HAT ? { motion, radius, travel: geometry?.surface.motion?.travelMeters ?? motion?.travelMeters ?? 0 } : undefined;
  const closures = hat?.motion?.anchors.filter(anchor => anchor.opening === 0) ?? [];
  const releases = hat?.motion?.anchors.filter(anchor => anchor.opening > 0) ?? [];
  let closureIndex = 0, releaseIndex = 0;
  const grouped: Strike[] = [];
  for (const hit of [...hits].sort((a, b) => a.time - b.time || a.id - b.id)) {
    const previous = grouped.at(-1);
    if (previous?.time !== hit.time) grouped.push(hit);
    else {
      const loudest = hit.velocity > previous.velocity ? hit : previous;
      const choke = [hit, previous].find(h => isCymbalChoke(h.articulation));
      grouped[grouped.length - 1] = choke ? { ...loudest, articulation: choke.articulation } : loudest;
    }
  }
  const anchors: ResponseAnchor[] = [];
  for (const hit of grouped) {
    const previous = anchors.at(-1);
    const velocity = Math.max(0, Math.min(1, hit.velocity / 127));
    const dt = hit.time - (previous?.time ?? hit.time), decay = Math.exp(-dt / TAU);
    const impulse = (previous?.impulse ?? 0) * decay + velocity;
    const pulse = previous ? (previous.pulse + previous.impulse * dt) * decay : 0;
    const strikeX = (hit.x ?? -1) * velocity, strikeZ = (hit.z ?? -.4) * velocity;
    // Neither free rocking nor a closed tick may return after a pedal cycle.
    while (closureIndex < closures.length && closures[closureIndex].time <= hit.time) closureIndex++;
    while (releaseIndex < releases.length && releases[releaseIndex].time <= hit.time) releaseIndex++;
    const closed = !!hat && !sampleHihatOpening(motion, hit.time);
    const damped = !hat && isCymbalChoke(hit.articulation);
    const choke = damped ? hit.time + CYMBAL_CHOKE_SECONDS
      : (closed ? releases[releaseIndex] : closures[closureIndex])?.time ?? Infinity;
    let x = 0, z = 0, vx = strikeX, vz = strikeZ;
    const oscillator = closed ? CLOSED_HAT : swing;
    if (oscillator && previous && closed === previous.closed && hit.time < previous.choke) {
      const damping = Math.exp(-dt * decayRate(oscillator, previous.damped));
      const sin = Math.sin(dt * oscillator.frequency), cos = Math.cos(dt * oscillator.frequency);
      x = (previous.x * cos + previous.vx * sin) * damping;
      z = (previous.z * cos + previous.vz * sin) * damping;
      vx += (previous.vx * cos - previous.x * sin) * damping;
      vz += (previous.vz * cos - previous.z * sin) * damping;
    }
    anchors.push({ time: hit.time, impulse, pulse, x, z, vx, vz, closed, choke, damped });
  }
  return { anchors, cymbal: !!swing, swing, hat };
}

/** Semantic events have already separated stick/beater contacts from pedal
 * controls. Unassigned events cannot make an instrument appear to be struck. */
export function createContactResponseTrack(events: readonly ContactEvent[], instrument: Instrument, piece?: KitPiece, motion?: HihatMotionTrack, hitsById?: readonly Hit[]): HitResponseTrack {
  const surface = piece?.geometry?.surface;
  const origin = surface?.radialProfile?.origin ?? surface?.center;
  const ratio = piece?.geometry ? piece.radius / piece.geometry.referenceRadius : 1;
  const hits = events.filter(event => event.status === 'planned' && event.limb !== null && event.toolPart !== 'sole' && event.role !== 'pairedTool')
    .map((event, id) => {
      const hit = { id, time: event.time, velocity: event.velocity,
        articulation: event.hitId === null ? undefined : hitsById?.[event.hitId]?.articulation };
      if (!surface || !origin || event.frame !== 'pieceReference') return hit;
      // Torque of a downward blow, about the moving mount in planning axes.
      const arm = (i: number) => (event.localPoint[i] - event.mechanismOffset[i] / ratio - origin[i]) / surface.radius;
      return { ...hit, x: arm(2), z: -arm(0) };
    });
  return createHitResponseTrack(hits, instrument, piece, motion);
}

/** Marker is parented in the same planning frame as the resolved contact. It
 * must not inherit an appearance scale/pivot left over from model construction. */
export function placeContactMarker(marker: THREE.Mesh<THREE.RingGeometry>, parent: THREE.Object3D, point: Vec3, normal: Vec3, binding?: HitResponseBinding): void {
  if (marker.parent !== parent) parent.add(marker);
  if (marker.geometry.parameters.outerRadius !== .026) {
    marker.geometry.dispose(); marker.geometry = new THREE.RingGeometry(.018, .026, 40);
  }
  marker.scale.setScalar(1);
  const axis = new THREE.Vector3(...normal).normalize();
  marker.position.set(...point).addScaledVector(axis, .003);
  marker.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  if (binding?.mounted) {
    const { position, quaternion } = binding.pivot;
    marker.position.sub(position).applyQuaternion(quaternion).add(position);
    marker.quaternion.premultiply(quaternion);
  }
}

/** At a strike the new impulse changes velocity only. Both the plate and
 * the presenting hand sample the residual displacement at that instant. */
export function evaluateHitResponse(track: HitResponseTrack, songTime: number, settings: HitResponseSettings, reducedMotion = false, fallback = false): ResponseSample {
  if (!settings.enabled || !settings.strength || reducedMotion || !Number.isFinite(songTime)) return REST;
  let low = 0, high = track.anchors.length;
  while (low < high) { const mid = (low + high) >>> 1; if (track.anchors[mid].time <= songTime) low = mid + 1; else high = mid; }
  const anchor = track.anchors[low - 1]; if (!anchor) return REST;
  const age = songTime - anchor.time;
  const { swing, hat } = track;
  if (swing && !fallback) {
    if (songTime >= anchor.choke) return REST;
    const oscillator = anchor.closed ? CLOSED_HAT : swing;
    const sin = Math.sin(age * oscillator.frequency), cos = Math.cos(age * oscillator.frequency);
    const damping = Math.exp(-age * decayRate(oscillator, anchor.damped));
    const x = (anchor.x * cos + anchor.vx * sin) * damping;
    const z = (anchor.z * cos + anchor.vz * sin) * damping;
    let limit = swing.limit;
    if (hat) {
      const opening = sampleHihatOpening(hat.motion, songTime);
      if (anchor.closed) {
        // Tiny, fast rim response under pedal pressure, with no free swing.
        limit = .00045 / hat.radius * (1 - opening);
      } else {
        // Leave room between the two rims even at partial pedal openings.
        limit = Math.min(limit, .65 * hat.travel / hat.radius) * opening;
      }
    }
    const magnitude = Math.hypot(x, z);
    const gain = settings.strength * limit * (magnitude ? Math.tanh(magnitude) / magnitude : 1);
    return { scale: 1, tiltX: gain * x, tiltZ: gain * z };
  }
  if (age > 1.5 || hat) return REST;
  const pulse = Math.min(1, (anchor.pulse + anchor.impulse * age) * Math.exp(1 - age / TAU) / TAU);
  const amount = settings.strength * (fallback ? .35 : 1);
  // Unknown imported parts may include their stand; use only a tiny uniform pulse.
  return { scale: 1 + .02 * pulse * amount, tiltX: 0, tiltZ: 0 };
}

export interface HitResponseBinding {
  pivot: THREE.Group; fallback: boolean; origin: THREE.Vector3; mounted: boolean;
  restPositions: { node: THREE.Object3D; position: THREE.Vector3 }[];
}
/** A saved arm path follows the measured mount in the performance kit,
 * even when the visible cymbal uses a different shell or finish. */
export function responseOrigin(piece: KitPiece, contact: Vec3 = piece.position) {
  const origin = new THREE.Vector3(...contact);
  if (piece.geometry) {
    const { surface, referenceRadius } = piece.geometry;
    origin.addScaledVector(new THREE.Vector3(...(surface.radialProfile?.origin ?? surface.center)), piece.radius / referenceRadius);
  }
  return origin;
}

/** Reparent known moving parts while retaining their authored transform and static hardware. */
export function bindHitResponse(root: THREE.Group, contact: Vec3, imported = false, piece?: KitPiece): HitResponseBinding {
  const instrument = piece && pieceInstrument(piece);
  const hat = instrument === 'hihat' || instrument === 'openHat';
  const moving: THREE.Object3D[] = [];
  const collect = (node: THREE.Object3D): void => {
    const role = node.userData.hitResponseRole;
    if (role === 'marker' || role === 'hardware' || role === 'pedal' || node.userData.fixedContact) return;
    if (hat ? node.userData.mechanismRole === 'hihatTop' : role === 'surface' || role === 'shell') { moving.push(node); return; }
    node.children.forEach(collect);
  };
  if (!imported) root.children.forEach(collect);
  const fallback = imported || moving.length === 0;
  if (fallback && !hat) moving.push(...root.children.filter(node => node.userData.hitResponseRole !== 'marker' && !node.userData.fixedContact));
  const pivot = new THREE.Group(); pivot.name = 'ContactResponsePivot'; pivot.position.set(...contact);
  const mounted = !fallback && (hat || instrument === 'crash' || instrument === 'ride');
  if (mounted && piece) pivot.position.copy(responseOrigin(piece, contact));
  if (mounted && hat) {
    // Translate the pivot along the shaft, then rock only its upper plate.
    pivot.userData.mechanismRole = 'hihatTop';
    pivot.userData.mechanismRest = pivot.position.toArray();
    moving.forEach(node => { delete node.userData.mechanismRole; });
  }
  root.add(pivot); root.updateMatrixWorld(true);
  moving.forEach(node => pivot.attach(node));
  return { pivot, fallback, mounted, origin: pivot.position.clone(), restPositions: moving.map(node => ({ node, position: node.position.clone() })) };
}
export function applyHitResponse(binding: HitResponseBinding, sample: ResponseSample, contact?: Vec3): void {
  binding.pivot.scale.setScalar(sample.scale);
  binding.pivot.rotation.set(sample.tiltX, 0, sample.tiltZ);
  if (binding.mounted) return;
  const origin = contact ? new THREE.Vector3(...contact) : binding.origin;
  binding.pivot.position.copy(origin);
  const delta = binding.origin.clone().sub(origin);
  for (const rest of binding.restPositions) rest.node.position.copy(rest.position).add(delta);
}
