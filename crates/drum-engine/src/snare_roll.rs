//! Two nearby centre contacts give alternating sticks room to rebound.
//! Keep each hand on one exact point so its short return remains a repeat.
use super::*;
use crate::equipment_motion::EquipmentContext;

pub(super) const MAX_OFFSET: f64 = 0.016;
const ROLL_GAP_US: u64 = 70_000;
const RIM_EXIT_US: u64 = 350_000;

pub(super) fn quiet_center(hit: &Hit) -> bool {
    hit.instrument == Instrument::Snare && hit.articulation == "center" && hit.velocity <= 48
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
            (1..=ROLL_GAP_US).contains(&b.time_us.saturating_sub(a.time_us))
                && a.limb != b.limb
                && a.piece_id == b.piece_id
                && a.target == b.target
                && quiet_center(a)
                && quiet_center(b)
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
        let exit = plan.hits[last + 1..].iter().find(|h| h.limb == end.limb);
        if let Some(rim) = exit.filter(|h| {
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
                    }
                }
            }
        }
        for &i in run {
            let h = &mut plan.hits[i];
            h.target = targets[h.limb.unwrap()];
        }
    }
}
