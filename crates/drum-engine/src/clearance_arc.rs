//! A last short correction of the actual played shaft. Earlier pitch routing
//! measures static hands. An interpolated wrist or a changed grip can still
//! sweep the shaft through a rim or the other hand's stick.
use super::{distance, forearm_roll, pose_hands, smooth, sub, two_bone_lengths, Motion};
use crate::{
    body_motion, clearance, equipment_motion, hand_coordination,
    model::Vec3,
    posture,
    rig::{HandSolution, RigProfile},
};

const RADIUS: f64 = 0.10;
pub(super) const PACKING: f64 = 1e-6;
// The regular trajectory is always available outside this fixed repair
// budget. Inspection still covers the full plan, including unresolved clips.
const MAX_WINDOWS: usize = 320;
const MAX_CORE_WINDOWS: usize = 80;
// A single event often spans several 3,840 Hz ticks. Budget its raw
// validation times independently of the coalesced search windows.
const MAX_EXTRA_SAMPLES: usize = 8 * (MAX_WINDOWS + MAX_CORE_WINDOWS);
const RECOVERY: f64 = 0.265;
const MAX_ADDED_TURN_RATE: f64 = 7.;
const MIN_RAMP: f64 = 0.015;
const PEAK_PAD: f64 = MIN_RAMP + 0.001;
const SHORT_CORE: f64 = 0.020;
const UPPER_EDGE: f64 = 0.000_050;
const SCAN_HZ: f64 = 240.;
const EQUIPMENT_EDGE: f64 = 0.003;
const IMPACT_HZ: f64 = 960.;
const DETAIL_HZ: f64 = 3840.;
const PAIR_RADIUS: f64 = 0.030;
const EASE: f64 = 0.15;
const CORE_AXES: usize = 128;
const PAIR_AXES: [Vec3; 2] = [[1., 2., 0.], [1., -2., 0.]];

pub(super) fn hemisphere<const N: usize>() -> [Vec3; N] {
    std::array::from_fn(|i| {
        let z = (i as f64 + 0.5) / N as f64;
        let t = std::f64::consts::PI * (3. - 5_f64.sqrt()) * i as f64;
        let r = (1. - z * z).sqrt();
        [r * t.cos(), r * t.sin(), z]
    })
}

struct CoreScan {
    near: bool,
    penetrating: bool,
}

fn scan_core(p: &RigProfile, l: usize, hand: &HandSolution, right: Vec3) -> CoreScan {
    let [radius, _] = clearance::core_arm_radii(p, l);
    let elbow = hand.middle;
    let lateral = super::dot(sub(elbow, p.roots[l]), right);
    let inward = if l == 0 { lateral > 0. } else { lateral < 0. };
    // The elbow is wider than the forearm. An inward upper arm can
    // also graze the torso near the socket with the elbow well clear.
    // Deep intersections already trigger the ordinary 240 Hz search.
    // A quick wrist turn can carry the butt across the core even when
    // the elbow and forearm are still several centimetres clear.
    // Every cap is positive, so the same query retains all penetrations.
    let gaps = clearance::CoreQuery::new(p, l).capped_gaps(hand, [UPPER_EDGE, 0.002, 0.001, 0.001]);
    let [upper, forearm, grip, tool] = gaps;
    CoreScan {
        near: lateral.abs() < 0.008
            || clearance::core_torso_clearance(p, elbow, elbow, radius) < UPPER_EDGE
            || forearm < 0.002
            || grip < 0.001
            || tool < 0.001
            || (inward && upper.abs() < UPPER_EDGE),
        penetrating: gaps.into_iter().any(|gap| gap < -PACKING),
    }
}

#[derive(Clone, Copy, Debug, serde::Serialize, serde::Deserialize)]
enum Turn {
    Chain { axis: Vec3, elbow: bool },
    Attack(Vec3),
    Swivel,
    TipPivot,
    TipTilt(Vec3),
}

#[derive(Clone, Copy, Debug, serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Arc {
    start: f64,
    peak: f64,
    end: f64,
    turn: Turn,
    angle: f64,
}
type Route = [Option<Arc>; 2];

impl Arc {
    pub(super) fn valid_track(track: &[Self], duration: f64, socket: bool) -> bool {
        let limit = if socket {
            MAX_CORE_WINDOWS
        } else {
            MAX_WINDOWS + MAX_CORE_WINDOWS
        };
        track.len() <= limit
            && track.windows(2).all(|p| p[0].end <= p[1].start)
            && track.iter().all(|a| {
                a.allowed()
                    // Trials close to a boundary can extend either ramp
                    // outside the playable interval by one recovery radius.
                    && a.start >= -crate::model::PRE_ROLL - RECOVERY
                    && a.end <= duration + crate::model::TAIL + RECOVERY
                    && a.end - a.start <= 2. * RECOVERY + 1e-9
                    && (!socket || matches!(a.turn, Turn::Swivel))
                    && match a.turn {
                        Turn::Chain { axis, .. } | Turn::Attack(axis) | Turn::TipTilt(axis) => {
                            // turn_chain normalizes the integer search axes.
                            (1. - 1e-8..=5. + 1e-8).contains(&super::dot(axis, axis))
                        }
                        Turn::Swivel | Turn::TipPivot => true,
                    }
            })
    }
    pub(super) fn extend_swivel_checks(&self, grid: &mut Vec<f64>) {
        if matches!(self.turn, Turn::Swivel) && self.end - self.start <= 2. * SHORT_CORE + 1e-9 {
            let first = (self.start * DETAIL_HZ).ceil() as i64;
            let last = (self.end * DETAIL_HZ).floor() as i64;
            grid.extend((first..=last).map(|tick| tick as f64 / DETAIL_HZ));
        }
    }
    fn ramp(self) -> f64 {
        (self.peak - self.start).min(self.end - self.peak)
    }
    fn allowed(self) -> bool {
        // The fastest point of the eased linear ramp travels at most
        // 1 / (1 - EASE) times its mean angular speed.
        let ramp = self.ramp();
        ramp > MIN_RAMP
            && self.angle.abs() <= MAX_ADDED_TURN_RATE * ramp * (1. - EASE)
            && (!matches!(self.turn, Turn::Attack(_))
                || 2. * self.angle.abs() <= MAX_ADDED_TURN_RATE * (self.end - self.peak))
    }
    fn progress(self, u: f64) -> f64 {
        // Keep cubic smoothstep when its peak speed fits. For a tighter
        // crossing, coast between two linear speed ramps. Integrating them
        // gives zero endpoint velocity and no position or velocity jumps.
        if self.angle.abs() * 1.5 <= MAX_ADDED_TURN_RATE * self.ramp() {
            return smooth(u);
        }
        // A small pickup needs height early. On a short return, keep the
        // stick clear until just before impact. The same rate bound applies.
        let ease = if self.angle.abs() < 0.1 || self.end - self.peak < self.peak - self.start {
            0.04
        } else {
            EASE
        };
        let area = 1. - ease;
        if u <= ease {
            u * u / (2. * ease * area)
        } else if u >= 1. - ease {
            1. - (1. - u) * (1. - u) / (2. * ease * area)
        } else {
            (u - ease * 0.5) / area
        }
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
        // A downward strike can approach the surface with nonzero speed.
        // Its added angle is zero at impact. Free joins still ease to rest.
        let angle = self.angle
            * if matches!(self.turn, Turn::Attack(_)) && time >= self.peak {
                u * (2. - u)
            } else {
                self.progress(u)
            };
        match self.turn {
            Turn::Chain { axis, elbow } => {
                hand.turn_chain(if elbow { hand.middle } else { root }, axis, angle)
            }
            Turn::Attack(axis) => hand.turn_chain(root, axis, angle),
            Turn::Swivel => hand.swivel_elbow(root, angle),
            Turn::TipPivot => hand.pivot_at_tip(root, angle),
            Turn::TipTilt(axis) => {
                // Tilt the shaft about its tip, then project the elbow onto
                // the two-bone circle nearest its original position.
                let tilted = hand.turn_chain(hand.tip, axis, angle);
                let lengths = [distance(root, hand.middle), distance(hand.middle, hand.end)];
                let (middle, wrist) =
                    two_bone_lengths(root, tilted.end, sub(hand.middle, root), lengths);
                if distance(wrist, tilted.end) > 1e-9 {
                    // Clamping the wrist would detach the measured grip.
                    // Reject the whole route if any sample needs that clamp.
                    return HandSolution {
                        reachable: false,
                        ..hand
                    };
                }
                HandSolution { middle, ..tilted }
            }
        }
    }
}

pub(super) fn packed(hand: HandSolution) -> HandSolution {
    let f = |x: f64| (x as f32) as f64;
    HandSolution {
        middle: hand.middle.map(f),
        end: hand.end.map(f),
        tip: hand.tip.map(f),
        rotation: hand.rotation.map(f),
        ..hand
    }
}

pub(super) struct Sample {
    pub(super) time: f64,
    pub(super) profile: RigProfile,
    pub(super) hands: [HandSolution; 2],
    pub(super) before: [[f64; 7]; 2],
    pub(super) pair: [f64; 4],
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
        let mut routed = hand;
        for track in [&self.clearance_arcs[limb], &self.socket_swivels[limb]] {
            let i = track.partition_point(|arc| arc.end <= time);
            if let Some(arc) = track.get(i) {
                routed = arc.at(time, profile.roots[limb], routed);
            }
        }
        self.bridge_arm(limb, time, profile, routed)
    }
    pub(super) fn arc_sample(&self, time: f64) -> Option<Sample> {
        // Sorting the original witnesses by gap needs their positive range.
        self.arc_sample_to(time, f64::INFINITY)
    }
    pub(super) fn arm_sample(&self, time: f64) -> Option<Sample> {
        // Arm guides only compare unilateral deficits. The pair still
        // needs its exact positive distance to protect stick clearance.
        self.arc_sample_to(time, 0.)
    }
    fn arc_sample_to(&self, time: f64, limit: f64) -> Option<Sample> {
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
        let before = [0, 1].map(|l| self.arc_limits(time, &profile, l, hands[l], limit));
        let pair = forearm_roll::pair_limits(&profile, &hands.map(packed));
        Some(Sample {
            time,
            profile,
            hands,
            before,
            pair,
        })
    }
    pub(super) fn arc_limits(
        &self,
        time: f64,
        p: &RigProfile,
        l: usize,
        hand: HandSolution,
        limit: f64,
    ) -> [f64; 7] {
        // Clearance is measured in the render buffer, while angular constraints
        // must use the unrounded solve just like the engine's final inspection.
        let [tool, body, shaft, skin, core] = forearm_roll::geometry_limits(
            p,
            l,
            &packed(hand),
            self.equipment.as_deref(),
            self.contact_piece_at(l, time),
            limit,
        );
        let [anatomy, palm] = forearm_roll::pose_limits(p, l, &hand);
        [tool, body, shaft, skin, core, anatomy, palm]
    }
    fn same_stroke(&self, obstacle: Obstacle, a: f64, b: f64) -> bool {
        match obstacle {
            Obstacle::Equipment(l) | Obstacle::Core(l) => {
                let interval = |t| self.limbs[l].partition_point(|&i| self.plan.hits[i].time <= t);
                interval(a) == interval(b)
            }
            Obstacle::Pair => true,
        }
    }
    // As the crossed hand leaves the hat, turning the entire arm to
    // clear a folded elbow can whip the wrist back toward the crash.
    // Try the free elbow circle first. Keep the wrist, shaft and tip
    // on their path. End at the next contact so the following
    // stroke still has room for its own equipment correction.
    fn release_swivel(
        &self,
        samples: &[Sample],
        collision: f64,
        ranges: &[(usize, f64, f64)],
    ) -> Option<Route> {
        let &[(1, start, end)] = ranges else {
            return None;
        };
        if self.release_weight(collision).unwrap_or_default() <= 0. {
            return None;
        }
        for radius in [RADIUS, 0.08, 0.06, 0.04] {
            for amount in [0.02, 0.04, 0.06, 0.08, 0.10, 0.12, 0.16, 0.20] {
                for angle in [amount, -amount] {
                    let arc = Arc {
                        start: start.max(collision - radius),
                        peak: collision,
                        end: end.min(collision + radius),
                        turn: Turn::Swivel,
                        angle,
                    };
                    let route = [None, Some(arc)];
                    if arc.allowed()
                        && self
                            .arc_cost(samples, route, Obstacle::Core(1), f64::INFINITY)
                            .is_some_and(|cost| cost <= PACKING * PACKING)
                    {
                        return Some(route);
                    }
                }
            }
        }
        None
    }
    fn find_arc(&self, times: &[f64], center: f64, obstacle: Obstacle) -> Option<Route> {
        let span = match obstacle {
            Obstacle::Equipment(_) => RADIUS,
            _ => RECOVERY,
        };
        // When shaft order reverses, returning to the old path immediately
        // moves the crossing into the downstroke. Allow the recovery to finish
        // after the projected sticks have separated, still before the next hit.
        let (a, b) = self.count_in.free_interval(center, span)?;
        let mut grid =
            times[times.partition_point(|t| *t < a)..times.partition_point(|t| *t <= b)].to_vec();
        grid.extend(
            ((a * 480.).ceil() as i64..=(b * 480.).floor() as i64).map(|i| i as f64 / 480.),
        );
        if !matches!(obstacle, Obstacle::Equipment(_)) {
            let center_tick = (center * IMPACT_HZ).round() as i64;
            grid.extend((center_tick - 36..=center_tick + 36).map(|i| i as f64 / IMPACT_HZ));
        }
        // The deepest part of a crossing can pass between impact ticks.
        let pivot = (center * DETAIL_HZ).round() as i64;
        grid.extend((pivot - 48..=pivot + 48).map(|i| i as f64 / DETAIL_HZ));
        // The extra ticks on either side may reach into a neighboring cue.
        grid.retain(|&t| t >= a && t <= b);
        grid.sort_by(f64::total_cmp);
        grid.dedup();
        let mut samples = grid
            .into_iter()
            .map(|t| self.arc_sample(t))
            .collect::<Option<Vec<_>>>()?;
        samples.sort_by(|s, t| obstacle.gap(s).total_cmp(&obstacle.gap(t)));
        // Keep a graze on one side of a contact from stealing the
        // correction for the opposite stroke.
        let radius = if obstacle == Obstacle::Pair {
            PAIR_RADIUS
        } else {
            RADIUS
        };
        let first = samples.iter().find(|s| {
            (s.time - center).abs() <= radius && self.same_stroke(obstacle, s.time, center)
        })?;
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
            let end = ids.get(i).map_or(b, |&id| b.min(self.plan.hits[id].time));
            let (start, end) = self.free_turn(l, collision, (start, end));
            if start < collision && collision < end {
                ranges.push((l, start, end));
            }
        }
        let mut best = None;
        let mut best_score = f64::INFINITY;
        if obstacle == Obstacle::Pair {
            if let Some(route) = self.linked_crossings(&samples, collision, &ranges) {
                return Some(route);
            }
        }
        // At a micrometre-scale graze, try moving only the elbow before
        // displacing the wrist and the entire stick by millimetres.
        if let Obstacle::Core(l) = obstacle {
            if obstacle.gap(first) >= -0.000_005 {
                let (start, end) = self.free_turn(l, collision, (a, b));
                for angle in [0.00005, -0.00005, 0.0001, -0.0001, 0.0002, -0.0002] {
                    let arc = Arc {
                        start: start.max(collision - SHORT_CORE),
                        peak: collision,
                        end: end.min(collision + SHORT_CORE),
                        turn: Turn::Swivel,
                        angle,
                    };
                    let mut route = [None; 2];
                    route[l] = Some(arc);
                    if arc.allowed()
                        && self
                            .arc_cost(&samples, route, obstacle, best_score)
                            .is_some()
                    {
                        return Some(route);
                    }
                }
            }
            if let Some(route) = self.release_swivel(&samples, collision, &ranges) {
                return Some(route);
            }
        }
        // A second torso scrape at the edge of the first turn can leave
        // too little time for another ramp. Try the existing 36 ms span
        // first in that case, without borrowing time across a strike.
        let mut core = [
            (SHORT_CORE, 0., SHORT_CORE),
            (0.017, 0., 0.017),
            (0.06, 0., 0.06),
            (0.036, 0., 0.036),
            (RADIUS, 0., RADIUS),
        ];
        if matches!(obstacle, Obstacle::Core(_))
            && samples.iter().any(|s| {
                obstacle.gap(s) < -PACKING
                    && ((s.time - collision).abs() - SHORT_CORE).abs() <= 0.003
                    && self.same_stroke(obstacle, collision, s.time)
            })
        {
            core[..4].rotate_right(1);
        }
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
            Obstacle::Core(_) => &core,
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
        let primary = [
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
            [0., 1., 2.],
            [0., 1., -2.],
            [2., 0., 1.],
            [2., 0., -1.],
        ];
        // For a stubborn stick crossing, mix a small lift into the yaw of
        // one arm before displacing both wrists. Reserve the finer hemisphere
        // search for torso folds. Both fallbacks use the original arc checks.
        static FINE: std::sync::OnceLock<[Vec3; CORE_AXES]> = std::sync::OnceLock::new();
        let mut pair_order: Vec<_> = if obstacle == Obstacle::Pair {
            (0..samples.len()).collect()
        } else {
            Vec::new()
        };
        for fallback in [false, true] {
            if fallback && best.is_some() {
                break;
            }
            let axes: &[Vec3] = match (fallback, obstacle) {
                (false, _) => &primary,
                (true, Obstacle::Core(_)) => FINE.get_or_init(hemisphere),
                (true, Obstacle::Pair) => &PAIR_AXES,
                (true, Obstacle::Equipment(_)) => break,
            };
            let pair_fallback = fallback && obstacle == Obstacle::Pair;
            for &(lead, delay, tail) in short.iter().chain(long) {
                if fallback && !pair_fallback && lead > 0.06 {
                    continue;
                }
                let peak = collision + delay;
                for amount in [
                    0.003, 0.01, 0.015, 0.02, 0.025, 0.05, 0.07, 0.08, 0.09, 0.094, 0.12, 0.18,
                    0.25, 0.34, 0.42,
                ] {
                    for &(l, start, end) in &ranges {
                        let start = start.max(collision - lead);
                        let end = end.min(collision + tail);
                        // A longer template may become a short turn when both
                        // ends are clipped by contacts. Check the actual span.
                        if pair_fallback && (start < collision - RADIUS || end > collision + RADIUS)
                        {
                            continue;
                        }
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
                            turn: Turn::Chain {
                                axis: primary[0],
                                elbow: false,
                            },
                        };
                        if !template.allowed() {
                            continue;
                        }
                        for elbow in [false, true] {
                            for &axis in axes {
                                for angle in [-amount, amount] {
                                    let mut route = [None; 2];
                                    route[l] = Some(Arc {
                                        turn: Turn::Chain { axis, elbow },
                                        angle,
                                        ..template
                                    });
                                    if let Some(cost) = self.arc_cost_ordered(
                                        &samples,
                                        route,
                                        obstacle,
                                        best_score,
                                        &mut pair_order,
                                    ) {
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
        }
        if best.is_none() {
            if let (Obstacle::Equipment(l), &[(_, start, end)]) = (obstacle, ranges.as_slice()) {
                // An eased return is too flat if the tip already approaches
                // from below. Allow a finite incoming speed at a real hit
                // only, never at a cue, another correction or a free join.
                let ids = &self.limbs[l];
                let i = ids.partition_point(|&i| self.plan.hits[i].time < collision);
                if end - collision < 0.010
                    && ids.get(i).is_some_and(|&i| self.plan.hits[i].time == end)
                {
                    for axis in [[0., 0., 1.], [1., 0., 0.]] {
                        for angle in [-0.01, 0.01, -0.02, 0.02] {
                            let arc = Arc {
                                start: start.max(end - 0.036),
                                peak: end - 0.018,
                                end,
                                angle,
                                turn: Turn::Attack(axis),
                            };
                            let mut route = [None; 2];
                            route[l] = Some(arc);
                            if arc.allowed()
                                && self
                                    .arc_cost(&samples, route, obstacle, best_score)
                                    .is_some()
                            {
                                return Some(route);
                            }
                        }
                    }
                }
            }
            if let Obstacle::Core(l) | Obstacle::Equipment(l) = obstacle {
                return self.fixed_tip_recovery(&samples, collision, obstacle, l, (a, b));
            }

            if let [(0, a, b), (1, c, d)] = ranges.as_slice() {
                return self.split_recovery(&samples, collision, [(*a, *b), (*c, *d)]);
            }
        }
        best
    }
    // A single short turn through the first crossing can leave too little
    // space to recover before the second. Try an elbow sweep covering both
    // before committing the first turn. Neither hand can borrow a contact.
    fn linked_crossings(
        &self,
        samples: &[Sample],
        collision: f64,
        ranges: &[(usize, f64, f64)],
    ) -> Option<Route> {
        let next = samples
            .iter()
            .find(|s| s.pair[3] < -PACKING && (0.08..=0.21).contains(&(s.time - collision)))?;
        let valid = |route: Route| {
            route
                .iter()
                .flatten()
                .all(|arc| arc.allowed() && arc.end >= next.time + PEAK_PAD)
                && self
                    .arc_cost(samples, route, Obstacle::Pair, f64::INFINITY)
                    .is_some()
        };
        for &(l, start, end) in ranges {
            for angle in [-0.34, -0.42, 0.34, 0.42] {
                for delay in [0.08, 0.06] {
                    let mut route = [None; 2];
                    route[l] = Some(Arc {
                        start: start.max(collision - RADIUS),
                        end,
                        peak: collision + delay,
                        angle,
                        turn: Turn::Chain {
                            axis: [0., 0., 1.],
                            elbow: true,
                        },
                    });
                    if valid(route) {
                        return Some(route);
                    }
                }
            }
        }
        if ranges.len() == 2 {
            for sign in [-1., 1.] {
                for trailing in [1, 0] {
                    for delay in [0.11, 0.10, 0.12] {
                        let route = [0, 1].map(|l| {
                            let (_, start, end) = ranges[l];
                            let (offset, angle, axis) = if l == trailing {
                                (delay, 0.42, [0., 1., 1.])
                            } else {
                                (0.06, 0.25, [0., 1., 0.])
                            };
                            Some(Arc {
                                start,
                                end,
                                peak: collision + offset,
                                angle: sign * angle,
                                turn: Turn::Chain { axis, elbow: true },
                            })
                        });
                        if valid(route) {
                            return Some(route);
                        }
                    }
                }
            }
        }
        None
    }
    fn free_turn(&self, l: usize, collision: f64, (mut start, mut end): (f64, f64)) -> (f64, f64) {
        let track = &self.clearance_arcs[l];
        let idx = track.partition_point(|arc| arc.end <= collision);
        if idx > 0 {
            start = start.max(track[idx - 1].end);
        }
        if let Some(next) = track.get(idx) {
            end = end.min(next.start);
        }
        (start, end)
    }
    // A scrape on an impact cannot be cleared by a turn that vanishes
    // there. Let the elbow lead while the wrist stays fixed, or rotate
    // the chain about the shoulder-to-tip line to change shaft clearance.
    // Both preserve every tip position, even across the original strike.
    fn fixed_tip_recovery(
        &self,
        samples: &[Sample],
        collision: f64,
        obstacle: Obstacle,
        l: usize,
        bounds: (f64, f64),
    ) -> Option<Route> {
        let turn = match obstacle {
            Obstacle::Core(_) => Turn::Swivel,
            Obstacle::Equipment(_) => Turn::TipPivot,
            Obstacle::Pair => return None,
        };
        let (start, end) = self.free_turn(l, collision, bounds);
        let mut best = None;
        let mut best_score = f64::INFINITY;
        for amount in [
            0.005, 0.015, 0.03, 0.05, 0.07, 0.094, 0.12, 0.18, 0.25, 0.34, 0.42,
        ] {
            for span in [0.08, 0.05, 0.035, 0.025, 0.018, RADIUS] {
                for angle in [amount, -amount] {
                    let arc = Arc {
                        start: start.max(collision - span),
                        end: end.min(collision + span),
                        peak: collision,
                        angle,
                        turn,
                    };
                    if !arc.allowed() {
                        continue;
                    }
                    let mut route = [None; 2];
                    route[l] = Some(arc);
                    if let Some(cost) = self.arc_cost(samples, route, obstacle, best_score) {
                        if cost <= PACKING * PACKING {
                            return Some(route);
                        }
                        best_score = cost;
                        best = Some(route);
                    }
                }
            }
        }
        if best.is_none() && matches!(obstacle, Obstacle::Equipment(_)) {
            // When a rigid pivot pushes an elbow into the torso, allow a
            // small wrist adjustment. Reserve time for adjacent core turns.
            static TILTS: std::sync::OnceLock<[Vec3; 64]> = std::sync::OnceLock::new();
            for delay in [0., -0.010, 0.010] {
                let peak = collision + delay;
                let start = start.max(peak - 0.018);
                let end = end.min(peak + 0.018);
                if samples
                    .iter()
                    .any(|s| start < s.time && s.time < end && s.before[l][4] < -PACKING)
                {
                    continue;
                }
                for amount in [0.02, 0.04, 0.06, 0.08, 0.09] {
                    for &axis in TILTS.get_or_init(hemisphere) {
                        for angle in [amount, -amount] {
                            let arc = Arc {
                                start,
                                end,
                                peak,
                                angle,
                                turn: Turn::TipTilt(axis),
                            };
                            let mut route = [None; 2];
                            route[l] = Some(arc);
                            if arc.allowed()
                                && self
                                    .arc_cost(samples, route, obstacle, best_score)
                                    .is_some()
                            {
                                return Some(route);
                            }
                        }
                    }
                }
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
        let mut pair_order: Vec<_> = (0..samples.len()).collect();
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
            (true, 0.06),
            (true, 0.08),
            (true, -0.06),
            (true, -0.08),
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
                                    turn: Turn::Chain {
                                        axis: if other { second.unwrap_or(axis) } else { axis },
                                        elbow: other && second.is_some(),
                                    },
                                    angle: if other {
                                        if second.is_some() {
                                            b * sign
                                        } else {
                                            -b * sign
                                        }
                                    } else {
                                        a * sign
                                    },
                                }
                            });
                            if !arcs.iter().all(|arc| arc.allowed()) {
                                continue;
                            }
                            let route = arcs.map(Some);
                            if let Some(cost) = self.arc_cost_ordered(
                                samples,
                                route,
                                Obstacle::Pair,
                                best_score,
                                &mut pair_order,
                            ) {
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
        if best.is_none() {
            // A short interval on the hat side can force its peak earlier
            // than the other hand's. Fit the two ramps independently, still
            // validating the entire detour as one pair.
            for axis in [yaw, [0.3, 1., 0.], [-0.3, 1., 0.]] {
                for span in [RADIUS, RECOVERY] {
                    for sign in [-1., 1.] {
                        for delays in [[0., 0.], [0.02, 0.04], [0.04, 0.02]] {
                            let route = [0, 1].map(|l| {
                                let start = ranges[l].0.max(collision - span);
                                let end = ranges[l].1.min(collision + span);
                                let rate = MAX_ADDED_TURN_RATE * (1. - EASE);
                                let angle = (rate * ((end - start) * 0.5 - 1e-9)).min(0.42);
                                let pad = (angle / rate + 1e-9).max(PEAK_PAD);
                                let peak = (collision + delays[l]).max(start + pad).min(end - pad);
                                Some(Arc {
                                    start,
                                    end,
                                    peak,
                                    angle: if l == 0 { sign * angle } else { -sign * angle },
                                    turn: Turn::Chain { axis, elbow: false },
                                })
                            });
                            if route.iter().flatten().all(|arc| arc.allowed())
                                && self
                                    .arc_cost_ordered(
                                        samples,
                                        route,
                                        Obstacle::Pair,
                                        best_score,
                                        &mut pair_order,
                                    )
                                    .is_some()
                            {
                                return Some(route);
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
        self.arc_cost_ordered(samples, route, obstacle, max_cost, &mut [])
    }
    fn arc_cost_ordered(
        &self,
        samples: &[Sample],
        route: Route,
        obstacle: Obstacle,
        max_cost: f64,
        pair_order: &mut [usize],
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
            // Neighbouring candidates often fail at the same point on the swing.
            // Try recent failures first, only for this pass/fail check. A passing
            // route still visits every active sample and sums costs in the original order.
            debug_assert!(pair_order.is_empty() || pair_order.len() == samples.len());
            for index in 0..samples.len() {
                let s = &samples[pair_order.get(index).copied().unwrap_or(index)];
                if !active(s) {
                    continue;
                }
                let hands = evaluated(s).map(packed);
                if !clearance::tool_pair_meets_margin(&s.profile, &hands[0], &hands[1]) {
                    if index > 0 && !pair_order.is_empty() {
                        pair_order[..=index].rotate_right(1);
                    }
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
                if !moved[l].reachable
                    && route[l].is_some_and(|arc| matches!(arc.turn, Turn::TipTilt(_)))
                {
                    return None;
                }
                // Only negative gaps enter either rejection or the penalty.
                let limits = self.arc_limits(s.time, &s.profile, l, moved[l], 0.);
                let before = s.before[l];
                if matches!(obstacle, Obstacle::Equipment(_)) && limits[0] < 0.
                    || matches!(obstacle, Obstacle::Core(_)) && limits[4] < 0.
                    || [0, 2, 4, 5, 6]
                        .into_iter()
                        .any(|i| limits[i] < before[i].min(0.) - 1e-11)
                {
                    return None;
                }
                // Favor clearing a simultaneous torso fold while detouring
                // the stick. It may be too late for a second turn afterwards.
                cost += limits[4].min(0.).powi(2) * 16.
                    + penalty(limits[1], before[1])
                    + penalty(limits[3], before[3]);
            }
            if cost >= max_cost {
                return None;
            }
        }
        Some(cost)
    }

    // Use the renderer's hand solve and f32 conversion without assembling
    // feet, head and the rest of the pose. A local subdivision may need
    // just one hand. Keep the full evaluator's fallback and time clamping.
    pub(super) fn scan_hands(
        &self,
        time: f64,
        profile: &RigProfile,
        needed: [bool; 2],
    ) -> [Option<HandSolution>; 2] {
        self.sample_hands::<false>(time, profile, needed)
    }

    // Stroke and hoop checks also need the techniques already accepted
    // on either hand. Reuse the turned profile and the renderer's rounding.
    pub(super) fn performing_hands(&self, time: f64, profile: &RigProfile) -> [HandSolution; 2] {
        self.sample_hands::<true>(time, profile, [true; 2])
            .map(Option::unwrap)
    }

    fn sample_hands<const WITH_TECHNIQUE: bool>(
        &self,
        time: f64,
        profile: &RigProfile,
        needed: [bool; 2],
    ) -> [Option<HandSolution>; 2] {
        if !(-crate::model::PRE_ROLL..=crate::model::MAX_DURATION + 10.).contains(&time) {
            let hands = pose_hands(&self.evaluate_rig(time));
            return [0, 1].map(|l| needed[l].then_some(hands[l]));
        }
        let controls = hand_coordination::at_with_orientations(
            &self.hand_swivels,
            &self.hand_orientations,
            time,
        );
        [0, 1].map(|l| {
            needed[l].then(|| {
                let (tip, pitch) = self.stroke_at(l, time);
                self.hand_solution_at(time, l, profile, &controls, tip, pitch)
                    .map(|hand| {
                        if WITH_TECHNIQUE {
                            let hand = self.apply_technique(l, time, profile, hand);
                            // The render buffer contains no reach flag.
                            packed(HandSolution {
                                reachable: true,
                                ..hand
                            })
                        } else {
                            packed(hand)
                        }
                    })
                    .unwrap_or_else(|| pose_hands(&self.evaluate_rig(time))[l])
            })
        })
    }

    // A pair correction can occupy the entire interval while the elbow
    // grazes the shoulder plane. Only after the wrist path is final, try
    // a small swivel around that path. Recheck the composed movement.
    fn socket_swivel(&self, times: &[f64], center: f64, l: usize) -> Option<Arc> {
        let cell = 1. / SCAN_HZ;
        let range =
            |a, b| &times[times.partition_point(|t| *t < a)..times.partition_point(|t| *t <= b)];
        let peak = range(center - cell, center + cell)
            .iter()
            .copied()
            .find(|&t| {
                let Some(s) = self.arm_sample(t) else {
                    return false;
                };
                let arm = sub(s.hands[l].middle, s.profile.roots[l]);
                s.before[l][4] < -PACKING
                    && super::dot(arm, clearance::body_axes(&s.profile)[0]).abs() < 0.0005
            })?;
        let (start, end) = self.count_in.free_interval(peak, SHORT_CORE)?;
        if self.socket_swivels[l]
            .iter()
            .any(|a| a.start < end && start < a.end)
        {
            return None;
        }
        let mut grid = range(start, end).to_vec();
        grid.extend(
            ((start * DETAIL_HZ).ceil() as i64..=(end * DETAIL_HZ).floor() as i64)
                .map(|i| i as f64 / DETAIL_HZ),
        );
        grid.sort_by(f64::total_cmp);
        grid.dedup();
        let samples = grid
            .into_iter()
            .map(|t| self.arm_sample(t))
            .collect::<Option<Vec<_>>>()?;
        for amount in [0.00005, 0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.004] {
            for angle in [amount, -amount] {
                let arc = Arc {
                    start,
                    peak,
                    end,
                    turn: Turn::Swivel,
                    angle,
                };
                let mut route = [None; 2];
                route[l] = Some(arc);
                if arc.allowed()
                    && self
                        .arc_cost(&samples, route, Obstacle::Core(l), f64::INFINITY)
                        .is_some()
                {
                    return Some(arc);
                }
            }
        }
        None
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
                for rate in [IMPACT_HZ, DETAIL_HZ] {
                    let i = (hit.time * rate).round() as i64;
                    times.extend((i - 5..=i + 5).map(|k| k as f64 / rate));
                }
            }
        }
        times.sort_by(f64::total_cmp);
        times.dedup();
        let mut windows = Vec::new();
        let mut last = [f64::NEG_INFINITY; 5];
        let mut core_count = 0;
        let mut extra = Vec::new();
        for &t in &times {
            if self.count_in.is_active(t) {
                continue;
            }
            let turned = p.turned(body_motion::at(&self.body_turns, t));
            let hands = self.scan_hands(t, &turned, [true; 2]).map(Option::unwrap);
            let pair = clearance::tool_pair_clearance(p, &hands[0], &hands[1]);
            let equipment = [0, 1].map(|l| {
                equipment_motion::physical_tool_to_limit(
                    p,
                    l,
                    &hands[l],
                    eq,
                    self.contact_piece_at(l, t),
                    EQUIPMENT_EDGE,
                )
            });
            // Only subdivide near a torso boundary or a close pass
            // by hardware. Keep the ordinary windows first so a paired
            // detour can also clear a neighboring scrape.
            let tick = (t * SCAN_HZ).round() as i64;
            let penetrating = if t == tick as f64 / SCAN_HZ && extra.len() < MAX_EXTRA_SAMPLES {
                let right = clearance::body_axes(&turned)[0];
                let core = [0, 1].map(|l| scan_core(&turned, l, &hands[l], right));
                let edge = core.each_ref().map(|s| s.near);
                let near = equipment.map(|v| v < EQUIPMENT_EDGE);
                let needed = [0, 1].map(|l| edge[l] || near[l]);
                if needed.into_iter().any(|v| v) {
                    // One 240 Hz cell centered on this sample, excluding the
                    // midpoint already covered by the previous cell.
                    for i in -7..=8 {
                        let time = (16 * tick + i) as f64 / DETAIL_HZ;
                        if self.count_in.is_active(time)
                            || times.binary_search_by(|t| t.total_cmp(&time)).is_ok()
                        {
                            continue;
                        }
                        let profile = p.turned(body_motion::at(&self.body_turns, time));
                        let pose = self.scan_hands(time, &profile, needed);
                        for (l, hand) in pose.into_iter().enumerate() {
                            let Some(hand) = hand else {
                                continue;
                            };
                            if edge[l] && clearance::core_penetration(&profile, l, &hand) > PACKING
                            {
                                extra.push((time, Obstacle::Core(l)));
                            }
                            if near[l]
                                && equipment_motion::physical_tool_to_limit(
                                    p,
                                    l,
                                    &hand,
                                    eq,
                                    self.contact_piece_at(l, time),
                                    0.,
                                ) < -PACKING
                            {
                                extra.push((time, Obstacle::Equipment(l)));
                            }
                        }
                    }
                }
                core.map(|s| s.penetrating)
            } else {
                [0, 1].map(|l| clearance::core_penetration(&turned, l, &hands[l]) > PACKING)
            };
            let mut offer = |kind: usize, obstacle: Obstacle, bad: bool| {
                let core = matches!(obstacle, Obstacle::Core(_));
                let budget = if core {
                    core_count < MAX_CORE_WINDOWS
                } else {
                    windows.len() - core_count < MAX_WINDOWS
                };
                let radius = if obstacle == Obstacle::Pair {
                    PAIR_RADIUS
                } else {
                    RADIUS
                };
                if bad
                    && budget
                    && (t > last[kind] + radius || !self.same_stroke(obstacle, t, last[kind]))
                {
                    windows.push((t, obstacle));
                    last[kind] = t;
                    core_count += usize::from(core);
                }
            };
            for (l, gap) in equipment.into_iter().enumerate() {
                offer(l, Obstacle::Equipment(l), gap < -PACKING);
            }
            offer(2, Obstacle::Pair, pair < 0.006);
            for (l, bad) in penetrating.into_iter().enumerate() {
                offer(l + 3, Obstacle::Core(l), bad);
            }
            if windows.len() >= MAX_WINDOWS + MAX_CORE_WINDOWS {
                break;
            }
        }
        for (t, obstacle) in extra {
            // Coalescing triggers limits search work, but a known penetration
            // remains part of every overlapping candidate's validation grid.
            times.push(t);
            let core = matches!(obstacle, Obstacle::Core(_));
            if (core && core_count >= MAX_CORE_WINDOWS)
                || (!core && windows.len() - core_count >= MAX_WINDOWS)
            {
                continue;
            }
            if !windows.iter().any(|(other, kind)| {
                *kind == obstacle
                    && (other - t).abs() < 0.01
                    && self.same_stroke(obstacle, t, *other)
            }) {
                windows.push((t, obstacle));
                core_count += usize::from(core);
            }
        }
        times.sort_by(f64::total_cmp);
        times.dedup();
        let mut unresolved = Vec::new();
        for (t, obstacle) in windows {
            if let Some(route) = self.find_arc(&times, t, obstacle) {
                for (track, arc) in self.clearance_arcs.iter_mut().zip(route) {
                    if let Some(arc) = arc {
                        let i = track.partition_point(|a| a.start < arc.start);
                        track.insert(i, arc);
                    }
                }
            } else if let Obstacle::Core(l) = obstacle {
                unresolved.push((t, l));
            }
        }
        for (t, l) in unresolved {
            if let Some(arc) = self.socket_swivel(&times, t, l) {
                let track = &mut self.socket_swivels[l];
                let i = track.partition_point(|a| a.start < arc.start);
                track.insert(i, arc);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::{
        distance,
        inspection_tests::{crossed_swing, two_strokes},
    };

    #[test]
    fn selective_hand_scan_matches_rendered_points_and_rotations() {
        let mut motion = crossed_swing(0.16);
        motion.prepare_clearance_arcs();
        let profile = motion.profile.as_ref().unwrap();
        for tick in [-1921, -1920, -639, -481, -480, -479, -305, 0, 1] {
            let time = tick as f64 / DETAIL_HZ;
            let turned = profile.turned(body_motion::at(&motion.body_turns, time));
            let rendered = pose_hands(&motion.evaluate_rig(time));
            for needed in [[true, false], [false, true], [true, true]] {
                let scanned = motion.scan_hands(time, &turned, needed);
                for l in 0..2 {
                    assert_eq!(scanned[l].is_some(), needed[l]);
                    if let Some(hand) = scanned[l] {
                        assert_eq!(hand.middle, rendered[l].middle);
                        assert_eq!(hand.end, rendered[l].end);
                        assert_eq!(hand.tip, rendered[l].tip);
                        assert_eq!(hand.rotation, rendered[l].rotation);
                    }
                }
            }
        }
    }

    #[test]
    fn capped_arc_checks_keep_all_deficits_on_the_rendered_path() {
        let motion = crossed_swing(0.16);
        for tick in -48..=0 {
            let time = tick as f64 / 240.;
            let sample = motion.arc_sample(time).unwrap();
            for (l, hand) in sample.hands.into_iter().enumerate() {
                let capped = motion.arc_limits(time, &sample.profile, l, hand, 0.);
                for (full, limited) in sample.before[l].into_iter().zip(capped) {
                    assert!((full.min(0.) - limited.min(0.)).abs() <= 1e-12);
                }
            }
        }
    }

    #[test]
    fn dense_scan_follows_the_stick_even_when_the_forearm_is_clear() {
        let mut p = RigProfile::primitive();
        p.grip_offsets[1] = [0.; 3];
        let right = clearance::body_axes(&p)[0];
        let torso = clearance::core_torso(&p);
        let point = |dx: f64| crate::motion::add(torso.center, right.map(|v| v * dx));
        let mut hand = HandSolution {
            middle: point(0.52),
            end: point(0.42),
            tip: point(0.12),
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        let gaps = clearance::upper_body_core(&p, 1, &hand);
        assert!(gaps.forearm > 0.1 && gaps.hand > 0.1 && gaps.tool < 0.);
        assert!(scan_core(&p, 1, &hand, right).near);
        hand.tip = point(0.72);
        assert!(!scan_core(&p, 1, &hand, right).near);
    }

    #[test]
    fn an_inward_upper_arm_can_graze_the_socket_with_the_elbow_well_clear() {
        let mut p = RigProfile::primitive();
        p.roots[0] = [-0.2, 1.3, 0.1];
        p.roots[1] = [0.2, 1.3, 0.1];
        let right = clearance::body_axes(&p)[0];
        for (l, side) in [(0, -1.), (1, 1.)] {
            p.lengths[l] = [0.24, 0.27];
            let inward = |dx: f64| {
                let x = side * (0.2 - dx);
                let z = 0.1 + (0.24_f64.powi(2) - 0.05_f64.powi(2) - dx * dx).sqrt();
                HandSolution {
                    middle: [x, 1.25, z],
                    end: [x, 0.98, z],
                    tip: [x, 0.98, z + 0.34],
                    rotation: [0., 0., 0., 1.],
                    reachable: true,
                }
            };
            let close = inward(0.0116);
            let gaps = clearance::upper_body_core(&p, l, &close);
            assert!((0.000_020..UPPER_EDGE).contains(&gaps.upper_arm));
            assert!(gaps.forearm > 0.1);
            let clear = scan_core(&p, l, &close, right);
            assert!(clear.near && !clear.penetrating);
            assert!(!scan_core(&p, l, &inward(0.010), right).near);

            // A tiny additional inward drift can be cleared without
            // changing the wrist, the held shaft or either arm length.
            let hand = inward(0.01194);
            let gap = clearance::upper_body_core(&p, l, &hand).upper_arm;
            assert!((-0.000_005..-PACKING).contains(&gap));
            assert!(scan_core(&p, l, &hand, right).penetrating);
            let root = p.roots[l];
            let arc = Arc {
                start: -SHORT_CORE,
                peak: 0.,
                end: SHORT_CORE,
                turn: Turn::Swivel,
                angle: -side * 0.0002,
            };
            assert!(arc.allowed());
            let moved = arc.at(0., root, hand);
            assert!(clearance::upper_body_core(&p, l, &moved).minimum() >= 0.);
            assert_eq!(moved.end, hand.end);
            assert_eq!(moved.tip, hand.tip);
            assert_eq!(moved.rotation, hand.rotation);
            assert!((distance(root, moved.middle) - 0.24).abs() < 1e-12);
            assert!((distance(moved.middle, moved.end) - 0.27).abs() < 1e-12);
        }
    }

    #[test]
    fn socket_swivel_tracks_the_routed_wrist_even_across_a_pair_turn() {
        let mut motion = crossed_swing(0.);
        let peak = -0.225;
        let sample = motion.arc_sample(peak).unwrap();
        let profile = sample.profile;
        let hand = sample.hands[1];
        let root = profile.roots[1];
        let turn = Arc {
            start: peak - 0.08,
            peak,
            end: peak + 0.08,
            turn: Turn::Chain {
                axis: [0., 1., 0.],
                elbow: true,
            },
            angle: -0.15,
        };
        let swivel = Arc {
            start: peak - SHORT_CORE,
            peak,
            end: peak + SHORT_CORE,
            turn: Turn::Swivel,
            angle: 0.002,
        };
        motion.clearance_arcs[1].push(turn);
        motion.socket_swivels[1].push(swivel);
        for time in [peak, swivel.end, swivel.start, peak + 0.01, peak] {
            let moved = motion.clear_hand(1, time, &profile, hand);
            let routed = turn.at(time, root, hand);
            assert_eq!(moved.end, routed.end);
            assert_eq!(moved.tip, routed.tip);
            assert_eq!(moved.rotation, routed.rotation);
            assert_eq!(moved.middle, swivel.at(time, root, routed).middle);
            assert_eq!(moved.middle != routed.middle, swivel.active(time));
            assert!((distance(root, moved.middle) - distance(root, hand.middle)).abs() < 1e-10);
            assert!(
                (distance(moved.middle, moved.end) - distance(hand.middle, hand.end)).abs() < 1e-10
            );
        }
    }

    #[test]
    fn adjacent_body_and_tool_grazes_are_distinct_across_the_affected_contact() {
        let mut motion = two_strokes();
        motion.limbs = [vec![0], vec![1], vec![], vec![]];
        for l in 0..2 {
            let hit = motion.plan.hits[l].time;
            let before = hit - 1. / IMPACT_HZ;
            let after = hit + 1. / IMPACT_HZ;
            for obstacle in [Obstacle::Core(l), Obstacle::Equipment(l)] {
                assert!(!motion.same_stroke(obstacle, before, after));
                assert!(!motion.same_stroke(obstacle, before, hit));
                assert!(motion.same_stroke(obstacle, hit, after));
            }
            for opposite in [Obstacle::Core(1 - l), Obstacle::Equipment(1 - l)] {
                assert!(motion.same_stroke(opposite, before, after));
            }
        }
    }

    #[test]
    fn diagonal_pair_turns_preserve_their_endpoints_and_segment_lengths() {
        let motion = crossed_swing(0.16);
        let sample = motion.arc_sample(-0.125).unwrap();
        for (l, hand) in sample.hands.into_iter().enumerate() {
            let root = sample.profile.roots[l];
            for axis in PAIR_AXES {
                let arc = Arc {
                    start: sample.time - RADIUS,
                    peak: sample.time,
                    end: sample.time + RADIUS,
                    turn: Turn::Chain { axis, elbow: false },
                    angle: if l == 0 { 0.34 } else { -0.34 },
                };
                assert!(Arc::valid_track(&[arc], 1., false));
                for t in [arc.start, arc.end] {
                    let fixed = arc.at(t, root, hand);
                    assert_eq!(fixed.end, hand.end);
                    assert_eq!(fixed.tip, hand.tip);
                }
                let swung = arc.at(arc.peak, root, hand);
                assert!(distance(swung.tip, hand.tip) > 0.01);
                let lengths = |h: HandSolution| {
                    [
                        distance(root, h.middle),
                        distance(h.middle, h.end),
                        distance(h.end, h.tip),
                    ]
                };
                for (before, after) in lengths(hand).into_iter().zip(lengths(swung)) {
                    assert!((before - after).abs() < 1e-8);
                }
            }
        }
    }

    #[test]
    fn short_lifts_and_wide_crossings_retain_the_turn_rate_limit() {
        let template = Arc {
            start: 0.,
            peak: 0.016,
            end: 0.2,
            turn: Turn::Chain {
                axis: [0., 1., 0.],
                elbow: false,
            },
            angle: 0.08,
        };
        // Check the steep pickup, fast return and ordinary smoothstep.
        for (angle, peak) in [(0.08, 0.016), (-0.36, 0.066), (0.34, 0.135), (0.18, 0.070)] {
            let arc = Arc {
                angle,
                peak,
                ..template
            };
            assert!(arc.allowed());
            assert_eq!(arc.progress(0.), 0.);
            assert_eq!(arc.progress(1.), 1.);
            assert!((arc.progress(0.5) - 0.5).abs() < 1e-12);
            if angle == 0.18 {
                assert_eq!(arc.progress(0.2), smooth(0.2));
            } else {
                assert!(1.5 * angle.abs() > MAX_ADDED_TURN_RATE * arc.ramp());
            }
            let steps = 10_000;
            for i in 0..steps {
                let u = i as f64 / steps as f64;
                let next = (i + 1) as f64 / steps as f64;
                let speed = (arc.progress(next) - arc.progress(u)) * angle.abs()
                    / ((next - u) * arc.ramp());
                assert!((0. ..=MAX_ADDED_TURN_RATE).contains(&speed));
                if i == 0 || i == steps - 1 {
                    assert!(speed < 0.01);
                }
            }
        }
        assert!(!Arc {
            angle: 0.1,
            ..template
        }
        .allowed());
    }

    #[test]
    fn attack_returns_to_the_source_tip_with_bounded_incoming_speed() {
        let sample = crossed_swing(0.).arc_sample(-0.125).unwrap();
        let root = sample.profile.roots[1];
        let hand = sample.hands[1];
        let arc = Arc {
            turn: Turn::Attack([0., 0., 1.]),
            angle: -0.02,
            start: sample.time - 0.036,
            peak: sample.time - 0.018,
            end: sample.time,
        };
        assert!(arc.allowed());
        assert!(!Arc { angle: 0.07, ..arc }.allowed());
        let at = |t| arc.at(t, root, hand).tip;
        assert_eq!(at(arc.end), hand.tip);
        assert_eq!(at(arc.start), hand.tip);
        let dt = 1e-6;
        let radius = distance(root, hand.tip);
        assert!(distance(at(arc.start + dt), hand.tip) < dt * 0.001);
        let approach = distance(at(arc.end - dt), hand.tip) / dt;
        assert!(approach > 0.01 && approach < radius * MAX_ADDED_TURN_RATE);
    }

    #[test]
    fn tip_tilt_refits_the_elbow_without_changing_the_grip_or_segment_lengths() {
        let sample = crossed_swing(0.).arc_sample(-0.125).unwrap();
        let hand = sample.hands[0];
        let root = sample.profile.roots[0];
        let arc = Arc {
            start: sample.time - 0.028,
            peak: sample.time - 0.010,
            end: sample.time + 0.008,
            turn: Turn::TipTilt([1., 0., 0.]),
            angle: 0.04,
        };
        assert!(arc.allowed());
        let before = arc.at(sample.time, root, hand);
        assert!(distance(before.end, hand.end) > 0.001);
        let lengths = |h: HandSolution| {
            [
                distance(root, h.middle),
                distance(h.middle, h.end),
                distance(h.end, h.tip),
            ]
        };
        for i in (-110..=32).rev() {
            let next = arc.at(sample.time + i as f64 / DETAIL_HZ, root, hand);
            assert_eq!(next.tip, hand.tip);
            for (a, b) in lengths(next).into_iter().zip(lengths(hand)) {
                assert!((a - b).abs() < 1e-10);
            }
        }
        assert_eq!(arc.at(sample.time, root, hand).rotation, before.rotation);
    }

    #[test]
    fn neighboring_crossings_share_a_turn_only_with_enough_recovery_time() {
        let motion = crossed_swing(0.);
        let first = -0.125;
        let mut samples = [first, first + 0.14].map(|t| {
            let mut s = motion.arc_sample(first).unwrap();
            s.time = t;
            s
        });
        assert!(samples[0].pair[3] < -PACKING);
        let ranges = [(0, -0.23, 0.115), (1, -0.23, 0.115)];
        let route = motion.linked_crossings(&samples, first, &ranges).unwrap();
        for sample in &samples {
            let hands = [0, 1].map(|l| {
                let h = sample.hands[l];
                route[l].map_or(h, |arc| arc.at(sample.time, sample.profile.roots[l], h))
            });
            assert!(
                clearance::tool_pair_clearance(&sample.profile, &hands[0], &hands[1])
                    >= posture::MARGIN
            );
        }
        let short = [(0, -0.23, 0.01), (1, -0.23, 0.01)];
        assert!(motion.linked_crossings(&samples, first, &short).is_none());
        samples[1].time = first + 0.25;
        assert!(motion.linked_crossings(&samples, first, &ranges).is_none());
    }

    #[test]
    fn tip_fixed_turns_preserve_contact_and_both_segments_across_the_strike() {
        let sample = crossed_swing(0.).arc_sample(-0.125).unwrap();
        let p = &sample.profile;
        let hand = sample.hands[0];
        let root = p.roots[0];
        let impact = sample.time - 0.009;
        for turn in [Turn::Swivel, Turn::TipPivot] {
            let arc = Arc {
                turn,
                start: sample.time - 0.08,
                peak: sample.time,
                end: sample.time + 0.08,
                angle: 0.25,
            };
            assert!(arc.allowed());
            assert!(distance(arc.at(impact, root, hand).middle, hand.middle) > 0.001);
            let times = (-310..=310).map(|i| sample.time + i as f64 / DETAIL_HZ);
            for time in times.rev().chain([impact, arc.end, arc.start]) {
                let next = arc.at(time, root, hand);
                assert_eq!(next.tip, hand.tip);
                assert!((distance(next.middle, root) - distance(hand.middle, root)).abs() < 1e-12);
                assert!(
                    (distance(next.middle, next.end) - distance(hand.middle, hand.end)).abs()
                        < 1e-12
                );
                if matches!(turn, Turn::Swivel) || !arc.active(time) {
                    assert_eq!(next.end, hand.end);
                    assert_eq!(next.rotation, hand.rotation);
                } else {
                    assert!(
                        (p.wrist_deviation(0, &next) - p.wrist_deviation(0, &hand)).abs() < 1e-10
                    );
                }
                if !arc.active(time) {
                    assert_eq!(next.middle, hand.middle);
                }
            }
        }
    }

    #[test]
    fn fixed_tip_recovery_clears_an_obstructed_shaft_but_rejects_an_obstructed_tip() {
        let mut motion = crossed_swing(0.);
        let t = -0.225;
        let hand = motion.arc_sample(t).unwrap().hands[1];
        let shaft = std::array::from_fn(|i| (hand.tip[i] + hand.end[i]) * 0.5);
        let mut recover = |center| {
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
            let sample = motion.arc_sample(t).unwrap();
            assert!(sample.before[1][0] < -PACKING);
            let [_, Some(arc)] = motion.fixed_tip_recovery(
                std::slice::from_ref(&sample),
                t,
                Obstacle::Equipment(1),
                1,
                (t - RADIUS, t + RADIUS),
            )?
            else {
                return None;
            };
            let next = arc.at(t, sample.profile.roots[1], hand);
            assert_eq!(next.tip, hand.tip);
            assert!(motion.arc_limits(t, &sample.profile, 1, next, 0.)[0] >= 0.);
            Some(arc)
        };
        assert!(recover(shaft).is_some());
        assert!(recover(hand.tip).is_none());
    }

    #[test]
    fn sustained_contact_on_one_side_does_not_hide_a_late_subframe_scrape() {
        let mut motion = crossed_swing(0.);
        motion.plan.duration = 0.;
        motion.profile.as_mut().unwrap().rest_tips[1] = [0.2, 1., 0.71];
        let peak = 72. / DETAIL_HZ;
        // The left shaft grazes a support between 240 Hz samples and
        // between the quarter points used in ordinary inspection.
        motion.equipment_path[0].time = peak - 0.012;
        motion.equipment_path[1].time = peak + 0.018;
        motion.equipment_path[2].time = peak + 0.10;
        motion.equipment_path[2].lift[0] = 0.08;
        let [left, right] = pose_hands(&motion.evaluate_rig(peak));
        let mut obstacle = left.tip;
        obstacle[0] += 0.001 + 0.006 - 0.000_01;
        // An occupied right track keeps its tip on a support through pre-roll.
        // Its many extra ticks belong to a few coalesced search windows.
        motion.clearance_arcs[1].push(Arc {
            start: -0.6,
            peak: -0.2,
            end: 0.3,
            turn: Turn::Swivel,
            angle: 0.01,
        });
        let mut geometry = crate::equipment::kit_geometry(&[]);
        for center in [right.tip, obstacle] {
            geometry.bodies.push(crate::equipment::EquipmentBox {
                piece_id: "support".into(),
                center,
                half_extents: [0.001; 3],
                rotation: None,
                kind: "body",
            });
        }
        motion.equipment = Some(std::sync::Arc::new(
            equipment_motion::EquipmentContext::new(vec![], geometry),
        ));
        let gap = |t, m: &Motion| m.arc_sample(t).unwrap().before[0][0];
        assert!(gap(peak, &motion) < -PACKING);
        assert!(gap(4. / SCAN_HZ, &motion) > 0.);
        assert!(gap(5. / SCAN_HZ, &motion) > 0.);
        assert!(motion
            .inspection_times()
            .iter()
            .all(|&t| gap(t, &motion) > 0.));
        motion.prepare_clearance_arcs();
        assert!(gap(peak, &motion) >= 0.);
    }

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
            turn: Turn::Chain {
                axis: [1., 0., 0.],
                elbow: false,
            },
            angle: 0.01,
        });
        // A late-discovered pass must also end before an already accepted
        // recovery. The time-sorted track supports reverse and random seeks.
        let next = scrape + 0.034;
        motion.clearance_arcs[0].push(Arc {
            start: next,
            peak: next + 0.04,
            end: next + 0.08,
            turn: Turn::Chain {
                axis: [1., 0., 0.],
                elbow: false,
            },
            angle: 0.01,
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
        let at_next = motion.evaluate_rig(next);
        let after = motion.evaluate_rig(next + 0.04);
        let sample = motion.arc_sample(scrape).unwrap();
        assert!(sample.before[0][0] < -PACKING);
        let profile = &sample.profile;
        let wrist = profile.wrist_deviation(0, &sample.hands[0]);
        motion.prepare_clearance_arcs();
        let correction = motion.clearance_arcs[0][1];
        assert!(correction.allowed() && correction.peak - join >= MIN_RAMP);
        assert_eq!(correction.start, join);
        assert_eq!(correction.end, next);
        assert_eq!(motion.clearance_arcs[0].len(), 3);
        assert_eq!(motion.evaluate_rig(next + 0.04), after);
        assert_eq!(motion.evaluate_rig(next), at_next);
        assert_eq!(motion.evaluate_rig(join), at_join);
        let moved = motion.arc_sample(scrape).unwrap();
        assert!((profile.wrist_deviation(0, &moved.hands[0]) - wrist).abs() < 1e-10);
        for i in (-192..=0).rev() {
            let t = i as f64 / IMPACT_HZ;
            assert!(motion.arc_sample(t).unwrap().before[0][0] >= 0., "{t}");
        }
    }

    #[test]
    fn recent_pair_failures_change_only_the_order_of_rejection_checks() {
        let motion = crossed_swing(0.16);
        let samples: Vec<_> = (-120..=0)
            .map(|i| motion.arc_sample(i as f64 / 480.).unwrap())
            .collect();
        let limits = [(-0.20, -0.035), (-0.21, -0.048)];
        let route = motion.split_recovery(&samples, -0.125, limits).unwrap();
        let mut order: Vec<_> = (0..samples.len()).collect();
        let mut accepted = 0;
        for factor in [0., -1., 0.25, 0.5, 1., -0.25, 1.] {
            let candidate = route.map(|arc| {
                arc.map(|a| Arc {
                    angle: a.angle * factor,
                    ..a
                })
            });
            let reference = motion.arc_cost(&samples, candidate, Obstacle::Pair, f64::INFINITY);
            let actual = motion.arc_cost_ordered(
                &samples,
                candidate,
                Obstacle::Pair,
                f64::INFINITY,
                &mut order,
            );
            assert_eq!(actual.map(f64::to_bits), reference.map(f64::to_bits));
            if actual.is_some() {
                accepted += 1;
            }
        }
        assert!((2..7).contains(&accepted));
        assert_ne!(order[0], 0);
        order.sort_unstable();
        assert!(order.into_iter().eq(0..samples.len()));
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
        sample.before =
            [0, 1].map(|l| motion.arc_limits(sample.time, p, l, sample.hands[l], f64::INFINITY));
        sample.pair = forearm_roll::pair_limits(p, &sample.hands.map(packed));
        let core = clearance::upper_body_core(p, 1, &hand);
        assert!(core.hand > 0. && core.tool < -0.001, "{core:?}");
        let deficits = motion.arc_limits(sample.time, p, 1, hand, 0.);
        assert!(deficits[4] < -0.001);
        for (full, limited) in sample.before[1].into_iter().zip(deficits) {
            assert!((full.min(0.) - limited.min(0.)).abs() <= 1e-12);
        }
        let cost = |angle| {
            let arc = Arc {
                start: -0.225,
                peak: sample.time,
                end: -0.025,
                turn: Turn::Chain {
                    axis: [0., 1., 0.],
                    elbow: false,
                },
                angle,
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
