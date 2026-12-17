import type { SceneViewState } from './scene';

export function defaultCamera(wide: boolean): SceneViewState {
  return {
    view: 'stage', fov: 35, near: .05,
    position: wide ? [2.45, 1.98, 3.18] : [-1.35, 3.30, 3.91],
    target: wide ? [-.105, .66, .49] : [0, .76, .43],
  };
}

export const desktopCenterY = .53;

// The low tripod foot sits left of the controls. Reserve the full toolbar
// clearance for the shorter leg on the right and keep both feet in frame.
export function desktopFit(aspect: number, height: number) {
  const h = Math.max(300, height);
  const below = 1 - desktopCenterY;
  return Math.min(1, aspect / 1.44, (below - 36 / h) / .49, (below - 80 / h) / .43);
}
