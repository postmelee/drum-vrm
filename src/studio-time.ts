/** The studio owns the output clock. Instrument data stays in song seconds. */
// Mirrors MAX_DURATION in the Rust MIDI planner. WAV input uses the same duration limit.
export const MAX_MIDI_SECONDS = 420;
export const PRE_ROLL = 0.5;
export const TAIL = 0.25;
export const FPS = 30;
export const SAMPLE_RATE = 48000;
// The export labels a choked strike but has no separate release timestamp.
export const CYMBAL_CHOKE_SECONDS = 0.12;
export const isCymbalChoke = (articulation?: string) =>
  articulation === 'rideChoke' || articulation === 'crashChoke'
  || articulation === 'splashChoke' || articulation === 'chinaChoke';

export const clockText = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60).toString().padStart(2,'0')}:${Math.floor(Math.max(0,seconds) % 60).toString().padStart(2,'0')}`;

export const songAtOutput = (seconds: number) => seconds - PRE_ROLL;
export const outputAtSong = (seconds: number) => seconds + PRE_ROLL;

/** The timestamps come from the frame index, never accumulated render time. */
export function frameTiming(frame: number) {
  const timestamp = frame / FPS;
  return { timestamp, songTime: songAtOutput(timestamp), duration: 1 / FPS };
}

// An overlapping WAV may outlast the MIDI. Keep the sample endpoint exact.
export const outputFrameCount = (source: { duration: number }, wavEndSample = 0) => Math.max(
  Math.ceil((outputAtSong(source.duration) + TAIL) * FPS),
  Math.min(Math.ceil((outputAtSong(MAX_MIDI_SECONDS) + TAIL) * FPS), Math.ceil(wavEndSample / (SAMPLE_RATE / FPS))),
);
export const outputDuration = (source: { duration: number }) => outputFrameCount(source) / FPS;
