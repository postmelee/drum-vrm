//! Conservative skeletal proxies, not a certificate for clothing or skin meshes.
use crate::model::Vec3;
use crate::motion::{add, distance, sub};
use crate::rig::{HandSolution, RigProfile};
use serde::Serialize;
#[path = "tool_pair.rs"]
mod tool_pair;
#[path = "upper_body_core.rs"]
mod upper_body_core;
pub(crate) use upper_body_core::CoreQuery;
pub use upper_body_core::{
    body_axes, core_arm_radii, core_penetration, core_torso, core_torso_clearance, upper_body_core,
    UpperBodyCoreClearance,
};
fn dot(a: Vec3, b: Vec3) -> f64 {
    a.iter().zip(b).map(|(a, b)| a * b).sum()
}
fn mul(a: Vec3, s: f64) -> Vec3 {
    a.map(|v| v * s)
}
/// Closest points of finite segments, including degenerate/parallel cases.
pub fn segment_distance(a: Vec3, b: Vec3, c: Vec3, d: Vec3) -> f64 {
    let u = sub(b, a);
    let v = sub(d, c);
    let w = sub(a, c);
    let (aa, bb, cc, dd, ee) = (dot(u, u), dot(u, v), dot(v, v), dot(u, w), dot(v, w));
    let (mut s, mut t);
    if aa <= 1e-14 && cc <= 1e-14 {
        return distance(a, c);
    }
    if aa <= 1e-14 {
        s = 0.0;
        t = (ee / cc).clamp(0.0, 1.0);
    } else if cc <= 1e-14 {
        t = 0.0;
        s = (-dd / aa).clamp(0.0, 1.0);
    } else {
        let den = aa * cc - bb * bb;
        s = if den > 1e-14 {
            ((bb * ee - cc * dd) / den).clamp(0.0, 1.0)
        } else {
            0.0
        };
        t = (bb * s + ee) / cc;
        if t < 0.0 {
            t = 0.0;
            s = (-dd / aa).clamp(0.0, 1.0);
        } else if t > 1.0 {
            t = 1.0;
            s = ((bb - dd) / aa).clamp(0.0, 1.0);
        }
    }
    distance(add(a, mul(u, s)), add(c, mul(v, t)))
}
pub fn geometry_source(profile: &RigProfile) -> &str {
    profile
        .body_geometry
        .as_ref()
        .map_or("skeleton-fallback", |b| b.source.as_str())
}
pub fn arm_radii(profile: &RigProfile, limb: usize) -> [f64; 2] {
    profile.body_geometry.as_ref().map_or_else(
        || {
            let upper = (profile.lengths[limb][0] * 0.085).clamp(0.015, 0.035);
            [upper, upper * 0.8]
        },
        |body| body.arm_radii[limb],
    )
}
pub fn hand_radius(profile: &RigProfile, limb: usize) -> f64 {
    profile
        .body_geometry
        .as_ref()
        .map_or(0.025, |body| body.hand_radii[limb])
}
pub fn hand_center(profile: &RigProfile, limb: usize, hand: &HandSolution) -> Vec3 {
    profile
        .body_geometry
        .as_ref()
        .and_then(|b| b.hand_centers.as_ref())
        .map_or(hand.end, |centers| {
            add(hand.end, crate::rig::rotate(hand.rotation, centers[limb]))
        })
}
pub fn hand_volume(profile: &RigProfile, limb: usize, hand: &HandSolution) -> (Vec3, Vec3, f64) {
    profile
        .body_geometry
        .as_ref()
        .and_then(|b| b.hand_capsules.as_ref())
        .map_or_else(
            || {
                let center = hand_center(profile, limb, hand);
                (center, center, hand_radius(profile, limb))
            },
            |capsules| {
                let c = &capsules[limb];
                (
                    add(hand.end, crate::rig::rotate(hand.rotation, c.start)),
                    add(hand.end, crate::rig::rotate(hand.rotation, c.end)),
                    c.radius,
                )
            },
        )
}
pub fn torso_clearance(profile: &RigProfile, a: Vec3, b: Vec3, radius: f64) -> f64 {
    let torso = profile
        .body_geometry
        .as_ref()
        .map_or_else(|| core_torso(profile), |body| body.torso.clone());
    torso_clearance_with_geometry(profile, &torso, a, b, radius)
}
const TORSO_QUERY_STEPS: i32 = 16;
const TORSO_QUERY_RATIO: f64 = 0.618_033_988_749_894_9;
fn torso_clearance_with_geometry(
    profile: &RigProfile,
    torso: &crate::rig::TorsoGeometry,
    a: Vec3,
    b: Vec3,
    radius: f64,
) -> f64 {
    let center = torso.center;
    let extents = torso.half_extents;
    let [right, forward] = body_axes(profile);
    let delta = sub(b, a);
    // A convex 1-Lipschitz lower bound on distance to a capped elliptical
    // cylinder. Minimize over the complete segment, not 13 isolated points.
    // The remaining interval's Lipschitz bound prevents a narrow missed crossing.
    let value = |t: f64| {
        let point = sub(add(a, mul(delta, t)), center);
        let radial = ((dot(point, right) / extents[0]).powi(2)
            + (dot(point, forward) / extents[2]).powi(2))
        .sqrt();
        ((radial - 1.0) * extents[0].min(extents[2])).max(point[1].abs() - extents[1])
    };
    if a == b {
        return value(0.0) - radius;
    }
    let (mut lo, mut hi) = (0.0, 1.0);
    const R: f64 = TORSO_QUERY_RATIO;
    let (mut x, mut y) = (hi - R * (hi - lo), lo + R * (hi - lo));
    let (mut vx, mut vy) = (value(x), value(y));
    for _ in 0..TORSO_QUERY_STEPS {
        if vx < vy {
            hi = y;
            y = x;
            vy = vx;
            x = hi - R * (hi - lo);
            vx = value(x);
        } else {
            lo = x;
            x = y;
            vx = vy;
            y = lo + R * (hi - lo);
            vy = value(y);
        }
    }
    value((lo + hi) * 0.5) - (hi - lo) * distance(a, b) * 0.5 - radius
}
pub fn hand_clearance(profile: &RigProfile, limb: usize, hand: &HandSolution) -> f64 {
    hand_clearance_to_limit(profile, limb, hand, f64::INFINITY)
}

pub(crate) fn hand_clearance_to_limit(
    profile: &RigProfile,
    limb: usize,
    hand: &HandSolution,
    mut minimum: f64,
) -> f64 {
    let torso = profile
        .body_geometry
        .as_ref()
        .map_or_else(|| core_torso(profile), |body| body.torso.clone());
    let axes = body_axes(profile);
    for (a, b, r) in hand_segments(profile, limb, hand) {
        // The same torso bound applies with the current best distance
        // added to the radius, including when this is a signed overlap.
        if a != b
            && minimum.is_finite()
            && upper_body_core::proven_clear(&torso, axes, a, b, r + minimum)
        {
            continue;
        }
        minimum = minimum.min(torso_clearance_with_geometry(profile, &torso, a, b, r));
    }
    minimum
}

fn hand_segments(profile: &RigProfile, limb: usize, hand: &HandSolution) -> [(Vec3, Vec3, f64); 4] {
    let root = profile.roots[limb];
    let radii = arm_radii(profile, limb);
    // A connected shoulder is allowed to overlap its own torso while the upper
    // arm moves toward its own outer side. A capped convex torso has only one
    // proximal attachment interval: requiring the elbow capsule to clear is
    // sufficient beyond that interval. Inward/cross-body routes receive no such
    // exemption. This derives the attachment from geometry instead of assuming
    // every avatar's upper-arm origin lies on the outer skin surface.
    let center = profile.body_geometry.as_ref().map_or(
        [
            (profile.roots[0][0] + profile.roots[1][0]) * 0.5,
            profile.chest[1],
            (profile.roots[0][2] + profile.roots[1][2]) * 0.5,
        ],
        |body| body.torso.center,
    );
    let shoulder_axis = sub(profile.roots[1], profile.roots[0]);
    let horizontal = shoulder_axis[0].hypot(shoulder_axis[2]).max(1e-9);
    let right = [
        shoulder_axis[0] / horizontal,
        0.0,
        shoulder_axis[2] / horizontal,
    ];
    let sign = if limb == 0 { -1.0 } else { 1.0 };
    let outward = sign * dot(sub(hand.middle, root), right) >= 0.0
        && sign * dot(sub(hand.middle, center), right) > 0.0;
    // Torso measurements are capped proxies; the connected shoulder joint may
    // lie just above the cap instead of inside it. Both describe the same
    // anatomical attachment when the joint projects inside the elliptical cap,
    // is within one upper-arm diameter above it, and the upper-arm path moves outward
    // on its own side. A convex torso has one intersection interval: the clear
    // elbow capsule bounds its exit, and the full forearm/hand/tool are checked.
    // No fixed fraction of the arm is ignored and inward routes are never exempt.
    let near_cap = profile.body_geometry.as_ref().is_some_and(|body| {
        let top = body.torso.center[1] + body.torso.half_extents[1];
        let offset = sub(root, body.torso.center);
        let forward = [-right[2], 0.0, right[0]];
        let footprint = (dot(offset, right) / body.torso.half_extents[0]).powi(2)
            + (dot(offset, forward) / body.torso.half_extents[2]).powi(2);
        root[1] >= top && root[1] - top <= 2.0 * radii[0] && footprint <= 1.0
    });
    let connected = outward && (torso_clearance(profile, root, root, radii[0]) <= 0.0 || near_cap);
    [
        (
            if connected { hand.middle } else { root },
            hand.middle,
            radii[0],
        ),
        (hand.middle, hand.end, radii[1]),
        hand_volume(profile, limb, hand),
        (hand.end, hand.tip, 0.006),
    ]
}
/// Shared between calibration, torso/elbow planning and inspection. Own-hand
/// grip/tool attachment is allowed; the opposite hand/arm is an obstacle.
#[derive(Clone, Copy, Debug)]
pub struct PairClearance {
    pub arms: f64,
    pub sticks: f64,
    pub cross: f64,
}
impl PairClearance {
    pub fn minimum(self) -> f64 {
        self.arms.min(self.sticks).min(self.cross)
    }
}
fn arm_segments(profile: &RigProfile, limb: usize, hand: &HandSolution) -> [(Vec3, Vec3, f64); 3] {
    let r = arm_radii(profile, limb);
    [
        (profile.roots[limb], hand.middle, r[0]),
        (hand.middle, hand.end, r[1]),
        hand_volume(profile, limb, hand),
    ]
}

// Each graph arm is paired with every opposite swivel. Precompute its
// advisory capsules and the physical butt-to-tip axis separately.
struct Capsule {
    a: Vec3,
    b: Vec3,
    radius: f64,
    min: Vec3,
    max: Vec3,
}
impl Capsule {
    fn new((a, b, radius): (Vec3, Vec3, f64)) -> Self {
        Self {
            a,
            b,
            radius,
            min: std::array::from_fn(|i| a[i].min(b[i]) - radius),
            max: std::array::from_fn(|i| a[i].max(b[i]) + radius),
        }
    }
    fn to_margin(&self, other: &Self) -> f64 {
        const GUARD: f64 = crate::posture::MARGIN + 1e-9;
        for i in 0..3 {
            if self.max[i] + GUARD < other.min[i] || other.max[i] + GUARD < self.min[i] {
                return crate::posture::MARGIN;
            }
        }
        segment_distance(self.a, self.b, other.a, other.b) - self.radius - other.radius
    }
}
pub(crate) struct PairArm {
    segments: [Capsule; 3],
    wrist_to_tip: Capsule,
    tool: Capsule,
}
impl PairArm {
    pub(crate) fn new(profile: &RigProfile, limb: usize, hand: &HandSolution) -> Self {
        let (butt, tip) = crate::equipment_motion::stick_segment(profile, limb, hand);
        let radius = crate::stick_geometry::profile().terminal.last().unwrap()[1];
        Self {
            segments: arm_segments(profile, limb, hand).map(Capsule::new),
            wrist_to_tip: Capsule::new((hand.end, hand.tip, 0.006)),
            // Include the full scale-dependent subtraction used by axis_distance.
            tool: Capsule::new((
                butt,
                tip,
                radius + distance(butt, tip) * tool_pair::AXIS_RESERVE,
            )),
        }
    }
    pub(crate) fn tool_clearance_to_margin(&self, right: &Self) -> f64 {
        // The graph only uses deficits. Count-ins also test the untrimmed tools.
        let (a, b) = (&self.tool, &right.tool);
        let margin = crate::posture::MARGIN;
        if (0..3)
            .any(|i| a.min[i] - b.max[i] > margin + 2e-9 || b.min[i] - a.max[i] > margin + 2e-9)
        {
            return margin;
        }
        tool_pair::clearance((a.a, a.b), (b.a, b.b), [0.; 2]).min(margin)
    }
    pub(crate) fn penalty(&self, right: &Self) -> f64 {
        let mut gap = crate::posture::MARGIN;
        for a in &self.segments {
            for b in &right.segments {
                gap = gap.min(a.to_margin(b));
            }
            gap = gap.min(right.wrist_to_tip.to_margin(a));
        }
        for b in &right.segments {
            gap = gap.min(self.wrist_to_tip.to_margin(b));
        }
        body_penalty(gap)
    }
}
pub fn pair_clearance(
    profile: &RigProfile,
    left: &HandSolution,
    right: &HandSolution,
) -> PairClearance {
    let a = arm_segments(profile, 0, left);
    let b = arm_segments(profile, 1, right);
    let mut arms = f64::INFINITY;
    for (start, end, r) in a {
        for (other_start, other_end, other_r) in b {
            arms = arms.min(segment_distance(start, end, other_start, other_end) - r - other_r);
        }
    }
    let mut cross = f64::INFINITY;
    for (start, end, r) in b {
        cross = cross.min(segment_distance(left.end, left.tip, start, end) - 0.006 - r);
    }
    for (start, end, r) in a {
        cross = cross.min(segment_distance(right.end, right.tip, start, end) - 0.006 - r);
    }
    PairClearance {
        arms,
        sticks: segment_distance(left.end, left.tip, right.end, right.tip) - 0.012,
        cross,
    }
}
/// A bounded visual preference, never a reach/contact veto. The 25 mm scale
/// makes ordinary proxy overlaps distinguishable without letting large clothing
/// volumes dominate anatomical comfort or buy a physical tool intersection.
pub fn body_penalty(clearance: f64) -> f64 {
    let depth = (crate::posture::MARGIN - clearance).max(0.0);
    0.04 * depth / (0.025 + depth)
}
/// Physical tool pairs use complete butt-to-tip segments. Raw body inspection
/// above retains its historical arm/cross/wrist-to-tip measurements separately.
pub fn tool_pair_clearance(profile: &RigProfile, left: &HandSolution, right: &HandSolution) -> f64 {
    tool_pair_clearance_with_trim(profile, left, right, [0.; 2])
}
/// The grip offset moves the physical axis away from the historical
/// wrist-to-tip advisory line. Check the entire tool against the other arm.
pub(crate) fn tool_arm_clearance(
    profile: &RigProfile,
    limb: usize,
    hands: &[HandSolution; 2],
) -> f64 {
    let stick = crate::equipment_motion::stick_segment(profile, limb, &hands[limb]);
    arm_segments(profile, 1 - limb, &hands[1 - limb])
        .into_iter()
        .map(|arm| tool_pair::against_capsule(stick, arm))
        .fold(f64::INFINITY, f64::min)
}
pub(crate) fn tool_pair_meets_margin(
    profile: &RigProfile,
    left: &HandSolution,
    right: &HandSolution,
) -> bool {
    tool_pair::meets_margin(
        crate::equipment_motion::stick_segment(profile, 0, left),
        crate::equipment_motion::stick_segment(profile, 1, right),
    )
}
pub(crate) fn tool_pair_clearance_with_trim(
    profile: &RigProfile,
    left: &HandSolution,
    right: &HandSolution,
    trim: [f64; 2],
) -> f64 {
    tool_pair::clearance(
        crate::equipment_motion::stick_segment(profile, 0, left),
        crate::equipment_motion::stick_segment(profile, 1, right),
        trim,
    )
}

pub fn hand_cost(profile: &RigProfile, limb: usize, target: Vec3) -> f64 {
    profile
        .solve_hand(limb, target, 0.0)
        .map_or(0.0, |s| body_penalty(hand_clearance(profile, limb, &s)))
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PoseInspection {
    pub scope: &'static str,
    pub torso_clearance_meters: f64,
    /// Ordinary semantic body core; measured envelope metrics stay separate.
    pub upper_body_core_clearance_meters: f64,
    pub arm_clearance_meters: f64,
    pub stick_clearance_meters: f64,
    pub cross_clearance_meters: f64,
    pub geometry_source: String,
    pub bone_length_error_meters: f64,
    pub pose_floats: usize,
}
pub fn inspect(profile: &RigProfile, pose: &[f32]) -> PoseInspection {
    let point = |o: usize| [pose[o] as f64, pose[o + 1] as f64, pose[o + 2] as f64];
    let mut torso = f64::INFINITY;
    let mut core = f64::INFINITY;
    let mut bones: f64 = 0.0;
    for limb in 0..4 {
        let o = limb * 12;
        bones = bones.max((distance(point(o), point(o + 3)) - profile.lengths[limb][0]).abs());
        bones = bones.max((distance(point(o + 3), point(o + 6)) - profile.lengths[limb][1]).abs());
        if limb < 2 {
            let s = HandSolution {
                middle: point(o + 3),
                end: point(o + 6),
                tip: point(o + 9),
                rotation: std::array::from_fn(|i| pose[57 + limb * 4 + i] as f64),
                reachable: true,
            };
            torso = torso.min(hand_clearance(profile, limb, &s));
            core = core.min(upper_body_core(profile, limb, &s).minimum());
        }
    }
    let hands: [HandSolution; 2] = std::array::from_fn(|i| HandSolution {
        middle: point(i * 12 + 3),
        end: point(i * 12 + 6),
        tip: point(i * 12 + 9),
        rotation: std::array::from_fn(|j| pose[57 + i * 4 + j] as f64),
        reachable: true,
    });
    let pair = pair_clearance(profile, &hands[0], &hands[1]);
    PoseInspection {
        scope: "skeletal-proxies",
        torso_clearance_meters: torso,
        upper_body_core_clearance_meters: core,
        arm_clearance_meters: pair.arms,
        stick_clearance_meters: pair.sticks,
        cross_clearance_meters: pair.cross,
        geometry_source: geometry_source(profile).into(),
        bone_length_error_meters: bones,
        pose_floats: pose.len(),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn graph_body_penalty_matches_full_crossings_and_arm_clearance() {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
        let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
        let mut seed = 181u32;
        let mut value = || {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            (seed as i32) as f64 / i32::MAX as f64
        };
        let mut hand = || HandSolution {
            middle: [value() * 0.4, 1. + value() * 0.2, 0.25],
            end: [value() * 0.35, 1. + value() * 0.2, 0.45],
            tip: [value() * 0.4, 1. + value() * 0.2, 0.65],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        for p in [&profile, &RigProfile::primitive()] {
            let mut overlaps = 0;
            for _ in 0..2048 {
                let (a, b) = (hand(), hand());
                let pair = pair_clearance(p, &a, &b);
                let left = PairArm::new(p, 0, &a);
                let right = PairArm::new(p, 1, &b);
                let actual = left.penalty(&right);
                assert_eq!(actual, body_penalty(pair.arms.min(pair.cross)));
                for intended in [false, true] {
                    assert_eq!(
                        left.tool_clearance_to_margin(&right).to_bits(),
                        crate::count_in::contact_tool_clearance(p, &a, &b, intended)
                            .min(crate::posture::MARGIN)
                            .to_bits()
                    );
                }
                overlaps += usize::from(actual > 0.);
            }
            assert!((1..2048).contains(&overlaps));
        }
    }

    #[test]
    fn torso_sweep_keeps_the_full_signed_minimum_and_every_deficit() {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
        let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
        for body in [&profile, &RigProfile::primitive()] {
            for yaw in [-0.24, 0., 0.24] {
                let p = body.turned(yaw);
                for limb in 0..2 {
                    for i in -24..=24 {
                        let x = i as f64 * 0.01;
                        let hand = HandSolution {
                            middle: add(p.roots[limb], [x, -0.2, 0.07]),
                            end: add(p.chest, [-x, -0.12, x]),
                            tip: add(p.chest, [x, 0.25, 0.3]),
                            rotation: [0., 0., 0., 1.],
                            reachable: true,
                        };
                        let full = hand_segments(&p, limb, &hand)
                            .into_iter()
                            .map(|(a, b, r)| torso_clearance(&p, a, b, r))
                            .fold(f64::INFINITY, f64::min);
                        for cap in [f64::INFINITY, 0.002, 0., -0.015, full + 1e-12] {
                            assert_eq!(
                                hand_clearance_to_limit(&p, limb, &hand, cap),
                                full.min(cap)
                            );
                        }
                    }
                }
            }
        }
    }
    #[test]
    fn whole_tool_pair_keeps_butt_collisions_hard() {
        let mut p = RigProfile::primitive();
        p.grip_offsets[0] = [0.; 3];
        p.grip_offsets[1] = [0.; 3];
        let left = HandSolution {
            middle: [0., 1., -0.2],
            end: [0., 1., 0.],
            tip: [0., 1., 0.5],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        let right = HandSolution {
            middle: [-0.2, 1., -0.1],
            end: [-0.1, 1., -0.05],
            tip: [0.1, 1., -0.05],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        // Wrist-to-tip display metrics cannot see this crossing behind the grip.
        assert!(pair_clearance(&p, &left, &right).sticks > 0.);
        assert!(tool_pair_clearance(&p, &left, &right) < 0.);
        assert_eq!(body_penalty(1.), 0.);
        assert!(body_penalty(-0.01) < body_penalty(-0.1));
        assert!(body_penalty(-1000.) < 0.04);
    }

    #[test]
    fn segment_crossing_and_parallel_distances() {
        assert!(segment_distance([-1., 0., 0.], [1., 0., 0.], [0., -1., 0.], [0., 1., 0.]) < 1e-10);
        assert!(
            (segment_distance([0., 0., 0.], [1., 0., 0.], [0., 1., 0.], [1., 1., 0.]) - 1.).abs()
                < 1e-10
        );
    }
    #[test]
    fn closest_segments_cover_endpoints_degenerate_and_order_symmetry() {
        for (a, b, c, d, expected) in [
            ([0., 0., 0.], [0., 0., 0.], [1., 0., 0.], [1., 0., 0.], 1.),
            ([0., 0., 0.], [0., 0., 0.], [-1., 2., 0.], [1., 2., 0.], 2.),
            (
                [0., 0., 0.],
                [1., 0., 0.],
                [2., 1., 0.],
                [2., 2., 0.],
                2f64.sqrt(),
            ),
            (
                [0., 0., 0.],
                [1., 0., 0.],
                [0.5, -1., 1.],
                [0.5, 1., 1.],
                1.,
            ),
            (
                [0., 0., 0.],
                [1., 0., 0.],
                [0.25, 0., 0.],
                [0.75, 0., 0.],
                0.,
            ),
        ] {
            for result in [
                segment_distance(a, b, c, d),
                segment_distance(c, d, a, b),
                segment_distance(b, a, d, c),
            ] {
                assert!((result - expected).abs() < 1e-10, "{result} vs {expected}");
            }
        }
    }
    #[test]
    fn segment_torso_check_catches_narrow_crossing_and_measured_depth() {
        let mut profile = RigProfile::primitive();
        profile.body_geometry = Some(crate::rig::BodyGeometry {
            version: 1,
            source: "mesh-estimate".into(),
            sample_count: 500,
            torso: crate::rig::TorsoGeometry {
                center: [0.0, 1.0, 0.0],
                half_extents: [0.01, 0.2, 0.2],
            },
            arm_radii: [[0.03, 0.02]; 2],
            hand_radii: [0.025; 2],
            leg_radii: None,
            foot_radii: None,
            leg_boxes: None,
            leg_rest_frames: None,
            foot_boxes: None,
            hand_centers: None,
            hand_capsules: None,
        });
        let a = [-1.07, 1., 0.15];
        let b = [0.93, 1., 0.15];
        assert!(torso_clearance(&profile, a, b, 0.006) < 0.0);
        assert!(torso_clearance(&profile, [-1., 1., 0.5], [1., 1., 0.5], 0.006) > 0.0);
        let shallow = {
            let mut p = profile.clone();
            p.body_geometry.as_mut().unwrap().torso.half_extents[2] = 0.05;
            p
        };
        assert!(torso_clearance(&shallow, a, b, 0.006) > 0.0);
    }
    #[test]
    fn connected_shoulders_allow_outward_attachment_but_not_cross_body_routes() {
        let mut profile = RigProfile::primitive();
        profile.roots[0] = [-0.08, 1.2, 0.0];
        profile.roots[1] = [0.08, 1.2, 0.0];
        profile.body_geometry = Some(crate::rig::BodyGeometry {
            version: 1,
            source: "mesh-estimate".into(),
            sample_count: 100,
            torso: crate::rig::TorsoGeometry {
                center: [0.0, 1.0, 0.0],
                half_extents: [0.15, 0.25, 0.12],
            },
            arm_radii: [[0.075, 0.04]; 2],
            hand_radii: [0.03; 2],
            leg_radii: None,
            foot_radii: None,
            leg_boxes: None,
            leg_rest_frames: None,
            foot_boxes: None,
            hand_centers: None,
            hand_capsules: None,
        });
        let hand = |x| HandSolution {
            middle: [x, 1.1, 0.1],
            end: [x, 1.1, 0.4],
            tip: [x, 1.1, 0.7],
            rotation: [0.0, 0.0, 0.0, 1.0],
            reachable: true,
        };
        assert!(torso_clearance(&profile, profile.roots[0], profile.roots[0], 0.075) < 0.0);
        assert!(hand_clearance(&profile, 0, &hand(-0.3)) > 0.002);
        assert!(hand_clearance(&profile, 0, &hand(0.3)) < 0.0);
        let mut embedded_elbow = hand(-0.1);
        embedded_elbow.middle[2] = 0.0;
        assert!(hand_clearance(&profile, 0, &embedded_elbow) < 0.0);
    }
    #[test]
    fn shoulder_attachment_is_bounded_and_continuous_across_the_torso_cap() {
        let mut profile = RigProfile::primitive();
        profile.body_geometry = Some(crate::rig::BodyGeometry {
            version: 1,
            source: "mesh-estimate".into(),
            sample_count: 100,
            torso: crate::rig::TorsoGeometry {
                center: [0., 1., 0.],
                half_extents: [0.15, 0.2, 0.12],
            },
            arm_radii: [[0.015, 0.02]; 2],
            hand_radii: [0.025; 2],
            leg_radii: None,
            foot_radii: None,
            leg_boxes: None,
            leg_rest_frames: None,
            foot_boxes: None,
            hand_centers: None,
            hand_capsules: None,
        });
        let hand = HandSolution {
            middle: [-0.28, 1.05, 0.05],
            end: [-0.25, 1.05, 0.35],
            tip: [-0.22, 1.05, 0.65],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        for y in [1.199, 1.214, 1.216, 1.225] {
            profile.roots[0] = [-0.10, y, 0.];
            profile.roots[1] = [0.10, y, 0.];
            assert!(
                hand_clearance(&profile, 0, &hand) > 0.002,
                "attachment at {y}"
            );
            let crossed = HandSolution {
                middle: [0.28, 1.05, 0.05],
                ..hand
            };
            assert!(hand_clearance(&profile, 0, &crossed) < 0., "crossed at {y}");
            let embedded = HandSolution {
                middle: [-0.12, 1.05, 0.05],
                ..hand
            };
            assert!(
                hand_clearance(&profile, 0, &embedded) < 0.,
                "distal upper arm at {y}"
            );
        }
        profile.roots[0] = [-0.10, 1.24, 0.];
        profile.roots[1] = [0.10, 1.24, 0.];
        assert!(
            hand_clearance(&profile, 0, &hand) < 0.,
            "a detached joint does not inherit the proximal exemption"
        );
    }
    #[test]
    fn shoulder_above_but_outside_cap_cannot_traverse_the_torso() {
        let mut profile = RigProfile::primitive();
        profile.torso_pivot = Some([0., 1., 0.]);
        profile.body_geometry = Some(crate::rig::BodyGeometry {
            version: 1,
            source: "mesh-estimate".into(),
            sample_count: 100,
            torso: crate::rig::TorsoGeometry {
                center: [0., 1., 0.],
                half_extents: [0.15, 0.2, 0.12],
            },
            arm_radii: [[0.015, 0.02]; 2],
            hand_radii: [0.025; 2],
            leg_radii: None,
            foot_radii: None,
            leg_boxes: None,
            leg_rest_frames: None,
            foot_boxes: None,
            hand_centers: None,
            hand_capsules: None,
        });
        // Both rear-to-front and front-to-rear upper arms remain on their own
        // lateral side, but cross the torso from outside the cap footprint.
        for direction in [-1., 1.] {
            profile.roots[0] = [-0.08, 1.225, -0.13 * direction];
            profile.roots[1] = [0.08, 1.225, -0.13 * direction];
            let hand = HandSolution {
                middle: [-0.10, 1.05, 0.18 * direction],
                end: [-0.12, 1.05, 0.45 * direction],
                tip: [-0.12, 1.05, 0.72 * direction],
                rotation: [0., 0., 0., 1.],
                reachable: true,
            };
            for yaw in [0., 0.6, -0.6] {
                let turned = profile.turned(yaw);
                let q = [0., (yaw * 0.5).sin(), 0., (yaw * 0.5).cos()];
                let pivot = profile.torso_pivot.unwrap();
                let turn = |v| add(pivot, crate::rig::rotate(q, sub(v, pivot)));
                let posed = HandSolution {
                    middle: turn(hand.middle),
                    end: turn(hand.end),
                    tip: turn(hand.tip),
                    rotation: q,
                    ..hand
                };
                assert!(torso_clearance(&turned, turned.roots[0], turned.roots[0], 0.015) > 0.);
                assert!(torso_clearance(&turned, turned.roots[0], posed.middle, 0.015) < -0.06);
                assert!(
                    hand_clearance(&turned, 0, &posed) < -0.06,
                    "outside cap, direction {direction}, yaw {yaw}"
                );
            }
        }
    }
    #[test]
    fn opposite_stick_arm_collision_is_not_hidden_by_stick_separation() {
        let profile = RigProfile::primitive();
        let hand = |middle, end, tip| HandSolution {
            middle,
            end,
            tip,
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        let left = hand([-0.4, 1., 0.], [-0.2, 1., 0.], [0.4, 1., 0.]);
        let right = hand([0.2, 1., -0.3], [0.2, 1., 0.3], [0.2, 1., 0.6]);
        let pair = pair_clearance(&profile, &left, &right);
        assert!(pair.sticks > 0.0);
        assert!(pair.cross < 0.0);
    }
}
