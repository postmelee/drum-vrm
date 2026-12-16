//! While one hand plays two tom strokes the other may be travelling across
//! the kit. Its elbow search can change bins at the shoulder boundary even
//! with a smooth wrist and stick. Only bridge the idle side between hits.
use super::{
    add, crash_follow::preserves_motion, distance, mul, Bridge, Guide, Hit, Instrument, Motion,
    Vec3,
};

const HZ: f64 = 3840.;
const SPAN: i32 = 288; // 75 ms
const PAD: i32 = 256; // Two frames at 30 Hz on each side.

fn moving_arm(first: &Hit, second: &Hit) -> Option<usize> {
    let limb = first.limb?;
    (limb < 2
        && second.limb == Some(limb)
        && first.piece_id == second.piece_id
        && matches!(
            first.instrument,
            Instrument::TomHigh | Instrument::TomMid | Instrument::TomLow
        )
        && (75_000..=140_000).contains(&second.time_us.saturating_sub(first.time_us)))
    .then(|| 1 - limb)
}

fn turn(a: Vec3, b: Vec3, c: Vec3) -> f64 {
    distance(add(a, c), mul(b, 2.))
}

impl Motion {
    fn transfer_peak(&self, l: usize, start: f64) -> Option<f64> {
        let end = start + f64::from(SPAN) / HZ;
        if self.arm_bridges[l]
            .iter()
            .any(|b| b.start < end && b.end > start)
            || (l == 1 && self.overlaps_recovery(start, end))
        {
            return None;
        }
        // Rank the reversals at 960 Hz before checking the two largest.
        let elbow = |i: i32| Some(self.arm_sample(start + f64::from(i) / HZ)?.hands[l].middle);
        let (mut a, mut b) = (elbow(-4)?, elbow(0)?);
        let mut peak = 0_f64;
        for j in (4..=SPAN).step_by(4) {
            let c = elbow(j)?;
            peak = peak.max(turn(a, b, c));
            (a, b) = (b, c);
        }
        (peak >= 0.003).then_some(peak)
    }

    fn checked_tom_transfer(&self, l: usize, start: f64) -> Option<Bridge> {
        let samples = (-PAD..=SPAN + PAD)
            .map(|i| self.arm_sample(start + f64::from(i) / HZ))
            .collect::<Option<Vec<_>>>()?;
        let poles = [PAD, PAD + SPAN].map(|k| samples[k as usize].hands[l].middle);
        let end = start + f64::from(SPAN) / HZ;
        let mut path = Vec::with_capacity(samples.len());
        for swivel in [0., if l == 0 { -0.05 } else { 0.05 }] {
            let guide = Bridge {
                start,
                end,
                poles,
                guide: Guide::Transfer(swivel),
            };
            path.clear();
            for s in &samples {
                let base = s.hands[l];
                let Some(next) = guide.at(l, s.time, &s.profile, base) else {
                    break;
                };
                if s.time > start
                    && s.time < end
                    && (self.count_in.is_active(s.time) || !self.accepts_arm(s, l, next))
                {
                    break;
                }
                path.push([base.middle, next.middle]);
            }
            if path.len() != samples.len() {
                continue;
            }
            let peak = |i| {
                path[PAD as usize - 1..=(PAD + SPAN) as usize]
                    .windows(3)
                    .map(|w| turn(w[0][i], w[1][i], w[2][i]))
                    .fold(0., f64::max)
            };
            if peak(1) <= 0.5 * peak(0) && preserves_motion(&path) {
                return Some(guide);
            }
        }
        None
    }

    pub(super) fn ease_tom_transfers(&mut self) {
        let mut candidates: Vec<_> = self
            .plan
            .hits
            .windows(2)
            .filter_map(|w| Some((moving_arm(&w[0], &w[1])?, w[0].time)))
            .take(24)
            .filter_map(|(l, t)| Some((self.transfer_peak(l, t)?, l, t)))
            .collect();
        candidates.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (_, l, t) in candidates.into_iter().take(2) {
            if let Some(guide) = self.checked_tom_transfer(l, t) {
                self.arm_bridges[l].push(guide);
                self.arm_bridges[l].sort_by(|a, b| a.start.total_cmp(&b.start));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::{crossed_swing, two_strokes};

    #[test]
    fn only_a_free_hand_during_a_fast_tom_double_is_eligible() {
        let mut a = two_strokes().plan.hits[0].clone();
        a.instrument = Instrument::TomMid;
        for side in [0, 1] {
            a.limb = Some(side);
            let mut b = a.clone();
            b.time_us += 80_000;
            assert_eq!(moving_arm(&a, &b), Some(1 - side));
            b.limb = Some(1 - side);
            assert_eq!(moving_arm(&a, &b), None);
            b.limb = a.limb;
            b.time_us = a.time_us + 74_999;
            assert_eq!(moving_arm(&a, &b), None);
            b.time_us = a.time_us + 140_001;
            assert_eq!(moving_arm(&a, &b), None);
            b.time_us = a.time_us + 100_000;
            b.piece_id = "other-tom".into();
            assert_eq!(moving_arm(&a, &b), None);
        }
    }

    #[test]
    fn the_first_solver_bin_change_cannot_displace_the_transfer_elbow() {
        let motion = crossed_swing(0.04);
        let first = motion.arm_sample(-0.165).unwrap();
        let l = 1;
        let base = first.hands[l];
        let profile = &first.profile;
        let guide = Bridge {
            start: first.time,
            end: first.time + 0.075,
            poles: [base.middle; 2],
            guide: Guide::Transfer(0.05),
        };
        let changed = base.swivel_elbow(profile.roots[l], -0.05);
        assert!(distance(base.middle, changed.middle) > 0.001);
        let at = |t| guide.at(l, t, profile, changed).unwrap();
        let next = at(first.time + 1e-7);
        assert!(distance(next.middle, base.middle) < 1e-6);
        assert_eq!(at(guide.start).middle, changed.middle);
        assert_eq!(at(guide.end).middle, changed.middle);
        for t in [guide.end - 0.003, first.time + 0.05, first.time + 1e-7] {
            let h = at(t);
            assert_eq!(h.tip, base.tip);
            assert_eq!(h.end, base.end);
            assert_eq!(h.rotation, base.rotation);
            assert!((distance(h.middle, h.end) - profile.lengths[l][1]).abs() < 1e-6);
        }
        assert_eq!(at(first.time + 1e-7).middle, next.middle);
    }
}
