//! At the start of forearm roll the shoulder can already be at its limit.
//! Keep that pose, then let the elbow follow through as the wrist descends.
use super::{
    add, crash_to_snare, distance, lerp, mul, smooth, sub, two_bone_lengths, Bridge, Guide,
    HandSolution, Motion, RigProfile, Vec3,
};

const HZ: f64 = 3840.;
const FRAME: i32 = 32; // 1/120 s
const END: i32 = 8 * FRAME;

impl Bridge {
    pub(super) fn follow_at(
        self,
        time: f64,
        p: &RigProfile,
        base: HandSolution,
    ) -> Option<HandSolution> {
        // Leave 1/480 s for the constrained turn. Carry the elbow furthest
        // at 1/80 s, then let the pole return gently to the original arc.
        let peak = self.start + 1. / 96.;
        let fade = smooth(
            ((time - self.start) / (peak - self.start)).min((self.end - time) / (self.end - peak)),
        );
        let pole = add(base.middle, mul(sub(self.poles[0], self.poles[1]), fade));
        let (middle, end) =
            two_bone_lengths(p.roots[0], base.end, sub(pole, p.roots[0]), p.lengths[0]);
        (distance(end, base.end) < 1e-7).then_some(HandSolution { middle, ..base })
    }
}

// A lower reversal on the 120 Hz grid can hide a faster motion between
// frames. Compare all sampled phases, including both joins of the guide.
pub(super) fn preserves_motion(path: &[[Vec3; 2]]) -> bool {
    [1, 4, 8, 16, 32, 64, 128].into_iter().all(|n| {
        let peak = |i| {
            let step = path
                .windows(n + 1)
                .map(|w| distance(w[0][i], w[n][i]))
                .fold(0., f64::max);
            let turn = path
                .windows(2 * n + 1)
                .map(|w| distance(add(w[0][i], w[2 * n][i]), mul(w[n][i], 2.)))
                .fold(0., f64::max);
            (step, turn)
        };
        let (step, turn) = peak(0);
        let (next_step, next_turn) = peak(1);
        next_step <= step && next_turn <= turn
    })
}

impl Motion {
    fn crash_follow(&self, time: f64) -> Option<Bridge> {
        let start = time + 1. / 480.;
        let end = time + END as f64 / HZ;
        let right = &self.limbs[1];
        let i = right.partition_point(|&id| self.plan.hits[id].time <= start);
        if right
            .get(i)
            .is_some_and(|&id| self.plan.hits[id].time < end)
            || self.arm_bridges[0]
                .iter()
                .any(|b| b.start < end && b.end > start)
        {
            return None;
        }
        let frame = FRAME as f64 / HZ;
        let before = self.arm_sample(time - frame)?.hands[0].middle;
        let at = self.arm_sample(time)?.hands[0].middle;
        let after = self.arm_sample(time + frame)?.hands[0].middle;
        let chord = lerp(before, after, 0.5);
        let delta = distance(at, chord);
        if delta < 0.010 {
            return None;
        }
        Some(Bridge {
            start,
            end,
            poles: [at, lerp(at, chord, (0.015 / delta).min(1.))],
            guide: Guide::Follow,
        })
    }

    fn checked_crash_follow(&self, time: f64, bridge: Bridge) -> Option<Bridge> {
        let mut path = Vec::with_capacity((3 * END + 1) as usize);
        for i in -END..=2 * END {
            let t = time + i as f64 / HZ;
            let s = self.arm_sample(t)?;
            let hand = s.hands[0];
            let moved = bridge.at(0, t, &s.profile, hand)?;
            if t > bridge.start
                && t < bridge.end
                && (self.count_in.is_active(t) || !self.accepts_arm(&s, 0, moved))
            {
                return None;
            }
            path.push([hand.middle, moved.middle]);
        }
        let reversal = |i| {
            let point = |j: i32| path[(END + j) as usize][i];
            distance(add(point(-FRAME), point(FRAME)), mul(point(0), 2.))
        };
        (reversal(1) <= 0.85 * reversal(0) && preserves_motion(&path)).then_some(bridge)
    }

    pub(super) fn ease_crash_follow(&mut self) {
        let times: Vec<_> = self.limbs[0]
            .windows(2)
            .filter_map(|w| {
                let a = &self.plan.hits[w[0]];
                let b = &self.plan.hits[w[1]];
                if !crash_to_snare(a, b) {
                    return None;
                }
                let first = self.forearm_roll.partition_point(|s| s.0 < a.time + 0.05);
                self.forearm_roll[first..]
                    .windows(2)
                    .take_while(|w| w[1].0 + END as f64 / HZ <= b.time - 0.05)
                    .find(|w| w[0].1[0] == 0. && w[1].1[0] > 0.)
                    .map(|w| w[1].0)
            })
            .take(16)
            .collect();
        let mut attempts = 0;
        for time in times {
            let Some(bridge) = self.crash_follow(time) else {
                continue;
            };
            if let Some(bridge) = self.checked_crash_follow(time, bridge) {
                self.arm_bridges[0].push(bridge);
                self.arm_bridges[0].sort_by(|a, b| a.start.total_cmp(&b.start));
            }
            attempts += 1;
            if attempts == 2 {
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::crossed_swing;

    #[test]
    fn a_quieter_frame_cannot_hide_a_sharper_turn_between_frames() {
        let mut path: Vec<_> = (0..=3 * END)
            .map(|i| {
                let x = (i as f64 / 32.).sin();
                [[x, 0., 0.], [x * 0.9, 0., 0.]]
            })
            .collect();
        assert!(preserves_motion(&path));
        path[33][1][1] = 0.001;
        assert!(!preserves_motion(&path));
    }

    #[test]
    fn elbow_follow_leaves_the_wrist_tool_and_both_joins_in_place() {
        let mut motion = crossed_swing(0.04);
        let start = -0.15;
        let end = start + 1. / 15. - 1. / 480.;
        let times = [start, start + 1. / 96., -0.105, end];
        let before = times.map(|t| motion.evaluate_rig(t));
        motion.arm_bridges[0].push(Bridge {
            start,
            end,
            poles: [[0.012, 0., 0.], [0.; 3]],
            guide: Guide::Follow,
        });
        for (i, &t) in times.iter().enumerate().rev() {
            let pose = motion.evaluate_rig(t);
            if t == start || t == end {
                assert_eq!(before[i], pose);
            } else {
                assert_ne!(&before[i][3..6], &pose[3..6]);
                assert_eq!(&before[i][..3], &pose[..3]);
                assert_eq!(&before[i][6..], &pose[6..]);
            }
            assert_eq!(pose, motion.evaluate_rig(t));
        }
    }
}
