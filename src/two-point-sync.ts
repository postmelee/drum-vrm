import { MAX_MIDI_SECONDS } from './studio-time.ts';

export type SyncPoint = { midi: number; video: number };
export type SyncPoints = [SyncPoint, SyncPoint, ...SyncPoint[]];
export const MAX_SYNC_POINTS = 64;

// Both columns use song seconds. The transport alone owns the output pre-roll.
export function fitVideo(points: SyncPoints, duration = MAX_MIDI_SECONDS) {
  if (points.length < 2 || points.length > MAX_SYNC_POINTS) return 'bounds';
  const a = points[0], b = points[points.length-1];
  if (!points.every(p => Number.isFinite(p.midi) && p.midi >= 0 && p.midi <= duration
    && Number.isFinite(p.video) && p.video >= 0 && p.video <= 86400)) return 'bounds';
  for (let i=1;i<points.length;i++) {
    const midi = points[i].midi - points[i-1].midi;
    const video = points[i].video - points[i-1].video;
    if (midi < 1 || video < 1) return 'order';
    if (midi/video < .5 || midi/video > 2) return 'range';
  }
  const ratio = (b.midi - a.midi) / (b.video - a.video);
  const offset = a.video - a.midi / ratio;
  if (ratio < .5 || ratio > 2 || offset < -360 || offset > 86400) return 'range';
  return {offsetSeconds: Math.round(offset * 1000) / 1000, tempoPercent: Math.round(ratio * 100000) / 1000};
}

// Monotone segments allow the same mapping in both directions. Continue
// the nearest segment before the first anchor and after the last one.
export function mapSyncTime(value:number, points:SyncPoints, from:'midi'|'video') {
  const to = from === 'midi' ? 'video' : 'midi';
  let left=1,right=points.length-1;
  while(left<right){
    const mid=(left+right)>>1;
    if(points[mid][from]<value)left=mid+1;
    else right=mid;
  }
  const a = points[right-1], b = points[right];
  return a[to] + (value-a[from]) * (b[to]-a[to]) / (b[from]-a[from]);
}
