//! Absolute-time, tip-supported travel between accepted side-stick strokes.
use super::*;
use crate::rig::HandSolution;

/// The closest point on the entire stick can be near the tip, several
/// hundred millimetres from the part that must produce a cross-stick.
pub(super) struct ButtContact {
    contact: Contact,
    grip: f64,
    bead_limit: Option<f64>,
}

impl Hoop {
    pub(super) fn butt_contact(
        &self,
        head: Vec3,
        tip: Vec3,
        axis: Vec3,
        length: f64,
    ) -> ButtContact {
        let stick = crate::stick_geometry::profile();
        let grip = (length - stick.butt_length).max(0.);
        let [bead, r0] = stick.terminal[stick.bead_station];
        let [shaft, r1] = *stick.terminal.last().unwrap();
        // If the bead supports the tool and the shoulder lies over the
        // head, the underside must rise by at least r1-r0 across shaft-bead.
        // Past the shoulder it rises at sin(pitch) per axial metre. Even
        // the *top* of the hoop cannot reach beyond this station. This
        // conditional bound does not certify hand clearance or change a pose.
        let lip = self.tube + dot(sub(self.center, head), self.up);
        let min_sine = (r1 - r0) / (shaft - bead).hypot(r1 - r0);
        let bead_limit = (min_sine > 0. && lip >= 0.).then(|| shaft + lip / min_sine);
        ButtContact {
            contact: self.contact_from(tip, axis, length, grip),
            grip,
            bead_limit,
        }
    }
}

impl ButtContact {
    pub(super) fn inspect(&self, head_error: f64, whole_gap: f64) -> (bool, serde_json::Value) {
        let c = &self.contact;
        let status = if head_error > 1e-6 {
            "headMiss"
        } else if whole_gap < -1e-6 || c.gap < -1e-6 {
            "hoopOverlap"
        } else if c.gap > 1e-6 || whole_gap > 1e-6 {
            "buttClear"
        } else if c.back < 0.020 {
            "tooNearTip"
        } else {
            "contact"
        };
        let details = serde_json::json!({
            "status": status, "gripFromTipMeters": self.grip,
            "beadGripLimitMeters": self.bead_limit,
            "gapMeters": c.gap, "distanceFromTipMeters": c.back,
            "hoopPoint": c.hoop, "stickPoint": c.stick, "normal": c.normal,
        });
        (status == "contact", details)
    }
}

pub(crate) struct Hold {
    start: f64,
    end: f64,
    tip: Vec3,
    hands: [HandSolution; 2],
    axis: Vec3,
    lift: f64,
}

impl Hold {
    fn sample(&self, t: f64, p: &RigProfile, limb: usize) -> HandSolution {
        let u = smooth((t - self.start) / (self.end - self.start));
        let [a, b] = self.hands;
        let q = grip_transfer::mix(a.rotation, b.rotation, u);
        let duration = self.end - self.start;
        let phase = (t - self.start).min(self.end - t) / (0.12_f64.min(duration * 0.5));
        let rotation = turn(q, self.axis, self.lift * smooth(phase));
        let wrist = sub(self.tip, p.offset(limb, rotation));
        let root = p.roots[limb];
        let pole = sub(lerp(a.middle, b.middle, u), root);
        let (middle, end) = two_bone_lengths(root, wrist, pole, p.lengths[limb]);
        HandSolution {
            middle,
            end,
            tip: add(end, p.offset(limb, rotation)),
            rotation,
            reachable: distance(end, wrist) < 1e-6,
        }
    }
}

impl Motion {
    fn planted_at(&self, limb: usize, t: f64) -> bool {
        let lane = &self.strokes[limb];
        let index = lane.partition_point(|s| s.time < t);
        lane.get(index)
            .is_some_and(|s| s.time == t && s.planted_tip.is_some())
    }
    pub(crate) fn side_hold(&self, limb: usize, t: f64, p: &RigProfile) -> Option<HandSolution> {
        let holds = &self.side_holds[limb];
        let i = holds.partition_point(|h| h.end <= t);
        holds
            .get(i)
            .filter(|h| h.start < t)
            .map(|h| h.sample(t, p, limb))
    }

    pub(crate) fn prepare_side_holds(&mut self, times: &[f64]) {
        let (Some(profile), Some(ctx)) = (&self.profile, &self.equipment) else {
            return;
        };
        let policy = self.requested_grip_profile.as_ref().unwrap_or(profile);
        for limb in 0..2 {
            for indices in self.limbs[limb].windows(2) {
                let a = &self.plan.hits[indices[0]];
                let b = &self.plan.hits[indices[1]];
                let (start, end) = (a.time, b.time);
                if a.articulation != "sideStick"
                    || b.articulation != "sideStick"
                    || a.piece_id != b.piece_id
                    || !(0.09..=0.65).contains(&(end - start))
                    || distance(a.target, b.target) > 1e-6
                    || !self.planted_at(limb, start)
                    || !self.planted_at(limb, end)
                {
                    continue;
                }
                let Some(piece) = self.plan.kit.iter().find(|p| p.id == a.piece_id) else {
                    continue;
                };
                let Some(hoop) = Hoop::measured(piece) else {
                    continue;
                };
                let up = hoop.up;
                let hands = [start, end].map(|t| pose_hands(&self.evaluate_rig(t))[limb]);
                let d = crate::rig::rotate(hands[0].rotation, [0., 0., -1.]);
                let axis = normalized(cross(d, up));
                let safe = |hold: &Hold, t: f64| {
                    if self.count_in.is_active(t)
                        || self.contact_piece_at(limb, t) != Some(a.piece_id.as_str())
                    {
                        return false;
                    }
                    let p = profile.turned(crate::body_motion::at(&self.body_turns, t));
                    let h = hold.sample(t, &p, limb);
                    if !h.reachable
                        || !policy.hand_orientation_policy_valid(limb, h.rotation)
                        || !crate::posture::anatomical_violation_valid(
                            crate::posture::anatomical_violation(&p, limb, h.tip, &h),
                        )
                        || crate::clearance::upper_body_core(&p, limb, &h).minimum() < 0.001
                    {
                        return false;
                    }
                    let c = crate::equipment_motion::assess_stroke(
                        &p,
                        limb,
                        &h,
                        ctx,
                        Some(&a.piece_id),
                        false,
                    );
                    let (axis, length) = stick(&p, limb, &h);
                    if c.body < 0.
                        || c.physical_tool < -1e-7
                        || hoop.contact(h.tip, axis, length).gap < 0.
                    {
                        return false;
                    }
                    let mut pair = pose_hands(&self.evaluate_rig(t));
                    pair[limb] = h;
                    crate::clearance::tool_pair_clearance(&p, &pair[0], &pair[1]) >= 0.003
                };
                let i = times.partition_point(|t| *t <= start);
                let j = times.partition_point(|t| *t < end);
                let n = ((end - start) * 400.).ceil() as usize;
                for lift in [0.065, 0.035] {
                    let hold = Hold {
                        start,
                        end,
                        tip: a.target,
                        hands,
                        axis,
                        lift,
                    };
                    if (1..n).all(|k| safe(&hold, start + (end - start) * k as f64 / n as f64))
                        && times[i..j].iter().all(|t| safe(&hold, *t))
                    {
                        self.side_holds[limb].push(hold);
                        break;
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snare() -> Hoop {
        Hoop {
            center: [0., -0.003, 0.],
            up: [0., 1., 0.],
            radius: 0.1778,
            tube: 0.007,
        }
    }

    #[test]
    fn the_same_bead_and_hoop_tangency_can_fall_on_either_side_of_the_grip() {
        let rim = snare();
        let head = [-0.034, 0., 0.];
        // Independent 2D tangency from the supported bead to the far lip.
        let span = rim.radius - head[0];
        let angle =
            ((rim.tube + 0.006 - 0.00465) / span.hypot(0.003)).asin() - 0.003_f64.atan2(span);
        let axis = [angle.cos(), angle.sin(), 0.];
        let tip = add(head, rim.bead_offset(axis));
        let expected_back = 0.014 + span * angle.cos() - 0.003 * angle.sin();
        let whole = rim.contact(tip, axis, 0.415);
        assert!(whole.gap.abs() < 1e-8);
        let fixed = rim.butt_contact(head, tip, axis, 0.415);
        assert!((fixed.bead_limit.unwrap() - 0.23597413).abs() < 1e-8);
        assert!(fixed.contact.gap > 0.07);
        assert!((fixed.contact.back - 0.310).abs() < 1e-8);
        let (dual, details) = fixed.inspect(0., whole.gap);
        assert!(!dual);
        assert_eq!(details["status"], "buttClear");

        // A different physical tool can have the grip ahead of that contact.
        let short = rim.butt_contact(head, tip, axis, 0.305);
        assert!(short.contact.gap.abs() < 1e-8);
        assert!((short.contact.back - expected_back).abs() < 1e-8);
        assert!(short.inspect(0., whole.gap).0);
        assert_eq!(short.inspect(0.001, whole.gap).1["status"], "headMiss");
        assert_eq!(short.inspect(0., -0.001).1["status"], "hoopOverlap");
    }

    #[test]
    fn butt_query_includes_the_end_cap_and_excludes_a_near_tip_approach() {
        let rim = snare();
        let tip = [0.1469, 0., 0.];
        let axis = [0.26_f64.cos(), 0.26_f64.sin(), 0.];
        let whole = rim.contact(tip, axis, 0.415);
        let butt = rim.butt_contact(tip, tip, axis, 0.415);
        assert!(whole.back < 0.04 && whole.gap.abs() < 0.002);
        assert!(butt.contact.gap > 0.25);
        assert!((distance(butt.contact.stick, butt.contact.hoop) - butt.contact.gap).abs() < 1e-8);

        // The cap faces down and spans the top of the hoop.
        let tip = [rim.radius + 0.002, 0.28, 0.];
        let cap = rim.butt_contact(tip, tip, [0., -1., 0.], 0.26);
        assert!((cap.contact.back - 0.26).abs() < 1e-8);
        assert!((cap.contact.gap - 0.016).abs() < 1e-8);
    }

    #[test]
    fn pivot_keeps_the_tip_still_and_follows_the_elbow_arc_in_either_direction() {
        let p = RigProfile::primitive();
        let root = p.roots[0];
        let end = add(root, [0., -0.32, 0.2]);
        let rotation = [0., 0., 0., 1.];
        let tip = add(end, p.offset(0, rotation));
        let hand = HandSolution {
            middle: two_bone_lengths(root, end, p.bend_poles[0], p.lengths[0]).0,
            end,
            tip,
            rotation,
            reachable: true,
        };
        let hold = Hold {
            start: 0.5,
            end: 1.025,
            tip,
            hands: [hand; 2],
            axis: [1., 0., 0.],
            lift: 0.065,
        };
        for t in [0.5, 1.025, 0.763, 0.520, 1.015, 0.763] {
            let h = hold.sample(t, &p, 0);
            assert!(h.reachable);
            assert!(distance(h.tip, tip) < 1e-8);
            assert!((distance(root, h.middle) - p.lengths[0][0]).abs() < 1e-8);
            assert!((distance(h.middle, h.end) - p.lengths[0][1]).abs() < 1e-8);
            if t == 0.763 {
                assert!(distance(h.end, end) > 0.01);
            }
            if t == hold.start || t == hold.end {
                assert!(distance(h.end, end) < 1e-8);
            }
        }
    }
}
