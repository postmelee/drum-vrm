//! Last pass over free transfers. Source contacts and the existing safety
//! tests stay fixed. Reconstruct the same corrections on prepared-plan load.
use super::{
    add,
    clearance_arc::packed,
    distance, dot, forearm_roll, lerp, mul, normalized, smooth, sub,
    technique::{cross, turn},
    two_bone_lengths, Instrument, Motion, RigProfile, Vec3,
};
use crate::rig::{rotate, HandSolution, Quat};

#[derive(Clone, Copy)]
pub(super) struct Recovery {
    start: f64,
    peak: f64,
    release: f64,
    end: f64,
    movement: Movement,
}
#[derive(Clone, Copy)]
enum Movement {
    Pivot(f64),
    Aim {
        axis: Vec3,
        angle: f64,
        swivel: f64,
    },
    Roll(f64),
    Grip(f64),
    Unfold(f64),
    Turn {
        axis: Vec3,
        angle: f64,
        joint: usize,
    },
    Tuck {
        axis: Vec3,
        angle: f64,
        shift: Vec3,
    },
    Elbow(f64),
    Reach {
        pose: HandSolution,
        lift: f64,
        ret: Vec3,
    },
}

#[path = "transfer_pace.rs"]
mod transfer_pace;

#[path = "impact_turn.rs"]
mod impact_turn;
pub(super) use impact_turn::Impact;
pub(super) use transfer_pace::Pace;

fn align_forearm(
    p: &RigProfile,
    l: usize,
    middle: Vec3,
    end: Vec3,
    rotation: Quat,
    limit: f64,
) -> Quat {
    let neutral = rotate(rotation, local_forearm(p, l));
    let physical = normalized(sub(end, middle));
    let angle = dot(neutral, physical).clamp(-1., 1.).acos();
    if angle > 0.595 {
        return turn(
            rotation,
            normalized(cross(neutral, physical)),
            (angle - 0.595).min(limit),
        );
    }
    rotation
}

fn local_forearm(p: &RigProfile, l: usize) -> Vec3 {
    let [x, y, z, w] = p.contact_rotations[l];
    rotate([-x, -y, -z, w], p.hand_frames.as_ref().unwrap()[l].forearm)
}
impl Recovery {
    fn at(&self, l: usize, t: f64, p: &RigProfile, h: HandSolution) -> HandSolution {
        if t <= self.start || t >= self.end {
            return h;
        }
        let w = smooth(
            ((t - self.start) / (self.peak - self.start))
                .min((self.end - t) / (self.end - self.release)),
        );
        let root = p.roots[l];
        match self.movement {
            Movement::Aim {
                axis,
                angle,
                swivel,
            } => {
                let rotation = turn(h.rotation, axis, w * angle);
                let goal = sub(h.tip, p.offset(l, rotation));
                let (middle, end) = two_bone_lengths(root, goal, sub(h.middle, root), p.lengths[l]);
                HandSolution {
                    rotation,
                    middle,
                    end,
                    tip: h.tip,
                    reachable: distance(end, goal) < 1e-8,
                }
                .swivel_elbow(root, w * swivel)
            }
            Movement::Roll(a) => {
                let rotation = turn(h.rotation, normalized(sub(h.tip, h.end)), w * a);
                HandSolution { rotation, ..h }
            }
            Movement::Grip(a) => {
                let direction = rotate(h.rotation, local_forearm(p, l));
                if a > 0. && h.wrist_cosine(p, l) > 0.58_f64.cos() {
                    return h;
                }
                let a = if a > 0. {
                    a.min((h.wrist_cosine(p, l).acos() - 0.58) / w.max(1e-9))
                } else {
                    a
                };
                let axis = normalized(cross(direction, sub(h.end, h.middle)));
                let rotation = turn(h.rotation, axis, w * a);
                let goal = sub(h.tip, p.offset(l, rotation));
                let (middle, end) = two_bone_lengths(root, goal, sub(h.middle, root), p.lengths[l]);
                HandSolution {
                    rotation,
                    middle,
                    end,
                    tip: h.tip,
                    reachable: distance(end, goal) < 1e-8,
                }
            }
            Movement::Pivot(a) => h.pivot_at_tip(root, w * a),
            Movement::Unfold(angle) => {
                // Extending the elbow alone preserves wrist flex. Release
                // both in the same free swing, rotating the distal chain.
                let lower = sub(h.end, h.middle);
                let axis = cross(lower, sub(h.middle, root));
                let mut out = h.turn_chain(h.middle, axis, w * angle);
                let forearm = rotate(out.rotation, local_forearm(p, l));
                let axis = cross(forearm, sub(out.end, out.middle));
                let grip = out.turn_chain(out.end, axis, w * angle);
                out.tip = grip.tip;
                out.rotation = grip.rotation;
                out
            }
            Movement::Tuck { axis, angle, shift } => {
                let mut out = h.turn_chain(h.end, axis, w * angle);
                let goal = add(h.end, mul(shift, w));
                let (middle, end) = two_bone_lengths(root, goal, sub(h.middle, root), p.lengths[l]);
                out.middle = middle;
                out.end = end;
                out.tip = add(out.tip, sub(end, h.end));
                out.reachable = h.reachable && distance(end, goal) < 1e-8;
                out
            }
            Movement::Elbow(a) => h.swivel_elbow(root, w * a),
            Movement::Turn { axis, angle, joint } => {
                let anchor = [root, h.middle, h.end][joint];
                let mut out = h.turn_chain(anchor, axis, w * angle);
                // Only rotate the chain downstream of the pivot.
                if joint > 0 {
                    out.middle = h.middle;
                }
                if joint == 2 {
                    out.end = h.end;
                }
                out
            }
            Movement::Reach { pose, lift, ret } => {
                let mut rotation = blend(h.rotation, pose.rotation, w);
                let mut goal = lerp(h.end, pose.end, w);
                goal = add(
                    goal,
                    mul(
                        if t < self.peak { [0., lift, 0.] } else { ret },
                        4. * w * (1. - w),
                    ),
                );
                let [a, b] = p.lengths[l];
                let floor = (a * a + b * b - 2. * a * b * 55_f64.to_radians().cos())
                    .sqrt()
                    .min(distance(root, h.end) + 0.1 * w);
                let d = distance(goal, root);
                if d < floor {
                    goal = add(root, mul(normalized(sub(goal, root)), floor));
                }
                let pole = sub(lerp(h.middle, pose.middle, w), root);
                let (middle, end) = two_bone_lengths(root, goal, pole, p.lengths[l]);
                rotation = align_forearm(p, l, middle, end, rotation, 2. * w.min(1. - w));
                HandSolution {
                    middle,
                    end,
                    rotation,
                    tip: add(end, p.offset(l, rotation)),
                    reachable: distance(goal, end) < 1e-7,
                }
            }
        }
    }
}
fn blend(a: Quat, b: Quat, w: f64) -> Quat {
    let sign = if a.iter().zip(b).map(|(x, y)| x * y).sum::<f64>() < 0. {
        -1.
    } else {
        1.
    };
    let q: Quat = std::array::from_fn(|i| a[i] * (1. - w) + sign * b[i] * w);
    let n = q.iter().map(|v| v * v).sum::<f64>().sqrt();
    q.map(|v| v / n)
}

struct Sample {
    t: f64,
    p: RigProfile,
    hands: [HandSolution; 2],
    before: [f64; 11],
}
impl Sample {
    // A clear wrist-to-tip line can still leave the shaft inside the other
    // arm. Later waiting, pacing and impact passes must respect both tools.
    fn preserves_arms(&self, l: usize, hand: HandSolution) -> bool {
        let mut before = self.hands;
        before[l] = packed(before[l]);
        let mut after = before;
        after[l] = packed(hand);
        (0..2).all(|i| {
            crate::clearance::tool_arm_clearance(&self.p, i, &after)
                >= crate::clearance::tool_arm_clearance(&self.p, i, &before).min(0.) - 1e-11
        })
    }

    fn allows(&self, values: [f64; 11], shaft_margin: f64) -> bool {
        // Preserve existing deficits. For the final passes retain
        // available clearance up to the physical stick-pair margin too.
        values[10] >= self.before[10].min(shaft_margin) - 1e-11
            && values
                .into_iter()
                .zip(self.before)
                .all(|(a, b)| a >= b.min(0.) - 1e-11)
    }
}

// Also defines the composition order of the fixed-tip recovery lanes.
#[derive(Clone, Copy, PartialEq)]
enum ContactPass {
    Single,
    Coupled,
    BetweenSamples,
}

#[derive(Clone, Copy, PartialEq)]
enum Pass {
    Transfer,
    BetweenSamples,
    FinalReturn,
}

// Posture, equipment, torso core and whole-stick pair. The remaining
// clearances are still hard guards on every candidate.
const REPAIR_TARGETS: [usize; 7] = [0, 1, 2, 3, 4, 6, 10];

impl Motion {
    pub(super) fn recovery_at_time(
        &self,
        l: usize,
        t: f64,
        p: &RigProfile,
        h: HandSolution,
    ) -> HandSolution {
        let hand = [&self.recoveries[l], &self.refinements[l]]
            .into_iter()
            .chain(&self.corrections[l])
            .chain(&self.contact_turns[l])
            .chain([
                &self.tool_detours[l],
                &self.arm_detours[l],
                &self.waiting_sticks[l],
            ])
            .fold(h, |hand, lane| {
                lane.get(lane.partition_point(|r| r.end <= t))
                    .map_or(hand, |r| r.at(l, t, p, hand))
            });
        self.pace_hand(l, t, p, hand)
    }

    fn recovery_limits(
        &self,
        t: f64,
        l: usize,
        p: &RigProfile,
        mut hands: [HandSolution; 2],
    ) -> [f64; 11] {
        let h = hands[l];
        let policy = self.requested_grip_profile.as_ref().unwrap_or(p);
        let palm = policy.hand_orientation_policy_deficit(l, h.rotation);
        let arm = crate::posture::anatomical_violation(p, l, h.tip, &h).sqrt();
        hands[l] = packed(h);
        let [tool, body, shaft, skin, core] = forearm_roll::geometry_limits(
            p,
            l,
            &hands[l],
            self.equipment.as_deref(),
            self.contact_piece_at(l, t),
            0.,
        );
        let [arms, cross, sticks, pair] = forearm_roll::pair_limits(p, &hands);
        [
            -arm, -palm, body, tool, shaft, skin, core, arms, cross, sticks, pair,
        ]
    }

    pub(super) fn technique_sample(&self, t: f64) -> Option<(RigProfile, [HandSolution; 2])> {
        let arms = self.routed_arms(t)?;
        let [Some(left), Some(right)] = arms.hands else {
            return None;
        };
        Some((arms.profile, [left, right]))
    }

    fn recovery_sample(&self, l: usize, t: f64) -> Option<Sample> {
        // Earlier passes have no turn tangents or impact curves yet.
        // Later ones must include both in the reference and other hand.
        let arms = self.playback_arms(t)?;
        let p = arms.profile;
        let mut hands = [arms.hands[0]?, arms.hands[1]?];
        hands[1 - l] = packed(hands[1 - l]);
        Some(Sample {
            t,
            hands,
            before: self.recovery_limits(t, l, &p, hands),
            p,
        })
    }

    fn check_recovery(&self, l: usize, r: Recovery, samples: &[Sample]) -> Option<usize> {
        self.check_with_margin(l, r, samples, 0.)
    }

    fn check_with_margin(
        &self,
        l: usize,
        r: Recovery,
        samples: &[Sample],
        margin: f64,
    ) -> Option<usize> {
        // Reject failing spans cheaply before checking every sample.
        if samples.len() > 16 {
            for s in samples.iter().step_by(16) {
                let mut hands = s.hands;
                hands[l] = r.at(l, s.t, &s.p, hands[l]);
                if !s.allows(self.recovery_limits(s.t, l, &s.p, hands), margin) {
                    return None;
                }
            }
        }
        let mut fixed = 0;
        let mut previous = None;
        for s in samples {
            let mut hands = s.hands;
            let h = r.at(l, s.t, &s.p, hands[l]);
            if !h.reachable {
                return None;
            }
            if let Some((time, tip, original)) = previous {
                // A fixed-tip correction cannot increase the incoming speed.
                if distance(tip, h.tip) > super::MAX_TIP_SPEED * (s.t - time) + 1e-6
                    && (tip != original || h.tip != s.hands[l].tip)
                {
                    return None;
                }
            }
            previous = Some((s.t, h.tip, s.hands[l].tip));
            hands[l] = h;
            let after = self.recovery_limits(s.t, l, &s.p, hands);
            if !s.allows(after, margin) || (margin > 0. && !s.preserves_arms(l, h)) {
                return None;
            }
            if after[5] >= 0.
                && s.before[5] < -1e-6
                && matches!(
                    r.movement,
                    Movement::Pivot(_)
                        | Movement::Roll(_)
                        | Movement::Grip(_)
                        | Movement::Aim { .. }
                        | Movement::Elbow(_)
                )
            {
                fixed += 1;
            }
            fixed += REPAIR_TARGETS
                .into_iter()
                .filter(|&i| after[i] >= -1e-10 && s.before[i] < -1e-10)
                .count();
        }
        Some(fixed)
    }

    fn recovery_samples(
        &self,
        l: usize,
        start: f64,
        end: f64,
        grid: &[f64],
    ) -> Option<Vec<Sample>> {
        let mut times = grid
            [grid.partition_point(|&t| t < start)..grid.partition_point(|&t| t <= end)]
            .to_vec();
        let n = ((end - start) * 240.).ceil() as usize;
        times.extend((0..=n).map(|i| start + (end - start) * i as f64 / n as f64));
        times.sort_by(f64::total_cmp);
        times.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
        times
            .into_iter()
            .map(|t| {
                if self.count_in.is_active(t) {
                    None
                } else {
                    self.recovery_sample(l, t)
                }
            })
            .collect()
    }

    fn repair_transfer(
        &self,
        l: usize,
        peak: f64,
        start: f64,
        end: f64,
        grid: &[f64],
    ) -> Option<Recovery> {
        let samples = self.recovery_samples(l, start, end, grid)?;
        self.choose_turn(l, peak, start, end, &samples, false)
    }

    fn choose_turn(
        &self,
        l: usize,
        peak: f64,
        start: f64,
        end: f64,
        samples: &[Sample],
        fine: bool,
    ) -> Option<Recovery> {
        let at = samples
            .iter()
            .min_by(|a, b| (a.t - peak).abs().total_cmp(&(b.t - peak).abs()))?;
        let [right, forward] = crate::clearance::body_axes(&at.p);
        let possible = samples
            .iter()
            .map(|s| {
                REPAIR_TARGETS
                    .into_iter()
                    .filter(|&i| s.before[i] < -1e-10)
                    .count()
            })
            .sum::<usize>();
        let mut best = None;
        let mut gain = 0;
        let mut consider = |movement| {
            if gain == possible {
                return;
            }
            let r = Recovery {
                start,
                peak,
                release: peak,
                end,
                movement,
            };
            if let Some(score) = self.check_recovery(l, r, samples) {
                if score > gain {
                    best = Some(r);
                    gain = score;
                }
            }
        };
        let arm = at.hands[l];
        let hinge = normalized(cross(
            sub(arm.middle, at.p.roots[l]),
            sub(arm.end, arm.middle),
        ));
        let shaft = normalized(sub(arm.tip, arm.end));
        let wrist = normalized(cross(
            rotate(arm.rotation, local_forearm(&at.p, l)),
            sub(arm.end, arm.middle),
        ));
        let angles: &[f64] = if fine {
            &[
                0.001, 0.003, 0.006, 0.01, 0.015, 0.02, 0.03, 0.04, 0.055, 0.075, 0.09, 0.12, 0.16,
                0.18, 0.21, 0.25, 0.36,
            ]
        } else {
            &[0.015, 0.04, 0.09, 0.16, 0.25, 0.36]
        };
        for &angle in angles {
            if angle > 4. * (end - peak).min(peak - start) {
                continue;
            }
            if fine && at.before[0] < 0. {
                consider(Movement::Unfold(angle));
            }
            for sign in [-1., 1.] {
                let a = sign * angle;
                consider(Movement::Elbow(a));
                for (joint, axis) in [
                    (0, right),
                    (0, forward),
                    (0, [0., 1., 0.]),
                    (1, hinge),
                    (1, right),
                    (2, shaft),
                    (2, wrist),
                ] {
                    consider(Movement::Turn {
                        joint,
                        axis,
                        angle: a,
                    });
                }
            }
        }
        if fine && best.is_none() {
            let axes = super::clearance_arc::hemisphere::<24>();
            for angle in [0.01, 0.02, 0.04, 0.07, 0.11, 0.18, 0.25, 0.36, 0.5] {
                if angle > 4. * (end - peak).min(peak - start) {
                    break;
                }
                for joint in [2, 1, 0] {
                    for axis in axes {
                        for angle in [angle, -angle] {
                            let movement = Movement::Turn { joint, axis, angle };
                            let r = Recovery {
                                start,
                                peak,
                                release: peak,
                                end,
                                movement,
                            };
                            let mut hands = at.hands;
                            hands[l] = r.at(l, at.t, &at.p, hands[l]);
                            let after = self.recovery_limits(at.t, l, &at.p, hands);
                            if REPAIR_TARGETS.into_iter().any(|i| after[i] < -1e-10) {
                                continue;
                            }
                            if self.check_recovery(l, r, samples).is_some_and(|n| n > 0) {
                                return Some(r);
                            }
                        }
                    }
                }
            }
        }
        best
    }

    pub(super) fn prepare_recoveries(&mut self) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
            || self.equipment.is_none()
        {
            return;
        }
        let grid = self.inspection_times();
        for l in 0..2 {
            let mut trials = 0;
            for i in 1..self.limbs[l].len() {
                let [a, b] = [i - 1, i].map(|idx| &self.plan.hits[self.limbs[l][idx]]);
                if b.time - a.time < 0.14
                    || ![a, b].iter().any(|h| {
                        matches!(
                            h.instrument,
                            Instrument::TomLow
                                | Instrument::TomMid
                                | Instrument::TomHigh
                                | Instrument::Crash
                        )
                    })
                    || a.piece_id == b.piece_id
                {
                    continue;
                }
                let (start, end) = (a.time + 0.008, b.time - 0.008);
                let focus = grid[grid.partition_point(|&t| t < start + 0.024)
                    ..grid.partition_point(|&t| t < end - 0.024)]
                    .iter()
                    .step_by(4)
                    .filter_map(|&t| self.recovery_sample(l, t))
                    .map(|s| {
                        (
                            s.t,
                            (-s.before[0]).max(-s.before[1]).max(-10. * s.before[2]),
                        )
                    })
                    .max_by(|a, b| a.1.total_cmp(&b.1));
                let Some((peak, severity)) = focus else {
                    continue;
                };
                if severity < 1e-5 {
                    continue;
                }
                if let Some(r) = self.repair_transfer(
                    l,
                    peak,
                    start.max(peak - 0.16),
                    end.min(peak + 0.16),
                    &grid,
                ) {
                    self.recoveries[l].push(r);
                }
                // A shoulder turn can free an elbow but leave a shorter
                // wrist or palm excursion. Inspect the composed path again.
                let focus = grid[grid.partition_point(|&t| t < start + 0.018)
                    ..grid.partition_point(|&t| t < end - 0.018)]
                    .iter()
                    .step_by(2)
                    .filter_map(|&t| self.recovery_sample(l, t))
                    .map(|s| {
                        (
                            s.t,
                            (-s.before[0]).max(-s.before[1]).max(-10. * s.before[2]),
                        )
                    })
                    .max_by(|a, b| a.1.total_cmp(&b.1));
                if let Some((peak, deficit)) = focus.filter(|(_, d)| *d > 1e-5) {
                    let span = if deficit > 0.12 { 0.105 } else { 0.070 };
                    if let Some(r) = self.repair_transfer(
                        l,
                        peak,
                        start.max(peak - span),
                        end.min(peak + span),
                        &grid,
                    ) {
                        self.refinements[l].push(r);
                    }
                }
                trials += 1;
                if trials >= 64 {
                    break;
                }
            }
        }
        self.prepare_chokes(&grid);
        let dense = self.correct_residuals(&grid);
        self.settle_contacts(&grid, ContactPass::Single);
        self.settle_contacts(&grid, ContactPass::Coupled);
        // Solve between-sample peaks last. Otherwise a brief dip can use
        // the only non-overlapping window before a longer excursion.
        self.settle_contacts(&dense, ContactPass::BetweenSamples);
        self.settle_tools(&dense);
        // Changes below are reconstructed from the completed plan.
        // Check each later swing against the already settled opposite hand.
        self.separate_waiting_sticks(&dense);
        self.prepare_pacing(&dense);
    }

    // A raised waiting stick can cross the wrist-to-tip envelope while
    // both physical shafts are clear. Only move the free hand.
    fn separate_waiting_sticks(&mut self, grid: &[f64]) {
        let mut tried = 0;
        for hit in &self.plan.hits {
            let Some(striking @ (0 | 1)) = hit.limb else {
                continue;
            };
            let l = 1 - striking;
            let peak = hit.time;
            let Some((p, hands)) = self.technique_sample(peak) else {
                continue;
            };
            let pair = hands.map(packed);
            if crate::clearance::pair_clearance(&p, &pair[0], &pair[1]).sticks >= -1e-6 {
                continue;
            }
            let Some((start, end)) = self.waiting_interval(l, peak) else {
                continue;
            };
            let mut dense = grid
                [grid.partition_point(|&t| t < start)..grid.partition_point(|&t| t <= end)]
                .to_vec();
            dense.extend(
                ((start * 1920.).ceil() as i64..=(end * 1920.).floor() as i64)
                    .map(|i| i as f64 / 1920.),
            );
            dense.push(peak);
            dense.sort_by(f64::total_cmp);
            if let Some(rows) = self.recovery_samples(l, start, end, &dense) {
                if let Some(turn) = self.waiting_turn(l, peak, &rows) {
                    self.waiting_sticks[l].push(turn);
                }
            }
            tried += 1;
            if tried == 64 {
                break;
            }
        }
    }

    fn waiting_interval(&self, l: usize, peak: f64) -> Option<(f64, f64)> {
        let (mut start, mut end) = self.count_in.free_interval(peak, 0.08)?;
        let ids = &self.limbs[l];
        let i = ids.partition_point(|&id| self.plan.hits[id].time < peak);
        if let Some(prev) = i.checked_sub(1).map(|j| &self.plan.hits[ids[j]]) {
            start = start.max(prev.time);
        }
        if let Some(&id) = ids.get(i) {
            end = end.min(self.plan.hits[id].time);
        }
        if let Some(prev) = self.waiting_sticks[l].last() {
            start = start.max(prev.end);
        }
        if (peak - start).min(end - peak) < 0.015 || self.protected_gesture(l, start, end) {
            return None;
        }
        Some((start, end))
    }

    fn protected_gesture(&self, l: usize, start: f64, end: f64) -> bool {
        self.plan
            .choke_grabs
            .iter()
            .any(|g| g.limb == l && g.time - 0.15 < end && start < g.time + 0.43)
            || {
                let ids = &self.limbs[l];
                let i = ids.partition_point(|&id| self.plan.hits[id].time <= start - 0.15);
                ids[i..]
                    .iter()
                    .map(|&id| &self.plan.hits[id])
                    .take_while(|h| h.time < end + 0.15)
                    .any(|h| h.articulation == "sideStick")
            }
    }

    fn waiting_turn(&self, l: usize, peak: f64, rows: &[Sample]) -> Option<Recovery> {
        let start = rows.first()?.t;
        let end = rows.last()?.t;
        let ramp = (peak - start).min(end - peak);
        let at = rows.get(rows.partition_point(|r| r.t < peak - 1e-9))?;
        let shaft = |h: HandSolution| sub(h.tip, h.end);
        let a = shaft(at.hands[l]);
        let tilt = cross(a, cross(a, shaft(at.hands[1 - l])));
        for amount in [
            0.003, 0.006, 0.010, 0.015, 0.022, 0.030, 0.040, 0.055, 0.075, 0.1, 0.12, 0.14, 0.15,
        ] {
            if amount > 4. * ramp {
                break;
            }
            for axis in [tilt, [1., 0., 0.], [0., 0., 1.], [0., 1., 0.]] {
                if dot(axis, axis) < 1e-12 {
                    continue;
                }
                for angle in [amount, -amount] {
                    let r = Recovery {
                        start,
                        peak,
                        release: peak,
                        end,
                        movement: Movement::Turn {
                            axis,
                            angle,
                            joint: 1,
                        },
                    };
                    let mut trial = at.hands;
                    trial[l] = packed(r.at(l, at.t, &at.p, trial[l]));
                    if crate::clearance::pair_clearance(&at.p, &trial[0], &trial[1]).sticks < 0.0005
                    {
                        continue;
                    }
                    if self
                        .check_with_margin(l, r, rows, crate::posture::MARGIN)
                        .is_some()
                    {
                        return Some(r);
                    }
                }
            }
        }
        None
    }

    /// Free-swing repairs stop at the musical endpoints. At a remaining
    /// conflict, pivot the arm or change the grip around the bead. Keep
    /// both segment lengths, the entire tip path and every impact fixed.
    fn settle_contacts(&mut self, grid: &[f64], pass: ContactPass) {
        let coupled = pass != ContactPass::Single;
        if self.profile.is_none() {
            return;
        }
        let mut peaks: [Vec<(f64, f64)>; 2] = Default::default();
        for &t in grid {
            let mut posture = super::PostureSummary::default();
            let (turned, hands) = self.inspection_hands(t, &mut posture);
            for (l, h) in hands.iter().enumerate() {
                let core = crate::clearance::core_penetration(&turned, l, h);
                let contact = self.limbs[l].partition_point(|&i| self.plan.hits[i].time < t - 1e-8);
                let core = if self.limbs[l]
                    .get(contact)
                    .is_some_and(|&i| self.plan.hits[i].time < t + 1e-8)
                {
                    core.max(-crate::clearance::hand_clearance_to_limit(
                        &turned, l, h, 0.,
                    ))
                } else {
                    core
                };
                if core <= 1e-6 && posture.failures == 0 {
                    continue;
                }
                let policy = self.requested_grip_profile.as_ref().unwrap_or(&turned);
                let [arm, _] = forearm_roll::pose_limits(&turned, l, h);
                let severity = (core * 10.)
                    .max(-arm)
                    .max(policy.hand_orientation_policy_deficit(l, h.rotation));
                if severity > 1e-6 {
                    peaks[l].push((t, severity));
                }
            }
        }
        for (l, points) in peaks.iter().enumerate() {
            let gap = if coupled { 0.045 } else { 0.05 };
            for group in points.chunk_by(|a, b| b.0 - a.0 < gap).take(64) {
                let &(peak, _) = group.iter().max_by(|a, b| a.1.total_cmp(&b.1)).unwrap();

                let mut best = None;
                let mut gain = 0;
                let widths: &[f64] = if coupled {
                    &[0.10, 0.06, 0.14, 0.036, 0.20]
                } else {
                    &[0.12, 0.06, 0.03]
                };
                for &width in widths {
                    let start = peak - width;
                    let end = peak + width;
                    let turns = &self.contact_turns[l][pass as usize];
                    if turns.last().is_some_and(|r| r.end > start)
                        || self
                            .plan
                            .choke_grabs
                            .iter()
                            .any(|g| g.limb == l && g.time - 0.15 < end && start < g.time + 0.43)
                        || self.limbs[l].iter().map(|&i| &self.plan.hits[i]).any(|h| {
                            h.articulation == "sideStick" && (h.time - peak).abs() < width + 0.15
                        })
                    {
                        continue;
                    }
                    let Some(samples) = self.recovery_samples(l, start, end, grid) else {
                        continue;
                    };
                    if coupled {
                        let Some((r, score, complete)) =
                            self.coupled_turn(l, peak, width, &samples)
                        else {
                            continue;
                        };
                        if score > gain {
                            best = Some(r);
                            gain = score;
                        }
                        if complete {
                            break;
                        }
                        continue;
                    }
                    let possible = samples
                        .iter()
                        .map(|s| {
                            REPAIR_TARGETS
                                .into_iter()
                                .chain([5])
                                .filter(|&i| s.before[i] < -1e-10)
                                .count()
                        })
                        .sum::<usize>();
                    if possible == 0 {
                        continue;
                    }
                    'search: for angle in [
                        0.003, 0.008, 0.015, 0.025, 0.04, 0.06, 0.09, 0.12, 0.18, 0.24, 0.32,
                    ] {
                        if angle > width * 4. {
                            break;
                        }
                        for a in [angle, -angle] {
                            for movement in [
                                Movement::Pivot(a),
                                Movement::Roll(a),
                                Movement::Grip(a),
                                Movement::Elbow(a),
                            ] {
                                let r = Recovery {
                                    start,
                                    peak,
                                    release: peak,
                                    end,
                                    movement,
                                };
                                if let Some(score) = self.check_recovery(l, r, &samples) {
                                    if score > gain {
                                        best = Some(r);
                                        gain = score;
                                    }
                                    if gain == possible {
                                        break 'search;
                                    }
                                }
                            }
                        }
                    }
                    if gain > 0 {
                        break;
                    }
                }
                if let Some(r) = best {
                    self.contact_turns[l][pass as usize].push(r);
                }
            }
        }
    }

    // A wrist release can pull the elbow inward, and an elbow swivel alone
    // can exceed the wrist cone. Search the two changes together around
    // the fixed bead. Reject invalid peaks before checking the whole arc.
    fn coupled_turn(
        &self,
        l: usize,
        peak: f64,
        width: f64,
        samples: &[Sample],
    ) -> Option<(Recovery, usize, bool)> {
        let at = samples
            .iter()
            .min_by(|a, b| (a.t - peak).abs().total_cmp(&(b.t - peak).abs()))?;
        let policy = self.requested_grip_profile.as_ref().unwrap_or(&at.p);
        let possible = samples
            .iter()
            .map(|s| {
                [0, 1, 5]
                    .into_iter()
                    .filter(|&i| s.before[i] < -1e-8)
                    .count()
            })
            .sum::<usize>();
        if possible == 0 {
            return None;
        }
        let axes = super::clearance_arc::hemisphere::<24>();
        let mut best = None;
        let mut gain = 0;
        for angle in [0.02, 0.05, 0.09, 0.14, 0.2, 0.28, 0.36, 0.46, 0.58, 0.72] {
            if angle > width * 4. {
                break;
            }
            for axis in axes {
                for a in [angle, -angle] {
                    for swivel in [0., -angle, angle, 0.5 * angle, -0.5 * angle] {
                        let r = Recovery {
                            start: peak - width,
                            peak,
                            release: peak,
                            end: peak + width,
                            movement: Movement::Aim {
                                axis,
                                angle: a,
                                swivel,
                            },
                        };
                        let h = r.at(l, peak, &at.p, at.hands[l]);
                        if !h.reachable
                            || !policy.hand_orientation_policy_valid(l, h.rotation)
                            || forearm_roll::pose_limits(&at.p, l, &h)[0] < -1e-10
                            || at.before[5] < -1e-6
                                && crate::clearance::hand_clearance_to_limit(
                                    &at.p,
                                    l,
                                    &packed(h),
                                    0.,
                                ) < 0.
                        {
                            continue;
                        }
                        if let Some(score) = self.check_recovery(l, r, samples) {
                            if score >= possible {
                                return Some((r, score, true));
                            }
                            if score > gain {
                                gain = score;
                                best = Some(r);
                            }
                        }
                    }
                }
            }
        }
        best.map(|r| (r, gain, false))
    }

    // Earlier shaft clearance precedes stroke articulation. Check the actual
    // pair again here, including the opposite hand's accepted corrections.
    fn residual_peak(&self, l: usize, times: &[f64]) -> Option<f64> {
        let profile = self.profile.as_ref()?;
        let equipment = self.equipment.as_deref()?;
        times
            .iter()
            .filter_map(|&t| {
                let p = profile.turned(crate::body_motion::at(&self.body_turns, t));
                let controls = crate::hand_coordination::at_with_orientations(
                    &self.hand_swivels,
                    &self.hand_orientations,
                    t,
                );
                let (tip, pitch) = self.stroke_at(l, t);
                let hand = self.hand_solution_at(t, l, &p, &controls, tip, pitch)?;
                let h = self.apply_technique(l, t, &p, hand);
                let arm = crate::posture::anatomical_violation(&p, l, h.tip, &h).sqrt();
                let policy = self.requested_grip_profile.as_ref().unwrap_or(&p);
                let palm = policy.hand_orientation_policy_deficit(l, h.rotation);
                let gear = crate::equipment_motion::assess_hand_to_limit(
                    &p,
                    l,
                    &packed(h),
                    equipment,
                    self.contact_piece_at(l, t),
                    0.,
                );
                let core = crate::clearance::core_penetration(&p, l, &packed(h));
                let other = 1 - l;
                let (tip, pitch) = self.stroke_at(other, t);
                let opposite = self.hand_solution_at(t, other, &p, &controls, tip, pitch)?;
                let opposite = self.apply_technique(other, t, &p, opposite);
                let mut hands = [packed(h), packed(opposite)];
                hands.swap(0, l);
                let pair = crate::clearance::tool_pair_clearance(&p, &hands[0], &hands[1]);
                let gap = gear.body.min(gear.tool).min(gear.physical_tool).min(pair);
                let severity = arm.max(palm).max(-10. * gap.min(-core));
                (severity > 1e-10).then_some((t, severity))
            })
            .max_by(|a, b| a.1.total_cmp(&b.1))
            .map(|(t, _)| t)
    }

    // There is no next strike to bound the final return. Use the same
    // recovery window as the stroke evaluator, including any paired accent.
    fn final_return(&self, l: usize) -> Option<(f64, f64)> {
        let hit = &self.plan.hits[*self.limbs[l].last()?];
        if hit.articulation == "sideStick" {
            return None;
        }
        let (rest, _) = self.rest_for_gap(l, Some(hit), None);
        let (_, recovery) = self.stroke_windows(l, rest, Some(hit), None);
        let end = (hit.time + recovery).min(self.plan.duration + crate::model::TAIL);
        Some((hit.time, end))
    }

    fn correct_residuals(&mut self, grid: &[f64]) -> Vec<f64> {
        // Short hardware grazes between samples must not displace a repair
        // on the inspection grid. Reserve a separate layer and search budget.
        let mut dense = grid.to_vec();
        dense.extend((0..=(self.plan.duration * 240.) as usize).map(|i| i as f64 / 240.));
        dense.sort_by(f64::total_cmp);
        dense.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
        for l in 0..2 {
            for (pass, times) in [
                (Pass::Transfer, grid),
                (Pass::BetweenSamples, dense.as_slice()),
            ] {
                let mut tried = 0;
                for i in 1..self.limbs[l].len() {
                    let [a, b] = [i - 1, i].map(|idx| &self.plan.hits[self.limbs[l][idx]]);
                    if [a, b].iter().any(|h| h.articulation == "sideStick") {
                        continue;
                    }
                    if self.correct_interval(l, a.time, b.time, times, pass) {
                        tried += 1;
                        if tried == 64 {
                            break;
                        }
                    }
                }
            }
            // Reserve one independent pass per hand even on long scores.
            if let Some((start, end)) = self.final_return(l) {
                self.correct_interval(l, start, end, grid, Pass::FinalReturn);
            }
        }
        dense
    }

    // A brief clearance dip can fit between coarse probes or be hidden by
    // a larger peak in the same gap. Each layer contains disjoint intervals
    // ordered by hit time. Re-evaluate the composed pose before the next turn.
    fn correct_interval(
        &mut self,
        l: usize,
        start: f64,
        end: f64,
        grid: &[f64],
        pass: Pass,
    ) -> bool {
        if end - start < 0.065 {
            return false;
        }
        let interior =
            &grid[grid.partition_point(|&t| t <= start)..grid.partition_point(|&t| t < end)];
        let returning = pass == Pass::FinalReturn;
        let mut dense;
        let times = if returning {
            // At release the wrist can cross a limit and recover before
            // the first ordinary inspection sample.
            dense = interior.to_vec();
            dense.extend((1..=16).map(|i| start + i as f64 / 1000.));
            dense.sort_by(f64::total_cmp);
            dense.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
            &dense[..]
        } else {
            interior
        };
        let widths: &[f64] = if returning {
            &[0.24, 0.16, 0.09, 0.048, 0.024]
        } else {
            &[0.090, 0.048, 0.024, 0.16, 0.012]
        };
        let layers = match pass {
            Pass::Transfer => 0..4,
            Pass::BetweenSamples => 4..5,
            Pass::FinalReturn => 0..self.corrections[l].len(),
        };
        let first = layers.start;
        for layer in layers {
            let Some(peak) = self.residual_peak(l, times) else {
                return layer != first;
            };
            let Some(r) = widths.iter().find_map(|&width| {
                let lo = start.max(peak - width);
                let hi = end.min(peak + width);
                if self
                    .plan
                    .choke_grabs
                    .iter()
                    .any(|g| g.limb == l && g.time - 0.15 < hi && lo < g.time + 0.43)
                {
                    return None;
                }
                let samples = self.recovery_samples(l, lo, hi, times)?;
                self.choose_turn(l, peak, lo, hi, &samples, true)
            }) else {
                break;
            };
            self.corrections[l][layer].push(r);
        }
        true
    }
}

// A short rebound can let the striking stick fall across the return of
// the opposite hand. Reserve both arcs together or discard both of them.
#[cfg(test)]
#[path = "transfer_pace_tests.rs"]
mod free_transfer_tests;

#[path = "choke_grab.rs"]
mod choke_grab;

#[path = "tool_detours.rs"]
mod tool_detours;

#[cfg(test)]
#[test]
fn final_turn_separates_crossing_shafts_without_moving_either_endpoint() {
    let mut motion = super::inspection_tests::crossed_swing(0.);
    let (start, peak, end) = (-0.25, -0.125, 0.);
    let poses = [start, end].map(|t| motion.evaluate_rig(t));
    let grid = motion.inspection_times();
    let gap = |m: &Motion, t| m.pose_tool_pair_clearance(t, &m.evaluate_rig(t)).unwrap();
    assert!(gap(&motion, peak) < -0.005);
    for l in 0..2 {
        motion.correct_interval(l, start, end, &grid, Pass::Transfer);
    }
    assert!(gap(&motion, peak) >= 0.);
    assert_eq!(poses, [start, end].map(|t| motion.evaluate_rig(t)));
}

#[cfg(test)]
#[test]
fn residual_turns_preserve_impacts_and_replay() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
    let mut profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    for frame in profile.hand_frames.as_mut().unwrap() {
        frame.palm_roll_range = Some([-std::f64::consts::FRAC_PI_2, std::f64::consts::FRAC_PI_2]);
    }
    // A wide transfer followed by a same-hand double. The correction must
    // reduce failures without moving either the transfer or double impacts.
    let (mut plan, _) = crate::phrase_tests::reference_native_phrase(&[
        (0, 46, 110),
        (230, 41, 88),
        (245, 41, 110),
        (350, 46, 88),
        (410, 41, 110),
        (180, 41, 88),
    ]);
    for hit in &plan.hits {
        plan.hand_overrides.insert(hit.source_event_id.clone(), 1);
    }
    let mut m = Motion::initialize_grip(plan, profile.clone(), true)
        .unwrap()
        .finish_planning(None)
        .unwrap();
    let restored = Motion::from_prepared_json(
        &m.prepared_json(),
        &m.plan.midi_hash,
        &serde_json::to_string(&profile).unwrap(),
    )
    .unwrap();
    let count = m.path_failures.get("posture").map_or(0, |f| f.0);
    let poses: Vec<_> = m
        .plan
        .hits
        .iter()
        .map(|h| (h.time, m.evaluate_rig(h.time)))
        .collect();
    let grid = m.inspection_times();
    let (last, end) = m.final_return(1).unwrap();
    assert_eq!(count, 0);
    assert!(m.final_return(0).is_none());
    let mut previous = None;
    for i in 0..=((end - last) * 1000.).floor() as usize {
        let t = last + i as f64 / 1000.;
        let s = m.recovery_sample(1, t).unwrap();
        assert!(
            s.before.iter().all(|&x| x >= -1e-9),
            "unsafe return at {t}: {:?}",
            s.before
        );
        let h = s.hands[1];
        if let Some(prev) = previous {
            assert!(distance(prev, h.tip) <= super::MAX_TIP_SPEED / 1000. + 1e-6);
        }
        previous = Some(h.tip);
        let [a, b] = s.p.lengths[1];
        assert!((distance(s.p.roots[1], h.middle) - a).abs() < 1e-7);
        assert!((distance(h.middle, h.end) - b).abs() < 1e-7);
    }
    let settled = m.evaluate_rig(end);
    let adjusted_limits: Vec<_> = grid
        .iter()
        .map(|&t| m.recovery_sample(1, t).unwrap().before)
        .collect();
    assert!(m.corrections[1].iter().any(|layer| !layer.is_empty()));
    for r in m.corrections[1].iter().flatten() {
        let lane = &m.limbs[1];
        let i = lane.partition_point(|&id| m.plan.hits[id].time < r.peak);
        assert!(
            r.start >= m.plan.hits[lane[i - 1]].time
                && r.end <= lane.get(i).map_or(end, |&idx| m.plan.hits[idx].time)
        );
        for t in [r.peak, r.end, r.start, r.peak] {
            assert_eq!(m.evaluate_rig(t), restored.evaluate_rig(t));
        }
    }
    for layer in &mut m.corrections[1] {
        layer.retain(|r| r.start < last);
    }
    assert_eq!(settled, m.evaluate_rig(end));
    let failures: Vec<_> = grid
        .iter()
        .copied()
        .filter(|&t| m.recovery_sample(1, t).unwrap().before[0] < -1e-10)
        .collect();
    assert!(!failures.is_empty() && failures.iter().all(|&t| t > last && t < end));
    m.corrections = Default::default();
    for (t, pose) in poses {
        assert_eq!(pose, m.evaluate_rig(t));
    }
    for (t, adjusted) in grid.into_iter().zip(adjusted_limits) {
        let base = m.recovery_sample(1, t).unwrap().before;
        for (a, b) in adjusted.into_iter().zip(base) {
            assert!(a >= b.min(0.) - 1e-10);
        }
    }
    m.path_failures.clear();
    m.inspect_final_path();
    assert!(m.path_failures["posture"].0 > count);
}
