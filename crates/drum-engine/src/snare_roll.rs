//! Two nearby centre contacts give alternating sticks room to rebound.
//! Keep each hand on one exact point so its short return remains a repeat.
use super::*;
use crate::equipment_motion::EquipmentContext;

pub(super) const MAX_OFFSET: f64 = 0.016;
const ROLL_GAP_US: u64 = 70_000;
pub(super) const RIM_EXIT_US: u64 = 350_000;

pub(super) fn roll_pair(a: &Hit, b: &Hit) -> bool {
    (1..=ROLL_GAP_US).contains(&b.time_us.saturating_sub(a.time_us))
        && a.limb != b.limb
        && a.piece_id == b.piece_id
        && quiet_center(a)
        && quiet_center(b)
}

pub(super) fn quiet_center(hit: &Hit) -> bool {
    hit.instrument == Instrument::Snare && hit.articulation == "center" && hit.velocity <= 48
}

/// A short side-stick excursion can put both sticks through the same
/// sector on the way back to the head. Keep the musical radius and ease
/// each rim stroke toward its own shoulder. Do not split planted repeats.
fn rim_return(
    plan: &PerformancePlan,
    profile: &RigProfile,
    eq: &EquipmentContext,
    exit: usize,
    across: Vec3,
) -> Option<Vec<(usize, Vec3)>> {
    let rim = &plan.hits[exit];
    let piece = plan.kit.iter().find(|p| p.id == rim.piece_id)?;
    let (center, _, _) = crate::contact::surface(piece);
    let mut changes = Vec::with_capacity(2);
    for (i, hit) in plan.hits.iter().enumerate().skip(exit) {
        let limb = hit.limb?;
        if limb >= 2 {
            continue;
        }
        if hit.piece_id != rim.piece_id || hit.articulation != "sideStick" {
            break;
        }
        if changes.len() == 2
            || hit.time_us.saturating_sub(rim.time_us) > RIM_EXIT_US
            || plan.hand_overrides.contains_key(&hit.source_event_id)
        {
            return None;
        }
        let previous = plan.hits[..i].iter().rev().find(|h| h.limb == hit.limb)?;
        let next = plan.hits[i + 1..].iter().find(|h| h.limb == hit.limb)?;
        let direction = normalized(sub(hit.target, center));
        let side = mul(normalized(across), if limb == 0 { -0.25 } else { 0.25 });
        let mut candidate = hit.clone();
        candidate.target = add(
            center,
            mul(
                normalized(add(direction, side)),
                distance(center, hit.target),
            ),
        );
        for (h, limit) in [(previous, 2 * RIM_EXIT_US), (next, RIM_EXIT_US)] {
            if h.piece_id != rim.piece_id
                || h.articulation != "center"
                || plan.hand_overrides.contains_key(&h.source_event_id)
                || h.time_us.abs_diff(hit.time_us) > limit
                || distance(candidate.target, h.target) > MAX_TIP_SPEED * (hit.time - h.time).abs()
            {
                return None;
            }
        }
        if !crate::contact::valid_target(piece, candidate.target)
            || !profile_contact_reachable(profile, limb, &candidate, Some(eq), &plan.kit)
        {
            return None;
        }
        changes.push((i, candidate.target));
    }
    Some(changes)
}

pub(super) fn separate(plan: &mut PerformancePlan, profile: &RigProfile, eq: &EquipmentContext) {
    let hands: Vec<_> = plan
        .hits
        .iter()
        .enumerate()
        .filter(|(_, h)| !matches!(h.instrument, Instrument::Kick | Instrument::PedalHat))
        .map(|(i, _)| i)
        .collect();
    let rolls: Vec<_> = hands
        .chunk_by(|&a, &b| {
            let (a, b) = (&plan.hits[a], &plan.hits[b]);
            roll_pair(a, b) && a.target == b.target
        })
        .filter(|run| run.len() >= 3)
        .collect();
    for run in rolls {
        let first = run[0];
        let last = run[run.len() - 1];
        if run.iter().any(|&i| {
            let h = &plan.hits[i];
            h.limb.is_none() || plan.hand_overrides.contains_key(&h.source_event_id)
        }) {
            continue;
        }
        let hit = &plan.hits[first];
        let Some(piece) = plan
            .kit
            .iter()
            .find(|p| p.id == hit.piece_id && p.geometry.is_some())
        else {
            continue;
        };
        let (_, normal, radius) = crate::contact::surface(piece);
        let right = crate::clearance::body_axes(profile)[0];
        let across = sub(right, mul(normal, dot(normal, right) / dot(normal, normal)));
        if dot(across, across) < 1e-12 {
            continue;
        }
        let reach = MAX_OFFSET.min(0.12 * radius);
        let offset = mul(normalized(across), reach);
        let mut targets = [sub(hit.target, offset), add(hit.target, offset)];
        // The planner has already assigned every stroke. Check both boundaries
        // before moving either hand. A different rebound may straddle the run.
        let feasible = |limb: usize, target: Vec3| {
            let own = |h: &&Hit| h.limb == Some(limb);
            let mut candidate = hit.clone();
            candidate.target = target;
            let reaches = |from: &Hit, to: &Hit| {
                let dt = (to.time - from.time).abs();
                dt >= MIN_INTERVAL - 1e-9
                    && distance(from.target, candidate.target) <= MAX_TIP_SPEED * dt
            };
            let mut strokes = run.iter().map(|&i| &plan.hits[i]).filter(own);
            let Some(start) = strokes.next() else {
                return false;
            };
            let end = strokes.next_back().unwrap_or(start);
            plan.hits[..first].iter().rev().find(own).map_or_else(
                || {
                    distance(profile.rest_tips[limb], candidate.target)
                        <= MAX_TIP_SPEED * (start.time + PRE_ROLL)
                },
                |previous| reaches(previous, start),
            ) && plan.hits[last + 1..]
                .iter()
                .find(own)
                .is_none_or(|next| reaches(next, end))
                && crate::contact::valid_target(piece, candidate.target)
                && profile_contact_reachable(profile, limb, &candidate, Some(eq), &plan.kit)
        };
        if !feasible(0, targets[0]) || !feasible(1, targets[1]) {
            continue;
        }
        // Set up the finishing hand for a nearby side-stick without shifting
        // its point between rebounds. Keep the other hand on its own side.
        let end = &plan.hits[last];
        let limb = end.limb.unwrap();
        let exit = plan
            .hits
            .iter()
            .enumerate()
            .skip(last + 1)
            .find(|(_, h)| h.limb == end.limb);
        let mut rim_index = None;
        if let Some((index, rim)) = exit.filter(|(_, h)| {
            h.piece_id == end.piece_id
                && h.articulation == "sideStick"
                && h.time_us.saturating_sub(end.time_us) <= RIM_EXIT_US
                && !plan.hand_overrides.contains_key(&h.source_event_id)
        }) {
            let to = sub(rim.target, hit.target);
            let along_head = sub(to, mul(normal, dot(normal, to) / dot(normal, normal)));
            let outward = mul(normalized(offset), if limb == 0 { -1. } else { 1. });
            if dot(along_head, along_head) > 1e-12 {
                // Bisect up to a 120° turn, preserving at least half the
                // original lateral separation on this side of the head.
                let toward = normalized(along_head);
                if dot(outward, toward) >= -0.5 {
                    let angled = add(hit.target, mul(normalized(add(outward, toward)), reach));
                    if feasible(limb, angled) {
                        targets[limb] = angled;
                        rim_index = Some(index);
                    }
                }
            }
        }
        for &i in run {
            let h = &mut plan.hits[i];
            h.target = targets[h.limb.unwrap()];
        }
        if let Some(changes) = rim_index.and_then(|i| rim_return(plan, profile, eq, i, across)) {
            for (i, target) in changes {
                plan.hits[i].target = target;
            }
        }
    }
}
