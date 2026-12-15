//! Coordinate both arms through a hat release or a snare roll. Inspect the
//! routed pose (including rebound and clearance) before choosing any change.
use super::{
    add,
    clearance_arc::{packed, Sample},
    distance, forearm_roll, lerp, mul, smooth, sub, two_bone_lengths, Motion,
};
use crate::{
    model::{Instrument, Vec3},
    rig::{HandSolution, RigProfile},
};

const HZ: f64 = 960.;
const MAX_PHRASES: usize = 16;

#[derive(Clone, Copy, Debug)]
pub(super) struct Bridge {
    start: f64,
    end: f64,
    poles: [Vec3; 2],
    pivot: Option<Vec3>,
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
            base.pivot_toward(wrist, weight)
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
    pub(super) fn bridge_arm(
        &self,
        l: usize,
        time: f64,
        p: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        let track = &self.arm_bridges[l];
        let i = track.partition_point(|b| b.end <= time);
        track
            .get(i)
            .and_then(|b| b.at(l, time, p, hand))
            .unwrap_or(hand)
    }

    fn accepts_arm(&self, s: &Sample, l: usize, hand: HandSolution) -> bool {
        let limits = self.arc_limits(s.time, &s.profile, l, hand);
        let mut hands = s.hands;
        hands[l] = hand;
        let pair = forearm_roll::pair_limits(&s.profile, &hands.map(packed));
        limits
            .into_iter()
            .zip(s.before[l])
            .chain(pair.into_iter().zip(s.pair))
            .all(|(new, old)| new >= old.min(0.) - 1e-10)
    }

    fn ease_arm(&mut self, l: usize, begin: f64, end: f64, hit: f64, pivot: bool) {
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
        let mut hands: Vec<_> = samples.iter().map(|s| s.hands[l]).collect();
        let mut peaks: Vec<_> = (96..samples.len() - 96)
            .filter_map(|i| {
                let dv = turn(hands[i - 1], hands[i], hands[i + 1]);
                (dv > 1.2).then_some((i, dv))
            })
            .collect();
        peaks.sort_by(|a, b| b.1.total_cmp(&a.1));
        if pivot {
            peaks.insert(0, ((-start) as usize, 0.));
        }
        for (i, _) in peaks.into_iter().take(10) {
            let mut best = None;
            let mut score = effort(&hands[i - 96..=i + 96]);
            let wrist = (pivot && samples[i].time == hit).then_some(hands[i].end);
            for radius in [80, 56, 36, 24, 16] {
                let a = i - radius;
                let b = i + radius;
                let from = samples[a].time;
                let to = samples[b].time;
                if self.arm_bridges[l]
                    .iter()
                    .any(|k| k.start < to && k.end > from)
                {
                    continue;
                }
                if wrist.is_some() && radius > 24 {
                    continue;
                }
                if wrist.is_some() {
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
                for (weight, swivel) in [(1., 0.), (0.5, 0.), (1., 0.05), (1., -0.05)] {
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

    pub(super) fn prepare_arm_continuity(&mut self) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
        {
            return;
        }
        let mut phrases: Vec<_> = self.limbs[1]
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
                Some((a.time - 0.15, b.time, left.time, hat))
            })
            .take(MAX_PHRASES)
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
                ));
            }
        }
        phrases.sort_by(|a, b| a.0.total_cmp(&b.0));
        for (a, b, t, hat) in phrases.into_iter().take(MAX_PHRASES) {
            self.ease_arm(0, a, b, t, hat);
            self.ease_arm(1, a, b, t, false);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::crossed_swing;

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
            pivot: Some(wrist),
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
}
