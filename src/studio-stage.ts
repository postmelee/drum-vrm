/** Tracks bind a prepared evaluator to its own display adapter. The stage
 * neither interprets instrument data nor prepares anything while seeking. */
export type StageTrack = (songTime: number) => void;

export function bindTrack<State>(
  evaluate: (songTime: number) => State | undefined,
  apply: (state: State, songTime: number) => void,
): StageTrack {
  return songTime => {
    const state = evaluate(songTime);
    if (state !== undefined) apply(state, songTime);
  };
}

export class StudioStage {
  constructor(private readonly tracks: readonly StageTrack[], readonly draw: (reuseDepth?: boolean) => void) {}

  // A paused inspector can read the new pose or orbit before the next draw.
  applyAt(songTime: number) {
    for (const track of this.tracks) track(songTime);
  }

  readonly renderAt = (songTime: number, reuseDepth = false) => {
    this.applyAt(songTime);
    this.draw(reuseDepth);
  };
}
