import type { CameraTrack } from './camera-track';
import type { SceneViewState } from './scene';

interface CameraState {
  track: CameraTrack;
  // A directed view is reconstructed at the current playhead on restore.
  inspection?: SceneViewState;
}

const historyLimit = 50;

// Project validation can reorder object fields. Compare shot values so a
// deterministic regeneration after reopening doesn't consume an undo step.
function sameTrack(a: CameraTrack, b: CameraTrack) {
  return a.enabled === b.enabled && a.style === b.style && a.strength === b.strength
    && a.shots.length === b.shots.length && a.shots.every((shot,i) => {
      const other = b.shots[i];
      return shot.start === other.start && shot.lens === other.lens && shot.motion === other.motion
        && (shot.offset ?? 0) === (other.offset ?? 0)
        && shot.manual === other.manual && shot.locked === other.locked
        && shot.focus?.piece === other.focus?.piece && shot.focus?.at === other.focus?.at
        && shot.focus?.angle === other.focus?.angle
        && shot.focus?.duration === other.focus?.duration && shot.focus?.blur === other.focus?.blur
        && JSON.stringify(shot.from) === JSON.stringify(other.from)
        && JSON.stringify(shot.to) === JSON.stringify(other.to);
    });
}

/** The editor mutates shots in place. Keep history independent of those objects. */
export class CameraHistory {
  private past: CameraState[] = [];
  private future: CameraState[] = [];

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  clear() {
    this.past.length = this.future.length = 0;
  }

  edit(current: CameraState, change: () => void) {
    const before = structuredClone(current);
    change();
    if (sameTrack(before.track, current.track)) return;
    this.past.push(before);
    if (this.past.length > historyLimit) this.past.shift();
    this.future.length = 0;
  }

  restore(current: CameraState, direction: 'undo' | 'redo') {
    const [source, destination] = direction === 'undo'
      ? [this.past, this.future] : [this.future, this.past];
    const restored = source.pop();
    if (restored) destination.push(structuredClone(current));
    return restored;
  }
}
