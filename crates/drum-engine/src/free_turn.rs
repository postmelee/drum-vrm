//! A routed hand can switch bend planes or change shaft heading abruptly
//! while the bead is still travelling in one direction between contacts.
use super::{add, distance, dot, mul, sub, Bridge, Guide, HandSolution, Motion, Vec3, HZ};

const RATE: f64 = 120.;
const STEP: usize = 8; // 960 Hz checks, 120 Hz screen.
const RADIUS: usize = 8 * STEP;
const PAD: usize = 4 * STEP;
const CENTER: usize = RADIUS + PAD;
const MAX_CHECKS: usize = 32;

fn change(a: Vec3, b: Vec3, c: Vec3) -> f64 {
    distance(add(a, c), mul(b, 2.))
}

// Rank the joint motion left over after accounting for the tip. A
// reversing stick or a joint following it round a corner is expected.
fn excess([a, b, c]: [HandSolution; 3]) -> Option<(f64, bool)> {
    if dot(sub(b.tip, a.tip), sub(c.tip, b.tip)) < 0. {
        return None;
    }
    let tip = change(a.tip, b.tip, c.tip);
    let wrist = change(a.end, b.end, c.end);
    let elbow = change(a.middle, b.middle, c.middle);
    let score = elbow.max(wrist) - 2. * tip;
    (score > 0.016).then_some((score, wrist > 0.014 + tip))
}

impl Motion {
    fn free_turns(&self, l: usize) -> Vec<(f64, f64, bool)> {
        let mut candidates = vec![];
        let Some(profile) = &self.profile else {
            return candidates;
        };
        for pair in self.limbs[l].windows(2) {
            let [a, b] = [pair[0], pair[1]].map(|i| &self.plan.hits[i]);
            if b.time - a.time < 0.180
                || (a.instrument == super::Instrument::Snare
                    && a.piece_id == b.piece_id
                    && b.time - a.time < 0.240)
            {
                continue;
            }
            let first = ((a.time + 0.025) * RATE).ceil() as i32;
            let last = ((b.time - 0.025) * RATE).floor() as i32;
            let mut previous = [None; 2];
            for i in first..=last {
                let t = f64::from(i) / RATE;
                let p = profile.turned(crate::body_motion::at(&self.body_turns, t));
                let current = self.scan_hands(t, &p, [l == 0, l == 1])[l];
                if let [Some(x), Some(y), Some(z)] = [previous[0], previous[1], current] {
                    if let Some((score, pivot)) = excess([x, y, z]) {
                        candidates.push((score, f64::from(i - 1) / RATE, pivot));
                    }
                }
                previous = [previous[1], current];
            }
        }
        candidates
    }

    fn free_bridge(&self, l: usize, time: f64, pivot: bool) -> Option<Bridge> {
        let samples = (0..=2 * CENTER)
            .map(|i| self.arm_sample(time + (i as f64 - CENTER as f64) / HZ))
            .collect::<Option<Vec<_>>>()?;
        let old: Vec<_> = samples.iter().map(|s| s.hands[l]).collect();
        // At the back of the reach envelope, cutting straight across
        // the chord can tuck the elbow behind the shoulder. Also try
        // an outward, raised grip with the elbow swivelled forward.
        let p = &samples[CENTER].profile;
        let [right, forward] = crate::clearance::body_axes(p);
        let side = if l == 0 { -1. } else { 1. };
        let [upper, lower] = p.lengths[l];
        let tucked = pivot && dot(sub(old[CENTER].end, p.roots[l]), forward) < 0.25 * lower;
        let lift = add(mul(right, side * upper / 12.), [0., upper / 30., 0.]);
        let baseline = super::effort(&old);
        let mut score = baseline * 0.85;
        let mut best = None;
        for radius in [RADIUS, 6 * STEP, 4 * STEP, 3 * STEP, 2 * STEP] {
            let (a, b) = (CENTER - radius, CENTER + radius);
            let (start, end) = (samples[a].time, samples[b].time);
            let ids = &self.limbs[l];
            let i = ids.partition_point(|&id| self.plan.hits[id].time < start - 0.016);
            if ids
                .get(i)
                .is_some_and(|&id| self.plan.hits[id].time < end + 0.016)
                || self.arm_bridges[l]
                    .iter()
                    .any(|g| g.start < end && g.end > start)
                || (l == 1 && self.overlaps_recovery(start, end))
                || self.count_in.is_active(start)
            {
                continue;
            }
            let first = self.plan.hits.partition_point(|h| h.time <= start);
            let contacts = self.plan.hits[first..]
                .iter()
                .take_while(|h| h.time < end)
                .filter(|h| h.limb.is_some_and(|side| side < 2))
                .map(|h| self.arm_sample(h.time))
                .collect::<Option<Vec<_>>>()?;
            let straight = [1., 0.75, 0.50, 0.25].map(|w| (w, [0.; 3], 0.));
            let raised = tucked.then_some((1., lift, side * 0.35));
            'trial: for (weight, offset, swivel) in straight.into_iter().chain(raised) {
                let bridge = Bridge {
                    start,
                    end,
                    poles: [old[a].middle, old[b].middle],
                    guide: Guide::Arc {
                        pivot: pivot.then(|| [a, b].map(|i| add(old[i].end, offset))),
                        swivel,
                        weight,
                    },
                };
                let mut path = old.clone();
                for i in a + 1..b {
                    let s = &samples[i];
                    let Some(h) = bridge.at(l, s.time, &s.profile, old[i]) else {
                        continue 'trial;
                    };
                    path[i] = h;
                }
                let cost = super::effort(&path);
                if cost < score
                    && quiet_joins(&old, &path)
                    && (a + 1..b).all(|i| self.accepts_arm(&samples[i], l, path[i]))
                    && contacts.iter().all(|s| {
                        bridge
                            .at(l, s.time, &s.profile, s.hands[l])
                            .is_some_and(|h| self.accepts_arm(s, l, h))
                    })
                {
                    best = Some(bridge);
                    score = cost;
                }
            }
        }
        best
    }

    pub(super) fn ease_free_turns(&mut self) {
        let mut candidates: Vec<_> = (0..2)
            .flat_map(|l| {
                self.free_turns(l)
                    .into_iter()
                    .map(move |(score, t, pivot)| (score, l, t, pivot))
            })
            .collect();
        candidates.sort_by(|a, b| b.0.total_cmp(&a.0));
        // A string of large elbow switches can otherwise crowd out
        // smaller, independently visible wrist turns.
        let mut used = [0; 2];
        for (_, l, time, pivot) in candidates {
            let slot = &mut used[usize::from(pivot)];
            if *slot >= MAX_CHECKS {
                continue;
            }
            *slot += 1;
            if let Some(guide) = self.free_bridge(l, time, pivot) {
                self.arm_bridges[l].push(guide);
                self.arm_bridges[l].sort_by(|a, b| a.start.total_cmp(&b.start));
            }
        }
    }
}

// A lower aggregate effort can hide an amplified reversal at either
// join. Compare the two joints separately including samples outside.
fn quiet_joins(old: &[HandSolution], path: &[HandSolution]) -> bool {
    let turns = |w: &[HandSolution]| {
        let [a, b, c] = [0, STEP, 2 * STEP].map(|i| w[i]);
        [
            change(a.middle, b.middle, c.middle),
            change(a.end, b.end, c.end),
        ]
    };
    old.windows(2 * STEP + 1)
        .zip(path.windows(2 * STEP + 1))
        .all(|(x, y)| {
            turns(x)
                .into_iter()
                .zip(turns(y))
                .all(|(a, b)| b <= a.max(0.016) + 1e-8)
        })
}

impl Motion {
    pub(in crate::motion) fn holds_grip(&self, limb: usize, time: f64) -> bool {
        let track = &self.arm_bridges[limb];
        let i = track.partition_point(|g| g.end <= time);
        track
            .get(i)
            .is_some_and(|g| g.start < time && matches!(g.guide, Guide::HoldGrip))
    }

    // Brief gaps in the limits on a free roll can trigger a full turn
    // and return on a resting stick. Test the original grip through
    // each pulse, preserving the two zero-roll endpoints.
    pub(super) fn quiet_rolls(&mut self) {
        for l in 0..2 {
            let mut previous = None;
            let mut checks = 0;
            for i in 0..self.forearm_roll.len() {
                let (end, weights, _) = self.forearm_roll[i];
                if weights[l] > 0. {
                    continue;
                }
                let Some(j) = previous.replace(i) else {
                    continue;
                };
                let start = self.forearm_roll[j].0;
                if i == j + 1 || end - start > 0.100 {
                    continue;
                }
                let lane = &self.limbs[l];
                let next = lane.partition_point(|&id| self.plan.hits[id].time < start - 0.150);
                if lane
                    .get(next)
                    .is_some_and(|&id| self.plan.hits[id].time <= end + 0.150)
                {
                    continue;
                }
                if checks >= MAX_CHECKS {
                    break;
                }
                checks += 1;
                let span = ((end - start) * HZ).ceil() as i32;
                let first = self.plan.hits.partition_point(|h| h.time <= start);
                let contacts = self.plan.hits[first..]
                    .iter()
                    .take_while(|h| h.time < end)
                    .filter(|h| h.limb.is_some_and(|k| k < 2))
                    .map(|h| h.time);
                let Some(grid) = (-8..=span + 8)
                    .map(|i| start + i as f64 / HZ)
                    .chain(contacts)
                    .map(|t| {
                        if self.count_in.is_active(t) {
                            None
                        } else {
                            self.arm_sample(t)
                        }
                    })
                    .collect::<Option<Vec<_>>>()
                else {
                    continue;
                };
                let n = span as usize + 17;
                let old: Vec<_> = grid[..n].iter().map(|s| s.hands[l]).collect();
                self.arm_bridges[l].push(Bridge {
                    start,
                    end,
                    poles: [[0.; 3]; 2],
                    guide: Guide::HoldGrip,
                });
                let mut new = vec![];
                let accepted = grid.iter().all(|s| {
                    let Some(sample) = self.arm_sample(s.time) else {
                        return false;
                    };
                    let h = sample.hands[l];
                    new.push(h);
                    distance(h.tip, s.hands[l].tip) < 1e-8 && self.accepts_arm(s, l, h)
                });
                if !accepted || super::effort(&new[..n]) >= 0.85 * super::effort(&old) {
                    self.arm_bridges[l].pop();
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::{crossed_swing, two_strokes};

    #[test]
    fn distinguish_a_stick_rebound_from_a_joint_reversal_during_travel() {
        let base = crossed_swing(0.).arm_sample(-0.165).unwrap().hands[0];
        let mut spike = base;
        spike.middle[0] += 0.024;
        assert!(!excess([base, spike, base]).unwrap().1);
        spike.end[0] += 0.02;
        assert!(excess([base, spike, base]).unwrap().1);
        spike.tip[1] += 0.004;
        assert!(excess([base, spike, base]).is_none());
        let mut through = base;
        through.tip[1] += 0.04;
        assert!(excess([base, spike, through]).is_none());
    }

    #[test]
    fn reject_a_worse_join_even_when_the_large_peak_is_gone() {
        let base = crossed_swing(0.).arm_sample(-0.165).unwrap().hands[1];
        let mut old = vec![base; 8 * STEP + 1];
        let mut new = old.clone();
        old[4 * STEP].middle[0] += 0.030;
        assert!(quiet_joins(&old, &new));
        new[STEP].middle[0] += 0.011;
        assert!(!quiet_joins(&old, &new));
    }

    #[test]
    fn a_grip_hold_is_local_to_one_hand_and_does_not_change_the_cached_roll() {
        let mut motion = two_strokes();
        motion.forearm_roll = vec![
            (0.20, [0., 0.1], 0.),
            (0.25, [0.2, 0.1], 0.3),
            (0.30, [0., 0.1], 0.),
            (0.35, [0.2, 0.1], 0.),
        ];
        let before = motion.forearm_roll.clone();
        motion.arm_bridges[0].push(Bridge {
            start: 0.20,
            end: 0.30,
            poles: [[0.; 3]; 2],
            guide: Guide::HoldGrip,
        });
        assert_eq!(motion.forearm_controls(0.25, 0), (0., 0.3));
        assert_eq!(motion.forearm_controls(0.25, 1), (0.1, 0.3));
        assert_eq!(motion.forearm_controls(0.35, 0), (0.2, 0.));
        assert!(!motion.holds_grip(0, 0.20));
        assert!(!motion.holds_grip(0, 0.30));
        assert_eq!(motion.forearm_controls(0.25, 0), (0., 0.3));
        assert_eq!(motion.forearm_roll, before);
    }
}
