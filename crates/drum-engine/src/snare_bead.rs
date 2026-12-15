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

impl Hoop {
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
