//! A cross-body return can stop the wrist along the shaft. Pivoting the
//! shaft about its tip alone has little leverage in that direction.
use super::{
    add, distance, dot, lerp, mul, packed, smooth, sub, two_bone_lengths, Bridge, Guide,
    HandSolution, Hit, Instrument, Motion, RigProfile, Vec3,
};

const WINDOW: f64 = 0.05;
const PROBE: f64 = 1. / 120.;
const ELBOW_WINDOW: f64 = 1. / 30.;
const CHECK_HZ: f64 = 3840.;
const MAX_CHECKS: usize = 2;

#[derive(Clone, Copy, Debug)]
pub(super) struct Approach {
    time: f64,
    rate: Vec3,
}

impl Approach {
    fn new(time: f64, before: Vec3, at: Vec3, after: Vec3) -> Option<(Self, f64)> {
        let mut change = sub(add(before, after), mul(at, 2.));
        change[1] = 0.;
        let length = dot(change, change).sqrt();
        if length < 0.020 {
            return None;
        }
        // Share 20% of the horizontal velocity change between the approach
        // and release. The 0.27 m/s cap limits the excursion to 3.87 mm.
        let rate = mul(change, -(0.10 / PROBE).min(0.27 / length));
        Some((Self { time, rate }, length))
    }

    pub(super) fn at(
        self,
        time: f64,
        p: &RigProfile,
        base: HandSolution,
        poles: [Vec3; 2],
    ) -> Option<HandSolution> {
        let dt = (time - self.time).abs();
        if dt == 0. || dt >= WINDOW {
            return Some(base);
        }
        let offset = mul(self.rate, dt * (1. - (dt / WINDOW).powi(2)).powi(2));
        let end = add(base.end, offset);
        // The grip solver can change bend planes just before impact. Reach
        // the known impact elbow from the approach side, then guide the
        // first rebound without replacing the authored hit.
        let pole = if time < self.time {
            lerp(base.middle, poles[0], smooth(1. - dt / ELBOW_WINDOW))
        } else {
            let u = (dt / ELBOW_WINDOW).min(1.);
            let weight = smooth(2. * u.min(1. - u));
            lerp(base.middle, lerp(poles[0], poles[1], u), weight)
        };
        let (middle, wrist) =
            two_bone_lengths(p.roots[1], end, sub(pole, p.roots[1]), p.lengths[1]);
        (distance(wrist, end) < 1e-7).then_some(HandSolution {
            middle,
            end,
            tip: add(base.tip, offset),
            ..base
        })
    }
}

fn crossed_return(a: &Hit, b: &Hit, c: &Hit) -> bool {
    matches!(
        a.instrument,
        Instrument::TomLow | Instrument::TomMid | Instrument::TomHigh
    ) && a.target[0] > 0.
        && b.target[0] < 0.
        && matches!(b.instrument, Instrument::Hihat | Instrument::OpenHat)
        && matches!(c.instrument, Instrument::Hihat | Instrument::OpenHat)
        && (120_000..=550_000).contains(&b.time_us.saturating_sub(a.time_us))
        && (100_000..=450_000).contains(&c.time_us.saturating_sub(b.time_us))
}

// This guide translates the entire stick. Preserve the physical pair margin
// even when the translated shafts would still miss each other.
fn preserves_pair_margin(before: f64, after: f64) -> bool {
    after >= before.min(crate::posture::MARGIN) - 1e-10
}

fn fast_lift(a: &Hit, b: &Hit) -> bool {
    matches!(a.instrument, Instrument::Hihat | Instrument::OpenHat)
        && b.instrument == Instrument::Crash
        && (60_000..120_000).contains(&b.time_us.saturating_sub(a.time_us))
        && b.target[1] - a.target[1] >= 0.1
}

impl Motion {
    // Share a steep lift between the wrist and elbow. Rotate the shaft
    // about the moving tip, leaving both impact and early rebound intact.
    fn cymbal_lift(&self, l: usize, a: f64, b: f64) -> Option<Bridge> {
        let (start, end) = (a + PROBE / 2., b - PROBE / 2.);
        if self.arm_bridges[l]
            .iter()
            .any(|g| g.start < end && g.end > start)
            || (l == 1 && self.overlaps_recovery(start, end))
            || self
                .plan
                .hits
                .get(self.plan.hits.partition_point(|h| h.time <= a))
                .is_some_and(|h| h.time < b)
        {
            return None;
        }
        let hands = [
            self.arm_sample(start)?.hands[l],
            self.arm_sample(end)?.hands[l],
        ];
        let bridge = Bridge {
            start,
            end,
            poles: hands.map(|h| h.middle),
            guide: Guide::Arc {
                pivot: Some(hands.map(|h| h.end)),
                swivel: if l == 0 { 0.02 } else { -0.02 },
                weight: 0.4,
            },
        };
        // Check both joins over two extra 30 Hz frames on each side.
        let mut wrist = Vec::new();
        let mut elbow = Vec::new();
        for i in -256..=((b - a) * CHECK_HZ).ceil() as i32 + 256 {
            let t = a + f64::from(i) / CHECK_HZ;
            let s = self.arm_sample(t)?;
            let old = s.hands[l];
            let next = if t > start && t < end {
                let h = bridge.at(l, t, &s.profile, old)?;
                let gap = crate::clearance::tool_pair_clearance(
                    &s.profile,
                    &packed(h),
                    &packed(s.hands[1 - l]),
                );
                if self.count_in.is_active(t)
                    || !preserves_pair_margin(s.pair[3], gap)
                    || !self.accepts_arm(&s, l, h)
                {
                    return None;
                }
                h
            } else {
                old
            };
            wrist.push([old.end, next.end]);
            elbow.push([old.middle, next.middle]);
        }
        let peak = |k| {
            wrist
                .windows(33)
                .map(|w| distance(w[0][k], w[32][k]))
                .fold(0., f64::max)
        };
        (peak(1) < 0.95 * peak(0)
            && super::crash_follow::preserves_motion(&wrist)
            && super::crash_follow::preserves_motion(&elbow))
        .then_some(bridge)
    }

    pub(super) fn ease_cymbal_lifts(&mut self) {
        for l in 0..2 {
            let hits = &self.plan.hits;
            let lifts = self.limbs[l]
                .windows(2)
                .map(|p| (&hits[p[0]], &hits[p[1]]))
                .filter(|&(a, b)| fast_lift(a, b))
                .take(MAX_CHECKS);
            for (a, b) in lifts {
                if let Some(bridge) = self.cymbal_lift(l, a.time, b.time) {
                    self.arm_bridges[l].push(bridge);
                    self.arm_bridges[l].sort_by(|a, b| a.start.total_cmp(&b.start));
                }
            }
        }
    }

    fn hat_approach(&self, time: f64) -> Option<(f64, f64, Bridge)> {
        let start = time - WINDOW;
        let end = time + WINDOW;
        let left = &self.limbs[0];
        let i = left.partition_point(|&id| self.plan.hits[id].time < start);
        let snare = &self.plan.hits[*left.get(i)?];
        if snare.time != time
            || snare.instrument != Instrument::Snare
            || !matches!(snare.articulation.as_str(), "center" | "rimshot")
            || left
                .get(i + 1)
                .is_some_and(|&id| self.plan.hits[id].time <= end)
            || self.overlaps_recovery(start, end)
            || self.arm_bridges[1]
                .iter()
                .any(|b| b.start < end && b.end > start)
        {
            return None;
        }
        let hit = self.arm_sample(time)?.hands[1];
        let (approach, change) = Approach::new(
            time,
            self.arm_sample(time - PROBE)?.hands[1].end,
            hit.end,
            self.arm_sample(time + PROBE)?.hands[1].end,
        )?;
        Some((
            change,
            time,
            Bridge {
                start,
                end,
                poles: [
                    hit.middle,
                    self.arm_sample(time + ELBOW_WINDOW)?.hands[1].middle,
                ],
                guide: Guide::Hat(approach),
            },
        ))
    }

    fn accepts_hat_approach(&self, time: f64, bridge: Bridge) -> bool {
        // A very brief inward elbow turn can pass between ordinary 960 Hz
        // samples. Check the finer grid around the exact hit on both sides.
        let span = (WINDOW * CHECK_HZ).round() as i32;
        let mut previous: Option<[Vec3; 2]> = None;
        let mut peak = [0_f64; 2];
        for i in -span..=span {
            let t = time + i as f64 / CHECK_HZ;
            if self.count_in.is_active(t) {
                return false;
            }
            let Some(s) = self.arm_sample(t) else {
                return false;
            };
            let Some(hand) = bridge.at(1, t, &s.profile, s.hands[1]) else {
                return false;
            };
            let gap = crate::clearance::tool_pair_clearance(
                &s.profile,
                &packed(s.hands[0]),
                &packed(hand),
            );
            if !preserves_pair_margin(s.pair[3], gap) || !self.accepts_arm(&s, 1, hand) {
                return false;
            }
            let points = [s.hands[1].middle, hand.middle];
            if let Some([a, b]) = previous {
                peak[0] = peak[0].max(distance(a, points[0]));
                peak[1] = peak[1].max(distance(b, points[1]));
            }
            previous = Some(points);
        }
        peak[0] > 0. && peak[1] <= 0.85 * peak[0]
    }

    pub(super) fn ease_tom_to_hat(&mut self) {
        // Spend the two dense checks on the sharpest returns. Earlier,
        // gentler swings can otherwise exhaust the budget before a fill.
        let mut candidates: Vec<_> = self.limbs[1]
            .windows(3)
            .filter_map(|w| {
                let hits = &self.plan.hits;
                crossed_return(&hits[w[0]], &hits[w[1]], &hits[w[2]]).then_some(hits[w[1]].time)
            })
            .take(16)
            .filter_map(|time| self.hat_approach(time))
            .collect();
        candidates.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (_, time, bridge) in candidates.into_iter().take(MAX_CHECKS) {
            if self.accepts_hat_approach(time, bridge) {
                self.arm_bridges[1].push(bridge);
                self.arm_bridges[1].sort_by(|a, b| a.start.total_cmp(&b.start));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::{crossed_swing, two_strokes};

    #[test]
    fn quick_lifts_require_separate_heights_and_leave_longer_returns_alone() {
        let mut a = two_strokes().plan.hits[0].clone();
        a.instrument = Instrument::OpenHat;
        let mut b = a.clone();
        b.instrument = Instrument::Crash;
        b.time_us += 75_000;
        assert!(!fast_lift(&a, &b));
        b.target[1] += 0.18;
        assert!(fast_lift(&a, &b));
        b.time_us = a.time_us + 120_000;
        assert!(!fast_lift(&a, &b));
    }

    #[test]
    fn a_hat_approach_preserves_the_stick_margin_or_an_existing_tighter_gap() {
        assert!(!preserves_pair_margin(0.004, 0.0019));
        assert!(preserves_pair_margin(0.004, 0.002));
        assert!(preserves_pair_margin(0.0015, 0.0015));
        assert!(!preserves_pair_margin(0.0015, 0.0014));
    }

    #[test]
    fn only_crossed_tom_returns_to_repeated_hats_qualify() {
        let mut tom = two_strokes().plan.hits[0].clone();
        tom.instrument = Instrument::TomLow;
        tom.time_us = 1_000_000;
        tom.target[0] = 0.45;
        let mut hat = tom.clone();
        hat.time_us = 1_300_000;
        hat.instrument = Instrument::OpenHat;
        hat.target[0] = -0.38;
        let mut next = hat.clone();
        next.instrument = Instrument::Hihat;
        next.time_us = 1_450_000;
        assert!(crossed_return(&tom, &hat, &next));
        tom.target[0] = -0.25;
        assert!(!crossed_return(&tom, &hat, &next));
        tom.target[0] = 0.25;
        next.time_us = hat.time_us + 30_000;
        assert!(!crossed_return(&tom, &hat, &next));
        next.time_us = hat.time_us + 150_000;
        next.instrument = Instrument::Snare;
        assert!(!crossed_return(&tom, &hat, &next));
    }

    #[test]
    fn a_late_change_of_bend_plane_joins_the_impact_from_below() {
        let time = -0.125;
        let motion = crossed_swing(0.);
        let sample = motion.arm_sample(time).unwrap();
        let hit = sample.hands[1];
        let late = hit.swivel_elbow(sample.profile.roots[1], 0.05);
        assert!(distance(late.middle, hit.middle) > 0.001);
        let (guide, _) = Approach::new(time, [0.04, 0., 0.], [0.; 3], [0.; 3]).unwrap();
        let near = guide
            .at(time - 1e-7, &sample.profile, late, [hit.middle; 2])
            .unwrap();
        assert!(distance(near.middle, hit.middle) < 1e-6);
        assert!(distance(near.tip, hit.tip) < 1e-6);
    }

    #[test]
    fn horizontal_guide_preserves_contact_grip_and_length_on_reverse_seek() {
        let time = -0.125;
        let mut motion = crossed_swing(0.);
        assert!(Approach::new(time, [0., 0.1, 0.], [0.; 3], [0.; 3]).is_none());
        let (guide, change) = Approach::new(time, [0.06, 0., 0.], [0.; 3], [0.02, 0., 0.]).unwrap();
        assert_eq!(change, 0.08);
        let poles =
            [time, time + ELBOW_WINDOW].map(|t| motion.arm_sample(t).unwrap().hands[1].middle);
        let times = [
            time - WINDOW,
            time - PROBE,
            time,
            time + PROBE,
            time + ELBOW_WINDOW / 2.,
            time + WINDOW,
        ];
        let before = times.map(|t| motion.evaluate_rig(t));
        motion.arm_bridges[1].push(Bridge {
            start: time - WINDOW,
            end: time + WINDOW,
            guide: Guide::Hat(guide),
            poles,
        });
        let after = times.map(|t| motion.evaluate_rig(t));
        let p = motion.profile.as_ref().unwrap();
        for (i, &t) in times.iter().enumerate().rev() {
            assert_eq!(motion.evaluate_rig(t), after[i]);
            if i == 0 || i == 2 || i == times.len() - 1 {
                assert_eq!(after[i], before[i]);
            }
            let point =
                |pose: &[f32], k: usize| -> Vec3 { std::array::from_fn(|j| pose[k + j] as f64) };
            let [root, e, w, tip] = [12, 15, 18, 21].map(|k| point(&after[i], k));
            assert!((distance(root, e) - p.lengths[1][0]).abs() < 1e-6);
            assert!((distance(e, w) - p.lengths[1][1]).abs() < 1e-6);
            let delta = sub(w, point(&before[i], 18));
            assert_eq!(delta[1], 0.);
            assert!(dot(delta, delta).sqrt() < 0.00387);
            assert!(distance(delta, sub(tip, point(&before[i], 21))) < 1e-6);
            assert_eq!(&before[i][57..], &after[i][57..]);
        }
        assert!(after[1][18] < before[1][18]);
    }
}
