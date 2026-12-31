//! Recheck the composed free swing after fixed-tip recovery. A shaft
//! crossing can be over within one inspection interval. Check the whole
//! approach and return, including the other stick, arm and equipment.
use super::{add, distance, mul, normalized, Motion, Movement, Recovery, RigProfile, Vec3};
use crate::motion::{
    clearance_arc::{hemisphere, packed, PACKING},
    MAX_TIP_SPEED,
};
use crate::{clearance, equipment_motion, posture, rig::HandSolution};

const HZ: f64 = 240.;
const DETAIL: i64 = 16;
const EDGE: f64 = 0.012;
const FOCUS: f64 = HZ * DETAIL as f64 * 4.;
const MAX_CLUSTERS: usize = 64;
const MAX_WITNESSES: usize = 4096;
const UP: Vec3 = [0., 1., 0.];

type Route = [Option<Recovery>; 2];

#[derive(Clone, Copy, PartialEq)]
enum Obstacle {
    Pair,
    Hardware(usize),
    Arm(usize),
}

struct Frame {
    t: f64,
    p: RigProfile,
    hands: [HandSolution; 2],
    limits: [[f64; 11]; 2],
    arm_gaps: [f64; 2],
}

impl Frame {
    fn hand(&self, l: usize, route: &Route) -> HandSolution {
        let h = self.hands[l];
        route[l].map_or(h, |r| r.at(l, self.t, &self.p, h))
    }
}

// Keep failing probes at the front. Every accepted route still checks all
// original times and all dense samples, including both ends of each speed step.
struct Window {
    frames: Vec<Frame>,
    order: Vec<usize>,
}

impl Window {
    fn new(m: &Motion, grid: &[f64], start: f64, end: f64, center: f64) -> Option<Self> {
        let mut times = grid
            [grid.partition_point(|&t| t < start)..grid.partition_point(|&t| t <= end)]
            .to_vec();
        let rate = HZ * DETAIL as f64;
        times.extend(
            ((start * rate).ceil() as i64..=(end * rate).floor() as i64).map(|i| i as f64 / rate),
        );
        // The terminal can leave a tangent head in less than a detail tick.
        let from = ((center - 0.024).max(start) * FOCUS).ceil() as i64;
        let to = ((center + 0.024).min(end) * FOCUS).floor() as i64;
        times.extend((from..=to).map(|i| i as f64 / FOCUS));
        times.extend([start, center, end]);
        times.sort_by(f64::total_cmp);
        times.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
        let frames = times
            .into_iter()
            .map(|t| {
                let (p, hands) = m.technique_sample(t)?;
                let limits = [0, 1].map(|l| {
                    let mut pair = hands;
                    pair[1 - l] = packed(hands[1 - l]);
                    m.recovery_limits(t, l, &p, pair)
                });
                let actual = hands.map(packed);
                let arm_gaps = [0, 1].map(|l| clearance::tool_arm_clearance(&p, l, &actual));
                Some(Frame {
                    t,
                    p,
                    hands,
                    limits,
                    arm_gaps,
                })
            })
            .collect::<Option<Vec<_>>>()?;
        let index = frames
            .partition_point(|s| s.t < center)
            .min(frames.len() - 1);
        let mut order: Vec<usize> = (0..frames.len()).collect();
        order.sort_unstable_by_key(|&i| (i % 16 != index % 16, index.abs_diff(i)));
        Some(Self { frames, order })
    }

    fn accepts(&mut self, m: &Motion, obstacle: Obstacle, route: &Route) -> bool {
        for j in 0..self.order.len() {
            let i = self.order[j];
            let s = &self.frames[i];
            let hands = [0, 1].map(|l| s.hand(l, route));
            let packed_hands = hands.map(packed);
            let arms_clear = (0..2).all(|l| {
                let needed = if obstacle == Obstacle::Arm(l) {
                    posture::MARGIN
                } else {
                    s.arm_gaps[l].min(0.) - 1e-11
                };
                clearance::tool_arm_clearance(&s.p, l, &packed_hands) >= needed
            });
            let valid = arms_clear
                && (0..2).all(|l| {
                    let Some(r) = route[l] else {
                        return true;
                    };
                    let h = hands[l];
                    if let Some(prev) = i.checked_sub(1).map(|k| &self.frames[k]) {
                        if s.t > r.start && prev.t < r.end {
                            let before = prev.hand(l, route).tip;
                            if distance(before, h.tip) > MAX_TIP_SPEED * (s.t - prev.t) + 1e-6
                                && (h.tip != s.hands[l].tip || before != prev.hands[l].tip)
                            {
                                return false;
                            }
                        }
                    }
                    if s.t <= r.start || s.t >= r.end {
                        return true;
                    }
                    let mut pair = hands;
                    pair[1 - l] = packed(hands[1 - l]);
                    let after = m.recovery_limits(s.t, l, &s.p, pair);
                    h.reachable
                        && match obstacle {
                            Obstacle::Pair => after[10] >= posture::MARGIN,
                            Obstacle::Hardware(_) => after[3] >= 0.,
                            Obstacle::Arm(_) => true,
                        }
                        && after
                            .into_iter()
                            .zip(s.limits[l])
                            .all(|(a, b)| a >= b.min(0.) - 1e-11)
                });
            if !valid {
                self.order[..=j].rotate_right(1);
                return false;
            }
        }
        true
    }
}

impl Motion {
    fn final_gaps(&self, t: f64) -> Option<[f64; 5]> {
        if self.count_in.is_active(t) {
            return None;
        }
        let equipment = self.equipment.as_deref()?;
        let (p, hands) = self.technique_sample(t)?;
        let pair = hands.map(packed);
        let [a, b] = [0, 1].map(|l| {
            equipment_motion::physical_tool_to_limit(
                &p,
                l,
                &pair[l],
                equipment,
                self.contact_piece_at(l, t),
                EDGE,
            )
        });
        let [c, d] = [0, 1].map(|l| clearance::tool_arm_clearance(&p, l, &pair));
        Some([
            clearance::tool_pair_clearance(&p, &pair[0], &pair[1]),
            a,
            b,
            c,
            d,
        ])
    }

    pub(super) fn settle_tools(&mut self, grid: &[f64]) {
        let mut events: [Vec<(f64, f64)>; 5] = Default::default();
        let mut record = |t: f64, gaps: [f64; 5]| {
            for (list, gap) in events.iter_mut().zip(gaps) {
                if gap < -PACKING && list.len() < MAX_WITNESSES {
                    list.push((t, gap));
                }
            }
        };
        let mut previous: Option<(i64, [f64; 5])> = None;
        for &t in grid {
            let Some(gaps) = self.final_gaps(t) else {
                previous = None;
                continue;
            };
            record(t, gaps);
            let tick = (t * HZ).round() as i64;
            if (t - tick as f64 / HZ).abs() > 1e-9 {
                continue;
            }
            if let Some((prev, mut left)) = previous {
                if tick == prev + 1 && gaps.into_iter().chain(left).any(|g| g < EDGE) {
                    for i in 1..=DETAIL {
                        let step = DETAIL * prev + i;
                        let time = step as f64 / (HZ * DETAIL as f64);
                        let Some(right) = (if i == DETAIL {
                            Some(gaps)
                        } else {
                            self.final_gaps(time)
                        }) else {
                            continue;
                        };
                        record(time, right);
                        // Resolve short terminal passes and switches between
                        // the physical surface and its surrounding bounds.
                        if [0, 3, 4]
                            .into_iter()
                            .any(|k| left[k].min(right[k]) < posture::MARGIN)
                            || [1, 2]
                                .into_iter()
                                .any(|k| (left[k] - right[k]).abs() > 0.004)
                        {
                            for j in 1..4 {
                                let at = (4 * step - j) as f64 / FOCUS;
                                if let Some(g) = self.final_gaps(at) {
                                    record(at, g);
                                }
                            }
                        }
                        left = right;
                    }
                }
            }
            previous = Some((tick, gaps));
        }
        for hit in &self.plan.hits {
            if !matches!(hit.limb, Some(0 | 1)) {
                continue;
            }
            let i = (hit.time * FOCUS).round() as i64;
            for j in i - 4..=i + 4 {
                let t = j as f64 / FOCUS;
                if let Some(g) = self.final_gaps(t) {
                    record(t, g);
                }
            }
        }
        for (obstacle, mut times) in [
            Obstacle::Pair,
            Obstacle::Hardware(0),
            Obstacle::Hardware(1),
            Obstacle::Arm(0),
            Obstacle::Arm(1),
        ]
        .into_iter()
        .zip(events)
        {
            times.sort_by(|a, b| a.0.total_cmp(&b.0));
            let peaks: Vec<_> = times
                .chunk_by(|a, b| {
                    b.0 - a.0 < 0.024
                        && (0..2).all(|l| {
                            if matches!(obstacle, Obstacle::Hardware(k) if k != l) {
                                return true;
                            }
                            let at =
                                |t| self.limbs[l].partition_point(|&i| self.plan.hits[i].time <= t);
                            at(a.0) == at(b.0)
                        })
                })
                .take(MAX_CLUSTERS)
                .map(|group| group.iter().min_by(|a, b| a.1.total_cmp(&b.1)).unwrap().0)
                .collect();
            for (index, &center) in peaks.iter().enumerate() {
                let Some(gaps) = self.final_gaps(center) else {
                    continue;
                };
                let active = match obstacle {
                    Obstacle::Pair => gaps[0],
                    Obstacle::Hardware(l) => gaps[l + 1],
                    Obstacle::Arm(l) => gaps[l + 3],
                };
                if active >= -PACKING {
                    continue;
                }
                let route = self.single_detour(obstacle, center, grid).or_else(|| {
                    if obstacle != Obstacle::Pair {
                        return None;
                    }
                    self.linked_detour(center, *peaks.get(index + 1)?, grid)
                });
                if let Some(route) = route {
                    let out = if matches!(obstacle, Obstacle::Arm(_)) {
                        &mut self.arm_detours
                    } else {
                        &mut self.tool_detours
                    };
                    for (track, entry) in out.iter_mut().zip(route) {
                        if let Some(r) = entry {
                            track.insert(track.partition_point(|item| item.end <= r.start), r);
                        }
                    }
                }
            }
        }
    }

    // A free-swing change may touch its own hit only at zero weight. Never
    // take room from a cue, side stick, catch or a correction in the same
    // lane. The arm lane sees and rechecks all earlier tool corrections.
    fn free_swing(
        &self,
        obstacle: Obstacle,
        l: usize,
        center: f64,
        width: f64,
    ) -> Option<(f64, f64)> {
        let (a, b) = self.count_in.free_interval(center, width)?;
        let ids = &self.limbs[l];
        let i = ids.partition_point(|&i| self.plan.hits[i].time < center);
        let [prev, next] =
            [i.checked_sub(1)?, i].map(|index| ids.get(index).map(|&id| &self.plan.hits[id]));
        let (prev, next) = (prev?, next?);
        if prev.articulation == "sideStick" || next.articulation == "sideStick" {
            return None;
        }
        let (start, end) = (a.max(prev.time), b.min(next.time));
        let accepted = if matches!(obstacle, Obstacle::Arm(_)) {
            &self.arm_detours[l]
        } else {
            &self.tool_detours[l]
        };
        if start >= center
            || center >= end
            || self
                .plan
                .choke_grabs
                .iter()
                .any(|g| g.limb == l && g.time - 0.15 < end && start < g.time + 0.43)
            || accepted.iter().any(|r| r.start < end && start < r.end)
        {
            return None;
        }
        Some((start, end))
    }

    fn single_detour(&self, obstacle: Obstacle, center: f64, grid: &[f64]) -> Option<Route> {
        let arm = matches!(obstacle, Obstacle::Arm(_));
        let crossing = !matches!(obstacle, Obstacle::Hardware(_));
        let widths: &[f64] = match obstacle {
            Obstacle::Arm(_) => &[0.28, 0.24],
            Obstacle::Pair => &[0.24],
            Obstacle::Hardware(_) => &[0.04, 0.09],
        };
        let width = widths.iter().copied().fold(0., f64::max);
        let mut spans: Vec<_> = (0..2)
            .filter_map(|l| {
                if matches!(obstacle, Obstacle::Hardware(k) if k != l) {
                    return None;
                }
                let (a, b) = self.free_swing(obstacle, l, center, width)?;
                Some((l, a, b, (center - a).min(b - center)))
            })
            .collect();
        // Prefer the hand with time for a gradual withdrawal and return.
        spans.sort_by(|a, b| b.3.total_cmp(&a.3));
        for (l, a, b, ramp) in spans {
            // A cue can trim a swing to exactly 32 ms. Rounded duration
            // alone cannot guarantee ordered bounds for either clamp.
            let (earliest, latest) = (a + 0.016, b - 0.016);
            if earliest > latest || (crossing && ramp < 0.012) {
                continue;
            }
            let mut window = Window::new(self, grid, a, b, center)?;
            let angles: &[f64] = if crossing {
                &[
                    0.01, 0.02, 0.04, 0.08, 0.14, 0.2, 0.28, 0.36, 0.45, 0.54, 0.64, 0.72, 0.8,
                ]
            } else {
                &[
                    0.0005, 0.001, 0.002, 0.003, 0.005, 0.008, 0.012, 0.018, 0.025, 0.04, 0.06,
                    0.09, 0.14, 0.2,
                ]
            };
            let axes = [
                [0., 1., 0.],
                [1., 0., 0.],
                [0., 0., 1.],
                [1., 1., 0.],
                [1., -1., 0.],
                [0., 1., 1.],
                [0., 1., -1.],
                [1., 0., 1.],
                [-1., 0., 1.],
            ];
            let mut axes: Vec<_> = axes
                .map(normalized)
                .into_iter()
                .chain(hemisphere::<24>())
                .collect();
            if arm {
                axes.extend(hemisphere::<128>());
            }
            // For crossing hands, allow the slower hand to make room
            // before the fast hand passes. Prefer the smallest rotation.
            let offsets: &[f64] = if arm { &[0., -0.032, 0.032] } else { &[0.] };
            let mut trial = |start: f64, peak: f64, end: f64, movement| {
                let mut route = [None; 2];
                route[l] = Some(Recovery {
                    start,
                    peak,
                    release: peak,
                    end,
                    movement,
                });
                window.accepts(self, obstacle, &route).then_some(route)
            };
            for &amount in angles {
                for &w in widths {
                    for &offset in offsets {
                        let peak = (center + offset).clamp(earliest, latest);
                        let (start, end) = (a.max(center + offset - w), b.min(center + offset + w));
                        if amount > 4. * (peak - start).min(end - peak) {
                            continue;
                        }
                        for joint in 0..=if crossing { 1 } else { 2 } {
                            for &axis in &axes {
                                for angle in [amount, -amount] {
                                    if let Some(route) = trial(
                                        start,
                                        peak,
                                        end,
                                        Movement::Turn { joint, axis, angle },
                                    ) {
                                        return Some(route);
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if crossing {
                continue;
            }
            // On a quick upward transfer, a whole-arm lift may exceed the
            // speed cap. Keep the wrist closer while pitching the bead up.
            let (profile, _) = self.technique_sample(center)?;
            let [right, forward] = clearance::body_axes(&profile);
            let side = if l == 0 { -1. } else { 1. };
            for amount in [0.12, 0.16, 0.2, 0.22, 0.23] {
                if amount > 4. * ramp {
                    break;
                }
                for depth in [0.04, 0.055, 0.07] {
                    for drop in [0., 0.4, 0.6, 0.7, 0.8] {
                        for outward in [0., 0.25, 0.5] {
                            let shift = mul(
                                add(add(forward, mul(UP, drop)), mul(right, -outward * side)),
                                -depth,
                            );
                            if distance(shift, [0.; 3]) > (1.5 * ramp).min(0.09) {
                                continue;
                            }
                            for tilt in [0., 0.25, 0.5] {
                                let axis = normalized(add(right, mul(UP, side * tilt)));
                                let movement = Movement::Tuck {
                                    axis,
                                    angle: -amount,
                                    shift,
                                };
                                if let Some(route) =
                                    trial(a, center.clamp(earliest, latest), b, movement)
                                {
                                    return Some(route);
                                }
                            }
                        }
                    }
                }
            }
        }
        None
    }

    // One hand passes a resting stick on the way out and back. When the
    // crossing starts just before the other hand's strike, leave that
    // strike alone. Hold the waiting hand over its previous target, raise
    // the free forearm after its hit, then pass underneath and return.
    fn linked_detour(&self, first: f64, last: f64, grid: &[f64]) -> Option<Route> {
        if !(0.20..=0.60).contains(&(last - first)) {
            return None;
        }
        for waiting in 0..2 {
            let lifted = 1 - waiting;
            let Some((start, target)) = self.free_swing(Obstacle::Pair, waiting, first, 0.32)
            else {
                continue;
            };
            let Some((hit, end)) = self.free_swing(Obstacle::Pair, lifted, last, 0.48) else {
                continue;
            };
            let end = end.min(last + 0.28);
            let peak = target - 0.05;
            let release = target + 0.07;
            let ready = first - 0.08;
            if hit <= first || peak <= hit || release >= last || ready < start + 0.04 {
                continue;
            }
            let (p, hands) = self.technique_sample(ready)?;
            let [right, forward] = clearance::body_axes(&p);
            let sign = if lifted == 1 { 1. } else { -1. };
            let mut window = Window::new(self, grid, start, end, first)?;
            for angle in [0.30, 0.4, 0.45, 0.54, 0.64] {
                if angle > 4. * (peak - hit).min(end - release) {
                    break;
                }
                for tilt in [0., 0.25, 0.5] {
                    let axis = normalized(add(mul(forward, sign), mul(right, tilt)));
                    let mut route = [None; 2];
                    route[lifted] = Some(Recovery {
                        start: hit,
                        peak,
                        release,
                        end,
                        movement: Movement::Turn {
                            joint: 1,
                            axis,
                            angle: -angle,
                        },
                    });
                    for lead in [0.18, 0.15, 0.12, 0.09] {
                        if target - lead < ready {
                            continue;
                        }
                        for [side, lift, back] in [
                            [0., 0.05, 0.],
                            [0., 0.10, 0.05],
                            [0.04, 0.05, 0.05],
                            [0.08, 0.1, 0.05],
                            [-0.03, 0.05, 0.05],
                        ] {
                            let ret = add(
                                add(mul(right, -sign * side), mul(UP, lift)),
                                mul(forward, -back),
                            );
                            route[waiting] = Some(Recovery {
                                start,
                                peak: ready,
                                release: target - lead,
                                end: target,
                                movement: Movement::Reach {
                                    pose: hands[waiting],
                                    lift: 0.,
                                    ret,
                                },
                            });
                            if window.accepts(self, Obstacle::Pair, &route) {
                                return Some(route);
                            }
                        }
                    }
                }
            }
        }
        None
    }
}

#[cfg(test)]
#[path = "tool_detours_tests.rs"]
mod tests;
