import { guards, space, turns } from './sleeve-poses.mjs';
// A recovered dancer may start a new swing into someone who has just
// stepped across. Keep moving within the open side until the lane clears.
export function rejoinDance(context, squeezed = false) {
  const { r, refine, frame, cues, assess, pick, trim } = context;
  const late = [];
  for (let i = 0; i < (refine ? 54 : 28); i++) {
    const dt = 0.489 + i / (refine ? 64 : 32);
    const f = frame(dt);
    // Near the next catch a neighbour's new reach can start while
    // this person is still recovering. Protect that approach as well.
    if (dt > 0.99) {
      f.obs = f.obs.filter(k => cues.withdrawals[k.id].some(a => f.t >= a.release - 0.32 && f.t <= a.release + 1));
      if (!f.obs.length) continue;
    }
    late.push(f);
  }
  const own = [0, 1];
  const check = () => assess(late, own);
  if (check() < 0.000003) return;
  for (const side of own) {
    const v = r.arms[side];
    if (assess(late, [side]) < 0.000002) continue;
    const read = () => v.resume,
      set = a => (v.resume = a);
    const options = [];
    // Test short changes of timing before changing the rebound shape.
    for (const end of [0.91, 1.07, 1.19, 1.29]) options.push([end, ...v.guard]);
    for (const angles of guards) options.push([1.22, ...angles]);
    pick(late, [side], options, read, set);
  }
  if (check() > 0.00001) {
    pick(
      late,
      own,
      turns,
      () => r.follow,
      v => (r.follow = v),
    );
    for (const side of own) {
      const v = r.arms[side];
      if (assess(late, [side]) < 0.000003) continue;
      pick(
        late,
        [side],
        guards.map(g => [1.22, ...g]),
        () => v.resume,
        a => (v.resume = a),
      );
      if (assess(late, [side]) > 0.00002) {
        pick(
          late,
          [side],
          [
            [7, 0],
            [-7, 0],
            [0, 9],
            [11, 7],
            [-11, 6],
            [13, -5],
            [-14, -5],
            [0, -11],
            [4, 14],
            [-4, 14],
            [16, 0],
            [-16, 0],
          ],
          () => v.shift,
          a => (v.shift = a),
        );
      }
      v.resume ??= [1.19, ...v.guard];
      trim(
        late,
        [side],
        () => v.resume,
        a => (v.resume = a),
        [0.1, 14, 7, 12, 9, 7, 13],
        [0.86, -29, -9, 39, 5, -12, -34],
        [1.32, 64, 32, 137, 53, 14, 26],
      );
    }
  }
  if (r.follow && check() > 0.000004)
    trim(
      late,
      own,
      () => r.follow,
      a => (r.follow = a),
      [10, 4, 5],
      squeezed ? [-26, -15, -12] : [-24, -10, -9],
      squeezed ? [26, 15, 12] : [24, 10, 9],
    );
  if (refine && check() > 0.00002) {
    for (const side of own) {
      const v = r.arms[side];
      if (assess(late, [side]) < 0.000005) continue;
      trim(
        late,
        [side],
        () => v.shift ?? [0, 0],
        a => (v.shift = a),
        [10, 8],
        [-17, -14],
        [17, 15],
      );
      pick(
        late,
        [side],
        guards.map(g => [1.23, ...g]),
        () => v.resume,
        a => (v.resume = a),
      );
      pick(
        late,
        own,
        turns,
        () => r.follow,
        v => (r.follow = v),
      );
    }
  }
  for (const [side, v] of r.arms.entries()) {
    if (!v.resume) continue;
    // Return to the beat as early as the neighbours allow.
    const saved = v.resume[0];
    const best = assess(late, [side]);
    for (const end of [0.83, 0.94, 1.03, 1.105, 1.16, saved]) {
      if (end >= saved) {
        v.resume[0] = saved;
        break;
      }
      v.resume[0] = end;
      if (assess(late, [side]) <= best + 0.000001) break;
    }
  }
  if (refine && !squeezed && check() > 0.00008) {
    // In a pinch look for room across the chest. Moving just the
    // humerus can send the cuff through the wearer's own shirt.
    pick(
      late,
      own,
      [
        [-23, -13, -11],
        [23, 13, -11],
        [-18, 13, 7],
        [18, -13, 7],
      ],
      () => r.follow,
      v => (r.follow = v),
    );
    return rejoinDance(context, true);
  }
}

// Where the shirt is still tight high on the arm, try a high fold
// in front of the chest or a rotation behind the ribs. Reject a new
// intersection with the opposite arm or with a neighbouring garment.
// Escape a pinch between two neighbours by changing the shoulder line
// and both elbows together. Twisting first with a low, wide elbow can
// strike the rear row even when the folded pose would clear.
export function foldPair({ frame, cues, assess, r, mode, pick, trim }) {
  const scan = [];
  for (let n = 0; n < 52; n++) {
    const f = frame(0.497 + n / 64);
    if (f.dt > 0.99) {
      f.obs = f.obs.filter(k => cues.withdrawals[k.id].some(a => f.t >= a.release - 0.32 && f.t <= a.release + 1));
      if (!f.obs.length) continue;
    }
    scan.push(f);
  }
  const which = [0, 1];
  const rank = () => assess(scan, which);
  if (rank() < 0.000006) return;

  const late = scan.filter(f => f.dt >= 0.65);
  if (assess(late, which) < 0.000007) return;
  const keep = rank();
  const original = structuredClone(r);
  const alternatives = [];
  for (const side of [0, 1]) {
    const sign = side ? 1 : -1;
    const high = [1.3, 63, -8, 118, 14, -4, -22],
      low = [1.29, 49, 11, 103, 17, -1, -30];
    for (const [tilt, bank, bend] of [
      [8, 15, -8],
      [0, 8, -7],
      [18, 13, -11],
      [13, -13, 7],
      [22, 6, -3],
      [-10, 12, 4],
      [18, 0, 4],
    ]) {
      for (const a of [
        [high, low],
        [high, high],
        [low, low],
        [[1.22, 63, 12, 101, 18, 1, -23], low],
      ]) {
        const v = [a[0], a[1]];
        if (side) v.reverse();
        const shifts = [
          [10, 15],
          [-17, -14],
        ];
        if (side) shifts.reverse();
        alternatives.push({ follow: [-sign * tilt, -sign * bank, bend], shifts, v });
      }
    }
  }
  mode.strict = true;
  const prior = rank();
  let best = prior,
    winner = structuredClone(original);
  scan.sort((a, b) => b.bad - a.bad);
  for (const c of alternatives) {
    r.follow = c.follow;
    for (const [s, v] of r.arms.entries()) {
      v.shift = c.shifts[s];
      v.resume = c.v[s];
    }
    const score = assess(scan, which, best);
    if (score < best) {
      best = score;
      winner = structuredClone(r);
      if (best < 0.000002) break;
    }
  }
  for (const k of ['arms', 'follow']) r[k] = winner[k];
  if (best > 0.000008) {
    for (const side of [0, 1]) {
      const v = r.arms[side];
      if (!v.resume || assess(scan, [side]) < 0.000005) continue;
      const shapes = space.map(g => [1.26, ...g]);
      pick(
        scan,
        [side],
        shapes,
        () => v.resume,
        x => (v.resume = x),
      );
      trim(
        scan,
        [side],
        () => v.resume,
        x => (v.resume = x),
        [0.085, 13, 7, 11, 7, 7, 13],
        [0.85, -46, -12, 39, 4, -13, -37],
        [1.32, 84, 41, 137, 55, 14, 30],
      );
      trim(
        scan,
        [side],
        () => v.shift ?? [0, 0],
        x => (v.shift = x),
        [9, 8],
        [-17, -14],
        [17, 15],
      );
      trim(
        scan,
        which,
        () => r.follow ?? [0, 0, 0],
        x => (r.follow = x),
        [11, 5, 6],
        [-26, -15, -12],
        [26, 15, 12],
      );
    }
  }
  mode.strict = false;
  if (rank() > keep + 0.00001) {
    r.arms = original.arms;
    r.follow = original.follow;
  }
}
