//! Retain the physical rebound and solve the shaft, wrist and elbow together.
use super::{distance, lerp, sub, two_bone_lengths, Motion};
use crate::rig::{HandSolution, Quat, RigProfile};

const PIVOT_STEPS: i32 = 38;
// Zero is the original route. Positive and negative rigid pivots precede
// the independent upper-arm and forearm candidates in the saved track.
const LAST_PIVOT: u16 = 2 * PIVOT_STEPS as u16;
const FREE_WRIST_SPEED: f64 = 2.5;
const MAX_LIFT_VELOCITY_CHANGE: f64 = 1.2;

#[derive(Clone, Copy)]
pub(super) struct Knot {
    time: f64,
    hand: HandSolution,
    pub(super) choice: u16,
    tip_offset: [f64; 3],
}
fn difference(a: Quat, b: Quat) -> f64 {
    1. - a
        .iter()
        .zip(b)
        .map(|(x, y)| x * y)
        .sum::<f64>()
        .abs()
        .min(1.)
}
pub(super) fn at(track: &[Knot], t: f64, p: &RigProfile, base: HandSolution) -> HandSolution {
    let i = track.partition_point(|k| k.time < t);
    let Some(b) = track.get(i) else {
        return base;
    };
    if b.time == t {
        return if b.choice != 0 { b.hand } else { base };
    }
    let Some(a) = i.checked_sub(1).and_then(|i| track.get(i)) else {
        return base;
    };
    if a.choice == 0 && b.choice == 0 || b.time - a.time > 0.012 {
        return base;
    }
    let f = (t - a.time) / (b.time - a.time);
    let rotation = super::grip_transfer::mix(a.hand.rotation, b.hand.rotation, f);
    let tip = super::add(base.tip, lerp(a.tip_offset, b.tip_offset, f));
    let wrist = sub(tip, p.offset(1, rotation));
    // A zero choice follows the live elbow. Its stored witness predates
    // clearance refinement and can disagree by a full swivel step with
    // the pose returned exactly at the knot.
    let elbow = |k: &Knot| {
        if k.choice == 0 {
            base.middle
        } else {
            k.hand.middle
        }
    };
    let (middle, end) = two_bone_lengths(
        p.roots[1],
        wrist,
        sub(lerp(elbow(a), elbow(b), f), p.roots[1]),
        p.lengths[1],
    );
    if distance(wrist, end) > 1e-7 {
        return base;
    }
    HandSolution {
        middle,
        end,
        tip,
        rotation,
        ..base
    }
}

#[derive(Clone, Copy)]
struct Choice {
    id: u16,
    hand: HandSolution,
    cost: f64,
    parent: usize,
}

struct Step {
    time: f64,
    original: HandSolution,
    choices: Vec<Choice>,
}

fn finish(steps: &mut Vec<Step>, track: &mut Vec<Knot>) -> Result<(), String> {
    if steps.last().is_some_and(|s| s.choices[0].id != 0) {
        return Err("준비된 연주의 물리 팔 경로가 유효하지 않습니다.".into());
    }
    // The baseline is always candidate zero and connects the two boundaries.
    let mut index = 0;
    let start = track.len();
    for step in steps.drain(..).rev() {
        let c = step.choices[index];
        track.push(Knot {
            time: step.time,
            hand: c.hand,
            choice: c.id,
            tip_offset: sub(c.hand.tip, step.original.tip),
        });
        index = c.parent;
    }
    track[start..].reverse();
    Ok(())
}
/// Connect candidate poses across time. The original motion is always present,
/// so an isolated inward hand or low elbow cannot force a discontinuity.
fn connect(
    prev: Option<&Step>,
    time: f64,
    right: HandSolution,
    candidates: Vec<(u16, HandSolution, f64)>,
    transfer: bool,
) -> Vec<Choice> {
    let mut choices = Vec::new();
    for (id, hand, gain) in candidates {
        if prev.is_none() && id != 0 {
            continue;
        }
        let mut best = if prev.is_none() { 0. } else { f64::INFINITY };
        let mut parent = 0;
        if let Some(prev) = prev {
            let dt = (time - prev.time).max(1e-8);
            let max_turn = 2. * difference(prev.original.rotation, right.rotation).sqrt() + 7. * dt;
            let max_elbow = distance(prev.original.middle, right.middle) + 0.75 * dt;
            let wrist_offset = sub(right.end, hand.end);
            for (i, old) in prev.choices.iter().enumerate() {
                // All three travel penalties are nonnegative. Even a
                // stationary connection must strictly beat the first
                // witness. Keep the subtraction in the same order below.
                if old.cost - gain * dt >= best {
                    continue;
                }
                let turn = 2. * difference(old.hand.rotation, hand.rotation).sqrt();
                if turn > max_turn + 1e-8 {
                    continue;
                }
                let travel = distance(old.hand.middle, hand.middle);
                if travel > max_elbow + 1e-8 {
                    continue;
                }
                // A forearm lift can change while the elbow and shaft
                // orientation stay still. Above a free travel speed, limit
                // the change in the wrist offset vector. Comparing only
                // lengths would allow a fast reversal at the same speed.
                let wrist = distance(old.hand.end, hand.end);
                if (id > LAST_PIVOT || old.id > LAST_PIVOT)
                    && wrist > FREE_WRIST_SPEED * dt
                    && distance(sub(prev.original.end, old.hand.end), wrist_offset)
                        > MAX_LIFT_VELOCITY_CHANGE * dt + 1e-8
                {
                    continue;
                }
                let cost = old.cost
                    + (0.0008 * turn.powi(2) + 0.05 * travel.powi(2) + 0.003 * wrist.powi(2)) / dt
                    - gain * dt;
                if cost < best {
                    best = cost;
                    parent = i;
                }
            }
        }
        if best.is_finite() {
            choices.push(Choice {
                id,
                hand,
                cost: best,
                parent,
            });
        }
    }
    if !transfer && choices.len() > 65 {
        choices[1..].select_nth_unstable_by(64, |a, b| a.cost.total_cmp(&b.cost));
        choices.truncate(65);
    }
    choices
}

impl Motion {
    // Zero retains the routed pose. The remaining ordinals refer to the
    // bounded pivot and joint-space families below, never to arbitrary poses.
    pub(super) fn prepare_rebound_path(&mut self, saved: Option<&[u16]>) -> Result<(), String> {
        let invalid = || "준비된 연주의 물리 팔 경로가 유효하지 않습니다.".to_owned();
        if saved.is_some_and(|ids| !ids.is_empty())
            && (self.requested_grip_profile.is_none() || self.profile.is_none())
        {
            return Err(invalid());
        }
        let Some(requested) = &self.requested_grip_profile else {
            return Ok(());
        };
        let Some(base) = &self.profile else {
            return Ok(());
        };
        let hits: Vec<_> = self.limbs[1].iter().map(|&i| &self.plan.hits[i]).collect();
        let mut times = self.inspection_times();
        let end = self.plan.duration + crate::model::TAIL;
        times.extend((0..=(end * 120.).ceil() as usize).map(|i| i as f64 / 120.));
        times.sort_by(f64::total_cmp);
        times.dedup_by(|a, b| *a == *b);
        let mut track: Vec<Knot> = Vec::new();
        let mut steps: Vec<Step> = Vec::new();
        let mut endpoints = None;
        for t in times {
            let j = hits.partition_point(|h| h.time < t);
            let before = j.checked_sub(1).and_then(|i| hits.get(i)).copied();
            let after = hits.get(j).copied();
            let Some((a, b)) = before.or(after).zip(after.or(before)) else {
                continue;
            };
            let gap = b.time - a.time;
            let repeated = a.piece_id == b.piece_id
                && b.target[0] < 0.
                && before.is_some()
                && after.is_some()
                && gap <= 0.45;
            let crossed = a.target[0] > 0. && b.target[0] < 0. && gap <= 0.8;
            // Reserve a small lead-in for an incoming repeating stroke.
            let entering = b.target[0] < 0.
                && hits.get(j + 1).is_some_and(|n| n.piece_id == b.piece_id)
                && (0.0..0.15).contains(&(b.time - t));
            let leaving = j >= 2
                && a.target[0] < 0.
                && hits[j - 2].piece_id == a.piece_id
                && t - a.time < 0.15;
            if !repeated && !crossed && !entering && !leaving {
                finish(&mut steps, &mut track)?;
                continue;
            }
            let yaw = crate::body_motion::at(&self.body_turns, t);
            let routed = base.turned(yaw);
            let p = requested.turned(yaw);
            let controls = crate::hand_coordination::at_with_orientations(
                &self.hand_swivels,
                &self.hand_orientations,
                t,
            );
            let hands = [0, 1].map(|l| {
                let (tip, pitch) = self.stroke_at(l, t);
                self.hand_solution_at(t, l, &routed, &controls, tip, pitch)
            });
            let [Some(left), Some(right)] = hands else {
                continue;
            };
            let wanted = saved
                .map(|ids| {
                    ids.get(track.len() + steps.len())
                        .copied()
                        .ok_or_else(invalid)
                })
                .transpose()?;
            if wanted == Some(0) {
                let choices = connect(steps.last(), t, right, vec![(0, right, 0.)], crossed);
                if choices.is_empty() {
                    return Err(invalid());
                }
                steps.push(Step {
                    time: t,
                    original: right,
                    choices,
                });
                continue;
            }
            let piece = self.contact_piece_at(1, t);
            let geometry = |h: &HandSolution| {
                super::forearm_roll::geometry_limits(&p, 1, h, self.equipment.as_deref(), piece, 0.)
            };
            let pose = |h: &HandSolution| super::forearm_roll::pose_limits(&p, 1, h);
            // Equipment contact exemptions depend on which side of the
            // surface the tip occupies. Inspect the actual f32 replay pose.
            let rendered_tool = |h: &HandSolution| {
                let f = |v: f64| (v as f32) as f64;
                let rendered = HandSolution {
                    middle: h.middle.map(f),
                    end: h.end.map(f),
                    tip: h.tip.map(f),
                    rotation: h.rotation.map(f),
                    ..*h
                };
                self.equipment.as_deref().map_or(f64::INFINITY, |kit| {
                    crate::equipment_motion::physical_tool_to_limit(
                        &routed, 1, &rendered, kit, piece, 0.,
                    )
                })
            };
            let physical = rendered_tool(&right).min(0.);
            let orig = geometry(&right);
            let posture = pose(&right);
            let paired = super::forearm_roll::pair_limits(&p, &[left, right]);
            // Reject an invalid wrist or palm before measuring both the
            // rounded tool and the full-precision arm against the entire kit.
            let passes = |(x, y): (f64, f64)| x >= y.min(0.) - 1e-8;
            let ok = |h: &HandSolution| {
                pose(h).into_iter().zip(posture).all(passes)
                    && rendered_tool(h) >= physical - 1e-9
                    && geometry(h).into_iter().zip(orig).all(passes)
                    && super::forearm_roll::pair_limits(&p, &[left, *h])
                        .into_iter()
                        .zip(paired)
                        .all(passes)
            };
            let flex = p.wrist_deviation(1, &right);
            let mut candidates = Vec::new();
            if wanted.is_none() {
                candidates.push((0, right, 0.));
            }
            let mut ordinal = 0_u16;
            let mut add_candidate = |id, h: HandSolution, benefit: f64| {
                if benefit <= -0.08 || !ok(&h) {
                    return;
                }
                candidates.push((id, h, benefit));
            };
            let anchor = if crossed { p.roots[1] } else { right.middle };
            let original_cost = p.hand_grip_preference_cost(1, right.rotation);
            for i in -PIVOT_STEPS..=PIVOT_STEPS {
                if i == 0 {
                    continue;
                }
                ordinal += 1;
                if wanted.is_some_and(|id| id != ordinal) {
                    continue;
                }
                let h = right.pivot_at_tip(anchor, i as f64 * 0.045);
                let gain = if crossed {
                    (right.middle[1] - h.middle[1]) * 20.
                } else {
                    original_cost - p.hand_grip_preference_cost(1, h.rotation)
                        + p.inward_palm_gain(1, right.rotation, h.rotation)
                };
                add_candidate(ordinal, h, gain);
            }
            if crossed && wanted.is_none_or(|id| id > ordinal) {
                let envelope = (std::f64::consts::PI * (t - a.time) / gap).sin().powi(2);
                if endpoints.as_ref().is_none_or(|(id, _, _)| *id != j) {
                    let pose = |time| {
                        let root = base.turned(crate::body_motion::at(&self.body_turns, time));
                        let c = crate::hand_coordination::at_with_orientations(
                            &self.hand_swivels,
                            &self.hand_orientations,
                            time,
                        );
                        let (tip, pitch) = self.stroke_at(1, time);
                        self.hand_solution_at(time, 1, &root, &c, tip, pitch)
                    };
                    endpoints = pose(a.time)
                        .zip(pose(b.time))
                        .map(|(from, to)| (j, from, to));
                }
                if let Some((_, from, to)) = endpoints {
                    let u = super::smooth((t - a.time) / gap);
                    let root = p.roots[1];
                    let extend = |base, dir, length| {
                        super::add(base, super::mul(super::normalized(dir), length))
                    };
                    let upper = lerp(sub(from.middle, root), sub(to.middle, root), u);
                    let lower = lerp(sub(from.end, from.middle), sub(to.end, to.middle), u);
                    let straight = super::grip_transfer::mix(from.rotation, to.rotation, u);
                    for side in [0., 0.06, 0.14] {
                        for lift in [0., 0.06, 0.14, 0.22] {
                            let dir = super::add(upper, [side * envelope, 0., 0.]);
                            let forearm = super::add(lower, [0., lift * envelope, 0.04 * envelope]);
                            for step in 1..=10 {
                                if wanted.is_some_and(|id| id > ordinal + 3 || id <= ordinal) {
                                    ordinal += 3;
                                    continue;
                                }
                                let w = step as f64 / 10.;
                                let middle = extend(
                                    root,
                                    lerp(sub(right.middle, root), dir, w),
                                    p.lengths[1][0],
                                );
                                let end = extend(
                                    middle,
                                    lerp(sub(right.end, right.middle), forearm, w),
                                    p.lengths[1][1],
                                );
                                for orient in [0., 0.5, 1.] {
                                    ordinal += 1;
                                    if wanted.is_some_and(|id| id != ordinal) {
                                        continue;
                                    }
                                    let rotation = super::grip_transfer::mix(
                                        right.rotation,
                                        straight,
                                        w * orient,
                                    );
                                    let tip = super::add(end, p.offset(1, rotation));
                                    let h = HandSolution {
                                        middle,
                                        end,
                                        tip,
                                        rotation,
                                        ..right
                                    };
                                    add_candidate(
                                        ordinal,
                                        h,
                                        (right.middle[1] - middle[1]) * 20.
                                            - 0.25 * (p.wrist_deviation(1, &h) - flex).abs(),
                                    );
                                }
                            }
                        }
                    }
                }
            }
            let choices = connect(steps.last(), t, right, candidates, crossed);
            if choices.is_empty() {
                return Err(invalid());
            }
            steps.push(Step {
                time: t,
                original: right,
                choices,
            });
        }
        finish(&mut steps, &mut track)?;
        if saved.is_some_and(|s| s.len() != track.len()) {
            return Err(invalid());
        }
        self.rebound_path = track;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neutral_elbow_follows_the_refined_pose_on_both_sides_of_a_rebound() {
        let p = RigProfile::primitive();
        let middle = super::super::add(p.roots[1], [0., -p.lengths[1][0], 0.]);
        let end = super::super::add(middle, [0., 0., p.lengths[1][1]]);
        let rotation = p.contact_rotations[1];
        let original = HandSolution {
            middle,
            end,
            rotation,
            tip: super::super::add(end, p.offset(1, rotation)),
            reachable: true,
        };
        let base = original.swivel_elbow(p.roots[1], 0.04);
        let active = original.swivel_elbow(p.roots[1], 0.06);
        let knot = |time, choice, hand| Knot {
            time,
            hand,
            choice,
            tip_offset: [0.; 3],
        };
        let dt = 1. / 120.;
        let track = [
            knot(-dt, 1, active),
            knot(0., 0, original),
            knot(dt, 1, active),
        ];
        assert!(distance(base.middle, original.middle) > 0.003);
        for t in [-1e-9, 0., 1e-9] {
            let h = at(&track, t, &p, base);
            assert!(distance(h.middle, base.middle) < 1e-8);
            assert!(distance(h.end, base.end) < 1e-8);
            assert_eq!((h.tip, h.rotation), (base.tip, base.rotation));
        }
        assert_eq!(at(&track, dt, &p, base).middle, active.middle);
    }

    fn arm(angle: f64) -> HandSolution {
        let (s, c) = angle.sin_cos();
        let end = [0.2, 1.0 + 0.25 * s, 0.25 * c];
        HandSolution {
            middle: [0.2, 1., 0.],
            end,
            tip: super::super::add(end, [0., 0., 0.34]),
            rotation: [0., 0., 0., 1.],
            reachable: true,
        }
    }

    #[test]
    fn rebound_connection_retains_first_equal_cost_and_later_improvements() {
        let hand = arm(0.);
        let step = Step {
            time: 0.,
            original: hand,
            choices: [0., 0., 1., -0.5, -0.5]
                .map(|cost| Choice {
                    id: 0,
                    hand,
                    cost,
                    parent: 0,
                })
                .to_vec(),
        };
        for gain in [-0.05, 0., 3.] {
            let next = connect(Some(&step), 0.01, hand, vec![(0, hand, gain)], true);
            assert_eq!(next[0].parent, 3);
            assert_eq!(next[0].cost, -0.5 - gain * 0.01);
        }
    }

    #[test]
    fn a_lift_cannot_jump_between_levels_at_a_stationary_elbow() {
        let lift = LAST_PIVOT + 1;
        let step = |id, hand| Step {
            time: 0.,
            original: arm(0.),
            choices: vec![Choice {
                id,
                hand,
                cost: 0.,
                parent: 0,
            }],
        };
        let dt = 1. / 120.;
        let level = step(0, arm(0.));
        let high = arm(0.24);
        let next = |before: &Step, time, original, id, hand| {
            connect(Some(before), time, original, vec![(id, hand, 1.)], true)
        };
        assert!(next(&level, dt, arm(0.), lift, high).is_empty());
        assert!(next(&step(lift, high), dt, arm(0.), 0, arm(0.)).is_empty());
        assert!(next(&step(lift, high), dt, arm(0.), lift + 30, arm(0.)).is_empty());
        assert_eq!(next(&level, dt, arm(0.), lift, arm(0.018)).len(), 1);
        assert_eq!(next(&level, 0.11, arm(0.), lift, high).len(), 1);
        // A fast underlying stroke must always remain available.
        assert_eq!(next(&level, dt, high, 0, high).len(), 1);
        assert_eq!(next(&level, dt, high, lift, high).len(), 1);
        assert!(next(&level, dt, high, lift, arm(-0.24)).is_empty());
        assert_eq!(next(&level, dt, high, lift, arm(0.22)).len(), 1);
    }
}
