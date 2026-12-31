import type { Vector3 } from 'three';
import { bladeContact } from './gear/plectrum';
import { adjacentFingers } from './finger-audit';
import { clearance, collectPads, padGap } from './skin-fit';
import { collectPalm } from './palm';
import { fretting, timeIn } from './motion';
import type { stringPlayer } from './players';

type Player = ReturnType<typeof stringPlayer>;
interface Observation {
  frame: number;
  seconds: number;
  kind: 'pad' | 'arrival' | 'crossing' | 'palm' | 'thumb' | 'blade' | 'pickingString';
  mm: number | null;
  string?: number;
  finger?: number;
}

/** In the interval immediately before a repeated stroke, the incoming
 * digit can already be seating an open string. Measure its penetration
 * separately from an unrelated digit touching the same wire. */
export function classifyContact(digit: number, assigned: number, landing?: number) {
  if (digit === assigned) return 'assigned';
  if (digit === landing) return 'arrival';
  return 'crossing';
}

function frameReader({ rig, root, pick, part, posePart, scale, frets, wire }: Player) {
  const palms = collectPalm(rig.vrm, root, part.strings, scale, frets);
  const surfaces = collectPads(rig.vrm);
  const skin = adjacentFingers(rig, root);
  const pickingSurfaces = collectPads(rig.vrm, 'right', ['Thumb', 'Index', 'Middle', 'Ring', 'Little']);
  const pickingSkin = adjacentFingers(rig, pick, 'right', 0);
  const contact = bladeContact();
  let pickingVertices: Set<Vector3> | undefined;
  const issues: Observation[] = [];
  const result = {
    track: part.track,
    activeFrames: 0,
    padSamples: 0,
    released: 0,
    padMaxMm: 0,
    unprojected: 0,
    speaking: 0,
    arrivals: 0,
    arrivalMaxMm: 0,
    crossings: 0,
    crossingMaxMm: 0,
    palmOverlapMm: 0,
    thumbOverlapMm: 0,
    reachMaxMm: 0,
    pinchMaxMm: 0,
    pickingWristMaxDeg: 0,
    pickingWristPeak: 0,
    pickingStrings: Array.from({ length: 5 }, (_, finger) => ({
      finger, overlaps: 0, maxMm: 0, peak: null as number | null,
    })),
    blade: (['thumb', 'index'] as const).map(side => ({
      side,
      samples: 0,
      unprojected: 0,
      gapMaxMm: 0,
      overlapMaxMm: 0,
      exposedMinMm: null as number | null,
    })),
    maxAdjacentPairs: 0,
    adjacent: skin.result,
    maxPickingPairs: 0,
    pickingAdjacent: pickingSkin.result,
    findings: 0,
    issues,
  };
  function read(frame: number, seconds: number, t: number) {
    const { i, press } = timeIn(part.frames, t);
    result.reachMaxMm = Math.max(result.reachMaxMm, rig.reachError * 1000);
    result.pinchMaxMm = Math.max(result.pinchMaxMm, rig.pinchError * 1000);
    // Fingers can cross while releasing a slide or coming back from
    // a rest, even when there is no sounding course to check.
    rig.root.updateMatrixWorld(true);
    const faces = surfaces(root);
    const pairs = skin.read(faces, frame, seconds);
    result.maxAdjacentPairs = Math.max(result.maxAdjacentPairs, pairs);
    // A picking hand retains the pick through air strokes and rests.
    const right = pickingSurfaces(pick);
    const pickingPairs = pickingSkin.read(right, frame, seconds);
    for (const [j, stats] of result.blade.entries()) {
      const { gap, exposed } = contact(right[j], stats.side);
      stats.samples++;
      if (Number.isFinite(gap)) {
        stats.gapMaxMm = Math.max(stats.gapMaxMm, gap * 1000);
        stats.overlapMaxMm = Math.max(stats.overlapMaxMm, -gap * 1000);
        stats.exposedMinMm = Math.min(stats.exposedMinMm ?? Infinity, exposed * 1000);
      } else stats.unprojected++;
      if (!Number.isFinite(gap) || Math.abs(gap) > 0.001) issue('blade', gap * 1000, undefined, j);
    }
    result.maxPickingPairs = Math.max(result.maxPickingPairs, pickingPairs);
    const wrist = rig.local(rig.arms.right.end);
    const angle = wrist.clone().sub(rig.local(rig.arms.right.b))
      .angleTo(rig.local(rig.fingers.right[2].limb.a).sub(wrist)) * 180 / Math.PI;
    if (angle > result.pickingWristMaxDeg) {
      result.pickingWristMaxDeg = angle;
      result.pickingWristPeak = seconds;
    }
    // The skin reader reuses vertices across faces and reskins every
    // frame. Transform each once after the checks in blade coordinates.
    pickingVertices ??= new Set(right.flat(2));
    let low = Infinity;
    for (const v of pickingVertices) low = Math.min(low, v.applyMatrix4(pick.matrix).z);
    for (let string = 1; string <= part.strings; string++) {
      const line = wire.speakingSurface(string, false);
      if (line.every(p => p.z < low)) continue;
      for (const [finger, triangles] of right.entries()) {
        const mm = -1000 * clearance(line, triangles);
        if (mm <= 0) continue;
        const stats = result.pickingStrings[finger];
        stats.overlaps++;
        if (mm > stats.maxMm) {
          stats.maxMm = mm;
          stats.peak = seconds;
        }
        if (mm > 1) issue('pickingString', -mm, string, finger);
      }
    }
    if (!press) return;
    result.activeFrames++;
    const grip = fretting(posePart, scale, t, rig.fingerWidth);
    const { palm, thumb } = palms();
    function issue(kind: Observation['kind'], mm: number, course?: number, finger?: number) {
      result.findings++;
      if (issues.length < 100)
        issues.push({
          frame,
          seconds,
          kind,
          mm: Number.isFinite(mm) ? mm : null,
          string: course ? part.strings + 1 - course : undefined,
          finger,
        });
    }
    result.palmOverlapMm = Math.max(result.palmOverlapMm, -palm * 1000);
    result.thumbOverlapMm = Math.max(result.thumbOverlapMm, -thumb * 1000);
    if (palm < -0.001) issue('palm', palm * 1000);
    if (thumb < -0.001) issue('thumb', thumb * 1000);
    const notes = part.frames[i].notes;
    for (const n of notes) {
      if (n.finger > 0) {
        if (!grip.heldStrings.includes(n.string)) {
          result.released++;
          continue;
        }
        result.padSamples++;
        const gap = padGap(faces[n.finger - 1], wire.pads[n.string - 1]) * 1000;
        if (!Number.isFinite(gap)) result.unprojected++;
        else result.padMaxMm = Math.max(result.padMaxMm, Math.abs(gap));
        if (!Number.isFinite(gap) || Math.abs(gap) > 1) issue('pad', gap, n.string, n.finger);
      }
      if (n.dead) continue;
      result.speaking++;
      const landing = grip.contacts.find(c => c.string === n.string)?.landingFinger;
      const line = wire.speakingSurface(n.string, n.fret + part.capo > 0);
      for (const [j, tris] of faces.entries()) {
        const role = classifyContact(j + 1, n.finger, landing);
        if (role === 'assigned') continue;
        const distance = 1000 * clearance(line, tris);
        if (distance >= 0) continue;
        if (role === 'arrival') {
          result.arrivals++;
          result.arrivalMaxMm = Math.max(result.arrivalMaxMm, -distance);
          if (distance < -1) issue('arrival', distance, n.string, j + 1);
        } else {
          result.crossings++;
          result.crossingMaxMm = Math.max(result.crossingMaxMm, -distance);
          issue('crossing', distance, n.string, j + 1);
        }
      }
    }
  }
  return { read, result };
}

// Use the renderer clock and pose dispatcher, including release intervals
// that cannot be checked by inspecting score attacks alone.
export function auditFrames(
  players: Player[],
  start: number,
  frames: number,
  fps: number,
  render: (seconds: number, paint: boolean) => { t: number },
) {
  const readers = players.map(frameReader);
  for (let i = 0; i < frames; i++) {
    const seconds = start + i / fps;
    const { t } = render(seconds, false);
    for (const capture of readers) capture.read(i, seconds, t);
  }
  return { start, frames, fps, parts: readers.map(r => r.result) };
}
