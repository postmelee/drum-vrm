import { toOutput, toVideo, type VideoSync } from './youtube-preview';
import { outputAtSong, TAIL } from './studio-time';

export interface Recording {
  videoId: string;
  buffer: AudioBuffer;
  delay: number;
}

export interface RecordingTrack { recording: Recording; sync: VideoSync }

export interface SynthScore {
  hits: readonly {time:number}[];
  controls?: readonly {timeUs:number}[];
}

// Keep attacks, controls, the last explicit anchor and the release untouched.
// Adjust only the empty score clock, never the speed of the recording.
function closingRest(score:SynthScore, sync:VideoSync, duration:number, end:number) {
  const lastHit=score.hits.at(-1);
  if (!lastHit) return;
  const lastControl=score.controls?.reduce((last,c)=>Math.max(last,c.timeUs/1e6),0) ?? 0;
  const from=outputAtSong(Math.max(lastHit.time,lastControl,sync.points?.at(-1)?.midi ?? 0))+TAIL;
  const at=toVideo(from,sync);
  if (from>=duration || at<=0 || end<=at) return;
  const rate=(duration-from)/(end-at);
  const extra=end-toVideo(duration,sync);
  // A matching local file can include the actual ending after the last
  // written hit. Advance only the remaining empty score time while it plays.
  // Keep the shorter cutoff for videos, manual offsets and unrelated outros.
  const localEnding=sync.videoId==='' && !!sync.points?.length &&
    Math.abs(sync.points.at(-1)!.midi-lastHit.time)<1 && duration-from>=.1 && extra<=15;
  // For a short recording allow a faster rest only for small gaps.
  if (extra>0 ? !localEnding && (extra>1 || rate<1/3) : rate>2 && (rate>3 || extra < -2)) return;
  return {from,at,rate};
}

export function recordingSchedule(track: RecordingTrack, duration: number, output: number, score?:SynthScore) {
  const { recording, sync } = track;
  const end = recording.buffer.duration - recording.delay;
  const boundary = toOutput(end, sync, duration);
  const rest = score && closingRest(score,sync,duration,end);
  const join = rest ? duration : boundary;
  if (output >= join) return;
  const start = rest && output>=rest.from ? rest.at+(output-rest.from)/rest.rate
    : output <= 0 ? 0 : toVideo(output, sync);
  const length = (rest ? end : Math.min(end, toVideo(duration, sync))) - start;
  if (length <= 0) return;
  // If the recording really ends mid-performance, fade in at native speed
  // after the preceding attack. Reach full gain before the first missing hit.
  let overlap=0;
  if (score && join<duration) {
    let safeStart=0;
    for (let i=score.hits.length-1;i>=0;i--) {
      const time=outputAtSong(score.hits[i].time);
      if (time<join) { safeStart=time+.01; break; }
    }
    overlap=Math.max(0,Math.min(.06,length,join-Math.max(output,safeStart)));
  }
  return {
    start: start + recording.delay, length, join, overlap,
    position: (elapsed: number) => elapsed >= length ? Math.min(duration, join + elapsed - length)
      : rest && start+elapsed>=rest.at ? rest.from+(start+elapsed-rest.at)*rest.rate
      : toOutput(start + elapsed, sync, duration),
  };
}
