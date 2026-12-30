import { PerspectiveCamera, Vector3 } from 'three';

// A continuous arc around the moving floor target. The camera stays on
// the audience side of the room. Positive Y is up, distances are metres.
export function visitView(camera, target, turn, zoom) {
  const [x, y, z] = target;
  camera.position.set(x + Math.sin(turn) * 4.72, y + 5.85, z + Math.cos(turn) * 4.72);
  camera.lookAt(x, y, z);
  camera.fov = 47;
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// Search the entire overlap interval, not just the selected collision.
// Penalise clipped marks and favour the default angle when it is clear.
// The result contains a single heading and fixed zoom for the whole visit.
export function visitArc(track, heads, partner, lead, fps, direction) {
  const camera = new PerspectiveCamera(47, 960 / 776, 0.025, 60);
  const a = new Vector3(),
    b = new Vector3();
  const n = track.length;
  const angles = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];
  let best;
  for (const delta of angles) {
    const turn = Array.from({ length: n }, (_, k) => direction * (0.33 - (0.27 * k) / n) + delta * 0.22);
    let extent = 0,
      gap = Infinity;
    for (let f = 0; f < n; f++) {
      visitView(camera, track[f], turn[f], 1);
      a.fromArray(heads[f]).project(camera);
      extent = Math.max(extent, Math.abs(a.x), Math.abs(a.y));
      if (Math.abs(f - lead) >= 1.2 * fps) continue;
      b.fromArray(partner[f]).project(camera);
      gap = Math.min(gap, Math.hypot(479 * (a.x - b.x), 388 * (a.y - b.y)));
      extent = Math.max(extent, Math.abs(b.x), Math.abs(b.y));
    }
    const zoom = Math.min(1, 0.88 / extent);
    const margin = zoom * gap;
    const score = Math.min(48, margin) + 10 * zoom - 0.3 * Math.abs(delta);
    if (!best || score > best.score) best = { score, turn, zoom, margin };
    if (!delta && margin >= 48 && zoom === 1) break;
  }
  return best;
}
