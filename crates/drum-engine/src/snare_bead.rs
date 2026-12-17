//! Simultaneous head and hoop contact on the measured acoustic snare.
use super::*;

pub(super) fn primary(plan: &PerformancePlan, hit: &Hit) -> Option<usize> {
    let events = &plan.contact_events;
    let first = events.partition_point(|e| e.time < hit.time);
    events[first..]
        .iter()
        .take_while(|e| e.time == hit.time)
        .position(|e| e.hit_id == Some(hit.id) && e.role == ContactRole::Primary)
        .map(|i| i + first)
}

// The other lane may not have been prepared yet. Reserve its next approach
// even when no corresponding Stroke exists in the track at this point.
fn release_fits(time: f64, end: f64, next: f64) -> bool {
    next - stroke_window(next - time) >= end
}

impl Motion {
    /// During a flam the closest approach need not line up with either
    /// impact. Check the two moving sticks together throughout the release.
    pub(super) fn flam_pair_valid(
        &self,
        limb: usize,
        shot: &Stroke,
        release: &Stroke,
        hoop: &Hoop,
    ) -> bool {
        let Some(profile) = &self.profile else {
            return false;
        };
        let n = ((release.end - release.time) * 4000.).ceil() as usize;
        (0..=n).all(|i| {
            let t = release.time + (release.end - release.time) * i as f64 / n as f64;
            let p = profile.turned(crate::body_motion::at(&self.body_turns, t));
            let mut hands = pose_hands(&self.evaluate_rig(t));
            hands[limb] = shot.apply(t, &p, limb, hands[limb]);
            crate::clearance::tool_pair_clearance(&p, &hands[0], &hands[1]) >= 0.003
                && hands.iter().enumerate().all(|(side, h)| {
                    let (axis, length) = stick(&p, side, h);
                    hoop.contact(h.tip, axis, length).gap >= 0.
                })
        })
    }

    /// The other hand can still be over the head when the second note
    /// lands. Give its preceding centre tap a short outward release. Never
    /// replace an existing correction or cross into another stroke.
    pub(super) fn flam_release(&self, limb: usize, hit: &Hit) -> Option<(usize, Stroke)> {
        let lane = &self.limbs[limb];
        let i = lane.partition_point(|&k| self.plan.hits[k].time < hit.time);
        let lead = &self.plan.hits[lane[i.checked_sub(1)?]];
        let time = lead.time;
        let end = time + 0.065;
        if lead.articulation != "center"
            || lead.piece_id != hit.piece_id
            || distance(lead.target, hit.target) > 1e-6
            || !(0.012..=0.045).contains(&(hit.time - time))
            || lane
                .get(i)
                .is_some_and(|&k| !release_fits(time, end, self.plan.hits[k].time))
        {
            return None;
        }
        let track = &self.strokes[limb];
        let k = track.partition_point(|s| s.end <= time);
        if track.get(k).is_some_and(|s| s.start < end) {
            return None;
        }
        let release = Stroke {
            time,
            start: time,
            end,
            axis: [1., 0., 0.],
            radians: 0.,
            shift: [0.; 3],
            velocity: lead.velocity,
            wrist_share: 0.15,
            snap: [0.; 2],
            pivot_rate: [0.; 3],
            clearance_rate: [[0.; 3]; 2],
            planted_tip: None,
            shoulder: false,
        };
        Some((k, release))
    }
}

impl Hoop {
    /// A small outward heading change gives the wrist room on the torso
    /// side. Use the shortest swing, preserving the bead and shaft contacts.
    pub(super) fn outward_pitch(
        &self,
        point: Vec3,
        axis: Vec3,
        length: f64,
        limb: usize,
    ) -> Option<(Vec3, f64, Vec3)> {
        let identity = [0., 0., 0., 1.];
        let yaw = if limb == 0 { 0.02 } else { -0.02 };
        let turned = rotate(turn(identity, self.up, yaw), axis);
        let (pivot, pitch, shift) = self.central_pitch(point, turned, length)?;
        let target = rotate(turn(identity, pivot, pitch), turned);
        let swing = cross(axis, target);
        let angle = dot(swing, swing).sqrt().atan2(dot(axis, target));
        (angle > 1e-8 && angle <= 0.42).then(|| (normalized(swing), angle, shift))
    }

    /// From the contact on the side of the bead to the axial endpoint.
    /// The shared lathe has a circular section perpendicular to the shaft.
    pub(super) fn bead_offset(&self, axis: Vec3) -> Vec3 {
        let profile = crate::stick_geometry::profile();
        let [back, radius] = profile.terminal[profile.bead_station];
        let radial = normalized(sub(self.up, mul(axis, dot(self.up, axis))));
        sub(mul(radial, radius), mul(axis, back))
    }

    /// Keep the source head point and in-plane heading. The low point of
    /// each linear taper interval occurs at an endpoint, so testing every
    /// station also excludes a second section pressing through the head.
    pub(super) fn central_pitch(
        &self,
        target: Vec3,
        axis: Vec3,
        length: f64,
    ) -> Option<(Vec3, f64, Vec3)> {
        let angle = dot(self.up, axis).clamp(-1., 1.).asin();
        let pivot = cross(axis, self.up);
        if dot(pivot, pivot) < 1e-8 {
            return None;
        }
        let pivot = normalized(pivot);
        let heading = normalized(cross(self.up, pivot));
        let at = |pitch: f64| {
            let (s, c) = pitch.sin_cos();
            let d = add(mul(heading, c), mul(self.up, s));
            let shift = self.bead_offset(d);
            (shift, self.contact(add(target, shift), d, length))
        };
        // The measured head center can be slightly off the torus axis.
        let (mut lo, mut hi) = (0., 0.08);
        for _ in 0..22 {
            let mid = 0.5 * (lo + hi);
            if at(mid).1.gap < 4e-7 {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        let (shift, contact) = at(hi);
        let taper = &crate::stick_geometry::profile().terminal;
        let head = dot(shift, self.up);
        if !(0.0..1e-6).contains(&contact.gap)
            || contact.back < taper.last()?[0]
            || contact.back >= length
            || dot(contact.normal, self.up) <= 0.
            || (hi - angle).abs() > 0.42
            || taper
                .iter()
                .any(|&[x, r]| head + x * hi.sin() < r * hi.cos() - 1e-10)
        {
            return None;
        }
        Some((pivot, hi - angle, shift))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leading_flam_release_reserves_the_next_approach_before_lane_preparation() {
        assert!(!release_fits(1., 1.065, 1.080));
        assert!(!release_fits(1., 1.065, 1.120));
        assert!(release_fits(1., 1.065, 1.130));
        assert!(release_fits(1., 1.065, 1.335));
    }

    #[test]
    fn outward_swing_is_mirrored_and_keeps_both_contacts() {
        let rim = Hoop {
            center: [0., -0.003, 0.],
            up: [0., 1., 0.],
            radius: 0.1778,
            tube: 0.007,
        };
        let d = normalized([0., 0.21, -1.]);
        for limb in [0, 1] {
            let (pivot, angle, tip) = rim.outward_pitch([0.; 3], d, 0.415, limb).unwrap();
            let axis = rotate(turn([0., 0., 0., 1.], pivot, angle), d);
            assert_eq!(axis[0] < 0., limb == 0);
            assert!(distance(tip, rim.bead_offset(axis)) < 1e-9);
            assert!((0.0..1e-6).contains(&rim.contact(tip, axis, 0.415).gap));
        }
    }

    #[test]
    fn central_contact_uses_bead_surface_with_the_original_heading_and_length() {
        for tilt in [-0.12_f64, 0., 0.18] {
            let up = [0., tilt.cos(), tilt.sin()];
            let rim = Hoop {
                center: mul(up, -0.003),
                up,
                radius: 0.1778,
                tube: 0.007,
            };
            let target = [0.00028, 0., 0.];
            let d = normalized(add([1., 0., 0.], mul(up, 0.21)));
            let (pivot, angle, shift) = rim.central_pitch(target, d, 0.415).unwrap();
            let axis = rotate(turn([0., 0., 0., 1.], pivot, angle), d);
            let tip = add(target, shift);
            assert!(distance(sub(tip, rim.bead_offset(axis)), target) < 1e-9);
            let c = rim.contact(tip, axis, 0.415);
            assert!(c.gap >= 0. && c.gap < 1e-6);
            assert!((0.18..0.20).contains(&c.back));
            assert!(distance(tip, target) > 0.014);
            assert!(rim.central_pitch(target, up, 0.415).is_none());
            assert!(rim.central_pitch(target, d, 0.10).is_none());
        }
    }
}
