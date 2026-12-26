//! Wrist travel on drum heads. Plan in the gaps between solved contacts so
//! that the other stick can cross the head while this one is in flight.
use super::*;

#[derive(Clone, Copy, PartialEq)]
enum ArcKind {
    Connected,
    Release,
    Preparation,
}

#[derive(Clone, Copy)]
pub(in crate::motion) struct HeadSwing {
    start: f64,
    end: f64,
    kind: ArcKind,
    lift: f64,
    skew: f64,
    pulse_weight: f64,
    // Outward yaw per radian of lift, only if the straight return fails.
    opening: f64,
    // Extra angular rates at the two ends, not a second full stroke.
    snap: [f64; 2],
}

fn energy(v: u8) -> f64 {
    smooth((f64::from(v) - 48.) / 72.)
}

fn drum_head(hit: &Hit) -> bool {
    matches!(
        (hit.instrument, hit.articulation.as_str()),
        (Instrument::Snare, "center" | "rimshot" | "rimshotEdge")
            | (
                Instrument::TomHigh | Instrument::TomMid | Instrument::TomLow,
                "center"
            )
    )
}

impl HeadSwing {
    fn between(a: &Hit, b: &Hit) -> Option<Self> {
        let gap = b.time - a.time;
        if !drum_head(a)
            || !drum_head(b)
            || a.piece_id != b.piece_id
            || a.articulation != b.articulation
            || distance(a.target, b.target) >= 0.02
            || gap <= 0.075
        {
            return None;
        }
        let (outgoing, incoming) = (energy(a.velocity), energy(b.velocity));
        let room = smooth((gap - 0.075) / 0.065);
        let lift = room * (0.14 * outgoing + 0.34 * incoming);
        (lift > 0.).then_some(Self {
            start: a.time,
            end: b.time,
            lift,
            skew: 0.30 * (incoming - outgoing),
            kind: ArcKind::Connected,
            pulse_weight: 0.,
            opening: 0.,
            snap: [0.; 2],
        })
    }

    // End a free rebound well before a rest. Start the preparation from
    // rest with zero slope, even when the preceding strike was far away.
    fn single(hit: &Hit, gap: f64, incoming: bool) -> Option<Self> {
        // An isolated rimshot already has a measured hoop exit. A second
        // free lift here folds the hand during the first part of the return.
        if !drum_head(hit)
            || (!incoming && hit.articulation != "center")
            || gap <= 0.075
            || energy(hit.velocity) == 0.
        {
            return None;
        }
        let width = (0.49 * gap).min(if incoming { 0.215 } else { 0.135 });
        let strength = energy(hit.velocity) * smooth((gap - 0.075) / 0.12);
        Some(Self {
            start: if incoming { hit.time - width } else { hit.time },
            end: if incoming { hit.time } else { hit.time + width },
            lift: strength * if incoming { 0.35 } else { 0.115 },
            skew: 0.,
            kind: if incoming {
                ArcKind::Preparation
            } else {
                ArcKind::Release
            },
            pulse_weight: 0.,
            opening: 0.,
            snap: [0.; 2],
        })
    }

    // A long descent can supply the whole preparation. Preserve the
    // transfer and keep the short attack at the incoming end.
    fn use_existing_height(&mut self, height: f64, length: f64) {
        if self.kind == ArcKind::Preparation && length > 1e-6 {
            self.pulse_weight = smooth((height / length - 0.75) / 0.5);
        }
    }

    fn peak(self) -> f64 {
        let phase = match self.kind {
            ArcKind::Connected => 0.5 + 0.45 * self.skew,
            ArcKind::Release => 0.41,
            ArcKind::Preparation => 0.59,
        };
        self.start + phase * (self.end - self.start)
    }

    // One rising and one falling segment. Set the slopes at the two
    // contacts independently of the arc height. Join at rest at the apex.
    fn angle(self, t: f64) -> f64 {
        if t <= self.start || t >= self.end {
            return 0.;
        }
        let peak = self.peak();
        let (dt, width, rate) = if t < peak {
            (t - self.start, peak - self.start, self.snap[0])
        } else {
            (self.end - t, self.end - peak, self.snap[1])
        };
        let window = width.min(0.085);
        let pulse = rate * dt * (1. - dt / window).max(0.).powi(3);
        if self.lift == 0. || self.pulse_weight == 1. {
            return pulse;
        }
        let u = dt / width;
        // A cubic Hermite segment stays monotonic up to slope 3.
        // For a steeper attack, compress the approach to the same apex.
        let slope = (rate * width / self.lift).min(7.);
        let arc = self.lift
            * if slope > 3. {
                1. - (1. - u).powi(3) / (1. + (slope - 3.) * u)
            } else {
                smooth(u) + slope * u * (1. - u).powi(2)
            };
        arc + self.pulse_weight * (pulse - arc)
    }

    fn apply(self, limb: usize, t: f64, p: &RigProfile, mut hand: HandSolution) -> HandSolution {
        let angle = self.angle(t);
        if angle <= 0. {
            return hand;
        }
        // The grip offset need not be collinear with the shaft. Tilting
        // about the wrist-to-tip vector's lateral axis also twists the palm.
        let shaft = rotate(hand.rotation, normalized(p.tip_offsets[limb]));
        let axis = cross(shaft, [0., 1., 0.]);
        let radius = dot(axis, axis).sqrt();
        if radius < 1e-8 {
            return hand;
        }
        let angle = angle * smooth(radius / 0.40);
        hand.rotation = turn(hand.rotation, mul(axis, 1. / radius), angle);
        if self.opening > 0. {
            let side = if limb == 0 { -1. } else { 1. };
            hand.rotation = turn(hand.rotation, [0., 1., 0.], side * angle * self.opening);
        }
        // Ease away from either axial limit as the shaft rises. This is
        // a continuous, bounded roll that vanishes at both contacts.
        let roll = 0.06 * angle * p.palm_roll_centering(limb, hand.rotation);
        let shaft = rotate(hand.rotation, normalized(p.tip_offsets[limb]));
        hand.rotation = turn(hand.rotation, shaft, roll);
        hand.tip = add(hand.end, p.offset(limb, hand.rotation));
        hand
    }
}

enum Overlap {
    Free,
    Interleaved(f64),
    Blocked,
}

impl Motion {
    pub(super) fn head_swing_at(
        &self,
        limb: usize,
        t: f64,
        p: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        let lane = &self.head_swings[limb];
        let i = lane.partition_point(|s| s.end <= t);
        lane.get(i).map_or(hand, |s| s.apply(limb, t, p, hand))
    }

    // A single center crossing in a roll gets its own exact sample.
    // Leave flams and strokes on other nearby surfaces to their base paths.
    fn overlap(&self, limb: usize, arc: HeadSwing, hit: &Hit) -> Overlap {
        let other = &self.limbs[1 - limb];
        let first = other.partition_point(|&i| self.plan.hits[i].time < arc.start - 0.04);
        let mut crossing = Overlap::Free;
        for h in other[first..]
            .iter()
            .map(|&i| &self.plan.hits[i])
            .take_while(|h| h.time <= arc.end + 0.04)
            .filter(|h| distance(h.target, hit.target) < 0.18)
        {
            if arc.kind != ArcKind::Connected
                || h.time - arc.start < 0.04
                || arc.end - h.time < 0.04
                || h.articulation != "center"
                || h.piece_id != hit.piece_id
                || !matches!(crossing, Overlap::Free)
            {
                return Overlap::Blocked;
            }
            crossing = Overlap::Interleaved(h.time);
        }
        crossing
    }

    // Measure the existing approach or rebound along the head normal.
    // Ask the wrist for only the missing component of terminal tip speed.
    fn extra_rate(&self, limb: usize, hit: &Hit, normal: Vec3, incoming: bool) -> Option<f64> {
        let (_, contact) = self.technique_sample(hit.time)?;
        let t = hit.time + if incoming { -PROBE } else { PROBE };
        let (p, hands) = self.technique_sample(t)?;
        let h = hands[limb];
        let lever = sub(h.tip, h.end);
        let shaft = rotate(h.rotation, normalized(p.tip_offsets[limb]));
        let axis = normalized(cross(shaft, [0., 1., 0.]));
        let radius = dot(cross(axis, lever), normal);
        let speed = dot(sub(h.tip, contact[limb].tip), normal) / PROBE;
        let desired = (if incoming { 4.15 } else { 2.35 }) * energy(hit.velocity);
        Some(((desired - speed).max(0.) / radius.max(0.15)).min(11.))
    }

    fn swing_clear(
        &self,
        limb: usize,
        s: HeadSwing,
        hoop: Option<snare_hoop::Hoop>,
        t: f64,
    ) -> bool {
        if self.count_in.is_active(t) {
            return false;
        }
        let Some((p, mut hands)) = self.technique_sample(t) else {
            return false;
        };
        let h = s.apply(limb, t, &p, hands[limb]);
        let policy = self.requested_grip_profile.as_ref().unwrap_or(&p);
        if !policy.hand_orientation_policy_valid(limb, h.rotation)
            || !crate::posture::anatomical_violation_valid(crate::posture::anatomical_violation(
                &p, limb, h.tip, &h,
            ))
        {
            return false;
        }
        let h = clearance_arc::packed(h);
        hands[limb] = h;
        hands[1 - limb] = clearance_arc::packed(hands[1 - limb]);
        let core = crate::clearance::upper_body_core(&p, limb, &h);
        // The two bone capsules are invariant under this rotation.
        // The hand and the stick still need the full motion margin.
        if core.upper_arm.min(core.forearm) < -clearance_arc::PACKING
            || core.hand.min(core.tool) < 0.001
            || crate::clearance::tool_pair_clearance(&p, &hands[0], &hands[1]) < 0.003
            || hoop.is_some_and(|rim| !rim.clears(&p, limb, &h))
        {
            return false;
        }
        let Some(ctx) = self.equipment.as_deref() else {
            return false;
        };
        let clearance = crate::equipment_motion::assess_hand_to_limit(
            &p,
            limb,
            &h,
            ctx,
            self.contact_piece_at(limb, t),
            0.,
        );
        clearance.physical_tool >= -1e-7 && clearance.body >= 0.
    }

    fn fit_swing(
        &self,
        limb: usize,
        mut arc: HeadSwing,
        hits: [Option<&Hit>; 2],
        times: &[f64],
    ) -> Option<HeadSwing> {
        let hit = hits[0].or(hits[1])?;
        let crossing = match self.overlap(limb, arc, hit) {
            Overlap::Free => None,
            Overlap::Interleaved(t) => Some(t),
            Overlap::Blocked => return None,
        };
        let piece = self.plan.kit.iter().find(|p| p.id == hit.piece_id)?;
        let hoop = if hit.articulation == "center" {
            None
        } else {
            Some(snare_hoop::Hoop::measured(piece)?)
        };
        let normal = piece
            .geometry
            .as_ref()
            .map_or([0., 1., 0.], |g| normalized(g.surface.normal));
        let apex = arc.peak();
        let (_, hands) = self.technique_sample(apex)?;
        let h = hands[limb];
        // A steep forearm has less room for extension on the shared rig.
        let drop = normalized(sub(h.middle, h.end))[1];
        arc.lift *= 1. - 0.78 * smooth((drop - 0.36) / 0.24);
        if arc.kind == ArcKind::Preparation {
            let (profile, start) = self.technique_sample(arc.start)?;
            let height = dot(sub(start[limb].tip, hit.target), normal);
            arc.use_existing_height(height, distance([0.; 3], profile.tip_offsets[limb]));
        }
        let mut demand = [0.; 2];
        for (i, hit) in hits.into_iter().enumerate() {
            if let Some(hit) = hit {
                demand[i] = self.extra_rate(limb, hit, normal, i == 1)?;
            }
        }
        let span = arc.end - arc.start;
        let start = times.partition_point(|t| *t <= arc.start);
        let end = times.partition_point(|t| *t < arc.end);
        let n = (span * 400.).ceil() as usize;
        // First give two passing sticks a little more room without losing
        // height. Then lower the apex. Finally try just the terminal pulse.
        for (scale, rate, opening) in [
            (1., 1., 0.),
            (1., 1., 0.09),
            (1., 1., 0.18),
            (0.75, 1., 0.),
            (0.5, 1., 0.),
            (0.25, 1., 0.),
            (0., 1., 0.),
            (0., 0.5, 0.),
        ] {
            if arc.pulse_weight == 1. && scale > 0. {
                continue;
            }
            if opening > 0. && (arc.kind != ArcKind::Connected || hit.articulation != "center") {
                continue;
            }
            let snap = demand.map(|r| r * rate);
            let s = HeadSwing {
                opening,
                lift: arc.lift * scale,
                snap,
                ..arc
            };
            if s.lift == 0. && snap == [0.; 2] {
                continue;
            }
            let check = |t| s.angle(t) == 0. || self.swing_clear(limb, s, hoop, t);
            if check(apex)
                && crossing.is_none_or(check)
                && hits.into_iter().flatten().all(|hit| {
                    let sign = if hit.time == arc.start { 1. } else { -1. };
                    let count = if hoop.is_some() { 20 } else { 2 };
                    (1..count).all(|j| check(hit.time + sign * j as f64 / 4000.))
                })
                && times[start..end].iter().copied().all(check)
                && (1..n).all(|i| check(arc.start + span * i as f64 / n as f64))
            {
                return Some(s);
            }
        }
        None
    }

    fn connected_swing(&self, limb: usize, a: &Hit, b: &Hit) -> Option<HeadSwing> {
        let arc = HeadSwing::between(a, b)?;
        // A long return into a ghost needs only a short release at the
        // first end. Separate strokes must also leave any idle hold intact.
        let gap = b.time - a.time;
        if gap >= 0.25 && energy(b.velocity) == 0. {
            return None;
        }
        let (rest, _) = self.rest_for_gap(limb, Some(a), Some(b));
        let (prep, release) = self.stroke_windows(limb, rest, Some(a), Some(b));
        (gap <= prep + release + 0.02).then_some(arc)
    }

    pub(super) fn prepare_head_swings(&mut self, times: &[f64]) {
        for limb in 0..2 {
            let lane = &self.limbs[limb];
            for at in 0..=lane.len() {
                let a = at.checked_sub(1).map(|i| &self.plan.hits[lane[i]]);
                let b = lane.get(at).map(|&i| &self.plan.hits[i]);
                if let Some(arc) = a.zip(b).and_then(|(a, b)| self.connected_swing(limb, a, b)) {
                    if let Some(s) = self.fit_swing(limb, arc, [a, b], times) {
                        self.head_swings[limb].push(s);
                    }
                    continue;
                }
                if [a, b]
                    .into_iter()
                    .flatten()
                    .any(|h| h.articulation == "sideStick")
                {
                    continue;
                }
                let gap = a.zip(b).map_or(1., |(a, b)| b.time - a.time);
                for (i, hit) in [a, b].into_iter().enumerate() {
                    let Some(arc) = hit.and_then(|h| HeadSwing::single(h, gap, i == 1)) else {
                        continue;
                    };
                    let mut ends = [None; 2];
                    ends[i] = hit;
                    if let Some(s) = self.fit_swing(limb, arc, ends, times) {
                        self.head_swings[limb].push(s);
                    }
                }
            }
        }
    }
}
#[cfg(test)]
#[path = "snare_swing_tests.rs"]
mod tests;
