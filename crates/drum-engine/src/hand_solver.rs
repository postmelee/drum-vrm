//! Target-oriented held-tool contact. Prefer the shaft approach, recover the wrist
//! from measured tool markers, and solve an ordinary two-bone arm. A bounded
//! refinement reduces wrist swing without changing the grip. Static bounded
//! palm witnesses are replayed through separately prepared tool orientations.
use super::{rotate, GripApproach, HandControlFrame, OrientationControl, Quat, RigProfile};
use crate::model::Vec3;
use crate::motion::{add, distance, sub};

#[derive(Clone, Copy, Debug)]
pub struct HandSolution {
    pub middle: Vec3,
    pub end: Vec3,
    pub tip: Vec3,
    pub rotation: Quat,
    pub reachable: bool,
}
fn mul(v: Vec3, scale: f64) -> Vec3 {
    v.map(|x| x * scale)
}
fn dot(a: Vec3, b: Vec3) -> f64 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}
fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn unit(v: Vec3) -> Vec3 {
    unit_with_norm(v, distance(v, [0.0; 3]))
}
fn unit_with_norm(v: Vec3, n: f64) -> Vec3 {
    if n < 1e-10 {
        [0.0, 1.0, 0.0]
    } else {
        mul(v, 1.0 / n)
    }
}
impl HandSolution {
    /// Let the shaft turn around a quieter wrist during a rebound. Keep the
    /// routed tip and transport the whole grip through the same rotation.
    pub(crate) fn pivot_toward(self, wrist: Vec3, weight: f64) -> Self {
        let lever = sub(self.end, self.tip);
        let to = unit(sub(wrist, self.tip));
        let aim = add(mul(unit(lever), 1. - weight), mul(to, weight));
        let turn = shortest_arc(lever, aim, [0., 1., 0.]);
        Self {
            end: add(self.tip, rotate(turn, lever)),
            rotation: normalize(multiply(turn, self.rotation)),
            ..self
        }
    }

    pub(crate) fn turn_chain(self, joint: Vec3, axis: Vec3, angle: f64) -> Self {
        let q = axis_rotation(unit(axis), angle);
        let turn = |v| add(joint, rotate(q, sub(v, joint)));
        Self {
            middle: turn(self.middle),
            end: turn(self.end),
            tip: turn(self.tip),
            rotation: normalize(multiply(q, self.rotation)),
            ..self
        }
    }
    /// Rigid rotation of the distal chain about a joint-to-tip line fixes
    /// both endpoints and preserves wrist flex and the measured tool socket.
    pub(crate) fn pivot_at_tip(self, joint: Vec3, angle: f64) -> Self {
        Self {
            tip: self.tip,
            ..self.turn_chain(joint, sub(self.tip, joint), angle)
        }
    }
}
fn projected(normal: Vec3, axis: Vec3) -> Vec3 {
    let mut value = sub(normal, mul(axis, dot(normal, axis)));
    if distance(value, [0.0; 3]) < 1e-8 {
        let index = (0..3)
            .min_by(|a, b| axis[*a].abs().total_cmp(&axis[*b].abs()))
            .unwrap();
        let mut fallback = [0.0; 3];
        fallback[index] = 1.0;
        value = sub(fallback, mul(axis, axis[index]));
    }
    unit(value)
}
fn multiply(a: Quat, b: Quat) -> Quat {
    [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ]
}
fn inverse(q: Quat) -> Quat {
    [-q[0], -q[1], -q[2], q[3]]
}
fn normalize(q: Quat) -> Quat {
    let n = q.iter().map(|v| v * v).sum::<f64>().sqrt();
    q.map(|v| v / n)
}
fn axis_rotation(axis: Vec3, angle: f64) -> Quat {
    let (s, c) = (angle * 0.5).sin_cos();
    [axis[0] * s, axis[1] * s, axis[2] * s, c]
}
#[cfg(test)]
fn frame(direction: Vec3, normal: Vec3) -> Quat {
    let x = unit(direction);
    let y = projected(normal, x);
    let z = cross(x, y);
    let (m11, m12, m13, m21, m22, m23, m31, m32, m33) =
        (x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]);
    let trace = m11 + m22 + m33;
    let q = if trace > 0.0 {
        let s = 0.5 / (trace + 1.0).sqrt();
        [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s]
    } else if m11 > m22 && m11 > m33 {
        let s = 2.0 * (1.0 + m11 - m22 - m33).sqrt();
        [0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s]
    } else if m22 > m33 {
        let s = 2.0 * (1.0 + m22 - m11 - m33).sqrt();
        [(m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s]
    } else {
        let s = 2.0 * (1.0 + m33 - m11 - m22).sqrt();
        [(m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s]
    };
    normalize(q)
}
/// Deterministic shortest swing, with a calibrated antipodal fallback.
fn shortest_arc(from: Vec3, to: Vec3, reference: Vec3) -> Quat {
    shortest_arc_from_unit(unit(from), to, reference)
}
#[inline(always)]
fn shortest_arc_from_unit(from: Vec3, to: Vec3, reference: Vec3) -> Quat {
    let to = unit(to);
    let cosine = dot(from, to);
    if cosine < -1.0 + 1e-9 {
        return axis_rotation(projected(reference, from), std::f64::consts::PI);
    }
    let axis = cross(from, to);
    normalize([axis[0], axis[1], axis[2], 1.0 + cosine])
}
/// Initial shaft inclination is a common approach prior, not a surface-clearance
/// certificate. The bounded pitch family and full tool query own acceptance.
const APPROACH_INCLINE: f64 = 0.25;
const ROLL_REFINEMENTS: usize = 4;
// One bounded continuous yaw search; no yaw/roll graph dimension is added.
const YAW_REFINEMENTS: usize = 12;
const MAX_APPROACH_YAW: f64 = std::f64::consts::FRAC_PI_4;

/// All yaw witnesses and wrist refinements share these two endpoint directions.
#[derive(Clone, Copy)]
struct RollArc {
    angles: [f64; 2],
    directions: [[f64; 2]; 2],
}
impl RollArc {
    fn new(angles: [f64; 2]) -> Self {
        Self {
            angles,
            directions: angles.map(|angle| [angle.cos(), angle.sin()]),
        }
    }
    /// Maximize forearm agreement over the arc, including both ends: clamping
    /// the unrestricted atan2 result alone is wrong across the branch cut.
    #[inline(always)]
    fn best(&self, sine: f64, cosine: f64) -> f64 {
        use std::f64::consts::FRAC_PI_2;
        let [minimum, maximum] = self.angles;
        let score = |[x, y]: [f64; 2]| cosine * x + sine * y;
        let better = |a: (f64, f64), b: (f64, f64)| {
            a.1.total_cmp(&b.1)
                .then_with(|| b.0.abs().total_cmp(&a.0.abs()))
                .is_gt()
        };
        let low = (minimum, score(self.directions[0]));
        let high = (maximum, score(self.directions[1]));
        // The last tied witness wins in [interior, minimum, maximum] order.
        let endpoint = if better(low, high) { low } else { high };
        // Outside a containing half-plane the clamped angle repeats an end.
        // Leave signed zeros and near-axis directions to the full calculation.
        let reserve = 1e-10;
        if (minimum >= 0. && sine < -reserve)
            || (maximum <= 0. && sine > reserve)
            || (minimum >= -FRAC_PI_2 && maximum <= FRAC_PI_2 && cosine < -reserve)
        {
            return endpoint.0;
        }
        let interior = sine.atan2(cosine).clamp(minimum, maximum);
        if interior.to_bits() == minimum.to_bits() || interior.to_bits() == maximum.to_bits() {
            return endpoint.0;
        }
        // For a well-resolved interior maximum, either endpoint loses by
        // at least 1-cos(0.001), over 4e-7 of the projected magnitude.
        // Retain the full comparison for ties and near-degenerate directions.
        if interior - minimum > 0.001
            && maximum - interior > 0.001
            && sine.abs().max(cosine.abs()) > 1e-10
        {
            return interior;
        }
        if better(
            (interior, score([interior.cos(), interior.sin()])),
            endpoint,
        ) {
            interior
        } else {
            endpoint.0
        }
    }
}

fn incline(pitch: f64) -> (f64, f64) {
    let angle = APPROACH_INCLINE + pitch;
    (angle.sin(), angle.cos())
}

fn approach_rotation(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
) -> Quat {
    approach_rotation_with_incline(profile, limb, target, incline(pitch), reference)
}
fn approach_rotation_with_incline(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    (sine, cosine): (f64, f64),
    reference: &HandControlFrame,
) -> Quat {
    let delta = sub(target, profile.roots[limb]);
    let horizontal = if delta[0].hypot(delta[2]) < 1e-8 {
        [0., 0., 1.]
    } else {
        unit([delta[0], 0.0, delta[2]])
    };
    let shaft = add(mul(horizontal, cosine), [0., -sine, 0.]);
    let base = profile.contact_rotations[limb];
    let swing = shortest_arc(
        rotate(base, unit(profile.tip_offsets[limb])),
        shaft,
        reference.palm,
    );
    let palm = projected(rotate(swing, reference.palm), shaft);
    let desired_palm = if reference.palm_reference.is_some() {
        rotate(
            axis_rotation([0., 1., 0.], horizontal[0].atan2(horizontal[2])),
            reference.desired_palm,
        )
    } else {
        reference.desired_palm
    };
    let desired = projected(desired_palm, shaft);
    let roll = if reference.palm_roll_range.is_some() {
        dot(shaft, cross(palm, desired)).atan2(dot(palm, desired))
    } else {
        // Preserve the legacy profile path when no directional policy was supplied.
        (dot(shaft, cross(palm, desired)) / (dot(palm, desired).abs() + 0.2)).atan()
    };
    normalize(multiply(axis_rotation(shaft, roll), multiply(swing, base)))
}
impl HandSolution {
    #[inline(always)]
    pub(crate) fn wrist_cosine(&self, profile: &RigProfile, limb: usize) -> f64 {
        let Some(frame) = profile
            .hand_frames
            .as_ref()
            .and_then(|frames| frames.get(limb))
        else {
            return 1.;
        };
        let delta = multiply(self.rotation, inverse(profile.contact_rotations[limb]));
        dot(
            unit(sub(self.end, self.middle)),
            rotate(delta, frame.forearm),
        )
        .clamp(-1., 1.)
    }
}

pub fn wrist_deviation(profile: &RigProfile, limb: usize, hand: &HandSolution) -> f64 {
    hand.wrist_cosine(profile, limb).acos()
}

pub fn solve(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
) -> HandSolution {
    solve_with_swivel(profile, limb, target, pitch, reference, 0.0)
}

/// Keep the established anatomical elbow style before changing tool approach.
/// A rigid twist about wrist-to-tip can change the palm without moving any arm
/// joint or contact. Only when that exact family has no admissible witness do
/// we search a bounded shaft yaw, still using the same anatomical elbow pole.
/// Runtime replays the chosen full orientation; this static search never runs
/// between prepared controls.
pub fn solve_with_swivel(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    swivel: f64,
) -> HandSolution {
    solve_with_swivel_where(
        profile,
        limb,
        target,
        pitch,
        reference,
        swivel,
        &|_| (true, None),
        None,
    )
}

/// Select the same bounded candidates using the caller's physical constraint.
/// A kinematically valid arm-preserving hand must not hide another approach
/// when its actual shaft is obstructed by the equipment.
/// If acceptance already measured core penetration for the same hand, carry
/// that exact depth into ranking. Other predicates leave it lazy.
#[allow(clippy::too_many_arguments)]
pub(crate) fn solve_with_swivel_where(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    swivel: f64,
    assess: &dyn Fn(&HandSolution) -> (bool, Option<f64>),
    yaws: Option<&mut YawFrames>,
) -> HandSolution {
    if reference.palm_roll_range.is_none() {
        return solve_legacy(profile, limb, target, pitch, reference, swivel);
    }
    let accept = &|hand: &HandSolution| assess(hand).0;
    // The shaft approach precedes the elbow choice. Only the subsequent
    // forearm feedback depends on the swivel being tested.
    let initial = || approach_rotation(profile, limb, target, pitch, &legacy_reference(reference));
    let mut yaws = yaws;
    let rotation = match yaws.as_mut() {
        Some(cache) => *cache.legacy.get_or_insert_with(initial),
        None => initial(),
    };
    let old = legacy_from_rotation(profile, limb, target, rotation, reference, swivel);
    if let Some(hand) =
        twist_preserving_arm_where::<true>(profile, limb, target, reference, old, false, accept)
    {
        return hand;
    }
    if !old.reachable {
        if let Some(hand) =
            project_reach_cone(profile, limb, target, reference, swivel, old, accept)
        {
            return hand;
        }
    }
    let hand = solve_approach_yaw::<true>(
        profile, limb, target, pitch, reference, swivel, old, assess, yaws,
    );
    project_reach_cone(profile, limb, target, reference, swivel, hand, accept).unwrap_or(hand)
}

fn legacy_reference(reference: &HandControlFrame) -> HandControlFrame {
    let mut old_reference = reference.clone();
    old_reference.palm_roll_range = None;
    old_reference.palm_reference = None;
    if reference.palm_reference.is_some() {
        old_reference.desired_palm = unit([reference.desired_palm[0], -1., 0.]);
    }
    old_reference
}

/// First search the existing pitch/swivel family without changing its arm
/// joints. An infeasible rigid twist returns no witness; it never substitutes
/// a yaw/reach correction or an out-of-policy legacy hand.
#[cfg(test)]
pub fn solve_preserving_arm_with_swivel(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    swivel: f64,
) -> Option<HandSolution> {
    solve_preserving_arm_with_swivel_where(profile, limb, target, pitch, reference, swivel, &|_| {
        true
    })
}

pub(crate) fn solve_preserving_arm_with_swivel_where(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    swivel: f64,
    accept: &dyn Fn(&HandSolution) -> bool,
) -> Option<HandSolution> {
    if reference.palm_roll_range.is_none() {
        return Some(solve_legacy(
            profile, limb, target, pitch, reference, swivel,
        ))
        .filter(accept);
    }
    let old = solve_legacy(
        profile,
        limb,
        target,
        pitch,
        &legacy_reference(reference),
        swivel,
    );
    twist_preserving_arm_where::<true>(profile, limb, target, reference, old, true, accept)
}

/// Move only an overextended approach onto the reachable cone of the actual
/// wrist-to-tip offset. This is the shortest rigid orientation change that
/// satisfies the existing elbow extension bound, not another angular search.
/// The actual orientation, rather than its initial pitch prior, is replayed.
#[allow(clippy::too_many_arguments)]
fn project_reach_cone(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    reference: &HandControlFrame,
    swivel: f64,
    hand: HandSolution,
    accept: &dyn Fn(&HandSolution) -> bool,
) -> Option<HandSolution> {
    let offset = profile.offset(limb, hand.rotation);
    let toward = sub(target, profile.roots[limb]);
    let length = distance(offset, [0.; 3]);
    let reach = distance(toward, [0.; 3]);
    if length < 1e-10 || reach < 1e-10 {
        return None;
    }
    let [upper, lower] = profile.lengths[limb];
    let arm = (upper * upper + lower * lower
        - 2. * upper * lower * crate::posture::MAX_ELBOW_ANGLE.cos())
    .sqrt()
        - 1e-8;
    let cosine = (reach * reach + length * length - arm * arm) / (2. * reach * length);
    if !(-1. ..=1.).contains(&cosine) {
        return None;
    }
    let (from, to) = (unit(offset), unit(toward));
    let angle = dot(from, to).clamp(-1., 1.).acos() - cosine.acos();
    if angle <= 0. {
        return None;
    }
    let crossed = cross(from, to);
    let axis = if distance(crossed, [0.; 3]) < 1e-10 {
        projected(reference.palm, from)
    } else {
        unit(crossed)
    };
    let rotation = normalize(multiply(axis_rotation(axis, angle), hand.rotation));
    let corrected = solve_wrist(profile, limb, target, rotation, swivel);
    let corrected = if orientation_policy_valid(profile, limb, rotation)
        && crate::posture::anatomical(profile, limb, target, &corrected)
        && accept(&corrected)
    {
        corrected
    } else {
        twist_preserving_arm_where::<true>(
            profile, limb, target, reference, corrected, false, accept,
        )?
    };
    (corrected.reachable
        && distance(corrected.tip, target) < 1e-9
        && crate::posture::anatomical(profile, limb, target, &corrected)
        && orientation_policy_valid(profile, limb, corrected.rotation)
        && accept(&corrected))
    .then_some(corrected)
}

fn solve_legacy(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    swivel: f64,
) -> HandSolution {
    let rotation = approach_rotation(profile, limb, target, pitch, reference);
    legacy_from_rotation(profile, limb, target, rotation, reference, swivel)
}

fn legacy_from_rotation(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    mut rotation: Quat,
    reference: &HandControlFrame,
    swivel: f64,
) -> HandSolution {
    let wrist = WristContext::new(profile, limb, swivel);
    let shaft = rotate(rotation, unit(profile.tip_offsets[limb]));
    for _ in 0..ROLL_REFINEMENTS {
        let hand = wrist.solve(target, rotation);
        let actual = unit(sub(hand.end, hand.middle));
        let neutral = rotate(
            multiply(rotation, inverse(profile.contact_rotations[limb])),
            reference.forearm,
        );
        let a = projected(neutral, shaft);
        let b = projected(actual, shaft);
        let roll = dot(shaft, cross(a, b)).atan2(dot(a, b));
        let next = normalize(multiply(axis_rotation(shaft, roll), rotation));
        if next.map(f64::to_bits) == rotation.map(f64::to_bits) {
            return hand;
        }
        rotation = next;
    }
    wrist.solve(target, rotation)
}

/// Feasible rigid-twist intervals are intersections of three sinusoidal
/// half-planes: both palm bounds and the existing wrist swing limit. Finding
/// their roots is bounded and exact; it does not introduce an angular grid.
#[cfg(test)]
fn preserve_arm_with_twist(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    reference: &HandControlFrame,
    old: HandSolution,
) -> Option<HandSolution> {
    twist_preserving_arm(profile, limb, target, reference, old, false)
}

#[cfg(test)]
fn twist_preserving_arm(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    reference: &HandControlFrame,
    old: HandSolution,
    nearest: bool,
) -> Option<HandSolution> {
    twist_preserving_arm_where::<true>(profile, limb, target, reference, old, nearest, &|_| true)
}

fn twist_preserving_arm_where<const PRUNE: bool>(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    reference: &HandControlFrame,
    old: HandSolution,
    nearest: bool,
    accept: &dyn Fn(&HandSolution) -> bool,
) -> Option<HandSolution> {
    if !old.reachable {
        return None;
    }
    let anatomy = crate::posture::AnatomicalQuery::new(profile, limb, target);
    if PRUNE && !anatomy.arm_valid(&old) {
        return None;
    }
    let axis = unit(sub(old.tip, old.end));
    let delta = multiply(old.rotation, inverse(profile.contact_rotations[limb]));
    let palm = rotate(delta, reference.palm);
    let forward = rotate(delta, reference.forearm);
    let shaft = rotate(old.rotation, unit(profile.tip_offsets[limb]));
    let actual = unit(sub(old.end, old.middle));
    let [minimum, maximum] = reference.palm_roll_range?;
    if reference.palm_reference.is_some()
        && !natural_palm_interval(reference)
        && !open_palm_interval(reference)
    {
        return None;
    }
    let palm_bounds = if reference.palm_reference.is_some() {
        // Project the calibrated palm and shaft onto the two admissible half-spaces.
        // (shaft x palm).Y transports the inward half-plane with shaft heading.
        [
            (palm, [0., -1., 0.]),
            (
                cross(shaft, palm),
                [0., reference.desired_palm[0].signum(), 0.],
            ),
        ]
    } else {
        let tangent = cross(palm, shaft);
        [
            (
                sub(mul(tangent, minimum.cos()), mul(palm, minimum.sin())),
                reference.desired_palm,
            ),
            (
                sub(mul(palm, maximum.sin()), mul(tangent, maximum.cos())),
                reference.desired_palm,
            ),
        ]
    };
    let constraints = [
        (
            palm_bounds[0].0,
            palm_bounds[0].1,
            if open_palm_interval(reference) {
                -OPEN_PALM_MAX_Y
            } else {
                0.
            },
        ),
        (palm_bounds[1].0, palm_bounds[1].1, 0.),
        (forward, actual, crate::posture::MAX_WRIST_SWING.cos()),
    ];
    let coefficients = constraints.map(|(v, normal, threshold)| {
        let parallel = dot(v, axis);
        (
            dot(normal, sub(v, mul(axis, parallel))),
            dot(normal, cross(axis, v)),
            dot(normal, axis) * parallel - threshold,
        )
    });
    // Three fixed angles plus up to two roots per half-plane.
    const MAX_BOUNDARIES: usize = 3 + 2 * 3;
    let mut boundaries = [0.; MAX_BOUNDARIES];
    boundaries[0] = -std::f64::consts::PI;
    boundaries[2] = std::f64::consts::PI;
    let mut n = 3;
    for (a, b, c) in coefficients {
        // Both sine and cosine are bounded by one. A negative upper
        // bound rules out this entire twist family, including endpoints.
        if PRUNE && a.abs() + b.abs() + c < 0. {
            return None;
        }
        let radius = a.hypot(b);
        if radius > 1e-12 && c.abs() <= radius {
            let phase = b.atan2(a);
            let half = (-c / radius).acos();
            for angle in [phase - half, phase + half] {
                boundaries[n] = (angle + std::f64::consts::PI).rem_euclid(std::f64::consts::TAU)
                    - std::f64::consts::PI;
                n += 1;
            }
        }
    }
    let boundaries = &mut boundaries[..n];
    boundaries.sort_by(f64::total_cmp);
    let mut candidates = [0.; MAX_BOUNDARIES + 1 + 3 * (MAX_BOUNDARIES - 1)];
    candidates[..n].copy_from_slice(boundaries);
    // The exact wrist-agreement extremum can lie inside a feasible interval.
    // Retaining it avoids choosing a boundary wrist merely because it needs
    // the smallest hand rotation; all candidates keep the same arm joints.
    candidates[n] = coefficients[2].1.atan2(coefficients[2].0);
    n += 1;
    for pair in boundaries.windows(2) {
        let inset = ((pair[1] - pair[0]) * 0.25).min(1e-9);
        candidates[n..n + 3].copy_from_slice(&[
            pair[0] + inset,
            (pair[0] + pair[1]) * 0.5,
            pair[1] - inset,
        ]);
        n += 3;
    }
    let rejected = |angle: f64| {
        let (sin, cos) = (angle.sin(), angle.cos());
        coefficients
            .iter()
            .any(|&(a, b, c)| a * cos + b * sin + c < 0.)
    };
    // The half-plane test is independent of candidate order. Compact
    // in place before sorting, retaining the same tie order among survivors.
    if PRUNE {
        let mut kept = 0;
        for i in 0..n {
            if !rejected(candidates[i]) {
                candidates[kept] = candidates[i];
                kept += 1;
            }
        }
        n = kept;
    }
    let candidates = &mut candidates[..n];
    candidates.sort_by(|a, b| a.abs().total_cmp(&b.abs()).then_with(|| a.total_cmp(b)));
    let mut best: Option<(f64, f64, HandSolution)> = None;
    for &angle in candidates.iter() {
        if !PRUNE && rejected(angle) {
            continue;
        }
        let hand = HandSolution {
            rotation: normalize(multiply(axis_rotation(axis, angle), old.rotation)),
            ..old
        };
        if orientation_policy_valid(profile, limb, hand.rotation)
            && crate::posture::anatomical_violation_valid(anatomy.violation(&hand))
        {
            let cost = if nearest {
                angle.abs()
            } else {
                wrist_comfort(profile, limb, &hand)
                    + inward_grip_cost(profile, limb, hand.rotation)
                    + 0.01 * (1. - (angle * 0.5).cos().abs())
            };
            if best
                .as_ref()
                .is_none_or(|current| (cost, angle.abs()) < (current.0, current.1))
                && accept(&hand)
            {
                // The nearest search is already ordered by its exact objective.
                if nearest {
                    return Some(hand);
                }
                best = Some((cost, angle.abs(), hand));
            }
        }
    }
    best.map(|value| value.2)
}

fn wrist_comfort(profile: &RigProfile, limb: usize, hand: &HandSolution) -> f64 {
    0.06 * (wrist_deviation(profile, limb, hand) / crate::posture::MAX_WRIST_SWING).powi(4)
}

/// Natural matched grip prefers thumb-up/inward, with only the pronation needed
/// by reach and wrist comfort. Explicit palm policies keep their own intent.
pub fn inward_grip_cost(profile: &RigProfile, limb: usize, rotation: Quat) -> f64 {
    let Some(reference) = profile.hand_frames.as_ref().map(|frames| &frames[limb]) else {
        return 0.;
    };
    if open_palm_interval(reference) {
        let (roll, _) = palm_orientation(profile, limb, reference, rotation);
        let preferred = reference.desired_palm[0] * std::f64::consts::FRAC_PI_6;
        return 0.08 * ((roll - preferred) / std::f64::consts::FRAC_PI_2).powi(2);
    }
    if !natural_palm_interval(reference) {
        return 0.;
    }
    let (roll, _) = palm_orientation(profile, limb, reference, rotation);
    0.08 * (roll / std::f64::consts::FRAC_PI_2).powi(2)
}

fn style_cost(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    old: &HandSolution,
    hand: &HandSolution,
) -> f64 {
    let reach = profile.lengths[limb][0] + profile.lengths[limb][1];
    // Feasibility remains first. Among feasible approaches, retain the old
    // elbow/wrist locations instead of trading a raised arm for minimum wrist.
    let displacement = (distance(old.middle, hand.middle).powi(2)
        + distance(old.end, hand.end).powi(2))
        / reach.powi(2);
    let agreement = old
        .rotation
        .iter()
        .zip(hand.rotation)
        .map(|(a, b)| a * b)
        .sum::<f64>()
        .abs()
        .min(1.);
    displacement
            + 0.01 * (1. - agreement)
            // A pose selected exactly at the wrist limit loses feasibility
            // under tiny neighboring swivel changes. This is a smooth style
            // cost, not another gate or a relaxation of the physical limit.
            + wrist_comfort(profile, limb, hand)
            + inward_grip_cost(profile, limb, hand.rotation)
            + 0.01 * crate::posture::arm_comfort_cost(profile, limb, target, hand)
}

// Most diagnostic candidates already differ in reach/anatomy. Keep the exact
// lexicographic ordering while evaluating core/style only when those earlier
// fields tie; a discarded candidate cannot affect the winner or search domain.
#[derive(Clone)]
struct RankedHand {
    hand: HandSolution,
    prefix: (bool, bool, f64),
    core: std::cell::Cell<Option<f64>>,
    style: std::cell::Cell<Option<f64>>,
}
impl RankedHand {
    // Keep the hand and posture intermediates in the caller during the
    // repeated yaw/roll ranking loop, especially on the WASM path.
    #[inline(always)]
    fn new(
        query: &crate::posture::AnatomicalQuery<'_>,
        hand: HandSolution,
        assess: &dyn Fn(&HandSolution) -> (bool, Option<f64>),
    ) -> Self {
        let anatomy = query.violation(&hand);
        let (accepted, measured_core) =
            if hand.reachable && crate::posture::anatomical_violation_valid(anatomy) {
                assess(&hand)
            } else {
                (false, None)
            };
        Self {
            prefix: (!accepted, !hand.reachable, anatomy),
            hand,
            core: std::cell::Cell::new(measured_core),
            style: std::cell::Cell::new(None),
        }
    }
    fn core(&self, query: &crate::clearance::CoreQuery<'_>) -> f64 {
        self.core.get().unwrap_or_else(|| {
            let value = query.penetration(&self.hand);
            self.core.set(Some(value));
            value
        })
    }
    fn style(&self, profile: &RigProfile, limb: usize, target: Vec3, old: &HandSolution) -> f64 {
        self.style.get().unwrap_or_else(|| {
            let value = style_cost(profile, limb, target, old, &self.hand);
            self.style.set(Some(value));
            value
        })
    }
}
#[derive(Clone)]
struct RankedYaw {
    yaw: f64,
    hand: RankedHand,
}

fn rank_before(
    prefix: [(bool, bool, f64); 2],
    core: impl FnOnce() -> [f64; 2],
    style: impl FnOnce() -> [f64; 2],
) -> bool {
    use std::cmp::Ordering;
    match prefix[0].partial_cmp(&prefix[1]) {
        Some(Ordering::Less) => return true,
        Some(Ordering::Equal) => {}
        _ => return false,
    }
    let [a, b] = core();
    match a.partial_cmp(&b) {
        Some(Ordering::Less) => return true,
        Some(Ordering::Equal) => {}
        _ => return false,
    }
    let [a, b] = style();
    a < b
}

// The initial shaft, neutral forearm and wrist geometry for the base
// and both roll limits are independent of elbow swivel. Interior wrist
// refinements still use each actual elbow and forearm direction.
// One bounded table lives beside the current static query family.
#[derive(Default)]
pub(crate) struct YawFrames {
    // A single exact query may pass the winning yaw from a route worker.
    // The owner still builds and ranks the roll witnesses at this yaw.
    pub(crate) replay: Option<f64>,
    pub(crate) winner: Option<f64>,
    legacy: Option<Quat>,
    controls: Option<YawControls>,
    slots: Vec<u16>,
    frames: Vec<(u64, YawFrame)>,
}

#[derive(Clone, Copy)]
struct YawControls {
    rolls: RollArc,
    limits: [(f64, f64); 2],
    incline: (f64, f64),
}

struct YawFrame {
    shaft: Vec3,
    reference: Vec3,
    base: WristFrame,
    limits: [WristFrame; 2],
}
impl YawFrames {
    pub(crate) fn clear(&mut self) {
        self.legacy = None;
        self.controls = None;
        self.frames.clear();
    }
    fn get_or_insert(&mut self, yaw: f64, frame: impl FnOnce() -> YawFrame) -> &YawFrame {
        // A slot is only a hint. Recheck exact angle bits even after a
        // collision or a family reset. Neither changes the search order.
        let key = yaw.to_bits();
        // Multiplicative hashing disperses the mantissa into the high bits.
        const SLOT_BITS: u32 = 10;
        let slot = (key.wrapping_mul(0x9e37_79b9_7f4a_7c15) >> (64 - SLOT_BITS)) as usize;
        if self.slots.is_empty() {
            self.slots.resize(1 << SLOT_BITS, 0);
        }
        let index = self.slots[slot] as usize;
        if self.frames.get(index).is_some_and(|entry| entry.0 == key) {
            return &self.frames[index].1;
        }
        if self.frames.len() == 256 {
            self.clear();
        }
        self.slots[slot] = self.frames.len() as u16;
        self.frames.push((key, frame()));
        &self.frames.last().expect("just inserted yaw").1
    }
}

// Carry the same static contact query and its physical acceptance predicate.
#[allow(clippy::too_many_arguments)]
fn solve_approach_yaw<const PRUNE: bool>(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    swivel: f64,
    old: HandSolution,
    accept: &dyn Fn(&HandSolution) -> (bool, Option<f64>),
    mut yaws: Option<&mut YawFrames>,
) -> HandSolution {
    let [minimum, maximum] = reference.palm_roll_range.unwrap();
    // The pitch and roll bounds stay fixed for the entire swivel family.
    let setup = || YawControls {
        rolls: RollArc::new([minimum, maximum]),
        limits: [minimum, maximum].map(|angle| (angle * 0.5).sin_cos()),
        incline: incline(pitch),
    };
    let YawControls {
        rolls,
        limits,
        incline,
    } = match yaws.as_mut() {
        Some(cache) => *cache.controls.get_or_insert_with(setup),
        None => setup(),
    };
    let wrist = WristContext::new(profile, limb, swivel);
    let core = crate::clearance::CoreQuery::new(profile, limb);
    let query = crate::posture::AnatomicalQuery::new(profile, limb, target);
    let better_hand = |a: &RankedHand, b: &RankedHand, yaw: Option<[f64; 2]>| {
        rank_before(
            [a.prefix, b.prefix],
            || [a.core(&core), b.core(&core)],
            || {
                let mut x = a.style(profile, limb, target, &old);
                let mut y = b.style(profile, limb, target, &old);
                if let Some([a, b]) = yaw {
                    x += 0.001 * a.powi(2);
                    y += 0.001 * b.powi(2);
                }
                [x, y]
            },
        )
    };
    let frame = |yaw: f64| {
        let heading = add(
            profile.roots[limb],
            rotate(
                axis_rotation([0., 1., 0.], yaw),
                sub(target, profile.roots[limb]),
            ),
        );
        let base = approach_rotation_with_incline(profile, limb, heading, incline, reference);
        let shaft = rotate(base, unit(profile.tip_offsets[limb]));
        let neutral = rotate(
            multiply(base, inverse(profile.contact_rotations[limb])),
            reference.forearm,
        );
        let a = sub(neutral, mul(shaft, dot(neutral, shaft)));
        YawFrame {
            shaft,
            reference: a,
            base: wrist.frame(target, base),
            limits: limits.map(|(s, c)| {
                let rotation = normalize(multiply(
                    [shaft[0] * s, shaft[1] * s, shaft[2] * s, c],
                    base,
                ));
                wrist.frame(target, rotation)
            }),
        }
    };
    let replay = yaws.as_mut().and_then(|cache| cache.replay.take());
    let mut evaluate = |yaw: f64| {
        let uncached;
        let data = if let Some(cache) = yaws.as_mut() {
            cache.get_or_insert(yaw, || frame(yaw))
        } else {
            uncached = frame(yaw);
            &uncached
        };
        let shaft = data.shaft;
        let a = data.reference;
        let mut solved = data.base.solve(wrist.swivel);
        let mut last_endpoint = None;
        for _ in 0..ROLL_REFINEMENTS {
            let actual = unit(sub(solved.end, solved.middle));
            let b = sub(actual, mul(shaft, dot(actual, shaft)));
            let roll = rolls.best(dot(shaft, cross(a, b)), dot(a, b));
            let index = if roll.to_bits() == minimum.to_bits() {
                Some(0)
            } else if roll.to_bits() == maximum.to_bits() {
                Some(1)
            } else {
                None
            };
            // A second visit to the same fixed roll limit repeats the
            // complete frame, including the elbow selected by this swivel.
            if PRUNE && index.is_some() && index == last_endpoint {
                break;
            }
            last_endpoint = index;
            let endpoint = index.map(|i| &data.limits[i]);
            let next = endpoint.map_or_else(
                || normalize(multiply(axis_rotation(shaft, roll), data.base.rotation)),
                |limit| limit.rotation,
            );
            // An exact fixed point repeats the same wrist and projection.
            if PRUNE && next.map(f64::to_bits) == solved.rotation.map(f64::to_bits) {
                break;
            }
            solved = endpoint.map_or_else(
                || wrist.solve(target, next),
                |limit| limit.solve(wrist.swivel),
            );
        }
        // The first two rank fields put every reachable hand (even if
        // rejected by another gate) ahead of every unreachable one. When all
        // witnesses are unreachable retain their full diagnostic ranking.
        let reachable_only = PRUNE && (solved.reachable || data.limits.iter().any(|l| l.reachable));
        let mut hand =
            (!reachable_only || solved.reachable).then(|| RankedHand::new(&query, solved, accept));
        for limit in &data.limits {
            if reachable_only && !limit.reachable {
                continue;
            }
            // The refined witness was ranked first. A repeated endpoint
            // cannot replace it or a strictly better endpoint.
            if PRUNE && limit.rotation.map(f64::to_bits) == solved.rotation.map(f64::to_bits) {
                continue;
            }
            let alternative = RankedHand::new(&query, limit.solve(wrist.swivel), accept);
            if hand
                .as_ref()
                .is_none_or(|best| better_hand(&alternative, best, None))
            {
                hand = Some(alternative);
            }
        }
        RankedYaw {
            yaw,
            hand: hand.expect("at least one roll candidate"),
        }
    };
    if let Some(yaw) = replay {
        return evaluate(yaw).hand.hand;
    }
    let better = |a: &RankedYaw, b: &RankedYaw| better_hand(&a.hand, &b.hand, Some([a.yaw, b.yaw]));
    let mut best = evaluate(0.);
    let (mut lo, mut hi) = (-MAX_APPROACH_YAW, MAX_APPROACH_YAW);
    for yaw in [lo, hi] {
        let candidate = evaluate(yaw);
        if better(&candidate, &best) {
            best = candidate;
        }
    }
    let ratio = (5_f64.sqrt() - 1.) * 0.5;
    let (mut left, mut right) = (
        evaluate(hi - ratio * (hi - lo)),
        evaluate(lo + ratio * (hi - lo)),
    );
    for candidate in [&left, &right] {
        if better(candidate, &best) {
            best = candidate.clone();
        }
    }
    // Each refinement retains one exact witness from the preceding pair.
    // Only the new witness can beat the running minimum. Ranking the
    // retained winner against itself also forces the lazy core/style costs.
    for _ in 0..YAW_REFINEMENTS {
        let candidate = if better(&left, &right) {
            hi = right.yaw;
            right = left;
            left = evaluate(hi - ratio * (hi - lo));
            &left
        } else {
            lo = left.yaw;
            left = right;
            right = evaluate(lo + ratio * (hi - lo));
            &right
        };
        if better(candidate, &best) {
            best = candidate.clone();
        }
    }
    if let Some(cache) = yaws {
        cache.winner = Some(best.yaw);
    }
    best.hand.hand
}

// Allow a half-open palm while keeping the thumb side above the shaft.
const OPEN_PALM_MAX_Y: f64 = 0.866_025_403_784_438_6; // sin(60 degrees)
pub(super) fn open_palm_interval(reference: &HandControlFrame) -> bool {
    reference.palm_reference.is_some()
        && reference.palm_roll_range
            == Some([-std::f64::consts::FRAC_PI_2, std::f64::consts::FRAC_PI_2])
        && reference.desired_palm[0].abs() == 1.
        && reference.desired_palm[1] == 0.
        && reference.desired_palm[2] == 0.
}
/// With the thumb above the shaft the diagonal grip projects mostly into
/// the vertical plane. Bring the shaft heading toward the forearm heading
/// and recover the actual wrist from the unchanged socket and contact.
#[cfg(test)]
pub(super) fn inward_forearm(
    profile: &RigProfile,
    limb: usize,
    hand: HandSolution,
    weight: f64,
    normal: Vec3,
) -> HandSolution {
    routed_grip(
        profile,
        limb,
        hand,
        weight,
        normal,
        GripApproach::Free,
        None,
    )
}

/// The two wrist-flex solutions exchange which is nearer at the ±π wrap.
/// The unmodified elbow is already between them there. Ease the added
/// swivel to zero while both roots still straddle that bend plane.
fn grip_swivel(phase: f64, half: f64, projection: f64, low: f64, high: f64) -> f64 {
    use std::f64::consts::PI;
    let wrap = |r: f64| r.sin().atan2(r.cos());
    let nearest = [wrap(phase - half), wrap(phase + half)]
        .into_iter()
        .min_by(|a, b| a.abs().total_cmp(&b.abs()))
        .unwrap()
        .clamp(low, high);
    let distance = PI - phase.abs();
    // A small projected lever makes atan2 turn quickly even for a slow
    // wrist. Widen the transition continuously as the lever vanishes.
    let u = ((0.12 - projection) / 0.08).clamp(0., 1.);
    let radius = (PI - half).min(0.12 + (0.85 - 0.12) * u * u * (3. - 2. * u));
    if distance < radius {
        let t = distance / radius;
        nearest * (t * t * (3. - 2. * t))
    } else {
        nearest
    }
}

// The two solutions coalesce at the far tangent. Clamping the cosine
// directly gives the added elbow rotation an infinite slope as the
// solutions separate. Blend into the feasible cone with a quadratic
// positive part. Only the optional swivel changes, never the wrist or tip.
fn grip_half_angle(cosine: f64) -> f64 {
    softened_half_angle(cosine, 0.20)
}

fn softened_half_angle(cosine: f64, width: f64) -> f64 {
    let delta = 1. + cosine;
    if delta <= -width {
        std::f64::consts::PI
    } else if delta < width {
        ((delta + width).powi(2) / (4. * width) - 1.).acos()
    } else {
        cosine.min(1.).acos()
    }
}

#[test]
fn grip_tangent_has_bounded_slope_through_saturation() {
    let mut last = grip_half_angle(-1.25);
    assert_eq!(last, std::f64::consts::PI);
    for i in 1..=500 {
        let cosine = -1.25 + i as f64 * 0.001;
        let angle = grip_half_angle(cosine);
        assert!(angle <= last && last - angle < 0.003);
        last = angle;
    }
    for ratio in [-0.75_f64, 0., 0.9, 1.] {
        assert_eq!(grip_half_angle(ratio), ratio.acos());
    }
}

// Positive reach means that the tip has crossed inward of this shoulder.
// Carry the pivot outward until the stick clears the shoulder. On a deep
// crossing the elbow can stay at the socket while the palm rolls back and
// forth through -0.5. Fade the swivel there as well as on an open elbow.
fn crossing_weights(reach: f64, palm_y: f64, outward: f64, release: Option<f64>) -> (f64, f64) {
    use crate::motion::smooth;
    let original = f64::from(palm_y < -0.5 && reach > 0.);
    let Some(release) = release else {
        return (original, 0.);
    };
    let room = smooth((outward - 0.04) / 0.04);
    let carry = smooth(1. + reach / 0.35) * smooth((-0.30 - palm_y) / 0.20);
    // Even a short snare-to-tom reach can fold the arm into the socket.
    // Fade in the finer swivel search before reaching across the chest.
    // Short reaches at the socket retain the original clearance search.
    let across = smooth((reach - 0.12) / 0.12);
    let blend = room.max(across);
    (original + (carry - original) * blend, release.max(blend))
}

#[derive(Clone, Copy)]
pub(crate) struct GripRecovery {
    pub release: f64,
    pub settle: f64,
}

// On this circle, projected forearm length along the grip direction
// equals axial - lever * cos(angle - phase). The closest neutral wrist
// is opposite phase. Project onto its legal arc before the independent
// elbow swivel is applied. Keep the original search radius at the ends.
fn wrist_arc_offset(
    offset: f64,
    bound: f64,
    phase_delta: f64,
    axial: f64,
    lever: f64,
    lower: f64,
) -> f64 {
    use std::f64::consts::{PI, TAU};
    if lever <= 1e-12 {
        return offset;
    }
    let required = lower * (crate::posture::MAX_WRIST_SWING - 0.005).cos() - axial;
    if -lever * (offset - phase_delta).cos() >= required {
        return offset;
    }
    let center = (phase_delta + PI).rem_euclid(TAU);
    let center = if center > PI { center - TAU } else { center };
    let radius = (required / lever).clamp(-1., 1.).acos();
    offset
        .clamp(center - radius, center + radius)
        .clamp(-bound, bound)
}

// Blend over one third of shoulder width and the upper half of the arm.
fn outside_pivot(outward: f64, height: f64, width: f64, upper: f64) -> f64 {
    if width < 1e-10 || upper < 1e-10 {
        return 0.;
    }
    crate::motion::smooth(3. * outward / width) * crate::motion::smooth(1. + 2. * height / upper)
}

pub(crate) fn routed_grip(
    profile: &RigProfile,
    limb: usize,
    hand: HandSolution,
    weight: f64,
    normal: Vec3,
    approach: GripApproach,
    recovery: Option<GripRecovery>,
) -> HandSolution {
    let Some(reference) = profile.hand_frames.as_ref().and_then(|f| f.get(limb)) else {
        return hand;
    };
    if weight <= 0. || !open_palm_interval(reference) {
        return hand;
    }
    let shaft = unit(rotate(hand.rotation, profile.tip_offsets[limb]));
    let reach = sub(hand.end, hand.middle);
    if reach[0].hypot(reach[2]) < 1e-6 || shaft[0].hypot(shaft[2]) < 1e-6 {
        return hand;
    }
    let root = profile.roots[limb];
    let side = if limb == 0 { -1. } else { 1. };
    let shoulders = sub(profile.roots[1], profile.roots[0]);
    let shoulder_width = distance(shoulders, [0.; 3]);
    let across = unit_with_norm(shoulders, shoulder_width);
    let reach_across =
        -side * dot(sub(hand.tip, root), across) / profile.lengths[limb].iter().sum::<f64>();
    let crossing = reach_across.clamp(0., 1.);
    // Preserve attack slope in the tangent plane of the actual struck surface.
    let tangent = projected(shaft, normal);
    let toward = projected(reach, normal);
    let yaw = dot(normal, cross(tangent, toward)).atan2(dot(tangent, toward));
    let direction = match approach {
        GripApproach::Free => Some([0.; 2]),
        GripApproach::Constrained(direction) => direction,
    };
    // A heading chosen for a cross-body stroke can sweep the wrist into
    // adjacent hardware on the high, outside return. Keep pronation, but
    // ease the shaft swing into a roll about the actual wrist-to-tip line.
    let pivot = match approach {
        GripApproach::Constrained(Some(_)) => {
            let outward = side * dot(sub(hand.tip, root), across);
            outside_pivot(
                outward,
                hand.tip[1] - root[1],
                shoulder_width,
                profile.lengths[limb][0],
            )
        }
        _ => 0.,
    };
    let (aim, swing) = if let Some(offset) = direction.filter(|_| pivot < 1.) {
        let steer = weight * (1. - pivot);
        let aim = rotate(axis_rotation(normal, steer * (yaw + offset[0])), shaft);
        let cross_axis = unit([aim[2], 0., -aim[0]]);
        let aim = rotate(
            axis_rotation(cross_axis, steer * (offset[1] - 2_f64.to_radians())),
            aim,
        );
        let swing = shortest_arc(shaft, aim, [0., 1., 0.]);
        // Off-axis grips have distinct shaft and wrist axes. Transfer the
        // axis in the swung frame as well, avoiding a jump at full pivot.
        let axis = if pivot > 0. {
            let lever = rotate(swing, unit(sub(hand.tip, hand.end)));
            unit(add(mul(aim, 1. - pivot), mul(lever, pivot)))
        } else {
            aim
        };
        (axis, swing)
    } else {
        // Roll around the actual wrist-to-tip lever when the hand has
        // insufficient reach to swing its shaft heading across the body.
        (unit(sub(hand.tip, hand.end)), [0., 0., 0., 1.])
    };
    let heading = unit([aim[0], 0., aim[2]]);
    let palm = rotate(
        multiply(
            multiply(swing, hand.rotation),
            inverse(profile.contact_rotations[limb]),
        ),
        reference.palm,
    );
    let inward = reference.desired_palm[0];
    let desired = [inward * heading[2], -0.12 * crossing, -inward * heading[0]];
    let from = projected(palm, aim);
    let to = projected(desired, aim);
    let roll = dot(aim, cross(from, to)).atan2(dot(from, to));
    let turn = multiply(axis_rotation(aim, roll * weight), swing);
    let rotation = normalize(multiply(turn, hand.rotation));
    let wrist = add(hand.tip, rotate(turn, sub(hand.end, hand.tip)));
    let (middle, end) =
        crate::motion::two_bone_lengths(root, wrist, sub(hand.middle, root), profile.lengths[limb]);
    if distance(wrist, end) > 1e-7 {
        return hand;
    }
    let axis = unit(sub(end, root));
    let center = add(root, mul(axis, dot(sub(middle, root), axis)));
    let radial = sub(middle, center);
    let direction = rotate(
        multiply(rotation, inverse(profile.contact_rotations[limb])),
        reference.forearm,
    );
    let a = dot(radial, direction);
    let b = dot(cross(axis, radial), direction);
    // Transport the stroke around its new neutral wrist bend. The
    // calibrated grip diagonal supplies a modest neutral cross-body bend.
    let diagonal = dot(direction, aim).clamp(-1., 1.).acos();
    let flex = (wrist_deviation(profile, limb, &hand) + weight * crossing * diagonal * 0.2)
        .min(crate::posture::MAX_WRIST_SWING);
    let required = dot(sub(end, center), direction) - profile.lengths[limb][1] * flex.cos();
    let phase = b.atan2(a);
    let lever = a.hypot(b);
    let cosine = required / lever.max(1e-12);
    let release = recovery.map(|r| r.release);
    let half = match approach {
        GripApproach::Free => grip_half_angle(cosine),
        // A moving wrist can cross this tangent on any stroke. Keep the
        // exact cone for planning, then soften the final elbow throughout.
        GripApproach::Constrained(_) if release.is_some() => softened_half_angle(cosine, 1. / 64.),
        GripApproach::Constrained(_) => cosine.clamp(-1., 1.).acos(),
    };
    // Across the torso, let the elbow carry part of the pronation. Limit
    // variation about that plane so wrist rebound does not pump the elbow.
    let neutral_plane = (roll * crossing).clamp(-diagonal.min(0.5), diagonal.min(0.5));
    let freedom = 0.5 - 0.25 * crossing;
    let swivel = grip_swivel(
        phase,
        half,
        lever / profile.lengths[limb][1],
        weight * (neutral_plane - freedom).max(-0.5),
        weight * (neutral_plane + freedom).min(0.5),
    );
    let pose = |angle| HandSolution {
        middle: add(center, rotate(axis_rotation(axis, angle), radial)),
        end,
        rotation,
        ..hand
    };
    let mut best = pose(swivel);
    // A palm-down base often starts inside the torso envelope. The nearest
    // wrist-flex solution then puts the crossing elbow on the wrong side of
    // that envelope. Search the same elbow circle before rejecting grip roll.
    let base_palm = rotate(
        multiply(hand.rotation, inverse(profile.contact_rotations[limb])),
        reference.palm,
    );
    let outward = side * dot(sub(best.middle, root), across) / profile.lengths[limb][0];
    let (carry, refine) = crossing_weights(reach_across, base_palm[1], outward, release);
    if carry > 0. {
        // A full crossing correction needs the full angular refinement,
        // even at the socket. Keep the original coarse search in planning.
        let refine = if recovery.is_some() {
            refine.max(carry)
        } else {
            refine
        };
        let anatomy = crate::posture::AnatomicalQuery::new(profile, limb, hand.tip);
        let torso = crate::clearance::CoreQuery::new(profile, limb);
        let cost = |offset: f64, best_cost: f64| {
            // The search accepts only strict improvements. Skip distance
            // queries when the remaining nonnegative terms cannot help.
            let twist = 0.0005 * offset * offset;
            if twist >= best_cost {
                return best_cost;
            }
            let h = pose(swivel + offset);
            let lift = (h.middle[1] - hand.middle[1]).max(0.);
            let violation = anatomy.violation(&h);
            if 100. * violation + lift * lift + twist >= best_cost {
                return best_cost;
            }
            let core = torso.penetration(&h);
            if 100. * (core * core + violation) + lift * lift + twist >= best_cost {
                return best_cost;
            }
            let outer = crate::clearance::hand_clearance_to_limit(profile, limb, &h, 0.);
            100. * (core * core + outer * outer + violation) + lift * lift + twist
        };
        let (coarse, refined) = elbow_offset(weight, refine, cost);
        let mut offset = carry * refined;
        if let Some(r) = recovery {
            let angle = swivel + r.settle;
            // At roll onset the available arc can be entirely behind the
            // shoulder limit. Its two ends then trade places as the cheapest
            // infeasible pose. Let the elbow pass through neutral at that tie.
            let valid = |x| anatomy.arm_valid(&pose(angle + x));
            if weight < 0.10 && offset.abs() > 0.6 * weight && !valid(offset) && !valid(-offset) {
                let candidate =
                    offset * onset_gain(weight, offset, |x| cost(x + r.settle, f64::INFINITY));
                let elbow = pose(angle + candidate);
                if torso.penetration(&elbow) == 0.
                    && crate::clearance::hand_clearance_to_limit(profile, limb, &elbow, 0.) >= 0.
                {
                    offset = candidate;
                }
            }
            offset = wrist_arc_offset(
                offset,
                0.8 * weight * carry,
                phase - angle,
                dot(sub(end, center), direction),
                lever,
                profile.lengths[limb][1],
            );
            // The wrist arc can meet an arm elevation or rearward limit.
            // Approach it from the original feasible swivel on this side.
            let anchor = if base_palm[1] < -0.5 && crossing > 0. {
                coarse
            } else {
                0.
            };
            if !valid(offset) && valid(anchor) {
                let mut bad = offset;
                offset = anchor;
                for _ in 0..6 {
                    let mid = 0.5 * (offset + bad);
                    if valid(mid) {
                        offset = mid;
                    } else {
                        bad = mid;
                    }
                }
            }
        }
        if offset != 0. {
            best = pose(swivel + offset);
        }
    }
    best
}

// Compare full, unpruned scores. Keep decisive corrections and avoid
// interpolating across a more costly obstacle in the middle of the arc.
fn onset_gain(weight: f64, offset: f64, cost: impl Fn(f64) -> f64) -> f64 {
    use crate::motion::smooth;
    let best = cost(offset);
    if !best.is_finite() || best <= 0. {
        return 1.;
    }
    let contrast = (cost(-offset) / best - 1.).abs();
    let penalty = cost(0.) / best - 1.;
    let onset = smooth((0.10 - weight) / 0.05) * smooth((offset.abs() / weight - 0.6) / 0.2);
    1. - onset * (1. - smooth(contrast / 0.4)) * (1. - smooth((penalty - 0.05) / 0.20))
}

// At a palm-down crossover a single 0.08 radian bin can move the elbow
// more than a centimetre. Subdivide around the winning bin, retaining the
// same costs and search limits and changing only the elbow DOF.
fn elbow_offset(weight: f64, refine: f64, cost: impl Fn(f64, f64) -> f64) -> (f64, f64) {
    let mut best = 0.;
    let mut score = cost(best, f64::INFINITY);
    // Every term is nonnegative. A zero at rest already wins every tie.
    if score == 0. {
        return (best, best);
    }
    for step in -10..=10 {
        if step == 0 {
            continue;
        }
        let offset = f64::from(step) * 0.08 * weight;
        let trial = cost(offset, score);
        if trial < score {
            best = offset;
            score = trial;
        }
    }
    if refine == 0. || score == 0. {
        return (best, best);
    }
    let coarse = best;
    let mut stride = weight * 0.04;
    for _ in 0..9 {
        for offset in [best - stride, best + stride] {
            if offset.abs() > 0.8 * weight {
                continue;
            }
            let trial = cost(offset, score);
            if trial < score {
                best = offset;
                score = trial;
            }
        }
        stride *= 0.5;
    }
    (coarse, coarse + (best - coarse) * refine)
}

#[test]
fn opposed_roll_candidates_release_through_neutral_only_for_a_shallow_tie() {
    let gain = |slope: f64, penalty: f64, weight: f64| {
        let edge = 0.8 * weight;
        let offset = if slope < 0. { edge } else { -edge };
        onset_gain(weight, offset, |x| {
            let u = x / edge;
            1. + slope * u + penalty * (1. - u * u)
        })
    };
    for sign in [-1., 1.] {
        assert!(gain(sign * 1e-6, 0.02, 0.025) < 1e-8);
        assert_eq!(gain(sign * 0.25, 0.02, 0.025), 1.);
    }
    assert_eq!(gain(0., 0.3, 0.025), 1.);
    assert_eq!(gain(0., 0.02, 0.1), 1.);
}

#[test]
fn constrained_replay_crosses_the_tangent_without_a_jump() {
    let width = 1. / 64.;
    let mut last = std::f64::consts::PI;
    for i in -160..=160 {
        let c = -1. + i as f64 * 0.0001;
        let angle = softened_half_angle(c, width);
        assert!(angle <= last && last - angle < 0.0006);
        if (c + 1.).abs() >= width {
            assert_eq!(angle, c.clamp(-1., 1.).acos());
        }
        last = angle;
    }
}

#[test]
fn wrist_arc_preserves_valid_offsets_and_limits_settled_crossings() {
    use std::f64::consts::{PI, TAU};
    let limit = crate::posture::MAX_WRIST_SWING - 0.005;
    // Make the legal half-width 0.2 rad around the neutral elbow.
    let axial = 0.25 * limit.cos() - 0.08 * 0.2_f64.cos();
    for sign in [-1., 1.] {
        for turn in [-TAU, 0., TAU] {
            let phase = PI + sign * 0.3 + turn;
            let project = |x, bound| wrist_arc_offset(x, bound, phase, axial, 0.08, 0.25);
            assert_eq!(project(sign * 0.25, 0.5), sign * 0.25);
            assert!((project(0., 0.5) - sign * 0.1).abs() < 1e-12);
            assert_eq!(project(0., 0.05), sign * 0.05);
        }
    }
    assert_eq!(wrist_arc_offset(0.1, 0.2, 1., axial, 0., 0.25), 0.1);
}

#[test]
fn crossing_releases_continuously_at_the_shoulder_and_palm_thresholds() {
    let swing = |x, y| {
        let (carry, refine) = crossing_weights(x, y, 0.3, Some(0.));
        carry * elbow_offset(1., refine, |v, _| (v + 0.24).powi(2)).1
    };
    assert!((swing(0., -0.8) + 0.24).abs() < 1e-10);
    assert_eq!(swing(-0.35, -0.8), 0.);
    assert_eq!(swing(0.1, -0.30), 0.);
    for x in [0., -0.35] {
        assert!((swing(x - 1e-6, -0.9) - swing(x + 1e-6, -0.9)).abs() < 1e-9);
    }
    for y in [-0.5, -0.3] {
        assert!((swing(0.2, y - 1e-6) - swing(0.2, y + 1e-6)).abs() < 1e-9);
    }
}

#[test]
fn short_and_deep_crossings_refine_at_the_socket_without_losing_clearance() {
    for distance in [-0.02, 0., 0.04] {
        assert_eq!(crossing_weights(0.8, -0.8, distance, None), (1., 0.));
        assert_eq!(crossing_weights(0.8, -0.8, distance, Some(0.)), (1., 1.));
        assert_eq!(crossing_weights(0.24, -0.8, distance, Some(0.)), (1., 1.));
        assert_eq!(crossing_weights(0.12, -0.8, distance, Some(0.)), (1., 0.));
        assert!((crossing_weights(0.18, -0.8, distance, Some(0.)).1 - 0.5).abs() < 1e-12);
    }
    for reach in [0.27, 0.8] {
        let (_, refine) = crossing_weights(reach, -0.8, 0., Some(0.));
        let choose = |target: f64| elbow_offset(1., refine, |a, _| (a - target).powi(2)).1;
        assert!((choose(0.03999) - choose(0.04001)).abs() < 0.003);
    }
}

#[test]
fn deep_crossing_at_the_socket_eases_through_palm_down_after_routing() {
    // A palm turn can otherwise add a whole swivel step while the elbow
    // is too close to the shoulder plane for the lateral fade to activate.
    for outward in [-0.02, 0.01, 0.04, 0.12] {
        let weight = |y| crossing_weights(0.8, y, outward, Some(0.)).0;
        assert_eq!(weight(-0.51), 1.);
        assert!((weight(-0.40) - 0.5).abs() < 1e-12);
        assert_eq!(weight(-0.30), 0.);
        for y in [-0.50, -0.30] {
            assert!((weight(y + 1e-6) - weight(y - 1e-6)).abs() < 1e-9);
        }
        // The original binary clearance search still owns grip planning.
        assert_eq!(crossing_weights(0.8, -0.49, outward, None), (0., 0.));
        assert_eq!(crossing_weights(0.8, -0.51, outward, None), (1., 0.));
    }
    for reach in [0.12, 0.24] {
        let carry = |d| crossing_weights(d, -0.4, 0.01, Some(0.)).0;
        assert!((carry(reach - 1e-6) - carry(reach + 1e-6)).abs() < 1e-9);
    }
}

#[test]
fn crossing_preserves_shoulder_clearance_and_the_original_grip_search() {
    for reach in [-0.1, 0.1] {
        let coarse = (f64::from(reach > 0.), 0.);
        assert_eq!(crossing_weights(reach, -0.9, 0.5, None), coarse);
        assert_eq!(crossing_weights(reach, -0.9, 0.04, Some(0.)), coarse);
        assert_eq!(crossing_weights(reach, -0.9, 0.04, Some(1.)).1, 1.);
    }
    assert_eq!(
        elbow_offset(1., 1., |x, _| {
            assert_eq!(x, 0.);
            0.
        }),
        (0., 0.)
    );
}

#[test]
fn release_refines_both_sides_of_a_clearance_bin_within_the_original_range() {
    for weight in [0.35, 1.] {
        for sign in [-1., 1.] {
            let select = |target: f64, release| {
                elbow_offset(weight, release, |x, _| (x - sign * target * weight).powi(2)).1
            };
            let coarse = select(0.5999, 0.);
            assert!((select(0.6001, 0.) - coarse).abs() > 0.079 * weight);
            let refined = select(0.5999, 1.);
            assert!((select(0.6001, 1.) - refined).abs() < 0.003 * weight);
            assert_eq!(select(0.5999, 0.5), coarse + (refined - coarse) * 0.5);
            assert_eq!(select(1., 1.), sign * 0.8 * weight);
        }
    }
}

/// Swivel around the fixed shoulder–wrist line. The wrist and tool retain
/// their complete routed transforms, including attack and rebound.
impl HandSolution {
    pub(crate) fn swivel_elbow(mut self, root: Vec3, angle: f64) -> Self {
        if angle != 0. {
            let axis = unit(sub(self.end, root));
            self.middle = add(
                root,
                rotate(axis_rotation(axis, angle), sub(self.middle, root)),
            );
        }
        self
    }

    pub(crate) fn crossover_settle_angle(
        &self,
        profile: &RigProfile,
        limb: usize,
        routed_height: f64,
        roll_weight: f64,
    ) -> f64 {
        let root = profile.roots[limb];
        let axis = unit(sub(self.end, root));
        let offset = sub(self.middle, root);
        let radial = sub(offset, mul(axis, dot(offset, axis)));
        let tangent_y = cross(axis, radial)[1];
        let amplitude = radial[1].hypot(tangent_y);
        let across = unit(sub(profile.roots[1 - limb], root));
        let crossing = dot(sub(self.tip, root), across) / profile.lengths[limb].iter().sum::<f64>();
        let upper = profile.lengths[limb][0];
        // A soft ceiling on extra lift leaves the original reach to high drums
        // intact. Ease into the limit and into the cross-body stroke.
        let ceiling = routed_height.max(root[1] - upper * 42_f64.to_radians().cos());
        let blend = 0.015 * upper;
        let excess = self.middle[1] - (ceiling - blend);
        if excess <= 0. || crossing <= 0. || self.middle[1] <= routed_height || amplitude < 1e-9 {
            return 0.;
        }
        let drop = (excess * excess / (blend + excess)).min(self.middle[1] - routed_height)
            * (4. * crossing).min(1.)
            * roll_weight;
        let phase = tangent_y.atan2(radial[1]);
        let half = ((radial[1] - drop) / amplitude).clamp(-1., 1.).acos();
        let wrap = |r: f64| r.sin().atan2(r.cos());
        let a = wrap(phase - half);
        let b = wrap(phase + half);
        if a.abs() <= b.abs() {
            a
        } else {
            b
        }
    }
}
fn natural_palm_interval(reference: &HandControlFrame) -> bool {
    let Some([minimum, maximum]) = reference.palm_roll_range else {
        return false;
    };
    reference.palm_reference.is_some()
        && reference.desired_palm[1].abs() < 1e-10
        && reference.desired_palm[2].abs() < 1e-10
        && ((reference.desired_palm[0] - 1.).abs() < 1e-10
            && (minimum + std::f64::consts::FRAC_PI_2).abs() < 1e-10
            && maximum.abs() < 1e-10
            || (reference.desired_palm[0] + 1.).abs() < 1e-10
                && minimum.abs() < 1e-10
                && (maximum - std::f64::consts::FRAC_PI_2).abs() < 1e-10)
}

/// Check the actual physical orientation against the declared palm interval.
/// This also checks interpolated controls; finite/unit quaternion validation is
/// separate. A hand without a policy retains its legacy orientation freedom.
pub fn orientation_policy_valid(profile: &RigProfile, limb: usize, rotation: Quat) -> bool {
    let Some(reference) = profile
        .hand_frames
        .as_ref()
        .and_then(|frames| frames.get(limb))
    else {
        return true;
    };
    let Some([minimum, maximum]) = reference.palm_roll_range else {
        return true;
    };
    let (roll, up) = palm_orientation(profile, limb, reference, rotation);
    roll >= minimum - 1e-9
        && roll <= maximum + 1e-9
        && (!natural_palm_interval(reference) || up <= 1e-9)
        && (!open_palm_interval(reference) || up <= OPEN_PALM_MAX_Y + 1e-9)
}

/// Signed violation of the same palm policy, for continuous phase fitting.
/// No declared interval contributes zero; the final acceptance gate is shared.
pub fn orientation_policy_deficit(profile: &RigProfile, limb: usize, rotation: Quat) -> f64 {
    let Some(reference) = profile
        .hand_frames
        .as_ref()
        .and_then(|frames| frames.get(limb))
    else {
        return 0.;
    };
    let Some([minimum, maximum]) = reference.palm_roll_range else {
        return 0.;
    };
    let (roll, up) = palm_orientation(profile, limb, reference, rotation);
    if !roll.is_finite() || !up.is_finite() {
        return f64::INFINITY;
    }
    let deficit = (minimum - roll).max(roll - maximum);
    if natural_palm_interval(reference) {
        deficit.max(up)
    } else if open_palm_interval(reference) {
        deficit.max(up - OPEN_PALM_MAX_Y)
    } else {
        deficit
    }
}

pub(super) fn palm_orientation(
    profile: &RigProfile,
    limb: usize,
    reference: &HandControlFrame,
    rotation: Quat,
) -> (f64, f64) {
    let shaft = rotate(rotation, unit(profile.tip_offsets[limb]));
    let palm = rotate(
        multiply(rotation, inverse(profile.contact_rotations[limb])),
        reference.palm,
    );
    let desired = if reference.palm_reference.is_some() {
        rotate(
            axis_rotation([0., 1., 0.], shaft[0].atan2(shaft[2])),
            reference.desired_palm,
        )
    } else {
        reference.desired_palm
    };
    let base = projected(desired, shaft);
    let actual = projected(palm, shaft);
    let roll = dot(shaft, cross(base, actual)).atan2(dot(base, actual));
    (roll, palm[1])
}

/// Retain the selected actual tool orientation relative to its contact
/// approach. Static arm-preserving witnesses keep their joints at controls;
/// intermediate poses follow one shortest quaternion arc, without a new solve.
pub fn encode_orientation(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    rotation: Quat,
) -> OrientationControl {
    let approach = approach_rotation(profile, limb, target, pitch, reference);
    normalize(multiply(inverse(approach), rotation))
}
pub fn decode_orientation(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    control: OrientationControl,
) -> Quat {
    normalize(multiply(
        approach_rotation(profile, limb, target, pitch, reference),
        control,
    ))
}

/// Evaluate a prepared physical orientation without a pointwise search. The
/// measured mount, real tool contact and anatomical elbow pole are unchanged.
pub fn solve_with_rotation(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    rotation: Quat,
    swivel: f64,
) -> HandSolution {
    // Prepared orientations are replayed verbatim. A pointwise projection can
    // jump when a disconnected feasible twist interval appears, even when the
    // input curve is smooth. Planning and inspection retain any policy/posture
    // failure instead of concealing it with an unplanned runtime correction.
    solve_wrist(profile, limb, target, rotation, swivel)
}

/// Recover the selected bounded roll in the same shaft/approach frame used by
/// fixed-roll replay. Quaternion signs do not change the returned angle.
pub fn selected_roll(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    hand: &HandSolution,
) -> Option<f64> {
    let [minimum, maximum] = reference.palm_roll_range?;
    let base = approach_rotation(profile, limb, target, pitch, reference);
    let shaft = rotate(base, unit(profile.tip_offsets[limb]));
    if distance(
        shaft,
        rotate(hand.rotation, unit(profile.tip_offsets[limb])),
    ) > 1e-8
    {
        return None;
    }
    let delta = multiply(hand.rotation, inverse(base));
    let angle = 2. * dot([delta[0], delta[1], delta[2]], shaft).atan2(delta[3]);
    let mut roll =
        (angle + std::f64::consts::PI).rem_euclid(std::f64::consts::TAU) - std::f64::consts::PI;
    if roll < minimum - 1e-9 {
        roll += std::f64::consts::TAU;
    }
    if roll > maximum + 1e-9 {
        roll -= std::f64::consts::TAU;
    }
    Some(roll.clamp(minimum, maximum))
}

/// Evaluate the prepared roll without an orientation search. Contact and bone
/// lengths remain exact, and the same elbow swivel convention is retained.
pub fn solve_with_roll(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    reference: &HandControlFrame,
    swivel: f64,
    roll: f64,
) -> HandSolution {
    let base = approach_rotation(profile, limb, target, pitch, reference);
    let shaft = rotate(base, unit(profile.tip_offsets[limb]));
    solve_wrist(
        profile,
        limb,
        target,
        normalize(multiply(axis_rotation(shaft, roll), base)),
        swivel,
    )
}

struct WristContext {
    wrist_to_tip: Vec3,
    root: Vec3,
    upper: f64,
    squared_length_difference: f64,
    inner: f64,
    outer: f64,
    forward: Vec3,
    transverse: Vec3,
    swivel: (f64, f64),
}
impl WristContext {
    fn new(profile: &RigProfile, limb: usize, swivel: f64) -> Self {
        let [upper, lower] = profile.lengths[limb];
        let outward = if limb == 0 { -1. } else { 1. };
        let shoulders = sub(profile.roots[1], profile.roots[0]);
        let horizontal = [shoulders[0], 0., shoulders[2]];
        let right = if distance(horizontal, [0.; 3]) < 1e-8 {
            [1., 0., 0.]
        } else {
            unit(horizontal)
        };
        Self {
            wrist_to_tip: add(profile.grip_offsets[limb], profile.tip_offsets[limb]),
            root: profile.roots[limb],
            upper,
            squared_length_difference: upper * upper - lower * lower,
            inner: (upper - lower).abs(),
            outer: upper + lower,
            forward: unit([-right[2], 0., right[0]]),
            transverse: unit(add(mul(right, outward * 0.45), [0., -1., 0.])),
            swivel: (swivel * 0.5).sin_cos(),
        }
    }
    #[inline(always)]
    fn solve(&self, target: Vec3, rotation: Quat) -> HandSolution {
        self.frame(target, rotation).solve(self.swivel)
    }
    // Allow a direct solve to consume the circle without copying a
    // temporary WristFrame for each intermediate roll.
    #[inline(always)]
    fn frame(&self, target: Vec3, rotation: Quat) -> WristFrame {
        let Self {
            wrist_to_tip,
            root,
            upper,
            squared_length_difference,
            inner,
            outer,
            forward,
            transverse,
            swivel: _,
        } = *self;
        let offset = rotate(rotation, wrist_to_tip);
        let wrist = sub(target, offset);
        let desired_distance = distance(root, wrist);
        let axis = unit_with_norm(sub(wrist, root), desired_distance);
        let reachable = desired_distance >= inner + 1e-5 && desired_distance <= outer - 1e-4;
        let length = desired_distance.clamp(inner + 1e-6, outer - 1e-6);
        let end = add(root, mul(axis, length));
        // Palm pronation does not move the anatomical elbow reference plane.
        let pole = rotate(
            shortest_arc_from_unit(forward, axis, transverse),
            transverse,
        );
        let along = (squared_length_difference + length * length) / (2. * length);
        let radius = (upper * upper - along * along).max(0.).sqrt();
        WristFrame {
            axis,
            pole,
            center: add(root, mul(axis, along)),
            radius,
            end,
            tip: add(end, offset),
            rotation,
            reachable,
        }
    }
}

// Fixed wrist targets define the circle of possible elbows. A swivel chooses
// one point on that circle without changing wrist reach or tool orientation.
struct WristFrame {
    axis: Vec3,
    pole: Vec3,
    center: Vec3,
    radius: f64,
    end: Vec3,
    tip: Vec3,
    rotation: Quat,
    reachable: bool,
}
impl WristFrame {
    #[inline(always)]
    fn solve(&self, (s, c): (f64, f64)) -> HandSolution {
        let axis = self.axis;
        let bend = rotate([axis[0] * s, axis[1] * s, axis[2] * s, c], self.pole);
        HandSolution {
            middle: add(self.center, mul(bend, self.radius)),
            end: self.end,
            tip: self.tip,
            rotation: self.rotation,
            reachable: self.reachable,
        }
    }
}
fn solve_wrist(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    rotation: Quat,
    swivel: f64,
) -> HandSolution {
    WristContext::new(profile, limb, swivel).solve(target, rotation)
}

#[cfg(test)]
#[path = "hand_solver_tests.rs"]
mod tests;
