import { STICK_PROFILE } from './stick-geometry';
import type { ContactEvent, HihatMotionTrack, KitPiece, PerformancePlan, Vec3 } from './types';

export interface WorldContact { position: Vec3; normal: Vec3 | null; }
/** Same absolute-time smoothstep interpolation as Rust hihat_motion::evaluate. */
export function sampleHihatOpening(track: HihatMotionTrack | undefined, time: number): number {
  if (!track || !Number.isFinite(time)) return 0;
  let low = 0, high = track.anchors.length;
  while (low < high) { const mid = (low + high) >>> 1; if (track.anchors[mid].time <= time) low = mid + 1; else high = mid; }
  const previous = track.anchors[low - 1], next = track.anchors[low];
  if (!previous) return 0;
  if (!next) return previous.opening;
  const t = Math.max(0, Math.min(1, (time - previous.time) / (next.time - previous.time)));
  return previous.opening + (next.opening - previous.opening) * t * t * (3 - 2 * t);
}

/** Planning coordinates, before the renderer's reflected kit/display basis.
 * The record contains the exact impact displacement. A later timestamp moves
 * its afterglow with the upper hi-hat instead of adding that displacement twice. */
export function resolveContactEvent(event: ContactEvent, kit: readonly KitPiece[], track?: HihatMotionTrack, time = event.time): WorldContact | null {
  if (event.frame === 'world') return { position: [...event.localPoint], normal: event.localNormal && [...event.localNormal] };
  const piece = kit.find(piece => piece.id === event.pieceId);
  if (!piece) return null;
  const ratio = piece.radius / (piece.geometry?.referenceRadius ?? piece.radius);
  const position = piece.position.map((value, axis) => value + event.localPoint[axis] * ratio) as Vec3;
  if (track && (event.toolPart === 'stickTip' || event.toolPart === 'stickShoulder') && (piece.id === 'hihat' || piece.id === 'openHat')) {
    const motion = piece.geometry ? piece.geometry.surface.motion : { axis: [0, 1, 0] as Vec3, travelMeters: track.travelMeters };
    const opening = sampleHihatOpening(track, time);
    for (let axis = 0; axis < 3; axis++) position[axis] += (motion ? motion.axis[axis] * motion.travelMeters * opening : 0) - event.mechanismOffset[axis];
  }
  return { position, normal: event.localNormal && [...event.localNormal] };
}

const displayPiece = (id: string | null): string | null => id === 'openHat' || id === 'pedalHat' ? 'hihat' : id;
/** Instrument feedback is a planned surface strike, never an unassigned MIDI
 * note or a foot pressing a pedal. Kick feedback uses its secondary beater event. */
export function contactFeedbackEvents(plan: PerformancePlan, pieceId: string): ContactEvent[] {
  return (plan.contactEvents ?? []).filter(event =>
    event.status === 'planned' && event.limb !== null && displayPiece(event.pieceId) === pieceId
    && event.toolPart !== 'sole' && event.role !== 'pairedTool' && event.localNormal !== null,
  ).sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

export function latestContactEvent(events: readonly ContactEvent[], time: number, lifetime = .35): ContactEvent | null {
  let low = 0, high = events.length;
  while (low < high) { const mid = (low + high) >>> 1; if (events[mid].time <= time) low = mid + 1; else high = mid; }
  const event = events[low - 1];
  return event && event.status === 'planned' && time - event.time < lifetime ? event : null;
}

/** Actual marker versus intended surface point. This does not certify triangle
 * contact or clear clothing; callers must not relabel it as realized contact. */
export function measurePlannedContact(event: ContactEvent, kit: readonly KitPiece[], actual: Vec3, track?: HihatMotionTrack) {
  const intended = resolveContactEvent(event, kit, track);
  if (!intended) return null;
  const delta = actual.map((value, axis) => value - intended.position[axis]) as Vec3;
  const errorMeters = Math.hypot(...delta);
  const normalErrorMeters = intended.normal ? delta.reduce((sum, value, axis) => sum + value * intended.normal![axis], 0) : null;
  return { eventId: event.id, status: event.status, planned: intended.position, actual: [...actual] as Vec3,
    errorMeters, normalErrorMeters,
    tangentErrorMeters: normalErrorMeters === null ? null : Math.sqrt(Math.max(0, errorMeters ** 2 - normalErrorMeters ** 2)),
    scope: 'actual-marker-to-planned-contact' as const };
}

/** From the supported cross-section to the physical tip, in one consistent basis. */
export function stickSurfaceOffset(axis: Vec3, normal: Vec3, part: 'stickBead' | 'stickShoulder'): Vec3 | null {
  const length = Math.hypot(...axis);
  if (!(length > 1e-8)) return null;
  const d = axis.map(v => v / length) as Vec3;
  const along = d.reduce((sum, v, k) => sum + normal[k] * v, 0);
  const transverse = normal.map((v, k) => v - along * d[k]);
  const size = Math.hypot(...transverse);
  if (!(size > 1e-8)) return null;
  const [back, radius] = STICK_PROFILE.terminal.at(part === 'stickBead' ? STICK_PROFILE.beadStation : -1)!;
  return d.map((v, k) => back * v + radius * transverse[k] / size) as Vec3;
}

export function shoulderOffset(axis: Vec3, normal: Vec3): Vec3 | null {
  return stickSurfaceOffset(axis, normal, 'stickShoulder');
}

/** Rig samples are reflected display coordinates, the event is in planner coordinates. */
function surfaceContact(event: ContactEvent, sample?: { actual: Vec3; shaftDirection?: Vec3 }): Vec3 | null {
  if (!sample?.shaftDirection || !event.localNormal || (event.toolPart !== 'stickShoulder' && event.toolPart !== 'stickBead')) return null;
  const [x,y,z] = event.localNormal;
  const offset = stickSurfaceOffset(sample.shaftDirection, [-x,y,z], event.toolPart);
  return offset && sample.actual.map((v,k) => v - offset[k]) as Vec3;
}

export function shoulderContact(event: ContactEvent, sample?: { actual: Vec3; shaftDirection?: Vec3 }): Vec3 | null {
  return event.toolPart === 'stickShoulder' ? surfaceContact(event, sample) : null;
}

/** Signed shaft elevation above the instrument plane, independent of the
 * contact normal on a curved bow or the supporting normal at a sharp lip. */
export function shaftElevationDegrees(event: ContactEvent, kit: readonly KitPiece[], displayAxis?: Vec3): number | null {
  if (!displayAxis || (event.toolPart !== 'stickTip' && event.toolPart !== 'stickShoulder' && event.toolPart !== 'stickBead')) return null;
  const surface = kit.find(p => p.id === event.pieceId)?.geometry?.surface;
  if (!surface) return null;
  const q = surface.radialProfile?.rotation;
  const up = q ? [2*(q[0]*q[1]-q[2]*q[3]), 1-2*(q[0]**2+q[2]**2), 2*(q[1]*q[2]+q[0]*q[3])] : surface.normal;
  const [x,y,z] = displayAxis;
  const length = Math.hypot(x,y,z)*Math.hypot(...up);
  if (!(length > 1e-8)) return null;
  const dot = (-x*up[0]+y*up[1]+z*up[2])/length;
  return Math.asin(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
}

/** Display-space rig marker shared by the inspector and offline reviewers.
 * The beater is owned by the equipment layer, never by a foot socket. */
export function rigContactMarker(event: ContactEvent, samples: readonly {
  limb: number; actual: Vec3; shaftMidpoint?: Vec3; shaftDirection?: Vec3;
}[]): Vec3 | null {
  if (event.toolPart === 'beater' || event.limb === null || event.status !== 'planned') return null;
  if (event.toolPart === 'stickShaft') return pairedShaftContact(samples, event.limb);
  const sample = samples.find(s => s.limb === event.limb);
  return event.toolPart === 'stickShoulder' || event.toolPart === 'stickBead' ? surfaceContact(event, sample) : sample?.actual ?? null;
}

/** Surface marker at the actual full-shaft midpoint, using both rendered axes.
 * The contact normal is measured from the crossed shafts, never copied from the plan. */
export function pairedShaftContact(samples: readonly { limb: number; shaftMidpoint?: Vec3; shaftDirection?: Vec3 }[], limb: number): Vec3 | null {
  if (limb !== 0 && limb !== 1) return null;
  const left = samples.find(sample => sample.limb === 0), right = samples.find(sample => sample.limb === 1);
  if (!left?.shaftMidpoint || !left.shaftDirection || !right?.shaftMidpoint || !right.shaftDirection) return null;
  const a = left.shaftDirection, b = right.shaftDirection;
  let normal: Vec3 = [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const length = Math.hypot(...normal);
  if (length < 1e-8) return null;
  normal = normal.map(v => v / length) as Vec3;
  if (normal.reduce((sum, v, i) => sum + v * (right.shaftMidpoint![i] - left.shaftMidpoint![i]), 0) < 0) normal = normal.map(v => -v) as Vec3;
  const midpoint = limb === 0 ? left.shaftMidpoint : right.shaftMidpoint;
  const radius = STICK_PROFILE.terminal.at(-1)![1];
  return midpoint.map((v, i) => v + normal[i] * radius * (limb === 0 ? 1 : -1)) as Vec3;
}
