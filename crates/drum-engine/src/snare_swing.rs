//! One wrist arc per same-hand return. A roll can have an opposite-hand
//! impact inside that arc, so check both final tools throughout the gap.
use super::*;

#[derive(Clone, Copy)]
pub(in crate::motion) struct SnareSwing {
    start: f64,
    end: f64,
    lift: f64,
    skew: f64,
}

impl SnareSwing {
    fn between(a: &Hit, b: &Hit) -> Option<Self> {
        let gap = b.time - a.time;
        if a.instrument != Instrument::Snare
            || !sticking::repeated_surface(a, b)
            || !(0.075..0.225).contains(&gap)
        {
            return None;
        }
        // The next accent needs room to accelerate. A strong hit followed
        // by a tap releases earlier and stays lower. Keep ghosts compact.
        let energy = |v: u8| smooth((f64::from(v) - 48.) / 72.);
        let (outgoing, incoming) = (energy(a.velocity), energy(b.velocity));
        let room = smooth((gap - 0.075) / 0.065) * smooth((0.225 - gap) / 0.055);
        let lift = room * (0.14 * outgoing + 0.34 * incoming);
        (lift > 0.).then_some(Self {
            start: a.time,
            end: b.time,
            lift,
            skew: 0.30 * (incoming - outgoing),
        })
    }

    fn apply(self, limb: usize, t: f64, p: &RigProfile, mut hand: HandSolution) -> HandSolution {
        if t <= self.start || t >= self.end {
            return hand;
        }
        let lever = p.offset(limb, hand.rotation);
        let axis = cross(lever, [0., 1., 0.]);
        let radius = dot(axis, axis).sqrt();
        if radius < 1e-8 {
            return hand;
        }
        let (s, c) = (PI * (t - self.start) / (self.end - self.start)).sin_cos();
        let angle = self.lift * s * (1. - self.skew * c) * smooth(radius / 0.12);
        hand.rotation = turn(hand.rotation, mul(axis, 1. / radius), angle);
        hand.tip = add(hand.end, p.offset(limb, hand.rotation));
        hand
    }
}

impl Motion {
    pub(super) fn snare_swing_at(
        &self,
        limb: usize,
        t: f64,
        p: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        let lane = &self.snare_swings[limb];
        let i = lane.partition_point(|s| s.end <= t);
        lane.get(i).map_or(hand, |s| s.apply(limb, t, p, hand))
    }

    // Allow one interleaved center strike, but leave flams, simultaneous
    // hits and special playing zones to their own contact techniques.
    fn snare_return(&self, limb: usize, a: &Hit, b: &Hit) -> Option<(SnareSwing, Option<f64>)> {
        let swing = SnareSwing::between(a, b)?;
        let other = &self.limbs[1 - limb];
        let first = other.partition_point(|&i| self.plan.hits[i].time < a.time - 0.04);
        let mut crossing = None;
        for h in other[first..]
            .iter()
            .map(|&i| &self.plan.hits[i])
            .take_while(|h| h.time <= b.time + 0.04)
            .filter(|h| distance(h.target, a.target) < 0.18)
        {
            if h.time - a.time < 0.04
                || b.time - h.time < 0.04
                || h.articulation != "center"
                || h.piece_id != a.piece_id
                || crossing.is_some()
            {
                return None;
            }
            crossing = Some(h.time);
        }
        (crossing.is_some() || b.time - a.time <= 0.15).then_some((swing, crossing))
    }

    pub(super) fn prepare_snare_swings(&mut self, times: &[f64]) {
        let (Some(profile), Some(ctx)) = (&self.profile, &self.equipment) else {
            return;
        };
        let policy = self.requested_grip_profile.as_ref().unwrap_or(profile);
        for limb in 0..2 {
            for pair in self.limbs[limb].windows(2) {
                let a = &self.plan.hits[pair[0]];
                let b = &self.plan.hits[pair[1]];
                let Some((mut swing, crossing)) = self.snare_return(limb, a, b) else {
                    continue;
                };
                // A steep forearm leaves less extension for the fitted wrist.
                // Measure near the apex once so the gain stays fixed across the arc.
                let apex = a.time + (b.time - a.time) * (0.5 + 0.25 * swing.skew);
                let p = profile.turned(crate::body_motion::at(&self.body_turns, apex));
                let hand = self.performing_hands(apex, &p)[limb];
                let drop = normalized(sub(hand.middle, hand.end))[1];
                swing.lift *= 1. - smooth((drop - 0.38) / 0.12);
                if swing.lift <= 0. {
                    continue;
                }
                let start = times.partition_point(|t| *t <= a.time);
                let end = times.partition_point(|t| *t < b.time);
                let n = ((b.time - a.time) * 400.).ceil() as usize;
                let safe = |motion: &Self, t: f64| {
                    if motion.count_in.is_active(t) {
                        return false;
                    }
                    let p = profile.turned(crate::body_motion::at(&motion.body_turns, t));
                    let hands = motion.performing_hands(t, &p);
                    let h = hands[limb];
                    if !policy.hand_orientation_policy_valid(limb, h.rotation)
                        || !crate::posture::anatomical_violation_valid(
                            crate::posture::anatomical_violation(&p, limb, h.tip, &h),
                        )
                        || crate::clearance::upper_body_core(&p, limb, &h).minimum() < 0.001
                        || crate::clearance::tool_pair_clearance(&p, &hands[0], &hands[1]) < 0.003
                    {
                        return false;
                    }
                    let clearance =
                        crate::equipment_motion::assess_hand(&p, limb, &h, ctx, Some(&a.piece_id));
                    clearance.physical_tool >= -1e-7 && clearance.body >= 0.
                };
                // Install each candidate before sampling so validation sees
                // exactly the packed pair used for playback, including the
                // opposite hand's previously accepted overlapping arc.
                for scale in [1., 0.75, 0.5, 0.25] {
                    self.snare_swings[limb].push(SnareSwing {
                        lift: swing.lift * scale,
                        ..swing
                    });
                    let check = |t| safe(self, t);
                    if crossing.is_none_or(check)
                        && times[start..end].iter().copied().all(check)
                        && (1..n).all(|i| check(a.time + (b.time - a.time) * i as f64 / n as f64))
                    {
                        break;
                    }
                    self.snare_swings[limb].pop();
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::two_strokes;

    #[test]
    fn snare_doubles_and_alternation_exclude_flams_and_special_zones() {
        let mut m = two_strokes();
        let mut a = m.plan.hits[0].clone();
        a.time = 0.;
        a.articulation = "center".into();
        let mut b = a.clone();
        m.limbs[1].clear();
        for (gap, allowed) in [(0.07, false), (0.125, true), (0.166, false)] {
            b.time = gap;
            assert_eq!(m.snare_return(0, &a, &b).is_some(), allowed);
        }
        m.limbs[1].push(0);
        m.plan.hits[0] = a.clone();
        for (t, allowed) in [(0., false), (0.03, false), (0.083, true), (0.16, false)] {
            m.plan.hits[0].time = t;
            assert_eq!(m.snare_return(0, &a, &b).is_some(), allowed);
        }
        m.plan.hits[0].time = 0.083;
        m.plan.hits[0].articulation = "rimshot".into();
        assert!(m.snare_return(0, &a, &b).is_none());
        m.plan.hits[0].articulation = "center".into();
        m.limbs[1].push(0);
        assert!(m.snare_return(0, &a, &b).is_none());
        b.articulation = "sideStick".into();
        assert!(SnareSwing::between(&a, &b).is_none());
    }

    #[test]
    fn ghost_pairs_stay_low_and_accents_raise_the_next_preparation() {
        let mut a = two_strokes().plan.hits.remove(0);
        a.articulation = "center".into();
        let mut b = a.clone();
        b.time = a.time + 0.16;
        let mut swing = |from, to| {
            a.velocity = from;
            b.velocity = to;
            SnareSwing::between(&a, &b)
        };
        assert!(swing(48, 48).is_none());
        let up = swing(40, 120).unwrap();
        let down = swing(120, 40).unwrap();
        assert!(down.skew < 0. && up.skew > 0.);
        assert!(down.lift < up.lift && up.lift < swing(120, 120).unwrap().lift);
    }

    #[test]
    fn alternating_roll_lifts_both_sticks_without_moving_joints_or_impact() {
        let (plan, mut profile) =
            crate::phrase_tests::reference_native_phrase(&[(80, 38, 110); 10]);
        // Use the current full palm range. The historical fixture only
        // permits a roll to one side of the neutral grip.
        for frame in profile.hand_frames.as_mut().unwrap() {
            frame.palm_roll_range = Some([-PI / 2., PI / 2.]);
        }
        let request = serde_json::to_string(&profile).unwrap();
        let mut m = Motion::with_profile(plan, profile).unwrap();
        let restored =
            Motion::from_prepared_json(&m.prepared_json(), &m.plan.midi_hash, &request).unwrap();
        let swings = std::mem::take(&mut m.snare_swings);
        for (limb, lane) in swings.iter().enumerate() {
            assert!(!lane.is_empty(), "missing arm {limb}");
            let mut peak = 0_f64;
            for swing in lane.iter().rev() {
                for i in (0..=20).rev() {
                    let t = match i {
                        0 => swing.start,
                        20 => swing.end,
                        _ => swing.start + (swing.end - swing.start) * f64::from(i) / 20.,
                    };
                    let base = pose_hands(&m.evaluate_rig(t))[limb];
                    let hand = pose_hands(&restored.evaluate_rig(t))[limb];
                    assert_eq!(hand.middle, base.middle);
                    assert_eq!(hand.end, base.end);
                    if i == 0 || i == 20 {
                        assert_eq!(hand.tip, base.tip);
                        assert_eq!(hand.rotation, base.rotation);
                    } else {
                        peak = peak.max(hand.tip[1] - base.tip[1]);
                    }
                }
            }
            assert!(peak > 0.04, "arm {limb} peak {peak}");
        }
    }
}
