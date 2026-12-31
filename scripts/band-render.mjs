// Optional offline renderer. Chrome exposes WebCodecs in a secure file context.
// The profile and raw video default to a private subfolder of the take.
import { selectStageOrder, stageOrderCode } from '../src/band/stage-order.ts';
import { installShutter } from './band-shutter.mjs';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { readFileSync, writeFileSync, appendFileSync, renameSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const {
  values: o,
  positionals: [name = 'take'],
} = parseArgs({
  allowPositionals: true,
  options: {
    fps: { type: 'string', default: '60' },
    height: { type: 'string', default: '1080' },
    start: { type: 'string', default: '0' },
    duration: { type: 'string' },
    label: { type: 'string' },
    'motion-blur': { type: 'boolean' },
    'audit-only': { type: 'boolean' },
    frames: { type: 'boolean' },
    pipe: { type: 'boolean' },
    cuts: { type: 'string' },
    instruments: { type: 'string' },
    kit: { type: 'string' },
    'stage-order': { type: 'string' },
    view: { type: 'string' },
    replay: { type: 'string' },
    visits: { type: 'string' },
    'replay-lang': { type: 'string' },
    player: { type: 'string', default: '1' },
  },
});
if (o.replay != null && o.visits != null) throw Error('Choose either --replay or --visits.');
const study = o.replay != null || o.visits != null;
o.label ??= o.visits != null ? 'Visits' : study ? 'Replay' : 'Live';
if (!study && o['replay-lang'] != null) throw Error('Use --replay-lang with --replay or --visits.');
if (![name, o.label].every(x => /^[\w-]{1,64}$/.test(x))) throw Error('Use simple take and output names.');
const dir = resolve('.local/band.noindex', name);
const source = readFileSync(join(dir, 'project.json'));
const show = JSON.parse(source);
const order = o['stage-order'] === undefined ? undefined : stageOrderCode(selectStageOrder(show, o['stage-order']));
const height = Number(o.height),
  width = (height * 16) / 9,
  fps = Number(o.fps),
  start = Number(o.start);
if (![30, 60].includes(fps) || ![720, 1080].includes(height)) throw Error('Use 720p or 1080p at 30 or 60 fps.');
const replay = study ? (await import('./audience/replay.mjs')).planReplay(name, o, fps) : undefined;
const duration = replay?.duration ?? Math.min(Number(o.duration ?? show.duration), show.duration - start);
const cuts = o.cuts ? JSON.parse(readFileSync(o.cuts, 'utf8')) : null;
if (!(duration > 0 && start >= 0))
  throw Error('Use 720p or 1080p, 30 or 60 fps, with a range inside the recording.');
const frames = replay?.frames ?? Math.ceil(duration * fps);
const audio = join(dir, 'recording');
if (createHash('sha256').update(readFileSync(audio)).digest('hex') !== show.audioHash)
  throw Error('Audio changed. Prepare again.');
const file = join(dir, 'Band Studio.html');
if (!existsSync(file)) throw Error('Run band:studio first.');
const inspect = o['audit-only'];
if (o.pipe && inspect) throw Error('Use --pipe with band:render.');
if (o.frames && !inspect) throw Error('Use --frames with band:audit.');
const deliver = join(dir, o.label + '.mp4');
if (!inspect && existsSync(deliver)) throw Error('Choose a new --label. This movie already exists.');
const work = mkdtempSync(join(process.env.BAND_RENDER_SCRATCH || dir, inspect ? 'audit-' : 'export-'));
const profile = join(work, 'browser.noindex'),
  stream = join(work, 'video.h264');
const mp4 = join(work, 'film.mp4');
const muxArgs = [
  '-v',
  'error',
  '-r',
  String(fps),
  '-f',
  'h264',
  '-i',
  o.pipe ? 'pipe:0' : stream,
  ...(replay ? [] : ['-ss', String(start), '-i', audio]),
  '-t',
  String(frames / fps),
  '-map',
  '0:v:0',
  '-c:v',
  'copy',
  ...(replay ? ['-an'] : ['-map', '1:a:0', '-c:a', 'aac', '-b:a', '256k']),
  '-movflags',
  '+faststart',
  '-metadata',
  'title=' + show.title,
  mp4,
];
const env = { ...process.env, TMPDIR: work, TMP: work, TEMP: work };
const ctx = await chromium.launchPersistentContext(profile, {
  channel: 'chrome',
  headless: true,
  viewport: { width: 1280, height: 800 },
  env,
  artifactsDir: work,
  args: ['--enable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
});
const then = Date.now();
try {
  const page = ctx.pages()[0];
  page.on('pageerror', e => console.error(e.message));
  const studio = pathToFileURL(file);
  studio.searchParams.set('render', '1');
  for (const key of ['kit', 'instruments']) if (o[key] !== undefined) studio.searchParams.set(key, o[key]);
  if (order !== undefined) studio.searchParams.set('stage-order', order);
  await page.goto(studio.href, { timeout: 120000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.band || window.err, null, { timeout: 120000 });
  const roster = await page.evaluate(async () => {
    if (window.err) throw Error(window.err);
    const { stage, show } = window.band;
    const revision = document.querySelector('meta[name="project-sha256"]')?.content;
    return {
      revision,
      models: show.models,
      names: stage.names,
      vocalPlayer: show.vocalPlayer ?? null,
      gear: stage.gear,
      stageOrder: stage.stageOrder,
      audience: Boolean(stage.audience),
      midi: show.midiHash,
      drumPart: stage.drumPart ?? null,
      stringParts: await Promise.all((stage.strings?.active ?? []).map(async part => {
        const bytes = new TextEncoder().encode(JSON.stringify(part));
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const sha256 = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
        return { track: part.track, kind: part.kind, source: part.source, edits: part.edits.length, sha256 };
      })),
      audio: show.audioHash,
      wasm: show.wasm,
    };
  });
  if (
    roster.revision !== createHash('sha256').update(source).digest('hex') ||
    roster.midi !== show.midiHash ||
    roster.audio !== show.audioHash ||
    roster.wasm !== show.wasm ||
    JSON.stringify(show.models) !== JSON.stringify(roster.models)
  )
    throw Error('Stale studio. Run band:studio again.');
  if (!roster.gear) throw Error('Rebuild Band Studio for instrument selection.');
  if (order !== undefined && roster.stageOrder !== order)
    throw Error('Rebuild Band Studio for stage positioning.');
  console.log('Drummer and players', roster.names, roster.gear);
  if (roster.drumPart) console.log('Drum Studio part', roster.drumPart);
  for (const part of roster.stringParts) if (part.edits) console.log('String Studio part', part);
  if (roster.stageOrder) console.log('Stage order from audience left', roster.stageOrder);
  if (inspect) {
    const result = await page.evaluate(() => {
      const { stage } = window.band;
      return { parts: stage.audit(), drumWarnings: stage.plan.diagnostics, drumClearance: stage.clearance };
    });
    const report = join(work, 'contacts.json');
    const grid = o.frames
      ? await page.evaluate(
          ({ start, frames, fps }) => {
            return window.band.stage.frames(start, frames, fps);
          },
          { start, frames, fps },
        )
      : undefined;
    writeFileSync(report, JSON.stringify({ roster, ...result, grid }, null, 2));
    if (grid) console.table(grid.parts.map(({ issues, adjacent, pickingAdjacent, ...summary }) => summary));
    console.table(result.parts.map(({ issues, ...x }) => ({ ...x, issues: issues.length })));
    console.log(
      'Drum diagnostics',
      result.drumWarnings.map(d => d.code),
    );
    if (result.drumClearance) console.log('Shared stick paths', result.drumClearance);
    console.log(report);
  } else {
    let mux;
    try {
      await page.exposeFunction('saveFrames', async (bytes, n) => {
        const data = Buffer.from(bytes, 'base64');
        if (o.pipe) await (mux ??= pipeVideo()).write(data);
        else appendFileSync(stream, data);
        if (n % 300 === 0 || n === frames)
          console.log(n + '/' + frames, ((Date.now() - then) / 1000).toFixed(1) + 's');
      });
      await encode(page, roster);
    } finally {
      await mux?.finish();
    }
  }
} finally {
  await ctx.close();
}

// Stream one batch at a time on a small volume. Let the child finish
// writing the index before probing or publishing the private movie.
function pipeVideo() {
  const child = spawn('ffmpeg', muxArgs, { stdio: ['pipe', 'inherit', 'inherit'], env });
  let failure;
  child.on('error', err => {
    failure = err;
  });
  child.stdin.on('error', err => {
    failure = err;
  });
  const closed = new Promise(resolve => child.once('close', resolve));
  return {
    async write(bytes) {
      if (failure) throw failure;
      await new Promise((resolve, reject) => child.stdin.write(bytes, err => (err ? reject(err) : resolve())));
    },
    async finish() {
      child.stdin.end();
      const code = await closed;
      if (failure) throw failure;
      if (code !== 0) throw Error('FFmpeg could not finish the movie.');
    },
  };
}

async function encode(page, roster) {
  if (replay) await replay.install(page);
  const blur = !!o['motion-blur'];
  if (blur) await page.evaluate(installShutter, { width, height, start, end: start + duration, fps });
  const details = await page.evaluate(
    async ({ fps, width, height, start, frames, cuts, view, player }) => {
      const { stage: s } = window.band;
      if (cuts) window.band.restore(cuts);
      if (
        view &&
        view !== 'boards' &&
        !Array.from(document.querySelector('#editor').options).some(o => o.value === view + '-' + player)
      )
        throw Error('Choose a camera in this take and a valid one-based --player.');
      if (!window.band.replayChecks) {
        s.setView(view ? { lens: view, player } : undefined, view === 'boards');
        s.resize(width, height);
        s.render(start);
      }
      const config = {
        codec: 'avc1.64002a',
        width,
        height,
        bitrate: height === 1080 ? 24000000 : 11000000,
        framerate: fps,
        latencyMode: 'realtime',
        hardwareAcceleration: 'prefer-hardware',
        avc: { format: 'annexb' },
      };
      if (!(await VideoEncoder.isConfigSupported(config)).supported)
        config.hardwareAcceleration = 'no-preference';
      if (!(await VideoEncoder.isConfigSupported(config)).supported)
        throw Error('Chrome does not offer the requested AVC profile.');
      let failed = null,
        packets = 0;
      const chunks = [];
      const encoder = new VideoEncoder({
        error: e => {
          failed = e;
        },
        output: chunk => {
          const arr = new Uint8Array(chunk.byteLength);
          chunk.copyTo(arr);
          // Annex B has no timestamps. Refuse dropped or reordered samples.
          if (chunk.timestamp !== Math.round((packets * 1e6) / fps))
            failed = Error('Non-contiguous encoded timestamps.');
          packets++;
          chunks.push(arr);
        },
      });
      encoder.configure(config);
      async function save(count) {
        const blob = new Blob(chunks);
        chunks.length = 0;
        const base64 = await new Promise((res, rej) => {
          const reader = new FileReader();
          reader.onload = () => res(reader.result.split(',')[1]);
          reader.onerror = () => rej(reader.error);
          reader.readAsDataURL(blob);
        });
        await window.saveFrames(base64, count);
      }
      const gl = s.sceneCanvas.getContext('webgl2');
      for (let i = 0; i < frames; i++) {
        const time = start + i / fps;
        let canvas;
        if (window.band.expose) canvas = window.band.expose(time);
        else {
          s.render(time);
          canvas = s.canvas;
        }
        if (gl.isContextLost()) throw Error('WebGL context lost.');
        const timestamp = Math.round((i * 1e6) / fps);
        const frame = new VideoFrame(canvas, {
          timestamp,
          duration: Math.round(((i + 1) * 1e6) / fps) - timestamp,
        });
        encoder.encode(frame, { keyFrame: i % (2 * fps) === 0 });
        frame.close();
        if (encoder.encodeQueueSize > 6)
          await new Promise(resolve => encoder.addEventListener('dequeue', resolve, { once: true }));
        if ((i + 1) % 60 === 0 && chunks.length) await save(i + 1);
        if (failed) throw failed;
      }
      await encoder.flush();
      encoder.close();
      if (failed) throw failed;
      if (chunks.length) await save(frames);
      if (packets !== frames) throw Error('Lost frames.');
      return {
        packets,
        config,
        shots: s.shots,
        drumClearance: s.clearance,
        shutterCounts: window.band.shutterCounts,
        replayChecks: window.band.replayChecks?.(),
      };
    },
    { fps, width, height, start, frames, cuts, view: o.view, player: Number(o.player) - 1 },
  );
  writeFileSync(
    join(work, 'render.json'),
    JSON.stringify(
      {
        roster, start, duration, frames, blur, piped: !!o.pipe,
        view: o.view ?? 'auto', player: Number(o.player), replay: replay?.report, ...details,
      },
      null,
      2,
    ),
  );
}

if (!inspect) {
  if (!o.pipe) execFileSync('ffmpeg', muxArgs, { stdio: 'inherit' });
  const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', mp4]));
  const [video, sound] = info.streams;
  if (
    +video.nb_frames !== frames ||
    video.width !== width ||
    video.height !== height ||
    (replay ? sound !== undefined : sound?.codec_type !== 'audio' || Math.abs(+sound.duration - duration) > 0.06)
  )
    throw Error('Mux verification failed.');
  renameSync(mp4, deliver);
  console.log(deliver);
}
