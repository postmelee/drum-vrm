//! Coordinate both arms through a hat release or a snare roll. Inspect the
//! routed pose (including rebound and clearance) before choosing any change.
use super::{
    add,
    clearance_arc::{packed, Sample},
    distance, dot, forearm_roll, lerp, mul, smooth, sub, two_bone_lengths, Motion,
};
use crate::{
    model::{Instrument, Vec3},
    rig::{HandSolution, RigProfile},
};

const HZ: f64 = 960.;
const MAX_PHRASES: usize = 16;

#[derive(Clone, Copy, Debug)]
pub(super) struct HatRelease {
    start: f64,
    end: f64,
    left: f64,
    takes_hat: bool,
}

#[derive(Clone, Copy, PartialEq)]
enum Focus {
    Elbow,
    Hat,
    Recovery,
    RollContact,
    RollTravel,
}

// The crossing arm can encounter several different constraints in less
// than one bridge width. Keep an elbow guide for the whole gesture. At
// playback the wrist still comes from the original solved hand.
pub(super) struct Recovery {
    start: f64,
    end: f64,
    poles: Vec<(f64, Vec3)>,
}

impl Recovery {
    fn project(p: &RigProfile, hand: HandSolution, pole: Vec3) -> Option<HandSolution> {
        let root = p.roots[1];
        let (middle, wrist) = two_bone_lengths(root, hand.end, sub(pole, root), p.lengths[1]);
        (distance(wrist, hand.end) < 1e-7).then_some(HandSolution { middle, ..hand })
    }

    fn at(&self, time: f64, p: &RigProfile, hand: HandSolution) -> Option<HandSolution> {
        if time <= self.start || time >= self.end {
            return Some(hand);
        }
        let i = self.poles.partition_point(|(t, _)| *t < time);
        let (a, left) = self.poles[i - 1];
        let (b, right) = self.poles[i];
        let pole = lerp(left, right, (time - a) / (b - a));
        let guided = Self::project(p, hand, pole)?;
        // The wrist can curve between two valid poles. Preserve the side
        // of the socket on the actual pose, including fractional seeks.
        Some(super::technique::preserve_outward_margin(
            p,
            1,
            hand.middle,
            guided,
            0.0001,
        ))
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Bridge {
    start: f64,
    end: f64,
    poles: [Vec3; 2],
    pivot: Option<[Vec3; 2]>,
    weight: f64,
    swivel: f64,
}

impl Bridge {
    fn at(self, l: usize, time: f64, p: &RigProfile, base: HandSolution) -> Option<HandSolution> {
        if time <= self.start || time >= self.end {
            return Some(base);
        }
        let u = (time - self.start) / (self.end - self.start);
        let ramp = if self.pivot.is_some() { 2. } else { 4. };
        let weight = self.weight * smooth(ramp * u.min(1. - u));
        let hand = if let Some(wrist) = self.pivot {
            base.pivot_toward(lerp(wrist[0], wrist[1], u), weight)
        } else {
            base
        };
        let pole = lerp(base.middle, lerp(self.poles[0], self.poles[1], u), weight);
        let (middle, actual) =
            two_bone_lengths(p.roots[l], hand.end, sub(pole, p.roots[l]), p.lengths[l]);
        (distance(actual, hand.end) < 1e-7).then_some(
            HandSolution { middle, ..hand }.swivel_elbow(p.roots[l], self.swivel * weight),
        )
    }
}

fn turn(a: HandSolution, b: HandSolution, c: HandSolution) -> f64 {
    let delta = |x, y, z| distance(add(x, z), mul(y, 2.));
    delta(a.middle, b.middle, c.middle).hypot(delta(a.end, b.end, c.end)) * HZ
}

// Penalize sharp turns both between adjacent samples and across four ticks.
// Include peak wrist speed so a quieter hit cannot hide a faster return.
fn effort(hands: &[HandSolution]) -> f64 {
    let mut peak: f64 = 0.;
    let mut cost = 0.;
    let mut speed: f64 = 0.;
    for w in hands.windows(3) {
        let dv = turn(w[0], w[1], w[2]);
        peak = peak.max(dv);
        cost += dv * dv;
        speed = speed.max(distance(w[1].end, w[2].end) * HZ);
    }
    let mut coarse_peak: f64 = 0.;
    for w in hands.windows(9) {
        let d = turn(w[0], w[4], w[8]) / 4.;
        coarse_peak = coarse_peak.max(d);
        cost += d * d * 0.5;
    }
    cost + peak * peak + speed * speed * 1.2 + coarse_peak * coarse_peak
}

impl Motion {
    pub(super) fn recovery_at(&self, time: f64) -> Option<&Recovery> {
        let i = self.crash_recoveries.partition_point(|r| r.end <= time);
        self.crash_recoveries.get(i).filter(|r| r.start < time)
    }

    pub(super) fn bridge_arm(
        &self,
        l: usize,
        time: f64,
        p: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        if l == 1 {
            if let Some(r) = self.recovery_at(time) {
                return r.at(time, p, hand).unwrap_or(hand);
            }
        }
        let track = &self.arm_bridges[l];
        let i = track.partition_point(|b| b.end <= time);
        track
            .get(i)
            .and_then(|b| b.at(l, time, p, hand))
            .unwrap_or(hand)
    }

    fn overlaps_recovery(&self, from: f64, to: f64) -> bool {
        self.crash_recoveries
            .iter()
            .any(|r| r.start < to && r.end > from)
    }

    fn ease_recovery(&mut self, grid: &[Sample], contacts: &[Sample]) -> bool {
        let start = grid[0].time;
        let end = grid.last().unwrap().time;
        if self.overlaps_recovery(start, end)
            || self.arm_bridges[1]
                .iter()
                .any(|b| b.start < end && b.end > start)
        {
            return false;
        }
        // Constrain off-grid hits directly. The nearest grid samples can
        // both be valid while their interpolation at the impact is not.
        let mut samples: Vec<_> = grid.iter().chain(contacts).collect();
        samples.sort_by(|a, b| a.time.total_cmp(&b.time));
        samples.dedup_by(|a, b| a.time == b.time);
        let last = samples.len() - 1;
        let mut hands: Vec<_> = samples.iter().map(|s| s.hands[1]).collect();
        // Work from a frozen pass, first across the gesture and finally
        // across a video frame. Shorten the window symmetrically at joins.
        for radius in [32, 16, 8] {
            let prev: Vec<_> = hands.iter().map(|h| h.middle).collect();
            for i in 1..last {
                let s = samples[i];
                let r = radius.min(i.min(last - i));
                let sum = prev[i - r..=i + r].iter().copied().fold([0.; 3], add);
                let mean = mul(sum, 1. / (2 * r + 1) as f64);
                // Reprojection between knots can turn a barely outward arm
                // inward at the shoulder. Keep some of the original margin.
                let right = crate::clearance::body_axes(&s.profile)[0];
                let lateral = |p| dot(sub(p, s.profile.roots[1]), right);
                let margin = lateral(s.hands[1].middle).min(0.0002);
                // Approach the mean only as far as the measured arm permits.
                // Keep the previous feasible pole when the search fails.
                let (mut lo, mut hi) = (0., 1.);
                let mut weight = 1.;
                for _ in 0..6 {
                    let pole = lerp(prev[i], mean, weight);
                    if let Some(hand) = Recovery::project(&s.profile, s.hands[1], pole)
                        .filter(|h| lateral(h.middle) >= margin && self.accepts_arm(s, 1, *h))
                    {
                        hands[i] = hand;
                        if weight == 1. {
                            break;
                        }
                        lo = weight;
                    } else {
                        hi = weight;
                    }
                    weight = (lo + hi) * 0.5;
                }
            }
        }
        let recovery = Recovery {
            start,
            end,
            poles: samples
                .iter()
                .zip(hands)
                .map(|(s, h)| (s.time, h.middle))
                .collect(),
        };
        // Compare only uniformly spaced poses, including the joins.
        let before: Vec<_> = grid.iter().map(|s| s.hands[1]).collect();
        let Some(after) = grid
            .iter()
            .map(|s| recovery.at(s.time, &s.profile, s.hands[1]))
            .collect::<Option<Vec<_>>>()
        else {
            return false;
        };
        if effort(&after) >= effort(&before) * 0.99
            || !contacts.iter().all(|s| {
                recovery
                    .at(s.time, &s.profile, s.hands[1])
                    .is_some_and(|h| self.accepts_arm(s, 1, h))
            })
        {
            return false;
        }
        self.crash_recoveries.push(recovery);
        self.crash_recoveries
            .sort_by(|a, b| a.start.total_cmp(&b.start));
        true
    }

    fn accepts_arm(&self, s: &Sample, l: usize, hand: HandSolution) -> bool {
        let limits = self.arc_limits(s.time, &s.profile, l, hand, 0.);
        let mut hands = s.hands;
        hands[l] = hand;
        let pair = forearm_roll::pair_limits(&s.profile, &hands.map(packed));
        limits
            .into_iter()
            .zip(s.before[l])
            .chain(pair.into_iter().zip(s.pair))
            .all(|(new, old)| new >= old.min(0.) - 1e-10)
    }

    fn ease_arm(&mut self, l: usize, begin: f64, end: f64, hit: f64, focus: Focus) {
        let start = ((begin - hit) * HZ).floor() as i32 - 96;
        let stop = ((end - hit) * HZ).ceil() as i32 + 96;
        let Some(samples) = (start..=stop)
            .map(|i| {
                let time = hit + i as f64 / HZ;
                if self.count_in.is_active(time) {
                    None
                } else {
                    self.arc_sample(time)
                }
            })
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        // Off-grid impacts must pass the same geometry checks as the lattice.
        let hits = &self.plan.hits;
        let first = hits.partition_point(|h| h.time < samples[0].time);
        let Some(contacts) = hits[first..]
            .iter()
            .take_while(|h| h.time <= samples.last().unwrap().time)
            .filter(|h| h.limb.is_some_and(|id| id < 2))
            .map(|h| self.arc_sample(h.time))
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        let focus = if focus == Focus::Recovery {
            if self.ease_recovery(&samples, &contacts) {
                return;
            }
            Focus::Elbow
        } else {
            focus
        };
        let mut hands: Vec<_> = samples.iter().map(|s| s.hands[l]).collect();
        let roll = matches!(focus, Focus::RollContact | Focus::RollTravel);
        let mut peaks = Vec::new();
        if !roll {
            peaks.extend((96..samples.len() - 96).filter_map(|i| {
                let dv = turn(hands[i - 1], hands[i], hands[i + 1]);
                (dv > 1.2).then_some((i, dv))
            }));
            peaks.sort_by(|a, b| b.1.total_cmp(&a.1));
        }
        if focus != Focus::Elbow {
            peaks.insert(0, ((-start) as usize, 0.));
        }
        let radii: &[usize] = if roll {
            &[56, 48, 36, 24, 16, 12]
        } else {
            &[80, 56, 36, 24, 16]
        };
        let choices: &[(f64, f64)] = if roll {
            &[
                (1., 0.),
                (0.75, 0.),
                (0.5, 0.),
                (0.25, 0.),
                (1., 0.05),
                (1., -0.05),
            ]
        } else {
            &[(1., 0.), (0.5, 0.), (1., 0.05), (1., -0.05)]
        };
        for (i, _) in peaks.into_iter().take(10) {
            let mut best = None;
            let mut score = effort(&hands[i - 96..=i + 96]);
            let pivot = focus != Focus::Elbow && samples[i].time == hit;
            for &radius in radii {
                let a = i - radius;
                let b = i + radius;
                let from = samples[a].time;
                let to = samples[b].time;
                if self.arm_bridges[l]
                    .iter()
                    .any(|k| k.start < to && k.end > from)
                    || (l == 1 && self.overlaps_recovery(from, to))
                {
                    continue;
                }
                if pivot && !roll && radius > 24 {
                    continue;
                }
                if pivot {
                    let ix = self.limbs[l].partition_point(|&id| self.plan.hits[id].time <= from);
                    if self.limbs[l][ix..]
                        .iter()
                        .map(|&id| self.plan.hits[id].time)
                        .take_while(|&t| t < to)
                        .any(|t| t != hit)
                    {
                        continue;
                    }
                }
                // At an impact keep the wrist at its exact contact position.
                // Between impacts let the wrist follow the transfer instead
                // of stopping in space as the tip passes the rim.
                let wrist = pivot.then(|| match focus {
                    Focus::RollTravel => [hands[a].end, hands[b].end],
                    _ => [hands[i].end; 2],
                });
                for &(weight, swivel) in choices {
                    let bridge = Bridge {
                        start: from,
                        end: to,
                        poles: [hands[a].middle, hands[b].middle],
                        pivot: wrist,
                        swivel,
                        weight,
                    };
                    let mut moved = hands[i - 96..=i + 96].to_vec();
                    let mut valid = true;
                    for j in a + 1..b {
                        let s = &samples[j];
                        let Some(h) = bridge.at(l, s.time, &s.profile, hands[j]) else {
                            valid = false;
                            break;
                        };
                        if !self.accepts_arm(s, l, h) {
                            valid = false;
                            break;
                        }
                        moved[j + 96 - i] = h;
                    }
                    if !valid {
                        continue;
                    }
                    let cost = effort(&moved);
                    if cost < score * 0.99
                        && contacts
                            .iter()
                            .filter(|s| s.time > from && s.time < to)
                            .all(|s| {
                                bridge
                                    .at(l, s.time, &s.profile, s.hands[l])
                                    .is_some_and(|h| self.accepts_arm(s, l, h))
                            })
                    {
                        score = cost;
                        best = Some((bridge, moved));
                    }
                }
            }
            if let Some((bridge, moved)) = best {
                hands[i - 96..=i + 96].copy_from_slice(&moved);
                self.arm_bridges[l].push(bridge);
                self.arm_bridges[l].sort_by(|a, b| a.start.total_cmp(&b.start));
            }
        }
    }

    // Wrist reversals often straddle several solver ticks. Compare the
    // incoming and outgoing displacements over 1/120 s on the 960 Hz grid.
    fn ease_roll_wrists(&mut self, l: usize, begin: f64, end: f64) {
        let count = ((end - begin) * HZ).ceil() as usize;
        let Some(wrists) = (0..count)
            .map(|i| {
                self.arc_sample(begin + i as f64 / HZ)
                    .map(|s| s.hands[l].end)
            })
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        let mut changes: Vec<_> = wrists
            .windows(17)
            .enumerate()
            .filter_map(|(i, w)| {
                let step = distance(add(w[0], w[16]), mul(w[8], 2.));
                (step >= 0.006).then_some((begin + (i + 8) as f64 / HZ, step))
            })
            .collect();
        changes.sort_by(|a, b| b.1.total_cmp(&a.1));
        let mut attempted = Vec::<f64>::new();
        for (time, _) in changes {
            let ids = &self.limbs[l];
            let next = ids.partition_point(|&id| self.plan.hits[id].time <= time - 0.016);
            let contact = ids
                .get(next)
                .map(|&id| self.plan.hits[id].time)
                .filter(|&t| t < time + 0.016);
            let t = contact.unwrap_or(time);
            if attempted.iter().any(|&prev| (prev - t).abs() <= 0.022) {
                continue;
            }
            let focus = if contact.is_some() {
                Focus::RollContact
            } else {
                Focus::RollTravel
            };
            self.ease_arm(l, t, t, t, focus);
            attempted.push(t);
            if attempted.len() == 6 {
                break;
            }
        }
    }

    // Identify both arms' shared travel before clearance is planned. Keep
    // contact heading selection and rebound search independent of this pass.
    pub(super) fn prepare_hat_releases(&mut self) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
        {
            return;
        }
        self.hat_releases = self.limbs[1]
            .windows(2)
            .filter_map(|w| {
                let a = &self.plan.hits[w[0]];
                let b = &self.plan.hits[w[1]];
                if !matches!(a.instrument, Instrument::Hihat | Instrument::OpenHat)
                    || b.instrument != Instrument::Crash
                    || !(0.12..=0.35).contains(&(b.time - a.time))
                {
                    return None;
                }
                let k = self.limbs[0].partition_point(|&id| self.plan.hits[id].time < a.time);
                let left = &self.plan.hits[*self.limbs[0].get(k)?];
                if left.time >= b.time {
                    return None;
                }
                let hat = matches!(left.instrument, Instrument::Hihat | Instrument::OpenHat);
                let detached = |i: usize| {
                    self.limbs[0]
                        .get(i)
                        .is_none_or(|&id| (self.plan.hits[id].time - left.time).abs() >= 0.4)
                };
                let backbeat = left.time == a.time
                    && left.instrument == Instrument::Snare
                    && detached(k.wrapping_sub(1))
                    && detached(k + 1);
                if !(hat || backbeat) {
                    return None;
                }
                Some(HatRelease {
                    start: a.time - 0.15,
                    end: b.time,
                    left: left.time,
                    takes_hat: hat,
                })
            })
            .take(MAX_PHRASES)
            .collect();
    }
    pub(super) fn release_weight(&self, time: f64) -> f64 {
        const EDGE: f64 = 0.05;
        let at = self.hat_releases.partition_point(|p| p.end + EDGE <= time);
        self.hat_releases[at..]
            .iter()
            .take_while(|p| p.start < time + EDGE)
            .map(|p| smooth(1. + (time - p.start).min(p.end - time) / EDGE))
            .fold(0., f64::max)
    }

    pub(super) fn prepare_arm_continuity(&mut self) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
        {
            return;
        }
        let mut phrases: Vec<_> = self
            .hat_releases
            .iter()
            .map(|p| (p.start, p.end, p.left, p.takes_hat, None))
            .collect();
        // Include the approach into a quiet alternating run when the last
        // hand goes straight to the rim. Preserve the roll and rim targets.
        let hands: Vec<_> = self
            .plan
            .hits
            .iter()
            .filter(|h| h.limb.is_some_and(|l| l < 2))
            .collect();
        for run in hands.chunk_by(|a, b| super::snare_roll::roll_pair(a, b)) {
            if run.len() < 3 {
                continue;
            }
            let last = run[run.len() - 1];
            let hand = &self.limbs[last.limb.unwrap()];
            let j = hand.partition_point(|&id| self.plan.hits[id].time <= last.time);
            let Some(&rim_id) = hand.get(j) else {
                continue;
            };
            let rim = &self.plan.hits[rim_id];
            if rim.piece_id == last.piece_id
                && rim.articulation == "sideStick"
                && rim.time_us.saturating_sub(last.time_us) <= super::snare_roll::RIM_EXIT_US
            {
                // End after the rim excursion. A second hand may still be
                // coming back to the head while the first one rebounds.
                let deadline = rim.time + super::snare_roll::RIM_EXIT_US as f64 / 1e6;
                let return_time = (0..2)
                    .filter_map(|l| {
                        let ids = &self.limbs[l];
                        let at = ids.partition_point(|&id| self.plan.hits[id].time < rim.time);
                        let stroke = &self.plan.hits[*ids.get(at)?];
                        let next = &self.plan.hits[*ids.get(at + 1)?];
                        (stroke.time <= deadline
                            && stroke.piece_id == rim.piece_id
                            && stroke.articulation == "sideStick"
                            && next.piece_id == rim.piece_id
                            && next.articulation == "center"
                            && next.time_us.saturating_sub(stroke.time_us)
                                <= super::snare_roll::RIM_EXIT_US)
                            .then_some(next.time + 0.1)
                    })
                    .fold(rim.time, f64::max);
                phrases.push((
                    (run[0].time - 0.35).max(last.time - 0.5),
                    return_time,
                    last.time,
                    false,
                    Some(((run[0].time - 0.1).max(last.time - 0.5), rim.time)),
                ));
            }
        }
        phrases.sort_by(|a, b| a.0.total_cmp(&b.0));
        for (a, b, t, hat, roll) in phrases.into_iter().take(MAX_PHRASES) {
            if let Some((start, rim)) = roll {
                for l in 0..2 {
                    self.ease_roll_wrists(l, start, rim);
                }
            }
            self.ease_arm(0, a, b, t, if hat { Focus::Hat } else { Focus::Elbow });
            // With an isolated backbeat the right arm still has to return
            // across the kit after the crash. Inspect its rebound up to the
            // next right-hand stroke, without extending the grip adjustment.
            let recovery = roll.is_none() && !hat;
            let end = if recovery {
                let right = &self.limbs[1];
                let next = right.partition_point(|&id| self.plan.hits[id].time <= b);
                right
                    .get(next)
                    .map_or(b + 0.2, |&id| self.plan.hits[id].time.min(b + 0.2))
            } else {
                b
            };
            self.ease_arm(
                1,
                a,
                end,
                t,
                if recovery {
                    Focus::Recovery
                } else {
                    Focus::Elbow
                },
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::crossed_swing;

    #[test]
    fn release_windows_fade_only_at_outer_edges_and_allow_seeks() {
        let mut motion = crossed_swing(0.);
        let release = |start| HatRelease {
            start,
            end: start + 0.5,
            left: start + 0.2,
            takes_hat: true,
        };
        motion.hat_releases = vec![release(1.), release(1.48)];
        for t in [1.5, 1.1, 1.95, 1.49, 1., 1.48] {
            assert_eq!(motion.release_weight(t), 1.);
        }
        for t in [2.1, 0.8] {
            assert_eq!(motion.release_weight(t), 0.);
        }
        for t in [0.975, 2.005] {
            assert!((motion.release_weight(t) - 0.5).abs() < 1e-12);
        }
    }

    #[test]
    fn quiet_wrist_follows_the_same_tip_and_preserves_the_socket_on_seek() {
        let mut motion = crossed_swing(0.);
        let hit = -0.125;
        let wrist = motion.arc_sample(hit).unwrap().hands[0].end;
        let path: Vec<_> = (-24..=24)
            .map(|i| motion.arc_sample(hit + i as f64 / HZ).unwrap())
            .collect();
        let bridge = Bridge {
            start: path[0].time,
            end: path[48].time,
            poles: [path[0].hands[0].middle, path[48].hands[0].middle],
            pivot: Some([wrist; 2]),
            weight: 1.,
            swivel: 0.,
        };
        motion.arm_bridges[0].push(bridge);
        let forward: Vec<_> = path.iter().map(|s| motion.evaluate_rig(s.time)).collect();
        for (s, pose) in path.iter().zip(forward).rev() {
            assert_eq!(motion.evaluate_rig(s.time), pose);
            let hand = motion.arc_sample(s.time).unwrap().hands[0];
            assert_eq!(hand.tip, s.hands[0].tip);
            assert!(distance(add(hand.end, s.profile.offset(0, hand.rotation)), hand.tip) < 1e-7);
            let [a, b] = s.profile.lengths[0];
            assert!((distance(s.profile.roots[0], hand.middle) - a).abs() < 1e-7);
            assert!((distance(hand.middle, hand.end) - b).abs() < 1e-7);
            if s.time == hit || s.time == bridge.start || s.time == bridge.end {
                assert!(distance(hand.end, s.hands[0].end) < 1e-10);
                for (a, b) in hand.rotation.into_iter().zip(s.hands[0].rotation) {
                    assert!((a - b).abs() < 1e-10);
                }
            }
        }
        assert!(
            distance(
                motion.arc_sample(path[13].time).unwrap().hands[0].end,
                path[13].hands[0].end
            ) > 1e-6
        );
    }

    #[test]
    fn travelling_wrist_follows_its_segment_without_moving_the_routed_tip() {
        let motion = crossed_swing(0.04);
        let [start, end] = [-0.165, -0.085];
        let [a, b] = [start, end].map(|t| motion.arc_sample(t).unwrap().hands[0]);
        let bridge = Bridge {
            start,
            end,
            poles: [a.middle, b.middle],
            pivot: Some([a.end, b.end]),
            weight: 1.,
            swivel: 0.,
        };
        assert!(distance(a.end, b.end) > 1e-4);
        for u in [0., 0.25, 0.5, 0.75, 1.] {
            let t = start + u * (end - start);
            let sample = motion.arc_sample(t).unwrap();
            let base = sample.hands[0];
            let moved = bridge.at(0, t, &sample.profile, base).unwrap();
            let expected = base.pivot_toward(lerp(a.end, b.end, u), smooth(2. * u.min(1. - u)));
            assert!(distance(moved.end, expected.end) < 1e-9);
            assert_eq!(moved.tip, base.tip);
            let offset = sample.profile.offset(0, moved.rotation);
            assert!(distance(add(moved.end, offset), moved.tip) < 1e-7);
        }
    }

    #[test]
    fn an_interior_elbow_jump_costs_more_than_a_continuous_pass() {
        let base = crossed_swing(0.).arc_sample(-0.125).unwrap().hands[0];
        let mut track = [base; 49];
        for (i, h) in track.iter_mut().enumerate() {
            h.middle[0] += i as f64 / HZ;
        }
        let smooth_cost = effort(&track);
        track[12].middle[0] += 0.006;
        assert!(effort(&track) > smooth_cost + 1.);
    }

    #[test]
    fn fractional_recovery_corrects_inward_drift_without_moving_the_wrist() {
        let p = RigProfile::primitive().turned(0.37);
        let [right, forward] = crate::clearance::body_axes(&p);
        let root = p.roots[1];
        let [upper, lower] = p.lengths[1];
        // Keep the elbow clear of the torso so only the socket margin
        // contributes, without the additional elbow capsule correction.
        let middle = add(root, mul(add(mul(forward, 0.6), [0., -0.8, 0.]), upper));
        let end = add(middle, mul(add(mul(forward, 0.8), [0., 0.6, 0.]), lower));
        let rotation = p.contact_rotations[1];
        let base = HandSolution {
            middle,
            end,
            rotation,
            tip: add(end, p.offset(1, rotation)),
            reachable: true,
        }
        .swivel_elbow(root, 0.01);
        let pole = sub(middle, mul(right, 0.000003));
        let path = Recovery {
            start: 0.,
            end: 1. / HZ,
            poles: vec![(0., pole), (1. / HZ, pole)],
        };
        let raw = Recovery::project(&p, base, pole).unwrap();
        assert!(dot(sub(raw.middle, root), right) < 0.);
        let at = path.at(1. / (4. * HZ), &p, base).unwrap();
        let margin = dot(sub(at.middle, root), right);
        assert!((0.000099..0.000101).contains(&margin), "{margin}");
        assert_eq!(at.end, end);
        assert_eq!(at.tip, base.tip);
        assert_eq!(at.rotation, rotation);
    }

    #[test]
    fn crash_recovery_settles_a_swivel_and_keeps_off_grid_contacts_and_seek_order() {
        let mut motion = crossed_swing(0.);
        let at = -0.125;
        let mut grid: Vec<_> = (-40..=40)
            .map(|i| motion.arc_sample(at + i as f64 / HZ).unwrap())
            .collect();
        let contact = at + 0.4 / HZ;
        let contacts = [contact, contact].map(|t| motion.arc_sample(t).unwrap());
        let middle = grid[40].hands[1].middle;
        let sample = &mut grid[40];
        let root = sample.profile.roots[1];
        let right = crate::clearance::body_axes(&sample.profile)[0];
        sample.hands[1] = [-0.12, 0.12]
            .map(|angle| sample.hands[1].swivel_elbow(root, angle))
            .into_iter()
            .min_by(|a, b| dot(a.middle, right).total_cmp(&dot(b.middle, right)))
            .unwrap();
        sample.before[1] =
            motion.arc_limits(at, &sample.profile, 1, sample.hands[1], f64::INFINITY);
        sample.pair = forearm_roll::pair_limits(&sample.profile, &sample.hands.map(packed));
        let jump = distance(middle, sample.hands[1].middle);
        assert!(jump > 0.001);
        assert!(motion.ease_recovery(&grid, &contacts));
        assert!(!motion.ease_recovery(&grid, &contacts));
        let recovery = &motion.crash_recoveries[0];
        assert_eq!(recovery.poles.len(), grid.len() + 1);
        let settled = motion.arc_sample(at).unwrap().hands[1];
        assert!(distance(middle, settled.middle) < jump * 0.5);
        let forward: Vec<_> = grid.iter().map(|s| motion.evaluate_rig(s.time)).collect();
        for (s, pose) in grid.iter().zip(forward).rev() {
            assert_eq!(pose, motion.evaluate_rig(s.time));
        }
        for s in grid.iter().chain(&contacts) {
            let h = motion.arc_sample(s.time).unwrap().hands[1];
            assert_eq!(h.tip, s.hands[1].tip);
            assert_eq!(h.rotation, s.hands[1].rotation);
            assert_eq!(h.end, s.hands[1].end);
            let [a, b] = s.profile.lengths[1];
            assert!((distance(s.profile.roots[1], h.middle) - a).abs() < 1e-7);
            assert!((distance(h.middle, h.end) - b).abs() < 1e-7);
            assert!(motion.accepts_arm(s, 1, h));
        }
    }
}
