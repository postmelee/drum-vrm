import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const hitCounts = new Map([['posture',53], ['studio',193], ['interpretation',82], ['transparent-girl',1720]]);

// Fixed regression intervals from docs/verification/full-song-performance.md.
// Run the same probes for every profile. Never feed them into the planner.
const probes = new Map([
  ['studio', [[-.20, .35, 480], [7.875, 8.25, 480]]],
  ['posture', [[6.35, 6.55, 480]]],
  ['transparent-girl', [[15.40, 15.58, 960], [19.29, 19.49, 960],
    [41.54, 41.79, 960], [178.10, 178.30, 960]]],
]);

export function regressionTimes(id) {
  const times = [];
  for (const [start, end, rate] of probes.get(id) ?? []) {
    for (let tick = Math.floor(start * rate); tick <= Math.ceil(end * rate); tick++) {
      times.push(tick / rate);
    }
  }
  return times;
}

export function studyIds(value = 'posture,interpretation') {
  const ids = value === 'catalog' ? [...hitCounts.keys()] : value.split(',');
  if (new Set(ids).size !== ids.length || ids.some(id => !hitCounts.has(id))) {
    throw Error('Expected catalog or unique study IDs: ' + [...hitCounts.keys()].join(', '));
  }
  return ids;
}

/** Only the recorded demo arrangement is part of full-song acceptance. */
export function reviewStudy(id, demos, wasm) {
  let bytes, selection;
  if (id === 'transparent-girl') {
    const meta = JSON.parse(readFileSync(new URL('../../public/demos/transparent-girl-1-provenance.json', import.meta.url)));
    bytes = readFileSync(new URL('../../public/demos/transparent-girl-1.mid', import.meta.url));
    if (meta.id !== id || bytes.length !== meta.bytes || createHash('sha256').update(bytes).digest('hex') !== meta.sha256) {
      throw Error('Source identity mismatch: ' + id);
    }
    selection = { ...meta.selection, tracks: JSON.parse(wasm.inspect_midi(bytes)).suggestedTracks };
  } else if (id === 'studio') {
    bytes = demos.makeDemo();
    selection = { tracks: [1], channel: 9, mappingProfile: 'gm' };
  } else if (id === 'posture' || id === 'interpretation') {
    bytes = id === 'posture' ? demos.makePostureDemo() : demos.makeInterpretationDemo();
    selection = { tracks: [1], channel: 0, mappingProfile: 'logicDkdGm', countInNote75: true };
    if (id === 'interpretation') Object.assign(selection, { hihatPolicy: 'shortOpenClose', hihatOpenness: .2 });
  } else throw Error('Unknown review study');
  const source = JSON.parse(wasm.plan_midi(bytes, JSON.stringify(selection)));
  if (source.hits.length !== hitCounts.get(id)) throw Error('Unexpected arranged hit count: ' + id);
  return { id, bytes, selection, source };
}

export function preservesArrangement(study, plan) {
  const facts = p => p.hits.map(h => [h.sourceEventId, h.track, h.tick, h.note, h.velocity, h.timeUs, h.time]);
  if (JSON.stringify(facts(plan)) !== JSON.stringify(facts(study.source))) return false;
  if (study.id !== 'transparent-girl') return true;
  const last = plan.hits.at(-1)?.timeUs;
  const chord = plan.hits.filter(h => h.timeUs === last).map(h => h.pieceId).sort();
  return JSON.stringify(plan.omittedSourceEventIds) === '["23:237"]'
    && !plan.hits.some(h => h.sourceEventId === '23:237')
    && JSON.stringify(chord) === '["crash","crashRight","kick"]';
}
