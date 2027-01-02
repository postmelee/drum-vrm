type Edge = Pick<DOMRect, 'top' | 'bottom' | 'right'>;

function smooth(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/** Rounded falloff from the ends of the actual lines, including wrapped copy. */
export function opacityAt(x: number, y: number, width: number, edges: Edge[]) {
  const feather = Math.max(134, Math.min(232, width * .155));
  let nearest = feather * feather;
  for (const edge of edges) {
    const dx = Math.max(0, x - edge.right);
    const dy = Math.max(0, edge.top - y, y - edge.bottom) * .8;
    nearest = Math.min(nearest, dx * dx + dy * dy);
  }
  const distance = Math.sqrt(nearest) / feather;
  return smooth((x / width - .11) / .46) * (.045 + .955 * smooth(distance));
}

export function updateLandingMask(orbit: HTMLElement, copy: HTMLElement) {
  const bounds = orbit.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const range = document.createRange();
  const edges: Edge[] = [];
  for (const element of copy.querySelectorAll('h1, p, .actions > *, .link-box, .demo-list button, .studio-list > *, .gallery-link, .choices')) {
    range.selectNodeContents(element);
    const lines = element.matches('h1, p') ? range.getClientRects() : element.getClientRects();
    for (const line of lines) {
      edges.push({ top: line.top - bounds.top, bottom: line.bottom - bounds.top, right: line.right - bounds.left });
    }
  }
  // A low-resolution alpha texture is enough for the soft edge. Rebuild on
  // layout changes only, independently of camera motion and animation frames.
  const mask = document.createElement('canvas');
  const w = mask.width = Math.min(384, Math.ceil(bounds.width / 5));
  const h = mask.height = Math.min(384, Math.ceil(bounds.height / 5));
  const context = mask.getContext('2d');
  if (!context) return;
  const pixels = context.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    const y = (j + .5) * bounds.height / h;
    for (let i = 0; i < w; i++) {
      const x = (i + .5) * bounds.width / w;
      pixels.data[(j * w + i) * 4 + 3] = 255 * opacityAt(x, y, bounds.width, edges);
    }
  }
  context.putImageData(pixels, 0, 0);
  orbit.style.setProperty('--copy-mask', 'url(' + mask.toDataURL() + ')');
}
