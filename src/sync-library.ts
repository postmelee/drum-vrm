import { fitVideo, MAX_SYNC_POINTS, type SyncPoints } from './two-point-sync';
import type { VideoSync } from './youtube-preview';

// Explicit allowlist for independently cleared timing maps in a static build.
// No file names, project data, runtime directory scans or per-user requests.
type Entry = { midiSha256: string; videoId: string; points: SyncPoints };
const published: readonly Entry[] = [];

export function syncKey(hash: string | undefined, videoId: string) {
  if (hash && /^[a-f0-9]{64}$/.test(hash) && /^[\w-]{11}$/.test(videoId))
    return 'drum-vrm:sync:v1:' + hash + ':' + videoId;
}

export function validatedTiming(videoId: string, data: unknown, duration: number): VideoSync | undefined {
  if (!Array.isArray(data) || data.length < 2 || data.length > MAX_SYNC_POINTS) return;
  const points = data.map(p => ({midi:p?.midi,video:p?.video})) as SyncPoints;
  const fit = fitVideo(points,duration);
  if (typeof fit !== 'string') return {videoId,...fit,points};
}

export function lookupTiming(hash: string | undefined, videoId: string, duration: number,
  catalog = published) {
  const key = syncKey(hash,videoId);
  if (!key) return;
  try {
    const raw = localStorage.getItem(key);
    if (raw && raw.length <= 8192) {
      const saved = validatedTiming(videoId,JSON.parse(raw),duration);
      if (saved) return saved;
    }
  } catch { /* Private browsing or corrupt data must not prevent connecting. */ }
  const match = catalog.find(entry=>entry.midiSha256===hash && entry.videoId===videoId);
  if (match) return validatedTiming(videoId,match.points,duration);
}
