import { mapSyncTime, type SyncPoints } from './two-point-sync';
import { outputAtSong, songAtOutput, TAIL } from './studio-time';

export interface VideoSync {
  videoId: string;
  offsetSeconds: number;
  tempoPercent: number;
  points?: SyncPoints;
}

interface ClosingRest { from:number; at:number; rate:number }

// Offset is the time in the recording that corresponds to MIDI tick zero.
// Changing tempo scales the animation only. Leave source events and audio intact.
export const toOutput = (seconds: number, sync: VideoSync, duration: number, rest?:ClosingRest) =>
  rest && seconds>=rest.at ? Math.min(duration,rest.from+(seconds-rest.at)*rest.rate) :
  Math.min(duration, Math.max(0, outputAtSong(sync.points && sync.points.length > 2
    ? mapSyncTime(seconds,sync.points,'video') : (seconds - sync.offsetSeconds) * sync.tempoPercent / 100)));
export const toVideo = (output: number, sync: VideoSync, rest?:ClosingRest) =>
  rest && output>=rest.from ? rest.at+(output-rest.from)/rest.rate :
  Math.max(0, sync.points && sync.points.length > 2
    ? mapSyncTime(songAtOutput(output),sync.points,'midi') : sync.offsetSeconds + songAtOutput(output) * 100 / sync.tempoPercent);

export interface SynthScore {
  hits: readonly {time:number}[];
  controls?: readonly {timeUs:number}[];
}

export function scoreEnding(score:SynthScore) {
  const lastHit=score.hits.at(-1);
  if (!lastHit) return;
  const lastControl=score.controls?.reduce((last,c)=>Math.max(last,c.timeUs/1e6),0) ?? 0;
  return {hit:lastHit.time,control:lastControl};
}

// Extend only the empty score clock. Attacks, controls, the final anchor
// and the release stay at the original times. Playback speed never changes.
export function closingRest(score:ReturnType<typeof scoreEnding>, sync:VideoSync, duration:number,
  end:number, source:'recording'|'player'): ClosingRest | undefined {
  if (!score || !Number.isFinite(end)) return;
  const from=outputAtSong(Math.max(score.hit,score.control,sync.points?.at(-1)?.midi ?? 0))+TAIL;
  const at=toVideo(from,sync);
  if (from>=duration || at<=0 || end<=at) return;
  const rate=(duration-from)/(end-at);
  const extra=end-toVideo(duration,sync);
  const anchor=sync.points?.at(-1);
  const aligned=anchor && Math.abs(anchor.midi-score.hit)<1 && duration-from>=.1 && extra<=15
    && (sync.videoId==='' || (sync.points?.length ?? 0)>2);
  if (source==='player') {
    // Short videos keep their existing handoff to the remaining drums.
    if (!aligned || extra<=0) return;
  } else if (extra>0 ? !aligned && (extra>1 || rate<1/3) : rate>2 && (rate>3 || extra < -2)) return;
  return {from,at,rate};
}
