import { Vector3 } from 'three';
import { mix, ease } from '../../src/band/model.ts';
import { hz, opening } from '../../src/band/crowd/drive.ts';
import { listeners, centerZ } from '../../src/band/crowd/people.ts';
import { closeLoop, planPaths, pathReader } from '../../src/band/crowd/flow.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { planPushes } from './pushes.mjs';
import { guardPlan } from './guard.mjs';
import { planCover, planRoutes } from './rim-clearance.mjs';
import { fitHolds } from './rear-support.mjs';
import { fitCatches } from './back-contact.mjs';
import { outfit } from './live-assets.mjs';
import { planSteps } from './tread.mjs';
import { bodyTracks } from './body-tracks.mjs';

// Standalone silent loop. No take, recorded sound, or avatar needed.
// The two handles let steps on either side of the edit see one another.
export const duration = 40;
const pad = 4;

export function clubPlan(reference) {
  const people = listeners();
  for (const p of people) p.period = duration / Math.round(duration / p.period);
  const beat = Array.from({ length: (duration + pad * 2) * hz }, (_, i) => (i / hz - pad) * 2);
  const drive = beat.map(b => {
    const enter = ease((b - 6) / 3),
      exit = ease((69 - b) / 3);
    return 0.109 + enter * exit * (0.694 + 0.12 * Math.cos(0.185 * b) + 0.067 * Math.sin(0.47 * b));
  });
  const impact = beat.map((b, k) => (Math.abs(Math.round(b) - b) < 0.001 ? drive[k] : 0));
  const cues = { reference, returnHome: true, beat, drive, impact, ...opening(drive) };
  if (cues.bursts.length !== 1) throw Error('Expected one complete opening');
  // Seed the next lap from a full warm-up. Each person approaches the
  // final rest position from the same side on both passes.
  const previous = pathReader(planPaths(cues, people), people.length);
  const seed = people.map(p => previous(p.id, pad + duration));
  const paths = planPaths(cues, people, seed);
  closeLoop(paths, people, duration, pad);
  fitCatches(people, cues, outfit, paths);
  // Leave the quiet handles identical for both sides of the loop.
  cues.sites = planSteps(people, cues, paths, pad + 1, duration + pad - 1);
  fitHolds(people, cues, paths, true);
  Object.assign(cues, guardPlan(people, cues, paths));
  cues.pushes = planPushes(people, cues, paths);
  fitHolds(people, cues, paths);
  cues.cover = planCover(people, cues, paths);
  planRoutes(people, cues, paths);
  const acts = choreograph(people, cues, paths);
  function sample(id, t) {
    const { pose, mark } = acts[id](t + pad);
    // The quiet section has no solos. Blend the residual breathing
    // and gaze into the matching stride before solving the skeleton.
    if (t > duration - 1.08) {
      const w = ease(1 + (t - duration) / 1.08);
      const alt = acts[id](t + pad - duration).pose;
      for (const key of ['lean', 'yaw', 'roll']) pose[key] = mix(pose[key], alt[key], w);
      const blend = (a, b) => a.map((v, i) => mix(v, b[i], w));
      for (const key of ['hip', 'head']) pose[key] = blend(pose[key], alt[key]);
      for (const key of ['feet', 'arms']) pose[key] = pose[key].map((v, j) => blend(v, alt[key][j]));
    }
    return { pose, mark };
  }
  const visitors = new Set(people.filter(p => cues.visits[p.id].length).map(p => p.id));
  const planted = new Set(people.filter(p => cues.solos[p.id].length).map(p => p.id));
  const holds = cues.catches.flatMap(e => [e, ...e.relays.filter(r => r.support?.pads).map(r => r.support)]);
  return { people, sample, visitors, planted, cues, holds, pad };
}

export function clubTracks(p, sample, prefix, precise = false, holds = []) {
  const locked = holds
    .filter(h => h.guard === p.id || h.visitor === p.id)
    .map(h => ({ start: h.start - pad, end: h.end - pad }));
  const { tracks, home } = bodyTracks(p, sample, prefix, duration, precise, locked);
  return { tracks, base: new Vector3(-home.x, 0, centerZ - home.z) };
}
