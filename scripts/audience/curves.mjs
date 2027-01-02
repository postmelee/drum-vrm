// Key times are in beats. Cyclic Hermite tangents preserve the slope
// at the join, including unwrapped angles that complete a full turn.
export const wrap = (u, d) => u - d * Math.floor(u / d);
export function curve(keys, period, turns = {}) {
  if (
    keys[0][0] !== 0 ||
    keys.at(-1)[0] >= period ||
    keys.some((k, i) => k.length !== keys[0].length || (i && k[0] <= keys[i - 1][0]))
  )
    throw Error('Invalid cyclic keys');
  const count = keys.length;
  const at = i =>
    keys[wrap(i, count)].map((v, j) => v + Math.floor(i / count) * (j === 0 ? period : (turns[j - 1] ?? 0)));
  const slopes = keys.map(([t, ...vs], i) => {
    const a = at(i - 1),
      b = at(i + 1);
    return vs.map((v, k) => {
      const left = (v - a[k + 1]) / (t - a[0]),
        right = (b[k + 1] - v) / (b[0] - t);
      // A repeated stance anchor needs zero velocity on both sides.
      return left * right > 0 ? (2 * left * right) / (left + right) : 0;
    });
  });
  return u => {
    const laps = Math.floor(u / period),
      t = wrap(u, period);
    const i = keys.findLastIndex(k => t >= k[0]);
    const a = keys[i],
      b = at(i + 1),
      d = b[0] - a[0],
      x = (t - a[0]) / d;
    return a
      .slice(1)
      .map(
        (v, k) =>
          v +
          laps * (turns[k] ?? 0) +
          (b[k + 1] - v) * x * x * (3 - 2 * x) +
          d * x * (1 - x) * ((1 - x) * slopes[i][k] - x * slopes[(i + 1) % count][k]),
      );
  };
}
export const single = keys => curve(keys, 1);
export const pair = keys => curve(keys, 2);
export const sine = b => Math.sin(b * 2 * Math.PI);
export const mirror = (keys, s) => keys.map((v, i) => (i === 0 || i >= 4 ? s * v : v));
