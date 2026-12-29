import { clearance, collectPads, padGap } from './skin-fit';
import { collectPalm } from './palm';
export { clearance } from './skin-fit';
import type { stringPlayer } from './players';
import { tempoTime } from '../tempo-sync';
import type { Show, StringNote, HandFrame } from './model';
import { fretting } from './motion';

type Player = ReturnType<typeof stringPlayer>;

type Finding = {
  seconds: number;
  string: number;
  finger: number;
  mm: number | null;
  kind: 'pad' | 'clearance' | 'mute';
};

/** Check the exact grip starts and samples inside loaded gestures. A projection is a
 * surface measurement, not a volumetric collision or intonation test. */
export function auditHands(players: Player[], show: Show, pose: (time: number) => void) {
  return players.map(({ part, posePart, touches, rig, root, wire, calibration, scale, frets }) => {
    const surfaces = collectPads(rig.vrm);
    const checkPalm = collectPalm(rig.vrm, root, part.strings, scale, frets);
    let palmMin = Infinity,
      thumbMin = Infinity,
      thumbMax = -Infinity;
    const gaps: number[] = [],
      moving: number[] = [],
      issues: Finding[] = [];
    let notes = 0,
      assigned = 0,
      sounding = 0,
      unprojected = 0,
      obstructed = 0,
      peakReach = 0;
    let samples = 0,
      movingCrossings = 0,
      skipped = 0,
      damped = 0,
      muteMaxMm = 0;
    function inspect(f: HandFrame, t: number, targets: StringNote[], dynamic: boolean) {
      pose(t);
      rig.root.updateMatrixWorld(true);
      peakReach = Math.max(peakReach, rig.reachError * 1000);
      const faces = surfaces(root);
      const { palm, thumb } = checkPalm();
      if (Number.isFinite(palm)) palmMin = Math.min(palmMin, palm);
      if (Number.isFinite(thumb)) {
        thumbMin = Math.min(thumbMin, thumb);
        thumbMax = Math.max(thumbMax, thumb);
      }
      const seconds = tempoTime(t, show.sync, 'midi');
      for (const n of targets) {
        if (!dynamic) notes++;
        const string = part.strings + 1 - n.string;
        if (n.finger > 0) {
          if (dynamic) samples++;
          else assigned++;
          const barre = f.notes.filter(m => m.finger === n.finger).length > 1;
          const mm = 1000 * padGap(faces[n.finger - 1], wire.pads[n.string - 1], barre);
          if (Number.isFinite(mm)) (dynamic ? moving : gaps).push(Math.abs(mm));
          else unprojected++;
          if (!Number.isFinite(mm) || Math.abs(mm) > 1)
            issues.push({ kind: 'pad', seconds, string, finger: n.finger, mm: Number.isFinite(mm) ? mm : null });
        }
        if (n.dead) continue;
        if (!dynamic) sounding++;
        const line = wire.speakingSurface(n.string, n.fret + part.capo > 0);
        let worst = 0,
          other = 0;
        for (const [i, tris] of faces.entries()) {
          if (i + 1 === n.finger) continue;
          const mm = clearance(line, tris) * 1000;
          if (mm < worst) {
            worst = mm;
            other = i + 1;
          }
        }
        if (other) {
          if (dynamic) movingCrossings++;
          else obstructed++;
          issues.push({ kind: 'clearance', seconds, string, finger: other, mm: worst });
        }
      }
    }
    for (const [i, f] of part.frames.entries()) {
      inspect(f, f.time, f.notes, false);
      if (touches[i].length) {
        const faces = surfaces(root);
        for (const { string, finger } of touches[i]) {
          skipped++;
          const mm = finger ? 1000 * padGap(faces[finger - 1], wire.pads[string - 1], false) : Infinity;
          if (Number.isFinite(mm)) muteMaxMm = Math.max(muteMaxMm, Math.abs(mm));
          if (Math.abs(mm) <= 1) damped++;
          else
            issues.push({
              kind: 'mute',
              seconds: tempoTime(f.time, show.sync, 'midi'),
              string: part.strings + 1 - string,
              finger,
              mm: Number.isFinite(mm) ? mm : null,
            });
        }
      }
      if (!f.notes.some(n => n.slide || n.vibrato || n.into || n.bend.length)) continue;
      const gestures = f.notes.filter(n => n.finger > 0 && !n.dead);
      for (const u of [0.04, 0.08, 0.13, 0.17, 0.21, 0.25, 0.35, 0.5, 0.65, 0.75, 0.82, 0.86, 0.91, 0.97]) {
        const t = f.time + u * (f.end - f.time);
        const { heldStrings } = fretting(posePart, scale, t, rig.fingerWidth);
        const loaded = gestures.filter(n => heldStrings.includes(n.string));
        if (loaded.length) inspect(f, t, loaded, true);
      }
    }
    moving.sort((a, b) => a - b);
    gaps.sort((a, b) => a - b);
    const p = (fraction: number) => gaps[Math.floor(fraction * (gaps.length - 1))] ?? null;
    return {
      track: part.track,
      grips: part.frames.length,
      ...calibration,
      notes,
      assigned,
      unprojected,
      sounding,
      obstructed,
      medianMm: p(0.5),
      p95Mm: p(0.95),
      maxMm: p(1),
      samples,
      movingP95Mm: moving[Math.floor(0.95 * (moving.length - 1))] ?? null,
      movingMaxMm: moving.at(-1) ?? null,
      palmMinMm: palmMin * 1000,
      thumbMinMm: thumbMin * 1000,
      thumbMaxMm: thumbMax * 1000,
      movingCrossings,
      skipped,
      damped,
      muteMaxMm,
      peakReachMm: peakReach,
      issues,
    };
  });
}
