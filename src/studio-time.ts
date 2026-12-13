/** The studio owns the output clock. Instrument data stays in song seconds. */
export const PRE_ROLL = 0.5;
export const TAIL = 0.25;
export const FPS = 30;
export const SAMPLE_RATE = 48000;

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
  Math.min(Math.ceil((outputAtSong(300) + TAIL) * FPS), Math.ceil(wavEndSample / (SAMPLE_RATE / FPS))),
);
export const outputDuration = (source: { duration: number }) => outputFrameCount(source) / FPS;
