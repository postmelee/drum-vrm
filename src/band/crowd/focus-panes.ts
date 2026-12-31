// Logical canvas pixels, measured from the top left. Use the same
// rectangles for drawing and picking, including an odd last pixel.
export function focusPanes(width: number, height: number, compare: boolean) {
  const w = Math.max(1, width),
    h = Math.max(1, height);
  const pane = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
  const across = w >= h;
  const half = Math.floor((across ? w : h) / 2);
  if (!compare || !half) return { layout: 'single', panes: [pane(0, 0, w, h)] };
  return across
    ? { layout: 'across', panes: [pane(0, 0, half, h), pane(half, 0, w - half, h)] }
    : { layout: 'down', panes: [pane(0, 0, w, half), pane(0, half, w, h - half)] };
}

export function focusPoint(view: ReturnType<typeof focusPanes>, x: number, y: number) {
  const index = view.panes.findIndex(
    p => x >= p.left && x < p.left + p.width && y >= p.top && y < p.top + p.height,
  );
  if (index < 0) return;
  const p = view.panes[index];
  return { index, x: (2 * (x - p.left)) / p.width - 1, y: 1 - (2 * (y - p.top)) / p.height };
}
