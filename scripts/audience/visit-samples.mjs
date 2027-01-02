import { visitArc } from './visit-camera.mjs';
import { Matrix4, Vector3 } from 'three';
import { pathReader } from '../../src/band/crowd/flow.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { listeners } from '../../src/band/crowd/people.ts';
import { selectVisits, visitWindow, visitTime } from '../../src/band/crowd/replay-plan.ts';
import { floorY } from '../../src/band/crowd/room.ts';
import { makeRig, applyPose } from './rig.mjs';
import { contactVisits, region } from './traffic.mjs';

export function planVisits(selection, fps, duration, cues, paths) {
  const people = listeners();
  const path = pathReader(paths, people.length);
  const visits = contactVisits(cues, path);
  const selected = selectVisits(selection, visits, duration);
  const acts = choreograph(people, cues, paths),
    rig = makeRig();
  const matrix = new Matrix4(),
    size = new Vector3(),
    point = new Vector3();
  let total = 0;
  const metadata = selected.map((p, index) => {
    const { a, b, time, trip } = p;
    const { lead, frames } = visitWindow(p, fps, duration);
    const t = f => visitTime(time, f, lead, fps);
    const from = t(0) - time,
      to = t(frames - 1) - time;
    const track = [];
    const masks = [];
    const heads = [];
    const partner = [];
    function sample(id, now) {
      const { mark, pose } = acts[id](now),
        k = people[id].scale;
      applyPose(rig, pose);
      matrix.makeRotationY(mark.yaw).scale(size.setScalar(k)).setPosition(mark.x, floorY, mark.z);
      point.setFromMatrixPosition(rig.bones.Head.matrixWorld).applyMatrix4(matrix);
      point.y += 0.31 * k;
      return {
        head: point.toArray(),
        mask: (pose.feet[0][1] < 0.001 ? 1 : 0) | (pose.feet[1][1] < 0.001 ? 2 : 0),
      };
    }
    for (let f = 0; f < frames; f++) {
      const now = t(f);
      const visitor = sample(a, now),
        other = sample(b, now);
      masks.push(visitor.mask);
      heads.push(visitor.head);
      partner.push(other.head);
      // Retain the location of the opening while following the entrant.
      // A symmetric window anticipates turns without inheriting head bob.
      let x = 0,
        z = 0;
      for (let step = -4; step <= 4; step++) {
        const look = path(a, now + step * 0.107);
        const w = (5 - Math.abs(step)) / 25;
        x += look.x * w;
        z += look.z * w;
      }
      track.push([region.x + (x - region.x) * 0.56, floorY + 0.97, region.z + (z - region.z) * 0.56]);
    }
    const steps = [1, 2].map(bit => {
      const intervals = [];
      for (let k = 0; k < frames; k++) {
        if (!(masks[k] & bit)) continue;
        const first = k;
        while (k + 1 < frames && masks[k + 1] & bit) k++;
        const last = frames - 1;
        intervals.push([Math.max(0, (first - 0.5) / last), Math.min(1, (k + 0.5) / last)]);
      }
      return intervals;
    });
    const offset = total;
    total += frames;
    const solo = cues.solos?.[a]?.find(s => s.start >= trip.start && s.end <= trip.end);
    const phrase = solo ? [solo.start, solo.end] : undefined;
    const arc = visitArc(track, heads, partner, lead, fps, index % 2 ? -1 : 1);
    return { ...p, from, to, lead, frames, offset, track, heads, partner, masks, steps, phrase, arc };
  });
  return {
    frames: total,
    duration: total / fps,
    entry: 'visit-canvas.mjs',
    metadata,
    report: {
      rate: 0.5,
      subjects: metadata.map(({ a, b, time, trip, lead, offset, frames, phrase, arc }) => ({
        a,
        b,
        time,
        start: trip.start,
        end: trip.end,
        events: trip.events.length,
        spans: trip.spans,
        lead,
        offset,
        frames,
        phrase,
        zoom: arc.zoom,
        markerGap: arc.margin,
      })),
    },
  };
}
