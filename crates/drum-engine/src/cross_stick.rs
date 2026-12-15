//! A supported bead is the hinge. The ringing part of the stick is the
//! shaft behind the player's fingers. Keep the grip through a whole run.
use super::*;
use crate::clearance;

const REBOUND: f64 = 0.055;
const REBOUND_TIME: f64 = 0.065;
const MAX_LIFT: f64 = 0.08;

// Keep the shaft moving between taps. A slow phrase has time for a
// higher arc. Ease out of the impact without parking at the top while
// preserving the quick release before ordinary snare strokes.
fn lift(distance_to_hit: f64, half_gap: f64) -> f64 {
    let p = (distance_to_hit / half_gap).min(1.);
    let arc = p * (2. - p);
    let height = (REBOUND * half_gap / REBOUND_TIME).min(MAX_LIFT);
    let extra = (half_gap / (2. * REBOUND_TIME) - 1.).clamp(0., 0.8);
    height * arc * (1. + extra * (1. - arc))
}

// The rear shaft gets longer during the slide. The player's own hand is
// the attachment, but neither forearm nor the opposite hand may cross it.
fn clears_arms(p: &RigProfile, limb: usize, hands: &[HandSolution; 2]) -> bool {
    let (butt, tip) = crate::equipment_motion::stick_segment(p, limb, &hands[limb]);
    let width = crate::stick_geometry::profile().terminal.last().unwrap()[1];
    let clear = |(a, b, r)| clearance::segment_distance(butt, tip, a, b) >= width + r;
    hands.iter().enumerate().all(|(i, h)| {
        let [upper, lower] = clearance::core_arm_radii(p, i);
        clear((p.roots[i], h.middle, upper))
            && clear((h.middle, h.end, lower))
            && (limb == i || clear(clearance::hand_volume(p, i, h)))
    })
}

pub(crate) struct CrossStick {
    start: f64,
    end: f64,
    times: Vec<f64>,
    hoop: Hoop,
    support: Vec3,
    rotation: Quat,
    pivot: Vec3,
    grip: f64,
    swivel: f64,
}

impl CrossStick {
    fn sample(&self, p: &RigProfile, limb: usize, time: f64, base: HandSolution) -> HandSolution {
        let first = self.times[0];
        let last = *self.times.last().unwrap();
        let transition = ((time - self.start) / (first - self.start - 0.06))
            .min((self.end - time) / (self.end - last - 0.06));
        let weight = smooth(transition);
        // Strike at a non-zero speed and leave immediately. Join short
        // rebounds at their shared apex with zero angular velocity.
        let k = self.times.partition_point(|&t| t < time);
        let (distance_to_hit, window) = match (k.checked_sub(1), self.times.get(k)) {
            (Some(i), Some(&next)) => (
                (time - self.times[i]).min(next - time),
                (next - self.times[i]) * 0.5,
            ),
            _ => ((first - time).max(time - last), REBOUND_TIME),
        };
        let q = turn(self.rotation, self.pivot, lift(distance_to_hit, window));
        let direction = rotate(q, [0., 0., -1.]);
        let tip = add(self.support, self.hoop.bead_offset(direction));
        let wrist = sub(
            tip,
            rotate(q, add(p.grip_offsets[limb], [0., 0., self.grip])),
        );
        let root = p.roots[limb];
        let rotation = grip_transfer::mix(base.rotation, q, weight);
        let slide = (p.tip_offsets[limb][2] - self.grip) * weight;
        let offset = sub(p.offset(limb, rotation), rotate(rotation, [0., 0., slide]));
        let arm = lerp(base.end, wrist, weight);
        let pole = lerp(
            sub(base.middle, root),
            mul(normalized(p.bend_poles[limb]), p.lengths[limb][0]),
            weight,
        );
        let (middle, end) = two_bone_lengths(root, arm, pole, p.lengths[limb]);
        HandSolution {
            middle,
            end,
            tip: add(end, offset),
            rotation,
            reachable: distance(arm, end) < 1e-6,
        }
        .swivel_elbow(root, weight * self.swivel)
    }
}

impl Motion {
    fn active_cross_stick(&self, limb: usize, time: f64) -> Option<&CrossStick> {
        let track = &self.cross_sticks[limb];
        let i = track.partition_point(|s| s.end <= time);
        track.get(i).filter(|s| time > s.start)
    }

    pub(super) fn cross_stick_support(&self, limb: usize, time: f64) -> Option<Vec3> {
        self.active_cross_stick(limb, time).map(|s| s.support)
    }

    pub(crate) fn cross_stick_at(
        &self,
        limb: usize,
        time: f64,
        p: &RigProfile,
        base: HandSolution,
    ) -> HandSolution {
        self.active_cross_stick(limb, time)
            .map_or(base, |s| s.sample(p, limb, time, base))
    }

    fn cross_stick_safe(&self, s: &CrossStick, limb: usize, time: f64) -> bool {
        if self.count_in.is_active(time) {
            return false;
        }
        let profile = self.profile.as_ref().unwrap();
        let policy = self.requested_grip_profile.as_ref().unwrap_or(profile);
        let p = profile.turned(crate::body_motion::at(&self.body_turns, time));
        let mut hands = pose_hands(&self.evaluate_rig(time));
        let hand = s.sample(&p, limb, time, hands[limb]);
        hands[limb] = hand;
        if !policy.hand_orientation_policy_valid(limb, hand.rotation)
            || !crate::posture::anatomical(&p, limb, hand.tip, &hand)
            || clearance::upper_body_core(&p, limb, &hand).minimum() < 0.001
            || clearance::tool_pair_clearance(&p, &hands[0], &hands[1]) < 0.003
            || !clears_arms(&p, limb, &hands)
        {
            return false;
        }
        let c = crate::equipment_motion::assess_hand(
            &p,
            limb,
            &hand,
            self.equipment.as_ref().unwrap(),
            self.contact_piece_at(limb, time),
        );
        let (axis, length) = stick(&p, limb, &hand);
        c.body >= 0. && c.physical_tool >= -1e-7 && s.hoop.contact(hand.tip, axis, length).gap >= 0.
    }

    fn find_cross_stick(
        &self,
        limb: usize,
        start: f64,
        end: f64,
        indices: &[usize],
        mixed: bool,
        times: &[f64],
    ) -> Option<CrossStick> {
        let first = &self.plan.hits[indices[0]];
        let piece = self.plan.kit.iter().find(|p| p.id == first.piece_id)?;
        let hoop = Hoop::measured(piece)?;
        let profile = self.profile.as_ref()?;
        let [x, y, extension] = profile.tip_offsets[limb];
        if x != 0. || y != 0. || extension < 0.20 {
            return None;
        }
        let length = extension + crate::stick_geometry::profile().butt_length;
        let side = if limb == 0 { -1. } else { 1. };
        let center = crate::contact::surface(piece).0;
        let identity = [0., 0., 0., 1.];
        let strikes: Vec<_> = indices.iter().map(|&j| self.plan.hits[j].time).collect();
        let i = times.partition_point(|&t| t <= start);
        let j = times.partition_point(|&t| t < end);
        let count = ((end - start) * 400.).ceil() as usize;
        let mut blocked_at = None;
        // Approach the far edge on a longer chord first. More shaft
        // over the head allows a shorter slide without putting the
        // player's fingers on the rim. Keep the old, shorter chords
        // available when reach or taper clearance is limiting.
        for (radius, sector, yaw, gap) in [
            (1., 7. * PI / 24., 0.93, 0.05),
            (0.8, PI / 3., 0.97, 0.04),
            (1., PI / 4., 1.12, 0.04),
            (1., PI / 4., 1.17, 0.04),
            (1., PI / 4., 1.22, 0.04),
        ] {
            // A neighbouring normal stroke can leave the upper arm
            // against the torso. Allow an inward support for that
            // transfer while keeping isolated runs at the edge.
            if radius < 1. && !mixed {
                continue;
            }
            let spin = turn(identity, hoop.up, side * sector);
            let support = add(center, mul(rotate(spin, sub(first.target, center)), radius));
            let toward = normalized(sub(center, support));
            let heading = rotate(turn(identity, hoop.up, side * yaw), toward);
            let Some((pivot, pitch, shift)) = hoop.central_pitch(support, heading, length) else {
                continue;
            };
            let direction = rotate(turn(identity, pivot, pitch), heading);
            // Check every taper station at maximum rebound. At a
            // shallower angle the limiting station is behind the bead
            // and was already checked by central_pitch at contact.
            let raised = rotate(turn(identity, pivot, pitch + MAX_LIFT), heading);
            let height = dot(hoop.bead_offset(raised), hoop.up);
            let (sin, cos) = (pitch + MAX_LIFT).sin_cos();
            if crate::stick_geometry::profile()
                .terminal
                .iter()
                .any(|&[x, r]| height + x * sin < r * cos - 1e-10)
            {
                continue;
            }
            let contact = hoop.contact(add(support, shift), direction, length);
            let grip = contact.back - gap;
            if !(0.08..=0.19).contains(&grip) || extension - grip < 0.12 {
                continue;
            }
            let back = [0., 0., -1.];
            let swing = cross(back, direction);
            let aligned = turn(
                identity,
                normalized(swing),
                dot(swing, swing).sqrt().atan2(dot(back, direction)),
            );
            for roll in [1.125, 1., 0.875, 1.25] {
                let rotation = turn(aligned, direction, -side * roll);
                for swivel in [0., -0.15, 0.15, 0.30, -0.30] {
                    let s = CrossStick {
                        start,
                        end,
                        times: strikes.clone(),
                        hoop,
                        support,
                        rotation,
                        pivot,
                        grip,
                        swivel: -side * swivel,
                    };
                    // A bad return path is often common to several
                    // swivels. Probe the last failed frame first. Every
                    // accepted candidate still visits every sample.
                    let retry = blocked_at;
                    let mut safe = |t| {
                        let valid = self.cross_stick_safe(&s, limb, t);
                        if !valid {
                            blocked_at = Some(t);
                        }
                        valid
                    };
                    if retry.is_none_or(&mut safe)
                        && strikes.iter().copied().all(&mut safe)
                        && (1..count)
                            .all(|k| safe(start + (end - start) * (k as f64 / count as f64)))
                        && times[i..j].iter().copied().all(safe)
                    {
                        return Some(s);
                    }
                }
            }
        }
        None
    }

    pub(crate) fn prepare_cross_sticks(&mut self, times: &[f64]) {
        for limb in 0..2 {
            let lane = &self.limbs[limb];
            let mut i = 0;
            while i < lane.len() {
                let first = &self.plan.hits[lane[i]];
                if first.articulation != "sideStick" {
                    i += 1;
                    continue;
                }
                let mut last = first;
                let mut j = i + 1;
                while let Some(&index) = lane.get(j) {
                    let h = &self.plan.hits[index];
                    if h.articulation != "sideStick"
                        || h.piece_id != first.piece_id
                        || distance(h.target, first.target) > 1e-6
                        || !(0.09..=0.65).contains(&(h.time - last.time))
                    {
                        break;
                    }
                    last = h;
                    j += 1;
                }
                let duration = |k: usize, t: f64| {
                    lane.get(k).map_or(0.36, |&id| {
                        let hit = &self.plan.hits[id];
                        let gap = (t - hit.time).abs();
                        // Preserve the other stroke's attack/rebound.
                        // Separate side-stick runs reserve both slides.
                        if hit.articulation == "sideStick" {
                            (gap * 0.49).min(0.36)
                        } else {
                            (gap - 0.09).min(0.42)
                        }
                    })
                };
                let (pre, post) = (
                    duration(i.wrapping_sub(1), first.time),
                    duration(j, last.time),
                );
                if pre.min(post) >= 0.18 {
                    let mixed = [lane.get(i.wrapping_sub(1)), lane.get(j)]
                        .into_iter()
                        .flatten()
                        .any(|&id| self.plan.hits[id].articulation != "sideStick");
                    if let Some(s) = self.find_cross_stick(
                        limb,
                        first.time - pre,
                        last.time + post,
                        &lane[i..j],
                        mixed,
                        times,
                    ) {
                        let piece = self
                            .plan
                            .kit
                            .iter()
                            .find(|p| p.id == first.piece_id)
                            .unwrap();
                        let scale =
                            piece.geometry.as_ref().unwrap().reference_radius / piece.radius;
                        for &index in &lane[i..j] {
                            let hit = &self.plan.hits[index];
                            let event = bead::primary(&self.plan, hit).expect("snare contact");
                            let e = &mut self.plan.contact_events[event];
                            e.tool_part = ToolPart::StickBead;
                            e.local_point = mul(sub(s.support, piece.position), scale);
                        }
                        self.cross_sticks[limb].push(s);
                    }
                }
                i = j;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rebound_keeps_rising_until_the_shared_apex_and_respects_the_taper_limit() {
        for gap in [0.09, 0.13, 0.26, 0.525, 0.65] {
            let half = 0.5 * gap;
            let mut previous = lift(0., half);
            assert_eq!(previous, 0.);
            for i in 1..=100 {
                let angle = lift(half * i as f64 / 100., half);
                assert!(previous < angle && angle <= MAX_LIFT);
                previous = angle;
            }
            assert!(lift(half, half) - lift(half - 1e-5, half) < 1e-8);
        }
    }
}
