//! Join different playing surfaces in the free interval between actual contacts.
//! Contact poses, the stick socket and both segment lengths stay fixed.
use super::{add, distance, lerp, mul, smooth, sub, two_bone_lengths, Motion};
use crate::rig::{GripApproach, HandSolution, RigProfile};

// The excursion that justifies lowering the elbow also bounds what that
// cosmetic adjustment alone may change along a clear transfer.
const ELBOW_RISE: f64 = 0.035;

fn follows_guide(original: &HandSolution, candidate: &HandSolution) -> bool {
    distance(original.tip, candidate.tip) <= ELBOW_RISE
        && distance(original.end, candidate.end) <= ELBOW_RISE
}

#[derive(Clone, Copy, Debug)]
enum TipPath {
    Chord,
    Follow,
    AroundTorso,
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Transfer {
    choice: u16,
    rebound: Option<HandSolution>,
    start: f64,
    end: f64,
    hands: [HandSolution; 2],
    lift: f64,
    forward: f64,
    settle: f64,
    path: TipPath,
    blend: f64,
    orient: f64,
    focus: f64,
    radius: f64,
}

pub(super) fn mix(a: [f64; 4], b: [f64; 4], t: f64) -> [f64; 4] {
    let sign = if a.iter().zip(b).map(|(x, y)| x * y).sum::<f64>() < 0. {
        -1.
    } else {
        1.
    };
    let v: [f64; 4] = std::array::from_fn(|i| a[i] * (1. - t) + sign * b[i] * t);
    let n = v.iter().map(|x| x * x).sum::<f64>().sqrt();
    v.map(|x| x / n)
}

impl Transfer {
    pub(super) fn selection(&self) -> (f64, u16) {
        (self.start, self.choice)
    }
    fn rebound_rotation(
        &self,
        rest: HandSolution,
        p: &RigProfile,
        time: f64,
        base: HandSolution,
    ) -> ([f64; 4], f64) {
        let tip = base.tip;
        let delta = (tip[1] - rest.tip[1]) / distance(rest.tip, rest.end);
        let pitch = -self.orient * delta.clamp(-0.8, 0.8).asin();
        let shaft = crate::rig::rotate(rest.rotation, p.tip_offsets[1]);
        let len = shaft[0].hypot(shaft[2]).max(1e-9);
        let (sn, cs) = (pitch / 2.).sin_cos();
        let x = shaft[2] / len * sn;
        let z = -shaft[0] / len * sn;
        let [a, b, c, d] = rest.rotation;
        let turn = [
            cs * a + x * d - z * b,
            cs * b + z * a - x * c,
            cs * c + z * d + x * b,
            cs * d - x * a - z * c,
        ];
        let ease = self.blend * smooth((time - self.start).min(self.end - time) / 0.08);
        let rotation = mix(base.rotation, turn, ease);

        (rotation, ease)
    }
    fn rebound_hand(
        rest: HandSolution,
        p: &RigProfile,
        base: HandSolution,
        rotation: [f64; 4],
        ease: f64,
    ) -> Option<HandSolution> {
        let tip = base.tip;
        let wrist = sub(tip, p.offset(1, rotation));
        let pole = sub(lerp(base.middle, rest.middle, ease), p.roots[1]);
        let (middle, end) = two_bone_lengths(p.roots[1], wrist, pole, p.lengths[1]);
        (distance(end, wrist) < 1e-6).then_some(HandSolution {
            middle,
            end,
            tip,
            rotation,
            reachable: true,
        })
    }
    fn sample(&self, p: &RigProfile, time: f64, base: HandSolution) -> Option<HandSolution> {
        let u = (time - self.start) / (self.end - self.start);
        if u <= 0. || u >= 1. {
            return Some(base);
        }
        if let Some(rest) = self.rebound {
            let (rotation, ease) = self.rebound_rotation(rest, p, time, base);
            return Self::rebound_hand(rest, p, base, rotation, ease);
        }
        let f = smooth(u);
        let [a, b] = self.hands;
        let arc = 4. * f * (1. - f);
        let envelope = smooth((1. - ((u - self.focus).abs() / self.radius).powi(2)).max(0.));
        if envelope == 0. && self.settle == 0. {
            return Some(base);
        }
        let ease = envelope * self.blend * smooth((u.min(1. - u) * 8.).min(1.));
        let [right, ahead] = crate::clearance::body_axes(p);
        let follows_stroke = !matches!(self.path, TipPath::Chord);
        let direction = match self.path {
            TipPath::AroundTorso => mul(add(right, ahead), std::f64::consts::FRAC_1_SQRT_2),
            _ => ahead,
        };
        let tip = lerp(
            base.tip,
            add(
                if follows_stroke {
                    base.tip
                } else {
                    lerp(a.tip, b.tip, f)
                },
                add(
                    [0., self.lift * arc, 0.],
                    mul(direction, self.forward * arc),
                ),
            ),
            ease,
        );
        let rotation = mix(
            base.rotation,
            mix(a.rotation, b.rotation, f),
            self.orient * ease,
        );
        let end = sub(tip, p.offset(1, rotation));
        let pole = sub(
            if follows_stroke {
                add(
                    base.middle,
                    mul(add(right, [0., -1., 0.]), ease * self.forward),
                )
            } else {
                lerp(base.middle, lerp(a.middle, b.middle, f), ease)
            },
            p.roots[1],
        );
        let (middle, actual) = two_bone_lengths(p.roots[1], end, pole, p.lengths[1]);
        if distance(actual, end) >= 1e-6 {
            return None;
        }
        let h = HandSolution {
            end,
            middle,
            tip,
            rotation,
            reachable: true,
        };
        if self.settle == 0. {
            return Some(h);
        }
        // The contact heights set the ceiling for the free swing. Swivelling
        // around the wrist preserves its rotation, position and stick rebound.
        let ceiling = a.middle[1] + (b.middle[1] - a.middle[1]) * f + 0.012;
        let excess = (middle[1] - ceiling).max(0.);
        if excess <= 0. {
            return Some(h);
        }
        let step = self.settle * smooth(u.min(1. - u) * 8.) * (excess / 0.045).min(1.);
        Some(lower_elbow(h, p.roots[1], excess, step))
    }
}

fn lower_elbow(h: HandSolution, root: [f64; 3], excess: f64, limit: f64) -> HandSolution {
    // On the shoulder-to-wrist circle the vertical component is
    // radial.y * cos(turn) + tangent.y * sin(turn). Follow the
    // downhill branch continuously, stopping at the ceiling, the
    // lowest point on that arc or the original swivel limit.
    let axis = super::normalized(sub(h.end, root));
    let offset = sub(h.middle, root);
    let y = offset[1] - super::dot(offset, axis) * axis[1];
    let slope = axis[2] * offset[0] - axis[0] * offset[2];
    let amplitude = y.hypot(slope);
    if amplitude < 1e-9 {
        return h;
    }
    let start = slope.abs().atan2(y);
    let goal = ((y - excess) / amplitude).clamp(-1., 1.).acos();
    // At the top the two directions are equally good. Bring the
    // correction to zero as the preferred side changes.
    let gain = smooth(slope.abs() / 0.015);
    let angle = -(goal - start).clamp(0., limit).copysign(slope) * gain;
    h.swivel_elbow(root, angle)
}

fn probe_order(first: usize, count: usize) -> impl Iterator<Item = usize> {
    std::iter::once(first)
        .chain(0..first)
        .chain(first + 1..count)
}

// A transfer can move a palm violation to a different sample without
// worsening the interval's worst deficit or its failure count. At a stored
// hand control the same strict policy as restoration must still hold.
fn control_time(controls: &[crate::hand_coordination::OrientationSample], t: f64) -> Option<f64> {
    let i = controls.partition_point(|c| c.time < t - 1e-9);
    controls
        .get(i)
        .filter(|c| (c.time - t).abs() < 1e-9 && c.orientations[1].is_some())
        .map(|c| c.time)
}

impl Motion {
    // The earlier roll solver can spend its whole elbow range in a
    // single tick. The transfer may still carry some of that motion.
    // Keep the entire smoothing window inside a settled free swing.
    pub(super) fn sharp_transfer_turns(&self) -> Vec<f64> {
        let mut turns = Vec::new();
        for route in &self.grip_transfers {
            if route.settle == 0. || route.end - route.start < 0.18 {
                continue;
            }
            let i = self
                .forearm_roll
                .partition_point(|s| s.0 < route.start + 0.09);
            for window in self.forearm_roll[i..].windows(2) {
                let (a, b) = (window[0], window[1]);
                if b.0 > route.end - 0.09 {
                    break;
                }
                if b.0 - a.0 < 0.003 && (b.2 - a.2).abs() > 0.3 {
                    turns.push((a.0 + b.0) * 0.5);
                    if turns.len() == 2 {
                        return turns;
                    }
                    break;
                }
            }
        }
        turns
    }

    pub(super) fn transfer_hand(
        &self,
        time: f64,
        p: &RigProfile,
        base: HandSolution,
    ) -> HandSolution {
        let i = self.grip_transfers.partition_point(|s| s.end < time);
        let routed = self
            .grip_transfers
            .get(i)
            .filter(|s| s.start <= time)
            .and_then(|s| s.sample(p, time, base))
            .unwrap_or(base);
        super::rebound_path::at(&self.rebound_path, time, p, routed)
    }
    // A worker records the winning ordinal within each canonical phrase.
    // On installation rebuild the endpoints and assess that candidate against
    // the same original path. Settling is a bounded refinement of the winner.
    pub(super) fn prepare_grip_transfers(
        &mut self,
        saved: Option<&[(f64, u16)]>,
    ) -> Result<(), String> {
        let invalid = || "준비된 연주의 물리 팔 경로가 유효하지 않습니다.".to_owned();
        let Some(profile) = self.requested_grip_profile.as_ref() else {
            return if saved.is_none_or(<[_]>::is_empty) {
                Ok(())
            } else {
                Err(invalid())
            };
        };
        let base = self.profile.as_ref().unwrap();
        let mut selected: Vec<Transfer> = Vec::new();
        let times = self.inspection_times();
        let indices = &self.limbs[1];
        let mut i = 0;
        while i + 1 < indices.len() {
            let a = &self.plan.hits[indices[i]];
            i += 1;
            let repeated = a.piece_id == self.plan.hits[indices[i]].piece_id;
            if repeated {
                while i + 1 < indices.len()
                    && self.plan.hits[indices[i + 1]].piece_id == a.piece_id
                    && self.plan.hits[indices[i + 1]].time - self.plan.hits[indices[i]].time <= 0.45
                    && self.plan.hits[indices[i + 1]].time - a.time <= 2.
                {
                    i += 1;
                }
            }
            let b = &self.plan.hits[indices[i]];
            let (start, end) = (a.time, b.time);
            if end - start < 0.08
                || (!repeated && (end - start > 0.8 || b.target[0] >= a.target[0]))
                || (repeated && (a.target[0] >= 0. || end - start > 2.))
            {
                continue;
            }
            let mut ordinal = 0_u16;
            let target = if let Some(choices) = saved {
                let Some(&(time, choice)) = choices.get(selected.len()) else {
                    break;
                };
                if time != start {
                    continue;
                }
                Some(choice)
            } else {
                None
            };
            let mut ts = vec![start, end];
            let range = times.partition_point(|t| *t <= start)..times.partition_point(|t| *t < end);
            ts.extend_from_slice(&times[range]);
            let steps = ((end - start) * 120.).ceil() as usize;
            ts.extend((1..steps).map(|i| start + (end - start) * i as f64 / steps as f64));
            ts.sort_by(f64::total_cmp);
            ts.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
            // The merged grid may have kept a nearly coincident lattice
            // sample. Evaluate the original control time exactly.
            let mandatory: Vec<_> = ts
                .iter_mut()
                .map(|t| {
                    if let Some(time) = control_time(&self.hand_orientations, *t) {
                        *t = time;
                        true
                    } else {
                        false
                    }
                })
                .collect();
            let samples: Vec<_> = ts
                .iter()
                .filter_map(|&t| {
                    let yaw = crate::body_motion::at(&self.body_turns, t);
                    let p = base.turned(yaw);
                    let controls = crate::hand_coordination::at_with_orientations(
                        &self.hand_swivels,
                        &self.hand_orientations,
                        t,
                    );
                    let hands = [0, 1].map(|l| {
                        let (tip, pitch) = self.stroke_at(l, t);
                        self.hand_solution_at(t, l, &p, &controls, tip, pitch)
                    });
                    Some((t, profile.turned(yaw), [hands[0]?, hands[1]?]))
                })
                .collect();
            if samples.len() != ts.len() {
                continue;
            }
            let ends = [samples[0].2[1], samples.last().unwrap().2[1]];
            // Nearby transfer candidates often fail at the same point in the
            // phrase. Test the last rejected sample first. Limits are minima,
            // counts and peak lift, so a partial rejection cannot improve.
            // Keep candidate order and accumulate palm gain in score order.
            let mut first = 0;
            let mut cache = Vec::new();
            let mut assess = |candidate: Option<&Transfer>,
                              bounds: Option<(&[f64; 11], &[usize; 11])>,
                              best_transfer: Option<(f64, f64)>,
                              best_gain: f64| {
                let mut gain = 0.;
                cache.clear();
                // A repeated stroke must strictly improve palm gain before it
                // can win. Score rotations in time order. Only solve the arm and
                // check geometry for a potential winner. Every sample
                // must still reach the original contact with fixed bones.
                if let Some((route, rest)) = candidate.and_then(|r| r.rebound.map(|h| (r, h))) {
                    for (t, p, pair) in &samples {
                        let u = (*t - route.start) / (route.end - route.start);
                        let (rotation, ease) = if u <= 0. || u >= 1. {
                            (pair[1].rotation, None)
                        } else {
                            let (rotation, ease) = route.rebound_rotation(rest, p, *t, pair[1]);
                            (rotation, Some(ease))
                        };
                        gain += p.inward_palm_gain(1, pair[1].rotation, rotation);
                        cache.push((rotation, ease));
                    }
                    if gain <= best_gain {
                        return None;
                    }
                }
                let mut worst = [0_f64; 11];
                let mut counts = [0_usize; 11];
                let keep_guide = !repeated
                    && bounds.is_some_and(|(limits, counts)| limits[4] >= 0. && counts[5] == 0);
                let mut lift = 0_f64;
                for index in probe_order(first, samples.len()) {
                    let (t, p, pair) = &samples[index];
                    let h = if let Some((&(rotation, ease), rest)) =
                        cache.get(index).zip(candidate.and_then(|r| r.rebound))
                    {
                        if let Some(ease) = ease {
                            Transfer::rebound_hand(rest, p, pair[1], rotation, ease)?
                        } else {
                            pair[1]
                        }
                    } else if let Some(route) = candidate {
                        let Some(hand) = route.sample(p, *t, pair[1]) else {
                            first = index;
                            return None;
                        };
                        hand
                    } else {
                        pair[1]
                    };
                    if candidate.is_some()
                        && mandatory[index]
                        && !p.hand_orientation_policy_valid(1, h.rotation)
                    {
                        first = index;
                        return None;
                    }
                    // Lowering a high elbow should not replace a clear wrist
                    // path with a different swing. Core or arm recovery retains its
                    // full search, with the usual pair and equipment checks.
                    if keep_guide && !follows_guide(&pair[1], &h) {
                        first = index;
                        return None;
                    }
                    lift = lift.max(h.middle[1] - ends[0].middle[1]);
                    // A transfer wins only on a strictly better minimum
                    // torso gap, then smaller peak lift. Neither component
                    // can improve as we visit the remaining samples.
                    if best_transfer.is_some_and(|best| (worst[4], -lift) <= best) {
                        first = index;
                        return None;
                    }
                    let single = super::forearm_roll::hand_limits(
                        p,
                        1,
                        &h,
                        self.equipment.as_deref(),
                        self.contact_piece_at(1, *t),
                    );
                    let both = || super::forearm_roll::pair_limits(p, &[pair[0], h]);
                    for (i, gap) in single
                        .into_iter()
                        .chain(std::iter::once_with(both).flatten())
                        .enumerate()
                    {
                        worst[i] = worst[i].min(gap);
                        counts[i] += usize::from(gap < -1e-5);
                        if bounds.is_some_and(|(limits, n)| {
                            worst[i] < limits[i] - 1e-6 || counts[i] > n[i]
                        }) {
                            first = index;
                            return None;
                        }
                    }
                }

                Some((worst, counts, lift, gain))
            };
            let (limits, counts, rise, _) = assess(None, None, None, 0.).unwrap();
            if repeated {
                // Repeated strokes can share one relaxed hand orientation. Drive
                // its wrist pitch from the actual stick rise at each source time.
                let (_, ref_profile, ref_hands) = samples
                    .iter()
                    .max_by(|(_, p, a), (_, _, b)| {
                        p.inward_palm_gain(1, b[1].rotation, a[1].rotation)
                            .total_cmp(&0.)
                    })
                    .unwrap();
                let best = ref_hands[1];
                let mut gain = 0.;
                let mut selected_groove = None;
                let mut references = vec![best, ends[0]];
                let normal = self.forearm_normal(start, 1, ends[0].tip);
                for offset in [-1.5, -0.75, 0., 0.75, 1.5] {
                    for pitch in [-0.45, 0., 0.45] {
                        let r = ref_profile.approached_grip(
                            1,
                            best,
                            1.,
                            normal,
                            GripApproach::Constrained(Some([offset, pitch])),
                        );
                        if r.rotation != best.rotation {
                            references.push(r);
                        }
                    }
                }
                for rest in references {
                    for blend in [1., 0.75, 0.5, 0.25] {
                        for orient in [0.55, 0.85, 1.15] {
                            ordinal += 1;
                            if target.is_some_and(|id| id != ordinal) {
                                continue;
                            }
                            let route = Transfer {
                                choice: ordinal,
                                rebound: Some(rest),
                                start,
                                end,
                                hands: ends,
                                blend,
                                orient,
                                path: TipPath::Chord,
                                focus: 0.,
                                radius: 1.,
                                settle: 0.,
                                lift: 0.,
                                forward: 0.,
                            };
                            if let Some((_, _, _, g)) =
                                assess(Some(&route), Some((&limits, &counts)), None, gain)
                            {
                                if g > gain {
                                    gain = g;
                                    selected_groove = Some(route);
                                }
                            }
                        }
                    }
                }
                selected.extend(selected_groove);
                continue;
            }
            if rise < ELBOW_RISE && limits[4] >= 0. {
                continue;
            }
            let mut best = (limits[4], -rise);
            let mut accepted = None;
            let focus_t = samples
                .iter()
                .min_by(|(_, pa, a), (_, pb, b)| {
                    if limits[4] < 0. {
                        crate::clearance::upper_body_core(pa, 1, &a[1])
                            .minimum()
                            .total_cmp(&crate::clearance::upper_body_core(pb, 1, &b[1]).minimum())
                    } else {
                        b[1].middle[1].total_cmp(&a[1].middle[1])
                    }
                })
                .unwrap()
                .0;
            let focus = (focus_t - start) / (end - start);
            for radius in [0.21, 0.38, 0.70, 2.] {
                let mut consider = |lift, forward, blend, orient, path| {
                    ordinal += 1;
                    if target.is_some_and(|id| id != ordinal) {
                        return;
                    }
                    let route = Transfer {
                        choice: ordinal,
                        settle: 0.,
                        rebound: None,
                        path,
                        focus,
                        radius,
                        blend,
                        orient,
                        start,
                        end,
                        hands: ends,
                        lift,
                        forward,
                    };
                    if let Some((after, _, up, _)) =
                        assess(Some(&route), Some((&limits, &counts)), Some(best), 0.)
                    {
                        let score = (after[4], -up);
                        if score > best {
                            best = score;
                            accepted = Some(route);
                        }
                    }
                };
                for lift in [0.025, 0.065, 0.11, 0.16] {
                    for forward in [0., 0.05, 0.10] {
                        for (blend, orient) in [(1., 1.), (1., 0.), (0.5, 0.5), (0.35, 0.)] {
                            consider(lift, forward, blend, orient, TipPath::Chord);
                        }
                        for blend in [1., 0.6] {
                            consider(lift, forward, blend, 0., TipPath::Follow);
                        }
                    }
                }
                // On an inward crossing, also try rounding the torso at the
                // routed height. Lifting farther can push the returning wrist
                // under the raised arm or into nearby hardware.
                if limits[4] < 0. {
                    for travel in [0.025, 0.05, 0.075, 0.10] {
                        consider(0., travel, 1., 0., TipPath::AroundTorso);
                    }
                }
            }
            if let Some(route) = accepted {
                for settle in [0.15, 0.35, 0.55] {
                    let trial = Transfer { settle, ..route };
                    if let Some((after, _, up, _)) =
                        assess(Some(&trial), Some((&limits, &counts)), Some(best), 0.)
                    {
                        let score = (after[4], -up);
                        if score > best {
                            best = score;
                            accepted = Some(trial);
                        }
                    }
                }
            }
            selected.extend(accepted);
        }
        if saved.is_some_and(|s| {
            !selected
                .iter()
                .map(Transfer::selection)
                .eq(s.iter().copied())
        }) {
            return Err(invalid());
        }
        self.grip_transfers = selected;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merged_transfer_grid_uses_the_bounded_hands_exact_control() {
        let q = Some([0., 0., 0., 1.]);
        let controls = [
            crate::hand_coordination::OrientationSample {
                time: 0.1,
                orientations: [q, q],
            },
            crate::hand_coordination::OrientationSample {
                time: 0.2,
                orientations: [q, None],
            },
        ];
        assert_eq!(control_time(&controls, 0.1 - 1e-12), Some(0.1));
        assert_eq!(control_time(&controls, 0.1 + 1e-12), Some(0.1));
        assert_eq!(control_time(&controls, 0.15), None);
        assert_eq!(control_time(&controls, 0.2), None);
    }

    #[test]
    fn conservative_transfer_replays_an_edited_tom_return_with_and_without_worker_memo() {
        let (mut plan, mut profile) = crate::phrase_tests::reference_native_phrase(&[
            (181, 43, 88),
            (107, 38, 89),
            (132, 38, 96),
        ]);
        for frame in profile.hand_frames.as_mut().unwrap() {
            frame.palm_roll_range =
                Some([-std::f64::consts::FRAC_PI_2, std::f64::consts::FRAC_PI_2]);
        }
        for (hit, limb) in plan.hits.iter_mut().zip([1, 0, 1]) {
            hit.limb = Some(limb);
            plan.hand_overrides
                .insert(hit.source_event_id.clone(), limb);
        }
        let request = serde_json::to_string(&profile).unwrap();
        let motion = Motion::initialize_grip(plan, profile, true)
            .unwrap()
            .finish_planning(None)
            .unwrap();
        let hash = &motion.plan.midi_hash;
        let bytes = motion.prepared_json();
        let memo = motion.worker_memo().unwrap();
        for result in [
            Motion::from_prepared_json(&bytes, hash, &request),
            Motion::from_worker_json(&bytes, hash, &request, &memo),
        ] {
            let restored = result.unwrap();
            assert_eq!(restored.plan.hand_overrides, motion.plan.hand_overrides);
            for t in [0.3, 0.1, 0.4, 0.2, 0.3] {
                assert_eq!(restored.evaluate_rig(t), motion.evaluate_rig(t));
            }
        }
    }

    #[test]
    fn lowering_alone_cannot_detour_either_end_of_the_guided_stick() {
        let base = HandSolution {
            middle: [0.22, 1.00, 0.11],
            end: [0.35, 1.03, 0.35],
            tip: [0.35, 1.03, 0.70],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        let mut trial = base;
        trial.middle[1] -= 0.06;
        trial.tip[1] += 0.03;
        trial.end[1] += 0.03;
        assert!(follows_guide(&base, &trial));
        trial.tip[0] += 0.02;
        assert!(!follows_guide(&base, &trial));
        trial.tip = base.tip;
        trial.end[2] -= 0.02;
        assert!(!follows_guide(&base, &trial));
    }

    #[test]
    fn settling_follows_the_height_continuously_on_either_side_of_the_circle() {
        let root = [0., 0., 0.];
        let arm = |x| HandSolution {
            middle: [x, 0.06, 0.15],
            end: [0., 0., 0.30],
            tip: [0., 0., 0.60],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        for x in [0.18, -0.18] {
            let base = arm(x);
            let mut previous = base;
            for j in 0..=600 {
                let excess = j as f64 * 0.0001;
                let next = lower_elbow(base, root, excess, 0.55);
                assert!(distance(next.middle, previous.middle) < 0.00011);
                assert!((base.middle[1] - excess - next.middle[1]).abs() < 1e-10);
                assert_eq!(
                    (base.end, base.tip, base.rotation),
                    (next.end, next.tip, next.rotation)
                );
                for pivot in [root, base.end] {
                    assert!(
                        (distance(base.middle, pivot) - distance(next.middle, pivot)).abs() < 1e-10
                    );
                }
                previous = next;
            }
            let limited = lower_elbow(base, root, 0.4, 0.15);
            assert_eq!(
                limited.middle,
                base.swivel_elbow(root, -0.15_f64.copysign(x)).middle
            );
        }
        for x in [-1e-8, 0., 1e-8] {
            let base = arm(x);
            assert!(distance(base.middle, lower_elbow(base, root, 0.04, 0.55).middle) < 1e-10);
        }
    }

    #[test]
    fn early_rejection_keeps_each_sample_once_including_both_ends() {
        for count in [1, 2, 96, 241] {
            for first in 0..count {
                let mut order: Vec<_> = probe_order(first, count).collect();
                assert_eq!(order[0], first);
                order.sort_unstable();
                assert!(order.into_iter().eq(0..count));
            }
        }
    }

    #[test]
    fn clearance_detour_preserves_socket_lengths_and_contact_poses() {
        let p = RigProfile::primitive();
        let pose = |tip| {
            let rotation = p.contact_rotations[1];
            let (middle, end) = two_bone_lengths(
                p.roots[1],
                sub(tip, p.offset(1, rotation)),
                p.bend_poles[1],
                p.lengths[1],
            );
            HandSolution {
                middle,
                end,
                tip,
                rotation,
                reachable: true,
            }
        };
        let from = pose([0.38, 1.04, 0.48]);
        let to = pose([-0.1, 1.15, 0.45]);
        let route = Transfer {
            choice: 1,
            rebound: None,
            start: 1.,
            end: 1.4,
            hands: [from, to],
            lift: 0.06,
            forward: 0.05,
            settle: 0.15,
            path: TipPath::Chord,
            blend: 0.5,
            orient: 0.5,
            focus: 0.5,
            radius: 0.4,
        };
        for (t, h) in [(1., from), (1.4, to)] {
            let out = route.sample(&p, t, h).unwrap();
            assert_eq!(out.middle, h.middle);
            assert_eq!(out.end, h.end);
            assert_eq!(out.rotation, h.rotation);
            assert_eq!(out.tip, h.tip);
        }
        let mid = pose(lerp(from.tip, to.tip, 0.5));
        let out = route.sample(&p, 1.2, mid).unwrap();
        assert!(distance(out.tip, mid.tip) > 0.01);
        assert!(distance(add(out.end, p.offset(1, out.rotation)), out.tip) < 1e-8);
        assert!((distance(p.roots[1], out.middle) - p.lengths[1][0]).abs() < 1e-8);
        assert!((distance(out.middle, out.end) - p.lengths[1][1]).abs() < 1e-8);

        let around = Transfer {
            path: TipPath::AroundTorso,
            blend: 1.,
            lift: 0.,
            orient: 0.,
            settle: 0.,
            ..route
        };
        for yaw in [-0.25, 0., 0.25] {
            let turned = p.turned(yaw);
            let [right, ahead] = crate::clearance::body_axes(&turned);
            let out = around.sample(&turned, 1.2, mid).unwrap();
            let shift = sub(out.tip, mid.tip);
            assert_eq!(out.tip[1], mid.tip[1]);
            for axis in [right, ahead] {
                assert!((super::super::dot(shift, axis) - 0.05 / 2_f64.sqrt()).abs() < 1e-9);
            }
            assert!((distance(turned.roots[1], out.middle) - p.lengths[1][0]).abs() < 1e-8);
            assert!((distance(out.middle, out.end) - p.lengths[1][1]).abs() < 1e-8);
            assert!(distance(add(out.end, turned.offset(1, out.rotation)), out.tip) < 1e-8);
            for (t, h) in [(1., from), (1.4, to)] {
                assert_eq!(around.sample(&turned, t, h).unwrap().end, h.end);
            }
        }
    }
}
