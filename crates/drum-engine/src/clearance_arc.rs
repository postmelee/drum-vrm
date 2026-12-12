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
const MAX_WINDOWS: usize = 48;
const MAX_ADDED_TURN_RATE: f64 = 7.;
const MIN_RAMP: f64 = 0.015;

#[derive(Clone, Copy, Debug)]
pub(super) struct Arc {
    start: f64,
    peak: f64,
    end: f64,
    axis: Vec3,
    angle: f64,
    elbow: bool,
}
impl Arc {
    fn at(self, time: f64, root: Vec3, hand: HandSolution) -> HandSolution {
        if time <= self.start || time >= self.end {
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
    fn find_arc(
        &self,
        times: &[f64],
        center: f64,
        limbs: &[usize],
        pair: bool,
    ) -> Option<(usize, Arc)> {
        let a = center - RADIUS;
        let b = center + RADIUS;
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
        let clearance = |s: &Sample| {
            if pair {
                s.pair[3]
            } else {
                s.before[limbs[0]][0]
            }
        };
        samples.sort_by(|s, t| clearance(s).total_cmp(&clearance(t)));
        let peak = samples.first()?.time;
        if clearance(&samples[0]) >= -PACKING {
            return None;
        }
        let mut ranges = Vec::new();
        for &l in limbs {
            let ids = &self.limbs[l];
            let i = ids.partition_point(|&i| self.plan.hits[i].time < peak);
            let mut start = a;
            if i > 0 {
                start = start.max(self.plan.hits[ids[i - 1]].time);
            }
            if let Some(last) = self.clearance_arcs[l].last() {
                start = start.max(last.end);
            }
            let end = ids.get(i).map_or(b, |&id| b.min(self.plan.hits[id].time));
            if start + MIN_RAMP < peak && peak + MIN_RAMP < end {
                ranges.push((l, start, end));
            }
        }
        let mut best = None;
        let mut best_score = f64::INFINITY;
        // Use a longer free swing to separate sticks. Prefer a smaller
        // excursion for a shallow equipment intersection.
        let ramps: &[(f64, f64)] = if pair {
            &[(1., 1.), (0.60, 0.60), (0.36, 0.36)]
        } else {
            &[(0.36, 0.36), (0.32, 1.), (0.60, 0.60), (1., 1.)]
        };
        for &(lead, tail) in ramps {
            for amount in [0.025, 0.05, 0.08, 0.12, 0.18, 0.25, 0.34, 0.42] {
                for &(l, start, end) in &ranges {
                    let start = start.max(peak - RADIUS * lead);
                    let end = end.min(peak + RADIUS * tail);
                    // Maximum derivative of cubic smoothstep is 1.5.
                    if amount * 1.5 > MAX_ADDED_TURN_RATE * (peak - start).min(end - peak) {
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
                                let arc = Arc {
                                    start,
                                    peak,
                                    end,
                                    axis,
                                    angle,
                                    elbow,
                                };
                                if let Some(cost) =
                                    self.arc_cost(&samples, l, arc, pair, best_score)
                                {
                                    if cost <= PACKING * PACKING {
                                        return Some((l, arc));
                                    }
                                    best_score = cost;
                                    best = Some((l, arc));
                                }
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
        l: usize,
        arc: Arc,
        pair: bool,
        max_cost: f64,
    ) -> Option<f64> {
        if pair {
            for s in samples {
                if s.time <= arc.start || s.time >= arc.end {
                    continue;
                }
                let hand = arc.at(s.time, s.profile.roots[l], s.hands[l]);
                let mut hands = s.hands.map(packed);
                hands[l] = packed(hand);
                if clearance::tool_pair_clearance(&s.profile, &hands[0], &hands[1])
                    < posture::MARGIN
                {
                    return None;
                }
            }
        }
        let mut cost = 0.;
        for s in samples {
            if s.time <= arc.start || s.time >= arc.end {
                continue;
            }
            let hand = arc.at(s.time, s.profile.roots[l], s.hands[l]);
            let mut hands = s.hands.map(packed);
            hands[l] = packed(hand);
            if !pair
                && clearance::tool_pair_clearance(&s.profile, &hands[0], &hands[1])
                    < s.pair[3].min(posture::MARGIN) - 1e-10
            {
                return None;
            }
            let gaps = clearance::pair_clearance(&s.profile, &hands[0], &hands[1]);
            let limits = self.arc_limits(s.time, &s.profile, l, hand);
            let before = s.before[l];
            if !pair && limits[0] < 0. {
                return None;
            }
            if [0, 2, 4, 5, 6]
                .into_iter()
                .any(|i| limits[i] < before[i].min(0.) - 1e-11)
            {
                return None;
            }
            // Arm and costume envelopes are advisory. Prefer no new overlap
            // at any sample and rank other physically safe detours by depth.
            for (next, old) in [limits[1], limits[3], gaps.arms, gaps.cross, gaps.sticks]
                .into_iter()
                .zip([before[1], before[3], s.pair[0], s.pair[1], s.pair[2]])
            {
                cost += (old.min(0.) - next).max(0.).powi(2);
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
            (-(crate::model::PRE_ROLL * 120.) as i64..=(end * 120.).floor() as i64)
                .map(|i| i as f64 / 120.),
        );
        times.sort_by(f64::total_cmp);
        times.dedup();
        let mut windows = Vec::new();
        let mut last = [f64::NEG_INFINITY; 3];
        for &t in &times {
            if self.count_in.is_active(t) {
                continue;
            }
            let hands = pose_hands(&self.evaluate_rig(t));
            let pair = clearance::tool_pair_clearance(p, &hands[0], &hands[1]);
            let equipment = [0, 1].map(|l| {
                equipment_motion::assess_hand(p, l, &hands[l], eq, self.contact_piece_at(l, t))
                    .physical_tool
            });
            for (kind, bad) in [
                equipment[0] < -PACKING,
                equipment[1] < -PACKING,
                pair < posture::MARGIN,
            ]
            .into_iter()
            .enumerate()
            {
                if bad && t > last[kind] + RADIUS {
                    if windows.len() == MAX_WINDOWS {
                        break;
                    }
                    windows.push((t, kind));
                    last[kind] = t;
                }
            }
            if windows.len() >= MAX_WINDOWS {
                break;
            }
        }
        for (t, kind) in windows {
            let limbs: &[usize] = match kind {
                0 => &[0],
                1 => &[1],
                _ => &[0, 1],
            };
            if let Some((l, arc)) = self.find_arc(&times, t, limbs, kind == 2) {
                self.clearance_arcs[l].push(arc);
            }
        }
    }
}
