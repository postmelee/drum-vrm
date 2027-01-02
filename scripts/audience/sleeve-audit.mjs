import { groupWindow, preparation, recoverySeconds } from '../../src/band/crowd/withdrawal.ts';
import { parseArgs } from 'node:util';
import { listeners } from '../../src/band/crowd/people.ts';
import { choreograph } from '../../src/band/crowd/choreography.ts';
import { loadFloor } from './load-floor.mjs';
import { inspectSleeves, distal, depthLimit, palmSeconds, arrivalSeconds } from './sleeve-surface.mjs';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    fps: { type: 'string' },
    group: { type: 'boolean' },
    before: { type: 'string' },
    after: { type: 'string' },
    event: { type: 'string' },
  },
});
const [take = 'take'] = positionals;
const fps = Number(values.fps ?? 60);
const group = !!values.group;
if (group && (values.before != null || values.after != null))
  throw Error('Use --group alone or set --before and --after for individual holds.');
const before = group ? preparation : Number(values.before ?? 0);
const after = group ? recoverySeconds : Number(values.after ?? 0.6);
const selected = values.event !== undefined ? Number(values.event) : undefined;
if (
  positionals.length > 1 ||
  ![60, 120, 240].includes(fps) ||
  !(before >= 0 && before <= preparation) ||
  !(after > 0 && after <= recoverySeconds)
)
  throw Error(
    `Expected a take, --fps 60, 120 or 240 and either --group or --before in [0, ${preparation}] and --after in (0, ${recoverySeconds}] seconds.`,
  );

const { duration, cues, paths } = loadFloor(take);
const people = listeners(),
  events = cues.catches ?? [];
if (selected !== undefined && !(Number.isInteger(selected) && selected > 0 && selected <= events.length))
  throw Error('Choose an existing catch number, starting at 1.');
const inspect = inspectSleeves(people, choreograph(people, cues, paths));

function period() {
  const counts = () => ({ armTimes: 0, pairTimes: 0, loaded: 0, spare: 0 });
  return { loadedSamples: 0, spareSamples: 0, failures: 0, others: counts(), self: counts() };
}
const report = {
  group,
  fps,
  before,
  after,
  duration,
  people: people.length,
  events: 0,
  holds: 0,
  loaded: 0,
  spare: 0,
  distalBindX: distal,
  palmSeconds,
  depthLimit,
  palmSamples: 0,
  maxPalmDepth: 0,
  arrivalSeconds: before > 0 ? arrivalSeconds : 0,
  arrivalSamples: 0,
  maxArrivalDepth: 0,
  maxArrivalLead: 0,
  approach: period(),
  hold: period(),
  withdraw: period(),
  failures: 0,
  examples: [],
};

// Preserve exact contact instants. Deduplicate a boundary that already
// falls on the recording grid, including a release on a fractional beat.
function times(h, window) {
  const start = Math.max(0, window?.lo ?? h.start - before);
  const end = Math.min(duration, window?.hi ?? h.end + after);
  const clock = new Map();
  const add = t => clock.set(Math.round(t * 1e8), t);
  for (let k = Math.ceil(start * fps); k <= end * fps; k++) add(k / fps);
  for (const t of [start, h.start, h.time, end, h.end]) add(t);
  return [...clock.values()].sort((a, b) => a - b);
}

function check(event, h, window) {
  // A rear supporter may take the full load exactly at touch.
  if (!(h.start >= 0 && h.start <= h.time && h.time < h.end && h.end <= duration))
    throw Error('Invalid hold times for catch ' + event);
  report.holds++;
  const loaded = Number(!!h.pads[0]) + Number(!!h.pads[1]);
  report.loaded += loaded;
  report.spare += 2 - loaded;
  const examples = new Map();
  for (const t of times(h, window)) {
    const { hits, contacts } = inspect(h, t, before > 0);
    const phase = t < h.start ? 'approach' : t < h.end ? 'hold' : 'withdraw';
    const row = report[phase];
    row.loadedSamples += loaded;
    row.spareSamples += 2 - loaded;
    for (const depth of contacts)
      if (depth !== undefined) {
        if (t < h.start) {
          report.arrivalSamples++;
          report.maxArrivalDepth = Math.max(report.maxArrivalDepth, depth);
          report.maxArrivalLead = Math.max(report.maxArrivalLead, h.start - t);
          continue;
        }
        report.palmSamples++;
        report.maxPalmDepth = Math.max(report.maxPalmDepth, depth);
      }
    if (!hits.length) continue;
    // One arm can encounter two different neighbours and its own shirt.
    // Count it once in the total and once within each applicable category.
    const failed = new Set(),
      seen = new Set();
    for (const hit of hits) {
      const { side, self, other } = hit;
      const kind = self ? 'self' : 'others',
        stat = row[kind];
      stat.pairTimes++;
      failed.add(side);
      const arm = kind + side;
      if (!seen.has(arm)) {
        stat.armTimes++;
        stat[hit.loaded ? 'loaded' : 'spare']++;
        seen.add(arm);
      }
      // Keep one representative face pair and its first world point,
      // along with every failed time for this arm and neighbour.
      const key = phase + '/' + side + '/' + other;
      if (!examples.has(key)) {
        const entry = { event, guard: h.guard, phase, release: h.end, ...hit, times: [] };
        examples.set(key, entry);
        report.examples.push(entry);
      }
      examples.get(key).times.push(t);
    }
    row.failures += failed.size;
    report.failures += failed.size;
  }
}

for (const [index, e] of events.entries()) {
  if (selected !== undefined && index + 1 !== selected) continue;
  report.events++;
  if (!e.pads?.[0] || !e.pads[1]) throw Error('Missing paired palms for catch ' + (index + 1));
  const window = group ? groupWindow(e) : undefined;
  check(index + 1, e, window);
  for (const { support } of e.relays) if (support?.pads?.some(Boolean)) check(index + 1, support, window);
}
console.log(JSON.stringify(report, null, 2));
if (report.failures) process.exitCode = 1;
