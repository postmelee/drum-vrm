//! Keep the routed tip fixed and retain wrist rebound within the available clearance.
//! Prepare the roll limits once; seeking never depends on the previous frame.
use super::Motion;
use crate::{
    clearance, count_in, equipment_motion, posture,
    rig::{GripApproach, HandSolution, RigProfile},
};

pub(super) const ROLL_RATE: f64 = 8.;

pub(super) fn directions() -> [Option<[f64; 2]>; 64] {
    std::array::from_fn(|i| {
        if i == 63 {
            return None;
        }
        let yaw: [f64; 9] = [0., -25., 25., -50., 50., -85., 85., -125., 125.];
        let pitch: [f64; 7] = [0., -12.5, 12.5, -25., 25., -42., 42.];
        Some([yaw[i / 7].to_radians(), pitch[i % 7].to_radians()])
    })
}

/// At a lone constrained contact the forward and backward rate limits
/// would meet at a sharp minimum. Ease into that grip and back out without
/// changing the contact weight or borrowing time from another stroke.
fn ease_isolated_rolls(track: &mut [(f64, [f64; 2])], limb: usize, times: &[f64], other: &[f64]) {
    for (i, &time) in times.iter().enumerate() {
        let at = track.partition_point(|s| s.0 < time - 1e-8);
        if at == 0 || at + 1 >= track.len() || (track[at].0 - time).abs() > 1e-8 {
            continue;
        }
        let weight = track[at].1[limb];
        if weight <= 0. || weight >= track[at - 1].1[limb] || weight >= track[at + 1].1[limb] {
            continue;
        }
        // The maximum derivative of smoothstep is 1.5. Reserve the same
        // window on the neighbouring strokes so these changes stay local.
        let width = 1.5 * (1. - weight) / ROLL_RATE;
        // Preserve coordinated two-hand strokes and their clearance
        // witnesses. Leave room for a full recovery and approach.
        let next = other.partition_point(|&t| t < time - 2. * width);
        if other.get(next).is_some_and(|&t| t <= time + 2. * width)
            || (i > 0 && time - times[i - 1] < 0.4)
            || times.get(i + 1).is_some_and(|&t| t - time < 0.4)
        {
            continue;
        }
        let start = track.partition_point(|s| s.0 < time - width);
        for (t, w) in track[start..].iter_mut().take_while(|s| s.0 < time + width) {
            let u = (*t - time).abs() / width;
            w[limb] = w[limb].min(weight + (1. - weight) * super::smooth(u));
        }
    }
}

// The shoulder limits can split a wrist's elbow circle into two separate
// feasible arcs. Interpolating the winning elbows would cut through the
// forbidden sector. Instead, unwind the optional grip before the switch.
fn unwind_opposed_rolls(
    track: &mut [(f64, [f64; 2])],
    shifts: &[[[f64; 3]; 2]],
    hits: &[Vec<f64>; 2],
    upper: [f64; 2],
) -> bool {
    const HOLD: f64 = 1. / 120.;
    const RAMP: f64 = 1.5 / ROLL_RATE;
    let mut changed = false;
    for i in 1..track.len() {
        for l in 0..2 {
            let (a, b) = (shifts[i - 1][l], shifts[i][l]);
            if track[i - 1].1[l] <= 0.
                || track[i].1[l] <= 0.
                || super::dot(a, b) >= 0.
                || super::distance(a, b) < 0.25 * upper[l]
            {
                continue;
            }
            let time = 0.5 * (track[i - 1].0 + track[i].0);
            let start = time - HOLD - RAMP;
            let end = time + HOLD + RAMP;
            let next = hits[l].partition_point(|&t| t < start);
            if hits[l].get(next).is_some_and(|&t| t <= end) {
                continue;
            }
            let first = track.partition_point(|s| s.0 < start);
            for (t, w) in track[first..].iter_mut().take_while(|s| s.0 < end) {
                w[l] = w[l].min(super::smooth(((*t - time).abs() - HOLD) / RAMP));
            }
            changed = true;
        }
    }
    changed
}

pub(super) fn hand_limits(
    profile: &RigProfile,
    limb: usize,
    hand: &HandSolution,
    equipment: Option<&equipment_motion::EquipmentContext>,
    piece: Option<&str>,
) -> [f64; 7] {
    // Fold, transfer and rebound only compare deficits against zero.
    hand_limits_to(profile, limb, hand, equipment, piece, 0.)
}
pub(super) fn hand_limits_to(
    profile: &RigProfile,
    limb: usize,
    hand: &HandSolution,
    equipment: Option<&equipment_motion::EquipmentContext>,
    piece: Option<&str>,
    limit: f64,
) -> [f64; 7] {
    let [physical, body, shaft, skin, core] =
        geometry_limits(profile, limb, hand, equipment, piece, limit);
    let [anatomy, palm] = pose_limits(profile, limb, hand);
    [physical, body, shaft, skin, core, anatomy, palm]
}
pub(super) fn geometry_limits(
    profile: &RigProfile,
    limb: usize,
    hand: &HandSolution,
    equipment: Option<&equipment_motion::EquipmentContext>,
    piece: Option<&str>,
    limit: f64,
) -> [f64; 5] {
    let tool = equipment
        .map(|ctx| equipment_motion::assess_hand_to_limit(profile, limb, hand, ctx, piece, limit));
    [
        tool.map_or(1., |c| c.physical_tool),
        tool.map_or(1., |c| c.body),
        tool.map_or(1., |c| c.tool),
        clearance::hand_clearance_to_limit(profile, limb, hand, limit),
        if limit == 0. {
            -clearance::core_penetration(profile, limb, hand)
        } else {
            clearance::upper_body_core(profile, limb, hand).minimum()
        },
    ]
}
pub(super) fn pose_limits(profile: &RigProfile, limb: usize, hand: &HandSolution) -> [f64; 2] {
    [
        -posture::anatomical_violation(profile, limb, hand.tip, hand).sqrt(),
        -profile.hand_orientation_policy_deficit(limb, hand.rotation),
    ]
}
// Reject wrist and palm failures before checking equipment. A feasible
// candidate still needs all seven limits and the original pair check.
fn safe_grip(
    profile: &RigProfile,
    limb: usize,
    hand: &HandSolution,
    equipment: Option<&equipment_motion::EquipmentContext>,
    piece: Option<&str>,
    before: [f64; 7],
) -> Option<f64> {
    let [tool, body, shaft, skin, core, anatomy, palm] = before;
    if !safe([anatomy, palm], pose_limits(profile, limb, hand)) {
        return None;
    }
    let after = geometry_limits(profile, limb, hand, equipment, piece, 0.);
    safe([tool, body, shaft, skin, core], after).then_some(after[4])
}

pub(super) fn pair_limits(profile: &RigProfile, hands: &[HandSolution; 2]) -> [f64; 4] {
    let [l, r] = hands;
    let pair = clearance::pair_clearance(profile, l, r);
    [
        pair.arms,
        pair.cross,
        pair.sticks,
        count_in::contact_tool_clearance(profile, l, r, false),
    ]
}
fn safe<const N: usize>(before: [f64; N], after: [f64; N]) -> bool {
    before
        .into_iter()
        .zip(after)
        .all(|(a, b)| b >= a.min(0.) - 1e-11)
}

impl Motion {
    pub(super) fn grip_approach(&self, limb: usize) -> GripApproach {
        if self.requested_grip_profile.is_none() {
            GripApproach::Free
        } else if limb == 1 {
            GripApproach::Constrained(self.forearm_approach)
        } else {
            GripApproach::Constrained(Some([0.; 2]))
        }
    }
    pub(super) fn forearm_normal(
        &self,
        time: f64,
        limb: usize,
        tip: crate::model::Vec3,
    ) -> crate::model::Vec3 {
        // The count-in grip already fades out as the first stroke begins.
        // Turn its tangent plane with it, even when the tip has reached
        // the tilted head before the cue has finished settling.
        let up = [0., 1., 0.];
        let base = self.count_in.base_weight(time);
        if base == 0. {
            return up;
        }
        let surface = self.stroke_surface_at(limb, time);
        let normal = |piece: Option<&str>| {
            piece
                .and_then(|id| self.plan.kit.iter().find(|p| p.id == id))
                .map_or([0., 1., 0.], |p| crate::contact::grip_normal_at(p, tip))
        };
        // Switching the tangent plane at the midpoint can move the wrist
        // centimetres in one sample even though the tip is continuous.
        let plane = if surface.from == surface.to || !(0.4..0.6).contains(&surface.phase) {
            normal(surface.piece())
        } else {
            super::normalized(super::lerp(
                normal(surface.from),
                normal(surface.to),
                super::smooth(0.5 + (surface.phase - 0.5) * 5.),
            ))
        };
        if base == 1. {
            plane
        } else {
            super::normalized(super::lerp(up, plane, base))
        }
    }
    pub(super) fn forearm_controls(&self, time: f64, limb: usize) -> (f64, f64) {
        let track = &self.forearm_roll;
        let i = track.partition_point(|s| s.0 < time);
        let Some(&(start, roll, elbow)) = i.checked_sub(1).and_then(|j| track.get(j)) else {
            return track.first().map_or((0., 0.), |s| (s.1[limb], s.2));
        };
        let Some(&(end, next_roll, next_elbow)) = track.get(i) else {
            return (roll[limb], elbow);
        };
        let f = (time - start) / (end - start);
        let weight = if self.holds_grip(limb, time) {
            0.
        } else {
            roll[limb] + (next_roll[limb] - roll[limb]) * f
        };
        (weight, elbow + (next_elbow - elbow) * f)
    }
    pub(super) fn roll_times(&self) -> Vec<f64> {
        let mut times = self.inspection_times();
        // The regular lattice also checks gaps between sparse musical controls.
        let end = self.plan.duration + crate::model::TAIL;
        times.extend(
            (0..=((end + crate::model::PRE_ROLL) * 120.).ceil() as usize)
                .map(|i| i as f64 / 120. - crate::model::PRE_ROLL),
        );
        times.sort_by(f64::total_cmp);
        times.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
        times
    }
    pub(super) fn prepare_forearm_roll(&mut self) {
        let Some(base_profile) = self.profile.as_ref() else {
            return;
        };
        let profile = self.requested_grip_profile.as_ref().unwrap_or(base_profile);
        if profile.conservative_grip().is_none() {
            return;
        }
        // Choose a single tool approach for the crossing hand so the wrist
        // can rebound without changing heading abruptly from frame to frame.
        let mut approach = Some([0.; 2]);
        if self.requested_grip_profile.is_some() {
            let mut scores = [0.; 64];
            let directions = directions();
            let mut seen = std::collections::BTreeSet::new();
            for hit in self
                .plan
                .hits
                .iter()
                .filter(|h| h.limb == Some(1) && h.target[0] < 0.)
            {
                if !seen.insert((hit.piece_id.clone(), hit.velocity / 16)) {
                    continue;
                }
                for t in [hit.time, hit.time + 0.075, hit.time + 0.125] {
                    let yaw = crate::body_motion::at(&self.body_turns, t);
                    let base = base_profile.turned(yaw);
                    let p = profile.turned(yaw);
                    let controls = crate::hand_coordination::at_with_orientations(
                        &self.hand_swivels,
                        &self.hand_orientations,
                        t,
                    );
                    let hands = [0, 1].map(|l| {
                        let (tip, pitch) = self.stroke_at(l, t);
                        self.hand_solution_at(t, l, &base, &controls, tip, pitch)
                    });
                    let [Some(left), Some(right)] = hands else {
                        continue;
                    };
                    let normal = self.forearm_normal(t, 1, right.tip);
                    let limits = |h: &HandSolution| {
                        hand_limits(
                            &p,
                            1,
                            h,
                            self.equipment.as_deref(),
                            self.contact_piece_at(1, t),
                        )
                    };
                    let before = limits(&right);
                    let pair = pair_limits(&p, &[left, right]);
                    for (i, dir) in directions.iter().enumerate() {
                        for w in [0.25, 0.5, 0.75, 1.] {
                            let h = p.approached_grip(
                                1,
                                right,
                                w,
                                normal,
                                GripApproach::Constrained(*dir),
                            );
                            if !safe(before, limits(&h)) || !safe(pair, pair_limits(&p, &[left, h]))
                            {
                                break;
                            }
                            if h.rotation != right.rotation {
                                let gain = p.inward_palm_gain(1, right.rotation, h.rotation);
                                scores[i] += gain.max(0.) * if t == hit.time { 2. } else { 1. };
                            }
                        }
                    }
                }
            }
            let mut best = 0;
            for i in 1..scores.len() {
                if scores[i] > scores[best] {
                    best = i;
                }
            }
            approach = directions[best];
        }
        self.forearm_approach = approach;
        let approach_for = |limb| self.grip_approach(limb);
        let times = self.roll_times();
        let mut track = Vec::with_capacity(times.len());
        // Store the accepted pair with the exact weights that produced it.
        // Both the swivel scan and impact anchors reuse these hands. The
        // cache belongs only to this planning pass.
        let mut baseline = Vec::with_capacity(times.len());
        let mut shifts = vec![[[0.; 3]; 2]; times.len()];
        for time in times {
            let profile = profile.turned(crate::body_motion::at(&self.body_turns, time));
            let base = base_profile.turned(crate::body_motion::at(&self.body_turns, time));
            let controls = crate::hand_coordination::at_with_orientations(
                &self.hand_swivels,
                &self.hand_orientations,
                time,
            );
            let hands = [0, 1].map(|limb| {
                let (tip, pitch) = self.stroke_at(limb, time);
                self.hand_solution_at(time, limb, &base, &controls, tip, pitch)
            });
            let [Some(left), Some(right)] = hands else {
                baseline.push(None);
                track.push((time, [0.; 2]));
                continue;
            };
            let mut pair = [left, right];
            let original_pair = pair_limits(&profile, &pair);
            let mut weights = [0.; 2];
            let cue = self
                .count_in
                .orientation(time)
                .map_or(1., |c| 1. - c.weight);
            for limb in 0..2 {
                let original = pair[limb];
                let piece = self.contact_piece_at(limb, time);
                let limits = |h: &HandSolution| {
                    hand_limits(&profile, limb, h, self.equipment.as_deref(), piece)
                };
                let before = limits(&original);
                let normal = self.forearm_normal(time, limb, original.tip);
                // Use the connected range from the routed grip and verify the
                // actual interpolated pose after imposing the temporal rate limit.
                for i in 1..=4 {
                    let w = f64::from(i) / 4.;
                    let candidate = profile.approached_grip(
                        limb,
                        original,
                        w * cue,
                        normal,
                        approach_for(limb),
                    );
                    let mut next = pair;
                    next[limb] = candidate;
                    if safe_grip(
                        &profile,
                        limb,
                        &candidate,
                        self.equipment.as_deref(),
                        piece,
                        before,
                    )
                    .is_none()
                        || !safe(original_pair, pair_limits(&profile, &next))
                    {
                        break;
                    }
                    pair = next;
                    weights[limb] = w;
                }
            }
            shifts[track.len()] =
                [0, 1].map(|l| super::sub(pair[l].middle, [left, right][l].middle));
            baseline.push(Some(([left, right], cue, weights, pair)));
            track.push((time, weights));
        }
        let strikes = self.hand_source_times();
        for (limb, times) in strikes.iter().enumerate() {
            ease_isolated_rolls(&mut track, limb, times, &strikes[1 - limb]);
        }
        // Anticipate a tight passage and unwind gradually on the other side.
        // A limiting neighbour can place the smoothed pose between two
        // feasible rolls. Certify that actual pose before accepting the curve.
        let mut unwind_checked = false;
        for pass in 0..=6 {
            for i in (1..track.len()).rev() {
                let dt = track[i].0 - track[i - 1].0;
                for h in 0..2 {
                    track[i - 1].1[h] = track[i - 1].1[h].min(track[i].1[h] + dt * ROLL_RATE);
                }
            }
            for i in 1..track.len() {
                let dt = track[i].0 - track[i - 1].0;
                for h in 0..2 {
                    track[i].1[h] = track[i].1[h].min(track[i - 1].1[h] + dt * ROLL_RATE);
                }
            }
            let mut failures = Vec::new();
            for ((entry, sample), shift) in track.iter_mut().zip(&mut baseline).zip(&mut shifts) {
                let (time, weights) = entry;
                let Some((old, cue, checked, cached)) = sample else {
                    continue;
                };
                if *weights == [0.; 2] {
                    *shift = [[0.; 3]; 2];
                    *cached = *old;
                    continue;
                }
                if weights == checked {
                    continue;
                }
                let profile = profile.turned(crate::body_motion::at(&self.body_turns, *time));
                let posed = [0, 1].map(|i| {
                    if weights[i] == checked[i] {
                        return cached[i];
                    }
                    profile.approached_grip(
                        i,
                        old[i],
                        weights[i] * *cue,
                        self.forearm_normal(*time, i, old[i].tip),
                        approach_for(i),
                    )
                });
                // Each hand depends only on its own weight at this time. Recheck
                // the pair whenever either weight changes, even if one hand is fixed.
                let proposed = *weights;
                for i in 0..2 {
                    if weights[i] <= 0. || weights[i] == checked[i] {
                        continue;
                    }
                    let piece = self.contact_piece_at(i, *time);
                    let limits = |h: &HandSolution| {
                        hand_limits(&profile, i, h, self.equipment.as_deref(), piece)
                    };
                    if safe_grip(
                        &profile,
                        i,
                        &posed[i],
                        self.equipment.as_deref(),
                        piece,
                        limits(&old[i]),
                    )
                    .is_none()
                    {
                        weights[i] = 0.;
                        failures.push((*time, i));
                    }
                }
                if !safe(pair_limits(&profile, old), pair_limits(&profile, &posed)) {
                    *weights = [0.; 2];
                    failures.extend([(*time, 0), (*time, 1)]);
                } else if proposed == *weights {
                    // A later pass only modifies the neighbourhood of failed poses.
                    *checked = proposed;
                    *cached = posed;
                    *shift = [0, 1].map(|l| super::sub(posed[l].middle, old[l].middle));
                }
            }
            if failures.is_empty() {
                // Reuse the fully checked poses. Rate-limit and validate any
                // edited weights again before selecting elbow settling.
                if !unwind_checked && pass < 6 {
                    unwind_checked = true;
                    if unwind_opposed_rolls(
                        &mut track,
                        &shifts,
                        &strikes,
                        [profile.lengths[0][0], profile.lengths[1][0]],
                    ) {
                        continue;
                    }
                }
                break;
            }
            for (time, i) in failures {
                let start = track.partition_point(|s| s.0 < time - 0.15);
                for sample in track[start..].iter_mut().take_while(|s| s.0 < time + 0.15) {
                    sample.1[i] = 0.;
                }
            }
            if pass == 6 {
                return;
            }
        }
        // Settle the crossover after accepting the grip for both hands. A
        // clearance limit on the right elbow must never unwind either wrist.
        // A transfer should connect the two contact elbow heights. Using the
        // middle of the routed swing as its own reference preserves its overshoot.
        let anchors: Vec<_> = self.limbs[1]
            .iter()
            .filter_map(|&i| {
                let h = &self.plan.hits[i];
                let j = track.partition_point(|s| s.0 < h.time - 1e-8);
                let (_, w) = *track.get(j)?;
                let (hands, cue, _, cached) = baseline.get(j)?.as_ref()?;
                if track[j].0 == h.time {
                    return Some((h.time, &h.piece_id, cached[1].middle[1]));
                }
                let p = profile.turned(crate::body_motion::at(&self.body_turns, h.time));
                let hand = p.approached_grip(
                    1,
                    hands[1],
                    w[1] * cue,
                    self.forearm_normal(h.time, 1, hands[1].tip),
                    approach_for(1),
                );
                Some((h.time, &h.piece_id, hand.middle[1]))
            })
            .collect();
        let mut settle = Vec::with_capacity(track.len());
        for (&(time, weights), sample) in track.iter().zip(&baseline) {
            let angle = sample.as_ref().filter(|(_, cue, _, _)| *cue > 0.).map_or(
                0.,
                |(base, cue, _, cached)| {
                    let p = profile.turned(crate::body_motion::at(&self.body_turns, time));
                    let right = cached[1];
                    let wanted =
                        right.crossover_settle_angle(&p, 1, base[1].middle[1], weights[1] * cue);
                    let core = clearance::upper_body_core(&p, 1, &right).minimum();
                    let j = anchors.partition_point(|a| a.0 < time);
                    let transfer_height = j.checked_sub(1).and_then(|i| {
                        let &(start, from, a) = anchors.get(i)?;
                        let &(end, to, b) = anchors.get(j)?;
                        if from == to || end <= start || self.requested_grip_profile.is_none() {
                            return None;
                        }
                        let f = ((time - start) / (end - start)).clamp(0., 1.);
                        Some(a + (b - a) * f + 0.018)
                    });
                    let high = transfer_height.is_some_and(|y| right.middle[1] > y);
                    if wanted == 0. && core >= 0. && !high {
                        return 0.;
                    }
                    let left = cached[0];
                    let piece = self.contact_piece_at(1, time);
                    let before = hand_limits(&p, 1, &right, self.equipment.as_deref(), piece);
                    let pair = pair_limits(&p, &[left, right]);
                    let mut accepted = 0.;
                    for step in 1..=4 {
                        if wanted == 0. {
                            break;
                        }
                        let angle = wanted * f64::from(step) * 0.25;
                        let hand = right.swivel_elbow(p.roots[1], angle);
                        if safe_grip(&p, 1, &hand, self.equipment.as_deref(), piece, before)
                            .is_none()
                            || !safe(pair, pair_limits(&p, &[left, hand]))
                        {
                            break;
                        }
                        accepted = angle;
                    }
                    if core < 0. || high {
                        // Route the elbow around the torso on its fixed-length
                        // circle, preferring clearance and then the lower elbow.
                        let height = transfer_height.unwrap_or(right.middle[1]);
                        let score = |h: &HandSolution, margin: f64, angle: f64| {
                            (
                                margin.min(0.),
                                -(h.middle[1] - height).max(0.),
                                -angle.abs(),
                            )
                        };
                        let mut best = score(&right, core, 0.);
                        for step in 1..=12 {
                            for sign in [-1., 1.] {
                                let angle = sign * step as f64 * 0.055 * cue;
                                let h = right.swivel_elbow(p.roots[1], angle);
                                // A clear torso is the best possible first score component.
                                if score(&h, 0., angle) <= best {
                                    continue;
                                }
                                let Some(core) =
                                    safe_grip(&p, 1, &h, self.equipment.as_deref(), piece, before)
                                else {
                                    continue;
                                };
                                let candidate = score(&h, core, angle);
                                if candidate > best && safe(pair, pair_limits(&p, &[left, h])) {
                                    best = candidate;
                                    accepted = angle;
                                }
                            }
                        }
                    }
                    accepted
                },
            );
            settle.push((time, weights, angle));
        }
        self.forearm_roll = settle;
    }
}

#[test]
fn opposing_elbow_shifts_unwind_only_during_a_free_transfer() {
    let original: Vec<_> = (-30..=30)
        .map(|i| (f64::from(i) / 120., [1., 0.75]))
        .collect();
    let shifts: Vec<_> = original
        .iter()
        .map(|(t, _)| [[if *t < 0. { -0.04 } else { 0.04 }, 0., 0.], [0.; 3]])
        .collect();
    let mut track = original.clone();
    let upper = [0.30; 2];
    assert!(!unwind_opposed_rolls(
        &mut track,
        &shifts,
        &[vec![0.1], vec![]],
        upper
    ));
    assert_eq!(track, original);
    assert!(unwind_opposed_rolls(
        &mut track,
        &shifts,
        &[vec![], vec![0.1]],
        upper
    ));
    assert_eq!(track[30].1, [0., 0.75]);
    assert_eq!(track[29].1, track[30].1);
    assert_eq!(track[0], original[0]);
    assert_eq!(track[60], original[60]);
    assert!(track
        .windows(2)
        .all(|w| (w[1].1[0] - w[0].1[0]).abs() <= ROLL_RATE * (w[1].0 - w[0].0)));
}

#[test]
fn isolated_grip_minimum_eases_before_and_after_contact_without_stealing_a_fast_return() {
    let base: Vec<_> = (-18..=18)
        .map(|i| (f64::from(i) / 120., [if i == 0 { 0.5 } else { 1. }, 0.75]))
        .collect();
    let mut busy = base.clone();
    ease_isolated_rolls(&mut busy, 0, &[-0.1, 0.], &[]);
    assert_eq!(busy, base);
    ease_isolated_rolls(&mut busy, 0, &[0.], &[0.]);
    assert_eq!(busy, base);
    let mut isolated = base.clone();
    ease_isolated_rolls(&mut isolated, 0, &[-0.6, 0., 0.6], &[-0.25, 0.25]);
    assert_eq!(isolated[18], base[18]);
    assert!(isolated[17].1[0] > 0.5 && isolated[17].1[0] < 0.52);
    assert_eq!(isolated[17].1, isolated[19].1);
    for (after, before) in isolated.iter().zip(base) {
        assert_eq!(after.1[1], before.1[1]);
        assert!(after.1[0] <= before.1[0]);
        if after.0.abs() > 0.1 {
            assert_eq!(*after, before);
        }
    }
    assert!(isolated
        .windows(2)
        .all(|w| (w[0].1[0] - w[1].1[0]).abs() <= ROLL_RATE * (w[1].0 - w[0].0)));
}
