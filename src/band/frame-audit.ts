import { adjacentFingers } from './finger-audit';
import { clearance, collectPads, padGap } from './skin-fit';
import { collectPalm } from './palm';
import { fretting, timeIn } from './motion';
import type { stringPlayer } from './players';

type Player = ReturnType<typeof stringPlayer>;
interface Observation {
  frame: number;
  seconds: number;
  kind: 'pad' | 'arrival' | 'crossing' | 'palm' | 'thumb';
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

function frameReader({ rig, root, part, posePart, scale, frets, wire }: Player) {
  const palms = collectPalm(rig.vrm, root, part.strings, scale, frets);
  const surfaces = collectPads(rig.vrm);
  const skin = adjacentFingers(rig, root);
  const pickingSurfaces = collectPads(rig.vrm, 'right');
  const pickingSkin = adjacentFingers(rig, root, 'right');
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
    const pickingPairs = pickingSkin.read(pickingSurfaces(root), frame, seconds);
    result.maxPickingPairs = Math.max(result.maxPickingPairs, pickingPairs);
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
