//! Shared bounded static-posture search. A failed search is not a proof that no
//! physical posture exists; routes and rendered skin require separate evidence.
use crate::{
    clearance,
    model::{KitPiece, Vec3},
    rig::{HandSolution, RigProfile},
};
use serde::Serialize;
pub const MARGIN: f64 = 0.002;
/// Common measured hand-to-forearm swing bound (34.4 degrees).
pub const MAX_WRIST_SWING: f64 = 0.6;
/// Common elbow extension bound; pi would be a straight arm.
pub const MAX_ELBOW_ANGLE: f64 = 165_f64.to_radians();
/// Shared numerical tolerance for the norm of angular / bone-normalized posture
/// deficits. The bounded optimizer converges at residual norm 1e-12; this leaves
/// a 100x arithmetic reserve for reconstruction without changing the measured
/// deficit or any geometric limit (1e-10 rad is about 5.7e-9 degrees).
const ANATOMICAL_NUMERIC_TOLERANCE: f64 = 1e-10;
pub const SWIVELS: [f64; 5] = [0.0, -0.4, 0.4, -0.8, 0.8];

/// Try every existing approach that preserves the ordinary arm before allowing
/// an orientation fallback to move its joints. This changes priority, not the
/// numeric pitch/swivel family or any physical acceptance bound.
#[derive(Clone, Copy)]
pub(crate) enum HandSearch {
    PreserveArm,
    Full,
}
pub(crate) const HAND_SEARCHES: [HandSearch; 2] = [HandSearch::PreserveArm, HandSearch::Full];

/// Common geometric posture measures, independent of the avatar's bone axes.
/// These are animation priors, not clinical limits or proof of skin clearance.
#[derive(Clone, Copy, Debug)]
pub struct ArmPosture {
    /// Zero hangs down; pi/2 is a horizontal upper arm.
    pub elevation: f64,
    /// Interior elbow angle; pi is straight.
    pub elbow: f64,
    pub forearm_slope: f64,
}
#[inline(always)]
fn arm_cosines(profile: &RigProfile, limb: usize, hand: &HandSolution) -> [f64; 2] {
    let upper = crate::motion::sub(hand.middle, profile.roots[limb]);
    let lower = crate::motion::sub(hand.end, hand.middle);
    let [a, b] = profile.lengths[limb];
    [
        (-upper[1] / a).clamp(-1.0, 1.0),
        (-upper.iter().zip(lower).map(|(x, y)| x * y).sum::<f64>() / (a * b)).clamp(-1.0, 1.0),
    ]
}
pub fn arm_posture(profile: &RigProfile, limb: usize, hand: &HandSolution) -> ArmPosture {
    let [elevation, elbow] = arm_cosines(profile, limb, hand);
    ArmPosture {
        elevation: elevation.acos(),
        elbow: elbow.acos(),
        forearm_slope: ((hand.end[1] - hand.middle[1]) / profile.lengths[limb][1])
            .clamp(-1.0, 1.0)
            .asin(),
    }
}
fn elevation_allowance(profile: &RigProfile, limb: usize, target: Vec3) -> f64 {
    // A low snare/hat should not require shrugging. Higher cymbal preparation
    // legitimately raises the arm, with a continuous target-height allowance.
    ((target[1] - profile.roots[limb][1]) / profile.lengths[limb][0] + 0.6).clamp(0.0, 1.0)
}
/// Shared by layout, ready pose, equipment routing, torso and elbow planning.
/// Bounded below 0.4 per arm so a relaxed pose cannot buy a collision clearance.
pub fn comfort_cost(profile: &RigProfile, limb: usize, target: Vec3, hand: &HandSolution) -> f64 {
    (arm_comfort_cost(profile, limb, target, hand)
        + profile.hand_grip_preference_cost(limb, hand.rotation))
    .min(0.39)
}
/// Body-only term used by the static wrist solver, which ranks the same grip
/// objective directly beside wrist comfort and arm displacement.
pub(crate) fn arm_comfort_cost(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    hand: &HandSolution,
) -> f64 {
    let p = arm_posture(profile, limb, hand);
    let allowance = elevation_allowance(profile, limb, target);
    let excess = (p.elevation - (35.0 + 55.0 * allowance).to_radians()).max(0.0);
    let folded = (80_f64.to_radians() - p.elbow).max(0.0);
    let extended = (p.elbow - 140_f64.to_radians()).max(0.0);
    let downward = (-p.forearm_slope - 20_f64.to_radians()).max(0.0);
    (0.22 * excess.powi(2)
        + 0.12 * folded.powi(2)
        + 0.06 * extended.powi(2)
        + 0.06 * downward.powi(2))
    .min(0.39)
}

/// Squared dimensionless deficit of the exact shared hard posture bounds.
/// Zero is feasible; positive values guide bounded repairs without changing any
/// bound. Position deficits use the corresponding measured bone length.
pub fn anatomical_violation(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    hand: &HandSolution,
) -> f64 {
    AnatomicalQuery::new(profile, limb, target).violation(hand)
}

/// All wrist witnesses of a target use the same torso axis and elevation bound.
pub(crate) struct AnatomicalQuery<'a> {
    profile: &'a RigProfile,
    limb: usize,
    forward: Vec3,
    limit: f64,
}

impl<'a> AnatomicalQuery<'a> {
    pub(crate) fn new(profile: &'a RigProfile, limb: usize, target: Vec3) -> Self {
        Self {
            profile,
            limb,
            forward: clearance::body_axes(profile)[1],
            limit: (70.0 + 45.0 * elevation_allowance(profile, limb, target)).to_radians(),
        }
    }
    #[inline(always)]
    pub(crate) fn violation(&self, hand: &HandSolution) -> f64 {
        self.with_wrist_cosine(hand, hand.wrist_cosine(self.profile, self.limb))
    }
    /// A rigid twist keeps all joint positions. Even a perfectly aligned
    /// wrist cannot fix an invalid shoulder, elbow or arm position.
    pub(crate) fn arm_valid(&self, hand: &HandSolution) -> bool {
        anatomical_violation_valid(self.with_wrist_cosine(hand, 1.))
    }
    #[inline(always)]
    fn with_wrist_cosine(&self, hand: &HandSolution, wrist: f64) -> f64 {
        let Self {
            profile,
            limb,
            forward,
            limit,
        } = *self;
        let root = profile.roots[limb];
        let [upper, lower] = profile.lengths[limb];
        // acos decreases on [-1,1]. Only skip an angle when it contributes exactly
        // zero, well inside both bounds. Keep boundary cases and NaNs on the
        // original path, including the measured non-zero deficit for ranking.
        const RESERVE: f64 = 1e-8;
        let [elevation, elbow] = arm_cosines(profile, limb, hand);
        let (folded, extended) = if elbow > MAX_ELBOW_ANGLE.cos() + RESERVE
            && elbow < 55_f64.to_radians().cos() - RESERVE
        {
            (0., 0.)
        } else {
            let angle = elbow.acos();
            (55_f64.to_radians() - angle, angle - MAX_ELBOW_ANGLE)
        };
        let ahead = |point| {
            crate::motion::sub(point, root)
                .iter()
                .zip(forward)
                .map(|(a, b)| a * b)
                .sum::<f64>()
        };
        let values = [
            if wrist > MAX_WRIST_SWING.cos() + RESERVE {
                0.
            } else {
                wrist.acos() - MAX_WRIST_SWING
            },
            if elevation > 70_f64.to_radians().cos() + RESERVE && limit.is_finite() {
                0.
            } else {
                elevation.acos() - limit
            },
            folded,
            extended,
            (-upper * 0.35 - ahead(hand.middle)) / upper,
            (lower * 0.15 - ahead(hand.end)) / lower,
        ];
        if values.iter().any(|v| !v.is_finite()) {
            return f64::INFINITY;
        }
        values
            .into_iter()
            .map(|v| if v > 0. { v * v } else { 0. })
            .sum::<f64>()
            + if hand.reachable { 0. } else { 1. }
    }
}
pub fn anatomical(profile: &RigProfile, limb: usize, target: Vec3, hand: &HandSolution) -> bool {
    anatomical_violation_valid(anatomical_violation(profile, limb, target, hand))
}
/// Cached posture deficits use the same acceptance as an actual evaluated pose.
/// Keep the original squared magnitude for diagnostics and continuous ranking.
pub(crate) fn anatomical_violation_valid(violation: f64) -> bool {
    violation >= 0. && violation <= ANATOMICAL_NUMERIC_TOLERANCE.powi(2)
}

fn hand_candidate<'a>(
    profile: &'a RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    search: HandSearch,
    environment: crate::equipment_motion::HandEnvironment<'a>,
) -> impl Fn(f64) -> Option<HandSolution> + 'a {
    let solve = environment.solver(
        profile,
        limb,
        target,
        pitch,
        matches!(search, HandSearch::PreserveArm),
    );
    move |angle| solve(angle).filter(|hand| anatomical(profile, limb, target, hand))
}
/// Test-side enumeration without equipment; production binds the environment.
#[cfg(test)]
pub fn hand_candidates(
    profile: &RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
) -> impl Iterator<Item = HandSolution> + '_ {
    hand_candidates_in(
        profile,
        limb,
        target,
        pitch,
        HandSearch::Full,
        Default::default(),
    )
}
pub(crate) fn hand_candidates_in<'a>(
    profile: &'a RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    search: HandSearch,
    environment: crate::equipment_motion::HandEnvironment<'a>,
) -> impl Iterator<Item = HandSolution> + 'a {
    SWIVELS.into_iter().filter_map(hand_candidate(
        profile,
        limb,
        target,
        pitch,
        search,
        environment,
    ))
}
/// Refine the existing swivel interval on the temporal solver's 0.05-radian
/// grid only after coarse feasibility fails. No joint limit or margin changes.
pub(crate) fn refined_hand_candidates_in<'a>(
    profile: &'a RigProfile,
    limb: usize,
    target: Vec3,
    pitch: f64,
    search: HandSearch,
    environment: crate::equipment_motion::HandEnvironment<'a>,
) -> impl Iterator<Item = HandSolution> + 'a {
    (-15_i32..=15)
        .filter(|i| i % 8 != 0)
        .map(|i| i as f64 * 0.05)
        .filter_map(hand_candidate(
            profile,
            limb,
            target,
            pitch,
            search,
            environment,
        ))
}
pub fn pair_solution_with_equipment(
    profile: &RigProfile,
    tips: [Vec3; 2],
    pitches: [f64; 2],
    equipment: Option<&crate::equipment_motion::EquipmentContext>,
    intended_ids: [Option<&str>; 2],
) -> Option<[HandSolution; 2]> {
    pair_solution_mode(profile, tips, pitches, equipment, intended_ids, true)
}
pub(crate) fn pair_solution_mode(
    profile: &RigProfile,
    tips: [Vec3; 2],
    pitches: [f64; 2],
    equipment: Option<&crate::equipment_motion::EquipmentContext>,
    intended_ids: [Option<&str>; 2],
    refine: bool,
) -> Option<[HandSolution; 2]> {
    HAND_SEARCHES.into_iter().find_map(|search| {
        pair_search(
            profile,
            tips,
            pitches,
            equipment,
            intended_ids,
            false,
            search,
        )
        .or_else(|| {
            if refine {
                pair_search(
                    profile,
                    tips,
                    pitches,
                    equipment,
                    intended_ids,
                    true,
                    search,
                )
            } else {
                None
            }
        })
    })
}
fn pair_search(
    profile: &RigProfile,
    tips: [Vec3; 2],
    pitches: [f64; 2],
    equipment: Option<&crate::equipment_motion::EquipmentContext>,
    intended_ids: [Option<&str>; 2],
    refine: bool,
    search: HandSearch,
) -> Option<[HandSolution; 2]> {
    let candidates = |limb: usize| {
        let mut choices = Vec::new();
        let environment = crate::equipment_motion::HandEnvironment {
            equipment,
            intended_piece: intended_ids[limb],
        };
        for delta in crate::equipment_motion::PITCH_OFFSETS {
            for hand in hand_candidates_in(
                profile,
                limb,
                tips[limb],
                pitches[limb] + delta,
                search,
                environment,
            )
            .chain(
                refined_hand_candidates_in(
                    profile,
                    limb,
                    tips[limb],
                    pitches[limb] + delta,
                    search,
                    environment,
                )
                .take(if refine { 28 } else { 0 }),
            ) {
                let assessment = equipment.map(|ctx| {
                    crate::equipment_motion::assess_hand_to_limit(
                        profile,
                        limb,
                        &hand,
                        ctx,
                        intended_ids[limb],
                        MARGIN,
                    )
                });
                if assessment.is_some_and(|value| value.tool < MARGIN) {
                    continue;
                }
                let body = clearance::hand_clearance_to_limit(
                    profile,
                    limb,
                    &hand,
                    assessment.map_or(MARGIN, |value| value.body),
                );
                let cost = comfort_cost(profile, limb, tips[limb], &hand)
                    + clearance::body_penalty(body)
                    + 0.015 * delta * delta;
                choices.push((cost, hand));
            }
        }
        choices.sort_by(|a, b| a.0.total_cmp(&b.0));
        choices
    };
    let left = candidates(0);
    let right = candidates(1);
    let mut best: Option<(f64, [HandSolution; 2])> = None;
    for &(a, left) in &left {
        if best.as_ref().is_some_and(|(cost, _)| a >= *cost) {
            break;
        }
        for &(b, right) in &right {
            if best.as_ref().is_some_and(|(cost, _)| a + b >= *cost) {
                break;
            }
            if clearance::tool_pair_clearance(profile, &left, &right) >= MARGIN {
                let pair = clearance::pair_clearance(profile, &left, &right);
                let cost = a + b + clearance::body_penalty(pair.arms.min(pair.cross));
                if best.as_ref().is_none_or(|(current, _)| cost < *current) {
                    best = Some((cost, [left, right]));
                }
            }
        }
    }
    best.map(|(_, hands)| hands)
}
/// Ready tips occupy distinct small regions of the same head. This is a fixed
/// calibration probe, not random strike variation or a mutation of MIDI hits.
pub fn ready_pair(profile: &RigProfile, left: &KitPiece, right: &KitPiece) -> [Vec3; 2] {
    let observer =
        std::array::from_fn(|axis| (profile.roots[0][axis] + profile.roots[1][axis]) * 0.5);
    let target = |piece: &KitPiece| {
        let articulation = match piece.instrument {
            crate::model::Instrument::Crash => "crash",
            crate::model::Instrument::Ride => "outer",
            _ => "center",
        };
        crate::contact::target(piece, articulation, observer)
    };
    let mut tips = [target(left), target(right)];
    for tip in &mut tips {
        tip[1] += 0.035;
    }
    if left.id == right.id {
        let separation = (left.radius * 0.18).clamp(0.015, 0.035);
        let axis = crate::motion::sub(profile.roots[1], profile.roots[0]);
        let length = axis[0].hypot(axis[2]).max(1e-9);
        for coordinate in [0, 2] {
            tips[0][coordinate] -= separation * axis[coordinate] / length;
            tips[1][coordinate] += separation * axis[coordinate] / length;
        }
    }
    tips
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairCapability {
    pub left_piece_id: String,
    pub right_piece_id: String,
    pub status: &'static str,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub scope: &'static str,
    pub geometry_source: String,
    pub hand_target_checks: usize,
    pub pair_checks: usize,
    pub available_pairs: usize,
    pub required_pairs_available: bool,
    pub unresolved_required_pairs: Vec<String>,
    pub pairs: Vec<PairCapability>,
}
pub fn required_pairs(profile: &RigProfile, kit: &[KitPiece]) -> Vec<String> {
    if profile.hand_frames.is_none()
        || !kit
            .iter()
            .any(|p| p.instrument == crate::model::Instrument::Snare)
    {
        return Vec::new();
    }
    let ctx = crate::equipment_motion::EquipmentContext::for_kit(kit);
    required_pairs_with_equipment(profile, kit, ctx.as_deref())
}

/// Reuse the immutable geometry already routed for this exact fit candidate.
pub(crate) fn required_pairs_with_equipment(
    profile: &RigProfile,
    kit: &[KitPiece],
    ctx: Option<&crate::equipment_motion::EquipmentContext>,
) -> Vec<String> {
    required_pairs_mode(profile, kit, ctx, true)
}
pub(crate) fn required_pairs_mode(
    profile: &RigProfile,
    kit: &[KitPiece],
    ctx: Option<&crate::equipment_motion::EquipmentContext>,
    refine: bool,
) -> Vec<String> {
    if profile.hand_frames.is_none() {
        return Vec::new();
    }
    let Some(snare) = kit
        .iter()
        .find(|p| p.instrument == crate::model::Instrument::Snare)
    else {
        return Vec::new();
    };
    let mut missing = Vec::new();
    if pair_solution_mode(
        profile,
        ready_pair(profile, snare, snare),
        [0.0; 2],
        ctx,
        [Some(snare.id.as_str()); 2],
        refine,
    )
    .is_none()
    {
        missing.push("snare-ready".into());
    }
    if let Some(hat) = kit
        .iter()
        .find(|p| p.instrument == crate::model::Instrument::Hihat)
    {
        if pair_solution_mode(
            profile,
            ready_pair(profile, snare, hat),
            [0.0; 2],
            ctx,
            [Some(snare.id.as_str()), Some(hat.id.as_str())],
            refine,
        )
        .is_none()
        {
            missing.push("crossed-groove".into());
        }
    }
    let crashes: Vec<_> = kit
        .iter()
        .filter(|p| p.instrument == crate::model::Instrument::Crash)
        .take(2)
        .collect();
    if crashes.len() == 2 {
        let valid = [false, true].iter().any(|&swap| {
            let a = crashes[usize::from(swap)];
            let b = crashes[usize::from(!swap)];
            let ready = ready_pair(profile, a, b);
            // A raised pair alone does not prove that both sticks can contact
            // their surfaces simultaneously. Require the same hand assignment
            // at impact and ready; intermediate trajectories remain a separate
            // runtime check.
            [0.035, 0.0].into_iter().all(|lower| {
                let tips = ready.map(|tip| [tip[0], tip[1] - lower, tip[2]]);
                pair_solution_mode(
                    profile,
                    tips,
                    [0.0; 2],
                    ctx,
                    [Some(a.id.as_str()), Some(b.id.as_str())],
                    refine,
                )
                .is_some()
            })
        });
        if !valid {
            missing.push("dual-crash".into());
        }
    }
    missing
}
pub fn audit(profile: &RigProfile, kit: &[KitPiece]) -> Capabilities {
    let ctx = crate::equipment_motion::EquipmentContext::for_kit(kit);
    let targets: Vec<_> = kit
        .iter()
        .filter(|p| {
            !matches!(
                p.instrument,
                crate::model::Instrument::Kick
                    | crate::model::Instrument::PedalHat
                    | crate::model::Instrument::OpenHat
            )
        })
        .collect();
    let missing = required_pairs(profile, kit);
    let mut pairs = Vec::new();
    // The API accepts up to 128 kit entries. Bound this optional diagnostic work,
    // while canonical kits are fully enumerated. Counts disclose inspected scope.
    for left in targets.iter().take(16) {
        for right in targets.iter().take(16) {
            let tips = ready_pair(profile, left, right);
            let status = if profile.hand_frames.is_none() {
                "unmeasured"
            } else if pair_solution_with_equipment(
                profile,
                tips,
                [0.0; 2],
                ctx.as_deref(),
                [Some(left.id.as_str()), Some(right.id.as_str())],
            )
            .is_some()
            {
                "available"
            } else {
                "not-found"
            };
            pairs.push(PairCapability {
                left_piece_id: left.id.clone(),
                right_piece_id: right.id.clone(),
                status,
            });
        }
    }
    Capabilities {
        scope: "sampled-body-equipment-proxies",
        geometry_source: clearance::geometry_source(profile).into(),
        hand_target_checks: targets.len().min(16) * 2,
        pair_checks: pairs.len(),
        available_pairs: pairs.iter().filter(|p| p.status == "available").count(),
        required_pairs_available: missing.is_empty(),
        unresolved_required_pairs: missing,
        pairs,
    }
}

/// A no-MIDI reference pose uses the exact same dual-snare probe accepted by fit.
/// This is calibration, not a replacement for the source-driven performance.
pub fn ready_pose(profile: &RigProfile, kit: &[KitPiece]) -> Result<Vec<f32>, String> {
    profile.validate()?;
    let snare = kit
        .iter()
        .find(|p| p.instrument == crate::model::Instrument::Snare)
        .ok_or("스네어 기준 타점이 없습니다.")?;
    let ctx = crate::equipment_motion::EquipmentContext::for_kit(kit);
    let hands = pair_solution_with_equipment(
        profile,
        ready_pair(profile, snare, snare),
        [0.0; 2],
        ctx.as_deref(),
        [Some(snare.id.as_str()); 2],
    )
    .ok_or("현재 배치에서 충돌 여유가 있는 양손 준비 자세를 찾지 못했습니다.")?;
    let mut pose = Vec::with_capacity(crate::rig::RIG_POSE_FLOATS);
    let mut rotations = profile.contact_rotations;
    for limb in 0..4 {
        if limb < 2 {
            let hand = hands[limb];
            rotations[limb] = hand.rotation;
            for point in [profile.roots[limb], hand.middle, hand.end, hand.tip] {
                pose.extend(point.map(|v| v as f32));
            }
        } else {
            let id = if limb == 2 { "pedalHat" } else { "kick" };
            if let Some(piece) = kit.iter().find(|p| p.id == id) {
                rotations[limb] = crate::equipment::pedal_rotation(piece, rotations[limb], 0.);
            }
            let tip = kit
                .iter()
                .find(|p| p.id == id)
                .map_or(profile.rest_tips[limb], |p| p.position);
            let offset = profile.offset(limb, rotations[limb]);
            let (middle, end) = crate::motion::two_bone_lengths(
                profile.roots[limb],
                crate::motion::sub(tip, offset),
                profile.bend_poles[limb],
                profile.lengths[limb],
            );
            for point in [
                profile.roots[limb],
                middle,
                end,
                crate::motion::add(end, offset),
            ] {
                pose.extend(point.map(|v| v as f32));
            }
        }
    }
    for point in [profile.pelvis, profile.chest, profile.head] {
        pose.extend(point.map(|v| v as f32));
    }
    for q in rotations {
        pose.extend(q.map(|v| v as f32));
    }
    pose.extend([0.0, 0.0, 0.0, 1.0]);
    Ok(pose)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_anatomy_query_preserves_exhaustive_deficit_bits() {
        let data: serde_json::Value =
            serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
        let profile: RigProfile = serde_json::from_value(data["profile"].clone()).unwrap();
        for limb in 0..2 {
            let root = profile.roots[limb];
            let [upper, lower] = profile.lengths[limb];
            let forward = clearance::body_axes(&profile)[1];
            let ahead = |point| {
                crate::motion::sub(point, root)
                    .iter()
                    .zip(forward)
                    .map(|(a, b)| a * b)
                    .sum::<f64>()
            };
            for height in [0.60, 1.05, 1.6] {
                let target = [-0.25, height, 0.48];
                let query = AnatomicalQuery::new(&profile, limb, target);
                for step in -32..=32 {
                    let pitch = step as f64 * 0.02;
                    let hand = profile
                        .solve_hand_with_swivel(limb, target, pitch, pitch)
                        .unwrap();
                    let arm = arm_posture(&profile, limb, &hand);
                    let values = [
                        profile.wrist_deviation(limb, &hand) - MAX_WRIST_SWING,
                        arm.elevation
                            - (70. + 45. * elevation_allowance(&profile, limb, target))
                                .to_radians(),
                        55_f64.to_radians() - arm.elbow,
                        arm.elbow - MAX_ELBOW_ANGLE,
                        (-upper * 0.35 - ahead(hand.middle)) / upper,
                        (lower * 0.15 - ahead(hand.end)) / lower,
                    ];
                    let expected = values.into_iter().map(|v| v.max(0.).powi(2)).sum::<f64>()
                        + if hand.reachable { 0. } else { 1. };
                    assert_eq!(query.violation(&hand).to_bits(), expected.to_bits());
                }
            }
        }
    }

    #[test]
    fn exact_posture_boundaries_survive_roundoff_but_reject_real_excess() {
        let mut profile = RigProfile::primitive();
        profile.roots[0] = [-0.18, 1.2, 0.];
        profile.roots[1] = [0.18, 1.2, 0.];
        profile.lengths[0] = [0.30, 0.27];
        let frame = crate::rig::HandControlFrame {
            forearm: [0., 0., 1.],
            palm: [1., 0., 0.],
            desired_palm: [1., 0., 0.],
            palm_roll_range: None,
            palm_reference: None,
        };
        profile.hand_frames = Some([frame.clone(), frame]);
        let hand_at = |angle: f64, rearward_excess: f64| {
            let back = -profile.lengths[0][0] * 0.35 - rearward_excess;
            let middle = [
                -0.18,
                1.2 - (profile.lengths[0][0].powi(2) - back * back).sqrt(),
                back,
            ];
            let end = crate::motion::add(middle, [0., 0., profile.lengths[0][1]]);
            let rotation = [(angle * 0.5).sin(), 0., 0., (angle * 0.5).cos()];
            // Exercise the same numeric representation as a stored source pose.
            let rotation =
                serde_json::from_str::<[f64; 4]>(&serde_json::to_string(&rotation).unwrap())
                    .unwrap();
            HandSolution {
                middle,
                end,
                tip: crate::motion::add(end, profile.offset(0, rotation)),
                rotation,
                reachable: true,
            }
        };
        for hand in [
            hand_at(MAX_WRIST_SWING, 0.),
            hand_at(MAX_WRIST_SWING + 2. * f64::EPSILON, 0.),
            hand_at(MAX_WRIST_SWING + 1e-12, 0.),
            hand_at(0., 1e-15),
        ] {
            assert!(anatomical(&profile, 0, hand.tip, &hand));
            let cached = anatomical_violation(&profile, 0, hand.tip, &hand);
            assert!(cached < 1e-20);
            assert!(anatomical_violation_valid(cached));
        }
        for excess in [1e-9, 1e-6] {
            for hand in [hand_at(MAX_WRIST_SWING + excess, 0.), hand_at(0., excess)] {
                assert!(!anatomical(&profile, 0, hand.tip, &hand));
                let cached = anatomical_violation(&profile, 0, hand.tip, &hand);
                assert!(cached > 0.);
                assert!(!anatomical_violation_valid(cached));
            }
        }
        let unreachable = HandSolution {
            reachable: false,
            ..hand_at(0., 0.)
        };
        assert!(!anatomical(&profile, 0, unreachable.tip, &unreachable));
        let nonfinite = HandSolution {
            middle: [f64::NAN, 0., 0.],
            ..hand_at(0., 0.)
        };
        assert!(!anatomical(&profile, 0, nonfinite.tip, &nonfinite));
        for malformed in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY, -1.] {
            assert!(!anatomical_violation_valid(malformed));
        }
    }
    #[test]
    fn anatomical_forward_limits_follow_the_body_instead_of_world_z() {
        let mut p = RigProfile::primitive();
        p.torso_pivot = Some([0., 1., 0.]);
        p.roots[0] = [-0.18, 1.2, 0.];
        p.roots[1] = [0.18, 1.2, 0.];
        p.lengths[0] = [0.30, 0.27];
        let neutral = HandSolution {
            middle: [-0.23, 0.905, 0.02],
            end: [-0.15, 0.93, 0.29],
            tip: [-0.15, 0.93, 0.60],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        assert!(anatomical(&p, 0, neutral.tip, &neutral));
        let rear = HandSolution {
            end: [-0.15, 0.93, -0.10],
            tip: [-0.15, 0.93, 0.21],
            ..neutral
        };
        assert!(!anatomical(&p, 0, rear.tip, &rear));
        for h in [neutral, rear] {
            let expected = anatomical_violation(&p, 0, h.tip, &h);
            for yaw in [-2.4_f64, -1.4, 0.6, 1.4, 2.4] {
                let q = [0., (yaw * 0.5).sin(), 0., (yaw * 0.5).cos()];
                let pivot = p.torso_pivot.unwrap();
                let turn = |v| {
                    crate::motion::add(pivot, crate::rig::rotate(q, crate::motion::sub(v, pivot)))
                };
                let turned = p.turned(yaw);
                let hand = HandSolution {
                    middle: turn(h.middle),
                    end: turn(h.end),
                    tip: turn(h.tip),
                    rotation: q,
                    ..h
                };
                let got = anatomical_violation(&turned, 0, hand.tip, &hand);
                assert!(
                    (got - expected).abs() < 1e-10,
                    "yaw {yaw}: {got} vs {expected}"
                );
            }
        }
    }
    #[test]
    fn dual_crash_retains_full_fallback_when_arm_preserving_pair_is_unavailable() {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
        let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
        let kit: Vec<KitPiece> = serde_json::from_value(fixture["kit"].clone()).unwrap();
        let ctx = crate::equipment_motion::EquipmentContext::for_kit(&kit).unwrap();
        let crashes: Vec<_> = kit
            .iter()
            .filter(|piece| piece.instrument == crate::model::Instrument::Crash)
            .collect();
        let ready = ready_pair(&profile, crashes[0], crashes[1]);
        let ids = [Some(crashes[0].id.as_str()), Some(crashes[1].id.as_str())];
        let mut needed_fallback = 0;
        for lower in [0.035, 0.] {
            let tips = ready.map(|tip| crate::motion::sub(tip, [0., lower, 0.]));
            let preserving = pair_search(
                &profile,
                tips,
                [0.; 2],
                Some(&ctx),
                ids,
                true,
                HandSearch::PreserveArm,
            );
            let full = pair_search(
                &profile,
                tips,
                [0.; 2],
                Some(&ctx),
                ids,
                true,
                HandSearch::Full,
            );
            let selected = pair_solution_with_equipment(&profile, tips, [0.; 2], Some(&ctx), ids);
            if preserving.is_none() && full.is_some() {
                needed_fallback += 1;
                let hands =
                    selected.expect("the arm-first priority must retain the existing fallback");
                for (limb, hand) in hands.iter().enumerate() {
                    assert!(anatomical(&profile, limb, tips[limb], hand));
                    assert!(profile.hand_orientation_policy_valid(limb, hand.rotation));
                    assert!(
                        crate::equipment_motion::tool_clearance(
                            &profile, limb, hand, &ctx, ids[limb]
                        ) >= MARGIN
                    );
                }
                assert!(clearance::tool_pair_clearance(&profile, &hands[0], &hands[1]) >= MARGIN);
            }
        }
        assert!(
            needed_fallback > 0,
            "the fixture must exercise the second frontier"
        );
    }
    #[test]
    fn measured_clothing_does_not_remove_anatomical_contact_candidates() {
        let mut p = RigProfile::primitive();
        for i in 0..2 {
            p.roots[i] = [if i == 0 { -0.19 } else { 0.19 }, 1.235, 0.06];
            p.lengths[i] = [0.3, 0.27];
            p.grip_offsets[i] = [0.; 3];
            p.tip_offsets[i] = [0., 0., 0.31];
            p.contact_rotations[i] = [0., 0., 0., 1.];
        }
        let frame = crate::rig::HandControlFrame {
            forearm: [0., 0., 1.],
            palm: [0., 1., 0.],
            desired_palm: [0., 1., 0.],
            palm_roll_range: None,
            palm_reference: None,
        };
        p.hand_frames = Some([frame.clone(), frame]);
        let target = [-0.2, 0.95, 0.55];
        let before: Vec<_> = hand_candidates(&p, 0, target, 0.).collect();
        assert!(!before.is_empty());
        p.body_geometry = Some(
            serde_json::from_value(serde_json::json!({
                "version":1,"source":"mesh-estimate","sampleCount":100,
                "torso":{"center":[0.,1.,0.2],"halfExtents":[0.4,0.4,0.4]},
                "armRadii":[[0.2,0.2],[0.2,0.2]],"handRadii":[0.2,0.2]
            }))
            .unwrap(),
        );
        let after: Vec<_> = hand_candidates(&p, 0, target, 0.).collect();
        assert_eq!(after.len(), before.len());
        for (a, b) in after.iter().zip(before) {
            assert_eq!(a.middle, b.middle);
            assert_eq!(a.end, b.end);
            assert!(clearance::hand_clearance(&p, 0, a) < 0.);
            assert!(anatomical(&p, 0, target, a));
            assert!((crate::motion::distance(p.roots[0], a.middle) - p.lengths[0][0]).abs() < 1e-9);
            assert!((crate::motion::distance(a.middle, a.end) - p.lengths[0][1]).abs() < 1e-9);
        }
        assert!(hand_candidates(&p, 0, [-0.2, 0.95, 3.], 0.)
            .next()
            .is_none());
    }

    #[test]
    fn relaxed_low_target_is_preferred_without_banning_high_accents() {
        let mut p = RigProfile::primitive();
        p.roots[0] = [0.0, 1.2, 0.0];
        p.roots[1] = [0.38, 1.2, 0.0];
        p.lengths[0] = [0.3, 0.27];
        let low = HandSolution {
            middle: [0.0, 0.9, 0.0],
            end: [0.0, 0.9, 0.27],
            tip: [0.0, 0.9, 0.58],
            rotation: [0.0, 0.0, 0.0, 1.0],
            reachable: true,
        };
        let high = HandSolution {
            middle: [-0.3, 1.2, 0.0],
            end: [-0.3, 0.93, 0.0],
            ..low
        };
        assert!(comfort_cost(&p, 0, low.tip, &low) < comfort_cost(&p, 0, low.tip, &high));
        assert!(anatomical(&p, 0, low.tip, &low));
        assert!(!anatomical(&p, 0, low.tip, &high));
        // A deliberate cymbal accent may elevate the upper arm; the same
        // raised arm must not become the normal low-snare ready posture.
        let forward_high = HandSolution {
            end: [-0.3, 1.2, 0.27],
            ..high
        };
        assert!(anatomical(&p, 0, [0.0, 1.4, 0.58], &forward_high));
    }
    #[test]
    fn comfort_is_dimensionless_and_reflection_invariant() {
        let p = RigProfile::primitive();
        let hand = HandSolution {
            middle: [-0.3, 0.95, 0.1],
            end: [-0.3, 0.95, 0.37],
            tip: [-0.3, 0.95, 0.68],
            rotation: [0.0, 0.0, 0.0, 1.0],
            reachable: true,
        };
        let cost = comfort_cost(&p, 0, hand.tip, &hand);
        let mut scaled = p.clone();
        scaled.roots = p.roots.map(|v| v.map(|x| x * 0.7));
        scaled.lengths = p.lengths.map(|v| v.map(|x| x * 0.7));
        let small = HandSolution {
            middle: hand.middle.map(|x| x * 0.7),
            end: hand.end.map(|x| x * 0.7),
            tip: hand.tip.map(|x| x * 0.7),
            ..hand
        };
        assert!((cost - comfort_cost(&scaled, 0, small.tip, &small)).abs() < 1e-12);
        let mirror = |v: Vec3| [-v[0], v[1], v[2]];
        let reflected = HandSolution {
            middle: mirror(hand.middle),
            end: mirror(hand.end),
            tip: mirror(hand.tip),
            ..hand
        };
        assert!((cost - comfort_cost(&p, 1, reflected.tip, &reflected)).abs() < 1e-12);
    }
}
