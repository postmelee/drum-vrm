import { scoreUrl, videoId } from './landing-links';
import { validatedTiming } from './sync-library';
import { MAX_MIDI_SECONDS } from './studio-time';
import { MAX_FILE_BYTES } from './types';
import type { SyncPoints } from './two-point-sync';

export interface LinkedSong {
  id: string;
  title: string;
  videoId: string;
  scoreId: string;
  midiSha256: string;
  motionSha256?: string;
  points: SyncPoints;
}

export function parseCatalog(data: unknown): LinkedSong[] {
  if (!Array.isArray(data)) return [];
  const songs: LinkedSong[] = [];
  const ids = new Set<string>(), videos = new Set<string>(), scores = new Set<string>();
  for (const item of data) {
    if (!item || typeof item !== 'object') return [];
    const { id, title, videoId, scoreId, midiSha256, motionSha256, points } = item;
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)
      || typeof title !== 'string' || !title.trim() || title.length > 160
      || typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)
      || typeof scoreId !== 'string' || !/^[1-9]\d{0,15}$/.test(scoreId)
      || typeof midiSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(midiSha256)
      || (motionSha256 !== undefined && (typeof motionSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(motionSha256)))
      || ids.has(id) || videos.has(videoId) || scores.has(scoreId)) return [];
    const timing = validatedTiming(videoId, points, MAX_MIDI_SECONDS);
    if (!timing?.points) return [];
    ids.add(id);
    videos.add(videoId);
    scores.add(scoreId);
    songs.push({id, title, videoId, scoreId, midiSha256, motionSha256, points: timing.points});
  }
  return songs;
}

export function matchSong(songs: LinkedSong[], link: string) {
  const video = videoId(link);
  const score = scoreUrl(link)?.match(/-s(\d+)(?:t\d+)?\/?$/)?.[1];
  return songs.find(song => song.videoId === video || song.scoreId === score);
}

async function readSongFile(name: string, signal: AbortSignal, limit: number) {
  const response = await fetch(import.meta.env.BASE_URL + 'songs/' + name, {
    signal, mode:'same-origin', credentials:'omit', redirect:'error', cache:'no-store',
    headers:{'X-Drum-Catalog':'1'},
  });
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > limit)
    throw Error('Song unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error('Song too large');
    }
    chunks.push(value);
  }
  const data = new Uint8Array(await new Blob(chunks).arrayBuffer());
  return {data, headers:response.headers};
}

export async function loadCatalog(enableLive?: () => void): Promise<LinkedSong[]> {
  try {
    const {data,headers} = await readSongFile('index.json', AbortSignal.timeout(3000), 1024*1024);
    const songs = parseCatalog(JSON.parse(new TextDecoder().decode(data)));
    if (headers.get('X-Drum-Live') === '1' && ['localhost','127.0.0.1'].includes(location.hostname))
      enableLive?.();
    return songs;
  } catch { return []; } // The search and manual import flow remains available.
}

async function digest(data: Uint8Array<ArrayBuffer>) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(hash, b=>b.toString(16).padStart(2,'0')).join('');
}

// Optional acceleration only. EngineClient checks the selection, rig, layout,
// source hash and prepared evaluator again before accepting a cached plan.
export async function loadCatalogMotion(song: LinkedSong, signal: AbortSignal, engineHash: () => Promise<string>) {
  if (!song.motionSha256) return;
  try {
    const [{data}, wasm] = await Promise.all([
      readSongFile(song.id+'.motion.json',signal,16*1024*1024), engineHash(),
    ]);
    if (await digest(data) !== song.motionSha256) return;
    const cached = JSON.parse(new TextDecoder().decode(data));
    const {prepared, midiHash, settings} = cached;
    if (cached.wasm === wasm && cached.midiSha256 === song.midiSha256 &&
      typeof prepared === 'string' && typeof midiHash === 'string' && typeof settings === 'string')
      return {prepared, midiHash, settings};
  } catch { /* Replan from MIDI on a cache miss. */ }
}

export async function loadCatalogMidi(song: LinkedSong, signal: AbortSignal) {
  const {data,headers} = await readSongFile(song.id+'.mid', signal, MAX_FILE_BYTES);
  if (await digest(data) !== song.midiSha256)
    throw Error('MIDI mismatch');
  const localAudio = ['localhost','127.0.0.1'].includes(location.hostname)
    && headers.get('X-Drum-Preview') === '1';
  return {data,localAudio};
}
