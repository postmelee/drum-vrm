//! Carry time on repeated hats and rides. Use the two actual contacts as
//! boundaries, including the change between a bead and a shoulder strike.
//! The arm supplies a small lift. The wrist supplies the rest of the arc.
use super::*;

#[derive(Clone, Copy)]
pub(in crate::motion) struct CymbalReturn {
    start: f64,
    end: f64,
    contacts: [HandSolution; 2],
    peak: f64,
    angle: f64,
    lift: f64,
    rates: [f64; 2],
}

fn eligible(a: &Hit, b: &Hit) -> bool {
    let gap = b.time - a.time;
    (0.075..=0.35).contains(&gap)
        && a.instrument == b.instrument
        && a.piece_id == b.piece_id
        && distance(a.target, b.target) < 0.02
        && a.articulation == b.articulation
        && matches!(
            (a.instrument, a.articulation.as_str()),
            (Instrument::Hihat, "closed" | "bow")
                | (Instrument::OpenHat, "open" | "halfOpen" | "bow")
                | (Instrument::Ride, "outer" | "inner" | "bow")
        )
}

impl CymbalReturn {
    fn between(a: &Hit, b: &Hit, contacts: [HandSolution; 2]) -> Self {
        let gap = b.time - a.time;
        let energy = |hit: &Hit| smooth((hit.velocity as f64 - 45.) / 75.);
        let (outgoing, incoming) = (energy(a), energy(b));
        let room = 0.26 + 0.74 * smooth((gap - 0.075) / 0.090);
        let peak = a.time + gap * (0.50 + 0.18 * (incoming - outgoing));
        let drive = incoming * incoming;
        Self {
            start: a.time,
            end: b.time,
            contacts,
            peak,
            angle: room * (0.065 + 0.390 * drive + 0.027 * outgoing),
            lift: room * (0.003 + 0.016 * drive + 0.004 * outgoing),
            rates: [
                1.25 + 5.55 * outgoing,
                1.6 + 11.6 * incoming * (0.7 + 0.3 * incoming),
            ],
        }
    }

    fn apply(&self, limb: usize, t: f64, p: &RigProfile) -> HandSolution {
        let angle = if t < self.peak {
            stroke_height(
                t - self.start,
                self.peak - self.start,
                self.angle,
                self.rates[0],
            )
        } else {
            stroke_height(
                self.end - t,
                self.end - self.peak,
                self.angle,
                self.rates[1],
            )
        };
        let u = (t - self.start) / (self.end - self.start);
        let s = smooth(u);
        let [a, b] = self.contacts;
        let mut rotation = grip_transfer::mix(a.rotation, b.rotation, s);
        let shaft = rotate(rotation, normalized(p.tip_offsets[limb]));
        let axis = cross(shaft, [0., 1., 0.]);
        // A near-vertical stick has no stable lateral tilt axis.
        let tilt = angle * smooth(dot(axis, axis).sqrt() / 0.40);
        rotation = turn(rotation, normalized(axis), tilt);
        let roll = 0.06 * tilt * p.palm_roll_centering(limb, rotation);
        rotation = turn(
            rotation,
            rotate(rotation, normalized(p.tip_offsets[limb])),
            roll,
        );

        // Start the forearm just ahead of the tip and let it settle without
        // sending the elbow back out to the side on every subdivision.
        let pulse = (4. * u * (1. - u)).powi(2) * (1.3 - 0.6 * u);
        let mut wrist = lerp(a.end, b.end, s);
        wrist[1] += self.lift * pulse;
        let elbow = lerp(a.middle, b.middle, s);
        let root = p.roots[limb];
        let (middle, end) = two_bone_lengths(root, wrist, sub(elbow, root), p.lengths[limb]);
        let hand = HandSolution {
            end,
            middle,
            rotation,
            tip: add(end, p.offset(limb, rotation)),
            reachable: distance(end, wrist) < 1e-8,
        };
        preserve_exit(p, limb, elbow, hand)
    }
}

impl Motion {
    pub(super) fn cymbal_at(
        &self,
        limb: usize,
        t: f64,
        p: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        let lane = &self.cymbal_returns[limb];
        let i = lane.partition_point(|s| s.end <= t);
        lane.get(i)
            .filter(|s| s.start < t)
            .map_or(hand, |s| s.apply(limb, t, p))
    }

    fn cymbal_clear(&self, limb: usize, stroke: &CymbalReturn, t: f64) -> bool {
        if self.count_in.is_active(t) {
            return false;
        }
        let Some((p, mut hands)) = self.technique_sample(t) else {
            return false;
        };
        let h = stroke.apply(limb, t, &p);
        let policy = self.requested_grip_profile.as_ref().unwrap_or(&p);
        if !h.reachable
            || !policy.hand_orientation_policy_valid(limb, h.rotation)
            || !crate::posture::anatomical_violation_valid(crate::posture::anatomical_violation(
                &p, limb, h.tip, &h,
            ))
        {
            return false;
        }
        hands[limb] = h;
        let [left, right] = hands.map(clearance_arc::packed);
        let h = if limb == 0 { left } else { right };
        let core = crate::clearance::upper_body_core(&p, limb, &h);
        let pair = crate::clearance::pair_clearance(&p, &left, &right);
        if core.upper_arm.min(core.forearm) < -clearance_arc::PACKING
            || core.hand.min(core.tool) < 0.001
            || pair.arms.min(pair.cross).min(pair.sticks) < 0.
            || crate::clearance::tool_pair_clearance(&p, &left, &right) < 0.003
        {
            return false;
        }
        let Some(ctx) = self.equipment.as_deref() else {
            return false;
        };
        // Only the selected shoulder window can use the lip support test.
        let c = crate::equipment_motion::assess_stroke(
            &p,
            limb,
            &h,
            ctx,
            self.contact_piece_at(limb, t),
            self.shoulder_active(limb, t),
        );
        c.physical_tool >= -1e-7 && c.body >= 0.
    }

    fn fit_cymbal(&self, limb: usize, a: &Hit, b: &Hit, times: &[f64]) -> Option<CymbalReturn> {
        if !eligible(a, b) {
            return None;
        }
        let (_, first) = self.technique_sample(a.time)?;
        let (_, last) = self.technique_sample(b.time)?;
        let arc = CymbalReturn::between(a, b, [first[limb], last[limb]]);
        let span = b.time - a.time;
        let start = times.partition_point(|t| *t <= a.time);
        let end = times.partition_point(|t| *t < b.time);
        let n = (span * 400.).ceil() as usize;
        // Certify the whole gap before replacing either half of a stroke.
        // A lower apex may fit a wrist limit. Keep the routed escape path
        // when the other hand or the kit still needs that space.
        for scale in [1., 0.75, 0.55] {
            let c = CymbalReturn {
                angle: arc.angle * scale,
                ..arc
            };
            let check = |t| self.cymbal_clear(limb, &c, t);
            if check(arc.peak)
                && (1..20)
                    .all(|i| check(a.time + i as f64 / 4000.) && check(b.time - i as f64 / 4000.))
                && times[start..end].iter().copied().all(check)
                && (1..n).all(|i| check(a.time + span * i as f64 / n as f64))
            {
                return Some(c);
            }
        }
        None
    }

    pub(super) fn prepare_cymbal_returns(&mut self, times: &[f64]) {
        for limb in 0..2 {
            for pair in self.limbs[limb].windows(2) {
                if let Some(s) = self.fit_cymbal(
                    limb,
                    &self.plan.hits[pair[0]],
                    &self.plan.hits[pair[1]],
                    times,
                ) {
                    self.cymbal_returns[limb].push(s);
                }
            }
        }
    }
}

#[cfg(test)]
#[path = "cymbal_return_tests.rs"]
mod tests;
