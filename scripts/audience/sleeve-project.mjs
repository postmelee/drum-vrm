// A receiving elbow and its neighbour can use different clocks and
// different numbers of knots. Project onto the local clearance planes
// in one space of relative knot changes. Each joint column only touches
// the non-zero basis functions of that arm at that sample.
function linearize(samples, measure, current, epsilon) {
  const planes = [];
  for (const row of samples) {
    if (row.gaps.every((x, k) => x > row.goal[k] + 0.006)) continue;
    const gradients = row.gaps.map(() => []);
    for (const { actor, channel, scale, stencil } of row.columns) {
      const probe = sign => measure(row, current, { actor, channel, size: sign * scale * epsilon });
      const positive = probe(1);
      const negative = probe(-1);
      for (let k = 0; k < positive.length; k++) {
        if (row.gaps[k] > row.goal[k] + 0.006) continue;
        const slope = (positive[k] - negative[k]) / (epsilon * 2);
        if (Math.abs(slope) < 1e-7) continue;
        for (const [index, weight] of stencil) gradients[k].push([index, weight * slope]);
      }
    }
    for (const [k, normal] of gradients.entries()) {
      const size = normal.reduce((s, x) => s + x[1] * x[1], 0);
      if (size > 1e-10) planes.push({ normal, size, bias: row.goal[k] + 0.00065 - row.gaps[k] });
    }
  }
  return planes;
}

function displacement(planes, current, bounds) {
  const step = new Float64Array(current.length);
  // Alternate the traversal order and relax the step near convergence.
  for (let sweep = 0; sweep < 36; sweep++) {
    if (sweep % 2) planes.reverse();
    for (const { normal, size, bias } of planes) {
      let deficit = bias;
      for (const [index, slope] of normal) deficit -= step[index] * slope;
      if (deficit <= 0) continue;
      const factor = (deficit * (sweep < 20 ? 0.87 : sweep < 31 ? 0.53 : 0.22)) / size;
      for (const [index, slope] of normal) {
        const [lo, hi] = bounds[index];
        step[index] = Math.max(
          -0.37,
          lo - current[index],
          Math.min(0.37, hi - current[index], step[index] + slope * factor),
        );
      }
    }
  }
  return step;
}

// Always score the posed garments again. The linear estimate may fail
// when the nearest patch changes from a sleeve to the side of a shirt.
export function separate(samples, measure, bounds, targets) {
  function score(candidate, first = false) {
    let peak = 0,
      sum = 0;
    for (const row of samples) {
      const gaps = (row.gaps = measure(row, candidate));
      if (first) row.goal = targets(row.t, gaps, row);
      for (let k = 0; k < gaps.length; k++) {
        const miss = Math.max(0, row.goal[k] - gaps[k]);
        sum += miss * miss;
        peak = Math.max(peak, miss);
      }
    }
    return sum + 5 * peak * peak;
  }
  let current = new Float64Array(bounds.length);
  const start = score(current, true);
  let best = start;
  for (let turn = 0; turn < 14 && best > 1e-6; turn++) {
    const planes = linearize(samples, measure, current, turn < 4 ? 0.018 : 0.009);
    const step = displacement(planes, current, bounds);
    const before = best;
    let pick;
    for (const alpha of [1, 0.67, 0.42, 0.22, 0.11, 0.05]) {
      const candidate = current.map((x, j) => x + alpha * step[j]);
      const cost = score(candidate);
      if (cost < best) {
        best = cost;
        pick = candidate;
        if (cost < before * 0.42) break;
      }
    }
    if (!pick) break;
    current = pick;
    if (best > 0.9998 * before) break;
    score(current);
  }
  return { current, start, best };
}
