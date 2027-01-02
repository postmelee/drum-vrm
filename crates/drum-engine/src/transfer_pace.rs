//! Keep a fast transfer local to two consecutive impacts. Resample the
//! routed tip, elbow pole and grip into one Bézier curve. Fit after ordinary
//! corrections, before turn tangents, on both fresh and restored plans.
use super::*;
use crate::motion::{MAX_TIP_SPEED, MIN_INTERVAL};

// Both the swing planner and the local grip release use the actual
// displacement. A cue only exists for swings the planner could replace.
pub(super) fn rapid_crossing(l: usize, a: &crate::model::Hit, b: &crate::model::Hit) -> bool {
    let dt = b.time - a.time;
    let side = if l == 0 { -1. } else { 1. };
    let travel = side * (a.target[0] - b.target[0]);
    (MIN_INTERVAL..=0.14).contains(&dt)
        && a.piece_id != b.piece_id
        && travel >= 0.5 * MAX_TIP_SPEED * dt
        && (side * a.target[0]).min(-side * b.target[0]) >= 0.25 * travel
}

const DEGREE: usize = 24;
pub(super) const CHECK_HZ: f64 = 3840.;

#[derive(Clone, Copy)]
struct Control {
    tip: Vec3,
    pole: Vec3,
    grip: Quat,
}

impl Control {
    fn mix(self, b: Self, u: f64) -> Self {
        Self {
            tip: lerp(self.tip, b.tip, u),
            pole: lerp(self.pole, b.pole, u),
            grip: std::array::from_fn(|i| self.grip[i] + u * (b.grip[i] - self.grip[i])),
        }
    }
}

#[derive(Clone)]
pub(in crate::motion) struct Pace {
    start: f64,
    end: f64,
    controls: Box<[Control; DEGREE + 1]>,
    angle: f64,
    axis: Vec3,
    early: bool,
}

impl Pace {
    fn build(m: &Motion, l: usize, start: f64, end: f64, amount: f64) -> Option<Self> {
        let dt = end - start;
        let mut controls = Vec::<Control>::with_capacity(DEGREE + 1);
        for i in 0..=DEGREE {
            let u = i as f64 / DEGREE as f64;
            // Move the early controls forward in the original swing and
            // the late ones back. Reserve the two end handles for the
            // measured incoming and outgoing tangents.
            let t = match i {
                0 => start,
                DEGREE => end,
                1 => start + 1. / CHECK_HZ,
                j if j == DEGREE - 1 => end - 1. / CHECK_HZ,
                _ => start + dt * (u + amount * (u - smooth(u)) * (1. - (2. * u - 1.).powi(4))),
            };
            let (_, hands) = m.technique_sample(t)?;
            let h = hands[l];
            if !h.reachable {
                return None;
            }
            let mut grip = h.rotation;
            // Adjacent orientations must be on the same quaternion sheet.
            if let Some(prev) = controls.last() {
                if prev.grip.iter().zip(grip).map(|(a, b)| a * b).sum::<f64>() < 0. {
                    grip = grip.map(|x| -x);
                }
            }
            controls.push(Control {
                tip: h.tip,
                pole: h.middle,
                grip,
            });
        }
        let scale = dt * CHECK_HZ / DEGREE as f64;
        controls[1] = controls[0].mix(controls[1], scale);
        controls[DEGREE - 1] = controls[DEGREE].mix(controls[DEGREE - 1], scale);
        Some(Self {
            start,
            end,
            controls: controls.into_boxed_slice().try_into().ok()?,
            angle: 0.,
            axis: [0., 1., 0.],
            early: false,
        })
    }

    // Space the controls by the combined path length. Half weight
    // on squared elbow travel reserves time for a folding arm without
    // letting it dictate the speed of the tip. Keep both end handles.
    fn space_by_distance(&mut self) {
        let source = *self.controls;
        let mut distance_at = [0.; DEGREE + 1];
        for i in 2..DEGREE {
            let tip = distance(source[i - 1].tip, source[i].tip);
            let elbow = distance(source[i - 1].pole, source[i].pole);
            distance_at[i] = distance_at[i - 1] + (tip * tip + 0.5 * elbow * elbow).sqrt();
        }
        let width = distance_at[DEGREE - 1] / (DEGREE - 2) as f64;
        if width <= 1e-9 {
            return;
        }
        let mut j = 2;
        for i in 2..DEGREE - 1 {
            let target = width * (i - 1) as f64;
            while j < DEGREE - 1 && distance_at[j] < target {
                j += 1;
            }
            let w = (target - distance_at[j - 1]) / (distance_at[j] - distance_at[j - 1]);
            self.controls[i] = source[j - 1].mix(source[j], w);
        }
    }

    fn curve(&self, l: usize, t: f64, p: &RigProfile) -> Option<HandSolution> {
        let u = (t - self.start) / (self.end - self.start);
        // De Casteljau evaluation stays well conditioned near either hit.
        let mut row = *self.controls;
        for len in (1..=DEGREE).rev() {
            for i in 0..len {
                row[i] = row[i].mix(row[i + 1], u);
            }
        }
        let c = row[0];
        let n = c.grip.iter().map(|x| x * x).sum::<f64>().sqrt();
        if n < 1e-6 {
            return None;
        }
        let rotation = c.grip.map(|x| x / n);
        let end = sub(c.tip, p.offset(l, rotation));
        let root = p.roots[l];
        let (middle, actual) = two_bone_lengths(root, end, sub(c.pole, root), p.lengths[l]);
        if distance(actual, end) > 1e-9 {
            return None;
        }
        let rotation = align_forearm(
            p,
            l,
            middle,
            end,
            rotation,
            2. * u * u * (1. - u) * (1. - u),
        );
        Some(HandSolution {
            end,
            middle,
            rotation,
            tip: add(end, p.offset(l, rotation)),
            reachable: true,
        })
    }

    fn valid(
        &self,
        m: &Motion,
        l: usize,
        samples: &[Sample],
        base: &[HandSolution],
        original: &MotionCost,
        even: bool,
    ) -> bool {
        let hand = |i: usize| self.turn(samples[i].t, samples[i].p.roots[l], base[i]);
        let safe = |i: usize| samples[i].allows_hand(m, l, hand(i));
        (0..samples.len()).rev().step_by(16).all(safe)
            && motion(samples, hand).improves(original, even)
            && (0..samples.len()).all(safe)
    }

    fn turn(&self, t: f64, root: Vec3, h: HandSolution) -> HandSolution {
        if self.angle == 0. || t <= self.start || t >= self.end {
            return h;
        }
        let u = (t - self.start) / (self.end - self.start);
        // Both directions have zero end slopes, peaking at 2/7 or 5/7.
        let u = if self.early { 1. - u } else { u };
        // 52 keeps the envelope just below one at its maximum.
        h.turn_chain(
            root,
            self.axis,
            52. * u.powi(5) * (1. - u) * (1. - u) * self.angle,
        )
    }
}

impl Sample {
    pub(super) fn allows_hand(&self, m: &Motion, l: usize, hand: HandSolution) -> bool {
        let mut hands = self.hands;
        hands[l] = hand;
        self.allows(
            m.recovery_limits(self.t, l, &self.p, hands),
            crate::posture::MARGIN,
        ) && self.preserves_arms(l, hand)
    }
}

impl Motion {
    pub(super) fn pace_hand(
        &self,
        l: usize,
        t: f64,
        p: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        let track = &self.pacing[l];
        let i = track.partition_point(|m| m.end <= t);
        let Some(a) = track.get(i).filter(|a| t > a.start) else {
            return hand;
        };
        a.curve(l, t, p).map_or(hand, |h| a.turn(t, p.roots[l], h))
    }

    pub(super) fn prepare_pacing(&mut self, grid: &[f64]) {
        for l in 0..2 {
            let mut count = 0;
            for ids in self.limbs[l].windows(2) {
                let a = &self.plan.hits[ids[0]];
                let b = &self.plan.hits[ids[1]];
                let (start, end) = (a.time, b.time);
                let dt = end - start;
                if !(MIN_INTERVAL..=0.14).contains(&dt)
                    || a.piece_id == b.piece_id
                    || distance(a.target, b.target) < 0.5 * MAX_TIP_SPEED * dt
                    || self.protected_gesture(l, start, end)
                    || self
                        .count_in
                        .free_interval(start, dt)
                        .is_none_or(|(_, hi)| hi < end)
                {
                    continue;
                }
                // Long cross-body changes must turn the shaft while the
                // tip is already travelling near its speed ceiling.
                let crosses = rapid_crossing(l, a, b);
                if let Some(pace) = self.find_pace(l, start, end, grid, crosses) {
                    if crosses {
                        self.plan.paced_crossings.push(crate::model::PacedCrossing {
                            from_hit_id: a.id,
                            to_hit_id: b.id,
                            tip_speed_fraction: distance(a.target, b.target) / (MAX_TIP_SPEED * dt),
                        });
                    }
                    self.pacing[l].push(pace);
                }
                count += 1;
                if count == 64 {
                    break;
                }
            }
        }
    }

    // Keep ordinary inspection knots alongside the high-rate grid.
    // An impact may need an exact off-grid sample for its jump test.
    pub(super) fn transfer_samples(
        &self,
        l: usize,
        start: f64,
        end: f64,
        grid: &[f64],
        extra: Option<f64>,
    ) -> Option<Vec<Sample>> {
        let mut times = grid
            [grid.partition_point(|&t| t <= start)..grid.partition_point(|&t| t < end)]
            .to_vec();
        let n = ((end - start) * CHECK_HZ).ceil() as usize;
        times.extend((1..n).map(|i| start + (end - start) * i as f64 / n as f64));
        times.extend(extra);
        times.sort_by(f64::total_cmp);
        self.recovery_samples(l, start, end, &times)
    }

    fn find_pace(
        &self,
        l: usize,
        start: f64,
        end: f64,
        grid: &[f64],
        crosses: bool,
    ) -> Option<Pace> {
        let samples = self.transfer_samples(l, start, end, grid, None)?;
        let original = motion(&samples, |i| samples[i].hands[l]);
        let axes = [
            [0., 1., 0.],
            [1., 0., 0.],
            [0., 0., 1.],
            [1., 1., 0.],
            [1., -1., 0.],
            [0., 1., 1.],
            [0., 1., -1.],
        ];
        // Re-spacing a settled curve can trade a lower speed for a
        // harder stop. Only rescue a transfer the usual timings failed.
        for (amount, even) in [(0.65, false), (0.75, false), (0.55, false), (0.65, true)] {
            if even && !crosses {
                continue;
            }
            let mut pace = Pace::build(self, l, start, end, amount)?;
            if even {
                pace.space_by_distance();
            }
            // The path solve and reference geometry are shared by all
            // clearance turns for this choice of timing.
            let Some(base) = samples
                .iter()
                .map(|s| {
                    if s.t <= start || s.t >= end {
                        Some(s.hands[l])
                    } else {
                        pace.curve(l, s.t, &s.p)
                    }
                })
                .collect::<Option<Vec<_>>>()
            else {
                continue;
            };
            for angle in [
                0., -0.003, 0.003, -0.012, 0.012, -0.024, 0.024, -0.04, 0.04, -0.06, 0.06, -0.08,
                0.08,
            ] {
                for early in [false, true] {
                    if early && (!even || angle == 0.) {
                        continue;
                    }
                    pace.early = early;
                    for axis in axes {
                        pace.angle = angle;
                        pace.axis = axis;
                        if pace.valid(self, l, &samples, &base, &original, even) {
                            return Some(pace);
                        }
                        if angle == 0. {
                            break;
                        }
                    }
                }
            }
        }
        None
    }
}

#[derive(Default)]
pub(super) struct MotionCost {
    pub(super) peak: [f64; 3],
    acceleration: [f64; 2],
    peak_acceleration_sq: [f64; 2],
}
impl MotionCost {
    fn improves(&self, old: &Self, even: bool) -> bool {
        self.smoother_joints(old)
            && self.peak[2] <= old.peak[2].min(MAX_TIP_SPEED)
            && (!even || self.no_harder_stop(old))
    }

    pub(super) fn gentler_release(&self, longer: &Self, old: &Self) -> bool {
        self.smoother_joints(old)
            && self.no_harder_stop(old)
            && self.peak_acceleration_sq[1] < longer.peak_acceleration_sq[1]
            && self.acceleration[1] < longer.acceleration[1]
            && self.acceleration.iter().sum::<f64>() < longer.acceleration.iter().sum::<f64>()
    }

    pub(super) fn no_harder_stop(&self, old: &Self) -> bool {
        (0..2).all(|j| self.peak_acceleration_sq[j] <= old.peak_acceleration_sq[j])
    }

    pub(super) fn smoother_joints(&self, old: &Self) -> bool {
        self.peak[0] <= old.peak[0]
            && self.peak[1] < 0.95 * old.peak[1]
            && self.acceleration[0] <= old.acceleration[0]
            && self.acceleration[1] <= old.acceleration[1]
    }
}

// Integrate squared joint acceleration using the actual spacing of the
// combined grid. Short intervals around control knots carry their own weight.
pub(super) fn motion(samples: &[Sample], hand: impl Fn(usize) -> HandSolution) -> MotionCost {
    let mut cost = MotionCost::default();
    let mut previous = hand(0);
    let mut velocity = [[0.; 3]; 2];
    for i in 1..samples.len() {
        let next = hand(i);
        let dt = samples[i].t - samples[i - 1].t;
        for (j, (a, b)) in [
            (previous.middle, next.middle),
            (previous.end, next.end),
            (previous.tip, next.tip),
        ]
        .into_iter()
        .enumerate()
        {
            let v = mul(sub(b, a), 1. / dt);
            cost.peak[j] = cost.peak[j].max(dot(v, v).sqrt());
            if j < 2 {
                if i > 1 {
                    let delta = sub(v, velocity[j]);
                    let width = samples[i].t - samples[i - 2].t;
                    let integral = 2. * dot(delta, delta) / width;
                    cost.acceleration[j] += integral;
                    cost.peak_acceleration_sq[j] =
                        cost.peak_acceleration_sq[j].max(2. * integral / width);
                }
                velocity[j] = v;
            }
        }
        previous = next;
    }
    cost
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shorter_release_must_ease_the_wrist_without_a_harder_stop() {
        let old = MotionCost {
            peak: [6., 10., 12.],
            acceleration: [800., 900.],
            peak_acceleration_sq: [16_000., 25_000.],
        };
        let longer = MotionCost {
            peak: [5., 8., 12.],
            acceleration: [500., 750.],
            peak_acceleration_sq: [13_000., 22_000.],
        };
        let mut short = MotionCost {
            peak: [5., 8., 12.],
            acceleration: [550., 600.],
            peak_acceleration_sq: [14_000., 18_000.],
        };
        assert!(short.gentler_release(&longer, &old));
        short.acceleration[0] = 700.;
        assert!(!short.gentler_release(&longer, &old));
        short.acceleration[0] = 450.;
        short.peak_acceleration_sq[1] = 23_000.;
        assert!(!short.gentler_release(&longer, &old));
        short.peak_acceleration_sq = [17_000., 18_000.];
        assert!(!short.gentler_release(&longer, &old));
        short.peak_acceleration_sq[0] = 14_000.;
        short.acceleration[1] = 760.;
        assert!(!short.gentler_release(&longer, &old));
        short.acceleration[1] = 600.;
        short.peak[1] = 9.6;
        assert!(!short.gentler_release(&longer, &old));
    }

    #[test]
    fn a_faster_stop_disqualifies_an_otherwise_smoother_crossing() {
        let previous = MotionCost {
            peak: [4., 6., 10.],
            acceleration: [800., 900.],
            peak_acceleration_sq: [16_000., 25_000.],
        };
        let mut candidate = MotionCost {
            peak: [3., 5., 9.],
            acceleration: [600., 700.],
            peak_acceleration_sq: [15_000., 24_000.],
        };
        assert!(candidate.improves(&previous, true));
        for joint in 0..2 {
            let original = candidate.peak_acceleration_sq[joint];
            candidate.peak_acceleration_sq[joint] = previous.peak_acceleration_sq[joint] + 1.;
            assert!(!candidate.improves(&previous, true));
            candidate.peak_acceleration_sq[joint] = original;
        }
    }

    #[test]
    fn crossing_spacing_keeps_the_end_handles_and_skips_stationary_points() {
        // A nonuniform path with a stationary prefix. The same rule
        // must cover a folding elbow even if the tip barely moves.
        for (tip, elbow) in [(1., 0.), (0., 1.), (0., 0.)] {
            let controls = std::array::from_fn(|i| {
                let x = (i.saturating_sub(5) as f64 / DEGREE as f64).powi(2);
                Control {
                    tip: [x * tip, 0., 0.],
                    pole: [0., x * elbow, 0.],
                    grip: [0., 0., 0., 1.],
                }
            });
            let mut pace = Pace {
                start: 0.,
                end: 0.1,
                controls: Box::new(controls),
                angle: 0.,
                axis: [0., 1., 0.],
                early: false,
            };
            pace.space_by_distance();
            for i in [0, 1, DEGREE - 1, DEGREE] {
                assert_eq!(pace.controls[i].tip, controls[i].tip);
                assert_eq!(pace.controls[i].pole, controls[i].pole);
            }
            for i in 2..DEGREE - 1 {
                let u = (i - 1) as f64 / (DEGREE - 2) as f64;
                let expected = controls[1].mix(controls[DEGREE - 1], u);
                assert!(distance(pace.controls[i].tip, expected.tip) < 1e-12);
                assert!(distance(pace.controls[i].pole, expected.pole) < 1e-12);
            }
        }
    }
}
