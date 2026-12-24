import { fitVideo, MAX_SYNC_POINTS, type SyncPoints } from '../src/two-point-sync.ts';

export const hex = (value:unknown): value is string => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
export const record = (value:unknown): value is Record<string,unknown> =>
  typeof value==='object' && value!==null && !Array.isArray(value);

export function validPoints(points:unknown): points is SyncPoints {
  return Array.isArray(points) && points.length>=2 && points.length<=MAX_SYNC_POINTS &&
    points.every(p=>record(p) && Object.keys(p).length===2 && 'midi' in p && 'video' in p) &&
    typeof fitVideo(points as SyncPoints)!=='string';
}
