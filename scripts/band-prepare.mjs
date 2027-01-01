// The local CLI reads a private take. The site calls prepareSample() in memory
// with the built-in score, mix and catalog, without an output directory.
import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  statSync,
  existsSync,
  renameSync,
  readdirSync,
} from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { createServer } from 'vite';
import * as wasm from '../src/wasm/drum_engine.js';
import { playerFiles } from '../src/band/cast.ts';
import { vocalPart } from '../src/band/roles.ts';
import { assign, readScore, unpack } from '../src/band/score.ts';
import { alignBand } from '../src/band/alignment.ts';
import { MAX_MIDI_SECONDS } from '../src/studio-time.ts';

const load = (path, limit) => {
  const size = statSync(path).size;
  if (!size || size > limit * 1024 ** 2) throw Error('Empty or oversized input: ' + basename(path));
  return read(path);
};

function audioExtension(path) {
  const ext = extname(path).toLowerCase();
  if (!['.wav', '.mp3'].includes(ext)) throw Error('Choose a WAV or MP3.');
  return ext;
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const options = Object.fromEntries(
    ['tab', 'audio', 'midi', 'drummer', 'name', 'mapping', 'models', 'vocalist'].map(k => [
      k,
      { type: 'string' },
    ]),
  );
  const { values: a } = parseArgs({
    options: { ...options, 'player-vrm': { type: 'string', multiple: true } },
  });
  if (!a.tab || !a.audio)
    throw Error(
      'Usage: npm run band:prepare -- --tab score.gp --audio recording.mp3 [--midi score.mid] [--name take] [--player-vrm 1=guitar.vrm] [--vocalist auto|solo|1|2|3]',
    );
  const name = a.name ?? 'take';
  if (!/^[\w-]{1,64}$/.test(name)) throw Error('Use a simple take name.');
  const out = resolve('.local/band.noindex', name);
  mkdirSync(out, { recursive: true });
  audioExtension(a.audio);
  const audio = load(a.audio, 160);
  const pcm = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      resolve(a.audio),
      '-t',
      String(MAX_MIDI_SECONDS + 1),
      '-ar',
      '16000',
      '-ac',
      '1',
      '-f',
      'f32le',
      '-',
    ],
    { maxBuffer: 32 * 1024 ** 2 },
  );
  const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
  const { actors, credits, midi, prepared, project } = await prepare(a, load(a.tab, 10), audio, samples, out);
  actors.forEach(({ bytes }, i) => write(join(out, 'actor-' + i + '.vrm'), bytes));
  write(join(out, 'model-credits'), [...credits].join('\n\n'));
  write(join(out, 'recording'), audio);
  // Also exposes the exact GP-generated SMF when no external MIDI was supplied.
  write(join(out, 'score.mid'), midi);
  write(join(out, 'drums'), prepared);
  write(join(out, 'project.next'), JSON.stringify(project));
  renameSync(join(out, 'project.next'), join(out, 'project.json'));
  console.log('Prepared private project', out);
}

// The sample generator always writes 32 kHz mono, signed 16-bit PCM.
// Downsample this known input for the same 16 kHz onset detector as the CLI.
export async function prepareSample() {
  const { makeStudioSample } = await import('./studio-sample.mjs');
  const { tab, audio } = makeStudioSample();
  const wav = Buffer.from(audio);
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.readUInt16LE(20) !== 1 ||
      wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(24) !== 32000 ||
      wav.readUInt16LE(34) !== 16 || wav.toString('ascii', 36, 40) !== 'data' ||
      wav.readUInt32LE(40) !== wav.length - 44) throw Error('Unexpected studio sample WAV format.');
  const pcm = new Float32Array((wav.length - 44) / 4);
  for (let i = 0; i < pcm.length; i++)
    pcm[i] = (wav.readInt16LE(44 + 4 * i) + wav.readInt16LE(46 + 4 * i)) / 65536;
  const actors = ['avatar-sample-a', 'avatar-sample-c', 'twist'];
  const take = await prepare({
    tab: 'Side Street.gp', audio: 'Side Street.wav', mapping: 'gm',
    drummer: 'public/characters/' + actors[0] + '.vrm', models: actors.slice(1).join(','),
  }, tab, wav, pcm);
  const { project, prepared, midi, credits } = take;
  if (credits.size !== 3 || project.parts.length !== 2) throw Error('Check the public sample cast.');
  return { project, actors, prepared, midi, audio, notices: [...credits].join('\n\n') };
}

async function prepare(a, tab, audio, samples, out) {
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const wasmBytes = read('src/wasm/drum_engine_bg.wasm');
  wasm.initSync({ module: wasmBytes });
  const gp = readScore(tab);
  const midi = a.midi ? load(a.midi, 10) : gp.midi;
  const info = JSON.parse(wasm.inspect_midi(midi));
  const mappingProfile = a.mapping ?? info.mappingAnalysis.selected;
  if (!mappingProfile) throw Error('Select --mapping gm, logicDkdGm or songsterrDownloader.');
  const drumConfig = { tracks: gp.drums, channel: null, mappingProfile };
  const plan = config => JSON.parse(wasm.plan_midi(midi, JSON.stringify(config)));
  const drum = plan(drumConfig);
  const score = unpack(gp, plan({ ...drumConfig, tracks: gp.score.tracks.map(t => t.index) }), !!a.midi);
  console.log('Score', score.bars.length, 'bars. Note-ons by track', score.matches);
  const vocalPlayer = vocalPart(score.parts, !!score.voice.length, a.vocalist);
  const solo = !!score.voice.length && vocalPlayer === undefined;
  const actorFiles = [
    a.drummer || 'public/characters/jungle-pocket.vrm',
    ...playerFiles(score.parts.length, solo, a.models, a['player-vrm']),
  ];
  const labels = [], credits = new Set();
  const catalog = new Map();
  for (const file of readdirSync('public/characters')) {
    if (!file.endsWith('-provenance.json')) continue;
    const { title, sha256 } = JSON.parse(read(join('public/characters', file), 'utf8'));
    const notice = join('public/characters', file.replace(/-provenance\.json$/, '-NOTICE.txt'));
    if (sha256 && title) catalog.set(sha256, { title, notice });
  }
  const inputs = new Map();
  const actors = actorFiles.map(path => {
    if (extname(path).toLowerCase() !== '.vrm') throw Error('Expected a local VRM.');
    const key = resolve(path);
    if (!inputs.has(key)) {
      const bytes = load(path, 50);
      inputs.set(key, { bytes, hash: hash(bytes), label: basename(path, extname(path)) });
    }
    return inputs.get(key);
  });
  const ext = audioExtension(a.audio);
  const duration = samples.length / 16000;
  if (duration > MAX_MIDI_SECONDS || duration < 12)
    throw Error('Choose a recording between 12 and 420 seconds.');
  const { points, coverage, groups, primary } = alignBand(
    samples,
    drum.hits,
    score.parts.flatMap(p => p.frames),
    drum.duration,
  );
  console.log(
    'Aligned',
    points.length,
    'points including',
    primary,
    'drum anchors.',
    coverage,
    'of',
    groups,
    'groups near mix attacks.',
  );
  const kitFile = 'innerscene-drum-kit.glb';
  const kit = read('public/models/' + kitFile);
  const verified = JSON.parse(read('public/models/innerscene-provenance.json', 'utf8')).files.find(
    f => f.file === kitFile,
  );
  if (hash(kit) !== verified.sha256) throw Error('Drum kit differs from the pinned library.');

  // Decode the pinned GLB without a DOM for numeric fitting. Remove only
  // texture references from the in-memory JSON chunk. The studio receives
  // the unchanged original including all embedded materials and images.
  const length = kit.readUInt32LE(12);
  const gltf = JSON.parse(kit.toString('utf8', 20, 20 + length));
  for (const material of gltf.materials) {
    delete material.pbrMetallicRoughness.baseColorTexture;
    delete material.pbrMetallicRoughness.metallicRoughnessTexture;
    delete material.normalTexture;
    delete material.occlusionTexture;
    delete material.emissiveTexture;
  }
  gltf.images = [];
  gltf.textures = [];
  const metadata = Buffer.from(JSON.stringify(gltf));
  if (metadata.length > length) throw Error('Unexpected GLB header.');
  const shape = Buffer.from(kit);
  shape.fill(32, 20, 20 + length);
  metadata.copy(shape, 20);

  const server = await createServer({
    configFile: false,
    cacheDir: '.local/band.noindex/cache',
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  let profile, parts;
  try {
    const { readPowerGrip } = await server.ssrLoadModule('/src/band/hand-span.ts');
    const { inspectVRM } = await server.ssrLoadModule('/src/vrm-import.ts');
    const profiles = new Map();
    for (const actor of actors) {
      if (!profiles.has(actor.hash)) {
        const { bytes } = actor;
        const info = inspectVRM(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
        if (info.missing.length) throw Error('Missing required bones: ' + info.missing.join(', '));
        const known = catalog.get(actor.hash);
        const label = known?.title || info.name.trim() || actor.label;
        profiles.set(actor.hash, label);
        if (known && existsSync(known.notice)) credits.add(read(known.notice, 'utf8'));
        else credits.add([label, ...info.authors].filter(Boolean).join(' · '));
      }
      labels.push(profiles.get(actor.hash));
    }
    console.log('Performers in score order (drums first)', labels);
    parts = score.parts.map((p, i) => {
      if (p.kind !== 'guitar') return assign(p, wasm.plan_frets);
      const { bytes } = actors[i + 1];
      const powerGrip = readPowerGrip(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      );
      console.log('Guitar part', i + 1, 'measured reach (m)', powerGrip);
      return assign({ ...p, powerGrip }, wasm.plan_frets);
    });
    for (const p of parts)
      console.log(p.kind, p.frames.length, 'frames', p.warnings.length, 'warnings', p.warnings.slice(0, 3));
    const { parseBackline, measureBackline } = await server.ssrLoadModule('/src/band/backline.ts');
    const bodies = await parseBackline(
      shape.buffer.slice(shape.byteOffset, shape.byteOffset + shape.byteLength),
    );
    measureBackline(drum.kit, bodies);
    const { NativeHumanoidRigAdapter } = await server.ssrLoadModule('/src/rig-humanoid.ts');
    const rig = new NativeHumanoidRigAdapter();
    profile = JSON.stringify(rig.getProfile());
    rig.dispose();
  } finally {
    await server.close();
  }

  // Screen small, physically available kit changes before expensive planning.
  // A larger bell can move its striking zone clear of the center post. Raising
  // an overlapping rack tom preserves the snare and pedal locations.
  const missing = p => p.hits.filter(h => h.limb == null).length;
  function evaluateLayout(plan) {
    const kit = JSON.parse(wasm.kit_geometry(JSON.stringify(plan.kit)));
    const test = new wasm.OpeningPlayer(JSON.stringify(plan), profile);
    try {
      const measured = JSON.parse(test.plan_json());
      const skipped = measured.hits.filter(h => h.limb == null);
      return {
        plan,
        overlap: kit.unresolvedPieceIds,
        miss: skipped.length,
        missingRide: skipped.some(h => h.instrument === 'ride'),
      };
    } finally {
      test.free();
    }
  }
  function adjust(plan, id, axis, delta) {
    const next = structuredClone(plan);
    const piece = next.kit.find(k => k.id === id);
    piece.position[axis] += delta;
    for (const h of next.hits) if (h.pieceId === id) h.target = [...piece.position];
    return next;
  }
  const optionsByScore = [evaluateLayout(drum)];
  const initial = optionsByScore[0];
  if (initial.overlap.includes('tomHigh') && initial.overlap.includes('snare')) {
    const raised = evaluateLayout(adjust(drum, 'tomHigh', 1, 0.01));
    if (raised.overlap.length < initial.overlap.length) optionsByScore.unshift(raised);
  }
  for (const option of optionsByScore.slice()) {
    if (!option.missingRide) continue;
    const bigger = structuredClone(option.plan);
    bigger.kit.find(p => p.id === 'ride').radius = (22 * 0.0254) / 2;
    const wide = evaluateLayout(bigger);
    if (wide.miss < option.miss) optionsByScore.push(wide);
  }
  for (const layout of optionsByScore.slice()) {
    if (layout.miss) {
      const inset = evaluateLayout(adjust(layout.plan, 'tomMid', 0, -0.06));
      if (inset.miss < layout.miss) optionsByScore.push(inset);
    }
  }
  const candidates = optionsByScore
    .sort((a, b) => a.miss - b.miss || a.overlap.length - b.overlap.length)
    .map(x => x.plan);
  console.log(
    'Kit preflight',
    optionsByScore.map(x => [x.miss, x.overlap.length]),
  );
  function preparePerformance(candidate) {
    const key = hash([hash(wasmBytes), hash(midi), JSON.stringify(candidate), profile].join('|'));
    const cache = out && join(out, key + '.motion');
    let perf;
    if (cache && existsSync(cache)) {
      try {
        perf = wasm.Performance.from_prepared_json(read(cache, 'utf8'), drum.midiHash, profile);
      } catch {
        /* replan */
      }
    }
    perf ??= wasm.Performance.from_json_with_profile(JSON.stringify(candidate), profile);
    const plan = JSON.parse(perf.plan_json());
    if (
      plan.hits.length !== drum.hits.length ||
      plan.hits.some(
        (h, i) => h.timeUs !== drum.hits[i].timeUs || h.sourceEventId !== drum.hits[i].sourceEventId,
      )
    )
      throw Error('Kit layout changed the event identity or timing.');
    const prepared = perf.prepared_json();
    perf.free();
    if (cache) write(cache, prepared);
    return { plan, prepared, candidate };
  }
  let best;
  for (const candidate of candidates) {
    const take = preparePerformance(candidate);
    if (!best || missing(take.plan) < missing(best.plan)) best = take;
    if (!missing(take.plan)) break;
  }

  // OpeningPlayer screens assignments, not moving stick clearance. When
  // needed, test a second conventional spacing with the full-song solver.
  // Only accept a strict reduction of path warnings at equal coverage.
  const pathCodes = new Set([
    'POSTURE_LIMIT',
    'EQUIPMENT_PATH_CLEARANCE',
    'BODY_PATH_CLEARANCE',
    'TOOL_PAIR_PATH_CLEARANCE',
    'TOOL_EQUIPMENT_PATH_CLEARANCE',
  ]);
  const pathCost = plan => plan.diagnostics.filter(d => pathCodes.has(d.code)).length;
  if (pathCost(best.plan)) {
    let wider = adjust(best.candidate, 'snare', 2, 0.01);
    for (const id of ['hihat', 'openHat']) wider = adjust(wider, id, 1, 0.02);
    wider = adjust(wider, 'crashRight', 2, 0.02);
    const screen = evaluateLayout(wider);
    if (!screen.overlap.length && screen.miss <= missing(best.plan)) {
      const take = preparePerformance(wider);
      if (
        missing(take.plan) <= missing(best.plan) &&
        pathCost(take.plan) < pathCost(best.plan) &&
        take.plan.diagnostics.length <= best.plan.diagnostics.length &&
        take.plan.diagnostics.every(d => best.plan.diagnostics.some(old => old.code === d.code))
      )
        best = take;
    }
  }
  console.log(best.plan.hits.length, 'drum hits,', missing(best.plan), 'unassigned.', [
    ...new Set(best.plan.diagnostics.map(d => d.code)),
  ]);
  const project = {
    title: score.title || basename(a.tab, extname(a.tab)),
    parts,
    voice: score.voice,
    vocalPlayer,
    bars: score.bars,
    tempoMap: drum.tempoMap,
    ppq: drum.ppq,
    duration,
    sync: points,
    profile: JSON.parse(profile),
    midiHash: drum.midiHash,
    midiSha256: hash(midi),
    drumTracks: gp.drums,
    models: actors.map(a => a.hash),
    labels,
    audioType: ext === '.wav' ? 'audio/wav' : 'audio/mpeg',
    wasm: hash(wasmBytes),
    drumHash: hash(best.prepared),
    kitHash: verified.sha256,
    audioHash: hash(audio),
    counts: score.matches,
    coverage,
    groups,
    primary,
  };
  return { actors, credits, midi, prepared: best.prepared, project };
}
