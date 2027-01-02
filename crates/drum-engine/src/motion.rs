use crate::interpretation::{normalize_legacy, validate_interpretation};
use crate::model::*;
use crate::rig::{pitch_rotation, RigProfile, RIG_POSE_FLOATS};
use std::f64::consts::PI;

#[path = "arm_continuity.rs"]
mod arm_continuity;
#[path = "body_phrase.rs"]
mod body_phrase;
#[path = "clearance_arc.rs"]
mod clearance_arc;
#[path = "equipment_rounds.rs"]
mod equipment_rounds;
use equipment_rounds::EquipmentRounds;
#[path = "forearm_roll.rs"]
mod forearm_roll;
#[path = "grip_transfer.rs"]
mod grip_transfer;
#[path = "hand_recovery.rs"]
mod hand_recovery;
#[cfg(test)]
#[path = "motion_inspection_tests.rs"]
mod inspection_tests;
#[path = "prepared.rs"]
mod prepared;
#[path = "ready_pose.rs"]
mod ready_pose;
#[path = "rebound_path.rs"]
mod rebound_path;
#[path = "snare_roll.rs"]
mod snare_roll;
#[path = "sticking.rs"]
mod sticking;
#[path = "stroke_technique.rs"]
mod technique;
#[path = "tool_pair_path.rs"]
mod tool_pair_path;
#[path = "motion_transfer.rs"]
pub(crate) mod transfer;
pub(crate) const PLANNER_VERSION: &str = "phrase-beam-8-beat-horizon-24-posture-v79";
pub(crate) const MAX_GRIP_SLICES: usize = 5;

// Rig calibration is independent of any Three.js object/bone names.
pub const ARM_ROOTS: [Vec3; 2] = [[-0.22, 1.35, -0.10], [0.22, 1.35, -0.10]];
pub const LEG_ROOTS: [Vec3; 2] = [[-0.14, 0.71, -0.15], [0.14, 0.71, -0.15]];
pub const STICK_VECTOR: Vec3 = [0.0, -0.09, 0.30];
const TOE_VECTOR: Vec3 = [0.0, 0.0, 0.20];
const BONE_LENGTH: f64 = 0.43;
const MIN_INTERVAL: f64 = 0.045;
const MAX_TIP_SPEED: f64 = 12.0;

pub fn add(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
pub fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn mul(a: Vec3, n: f64) -> Vec3 {
    [a[0] * n, a[1] * n, a[2] * n]
}
fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
pub fn distance(a: Vec3, b: Vec3) -> f64 {
    dot(sub(a, b), sub(a, b)).sqrt()
}
fn normalized(a: Vec3) -> Vec3 {
    let length = dot(a, a).sqrt();
    if length < 1e-10 {
        [0.0, 1.0, 0.0]
    } else {
        mul(a, 1.0 / length)
    }
}
fn lerp(a: Vec3, b: Vec3, t: f64) -> Vec3 {
    add(mul(a, 1.0 - t), mul(b, t))
}
pub(crate) fn smooth(t: f64) -> f64 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

#[derive(Default)]
struct PostureSummary {
    failures: usize,
    first: Option<f64>,
    counts: [usize; 2],
    worst: [f64; 2],
}

impl PostureSummary {
    fn observe(
        &mut self,
        time: f64,
        turned: &RigProfile,
        policy: &RigProfile,
        hands: [Option<crate::rig::HandSolution>; 2],
    ) {
        let mut failed = [false; 2];
        for (limb, hand) in hands.into_iter().enumerate() {
            let Some(hand) = hand else {
                failed[0] = true;
                self.worst[0] = f64::INFINITY;
                continue;
            };
            let error = crate::posture::anatomical_violation(turned, limb, hand.tip, &hand);
            if !crate::posture::anatomical_violation_valid(error) {
                failed[0] = true;
                self.worst[0] = self.worst[0].max(error.sqrt());
            }
            if !policy.hand_orientation_policy_valid(limb, hand.rotation) {
                failed[1] = true;
                self.worst[1] =
                    self.worst[1].max(policy.hand_orientation_policy_deficit(limb, hand.rotation));
            }
        }
        if failed[0] || failed[1] {
            self.failures += 1;
            self.first.get_or_insert(time);
            self.counts[0] += usize::from(failed[0]);
            self.counts[1] += usize::from(failed[1]);
        }
    }
}

fn pose_hands(pose: &[f32]) -> [crate::rig::HandSolution; 2] {
    std::array::from_fn(|limb| {
        let at = limb * 12;
        let q = 57 + limb * 4;
        let p = |i: usize| [pose[i] as f64, pose[i + 1] as f64, pose[i + 2] as f64];
        crate::rig::HandSolution {
            middle: p(at + 3),
            end: p(at + 6),
            tip: p(at + 9),
            rotation: std::array::from_fn(|i| pose[q + i] as f64),
            reachable: true,
        }
    })
}

pub fn rest_tip(limb: usize) -> Vec3 {
    match limb {
        0 => [-0.28, 1.06, 0.40],
        1 => [0.28, 1.06, 0.40],
        2 => [-0.22, 0.105, 0.55],
        _ => [0.20, 0.105, 0.62],
    }
}

fn reachable(limb: usize, tip: Vec3) -> bool {
    let (root, offset) = if limb < 2 {
        (ARM_ROOTS[limb], STICK_VECTOR)
    } else {
        (LEG_ROOTS[limb - 2], TOE_VECTOR)
    };
    distance(root, sub(tip, offset)) <= BONE_LENGTH * 2.0 - 0.0001
}

fn preferred_limb(instrument: Instrument) -> usize {
    use Instrument::*;
    match instrument {
        Kick => 3,
        PedalHat => 2,
        Snare | TomHigh | Crash => 0,
        _ => 1,
    }
}

/// Feet live on the kit's pedal contacts, including songs with no pedal notes.
/// A profile-only fallback supports authored plans without a complete kit.
fn pedal_contact(plan: &PerformancePlan, profile: &RigProfile, limb: usize) -> Vec3 {
    let instrument = if limb == 2 {
        Instrument::PedalHat
    } else {
        Instrument::Kick
    };
    plan.kit
        .iter()
        .find(|piece| piece.instrument == instrument)
        .map_or(profile.rest_tips[limb], |piece| piece.position)
}

fn profile_contact_reachable(
    profile: &RigProfile,
    limb: usize,
    hit: &Hit,
    equipment: Option<&crate::equipment_motion::EquipmentContext>,
    kit: &[KitPiece],
) -> bool {
    if limb >= 2 {
        if let Some(piece) = kit.iter().find(|piece| piece.id == hit.piece_id) {
            let rotation =
                crate::equipment::pedal_rotation(piece, profile.contact_rotations[limb], 0.);
            let ankle = sub(hit.target, profile.offset(limb, rotation));
            let d = distance(profile.roots[limb], ankle);
            let [a, b] = profile.lengths[limb];
            return d >= (a - b).abs() + 1e-5 && d <= a + b - 1e-4;
        }
    }
    if limb < 2 && equipment.is_some() && profile.hand_frames.is_some() {
        crate::contact_feasibility::hand_probe_fits(
            profile,
            limb,
            hit.target,
            equipment,
            Some(&hit.piece_id),
        )
    } else {
        // Legacy unmeasured kits do not prepare an equipment pitch track.
        profile.reachable(limb, hit.target)
    }
}

#[derive(Clone, Copy)]
struct LimbState {
    time: f64,
    target: Vec3,
    last: Option<usize>,
}

impl LimbState {
    fn struck(index: usize, hit: &Hit) -> Self {
        Self {
            time: hit.time,
            target: hit.target,
            last: Some(index),
        }
    }
}

/// A short, quiet snare roll uses the small rebound already routed for
/// same-target repeats. Require an actual intervening opposite-hand stroke
/// in this candidate so a free-standing double cannot claim the exception.
fn roll_rebound(limb: usize, states: &[LimbState; 4], hits: &[Hit], hit: &Hit) -> bool {
    if limb >= 2 || hit.time - states[limb].time < 0.035 - 1e-9 {
        return false;
    }
    let Some(previous) = states[limb].last else {
        return false;
    };
    let Some(other) = states[1 - limb].last else {
        return false;
    };
    let between = &hits[other];
    between.time - states[limb].time >= 0.012 - 1e-9
        && hit.time - between.time >= 0.012 - 1e-9
        && hits[previous].target == hit.target
        && distance(between.target, hit.target) <= 2. * snare_roll::MAX_OFFSET + 1e-9
        && [&hits[previous], between, hit]
            .iter()
            .all(|h| snare_roll::quiet_center(h) && h.piece_id == hit.piece_id)
}

#[derive(Clone)]
struct Candidate {
    states: [LimbState; 4],
    choices: Vec<Option<usize>>,
    history: sticking::History,
    unresolved: usize,
    unwitnessed_body_contacts: usize,
    role_changes: usize,
    cost: f64,
}

impl Candidate {
    fn compare(&self, other: &Self) -> std::cmp::Ordering {
        // Keep feasible source events first. Prefer a complete ordinary-body
        // witness over an unwitnessed cross-body contact, then retain groove
        // ownership ahead of distance/sticking preferences. A bounded witness
        // miss never turns the only available hand into a dropped source hit.
        self.unresolved
            .cmp(&other.unresolved)
            .then_with(|| {
                self.unwitnessed_body_contacts
                    .cmp(&other.unwitnessed_body_contacts)
            })
            .then_with(|| self.role_changes.cmp(&other.role_changes))
            .then_with(|| self.cost.total_cmp(&other.cost))
            .then_with(|| self.choices.cmp(&other.choices))
    }
}

fn assignment_cost(
    limb: usize,
    hit: &Hit,
    states: &[LimbState; 4],
    hits: &[Hit],
    contact_reachable: bool,
    preferred: usize,
) -> Option<f64> {
    if !contact_reachable {
        return None;
    }
    let state = states[limb];
    let dt = hit.time - state.time;
    let dist = distance(state.target, hit.target);
    if dist > MAX_TIP_SPEED * dt
        || (dt < MIN_INTERVAL - 1e-9 && !roll_rebound(limb, states, hits, hit))
    {
        return None;
    }
    let preference = if preferred == limb {
        0.0
    } else if matches!(
        hit.instrument,
        Instrument::Hihat | Instrument::OpenHat | Instrument::Ride | Instrument::Crash
    ) {
        0.65
    } else {
        0.3
    };
    // The hard speed ceiling only rules out impossible assignments. Below it,
    // a short, fast cross-kit transfer should still lose to an available hand
    // with time to prepare. This scale is an engineering preference, not a
    // measured physiological limit or a change to the source event time.
    let transfer_effort = if limb < 2 {
        (dist / dt / 3.0).powi(2)
    } else {
        0.0
    };
    Some(preference + dist * 0.6 + 0.02 / dt.min(2.0) + transfer_effort)
}

/// Receding-horizon beam search spans up to 24 events / two local quarter notes,
/// bounded to 0.35–1.2 seconds. Sticking candidates include both lead hands.
/// Future hits consume limbs in each candidate, unlike independent forecasts.
/// Commit only the current simultaneous group; original timestamps never move.
pub fn assign(plan: &mut PerformancePlan) {
    assign_for_profile(plan, None);
}

/// Two nearly simultaneous hits can both be reachable only by the same hand.
/// For an isolated tom pair or tom/cymbal pair, move only the nearer tom
/// contact toward the free hand. Keep cymbal sectors and source timing.
fn paired_hand_contacts(
    plan: &mut PerformancePlan,
    profile: &RigProfile,
    equipment: &crate::equipment_motion::EquipmentContext,
) {
    use Instrument::*;
    let hands: Vec<_> = plan
        .hits
        .iter()
        .enumerate()
        .filter(|(_, h)| !matches!(h.instrument, Kick | PedalHat))
        .map(|(i, h)| (i, h.time))
        .collect();
    // Many measures repeat the same contacts. Bound the expensive hand and
    // body probes by distinct measured points, independently of song length.
    let mut reachable = std::collections::BTreeMap::new();
    let mut adjusted = std::collections::BTreeMap::new();
    for group in hands.chunk_by(|a, b| b.1 - a.1 < MIN_INTERVAL - 1e-9) {
        let &[(a, _), (b, _)] = group else { continue };
        let is_tom = |h: &Hit| matches!(h.instrument, TomLow | TomMid | TomHigh);
        let (first, second) = (&plan.hits[a], &plan.hits[b]);
        let pair = is_tom(first) && is_tom(second);
        let cymbal = |h: &Hit| matches!(h.instrument, Ride | Crash | Hihat | OpenHat);
        let hat = |h: &Hit| matches!(h.instrument, Hihat | OpenHat);
        let ride_crash = matches!(
            (first.instrument, second.instrument),
            (Ride, Crash) | (Crash, Ride)
        );
        // A left-side crash pickup has its own alternating sticking.
        // Only open the span if the other cymbal is beyond the right shoulder.
        let opposite = |h: &Hit| {
            h.instrument == Ride
                || h.instrument == Crash
                    && dot(
                        sub(h.target, profile.roots[1]),
                        sub(profile.roots[1], profile.roots[0]),
                    ) > 0.
        };
        let wide = (hat(first) && opposite(second) || hat(second) && opposite(first))
            && dot(
                sub(first.target, second.target),
                sub(profile.roots[1], profile.roots[0]),
            ) * if hat(first) { -1. } else { 1. }
                > 0.;
        let double_crash = first.instrument == Crash
            && second.instrument == Crash
            && first.piece_id == second.piece_id
            && first.time_us == second.time_us
            && first.target == second.target
            && first.articulation == "crash"
            && second.articulation == "crash";
        if !(pair
            || double_crash
            || wide
            || ride_crash
            || is_tom(first) && cymbal(second)
            || is_tom(second) && cymbal(first))
            || first.piece_id == second.piece_id && !double_crash
            || [first, second].iter().any(|h| {
                (is_tom(h) && h.articulation != "center")
                    || plan.hand_overrides.contains_key(&h.source_event_id)
            })
        {
            continue;
        }
        let mut hands_for = |h: &Hit| {
            *reachable
                .entry((h.piece_id.clone(), h.target.map(f64::to_bits)))
                .or_insert_with(|| {
                    std::array::from_fn::<_, 2, _>(|hand| {
                        profile_contact_reachable(profile, hand, h, Some(equipment), &plan.kit)
                    })
                })
        };
        // Two sticks cannot occupy one point. Keep the same cymbal and
        // playing radius, separating the contacts along the measured bow.
        if double_crash {
            if let Some(piece) = plan
                .kit
                .iter()
                .find(|p| p.id == first.piece_id && p.geometry.is_some())
            {
                let [right, _] = crate::clearance::body_axes(profile);
                let mid = mul(add(profile.roots[0], profile.roots[1]), 0.5);
                for spread in [0.22, 0.35, 0.12] {
                    let points = [-spread, spread].map(|offset| {
                        crate::contact::target(piece, "crash", add(mid, mul(right, offset)))
                    });
                    if distance(points[0], points[1]) >= 0.04
                        && points.iter().enumerate().all(|(hand, &target)| {
                            let mut trial = first.clone();
                            trial.target = target;
                            crate::contact::valid_target(piece, target) && hands_for(&trial)[hand]
                        })
                    {
                        plan.hits[a].target = points[0];
                        plan.hits[b].target = points[1];
                        break;
                    }
                }
            }
            continue;
        }
        // When ride and crash are both outside the same shoulder, the
        // opposite hand needs the nearer diagonal sector of the crash.
        if ride_crash {
            let (ride, crash, index) = if first.instrument == Ride {
                (first, second, b)
            } else {
                (second, first, a)
            };
            let [right, forward] = crate::clearance::body_axes(profile);
            let mid = mul(add(profile.roots[0], profile.roots[1]), 0.5);
            let outer = dot(sub(ride.target, mid), right);
            let inner = dot(sub(crash.target, mid), right) * outer.signum();
            let hand = usize::from(outer < 0.);
            if inner > 0.18 && inner < outer.abs() && hands_for(ride)[1 - hand] {
                if let Some(piece) = plan
                    .kit
                    .iter()
                    .find(|p| p.id == crash.piece_id && p.geometry.is_some())
                {
                    let observer = sub(sub(piece.position, mul(right, outer.signum())), forward);
                    let mut trial = crash.clone();
                    trial.target = crate::contact::target(piece, &trial.articulation, observer);
                    if crate::contact::valid_target(piece, trial.target) && hands_for(&trial)[hand]
                    {
                        plan.hits[index].target = trial.target;
                    }
                }
            }
            continue;
        }
        let available = hands_for(first);
        let offhand = if wide {
            let (left, right) = if hat(first) {
                (first, second)
            } else {
                (second, first)
            };
            if hands_for(left)[0] || !hands_for(right)[1] {
                continue;
            }
            0
        } else {
            if available != hands_for(second) || available[0] == available[1] {
                continue;
            }
            usize::from(available[0])
        };
        // An open-handed hat stroke can free the crossed hand for the tom.
        // Rotate around the bow, preserving its articulation and pedal offset.
        let plate = if hat(first) { a } else { b };
        if matches!(plan.hits[plate].instrument, Hihat | OpenHat) {
            let hat = &plan.hits[plate];
            let Some(piece) = plan
                .kit
                .iter()
                .find(|p| p.id == hat.piece_id && p.geometry.is_some())
            else {
                continue;
            };
            let [right, forward] = crate::clearance::body_axes(profile);
            let side = mul(right, if offhand == 0 { -1. } else { 1. });
            let shoulders = mul(add(profile.roots[0], profile.roots[1]), 0.5);
            let opening = sub(
                hat.target,
                crate::contact::target(piece, &hat.articulation, shoulders),
            );
            let mut trial = hat.clone();
            for depth in [1.25, 3_f64.sqrt(), -0.5, 0.] {
                let observer = add(add(piece.position, side), mul(forward, depth));
                trial.target = add(
                    crate::contact::target(piece, &hat.articulation, observer),
                    opening,
                );
                if crate::contact::valid_target(piece, trial.target) && hands_for(&trial)[offhand] {
                    plan.hits[plate].target = trial.target;
                    break;
                }
            }
            continue;
        }
        // In a two-tom chord, give the free hand the head on its side of
        // the pair. Use the shoulder axis even on rotated or mirrored kits.
        let tom = if pair {
            let toward = sub(profile.roots[offhand], profile.roots[1 - offhand]);
            if dot(sub(first.target, second.target), toward) >= 0. {
                a
            } else {
                b
            }
        } else if is_tom(first) {
            a
        } else {
            b
        };
        let hit = &plan.hits[tom];
        let key = (hit.piece_id.clone(), offhand, pair);
        let target = adjusted.entry(key).or_insert_with(|| {
            let piece = plan
                .kit
                .iter()
                .find(|p| p.id == hit.piece_id && p.geometry.is_some())?;
            let (center, normal, radius) = crate::contact::surface(piece);
            let shoulder = profile.roots[offhand];
            let in_plane = |v| normalized(sub(v, mul(normal, dot(normal, v))));
            let direction = normalized(add(
                in_plane(sub(shoulder, profile.roots[1 - offhand])),
                in_plane(sub(shoulder, center)),
            ));
            let fractions: &[f64] = if pair {
                &[0.35, 0.55, 0.70, 0.80, 0.90]
            } else {
                &[0.90]
            };
            let mut candidate = hit.clone();
            for &fraction in fractions {
                candidate.target = add(center, mul(direction, radius * fraction));
                if crate::contact::valid_target(piece, candidate.target)
                    && profile_contact_reachable(
                        profile,
                        offhand,
                        &candidate,
                        Some(equipment),
                        &plan.kit,
                    )
                    && (!pair
                        || crate::contact_feasibility::has_clear_body_approach(
                            profile,
                            offhand,
                            candidate.target,
                            Some(equipment),
                            Some(&piece.id),
                        ))
                {
                    return Some(candidate.target);
                }
            }
            None
        });
        if let Some(point) = *target {
            plan.hits[tom].target = point;
        }
    }
}

// The compact kit represents some distinct Songsterr voices with one
// surface. Share one physical stroke for exact unisons on that surface.
// Keep every event, including sound, controls and source identity.
pub(super) fn contact_layers(plan: &PerformancePlan) -> Vec<Option<usize>> {
    use Instrument::*;
    let mut layers = vec![None; plan.hits.len()];
    if plan.mapping_profile != crate::interpretation::MappingProfile::SongsterrDownloader {
        return layers;
    }
    let mut start = 0;
    for group in plan.hits.chunk_by(|a, b| a.time_us == b.time_us) {
        let offset = start;
        start += group.len();
        if !(2..=32).contains(&group.len()) {
            continue;
        }
        let hands = group
            .iter()
            .enumerate()
            .filter(|(_, h)| !matches!(h.instrument, Kick | PedalHat));
        let count = hands.clone().count();
        let mut pair = hands.filter(|(_, h)| match count {
            2 => matches!(h.instrument, TomHigh | TomMid | TomLow),
            3 => matches!(h.instrument, Hihat | OpenHat),
            _ => false,
        });
        let (Some((i, a)), Some((j, b)), None) = (pair.next(), pair.next(), pair.next()) else {
            continue;
        };
        let tom = count == 2
            && a.instrument == b.instrument
            && a.piece_id == b.piece_id
            && a.articulation == "center"
            && b.articulation == "center";
        let hat = count == 3
            && a.instrument != b.instrument
            && matches!(
                (a.articulation.as_str(), b.articulation.as_str()),
                ("closed", "open") | ("open", "closed")
            );
        if (tom || hat)
            && a.note != b.note
            && a.track == b.track
            && a.channel == b.channel
            && a.tick == b.tick
            && a.target == b.target
            && a.velocity == b.velocity
            && [a, b]
                .iter()
                .all(|h| !plan.hand_overrides.contains_key(&h.source_event_id))
        {
            layers[offset + j] = Some(offset + i);
        }
    }
    layers
}

/// Keep a floor-tom rebound away from the shoulder plane when the next
/// stroke goes up to a cymbal. Bias the center into the forward, inside
/// quadrant of the measured head. The layout may be rotated or mirrored.
fn prepare_tom_release(
    plan: &mut PerformancePlan,
    p: &RigProfile,
    equipment: &crate::equipment_motion::EquipmentContext,
) {
    use Instrument::*;
    let [right, forward] = crate::clearance::body_axes(p);
    let mid = mul(add(p.roots[0], p.roots[1]), 0.5);
    let mut cache = std::collections::BTreeMap::new();
    let hands: Vec<_> = plan
        .hits
        .iter()
        .enumerate()
        .filter(|(_, h)| !matches!(h.instrument, Kick | PedalHat))
        .map(|(i, _)| i)
        .collect();
    let mut chords = hands
        .chunk_by(|&a, &b| plan.hits[a].time_us == plan.hits[b].time_us)
        .peekable();
    let mut changes = Vec::new();
    while let Some(chord) = chords.next() {
        let Some(&next) = chords.peek() else {
            break;
        };
        let gap = plan.hits[next[0]].time - plan.hits[chord[0]].time;
        // A spaced single ride or hat has room for a regular return.
        // Reserve the longer window for a crash or a two-hand accent.
        let window = if next.len() == 1 && plan.hits[next[0]].instrument != Crash {
            0.15
        } else {
            0.2
        };
        if !(MIN_INTERVAL..=window).contains(&gap)
            || !next
                .iter()
                .any(|&i| matches!(plan.hits[i].instrument, Hihat | OpenHat | Crash | Ride))
            || chord.iter().chain(next).any(|&i| {
                plan.hand_overrides
                    .contains_key(&plan.hits[i].source_event_id)
            })
        {
            continue;
        }
        for &i in chord {
            let h = &plan.hits[i];
            if h.instrument != TomLow || h.articulation != "center" {
                continue;
            }
            let Some(piece) = plan
                .kit
                .iter()
                .find(|k| k.id == h.piece_id && k.geometry.is_some())
            else {
                continue;
            };
            let (center, normal, radius) = crate::contact::surface(piece);
            if distance(h.target, center) > 1e-6 {
                continue;
            }
            let target = cache.entry(&piece.id).or_insert_with(|| {
                let side = dot(sub(center, mid), right);
                let hand = usize::from(side > 0.);
                if dot(sub(center, p.roots[hand]), right) * side.signum() <= 0. {
                    return None;
                }
                let bias = mul(
                    sub(forward, mul(right, side.signum())),
                    0.4 * std::f64::consts::FRAC_1_SQRT_2,
                );
                let point = add(
                    center,
                    mul(sub(bias, mul(normal, dot(normal, bias))), radius),
                );
                (crate::contact::valid_target(piece, point)
                    && crate::contact_feasibility::has_clear_body_approach(
                        p,
                        hand,
                        point,
                        Some(equipment),
                        Some(&piece.id),
                    ))
                .then_some(point)
            });
            if let Some(point) = *target {
                changes.push((i, point));
            }
        }
    }
    for (i, target) in changes {
        plan.hits[i].target = target;
    }
}

fn assign_for_profile(plan: &mut PerformancePlan, profile: Option<&RigProfile>) {
    let mut states = std::array::from_fn(|limb| LimbState {
        time: -PRE_ROLL,
        last: None,
        target: profile.map_or_else(
            || rest_tip(limb),
            |p| {
                if limb >= 2 {
                    pedal_contact(plan, p, limb)
                } else {
                    p.rest_tips[limb]
                }
            },
        ),
    });
    let equipment = crate::equipment_motion::EquipmentContext::for_kit(&plan.kit);
    let mut contexts = sticking::contexts(plan);
    if let (Some(p), Some(eq)) = (
        profile.filter(|p| p.hand_frames.is_some()),
        equipment.as_deref(),
    ) {
        paired_hand_contacts(plan, p, eq);
        prepare_tom_release(plan, p, eq);
        sticking::hat_pickups(plan, p, eq, &mut contexts);
        sticking::floor_tom_exits(plan, p, eq, &mut contexts);
    }
    let shoulders = profile.map_or(ARM_ROOTS, |p| [p.roots[0], p.roots[1]]);
    sticking::route_accents(
        plan,
        normalized(sub(shoulders[1], shoulders[0])),
        &mut contexts,
    );
    // Reach/clearance depends on the physical contact and body, not the current
    // beam history. Cache it before expanding candidates so wrist solving does
    // not multiply with every lookahead branch.
    let mut contacts = std::collections::BTreeMap::new();
    let contact_checks: Vec<([bool; 4], [f64; 2], [bool; 2])> = plan
        .hits
        .iter()
        .map(|hit| {
            let mut clearance = [0.0; 2];
            let mut body_witnesses = [true; 2];
            let valid = std::array::from_fn(|limb| {
                let allowed = match hit.instrument {
                    Instrument::Kick => limb == 3,
                    Instrument::PedalHat => limb == 2,
                    _ => limb < 2,
                };
                if !allowed {
                    return false;
                }
                let (valid, cost, body_witness) = *contacts
                    .entry((hit.piece_id.clone(), hit.target.map(f64::to_bits), limb))
                    .or_insert_with(|| {
                        let valid = profile.map_or_else(
                            || reachable(limb, hit.target),
                            |p| {
                                profile_contact_reachable(
                                    p,
                                    limb,
                                    hit,
                                    equipment.as_deref(),
                                    &plan.kit,
                                )
                            },
                        );
                        let cost = if valid && limb < 2 {
                            profile.map_or(0.0, |p| {
                                if equipment.is_some() && p.hand_frames.is_some() {
                                    crate::contact_feasibility::impact_comfort_cost(
                                        p,
                                        limb,
                                        hit.target,
                                        equipment.as_deref(),
                                        Some(&hit.piece_id),
                                    )
                                } else {
                                    crate::clearance::hand_cost(p, limb, hit.target)
                                }
                            })
                        } else {
                            0.0
                        };
                        let body_witness = !valid
                            || limb >= 2
                            || profile.is_none_or(|p| {
                                crate::contact_feasibility::has_clear_body_approach(
                                    p,
                                    limb,
                                    hit.target,
                                    equipment.as_deref(),
                                    Some(&hit.piece_id),
                                )
                            });
                        (valid, cost, body_witness)
                    });
                if limb < 2 {
                    clearance[limb] = cost;
                    body_witnesses[limb] = body_witness;
                }
                valid
            });
            (valid, clearance, body_witnesses)
        })
        .collect();
    let layers = contact_layers(plan);
    let mut history = sticking::History::default();
    plan.planner_version = PLANNER_VERSION.into();
    let mut start = 0;
    while start < plan.hits.len() {
        let mut end = start + 1;
        while end < plan.hits.len() && plan.hits[end].time_us == plan.hits[start].time_us {
            end += 1;
        }
        let mut beam = vec![Candidate {
            states,
            choices: Vec::new(),
            history: history.clone(),
            unresolved: 0,
            unwitnessed_body_contacts: 0,
            role_changes: 0,
            cost: 0.0,
        }];
        // Pathological chords remain audible/diagnosed, but cannot expand a beam
        // proportional to an arbitrarily large simultaneous group.
        let mut horizon = end;
        while horizon < plan.hits.len()
            && horizon < start + 24
            && plan.hits[horizon].time - plan.hits[start].time <= contexts[start].horizon
        {
            horizon += 1;
        }
        let beam_end = horizon.min(start + 32);
        for (offset, hit) in plan.hits[start..beam_end].iter().enumerate() {
            if let Some(primary) = layers[start + offset] {
                // The two entries retain separate MIDI identities, but only
                // one contact consumes a hand, a transfer and a rebound.
                for candidate in &mut beam {
                    candidate.choices.push(candidate.choices[primary - start]);
                }
                continue;
            }
            let context = contexts[start + offset];
            let (contact_reachable, clearance, body_witnesses) = contact_checks[start + offset];
            let allowed: &[usize] = match hit.instrument {
                Instrument::Kick => &[3],
                Instrument::PedalHat => &[2],
                _ => &[0, 1],
            };
            let mut expanded = Vec::new();
            for candidate in beam {
                for &limb in allowed {
                    if plan
                        .hand_overrides
                        .get(&hit.source_event_id)
                        .is_some_and(|forced| *forced != limb)
                    {
                        continue;
                    }
                    if let Some(cost) = assignment_cost(
                        limb,
                        hit,
                        &candidate.states,
                        &plan.hits,
                        contact_reachable[limb],
                        context.preferred,
                    ) {
                        let mut next = candidate.clone();
                        if limb < 2 && !body_witnesses[limb] {
                            next.unwitnessed_body_contacts += 1;
                        }
                        if !plan.hand_overrides.contains_key(&hit.source_event_id)
                            && context.role.is_some_and(|owner| owner != limb)
                        {
                            next.role_changes += 1;
                        }
                        next.cost += cost
                            + candidate.history.cost(limb, hit, context)
                            + if limb < 2 { clearance[limb] } else { 0.0 };
                        next.states[limb] = LimbState::struck(start + offset, hit);
                        next.history.record(limb, hit);
                        next.choices.push(Some(limb));
                        expanded.push(next);
                    }
                }
                let mut unresolved = candidate;
                unresolved.unresolved += 1;
                unresolved.cost += 100.0 + hit.velocity as f64 / 127.0;
                unresolved.choices.push(None);
                expanded.push(unresolved);
            }
            expanded.sort_by(Candidate::compare);
            expanded.truncate(8);
            beam = expanded;
        }
        beam.sort_by(Candidate::compare);
        let best = &beam[0];
        for (offset, hit) in plan.hits[start..end].iter_mut().enumerate() {
            hit.limb = best.choices.get(offset).copied().flatten();
            if layers[start + offset].is_some() && hit.limb.is_some() {
                continue;
            }
            if let Some(limb) = hit.limb {
                states[limb] = LimbState::struck(start + offset, hit);
                history.record(limb, hit);
            }
            if hit.limb.is_none() {
                let allowed: &[usize] = match hit.instrument {
                    Instrument::Kick => &[3],
                    Instrument::PedalHat => &[2],
                    _ => &[0, 1],
                };
                let unreachable = profile.is_some()
                    && allowed
                        .iter()
                        .all(|limb| !contact_checks[start + offset].0[*limb]);
                let (code, reason) = if plan.hand_overrides.contains_key(&hit.source_event_id) {
                    ("HAND_OVERRIDE_INFEASIBLE", "지정한 손으로 원래 시각에 타격할 수 없습니다. 자동으로 다른 손을 사용하지 않습니다")
                } else if unreachable {
                    (
                        "RIG_UNREACHABLE_HIT",
                        "현재 체형·좌석·그립에서 타점에 도달하지 못했습니다",
                    )
                } else {
                    (
                        "UNRESOLVED_HIT",
                        "동시 타격·이동 속도·도달 한계로 손발을 배정하지 못했습니다",
                    )
                };
                plan.diagnostics.push(Diagnostic::for_hit(code, format!("{:.3}초 MIDI 음표 {}: {reason}. 원본 이벤트와 소리의 시각은 유지하며 미배정 타격의 접촉 효과는 표시하지 않습니다.", hit.time, hit.note), hit));
            }
        }
        start = end;
    }
    if let (Some(p), Some(eq)) = (
        profile.filter(|p| p.hand_frames.is_some()),
        equipment.as_deref(),
    ) {
        snare_roll::separate(plan, p, eq);
    }
}

/// Exercise source-to-contact assignment without constructing temporal tracks.
/// Sticking regressions inspect this boundary; trajectory suites cover Motion.
#[cfg(test)]
pub(crate) fn assign_measured_contacts_for_test(plan: &mut PerformancePlan, profile: &RigProfile) {
    crate::contact::apply(plan, profile);
    assign_for_profile(plan, Some(profile));
}

/// Analytic two-bone IK in a stable plane, initialized from calibration each time.
/// Clamping protects intermediate arcs; every assigned contact is prevalidated.
fn two_bone(root: Vec3, target: Vec3, pole: Vec3) -> (Vec3, Vec3) {
    let delta = sub(target, root);
    let raw_dist = dot(delta, delta).sqrt();
    let direction = normalized(delta);
    let length = raw_dist.clamp(0.00001, BONE_LENGTH * 2.0 - 0.000001);
    let endpoint = add(root, mul(direction, length));
    let mut bend = sub(pole, mul(direction, dot(pole, direction)));
    if dot(bend, bend) < 1e-10 {
        bend = sub([0.0, 0.0, 1.0], mul(direction, direction[2]));
    }
    let along = length * 0.5;
    let height = (BONE_LENGTH * BONE_LENGTH - along * along).max(0.0).sqrt();
    (
        add(
            add(root, mul(direction, along)),
            mul(normalized(bend), height),
        ),
        endpoint,
    )
}

/// Unequal segment lengths use the law of cosines, including the inner reach
/// limit. No endpoint is overwritten with an unreachable desired contact.
pub(crate) fn two_bone_lengths(
    root: Vec3,
    target: Vec3,
    pole: Vec3,
    lengths: [f64; 2],
) -> (Vec3, Vec3) {
    let delta = sub(target, root);
    let direction = normalized(delta);
    let [a, b] = lengths;
    let length = distance(root, target).clamp((a - b).abs() + 1e-6, a + b - 1e-6);
    let endpoint = add(root, mul(direction, length));
    let mut bend = sub(pole, mul(direction, dot(pole, direction)));
    if dot(bend, bend) < 1e-10 {
        // Choose the least parallel world axis, including vertical/zero targets.
        let axis = (0..3)
            .min_by(|a, b| direction[*a].abs().total_cmp(&direction[*b].abs()))
            .unwrap();
        let mut fallback = [0.0; 3];
        fallback[axis] = 1.0;
        bend = sub(fallback, mul(direction, direction[axis]));
    }
    let along = (a * a - b * b + length * length) / (2.0 * length);
    let height = (a * a - along * along).max(0.0).sqrt();
    (
        add(
            add(root, mul(direction, along)),
            mul(normalized(bend), height),
        ),
        endpoint,
    )
}

fn validate_plan(plan: &PerformancePlan) -> Result<(), String> {
    validate_interpretation(plan)?;
    let point = |v: &Vec3| v.iter().all(|x| x.is_finite() && x.abs() <= 10.0);
    if !matches!(plan.schema_version, 1 | 2)
        || !plan.duration.is_finite()
        || !(0.0..=MAX_DURATION).contains(&plan.duration)
        || plan.hits.len() > MAX_HITS
        || plan.kit.len() > 128
        || plan.diagnostics.len() > MAX_EVENTS
        || plan.tempo_map.len() > MAX_EVENTS
        || plan.time_signatures.len() > MAX_EVENTS
    {
        return Err("연주 계획이 입력 한계를 벗어납니다.".into());
    }
    if plan.pre_roll != PRE_ROLL || plan.tail != TAIL {
        return Err("지원하지 않는 준비/여운 시간입니다.".into());
    }
    if plan.kit.iter().any(|k| {
        !point(&k.position)
            || !k.radius.is_finite()
            || !(0.0..=10.0).contains(&k.radius)
            || k.radius == 0.0
            || !crate::equipment::valid_piece_geometry(k)
    }) || plan
        .diagnostics
        .iter()
        .any(|d| d.time.is_some_and(|t| !t.is_finite()))
        || plan
            .tempo_map
            .iter()
            .any(|t| !t.time.is_finite() || t.time < 0.0 || t.microseconds_per_quarter == 0)
    {
        return Err("연주 계획의 키트·진단·템포 수치가 유효하지 않습니다.".into());
    }
    let ids: std::collections::BTreeSet<_> = plan.kit.iter().map(|p| &p.id).collect();
    if ids.len() != plan.kit.len() {
        return Err("중복된 드럼 부품 ID입니다.".into());
    }
    let mut previous = -1.0;
    for (index, hit) in plan.hits.iter().enumerate() {
        if hit.id != index
            || !hit.time.is_finite()
            || hit.time < previous
            || hit.time < 0.0
            || hit.time > plan.duration
            || !point(&hit.target)
            || hit.time_us > (MAX_DURATION * 1_000_000.0) as u64
            || (hit.time - hit.time_us as f64 / 1_000_000.0).abs() > 1e-9
            || hit.limb.is_some_and(|limb| {
                limb >= 4
                    || plan
                        .hand_overrides
                        .get(&hit.source_event_id)
                        .is_some_and(|forced| *forced != limb)
            })
            || hit.channel > 15
            || hit.velocity == 0
            || hit.velocity > 127
            || (plan.schema_version == 1 && map_note(hit.note) != Some(hit.instrument))
            || !plan.kit.iter().any(|piece| {
                piece.id == hit.piece_id
                    && piece.instrument == hit.instrument
                    && crate::contact::valid_target(piece, hit.target)
            })
            || hit.track >= 512
            || hit.event_index >= MAX_EVENTS
            || hit.tick > 9_007_199_254_740_991
        {
            return Err("연주 계획의 타격 시각·ID·좌표·MIDI 값이 유효하지 않습니다.".into());
        }
        previous = hit.time;
    }
    Ok(())
}

/// Keep the intended contact discrete, but give the grip both surfaces
/// while the free hand travels between them.
#[derive(Clone, Copy, Debug, PartialEq)]
struct StrokeSurface<'a> {
    from: Option<&'a str>,
    to: Option<&'a str>,
    phase: f64,
}

impl<'a> StrokeSurface<'a> {
    fn at(piece: Option<&'a str>) -> Self {
        Self {
            from: piece,
            to: piece,
            phase: 0.,
        }
    }

    fn piece(self) -> Option<&'a str> {
        if self.phase < 0.5 {
            self.from
        } else {
            self.to
        }
    }
}

pub struct Motion {
    pub plan: PerformancePlan,
    limbs: [Vec<usize>; 4],
    profile: Option<RigProfile>,
    requested_grip_profile: Option<RigProfile>,
    path_failures: std::collections::BTreeMap<&'static str, (usize, f64)>,
    /// Time, per-hand grip roll weights and independent right elbow swivel in radians.
    rebound_path: Vec<rebound_path::Knot>,
    clearance_arcs: [Vec<clearance_arc::Arc>; 2],
    socket_swivels: [Vec<clearance_arc::Arc>; 2],
    /// Absent during grip and rebound selection. Even an empty release
    /// track enables continuous elbow fitting on the chosen route.
    hat_releases: Option<Vec<arm_continuity::HatRelease>>,
    crash_recoveries: Vec<arm_continuity::Recovery>,
    arm_bridges: [Vec<arm_continuity::Bridge>; 2],
    pacing: [Vec<hand_recovery::Pace>; 2],
    impacts: [Vec<hand_recovery::Impact>; 2],
    waiting_sticks: [Vec<hand_recovery::Recovery>; 2],
    contact_turns: [[Vec<hand_recovery::Recovery>; 3]; 2],
    tool_detours: [Vec<hand_recovery::Recovery>; 2],
    arm_detours: [Vec<hand_recovery::Recovery>; 2],
    recoveries: [Vec<hand_recovery::Recovery>; 2],
    refinements: [Vec<hand_recovery::Recovery>; 2],
    corrections: [[Vec<hand_recovery::Recovery>; 5]; 2],
    strokes: [Vec<technique::Stroke>; 2],
    stroke_choices: Vec<u8>,
    head_swings: [Vec<technique::HeadSwing>; 2],
    cymbal_returns: [Vec<technique::CymbalReturn>; 2],
    side_holds: [Vec<technique::Hold>; 2],
    cross_sticks: [Vec<technique::CrossStick>; 2],
    grip_transfers: Vec<grip_transfer::Transfer>,
    forearm_approach: Option<[f64; 2]>,
    forearm_roll: Vec<(f64, [f64; 2], f64)>,
    body_turns: Vec<f64>,
    turn_tangents: Vec<f64>,
    hand_swivels: Vec<crate::hand_coordination::SwivelSample>,
    hand_orientations: Vec<crate::hand_coordination::OrientationSample>,
    hand_pose_segments: Vec<crate::physical_hand_path::Segment>,
    // Only a successful full grid check on this grip may populate this.
    // Never persisted in a project or the ordinary prepared transfer.
    validated_lattice: Option<String>,
    equipment: Option<std::sync::Arc<crate::equipment_motion::EquipmentContext>>,
    equipment_path: Vec<crate::equipment_motion::PathSample>,
    count_in: crate::count_in::CountInTrack,
    ready_poses: ready_pose::ReadyPoses,
}

/// Transient comparison data from a sibling worker. It contains no poses.
#[derive(serde::Serialize, serde::Deserialize)]
pub(crate) struct GripComparison {
    assigned: Vec<bool>,
    missing: Vec<(String, Option<usize>, Option<f64>)>,
    failures: std::collections::BTreeMap<String, (usize, f64)>,
}

type PreparedTracks = (
    Vec<f64>,
    Vec<crate::hand_coordination::SwivelSample>,
    Vec<crate::hand_coordination::OrientationSample>,
    Vec<crate::equipment_motion::PathSample>,
);

impl Motion {
    pub fn new(mut plan: PerformancePlan) -> Result<Self, String> {
        normalize_legacy(&mut plan);
        if plan.calibration_id != "primitive-v1" {
            return Err("이 연주 계획에는 해당 리그 프로필이 필요합니다.".into());
        }
        validate_plan(&plan)?;
        crate::contact::apply(&mut plan, &RigProfile::primitive());
        Self::initialize_with_tracks(plan, None, None, None)?.finish_planning(None)
    }

    pub fn with_profile(mut plan: PerformancePlan, profile: RigProfile) -> Result<Self, String> {
        normalize_legacy(&mut plan);
        profile.validate()?;
        validate_plan(&plan)?;
        let Some(conservative) = profile.conservative_grip() else {
            return Self::plan_for_grip(plan, profile, None);
        };
        let open = Self::plan_for_grip(plan.clone(), profile.clone(), None);
        if open.as_ref().is_ok_and(|m| m.prefers_open_grip(None)) {
            return open;
        }
        let fallback = match Self::plan_for_grip(plan, conservative, Some(profile)) {
            Ok(motion) => motion,
            Err(_) => {
                let candidate = open?;
                candidate.check_hand_controls()?;
                return Ok(candidate);
            }
        };
        if let Ok(candidate) = open {
            if candidate.prefers_open_grip(Some(&fallback.grip_comparison())) {
                return Ok(candidate);
            }
        }
        Ok(fallback)
    }

    pub(crate) fn initialize_grip(
        plan: PerformancePlan,
        profile: RigProfile,
        conservative: bool,
    ) -> Result<Self, String> {
        profile.validate()?;
        validate_plan(&plan)?;
        if conservative {
            let closed = profile
                .conservative_grip()
                .ok_or("비교 가능한 그립이 없습니다.")?;
            Self::initialize_for_grip(plan, closed, Some(profile))
        } else {
            Self::initialize_for_grip(plan, profile, None)
        }
    }

    fn contact_failures(&self) -> impl Iterator<Item = &Diagnostic> {
        self.plan.diagnostics.iter().filter(|d| {
            matches!(
                d.code.as_str(),
                "COUNT_IN_GESTURE_UNAVAILABLE" | "CONTACT_PITCH_LIMIT" | "HAND_OVERRIDE_INFEASIBLE"
            )
        })
    }

    pub(crate) fn grip_comparison(&self) -> GripComparison {
        GripComparison {
            assigned: self.plan.hits.iter().map(|h| h.limb.is_some()).collect(),
            missing: self
                .contact_failures()
                .map(|d| (d.code.clone(), d.hit_id, d.time))
                .collect(),
            failures: self
                .path_failures
                .iter()
                .map(|(&k, &v)| (k.to_owned(), v))
                .collect(),
        }
    }

    /// Both sequential planning and the browser workers compare per-class
    /// depth and count, source coverage and palm controls in exactly this order.
    pub(crate) fn prefers_open_grip(&self, other: Option<&GripComparison>) -> bool {
        let Some(other) = other else {
            return self.path_failures.is_empty()
                && self.plan.hits.iter().all(|h| h.limb.is_some())
                && self.contact_failures().next().is_none()
                && self.check_hand_controls().is_ok();
        };
        self.path_failures.iter().all(|(&kind, &(count, depth))| {
            let (n, d) = other.failures.get(kind).copied().unwrap_or_default();
            count <= n && depth <= d + 1e-6
        }) && self.plan.hits.len() == other.assigned.len()
            && self
                .plan
                .hits
                .iter()
                .zip(&other.assigned)
                .all(|(hit, &assigned)| !assigned || hit.limb.is_some())
            && self.contact_failures().all(|d| {
                other
                    .missing
                    .iter()
                    .any(|(code, id, time)| *code == d.code && *id == d.hit_id && *time == d.time)
            })
            && self.check_hand_controls().is_ok()
    }

    fn plan_for_grip(
        plan: PerformancePlan,
        profile: RigProfile,
        requested: Option<RigProfile>,
    ) -> Result<Self, String> {
        Self::initialize_for_grip(plan, profile, requested)?.finish_planning(None)
    }

    fn initialize_for_grip(
        mut plan: PerformancePlan,
        profile: RigProfile,
        requested: Option<RigProfile>,
    ) -> Result<Self, String> {
        // Replace only planner-owned diagnostics. Parsing/mapping evidence survives
        // repeated calibration, while stale reach failures cannot accumulate.
        plan.diagnostics.retain(|d| {
            !matches!(
                d.code.as_str(),
                "UNRESOLVED_HIT"
                    | "RIG_UNREACHABLE_HIT"
                    | "RIG_UNREACHABLE_PEDAL"
                    | "HAND_OVERRIDE_INFEASIBLE"
                    | "BODY_PATH_CLEARANCE"
                    | "UPPER_BODY_PATH_CLEARANCE"
                    | "EQUIPMENT_PATH_CLEARANCE"
                    | "TOOL_EQUIPMENT_PATH_CLEARANCE"
                    | "TOOL_PAIR_PATH_CLEARANCE"
                    | "EQUIPMENT_LAYOUT_CLEARANCE"
                    | "COUNT_IN_GESTURE_UNAVAILABLE"
                    | "POSTURE_LIMIT"
                    | "CONTACT_PITCH_LIMIT"
            )
        });
        for limb in 2..4 {
            let anchor = pedal_contact(&plan, &profile, limb);
            let instrument = if limb == 2 {
                Instrument::PedalHat
            } else {
                Instrument::Kick
            };
            if plan
                .hits
                .iter()
                .any(|hit| hit.instrument == instrument && distance(hit.target, anchor) > 1e-6)
            {
                return Err("페달 타격과 키트의 고정 접촉 위치가 일치하지 않습니다.".into());
            }
            let rotation = plan
                .kit
                .iter()
                .find(|piece| piece.instrument == instrument)
                .map_or(profile.contact_rotations[limb], |piece| {
                    crate::equipment::pedal_rotation(piece, profile.contact_rotations[limb], 0.)
                });
            let ankle = sub(anchor, profile.offset(limb, rotation));
            let [upper, lower] = profile.lengths[limb];
            let reach = distance(profile.roots[limb], ankle);
            if reach < (upper - lower).abs() + 1e-5 || reach > upper + lower - 1e-4 {
                plan.diagnostics.push(Diagnostic::new(
                    "RIG_UNREACHABLE_PEDAL",
                    format!(
                        "{} 페달에 발이 닿지 않습니다. 좌석 또는 페달 위치를 조절하세요. 다리 길이는 늘리지 않습니다.",
                        if limb == 2 { "왼쪽" } else { "오른쪽" }
                    ),
                ));
            }
        }
        crate::contact::apply(&mut plan, &profile);
        assign_for_profile(&mut plan, Some(&profile));
        plan.calibration_id.clone_from(&profile.id);
        Self::initialize_with_tracks(plan, Some(profile), None, requested)
    }

    fn initialize_with_tracks(
        mut plan: PerformancePlan,
        profile: Option<RigProfile>,
        tracks: Option<PreparedTracks>,
        requested_grip_profile: Option<RigProfile>,
    ) -> Result<Self, String> {
        validate_plan(&plan)?;
        plan.paced_crossings.clear();
        crate::contact::refresh_events(&mut plan);
        let equipment = crate::equipment_motion::EquipmentContext::for_kit(&plan.kit);
        let mut contacts = std::collections::BTreeMap::new();
        let mut limbs: [Vec<usize>; 4] = std::array::from_fn(|_| Vec::new());
        let mut states: [LimbState; 4] = std::array::from_fn(|limb| LimbState {
            time: -PRE_ROLL,
            last: None,
            target: profile.as_ref().map_or_else(
                || rest_tip(limb),
                |p| {
                    if limb >= 2 {
                        pedal_contact(&plan, p, limb)
                    } else {
                        p.rest_tips[limb]
                    }
                },
            ),
        });
        let layers = contact_layers(&plan);
        for (index, hit) in plan.hits.iter().enumerate() {
            if let Some(limb) = hit.limb {
                if layers[index].is_some_and(|primary| plan.hits[primary].limb == Some(limb)) {
                    continue;
                }
                let allowed = match hit.instrument {
                    Instrument::Kick => limb == 3,
                    Instrument::PedalHat => limb == 2,
                    _ => limb < 2,
                };
                if !allowed
                    || assignment_cost(
                        limb,
                        hit,
                        &states,
                        &plan.hits,
                        profile.as_ref().map_or_else(
                            || reachable(limb, hit.target),
                            |p| {
                                *contacts
                                    .entry((
                                        hit.piece_id.clone(),
                                        hit.target.map(f64::to_bits),
                                        limb,
                                    ))
                                    .or_insert_with(|| {
                                        profile_contact_reachable(
                                            p,
                                            limb,
                                            hit,
                                            equipment.as_deref(),
                                            &plan.kit,
                                        )
                                    })
                            },
                        ),
                        preferred_limb(hit.instrument),
                    )
                    .is_none()
                {
                    return Err("연주 계획의 손발 배정이 유효하지 않습니다.".into());
                }
                if limbs[limb]
                    .last()
                    .is_some_and(|last| plan.hits[*last].time >= hit.time)
                {
                    return Err("같은 손발에 동시 타격이 배정되어 있습니다.".into());
                }
                states[limb] = LimbState::struck(index, hit);
                limbs[limb].push(index);
            }
        }
        let ready_poses =
            ready_pose::ReadyPoses::for_plan(&plan, &limbs, profile.as_ref(), equipment.as_deref());
        let cue_profile = profile.clone().unwrap_or_else(RigProfile::primitive);
        let count_in = crate::count_in::CountInTrack::prepare_with_ready(
            &plan,
            &cue_profile,
            std::array::from_fn(|limb| {
                ready_poses
                    .home(limb)
                    .unwrap_or(cue_profile.rest_tips[limb])
            }),
        );
        crate::contact::append_count_in_events(&mut plan, &count_in.cues);
        let mut motion = Self {
            plan,
            limbs,
            profile,
            requested_grip_profile,
            recoveries: Default::default(),
            refinements: Default::default(),
            pacing: Default::default(),
            impacts: Default::default(),
            waiting_sticks: Default::default(),
            contact_turns: Default::default(),
            tool_detours: Default::default(),
            arm_detours: Default::default(),
            corrections: Default::default(),
            forearm_roll: Vec::new(),
            grip_transfers: Vec::new(),
            rebound_path: Vec::new(),
            clearance_arcs: Default::default(),
            socket_swivels: Default::default(),
            hat_releases: None,
            crash_recoveries: Vec::new(),
            arm_bridges: Default::default(),
            strokes: Default::default(),
            stroke_choices: Vec::new(),
            head_swings: Default::default(),
            cymbal_returns: Default::default(),
            side_holds: Default::default(),
            cross_sticks: Default::default(),
            forearm_approach: Some([0.; 2]),
            path_failures: Default::default(),
            body_turns: Vec::new(),
            turn_tangents: Vec::new(),
            hand_swivels: Vec::new(),
            hand_orientations: Vec::new(),
            hand_pose_segments: Vec::new(),
            validated_lattice: None,
            equipment,
            equipment_path: Vec::new(),
            count_in,
            ready_poses,
        };
        if let Some((body_turns, hand_swivels, hand_orientations, equipment_path)) = tracks {
            motion.body_turns = body_turns;
            motion.hand_swivels = hand_swivels;
            motion.hand_orientations = hand_orientations;
            motion.equipment_path = equipment_path;
            if let Some(equipment) = &motion.equipment {
                equipment.clear_hand_cache();
            }
        }
        Ok(motion)
    }

    /// Blend the tool orientation and contact, then solve the wrist and
    /// elbow for the actual bone lengths. A direct joint crossfade would
    /// shorten both the forearm and the stick even at a coincident impact.
    pub(crate) fn transition_at(&self, time: f64, next: &[f32], weight: f64) -> Vec<f32> {
        let mut pose = self.evaluate_rig(time);
        let Some(profile) = self.profile.as_ref() else {
            return pose;
        };
        if next.len() != RIG_POSE_FLOATS
            || !weight.is_finite()
            || weight <= 0.
            || next.iter().any(|x| !x.is_finite())
        {
            return pose;
        }
        if weight >= 1. {
            return next.to_vec();
        }
        let t = smooth(weight);
        let yaw = 2. * f64::from(next[74]).atan2(f64::from(next[76])) * t;
        let body = profile.turned(yaw);
        let point = |v: &[f32], i: usize| -> Vec3 { std::array::from_fn(|k| f64::from(v[i + k])) };
        for limb in 0..2 {
            let i = 12 * limb;
            let q = 57 + limb * 4;
            let flip = pose[q..q + 4]
                .iter()
                .zip(&next[q..q + 4])
                .map(|(a, b)| a * b)
                .sum::<f32>()
                < 0.;
            let rotation: crate::rig::Quat = std::array::from_fn(|j| {
                let b = f64::from(next[q + j]);
                f64::from(pose[q + j]) * (1. - t) + if flip { -b * t } else { b * t }
            });
            let norm = rotation.iter().map(|v| v * v).sum::<f64>().sqrt();
            if norm < 1e-9 {
                continue;
            }
            let rotation = rotation.map(|v| v / norm);
            let offset = profile.offset(limb, rotation);
            let root = body.roots[limb];
            let tip = lerp(point(&pose, i + 9), point(next, i + 9), t);
            let pole = sub(lerp(point(&pose, i + 3), point(next, i + 3), t), root);
            let (elbow, wrist) =
                two_bone_lengths(root, sub(tip, offset), pole, profile.lengths[limb]);
            for (j, v) in [root, elbow, wrist, add(wrist, offset)]
                .into_iter()
                .enumerate()
            {
                pose[i + 3 * j..i + 3 * j + 3].copy_from_slice(&v.map(|x| x as f32));
            }
            pose[q..q + 4].copy_from_slice(&rotation.map(|v| v as f32));
        }
        for (i, v) in pose[48..57].iter_mut().enumerate() {
            *v += (next[48 + i] - *v) * t as f32;
        }
        pose[73..77].copy_from_slice(&[0., (yaw * 0.5).sin() as f32, 0., (yaw * 0.5).cos() as f32]);
        pose
    }

    /// Prepare only contact controls. The player solves the current stroke
    /// on demand, using the same assignment, ready poses, IK and pedal path.
    /// A grip is selected once per distinct hand/target, never per frame.
    /// Full trajectory planning and diagnostics remain a separate transaction.
    pub(crate) fn opening_player(mut self) -> Result<Self, String> {
        use crate::hand_coordination::{at_with_orientations, OrientationSample};
        let profile = self.profile.as_ref().ok_or("Missing opening rig")?;
        let mut hands: [Vec<OrientationSample>; 2] = Default::default();
        for (limb, track) in hands.iter_mut().enumerate() {
            if profile
                .hand_frames
                .as_ref()
                .is_none_or(|frames| frames[limb].palm_roll_range.is_none())
            {
                continue;
            }
            let mut grips = std::collections::BTreeMap::new();
            let targets = std::iter::once((-PRE_ROLL, profile.rest_tips[limb], None)).chain(
                self.limbs[limb].iter().map(|&i| {
                    let h = &self.plan.hits[i];
                    (h.time, h.target, Some(h.piece_id.as_str()))
                }),
            );
            for (time, tip, piece) in targets {
                let grip = grips
                    .entry((piece, tip.map(f64::to_bits)))
                    .or_insert_with(|| {
                        let hand = crate::contact_feasibility::at_pitch(
                            profile,
                            limb,
                            tip,
                            0.,
                            self.equipment.as_deref(),
                            piece,
                        )
                        .or_else(|| profile.solve_hand_with_swivel(limb, tip, 0., 0.))?;
                        profile.encode_hand_orientation(limb, tip, 0., 0., hand.rotation)
                    });
                let mut orientations = [None; 2];
                orientations[limb] = Some(grip.ok_or("Missing opening grip")?);
                track.push(OrientationSample { time, orientations });
            }
        }
        for time in std::iter::once(-PRE_ROLL).chain(
            self.plan
                .hits
                .iter()
                .filter(|hit| hit.limb.is_some_and(|l| l < 2))
                .map(|hit| hit.time),
        ) {
            if self
                .hand_orientations
                .last()
                .is_some_and(|p| p.time >= time)
            {
                continue;
            }
            self.hand_orientations.push(OrientationSample {
                time,
                orientations: std::array::from_fn(|l| {
                    at_with_orientations(&[], &hands[l], time).orientations[l]
                }),
            });
        }
        Ok(self)
    }

    pub(crate) fn finish_planning(self, choices: Option<&[u8]>) -> Result<Self, String> {
        let mut motion = self;
        let provisional_source_pitches = motion.prepare_equipment_path(choices)?;
        motion.finish_with_equipment(provisional_source_pitches)
    }

    fn finish_with_equipment(
        self,
        provisional_source_pitches: [Vec<f64>; 2],
    ) -> Result<Self, String> {
        let mut motion = self;
        motion.prepare_hand_controls()?;
        motion.finish_curves(provisional_source_pitches, Default::default())
    }

    fn prepare_hand_controls(&mut self) -> Result<(), String> {
        self.prepare_torso();
        self.prepare_hand_graph(tool_pair_path::slices::Hints::Serial)
    }
    fn prepare_torso(&mut self) {
        let motion = self;
        if let Some(profile) = &motion.profile {
            if profile.torso_pivot.is_some() {
                let count = ((motion.plan.duration + PRE_ROLL + TAIL) / crate::body_motion::STEP)
                    .ceil() as usize
                    + 1;
                let samples: Vec<_> = (0..count)
                    .map(|index| {
                        let time = index as f64 * crate::body_motion::STEP - PRE_ROLL;
                        let hands = [motion.stroke_at(0, time), motion.stroke_at(1, time)];
                        (hands.map(|s| s.0), hands.map(|s| -s.1))
                    })
                    .collect();
                motion.body_turns = crate::body_motion::plan(profile, &samples);
                let contacts: Vec<_> = motion
                    .equipment_path
                    .iter()
                    .flat_map(|s| {
                        (0..2).map(|limb| {
                            let (target, pitch) = motion.stroke_at(limb, s.time);
                            (
                                s.time,
                                limb,
                                target,
                                -pitch,
                                motion.contact_piece_at(limb, s.time).map(str::to_owned),
                            )
                        })
                    })
                    .chain(motion.plan.hits.iter().filter_map(|hit| {
                        hit.limb.filter(|&limb| limb < 2).map(|limb| {
                            (
                                hit.time,
                                limb,
                                hit.target,
                                -motion.stroke_at(limb, hit.time).1,
                                Some(hit.piece_id.clone()),
                            )
                        })
                    }))
                    .collect();
                let contacts: Vec<_> = contacts
                    .iter()
                    .map(|c| (c.0, c.1, c.2, c.3, c.4.as_deref()))
                    .collect();
                crate::body_motion::reserve_neutral(
                    &mut motion.body_turns,
                    &motion.count_in.held_intervals(),
                );
                let source_times = motion.hand_source_times();
                crate::body_motion::preserve_contacts(
                    &mut motion.body_turns,
                    profile,
                    &contacts,
                    motion.equipment.as_deref(),
                    &source_times,
                );
            }
        }
    }
    fn prepare_hand_graph(
        &mut self,
        mut hints: tool_pair_path::slices::Hints,
    ) -> Result<(), String> {
        let motion = self;
        motion.prepare_tool_pair_path(&mut hints);
        let approaches = match hints {
            tool_pair_path::slices::Hints::Replay(_, rows) => Some(rows),
            _ => None,
        };
        if let Some(profile) = &motion.profile {
            if profile.hand_frames.is_some() {
                let make_input = |time| motion.hand_coordination_input(time);
                let control_times =
                    prepared::control_times(&motion.plan, &motion.count_in.transition_times())?;
                let inputs: Vec<_> = control_times.into_iter().map(make_input).collect();
                let checks: Vec<_> = motion
                    .hand_check_times()
                    .into_iter()
                    .map(make_input)
                    .collect();
                let hands = crate::hand_coordination::plan_with_checks(
                    &inputs,
                    &checks,
                    &motion.hand_source_times(),
                    approaches.as_ref(),
                )?;
                motion.hand_swivels = hands.swivels;
                motion.hand_orientations = hands.orientations;
            }
        }
        Ok(())
    }
    fn hand_check_times(&self) -> Vec<f64> {
        let check_count = ((self.plan.duration + PRE_ROLL + TAIL) * 30.0).ceil() as usize + 1;
        // Hand repair must see the same refined route interiors that
        // final inspection will measure, not just a coarser grid.
        let mut times = self.inspection_grid(false);
        times.extend((0..check_count).map(|i| i as f64 / 30.0 - PRE_ROLL));
        times.extend(self.plan.hits.iter().map(|hit| hit.time));
        times.sort_by(f64::total_cmp);
        times.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
        times
    }
    fn fit_hand_curves(
        &self,
        work: &mut crate::physical_hand_path::slices::Work,
    ) -> Vec<crate::physical_hand_path::Segment> {
        crate::physical_hand_path::plan(
            self.hand_check_times(),
            work,
            &self.hand_swivels,
            &self.hand_orientations,
            &self.hand_path_spans(),
            &self.hand_source_times(),
            |time| self.hand_coordination_input(time),
        )
    }
    fn finish_curves(
        mut self,
        provisional_source_pitches: [Vec<f64>; 2],
        mut work: crate::physical_hand_path::slices::Work,
    ) -> Result<Self, String> {
        if !self.hand_swivels.is_empty() {
            self.hand_pose_segments = self.fit_hand_curves(&mut work);
            if matches!(work, crate::physical_hand_path::slices::Work::Replay(_)) {
                crate::physical_hand_path::validate(
                    &self.hand_pose_segments,
                    &self.hand_swivels,
                    &self.hand_orientations,
                    &self.hand_path_spans(),
                    &self.hand_source_times(),
                    Some(&self.inspection_times()),
                    |time| self.hand_coordination_input(time),
                )?;
                self.validated_lattice = Some(self.lattice_key(&self.hand_pose_segments));
            }
        }
        let mut motion = self;
        motion.prepare_forearm_roll();
        motion.prepare_grip_transfers(None)?;
        motion.prepare_rebound_path(None)?;
        motion.prepare_hat_releases();
        motion.prepare_clearance_arcs();
        motion.prepare_arm_continuity();
        // The conservative route can win without an open-grip comparison.
        // Reject an unusable candidate here, including in a sibling worker.
        if motion.requested_grip_profile.is_some() {
            motion.check_hand_controls()?;
        }
        motion.prepare_techniques();
        motion.prepare_recoveries();
        motion.prepare_turns();
        motion.prepare_impacts();
        motion.reconcile_source_pitch_warnings(provisional_source_pitches);
        motion
            .plan
            .diagnostics
            .extend(motion.count_in.diagnostics.clone());
        motion.inspect_final_path();
        // Assignment/reach success does not certify collision-free motion.
        // Aggregate remaining actual impact-pose proxy failures without changing
        // source notes or flooding the plan with one warning per mesh segment.
        if let Some(profile) = &motion.profile {
            if profile.hand_frames.is_some() {
                let mut times: Vec<_> = motion
                    .plan
                    .hits
                    .iter()
                    .filter(|h| h.limb.is_some_and(|limb| limb < 2))
                    .map(|h| h.time)
                    .collect();
                times.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
                let (mut failures, mut worst) = (0usize, 0.0f64);
                for time in times {
                    let (pose, posed) = motion.rig_with_profile(time);
                    let p = posed.as_ref().expect("measured body");
                    let check = crate::clearance::inspect(p, &pose);
                    let minimum = check
                        .torso_clearance_meters
                        .min(check.arm_clearance_meters)
                        .min(check.stick_clearance_meters)
                        .min(check.cross_clearance_meters);
                    if minimum < -1e-6 {
                        failures += 1;
                        worst = worst.max(-minimum);
                    }
                }
                if failures > 0 {
                    motion.path_failures.insert("impact", (failures, worst));
                    motion.plan.diagnostics.push(Diagnostic::new("BODY_PATH_CLEARANCE",format!("타격 시각 {failures}곳에서 신체·스틱 대리 형상 겹침이 남았습니다(최대 {:.1} mm). 배치 완료와 별도로 연주 경로를 확인하세요.",worst*1000.0)));
                }
            }
        }
        if let Some(equipment) = &motion.equipment {
            equipment.clear_hand_cache();
        }
        Ok(motion)
    }

    fn hand_coordination_input(
        &self,
        time: f64,
    ) -> crate::hand_coordination::HandCoordinationInput {
        // Outside count-ins the routed tip and intended surface share the
        // same stroke window. Evaluate each window once, including its guide.
        let cue = self.count_in.is_active(time);
        let samples = [0, 1].map(|limb| {
            if cue {
                let (tip, pitch) = self.stroke_at(limb, time);
                return (tip, pitch, None);
            }
            let (mut tip, pitch, surface) = self.raw_stroke_with_piece(limb, time);
            let (lift, offset) = crate::equipment_motion::sample(&self.equipment_path, time, limb);
            tip[1] += lift;
            (tip, pitch - offset, surface.piece())
        });
        crate::hand_coordination::HandCoordinationInput {
            time,
            cue_orientation: self.count_in.orientation(time),
            profile: self
                .profile
                .as_ref()
                .expect("measured hand path")
                .turned(crate::body_motion::at(&self.body_turns, time)),
            tips: samples.map(|s| s.0),
            pitches: samples.map(|s| -s.1),
            equipment: self.equipment.clone(),
            intended_pieces: samples.map(|s| s.2.map(str::to_owned)),
            close_tool_approach: cue,
            intended_stick_contact: cue
                && self
                    .count_in
                    .sample(time, samples.map(|s| s.0), samples.map(|s| -s.1))
                    .intended_stick_contact,
        }
    }

    /// Planning, inspection and replay use the same physical hand pose.
    fn hand_solution_at(
        &self,
        time: f64,
        limb: usize,
        profile: &RigProfile,
        controls: &crate::hand_coordination::SwivelSample,
        tip: Vec3,
        pitch: f64,
    ) -> Option<crate::rig::HandSolution> {
        let cue = self.count_in.orientation(time);
        let original = || {
            profile.solve_hand_with_swivel_and_orientation(
                limb,
                tip,
                -pitch,
                controls.angles[limb],
                controls.orientations[limb],
            )
        };
        let curve = |target| {
            crate::physical_hand_path::at(
                &self.hand_pose_segments,
                profile,
                limb,
                time,
                controls.angles[limb],
                target,
            )
        };
        // A cue owns a transformed tip. Otherwise a fitted curve takes the
        // routed target directly, so avoid a second full IK solve per sample.
        let hand = if let Some(cue) = cue {
            let base = cue.apply(profile, limb, tip, controls.angles[limb], original()?);
            curve(base.tip).unwrap_or(base)
        } else if let Some(hand) = curve(tip) {
            // Preserve the original solver's missing/invalid control semantics.
            let frame = profile.hand_frames.as_ref()?.get(limb)?;
            match (frame.palm_roll_range, controls.orientations[limb]) {
                (None, None) => hand,
                (Some(_), Some(q)) if crate::rig::valid_orientation(q, 1e-6) => hand,
                _ => return None,
            }
        } else {
            original()?
        };
        let (roll, settle) = self.forearm_controls(time, limb);
        let weight = roll * cue.map_or(1., |cue| 1. - cue.weight);
        if weight <= 0. && (limb != 1 || settle == 0.) {
            let output = if limb == 1 {
                self.transfer_hand(time, profile, hand)
            } else {
                hand
            };
            return Some(self.clear_hand(limb, time, profile, output));
        }
        let requested;
        let grip = if let Some(p) = &self.requested_grip_profile {
            requested = p.turned(crate::body_motion::at(&self.body_turns, time));
            &requested
        } else {
            profile
        };
        let rolled = crate::rig::routed_grip(
            grip,
            limb,
            hand,
            weight,
            self.forearm_normal(time, limb, hand.tip),
            self.grip_approach(limb),
            self.release_weight(time)
                .map(|release| crate::rig::GripRecovery {
                    release,
                    settle: if limb == 1 { settle } else { 0. },
                }),
        );
        let output = if limb == 1 {
            self.transfer_hand(time, grip, rolled.swivel_elbow(profile.roots[limb], settle))
        } else {
            rolled
        };
        Some(self.clear_hand(limb, time, grip, output))
    }

    #[cfg(test)]
    fn pose_equipment_clearance(
        &self,
        time: f64,
        pose: &[f32],
    ) -> Option<crate::equipment_motion::HandClearance> {
        let ctx = self.equipment.as_ref()?;
        let profile = self.playback_arms(time)?.profile;
        Some(self.equipment_clearance_at(time, &profile, &pose_hands(pose), ctx))
    }
    fn equipment_clearance_at(
        &self,
        time: f64,
        profile: &RigProfile,
        hands: &[crate::rig::HandSolution; 2],
        ctx: &crate::equipment_motion::EquipmentContext,
    ) -> crate::equipment_motion::HandClearance {
        let mut minimum = crate::equipment_motion::HandClearance {
            tool: f64::INFINITY,
            physical_tool: f64::INFINITY,
            body: f64::INFINITY,
        };
        for (limb, hand) in hands.iter().enumerate() {
            let clear = crate::equipment_motion::assess_stroke(
                profile,
                limb,
                hand,
                ctx,
                self.contact_piece_at(limb, time),
                self.shoulder_active(limb, time),
            );
            minimum.tool = minimum.tool.min(clear.tool);
            minimum.physical_tool = minimum.physical_tool.min(clear.physical_tool);
            minimum.body = minimum.body.min(clear.body);
        }
        minimum
    }
    #[cfg(test)]
    fn pose_tool_pair_clearance(&self, time: f64, pose: &[f32]) -> Option<f64> {
        let profile = self.playback_arms(time)?.profile;
        Some(self.tool_pair_clearance_at(time, &profile, &pose_hands(pose)))
    }
    fn tool_pair_clearance_at(
        &self,
        time: f64,
        profile: &RigProfile,
        hands: &[crate::rig::HandSolution; 2],
    ) -> f64 {
        let samples = [self.stroke_at(0, time), self.stroke_at(1, time)];
        let intended = self
            .count_in
            .sample(time, samples.map(|s| s.0), samples.map(|s| -s.1))
            .intended_stick_contact;
        crate::count_in::contact_tool_clearance(profile, &hands[0], &hands[1], intended)
    }
    /// Inspect the final evaluated poses at the route's interior checks as well
    /// as cue/hand controls. With no equipment track, hand controls still retain
    /// the posture checks, including every assigned hand-impact time.
    fn inspection_times(&self) -> Vec<f64> {
        self.inspection_grid(true)
    }
    fn inspection_grid(&self, controls: bool) -> Vec<f64> {
        let mut times = tool_pair_path::check_times(&self.equipment_path);
        times.extend(crate::count_in::control_times_for_plan(&self.plan));
        times.extend(self.count_in.transition_times());
        if controls {
            times.extend(self.hand_swivels.iter().map(|sample| sample.time));
            times.extend(self.hand_orientations.iter().map(|sample| sample.time));
        }
        times.extend(
            self.plan
                .hits
                .iter()
                .filter_map(|hit| hit.limb.filter(|limb| *limb < 2).map(|_| hit.time)),
        );
        times.sort_by(f64::total_cmp);
        times.dedup_by(|a, b| (*a - *b).abs() < 1e-9);
        times
    }
    /// Compute the same final hands as playback without evaluating the feet and
    /// head. Preserve missing solves for posture, even if playback can display
    /// a fallback. Gear and core distances still use the Float32 representation.
    fn inspection_hands(
        &self,
        time: f64,
        posture: &mut PostureSummary,
    ) -> (RigProfile, [crate::rig::HandSolution; 2]) {
        let body_phrase::Arms { profile, hands, .. } =
            self.playback_arms(time).expect("measured body");
        if profile.hand_frames.is_some() {
            let policy = self.requested_grip_profile.as_ref().unwrap_or(&profile);
            posture.observe(time, &profile, policy, hands);
        }
        let packed = match hands {
            [Some(left), Some(right)] => [left, right].map(|hand| crate::rig::HandSolution {
                reachable: true,
                ..clearance_arc::packed(hand)
            }),
            _ => pose_hands(&self.evaluate_rig(time)),
        };
        (profile, packed)
    }

    fn report_posture(&mut self, posture: PostureSummary) {
        let PostureSummary {
            failures,
            first,
            counts,
            worst,
        } = posture;
        if failures > 0 {
            // Also keep the union of failing times. Two coincident failures
            // becoming two separate ones must not win a whole-song comparison.
            self.path_failures.insert("posture", (failures, 0.));
            for (i, kind) in ["anatomy", "palm"].into_iter().enumerate() {
                if counts[i] > 0 {
                    self.path_failures.insert(kind, (counts[i], worst[i]));
                }
            }
            let [joints, palms] = counts;
            let mut diagnostic = Diagnostic::new("POSTURE_LIMIT", format!("Of {failures} affected time samples, {joints} exceed arm limits and {palms} violate the selected palm orientation. A sample can fail both checks."));
            diagnostic.time = first;
            self.plan.diagnostics.push(diagnostic);
        }
    }
    fn inspect_final_path(&mut self) {
        if let Some(ctx) = &self.equipment {
            if !ctx.geometry().unresolved_piece_ids.is_empty() {
                self.plan.diagnostics.push(Diagnostic::new("EQUIPMENT_LAYOUT_CLEARANCE",format!("악기·받침대 배치 확인 필요: {}. 표시된 배치는 충돌 없음이 확인되지 않았습니다.",ctx.geometry().unresolved_piece_ids.join(", "))));
            }
        }
        let Some(profile) = &self.profile else {
            return;
        };
        if self.equipment.is_none() && profile.hand_frames.is_none() {
            return;
        }
        let (mut torso_failures, mut torso_first, mut torso_minimum) = (0usize, None, 0_f64);
        let mut posture = PostureSummary::default();
        let times = self.inspection_times();
        let (mut failures, mut worst, mut first) = (0, 0.0f64, None);
        let (mut tool_failures, mut tool_worst, mut tool_first) = (0, 0.0f64, None);
        let (mut pair_failures, mut pair_worst, mut pair_first) = (0, 0.0f64, None);
        for time in times {
            let (turned, hands) = self.inspection_hands(time, &mut posture);
            if profile.hand_frames.is_some() {
                // Only negative distances contribute. The core query retains
                // the full solver's signed depth and its numerical reserve.
                let clearance = hands
                    .iter()
                    .enumerate()
                    .map(|(limb, hand)| -crate::clearance::core_penetration(&turned, limb, hand))
                    .fold(0_f64, f64::min);
                if clearance < -1e-6 {
                    torso_failures += 1;
                    torso_minimum = torso_minimum.min(clearance);
                    torso_first.get_or_insert(time);
                }
            }
            let Some(ctx) = &self.equipment else {
                continue;
            };
            let clear = self.equipment_clearance_at(time, &turned, &hands, ctx);
            if clear.minimum() < -0.00001 {
                failures += 1;
                worst = worst.max(-clear.minimum());
                first.get_or_insert(time);
            }
            if clear.physical_tool < -0.00001 {
                tool_failures += 1;
                tool_worst = tool_worst.max(-clear.physical_tool);
                tool_first.get_or_insert(time);
            }
            let clear = self.tool_pair_clearance_at(time, &turned, &hands);
            if clear < -0.00001 {
                pair_failures += 1;
                pair_worst = pair_worst.max(-clear);
                pair_first.get_or_insert(time);
            }
        }
        for (code, count, worst, first, obstacle) in [
            (
                "TOOL_EQUIPMENT_PATH_CLEARANCE",
                tool_failures,
                tool_worst,
                tool_first,
                "drum equipment",
            ),
            (
                "TOOL_PAIR_PATH_CLEARANCE",
                pair_failures,
                pair_worst,
                pair_first,
                "the other stick",
            ),
        ] {
            if count > 0 {
                self.path_failures.insert(code, (count, worst));
                let mut d = Diagnostic::new(code, format!("{count} sampled whole-stick paths intersect {obstacle} (minimum signed proxy clearance {:.1} mm). Original contact times are preserved; inspect the marked interval.", -worst * 1000.));
                d.time = first;
                self.plan.diagnostics.push(d);
            }
        }
        if failures > 0 {
            self.path_failures.insert("equipment", (failures, worst));
            let mut d=Diagnostic::new("EQUIPMENT_PATH_CLEARANCE",format!("준비·타격·회수·종료 경로 표본 {failures}곳에서 팔·스틱과 악기/받침대의 대리 형상 겹침이 남았습니다(최대 {:.1} mm). 원본 시각과 타점은 유지합니다.",worst*1000.));
            d.time = first;
            self.plan.diagnostics.push(d);
        }
        self.report_posture(posture);
        let (failures, first, minimum) = (torso_failures, torso_first, torso_minimum);
        if failures > 0 {
            self.path_failures.insert("torso", (failures, -minimum));
            let mut diagnostic = Diagnostic::new("UPPER_BODY_PATH_CLEARANCE", format!("{failures} sampled arm/tool paths intersect the ordinary torso core (minimum signed clearance {:.1} mm). Clothing is advisory; inspect the marked interval.", minimum * 1000.));
            diagnostic.time = first;
            self.plan.diagnostics.push(diagnostic);
        }
    }
    fn equipment_impact(&self, limb: usize, time: f64) -> bool {
        self.limbs[limb]
            .binary_search_by(|id| self.plan.hits[*id].time.total_cmp(&time))
            .is_ok()
    }

    fn equipment_choice(
        &self,
        profile: &RigProfile,
        ctx: &crate::equipment_motion::EquipmentContext,
        limb: usize,
        time: f64,
        impact: bool,
    ) -> u8 {
        let (tip, pitch) = self.raw_stroke_at(limb, time);
        crate::equipment_motion::correction(
            profile,
            ctx,
            limb,
            tip,
            -pitch,
            impact,
            self.contact_piece_at(limb, time),
        )
    }

    /// Only the provisional knots are independent. Interleave them to spread
    /// expensive passages over all slices, keeping each pair of hands together.
    pub(crate) fn equipment_slice(&self, offset: usize, stride: usize) -> Result<Vec<u8>, String> {
        self.equipment_slice_at(&prepared::equipment_times(&self.plan)?, offset, stride)
    }

    fn equipment_slice_at(
        &self,
        times: &[f64],
        offset: usize,
        stride: usize,
    ) -> Result<Vec<u8>, String> {
        let error = "장비 경로 분할 요청이 유효하지 않습니다.";
        let (Some(ctx), Some(profile)) = (&self.equipment, &self.profile) else {
            return Err(error.into());
        };
        if !(2..=MAX_GRIP_SLICES).contains(&stride) || offset >= stride {
            return Err(error.into());
        }
        if times.len() > prepared::MAX_EQUIPMENT_SAMPLES
            || times.iter().any(|&t| {
                !t.is_finite() || t < -PRE_ROLL || t > self.plan.duration + TAIL + 1. / 30.
            })
        {
            return Err(error.into());
        }
        let mut choices = Vec::with_capacity(2 * times.len().div_ceil(stride));
        for &time in times.iter().skip(offset).step_by(stride) {
            for limb in 0..2 {
                let impact = self.equipment_impact(limb, time);
                choices.push(self.equipment_choice(profile, ctx, limb, time, impact));
            }
        }
        Ok(choices)
    }

    fn prepare_equipment_path(&mut self, choices: Option<&[u8]>) -> Result<[Vec<f64>; 2], String> {
        if self.equipment.is_none() || self.profile.is_none() {
            return Ok([Vec::new(), Vec::new()]);
        }
        let mut rounds = EquipmentRounds::new(self)?;
        let mut first = choices;
        loop {
            if let Some(unsupported) = self.advance_equipment(&mut rounds, first.take())? {
                return Ok(unsupported);
            }
        }
    }

    // The serial and parallel solvers both build and validate the entire track
    // at every step. Only the independent lift and pitch choices may be delegated.
    fn advance_equipment(
        &mut self,
        rounds: &mut EquipmentRounds,
        choices: Option<&[u8]>,
    ) -> Result<Option<[Vec<f64>; 2]>, String> {
        let error = "장비 경로 분할 결과가 유효하지 않습니다.";
        let (Some(ctx), Some(profile)) = (&self.equipment, &self.profile) else {
            return Err(error.into());
        };
        let times = &rounds.pending;
        if choices.is_some_and(|v| v.len() != 2 * times.len()) {
            return Err(error.into());
        }
        let make_sample = |time, pair: Option<&[u8]>| {
            let mut lift = [0.; 2];
            let mut pitch = [0.; 2];
            for limb in 0..2 {
                let impact = self.equipment_impact(limb, time);
                let choice = pair.map_or_else(
                    || self.equipment_choice(profile, ctx, limb, time, impact),
                    |v| v[limb],
                );
                (lift[limb], pitch[limb]) =
                    crate::equipment_motion::decode_choice(choice, impact).ok_or(error)?;
            }
            Ok::<_, &str>(crate::equipment_motion::PathSample { time, lift, pitch })
        };
        let impacts = std::array::from_fn(|limb| {
            self.limbs[limb]
                .iter()
                .map(|id| self.plan.hits[*id].time)
                .collect()
        });
        let hits: [Vec<_>; 2] = std::array::from_fn(|limb| {
            self.limbs[limb]
                .iter()
                .map(|&i| &self.plan.hits[i])
                .collect()
        });
        let mut added = Vec::with_capacity(times.len());
        for (i, &time) in times.iter().enumerate() {
            added.push(make_sample(time, choices.map(|v| &v[2 * i..2 * i + 2]))?);
        }
        rounds.proposed.extend(added);
        rounds.proposed.sort_by(|a, b| a.time.total_cmp(&b.time));
        let mut track = rounds.proposed.clone();
        let mut unsupported = [Vec::new(), Vec::new()];
        // A safe knot does not certify the interpolated shaft. Refine only
        // failing interiors, retaining exact source times and the same rate,
        // geometry and total sample budgets. This is bounded sampled validation,
        // not a continuous collision certificate.

        let ceilings: Vec<_> = track
            .iter()
            .map(|sample| {
                std::array::from_fn(|limb| {
                    crate::equipment_motion::lift_ceiling(
                        ctx,
                        self.raw_stroke_at(limb, sample.time).0,
                        self.contact_piece_at(limb, sample.time),
                    )
                })
            })
            .collect();
        crate::equipment_motion::limit_rates_with_caps(&mut track, &impacts, &ceilings);
        for limb in 0..2 {
            unsupported[limb] = crate::contact_feasibility::preserve_impact_pitches(
                &mut track,
                profile,
                ctx,
                &hits[limb],
                limb,
            );
        }
        if rounds.refinement == 3 {
            self.equipment_path = track;
            return Ok(Some(unsupported));
        }
        let mut additional = Vec::new();
        for window in track.windows(2) {
            if window[1].time - window[0].time < 1.0 / 240.0 {
                continue;
            }
            let time = (window[0].time + window[1].time) * 0.5;
            let unsafe_interpolation = (0..2).any(|limb| {
                let (mut tip, pitch) = self.raw_stroke_at(limb, time);
                let (lift, offset) = crate::equipment_motion::sample(&track, time, limb);
                tip[1] += lift;
                crate::contact_feasibility::at_pitch(
                    profile,
                    limb,
                    tip,
                    -pitch + offset,
                    Some(ctx),
                    self.contact_piece_at(limb, time),
                )
                .is_none()
            });
            if unsafe_interpolation {
                additional.push(time);
            }
        }
        additional.truncate(prepared::MAX_EQUIPMENT_SAMPLES.saturating_sub(track.len()));
        if additional.is_empty() {
            self.equipment_path = track;
            return Ok(Some(unsupported));
        }
        rounds.pending = additional;
        rounds.refinement += 1;
        Ok(None)
    }
    /// A neutral pitch witness is provisional: coordinated facing and the
    /// selected hand graph may resolve it. Check the actual retained source
    /// pose, without another search or removing independent path diagnostics.
    fn source_pose_is_clear(&self, limb: usize, time: f64) -> bool {
        let hit_at = |limb: usize| {
            let ids = &self.limbs[limb];
            let index = ids.partition_point(|&id| self.plan.hits[id].time < time - 1e-9);
            ids.get(index)
                .map(|&id| &self.plan.hits[id])
                .filter(|hit| (hit.time - time).abs() <= 1e-9)
        };
        let (Some(hit), Some(profile), Some(ctx)) = (hit_at(limb), &self.profile, &self.equipment)
        else {
            return false;
        };
        let yaw = crate::body_motion::at(&self.body_turns, time);
        let profile = profile.turned(yaw);
        let requested = self.requested_grip_profile.as_ref().map(|p| p.turned(yaw));
        let controls = crate::hand_coordination::at_with_orientations(
            &self.hand_swivels,
            &self.hand_orientations,
            time,
        );
        let solve = |limb| {
            let (tip, pitch) = self.stroke_at(limb, time);
            self.hand_solution_at(time, limb, &profile, &controls, tip, pitch)
        };
        let Some(hand) = solve(limb) else {
            return false;
        };
        let clearance = crate::equipment_motion::tool_clearance(
            &profile,
            limb,
            &hand,
            ctx,
            Some(&hit.piece_id),
        );
        let contact_error = distance(hand.tip, hit.target);
        if !contact_error.is_finite()
            || contact_error >= 1e-8
            || !crate::hand_coordination::source_pose_valid(
                requested.as_ref().unwrap_or(&profile),
                limb,
                &hand,
                clearance,
            )
        {
            return false;
        }
        // A recovery pose can still be repaired independently. Simultaneous
        // real impacts, however, must share a physically valid tool pair.
        if hit_at(1 - limb).is_some() {
            let Some(other) = solve(1 - limb) else {
                return false;
            };
            let samples = [self.stroke_at(0, time), self.stroke_at(1, time)];
            let intended = self
                .count_in
                .sample(time, samples.map(|s| s.0), samples.map(|s| -s.1))
                .intended_stick_contact;
            let (left, right) = if limb == 0 {
                (&hand, &other)
            } else {
                (&other, &hand)
            };
            let margin = if self.count_in.is_active(time) {
                0.
            } else {
                crate::posture::MARGIN
            };
            let pair_clearance =
                crate::count_in::contact_tool_clearance(&profile, left, right, intended);
            if !pair_clearance.is_finite() || pair_clearance < margin - 1e-9 {
                return false;
            }
        }
        true
    }
    fn reconcile_source_pitch_warnings(&mut self, unsupported: [Vec<f64>; 2]) {
        for (limb, mut times) in unsupported.into_iter().enumerate() {
            times.retain(|&time| !self.source_pose_is_clear(limb, time));
            if let Some(&time) = times.first() {
                let mut diagnostic = Diagnostic::new("CONTACT_PITCH_LIMIT", format!("{} provisional impact pitches remain unresolved in the final source poses. Original contact times are preserved; inspect the marked interval.", times.len()));
                diagnostic.time = Some(time);
                self.plan.diagnostics.push(diagnostic);
            }
        }
    }
    fn prepare_tool_pair_path(&mut self, hints: &mut tool_pair_path::slices::Hints) {
        let (Some(profile), Some(ctx)) = (&self.profile, &self.equipment) else {
            return;
        };
        if profile.hand_frames.is_none() || self.equipment_path.is_empty() {
            return;
        }
        let times = tool_pair_path::check_times(&self.equipment_path);
        let inputs: Vec<_> = times
            .into_iter()
            .filter(|&time| hints.includes(time))
            .map(|time| {
                let samples = [self.stroke_at(0, time), self.stroke_at(1, time)];
                let weight = self.count_in.base_weight(time);
                let mut tips = samples.map(|s| s.0);
                let mut pitches = samples.map(|s| -s.1);
                for limb in 0..2 {
                    let (lift, pitch) =
                        crate::equipment_motion::sample(&self.equipment_path, time, limb);
                    tips[limb][1] -= lift * weight;
                    pitches[limb] -= pitch * weight;
                }
                tool_pair_path::Input {
                    time,
                    source_contacts: std::array::from_fn(|limb| {
                        self.limbs[limb]
                            .binary_search_by(|id| self.plan.hits[*id].time.total_cmp(&time))
                            .is_ok()
                    }),
                    cue_orientation: self.count_in.orientation(time),
                    profile: profile.turned(crate::body_motion::at(&self.body_turns, time)),
                    tips,
                    pitches,
                    equipment: ctx.clone(),
                    weight,
                    intended: std::array::from_fn(|limb| {
                        self.contact_piece_at(limb, time).map(str::to_owned)
                    }),
                    close_tool_approach: self.count_in.is_active(time),
                    intentional_contact: self
                        .count_in
                        .sample(time, samples.map(|s| s.0), samples.map(|s| -s.1))
                        .intended_stick_contact,
                }
            })
            .collect();
        let locks: Vec<_> = self
            .equipment_path
            .iter()
            .map(|sample| {
                std::array::from_fn(|limb| {
                    self.limbs[limb]
                        .binary_search_by(|id| self.plan.hits[*id].time.total_cmp(&sample.time))
                        .is_ok()
                })
            })
            .collect();
        tool_pair_path::route_with_hints::<true>(&mut self.equipment_path, &inputs, &locks, hints);
    }
    fn stroke_at(&self, limb: usize, time: f64) -> (Vec3, f64) {
        if limb >= 2 {
            return self.raw_stroke_at(limb, time);
        }
        // Only a count-in combines both hands. Elsewhere the opposite arm's
        // raw travel and equipment interpolation cannot affect this result.
        if !self.count_in.is_active(time) {
            let (mut tip, pitch) = self.raw_stroke_at(limb, time);
            let (lift, offset) = crate::equipment_motion::sample(&self.equipment_path, time, limb);
            tip[1] += lift;
            return (tip, pitch - offset);
        }
        let mut samples = [self.raw_stroke_at(0, time), self.raw_stroke_at(1, time)];
        for (i, s) in samples.iter_mut().enumerate() {
            let (lift, pitch) = crate::equipment_motion::sample(&self.equipment_path, time, i);
            s.0[1] += lift;
            s.1 -= pitch;
        }
        let cue = self
            .count_in
            .sample(time, samples.map(|s| s.0), samples.map(|s| -s.1));
        (cue.tips[limb], -cue.pitches[limb])
    }
    fn contact_piece_at(&self, limb: usize, time: f64) -> Option<&str> {
        if self.count_in.is_active(time) {
            None
        } else {
            self.stroke_surface_at(limb, time).piece()
        }
    }
    // Intended surface and phase depend only on the stroke windows. Keep
    // one selection rule without re-solving the obstacle-guided tip path.
    fn stroke_surface_at(&self, limb: usize, time: f64) -> StrokeSurface<'_> {
        self.raw_stroke::<false>(limb, time).2
    }
    fn raw_stroke_at(&self, limb: usize, time: f64) -> (Vec3, f64) {
        let sample = self.raw_stroke_with_piece(limb, time);
        (sample.0, sample.1)
    }
    fn rest_for_gap<'a>(
        &'a self,
        limb: usize,
        previous: Option<&'a Hit>,
        next: Option<&'a Hit>,
    ) -> (Vec3, Option<&'a str>) {
        let mut rest_piece = None;
        let rest = self.profile.as_ref().map_or_else(
            || rest_tip(limb),
            |profile| {
                if limb < 2 {
                    if previous.is_none() {
                        if let (Some(hit), Some(ready)) = (next, self.ready_poses.opening(limb)) {
                            rest_piece = Some(hit.piece_id.as_str());
                            return ready;
                        }
                    }
                    let home = if limb == 0 { "snare" } else { "hihat" };
                    if let Some((hit, ready)) =
                        previous.and_then(|h| self.ready_poses.nearby(limb, h).map(|p| (h, p)))
                    {
                        rest_piece = Some(hit.piece_id.as_str());
                        return ready;
                    }
                    let same_piece = previous.zip(next).filter(|(a, b)| a.piece_id == b.piece_id);
                    let ready = same_piece.map_or_else(
                        || self.ready_poses.home(limb),
                        |(hit, _)| self.ready_poses.repeated(limb, hit),
                    );
                    if let Some(ready) = ready {
                        rest_piece =
                            Some(same_piece.map_or(home, |(hit, _)| hit.piece_id.as_str()));
                        return ready;
                    }
                }
                profile.rest_tips[limb]
            },
        );
        (rest, rest_piece)
    }
    fn stroke_windows(
        &self,
        limb: usize,
        rest: Vec3,
        previous: Option<&Hit>,
        next: Option<&Hit>,
    ) -> (f64, f64) {
        if limb >= 2 {
            return (0.22, 0.18);
        }
        let start = previous.map_or(-PRE_ROLL, |h| h.time);
        let end = next.map_or(self.plan.duration + TAIL, |h| h.time);
        // The last paired accent releases together into the authored tail.
        // Keep its established two-hand recovery and the incoming grip.
        if let (Some(hit), None) = (previous, next) {
            if self.limbs[1 - limb]
                .last()
                .is_some_and(|&i| self.plan.hits[i].time == start)
            {
                return (
                    0.,
                    transfer::hand_transition_duration(distance(hit.target, rest), 0.18),
                );
            }
        }
        // A cue occupies both hands. Its own wrist and exit timings take
        // precedence over using any additional time on either side.
        let available = |t, before| {
            self.count_in.free_interval(t, 0.65).map_or(
                0.,
                |(a, b)| {
                    if before {
                        t - a
                    } else {
                        b - t
                    }
                },
            )
        };
        // When the other hand starts on this hand's rest at impact,
        // allow the original short recovery to clear the lane.
        let recovery = previous.map(|hit| {
            let travel = distance(hit.target, rest);
            if travel <= 0.06 {
                return (travel, 0.);
            }
            let other = &self.limbs[1 - limb];
            let at = other.partition_point(|&i| self.plan.hits[i].time < hit.time);
            let shared = other.get(at).is_some_and(|&i| {
                let simultaneous = &self.plan.hits[i];
                simultaneous.time == hit.time && distance(simultaneous.target, rest) <= 0.06
            });
            let clear = if shared { 0. } else { available(start, false) };
            (travel, clear)
        });
        transfer::hand_windows(
            end - start,
            next.map(|hit| (distance(rest, hit.target), available(end, true))),
            recovery,
        )
    }
    /// Canonical non-idle spans share the exact source/recovery/preparation
    /// boundaries used by the stroke evaluator. A wider physical path must not
    /// cross another source impact or replace an idle hold with a long drift.
    pub(crate) fn hand_path_spans(&self) -> [Vec<[f64; 2]>; 2] {
        std::array::from_fn(|limb| {
            let hits = &self.limbs[limb];
            let mut spans = Vec::new();
            for at in 0..=hits.len() {
                let previous = at.checked_sub(1).map(|i| &self.plan.hits[hits[i]]);
                let next = hits.get(at).map(|id| &self.plan.hits[*id]);
                let (rest, _) = self.rest_for_gap(limb, previous, next);
                let (preparation, recovery) = self.stroke_windows(limb, rest, previous, next);
                match (previous, next) {
                    (Some(a), Some(b)) if b.time - a.time <= recovery + preparation + 0.02 => {
                        spans.push([a.time, b.time]);
                    }
                    _ => {
                        if let Some(a) = previous {
                            spans.push([a.time, a.time + recovery]);
                        }
                        if let Some(b) = next {
                            spans.push([b.time - preparation, b.time]);
                        }
                    }
                }
            }
            for cue in self.count_in.transition_times().chunks_exact(4) {
                spans.extend([[cue[0], cue[1]], [cue[2], cue[3]]]);
            }
            for span in &mut spans {
                span[0] = span[0].max(-PRE_ROLL);
                span[1] = span[1].min(self.plan.duration + TAIL);
            }
            spans.retain(|span| span[1] > span[0] + 1e-9);
            spans.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));
            spans.dedup();
            spans
        })
    }
    fn hand_source_times(&self) -> [Vec<f64>; 2] {
        std::array::from_fn(|limb| {
            self.limbs[limb]
                .iter()
                .map(|&id| self.plan.hits[id].time)
                .collect()
        })
    }
    fn raw_stroke_with_piece(&self, limb: usize, time: f64) -> (Vec3, f64, StrokeSurface<'_>) {
        self.raw_stroke::<true>(limb, time)
    }
    fn raw_stroke<const GUIDE: bool>(
        &self,
        limb: usize,
        time: f64,
    ) -> (Vec3, f64, StrokeSurface<'_>) {
        let hits = &self.limbs[limb];
        let at = hits.partition_point(|id| self.plan.hits[*id].time <= time);
        let previous = at.checked_sub(1).map(|i| &self.plan.hits[hits[i]]);
        let next = hits.get(at).map(|id| &self.plan.hits[*id]);
        let (rest, rest_piece) = self.rest_for_gap(limb, previous, next);
        let transfer =
            |a: Vec3, b: Vec3, phase: f64, lift: f64, same_target: bool, duration: f64| {
                if GUIDE && limb < 2 {
                    if let Some(tip) = transfer::clearance_waypoint(
                        a,
                        b,
                        phase,
                        duration,
                        same_target,
                        self.equipment
                            .as_ref()
                            .map_or(&[], |ctx| ctx.geometry().bodies.as_slice()),
                        &self.plan.kit,
                    ) {
                        return tip;
                    }
                }
                let weight = smooth(phase.clamp(0.0, 1.0));
                let mut tip = lerp(a, b, weight);
                let clearance_lift = if GUIDE && limb < 2 {
                    transfer::lift(
                        a,
                        b,
                        phase,
                        lift,
                        duration,
                        same_target,
                        self.equipment
                            .as_ref()
                            .map_or(&[], |ctx| ctx.geometry().bodies.as_slice()),
                    )
                } else {
                    lift
                };
                // Keep the interval's coherent chord/arch. A separately clipped
                // shoulder-radius expansion can add/remove centimetres near a
                // grazing obstacle even while this underlying route is smooth.
                // Common arm/core/tool planning owns the physical posture checks.
                tip[1] += clearance_lift;
                tip
            };
        let foot = limb >= 2;
        let max_height = if foot {
            0.045
        } else {
            transfer::MAX_HAND_REBOUND
        };
        let stroke_pitch = |velocity: u8, interval: f64| {
            (0.12 + 0.30 * velocity as f64 / 127.0) * (interval / 0.20).min(1.0)
        };
        // Long moves to/from the ready position need time. If both windows
        // would overlap, connect the two source contacts directly instead of
        // abruptly abandoning an unfinished recovery for the next preparation.
        let (preparation, recovery) = self.stroke_windows(limb, rest, previous, next);
        match (previous, next) {
            (Some(prev), _) if (time - prev.time).abs() < 1e-9 => {
                (prev.target, 0.0, StrokeSurface::at(Some(&prev.piece_id)))
            }
            (Some(prev), Some(next)) if next.time - prev.time <= recovery + preparation + 0.02 => {
                let phase = (time - prev.time) / (next.time - prev.time);
                let height = max_height
                    * (0.35 + 0.65 * next.velocity as f64 / 127.0)
                    * ((next.time - prev.time) / 0.15).min(1.0);
                let envelope = sticking::stroke_envelope(phase, prev, next);
                let mut tip = transfer(
                    prev.target,
                    next.target,
                    phase,
                    envelope * height,
                    prev.piece_id == next.piece_id,
                    next.time - prev.time,
                );
                if !foot && distance(prev.target, next.target) < 1e-9 {
                    if let Some(profile) = &self.profile {
                        let other = 1 - limb;
                        let side = sub(profile.roots[limb], profile.roots[other]);
                        let width = side[0].hypot(side[2]).max(1e-9);
                        // Rebound follows the hand's own approach lane while the
                        // opposite hand can enter the shared contact point.
                        tip[0] += side[0] / width * envelope * height * 0.6;
                        tip[2] += side[2] / width * envelope * height * 0.6;
                        // A repeat returns to the same contact. Its tempo-scaled
                        // rebound may rise and separate the sticks, but must not
                        // demand farther shoulder reach than that contact. This
                        // upper radius cap allows inward retreat; grip, elbow and
                        // equipment constraints still require their own checks.
                        let root = profile.roots[limb];
                        let radius = distance(root, prev.target);
                        let reach = distance(root, tip);
                        if reach > radius && reach > 1e-9 {
                            tip = add(root, mul(sub(tip, root), radius / reach));
                        }
                    }
                }
                (
                    tip,
                    envelope * stroke_pitch(next.velocity, next.time - prev.time),
                    StrokeSurface {
                        from: Some(&prev.piece_id),
                        to: Some(&next.piece_id),
                        phase,
                    },
                )
            }
            (_, Some(next)) if next.time - time <= preparation => {
                let phase = 1.0 - (next.time - time) / preparation;
                let pulse = if foot
                    || preparation
                        <= transfer::hand_transition_duration(distance(rest, next.target), 0.22)
                {
                    (PI * phase).sin()
                } else {
                    transfer::ready_pulse(next.time - time, preparation, 0.11)
                };
                (
                    transfer(
                        rest,
                        next.target,
                        phase,
                        pulse * max_height * (0.35 + 0.65 * next.velocity as f64 / 127.0),
                        rest_piece == Some(next.piece_id.as_str()),
                        preparation,
                    ),
                    pulse * stroke_pitch(next.velocity, preparation),
                    StrokeSurface {
                        from: rest_piece,
                        to: Some(&next.piece_id),
                        phase,
                    },
                )
            }
            (Some(prev), _) if time - prev.time < recovery => {
                let phase = (time - prev.time) / recovery;
                let pulse = if foot
                    || recovery
                        <= transfer::hand_transition_duration(distance(prev.target, rest), 0.18)
                {
                    (PI * phase).sin()
                } else {
                    transfer::ready_pulse(time - prev.time, recovery, 0.09)
                };
                (
                    transfer(
                        prev.target,
                        rest,
                        phase,
                        pulse * max_height * 0.22,
                        rest_piece == Some(prev.piece_id.as_str()),
                        recovery,
                    ),
                    pulse * stroke_pitch(prev.velocity, recovery) * 0.35,
                    StrokeSurface {
                        from: Some(&prev.piece_id),
                        to: rest_piece,
                        phase,
                    },
                )
            }
            _ => (rest, 0.0, StrokeSurface::at(rest_piece)),
        }
    }

    /// Small toe-up preparation about the footboard hinge, with zero pitch at every
    /// immutable impact time and at rest. Squared sine keeps angular velocity
    /// continuous at the boundaries; rapid repetitions share one release arc.
    fn pedal_pitch_at(&self, limb: usize, time: f64) -> f64 {
        if limb == 2 {
            // The same absolute-time state moves the upper cymbal, pedal board
            // and sole marker for both literal opens and explicit short closes.
            return -0.18 * crate::hihat_motion::evaluate(&self.plan.hihat_motion, time);
        }
        let hits = &self.limbs[limb];
        let at = hits.partition_point(|id| self.plan.hits[*id].time <= time);
        let previous = at.checked_sub(1).map(|i| &self.plan.hits[hits[i]]);
        let next = hits.get(at).map(|id| &self.plan.hits[*id]);
        if previous.is_some_and(|hit| (time - hit.time).abs() < 1e-9) {
            return 0.0;
        }
        let Some(next) = next else {
            return 0.0;
        };
        let interval = previous.map_or(f64::INFINITY, |hit| next.time - hit.time);
        let window = if interval <= 0.32 { interval } else { 0.16 };
        let start = next.time - window;
        if time <= start {
            return 0.0;
        }
        let phase = (time - start) / (next.time - start);
        let amplitude = 0.18 * (0.35 + 0.65 * next.velocity as f64 / 127.0);
        -amplitude * (PI * phase).sin().powi(2)
    }

    pub fn inspect_pose(&self, song_time: f64) -> String {
        let song_time = if song_time.is_finite() {
            song_time.clamp(-PRE_ROLL, MAX_DURATION + 10.)
        } else {
            -PRE_ROLL
        };
        let (pose, profile) = self.rig_with_profile(song_time);
        let profile = profile.unwrap_or_else(RigProfile::primitive);
        let mut result = serde_json::to_value(crate::clearance::inspect(&profile, &pose))
            .expect("finite inspection");
        if let Some(contact) = self.snare_hoop_contact(song_time, &pose) {
            result["snareHoopContact"] = contact;
        }
        if let Some(ctx) = &self.equipment {
            let clear = self.equipment_clearance_at(song_time, &profile, &pose_hands(&pose), ctx);
            if clear.minimum().is_finite() {
                result["equipmentClearanceMeters"] = serde_json::json!(clear.minimum());
            }
            if clear.physical_tool.is_finite() {
                result["toolEquipmentClearanceMeters"] = serde_json::json!(clear.physical_tool);
            }
        }
        if self.profile.is_some() {
            let clear = self.tool_pair_clearance_at(song_time, &profile, &pose_hands(&pose));
            if clear.is_finite() {
                result["toolPairClearanceMeters"] = serde_json::json!(clear);
            }
        }
        let samples = [self.stroke_at(0, song_time), self.stroke_at(1, song_time)];
        let intended = self
            .count_in
            .sample(song_time, samples.map(|s| s.0), samples.map(|s| -s.1))
            .intended_stick_contact;
        result["intentionalStickContact"] = serde_json::json!(intended);
        if intended {
            let hands = pose_hands(&pose);
            let pair =
                crate::count_in::contact_pair_clearance(&profile, &hands[0], &hands[1], true);
            result["stickClearanceMeters"] = serde_json::json!(pair.sticks);
        }
        if let Some(cue) = self
            .count_in
            .cues
            .iter()
            .find(|c| (c.time - song_time).abs() <= 0.002)
        {
            result["countIn"] = serde_json::json!({"sourceEventId":cue.source_event_id,"time":cue.time,"contactPoint":cue.contact_point});
        }
        serde_json::to_string(&result).expect("finite inspection")
    }

    pub fn evaluate(&self, song_time: f64) -> Vec<f32> {
        let mut pose = self.evaluate_rig(song_time);
        pose.truncate(POSE_FLOATS);
        pose
    }

    /// v3: positions, four tool quaternions, then the coordinated torso quaternion.
    pub fn evaluate_rig(&self, song_time: f64) -> Vec<f32> {
        self.rig_with_profile(song_time).0
    }

    fn rig_with_profile(&self, song_time: f64) -> (Vec<f32>, Option<RigProfile>) {
        let time = if song_time.is_finite() {
            song_time.clamp(-PRE_ROLL, MAX_DURATION + 10.0)
        } else {
            -PRE_ROLL
        };
        let (yaw, posed_profile, hands) = self
            .playback_arms(time)
            .map_or((0., None, [None, None]), |f| {
                (f.yaw, Some(f.profile), f.hands)
            });
        let mut pose = Vec::with_capacity(RIG_POSE_FLOATS);
        let mut rotations = [[0.0, 0.0, 0.0, 1.0]; 4];
        for (limb, rotation) in rotations.iter_mut().enumerate() {
            if let Some(profile) = &posed_profile {
                if let Some(Some(solution)) = hands.get(limb) {
                    *rotation = solution.rotation;
                    for point in [
                        profile.roots[limb],
                        solution.middle,
                        solution.end,
                        solution.tip,
                    ] {
                        pose.extend(point.map(|x| x as f32));
                    }
                    continue;
                }
                let (tip, pitch) = self.stroke_at(limb, time);
                let pedal = self
                    .plan
                    .kit
                    .iter()
                    .find(|piece| piece.id == if limb == 2 { "pedalHat" } else { "kick" });
                let tool_pitch = if limb < 2 {
                    -pitch
                } else {
                    self.pedal_pitch_at(limb, time)
                };
                *rotation = if limb >= 2 {
                    pedal.map_or_else(
                        || pitch_rotation(profile.contact_rotations[limb], tool_pitch),
                        |piece| {
                            crate::equipment::pedal_rotation(
                                piece,
                                profile.contact_rotations[limb],
                                tool_pitch,
                            )
                        },
                    )
                } else {
                    pitch_rotation(profile.contact_rotations[limb], tool_pitch)
                };
                let offset = profile.offset(limb, *rotation);
                let root = profile.roots[limb];
                let desired_end = if limb < 2 {
                    sub(tip, offset)
                } else {
                    let id = if limb == 2 { "pedalHat" } else { "kick" };
                    let contact = self.plan.kit.iter().find(|p| p.id == id).map_or_else(
                        || pedal_contact(&self.plan, profile, limb),
                        |piece| {
                            crate::equipment::pedal_contact(piece, self.pedal_pitch_at(limb, time))
                        },
                    );
                    // Follow the board's rear hinge while retaining every leg
                    // and foot length. At an impact the board is flat, so the
                    // original source contact remains unchanged.
                    sub(contact, offset)
                };
                let (middle, end) = two_bone_lengths(
                    root,
                    desired_end,
                    profile.bend_poles[limb],
                    profile.lengths[limb],
                );
                for point in [root, middle, end, add(end, offset)] {
                    pose.extend(point.map(|x| x as f32));
                }
                continue;
            }
            let (tip, _) = self.stroke_at(limb, time);
            let (root, offset, pole) = if limb < 2 {
                (
                    ARM_ROOTS[limb],
                    STICK_VECTOR,
                    [if limb == 0 { -1.0 } else { 1.0 }, -0.5, -0.25],
                )
            } else {
                (LEG_ROOTS[limb - 2], TOE_VECTOR, [0.0, 0.0, 1.0])
            };
            let (middle, end) = two_bone(root, sub(tip, offset), pole);
            for point in [root, middle, end, add(end, offset)] {
                pose.extend(point.map(|x| x as f32));
            }
        }
        // Secondary head motion follows the same immutable timeline; body roots stay
        // fixed so visual expression cannot invalidate calibrated stick contacts.
        let nod = technique::accent_motion(&self.plan.hits, time);
        let (pelvis, chest, mut head) = posed_profile.as_ref().map_or(
            ([0.0, 0.71, -0.15], [0.0, 1.24, -0.10], [0.0, 1.62, -0.10]),
            |p| (p.pelvis, p.chest, p.head),
        );
        head[1] -= nod;
        head[2] += nod;
        for point in [pelvis, chest, head] {
            pose.extend(point.map(|x| x as f32));
        }
        for rotation in rotations {
            pose.extend(rotation.map(|x| x as f32));
        }
        pose.extend([0.0, (yaw * 0.5).sin() as f32, 0.0, (yaw * 0.5).cos() as f32]);
        (pose, posed_profile)
    }
}
