import { closingRest, scoreEnding, toOutput, toVideo, type SynthScore, type VideoSync } from './media-clock';
import { outputAtSong } from './studio-time';

export type { SynthScore } from './media-clock';

export interface Recording {
  videoId: string;
  buffer: AudioBuffer;
  delay: number;
}

export interface RecordingTrack { recording: Recording; sync: VideoSync }

export function recordingSchedule(track: RecordingTrack, duration: number, output: number, score?:SynthScore) {
  const { recording, sync } = track;
  const end = recording.buffer.duration - recording.delay;
  const boundary = toOutput(end, sync, duration);
  const rest = score && closingRest(scoreEnding(score),sync,duration,end,'recording');
  const join = rest ? duration : boundary;
  if (output >= join) return;
  const start = output <= 0 ? 0 : toVideo(output,sync,rest);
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
      : toOutput(start+elapsed,sync,duration,rest),
  };
}
