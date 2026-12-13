//! A last short correction of the actual played shaft. Earlier pitch routing
//! measures static hands. An interpolated wrist or a changed grip can still
//! sweep the shaft through a rim or the other hand's stick.
use super::{forearm_roll, pose_hands, smooth, Motion};
use crate::{
    body_motion, clearance, equipment_motion, hand_coordination,
    model::Vec3,
    posture,
    rig::{HandSolution, RigProfile},
};

const RADIUS: f64 = 0.10;
const PACKING: f64 = 1e-6;
// The regular trajectory is always available outside this fixed repair
// budget. Inspection still covers the full plan, including unresolved clips.
const MAX_WINDOWS: usize = 128;
const MAX_CORE_WINDOWS: usize = 36;
const RECOVERY: f64 = 0.265;
const MAX_ADDED_TURN_RATE: f64 = 7.;
const MIN_RAMP: f64 = 0.015;
const PEAK_PAD: f64 = MIN_RAMP + 0.001;
const SCAN_HZ: f64 = 240.;
const IMPACT_HZ: f64 = 960.;

#[derive(Clone, Copy, Debug)]
pub(super) struct Arc {
    start: f64,
    peak: f64,
    end: f64,
    axis: Vec3,
    angle: f64,
    elbow: bool,
}
type Route = [Option<Arc>; 2];

impl Arc {
    fn allowed(self) -> bool {
        // Maximum derivative of cubic smoothstep is 1.5.
        let ramp = (self.peak - self.start).min(self.end - self.peak);
        ramp > MIN_RAMP && self.angle.abs() * 1.5 <= MAX_ADDED_TURN_RATE * ramp
    }
    fn active(self, time: f64) -> bool {
        time > self.start && time < self.end
    }
    fn at(self, time: f64, root: Vec3, hand: HandSolution) -> HandSolution {
        if !self.active(time) {
            return hand;
        }
        let u = if time < self.peak {
            (time - self.start) / (self.peak - self.start)
        } else {
            (self.end - time) / (self.end - self.peak)
        };
        // A rigid turn preserves the mounted tool, both bone lengths and the
        // hand-to-forearm angle. The correction and its rate vanish at joins.
        let center = if self.elbow { hand.middle } else { root };
        hand.turn_chain(center, self.axis, self.angle * smooth(u))
    }
}

fn packed(hand: HandSolution) -> HandSolution {
    let f = |x: f64| (x as f32) as f64;
    HandSolution {
        middle: hand.middle.map(f),
        end: hand.end.map(f),
        tip: hand.tip.map(f),
        rotation: hand.rotation.map(f),
        ..hand
    }
}

struct Sample {
    time: f64,
    profile: RigProfile,
    hands: [HandSolution; 2],
    before: [[f64; 7]; 2],
    pair: [f64; 4],
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Obstacle {
    Equipment(usize),
    Pair,
    Core(usize),
}

impl Obstacle {
    fn gap(self, s: &Sample) -> f64 {
        match self {
            Self::Equipment(l) => s.before[l][0],
            Self::Pair => s.pair[3],
            Self::Core(l) => s.before[l][4],
        }
    }
}

impl Motion {
    pub(super) fn clear_hand(
        &self,
        limb: usize,
        time: f64,
        profile: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        let track = &self.clearance_arcs[limb];
        let i = track.partition_point(|arc| arc.end <= time);
        track
            .get(i)
            .map_or(hand, |arc| arc.at(time, profile.roots[limb], hand))
    }
    fn arc_sample(&self, time: f64) -> Option<Sample> {
        let yaw = body_motion::at(&self.body_turns, time);
        let base = self.profile.as_ref()?.turned(yaw);
        let controls = hand_coordination::at_with_orientations(
            &self.hand_swivels,
            &self.hand_orientations,
            time,
        );
        let [Some(left), Some(right)] = [0, 1].map(|l| {
            let (tip, pitch) = self.stroke_at(l, time);
            self.hand_solution_at(time, l, &base, &controls, tip, pitch)
        }) else {
            return None;
        };
        let profile = self
            .requested_grip_profile
            .as_ref()
            .map_or(base, |p| p.turned(yaw));
        let hands = [left, right];
        let before = [0, 1].map(|l| self.arc_limits(time, &profile, l, hands[l]));
        let pair = forearm_roll::pair_limits(&profile, &hands.map(packed));
        Some(Sample {
            time,
            profile,
            hands,
            before,
            pair,
        })
    }
    fn arc_limits(&self, time: f64, p: &RigProfile, l: usize, hand: HandSolution) -> [f64; 7] {
        // Clearance is measured in the render buffer, while angular constraints
        // must use the unrounded solve just like the engine's final inspection.
        let mut values = forearm_roll::hand_limits(
            p,
            l,
            &packed(hand),
            self.equipment.as_deref(),
            self.contact_piece_at(l, time),
        );
        values[5] = -posture::anatomical_violation(p, l, hand.tip, &hand).sqrt();
        values[6] = -p.hand_orientation_policy_deficit(l, hand.rotation);
        values
    }
    fn find_arc(&self, times: &[f64], center: f64, obstacle: Obstacle) -> Option<Route> {
        let span = match obstacle {
            Obstacle::Equipment(_) => RADIUS,
            _ => RECOVERY,
        };
        let a = center - span;
        // When shaft order reverses, returning to the old path immediately
        // moves the crossing into the downstroke. Allow the recovery to finish
        // after the projected sticks have separated, still before the next hit.
        let b = center + span;
        let mut grid =
            times[times.partition_point(|t| *t < a)..times.partition_point(|t| *t <= b)].to_vec();
        grid.extend(
            ((a * 480.).ceil() as i64..=(b * 480.).floor() as i64).map(|i| i as f64 / 480.),
        );
        grid.sort_by(f64::total_cmp);
        grid.dedup();
        if grid.iter().any(|&t| self.count_in.is_active(t)) {
            return None;
        }
        let mut samples = grid
            .into_iter()
            .map(|t| self.arc_sample(t))
            .collect::<Option<Vec<_>>>()?;
        samples.sort_by(|s, t| obstacle.gap(s).total_cmp(&obstacle.gap(t)));
        let first = samples.iter().find(|s| (s.time - center).abs() <= RADIUS)?;
        let collision = first.time;
        if obstacle.gap(first) >= -PACKING {
            return None;
        }
        let limbs: &[usize] = match obstacle {
            Obstacle::Equipment(ref l) | Obstacle::Core(ref l) => std::slice::from_ref(l),
            Obstacle::Pair => &[0, 1],
        };
        let mut ranges = Vec::new();
        for &l in limbs {
            let ids = &self.limbs[l];
            let i = ids.partition_point(|&i| self.plan.hits[i].time < collision);
            let mut start = a;
            if i > 0 {
                start = start.max(self.plan.hits[ids[i - 1]].time);
            }
            if let Some(last) = self.clearance_arcs[l].last() {
                start = start.max(last.end);
            }
            let end = ids.get(i).map_or(b, |&id| b.min(self.plan.hits[id].time));
            if start < collision && collision < end {
                ranges.push((l, start, end));
            }
        }
        let mut best = None;
        let mut best_score = f64::INFINITY;
        // Use a longer free swing to separate sticks. Prefer a smaller
        // excursion for a shallow equipment intersection.
        let short: &[(f64, f64, f64)] = match obstacle {
            Obstacle::Equipment(_) => &[
                (0.036, 0., 0.036),
                (0.032, 0., RADIUS),
                (0.06, 0., 0.06),
                (RADIUS, 0., RADIUS),
            ],
            Obstacle::Pair => &[(RADIUS, 0., RADIUS), (0.06, 0., 0.06), (0.036, 0., 0.036)],
            Obstacle::Core(_) => &[
                (0.02, 0., 0.02),
                (0.06, 0., 0.06),
                (0.036, 0., 0.036),
                (RADIUS, 0., RADIUS),
            ],
        };
        let long: &[(f64, f64, f64)] = match obstacle {
            Obstacle::Equipment(_) => &[],
            _ => &[
                (RADIUS, 0., RECOVERY),
                (RADIUS, 0.040, RECOVERY),
                (RADIUS, 0.080, RECOVERY),
                (RECOVERY, -0.040, RECOVERY),
                (RECOVERY, -0.080, RECOVERY),
                (RECOVERY, 0., RECOVERY),
                (RECOVERY, -0.020, RADIUS),
                (RADIUS, 0.020, RECOVERY),
            ],
        };
        for &(lead, delay, tail) in short.iter().chain(long) {
            let peak = collision + delay;
            for amount in [0.003, 0.01, 0.025, 0.05, 0.08, 0.12, 0.18, 0.25, 0.34, 0.42] {
                for &(l, start, end) in &ranges {
                    let start = start.max(collision - lead);
                    let end = end.min(collision + tail);
                    // A scrape can sit a millisecond from an exact impact. Move the
                    // apex into free space, leaving the contact and zero velocity
                    // at both endpoints intact. Recheck the rate on the clipped arc.
                    let (early, late) = (start + PEAK_PAD, end - PEAK_PAD);
                    if early > late {
                        continue;
                    }
                    let peak = peak.clamp(early, late);
                    let template = Arc {
                        start,
                        peak,
                        end,
                        angle: amount,
                        axis: [0.; 3],
                        elbow: false,
                    };
                    if !template.allowed() {
                        continue;
                    }
                    for elbow in [false, true] {
                        for axis in [
                            [1., 0., 0.],
                            [0., 0., 1.],
                            [0., 1., 0.],
                            [1., 0., 1.],
                            [1., 0., -1.],
                            [1., 1., 0.],
                            [1., -1., 0.],
                            [0., 1., 1.],
                            [0., 1., -1.],
                            [1., 1., 1.],
                            [1., 1., -1.],
                            [1., -1., 1.],
                            [1., -1., -1.],
                        ] {
                            for angle in [-amount, amount] {
                                let mut route = [None; 2];
                                route[l] = Some(Arc {
                                    axis,
                                    angle,
                                    elbow,
                                    ..template
                                });
                                if let Some(cost) =
                                    self.arc_cost(&samples, route, obstacle, best_score)
                                {
                                    if cost <= PACKING * PACKING {
                                        return Some(route);
                                    }
                                    best_score = cost;
                                    best = Some(route);
                                }
                            }
                        }
                    }
                }
            }
        }
        if best.is_none() && obstacle == Obstacle::Pair {
            if let [(0, a, b), (1, c, d)] = ranges.as_slice() {
                return self.split_recovery(&samples, collision, [(*a, *b), (*c, *d)]);
            }
        }
        best
    }
    fn split_recovery(
        &self,
        samples: &[Sample],
        collision: f64,
        ranges: [(f64, f64); 2],
    ) -> Option<Route> {
        let mut best = None;
        let mut best_score = f64::INFINITY;
        // A reversal may have no single-arm solution before the next attack.
        // Split the detour across the two shoulders, or let one elbow swing
        // horizontally while the other shoulder lifts. Both ramps are clipped
        // against their own contacts and validated together, never in sequence.
        let yaw = [0., 1., 0.];
        // Try the short symmetric return first. A longer swing may need
        // both hands to lead or trail the closest approach together.
        for (wide, delay) in [
            (false, 0.),
            (true, 0.),
            (true, -0.02),
            (true, 0.02),
            (true, 0.04),
            (true, -0.04),
        ] {
            for (a, b) in [
                (0.12, 0.12),
                (0.22, 0.22),
                (0.25, 0.12),
                (0.18, 0.18),
                (0.25, 0.18),
                (0.25, 0.25),
                (0.30, 0.25),
                (0.30, 0.30),
                (0.34, 0.34),
                (0.36, 0.36),
                (0.42, 0.28),
                (0.42, 0.42),
            ] {
                for (axis, second) in [
                    (yaw, None),
                    ([1., 0., 0.], None),
                    ([0., 0., 1.], None),
                    (yaw, Some([1., 0., 0.])),
                    ([0., 1., 1.], None),
                    ([0., 1., -1.], None),
                    ([1., 0., 1.], None),
                    ([1., 0., -1.], None),
                    ([1., 0., 1.], Some(yaw)),
                    ([1., 0., -1.], Some(yaw)),
                ] {
                    for sign in [-1., 1.] {
                        for swap in [true, false] {
                            let arcs = [0, 1].map(|l| {
                                let (start, end) = ranges[l];
                                let start = if wide {
                                    start
                                } else {
                                    start.max(collision - RADIUS)
                                };
                                let other = (l == 1) ^ swap;
                                Arc {
                                    start,
                                    peak: collision + delay,
                                    end: if wide {
                                        end
                                    } else {
                                        end.min(collision + RADIUS)
                                    },
                                    axis: if other { second.unwrap_or(axis) } else { axis },
                                    angle: if other {
                                        if second.is_some() {
                                            b * sign
                                        } else {
                                            -b * sign
                                        }
                                    } else {
                                        a * sign
                                    },
                                    elbow: other && second.is_some(),
                                }
                            });
                            if !arcs.iter().all(|arc| arc.allowed()) {
                                continue;
                            }
                            let route = arcs.map(Some);
                            if let Some(cost) =
                                self.arc_cost(samples, route, Obstacle::Pair, best_score)
                            {
                                if cost <= PACKING * PACKING {
                                    return Some(route);
                                }
                                best_score = cost;
                                best = Some(route);
                            }
                        }
                    }
                }
            }
        }
        best
    }
    fn arc_cost(
        &self,
        samples: &[Sample],
        route: Route,
        obstacle: Obstacle,
        max_cost: f64,
    ) -> Option<f64> {
        let pair = obstacle == Obstacle::Pair;
        let active = |s: &Sample| route.iter().flatten().any(|arc| arc.active(s.time));
        let evaluated = |s: &Sample| {
            [0, 1].map(|l| {
                route[l].map_or(s.hands[l], |arc| {
                    arc.at(s.time, s.profile.roots[l], s.hands[l])
                })
            })
        };
        if pair {
            for s in samples.iter().filter(|s| active(s)) {
                let hands = evaluated(s).map(packed);
                if clearance::tool_pair_clearance(&s.profile, &hands[0], &hands[1])
                    < posture::MARGIN
                {
                    return None;
                }
            }
        }
        // Most short detours cannot get a folded forearm out of the core.
        // Eliminate those cheaply before the full equipment and posture checks.
        if let Obstacle::Core(l) = obstacle {
            for s in samples.iter().filter(|s| active(s) && s.before[l][4] < 0.) {
                if clearance::core_penetration(&s.profile, l, &packed(evaluated(s)[l])) > 0. {
                    return None;
                }
            }
        }
        let mut cost = 0.;
        for s in samples.iter().filter(|s| active(s)) {
            let moved = evaluated(s);
            let hands = moved.map(packed);
            if !pair
                && clearance::tool_pair_clearance(&s.profile, &hands[0], &hands[1])
                    < s.pair[3].min(posture::MARGIN) - 1e-10
            {
                return None;
            }
            let gaps = clearance::pair_clearance(&s.profile, &hands[0], &hands[1]);
            let penalty = |next: f64, old: f64| (old.min(0.) - next).max(0.).powi(2);
            // Arm and costume envelopes are advisory. Rank feasible routes
            // by additional overlap, counting the pair once even if both move.
            for (next, old) in [gaps.arms, gaps.cross, gaps.sticks].into_iter().zip(s.pair) {
                cost += penalty(next, old);
            }
            for l in 0..2 {
                if !route[l].is_some_and(|arc| arc.active(s.time)) {
                    continue;
                }
                let limits = self.arc_limits(s.time, &s.profile, l, moved[l]);
                let before = s.before[l];
                if matches!(obstacle, Obstacle::Equipment(_)) && limits[0] < 0.
                    || matches!(obstacle, Obstacle::Core(_)) && limits[4] < 0.
                    || [0, 2, 4, 5, 6]
                        .into_iter()
                        .any(|i| limits[i] < before[i].min(0.) - 1e-11)
                {
                    return None;
                }
                cost += penalty(limits[1], before[1]) + penalty(limits[3], before[3]);
            }
            if cost >= max_cost {
                return None;
            }
        }
        Some(cost)
    }
    pub(super) fn prepare_clearance_arcs(&mut self) {
        let Some(p) = self.profile.as_ref().filter(|p| p.hand_frames.is_some()) else {
            return;
        };
        let Some(eq) = self.equipment.as_deref() else {
            return;
        };
        let mut times = self.inspection_times();
        let end = self.plan.duration + crate::model::TAIL;
        times.extend(
            (-(crate::model::PRE_ROLL * SCAN_HZ) as i64..=(end * SCAN_HZ).floor() as i64)
                .map(|i| i as f64 / SCAN_HZ),
        );
        // The attack and release can graze an adjacent head between regular
        // samples. Densify only around source hand contacts.
        for hit in &self.plan.hits {
            if matches!(hit.limb, Some(0 | 1)) {
                let i = (hit.time * IMPACT_HZ).round() as i64;
                times.extend((i - 5..=i + 5).map(|j| j as f64 / IMPACT_HZ));
            }
        }
        times.sort_by(f64::total_cmp);
        times.dedup();
        let mut windows = Vec::new();
        let mut last = [f64::NEG_INFINITY; 5];
        let mut core_count = 0;
        for &t in &times {
            if self.count_in.is_active(t) {
                continue;
            }
            let hands = pose_hands(&self.evaluate_rig(t));
            let pair = clearance::tool_pair_clearance(p, &hands[0], &hands[1]);
            let equipment = [0, 1].map(|l| {
                equipment_motion::query_tool(p, l, &hands[l], eq, self.contact_piece_at(l, t))
                    .physical_tool
            });
            let turned = p.turned(body_motion::at(&self.body_turns, t));
            let mut offer = |kind: usize, obstacle: Obstacle, bad: bool| {
                let core = matches!(obstacle, Obstacle::Core(_));
                let budget = if core {
                    core_count < MAX_CORE_WINDOWS
                } else {
                    windows.len() - core_count < MAX_WINDOWS
                };
                if bad && budget && t > last[kind] + RADIUS {
                    windows.push((t, obstacle));
                    last[kind] = t;
                    core_count += usize::from(core);
                }
            };
            for (l, gap) in equipment.into_iter().enumerate() {
                offer(l, Obstacle::Equipment(l), gap < -PACKING);
            }
            offer(2, Obstacle::Pair, pair < posture::MARGIN);
            for (l, hand) in hands.iter().enumerate() {
                offer(
                    l + 3,
                    Obstacle::Core(l),
                    clearance::core_penetration(&turned, l, hand) > PACKING,
                );
            }
            if windows.len() >= MAX_WINDOWS + MAX_CORE_WINDOWS {
                break;
            }
        }
        for (t, obstacle) in windows {
            if let Some(route) = self.find_arc(&times, t, obstacle) {
                for (track, arc) in self.clearance_arcs.iter_mut().zip(route) {
                    track.extend(arc);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::{distance, inspection_tests::crossed_swing};

    #[test]
    fn a_shallow_scrape_next_to_a_fixed_join_uses_a_later_peak() {
        let mut motion = crossed_swing(0.);
        motion.equipment_path[1].lift[0] = 0.035;
        let scrape = -0.125;
        let join = scrape - 1. / IMPACT_HZ;
        // The previous recovery fixes this join. The next swing grazes the
        // underside of a support only one dense sample later.
        motion.clearance_arcs[0].push(Arc {
            start: join - 0.080,
            peak: join - 0.040,
            end: join,
            axis: [1., 0., 0.],
            angle: 0.01,
            elbow: false,
        });
        let mut center = pose_hands(&motion.evaluate_rig(scrape))[0].tip;
        center[1] += 0.001 + 0.006 - 0.000_01;
        let mut geometry = crate::equipment::kit_geometry(&[]);
        geometry.bodies.push(crate::equipment::EquipmentBox {
            piece_id: "support".into(),
            center,
            half_extents: [0.001; 3],
            rotation: None,
            kind: "body",
        });
        motion.equipment = Some(std::sync::Arc::new(
            equipment_motion::EquipmentContext::new(vec![], geometry),
        ));
        let at_join = motion.evaluate_rig(join);
        let sample = motion.arc_sample(scrape).unwrap();
        assert!(sample.before[0][0] < -PACKING);
        let profile = &sample.profile;
        let wrist = profile.wrist_deviation(0, &sample.hands[0]);
        motion.prepare_clearance_arcs();
        let correction = motion.clearance_arcs[0][1];
        assert!(correction.allowed() && correction.peak - join >= MIN_RAMP);
        assert_eq!(correction.start, join);
        assert_eq!(motion.evaluate_rig(join), at_join);
        let moved = motion.arc_sample(scrape).unwrap();
        assert!((profile.wrist_deviation(0, &moved.hands[0]) - wrist).abs() < 1e-10);
        for i in (-192..=0).rev() {
            let t = i as f64 / IMPACT_HZ;
            assert!(motion.arc_sample(t).unwrap().before[0][0] >= 0., "{t}");
        }
    }

    #[test]
    fn paired_recovery_exchanges_shaft_order_without_losing_the_next_contacts() {
        let mut motion = crossed_swing(0.16);
        let peak = -0.125;
        let limits = [(-0.20, -0.035), (-0.21, -0.048)];
        let samples: Vec<_> = (-120..=0)
            .map(|i| motion.arc_sample(i as f64 / 480.).unwrap())
            .collect();
        assert!(samples[60].pair[3] < -0.005);
        let route = motion.split_recovery(&samples, peak, limits).unwrap();
        let profile = motion.profile.as_ref().unwrap().clone();
        let contacts = |m: &Motion| {
            [0, 1].map(|l| {
                let (start, end) = limits[l];
                [start, end].map(|t| pose_hands(&m.evaluate_rig(t))[l].tip)
            })
        };
        let original = contacts(&motion);
        for (l, arc) in route.into_iter().enumerate() {
            let arc = arc.unwrap();
            assert!(arc.allowed());
            assert_eq!((arc.start, arc.end), limits[l]);
            motion.clearance_arcs[l].push(arc);
        }
        let replay = motion.evaluate_rig(peak);
        for i in (-240..=0).rev() {
            let t = i as f64 / 960.;
            let pose = motion.evaluate_rig(t);
            assert!(motion.pose_tool_pair_clearance(t, &pose).unwrap() >= posture::MARGIN);
            for (l, h) in pose_hands(&pose).into_iter().enumerate() {
                let [upper, lower] = profile.lengths[l];
                assert!((distance(h.middle, profile.roots[l]) - upper).abs() < PACKING);
                assert!((distance(h.middle, h.end) - lower).abs() < PACKING);
            }
        }
        assert_eq!(replay, motion.evaluate_rig(peak));
        assert_eq!(contacts(&motion), original);
        // Fifteen milliseconds from the crossing to the next left contact
        // cannot accommodate a peak at the crossing. Leading it can now
        // untangle the pair without borrowing time from that next attack.
        let mut early = crossed_swing(0.16);
        let tight = [(-0.2, -0.11), limits[1]];
        let expected = pose_hands(&early.evaluate_rig(tight[0].1))[0].tip;
        let route = early.split_recovery(&samples, peak, tight).unwrap();
        for (l, arc) in route.into_iter().enumerate() {
            let arc = arc.unwrap();
            assert!(arc.allowed() && arc.peak < peak);
            assert_eq!((arc.start, arc.end), tight[l]);
            early.clearance_arcs[l].push(arc);
        }
        assert_eq!(pose_hands(&early.evaluate_rig(tight[0].1))[0].tip, expected);
        for i in -240..=0 {
            let t = i as f64 / IMPACT_HZ;
            assert!(
                early
                    .pose_tool_pair_clearance(t, &early.evaluate_rig(t))
                    .unwrap()
                    >= posture::MARGIN
            );
        }
        // An interval shorter than two minimum ramps has no admissible peak.
        assert!(early
            .split_recovery(&samples, peak, [(-0.139, -0.111), limits[1]])
            .is_none());
    }

    #[test]
    fn torso_correction_must_fully_clear_the_butt_of_the_stick() {
        let motion = crossed_swing(0.);
        let mut sample = motion.arc_sample(-0.125).unwrap();
        // The forearm folds inward. The wrist and tip are outside the torso
        // while the shaft behind the grip cuts into the ordinary body.
        let p = &sample.profile;
        let x = 0.25 - (p.lengths[1][1].powi(2) - 0.185_f64.powi(2)).sqrt();
        let y = p.roots[1][1] - (p.lengths[1][0].powi(2) - 0.05_f64.powi(2)).sqrt();
        let hand = HandSolution {
            middle: [0.25, y, 0.1],
            end: [x, y, 0.285],
            tip: [x, y, 0.625],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        sample.hands = [
            HandSolution {
                middle: [-0.2, 1., 0.1],
                end: [-0.2, 1., 0.37],
                tip: [-0.2, 1., 0.71],
                ..hand
            },
            hand,
        ];
        sample.before = [0, 1].map(|l| motion.arc_limits(sample.time, p, l, sample.hands[l]));
        sample.pair = forearm_roll::pair_limits(p, &sample.hands.map(packed));
        let core = clearance::upper_body_core(p, 1, &hand);
        assert!(core.hand > 0. && core.tool < -0.001, "{core:?}");
        let cost = |angle| {
            let arc = Arc {
                start: -0.225,
                peak: sample.time,
                end: -0.025,
                axis: [0., 1., 0.],
                angle,
                elbow: false,
            };
            assert!(arc.allowed());
            motion.arc_cost(
                std::slice::from_ref(&sample),
                [None, Some(arc)],
                Obstacle::Core(1),
                f64::INFINITY,
            )
        };
        assert!(cost(0.025).is_none());
        assert!(cost(0.34).is_some());
    }
}
