//! Continue a turn through compatible torso knots after both hands have
//! settled on their routes. Keep the wrist, grip, contact and feet fixed.
use super::{clearance_arc::packed, distance, sub, two_bone_lengths, Motion, RigProfile, PRE_ROLL};
use crate::{
    body_motion::{at, STEP},
    rig::HandSolution,
};

pub(super) struct Arms {
    pub yaw: f64,
    pub profile: RigProfile,
    pub hands: [Option<HandSolution>; 2],
}

// A harmonic mean gives the common tangent of two monotone cubic pieces
// on the uniform facing grid. Holds, reversals and ends come to rest.
fn tangents(yaws: &[f64]) -> Vec<f64> {
    let mut out = vec![0.; yaws.len()];
    for (i, keys) in yaws.windows(3).enumerate() {
        let a = keys[1] - keys[0];
        let b = keys[2] - keys[1];
        if a * b > 0. {
            out[i + 1] = 2. * a * b / (a + b);
        }
    }
    out
}

fn carry(slopes: &[f64], time: f64) -> f64 {
    let frame = ((time + PRE_ROLL) / STEP).max(0.);
    let i = frame.floor() as usize;
    if i.saturating_add(1) >= slopes.len() {
        return 0.;
    }
    let t = frame - i as f64;
    t * (1. - t) * ((1. - t) * slopes[i] - t * slopes[i + 1])
}

impl Motion {
    pub(super) fn routed_arms(&self, time: f64) -> Option<Arms> {
        let yaw = at(&self.body_turns, time);
        let profile = self.profile.as_ref()?.turned(yaw);
        let controls = crate::hand_coordination::at_with_orientations(
            &self.hand_swivels,
            &self.hand_orientations,
            time,
        );
        let hands = std::array::from_fn(|limb| {
            let (tip, pitch) = self.stroke_at(limb, time);
            self.hand_solution_at(time, limb, &profile, &controls, tip, pitch)
                .map(|hand| self.apply_technique(limb, time, &profile, hand))
        });
        Some(Arms {
            yaw,
            profile,
            hands,
        })
    }

    fn continue_turn(&self, arms: &Arms, offset: f64) -> Option<Arms> {
        let yaw = arms.yaw + offset;
        let profile = self.profile.as_ref()?.turned(yaw);
        let [Some(left), Some(right)] = arms.hands else {
            return None;
        };
        let mut hands = [left, right];
        for (limb, hand) in hands.iter_mut().enumerate() {
            let root = profile.roots[limb];
            let (elbow, wrist) = two_bone_lengths(
                root,
                hand.end,
                sub(hand.middle, root),
                profile.lengths[limb],
            );
            if distance(wrist, hand.end) > 1e-9 {
                return None;
            }
            hand.middle = elbow;
        }
        Some(Arms {
            yaw,
            profile,
            hands: hands.map(Some),
        })
    }

    pub(super) fn playback_arms(&self, time: f64) -> Option<Arms> {
        let routed = self.routed_arms(time)?;
        let offset = carry(&self.turn_tangents, time);
        let mut arms = if offset != 0. {
            self.continue_turn(&routed, offset).unwrap_or(routed)
        } else {
            routed
        };
        for (l, hand) in arms.hands.iter_mut().enumerate() {
            *hand = hand.map(|h| self.at_impact(l, time, &arms.profile, h));
        }
        Some(arms)
    }

    fn turn_clear(&self, slopes: &[f64], time: f64) -> bool {
        if self.count_in.is_active(time) {
            return false;
        }
        let Some(routed) = self.routed_arms(time) else {
            return false;
        };
        let Some(arms) = self.continue_turn(&routed, carry(slopes, time)) else {
            return false;
        };
        let p = &arms.profile;
        let policy = self.requested_grip_profile.as_ref().unwrap_or(p);
        let [Some(l), Some(r)] = arms.hands else {
            return false;
        };
        let hands = [l, r].map(packed);
        for (i, hand) in hands.iter().enumerate() {
            let [a, b] = p.lengths[i];
            let reach = distance(p.roots[i], hand.end);
            if reach > a + b - 0.0005
                || reach < (a - b).abs() + 0.0005
                || !policy.hand_orientation_policy_valid(i, hand.rotation)
                || !crate::posture::anatomical_violation_valid(
                    crate::posture::anatomical_violation(p, i, hand.tip, hand),
                )
                || crate::clearance::core_penetration(p, i, hand) > 1e-6
                || crate::clearance::hand_clearance_to_limit(p, i, hand, 0.) < -1e-6
            {
                return false;
            }
        }
        let pair = crate::clearance::pair_clearance(p, &hands[0], &hands[1]);
        if pair.arms.min(pair.cross).min(pair.sticks) < 0.
            || (0..2).any(|l| crate::clearance::tool_arm_clearance(p, l, &hands) < 0.)
        {
            return false;
        }
        // Tool transforms are identical. Only body clearance can change.
        self.equipment
            .as_deref()
            .is_none_or(|ctx| self.equipment_clearance_at(time, p, &hands, ctx).body >= 0.)
    }

    pub(super) fn prepare_turns(&mut self) {
        if self.body_turns.len() < 3 {
            return;
        }
        let mut slopes = tangents(&self.body_turns);
        if slopes.iter().all(|v| *v == 0.) {
            return;
        }
        let mut grid = self.inspection_times();
        // A torso tangent changes the pole even with both wrists fixed.
        // Keep the fine probes that certified a short elbow swivel.
        for arc in self
            .clearance_arcs
            .iter()
            .chain(&self.socket_swivels)
            .flatten()
        {
            arc.extend_swivel_checks(&mut grid);
        }
        grid.sort_by(f64::total_cmp);
        grid.dedup();
        // A veto removes both tangents of the span. Recheck the earlier
        // neighbor if it lost a tangent. Each tangent can be removed once.
        let mut i = 0;
        while i + 1 < slopes.len() {
            if slopes[i] != 0. || slopes[i + 1] != 0. {
                let start = i as f64 * STEP - PRE_ROLL;
                let a = grid.partition_point(|&t| t <= start);
                let b = grid.partition_point(|&t| t < start + STEP);
                let clear = |t| self.turn_clear(&slopes, t);
                if !grid[a..b].iter().copied().all(clear)
                    || !(1..40).all(|j| clear(start + STEP * j as f64 / 40.))
                {
                    let back = slopes[i] != 0.;
                    slopes[i] = 0.;
                    slopes[i + 1] = 0.;
                    if back && i > 0 {
                        i -= 1;
                        continue;
                    }
                }
            }
            i += 1;
        }
        self.turn_tangents = slopes;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::phrase_tests::reference_native_phrase;

    #[test]
    fn turns_keep_monotone_knots_and_continue_through_them() {
        let path = [-0.03, -0.027, 0., 0.001, -0.012, -0.012, -0.018, -0.02];
        let slopes = tangents(&path);
        let yaw = |t| at(&path, t) + carry(&slopes, t);
        for (i, &key) in path.iter().enumerate() {
            let time = i as f64 * STEP - PRE_ROLL;
            assert!((yaw(time) - key).abs() < 1e-12);
            let h = STEP * 1e-6;
            let incoming = (yaw(time) - yaw(time - h)) / h;
            let outgoing = (yaw(time + h) - yaw(time)) / h;
            assert!((incoming - outgoing).abs() < 3e-6);
            assert!((outgoing * STEP - slopes[i]).abs() < 1e-6);
            if let Some(&next) = path.get(i + 1) {
                for j in 0..80 {
                    let sample = yaw(time + STEP * j as f64 / 80.);
                    assert!((key.min(next) - 1e-12..=key.max(next) + 1e-12).contains(&sample));
                }
            }
        }
        assert!(slopes[1] > 0. && slopes[2] > 0. && slopes[6] < 0.);
        for i in [0, 3, 4, 5, 7] {
            assert_eq!(slopes[i], 0.);
        }
        assert_eq!(carry(&[], 0.), 0.);
        assert_eq!(carry(&slopes, 1e20), 0.);
    }

    #[test]
    fn replay_refits_only_the_arms_around_solved_wrists() {
        let (plan, profile) = reference_native_phrase(&[
            (480, 42, 92),
            (240, 42, 67),
            (240, 38, 96),
            (240, 48, 96),
            (240, 47, 88),
            (240, 45, 108),
            (240, 51, 101),
            (240, 51, 82),
        ]);
        let mut base = Motion::with_profile(plan, profile.clone()).unwrap();
        let request = serde_json::to_string(&profile).unwrap();
        let replay =
            Motion::from_prepared_json(&base.prepared_json(), &base.plan.midi_hash, &request)
                .unwrap();
        let slopes = std::mem::take(&mut base.turn_tangents);
        assert_eq!(slopes, replay.turn_tangents);
        assert!(slopes.iter().any(|v| *v != 0.));
        let mut moved = 0;
        for i in (0..=720).rev() {
            let t = i as f64 / 240. - PRE_ROLL;
            let old = base.evaluate_rig(t);
            let new = replay.evaluate_rig(t);
            assert_eq!(&old[6..12], &new[6..12]);
            assert_eq!(&old[18..51], &new[18..51]);
            assert_eq!(&old[57..73], &new[57..73]);
            if old != new {
                moved += 1;
                let arms = replay.playback_arms(t).unwrap();
                assert!(replay.turn_clear(&slopes, t));
                for (side, hand) in arms.hands.into_iter().enumerate() {
                    let arm = hand.unwrap();
                    let [upper, lower] = profile.lengths[side];
                    assert!((distance(arms.profile.roots[side], arm.middle) - upper).abs() < 1e-8);
                    assert!((distance(arm.middle, arm.end) - lower).abs() < 1e-8);
                }
            }
        }
        assert!(moved > 0);
        let mut arms = base.routed_arms(0.).unwrap();
        for side in [0, 1] {
            let before = arms.hands;
            arms.hands[side].as_mut().unwrap().end[2] += 2.;
            assert!(base.continue_turn(&arms, 0.001).is_none());
            arms.hands = before;
            arms.hands[side] = None;
            assert!(base.continue_turn(&arms, 0.001).is_none());
            arms.hands = before;
        }
    }
}
