import { Box3, MathUtils, Vector3 } from 'three';

// Use the same floor centre in the preview and in the side lens plan.
export function follow(id, t, path, centre) {
  const p = new Vector3();
  for (const [dt, w] of [
    [-0.12, 0.2],
    [0, 0.6],
    [0.12, 0.2],
  ]) {
    const m = path(id, t + dt);
    p.x += w * (m.x - centre.x);
    p.z += w * (m.z - centre.z);
  }
  return p;
}

// A person can still be retreating while the catcher lifts a hand. Sample
// both rigs with the default camera before the shot, including that exit.
// Project depth along the sightline, so a hand reaching towards the lens
// gets more room. An orbit or zoom remains under the viewer's control.
export function planSideFrame(event, pair, path, centre, direction, fov) {
  const right = new Vector3(0, 1, 0).cross(direction).normalize();
  const top = direction.clone().cross(right);
  const tangent = Math.tan(MathUtils.degToRad(fov / 2));
  const count = Math.max(1, Math.ceil((event.hi - event.lo) * 30));
  const samples = [];
  for (let i = 0; i <= count; i++) {
    const t = MathUtils.lerp(event.lo, event.hi, i / count);
    const bounds = new Box3().setFromPoints(pair.map(a => follow(a.id, t, path, centre)));
    const target = bounds.getCenter(new Vector3()).setY(0.93);
    const points = [];
    for (const a of pair) {
      a.pose(t, true);
      for (const [name, bone] of Object.entries(a.bones)) {
        const head = name === 'Head';
        if (!head && !/(UpperArm|LowerArm|Hand|Tips|Grip|Thumb|Foot|Toes)$/.test(name)) continue;
        const d = new Vector3().setFromMatrixPosition(bone.matrixWorld).sub(target);
        const margin = head ? 0.235 : 0.135;
        points.push([Math.abs(d.dot(right)) + margin, Math.abs(d.dot(top)) + margin, tangent * d.dot(direction)]);
      }
    }
    samples.push({ points, width: 1.31 + bounds.getSize(new Vector3()).length() });
  }
  let aspect, curve;
  // Pad the largest upcoming silhouette on both sides, then average the
  // padded samples. That lookahead keeps a short gesture from pumping the
  // camera. Each contributing window contains the frame to be displayed.
  function fit(w) {
    const spans = samples.map(({ points, width }) => {
      let span = Math.max(2.22, width / w);
      for (const [x, y, z] of points) span = Math.max(span, 2 * (Math.max(x / w, y) + z));
      return span;
    });
    const window = 9;
    const padded = spans.map((_, i) => Math.max(...spans.slice(Math.max(0, i - window - 1), i + window + 2)));
    return padded.map((_, i) => {
      let value = 0;
      for (let k = -window; k <= window; k++)
        value += padded[MathUtils.clamp(i + k, 0, count)] * (window + 1 - Math.abs(k));
      return value / (window + 1) ** 2;
    });
  }
  return (t, w) => {
    if (aspect !== w) {
      curve = fit(w);
      aspect = w;
    }
    const f = MathUtils.clamp(((t - event.lo) * count) / (event.hi - event.lo), 0, count);
    const i = Math.min(count - 1, Math.floor(f));
    return MathUtils.lerp(curve[i], curve[i + 1], f - i);
  };
}
