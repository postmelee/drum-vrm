//! Keep a fast transfer local to two consecutive impacts. Resample the
//! routed tip, elbow pole and grip into one Bézier curve. Fit after ordinary
//! corrections, before turn tangents, on both fresh and restored plans.
use super::*;
use crate::motion::{MAX_TIP_SPEED, MIN_INTERVAL};

const DEGREE: usize = 24;
const CHECK_HZ: f64 = 3840.;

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
        })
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

    fn turn(&self, t: f64, root: Vec3, h: HandSolution) -> HandSolution {
        if self.angle == 0. || t <= self.start || t >= self.end {
            return h;
        }
        let u = (t - self.start) / (self.end - self.start);
        // A late clearance turn peaks at 5/7, with zero end slopes.
        // 52 keeps the envelope just below one at its maximum.
        h.turn_chain(
            root,
            self.axis,
            52. * u.powi(5) * (1. - u) * (1. - u) * self.angle,
        )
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
                if let Some(pace) = self.find_pace(l, start, end, grid) {
                    self.pacing[l].push(pace);
                }
                count += 1;
                if count == 64 {
                    break;
                }
            }
        }
    }

    fn find_pace(&self, l: usize, start: f64, end: f64, grid: &[f64]) -> Option<Pace> {
        let mut times = grid
            [grid.partition_point(|&t| t <= start)..grid.partition_point(|&t| t < end)]
            .to_vec();
        let n = ((end - start) * CHECK_HZ).ceil() as usize;
        times.extend((1..n).map(|i| start + (end - start) * i as f64 / n as f64));
        times.sort_by(f64::total_cmp);
        let samples = self.recovery_samples(l, start, end, &times)?;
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
        for amount in [0.65, 0.75, 0.55] {
            let mut pace = Pace::build(self, l, start, end, amount)?;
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
                for axis in axes {
                    pace.angle = angle;
                    pace.axis = axis;
                    let hand = |i: usize| pace.turn(samples[i].t, samples[i].p.roots[l], base[i]);
                    let safe = |i: usize| {
                        let s = &samples[i];
                        let mut hands = s.hands;
                        hands[l] = hand(i);
                        s.allows(
                            self.recovery_limits(s.t, l, &s.p, hands),
                            crate::posture::MARGIN,
                        )
                    };
                    if (0..samples.len()).rev().step_by(16).all(safe)
                        && motion(&samples, hand).improves(&original)
                        && (0..samples.len()).all(safe)
                    {
                        return Some(pace);
                    }
                    if angle == 0. {
                        break;
                    }
                }
            }
        }
        None
    }
}

#[derive(Default)]
struct MotionCost {
    peak: [f64; 3],
    acceleration: [f64; 2],
}
impl MotionCost {
    fn improves(&self, old: &Self) -> bool {
        self.peak[0] <= old.peak[0]
            && self.peak[1] < 0.95 * old.peak[1]
            && self.peak[2] <= old.peak[2].min(MAX_TIP_SPEED)
            && self.acceleration[0] <= old.acceleration[0]
            && self.acceleration[1] <= old.acceleration[1]
    }
}

// Integrate squared joint acceleration using the actual spacing of the
// combined grid. Short intervals around control knots carry their own weight.
fn motion(samples: &[Sample], hand: impl Fn(usize) -> HandSolution) -> MotionCost {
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
                    cost.acceleration[j] +=
                        2. * dot(delta, delta) / (samples[i].t - samples[i - 2].t);
                }
                velocity[j] = v;
            }
        }
        previous = next;
    }
    cost
}
