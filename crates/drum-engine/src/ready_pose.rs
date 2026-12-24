//! Immutable ready-pose feasibility for one calibrated Motion. Repeated strokes
//! use the previous contact's exact target, including articulation-specific
//! targets on the same instrument. No playback-time or global cache is involved.
use crate::{
    equipment_motion::EquipmentContext,
    model::{Hit, PerformancePlan, Vec3},
    rig::RigProfile,
};
use std::collections::BTreeMap;

type Targets = BTreeMap<String, BTreeMap<[u64; 3], Option<Vec3>>>;
#[derive(Default, Debug, PartialEq)]
pub(super) struct ReadyPoses {
    home: [Option<Vec3>; 2],
    opening: [Option<Vec3>; 2],
    nearby: [BTreeMap<usize, Vec3>; 2],
    repeated: [Targets; 2],
}

impl ReadyPoses {
    pub(super) fn for_plan(
        plan: &PerformancePlan,
        limbs: &[Vec<usize>; 4],
        profile: Option<&RigProfile>,
        equipment: Option<&EquipmentContext>,
    ) -> Self {
        let Some(profile) = profile else {
            return Self::default();
        };
        let center =
            std::array::from_fn(|axis| (profile.roots[0][axis] + profile.roots[1][axis]) * 0.5);
        let mut cache = Self::default();
        for (limb, indices) in limbs.iter().enumerate().take(2) {
            let (home, articulation) = if limb == 0 {
                ("snare", "center")
            } else {
                ("hihat", "closed")
            };
            cache.home[limb] = plan
                .kit
                .iter()
                .find(|piece| piece.id == home)
                .and_then(|piece| {
                    let target = crate::contact::target(piece, articulation, center);
                    solve(profile, equipment, limb, target, home)
                });
            // A hand whose first stroke is on the far side of the kit
            // need not wait over its normal home and sweep across the body.
            if let Some(&index) = indices.first() {
                let hit = &plan.hits[index];
                let home = cache.home[limb].unwrap_or(profile.rest_tips[limb]);
                if hit.instrument == crate::model::Instrument::TomLow
                    && super::distance(home, hit.target) > profile.lengths[limb].iter().sum()
                {
                    cache.opening[limb] =
                        solve(profile, equipment, limb, hit.target, &hit.piece_id);
                }
            }
            for pair in indices.windows(2) {
                let hit = &plan.hits[pair[0]];
                let next = &plan.hits[pair[1]];
                if hit.piece_id != next.piece_id {
                    // A floor tom followed by a nearby crash should not send
                    // the hand across the entire kit and back between hits.
                    let home = cache.home[limb].unwrap_or(profile.rest_tips[limb]);
                    // A hand returning from the snare can cross the rising
                    // opposite stick on its way to a cymbal. If the next
                    // destination is on our own side, wait there instead.
                    if let Some(ready) =
                        uncrossed_rest(plan, &limbs[1 - limb], profile, limb, hit, next, home)
                    {
                        if valid(profile, equipment, limb, ready, &hit.piece_id) {
                            cache.nearby[limb].insert(hit.id, ready);
                            continue;
                        }
                    }
                    if nearby_pair(hit, next, home) {
                        // Rise out of the shell and draw back toward the
                        // player instead of hovering at the next attack.
                        let mut raised = super::lerp(hit.target, profile.rest_tips[limb], 0.30);
                        raised[1] = hit.target[1] + 0.10;
                        let ready = [raised, profile.rest_tips[limb]]
                            .into_iter()
                            .find(|&p| valid(profile, equipment, limb, p, &hit.piece_id))
                            .or_else(|| solve(profile, equipment, limb, hit.target, &hit.piece_id));
                        if let Some(ready) = ready {
                            cache.nearby[limb].insert(hit.id, ready);
                        }
                    }
                    continue;
                }
                // A high cymbal makes a useful ready point for another
                // stroke, but a poor place to hold both arms through a rest.
                if next.time - hit.time >= 2.0
                    && hit.target[1] - profile.rest_tips[limb][1] >= 0.18
                    && other_hand_quiet(plan, &limbs[1 - limb], hit.time, next.time)
                {
                    let home = profile.rest_tips[limb];
                    let mut rest = super::lerp(hit.target, home, 0.6);
                    let root = profile.roots[limb];
                    for axis in [0, 2] {
                        rest[axis] += 0.2 * (root[axis] - rest[axis]);
                    }
                    // Avoid a second large reach through the kit for short
                    // arms. A feasible rest alone cannot certify the entry
                    // and exit from that posture.
                    let budget = profile.lengths[limb].iter().sum::<f64>() * 2. / 3.;
                    if super::distance(hit.target, rest).max(super::distance(rest, next.target))
                        <= budget
                        && valid(profile, equipment, limb, rest, &hit.piece_id)
                    {
                        cache.nearby[limb].insert(hit.id, rest);
                        continue;
                    }
                }
                cache.repeated[limb]
                    .entry(hit.piece_id.clone())
                    .or_default()
                    .entry(hit.target.map(f64::to_bits))
                    .or_insert_with(|| solve(profile, equipment, limb, hit.target, &hit.piece_id));
            }
        }
        cache
    }
    pub(super) fn home(&self, limb: usize) -> Option<Vec3> {
        self.home[limb]
    }
    pub(super) fn opening(&self, limb: usize) -> Option<Vec3> {
        self.opening[limb]
    }
    pub(super) fn nearby(&self, limb: usize, hit: &Hit) -> Option<Vec3> {
        self.nearby[limb].get(&hit.id).copied()
    }
    pub(super) fn repeated(&self, limb: usize, hit: &Hit) -> Option<Vec3> {
        self.repeated[limb]
            .get(hit.piece_id.as_str())
            .and_then(|targets| targets.get(&hit.target.map(f64::to_bits)))
            .copied()
            .flatten()
    }
}

fn uncrossed_rest(
    plan: &PerformancePlan,
    other: &[usize],
    profile: &RigProfile,
    limb: usize,
    hit: &Hit,
    next: &Hit,
    home: Vec3,
) -> Option<Vec3> {
    use super::{distance, dot, lerp, sub, transfer::hand_transition_duration};
    use crate::model::Instrument::{Crash, Ride, Snare};
    let gap = next.time - hit.time;
    if hit.instrument != Snare
        || gap > 2.
        || gap
            <= hand_transition_duration(distance(hit.target, home), 0.18)
                + hand_transition_duration(distance(home, next.target), 0.22)
                + 0.02
    {
        return None;
    }
    let root = profile.roots[limb];
    let opposite = profile.roots[1 - limb];
    let side = sub(root, opposite);
    if dot(sub(home, opposite), side) >= 0. || dot(sub(next.target, root), side) <= 0. {
        return None;
    }
    let start = other.partition_point(|&i| plan.hits[i].time <= hit.time);
    let blocked = other[start..]
        .iter()
        .map(|&i| &plan.hits[i])
        .take_while(|h| h.time < next.time)
        .any(|h| matches!(h.instrument, Crash | Ride) && dot(sub(h.target, opposite), side) < 0.);
    blocked.then(|| lerp(profile.rest_tips[limb], next.target, 0.25))
}

fn other_hand_quiet(plan: &PerformancePlan, indices: &[usize], start: f64, end: f64) -> bool {
    let after = indices.partition_point(|&i| plan.hits[i].time <= start);
    indices.get(after).is_none_or(|&i| plan.hits[i].time >= end)
}

fn nearby_pair(hit: &Hit, next: &Hit, home: Vec3) -> bool {
    use super::distance;
    let gap = next.time - hit.time;
    if !(0.8..=2.).contains(&gap) {
        return false;
    }
    let direct = distance(hit.target, next.target);
    let out = distance(hit.target, home);
    let back = distance(next.target, home);
    out.min(back) > direct
        && out + back > 2. * direct + 0.25
        && gap
            > super::transfer::hand_transition_duration(out, 0.18)
                + super::transfer::hand_transition_duration(back, 0.22)
                + 0.02
}

fn solve(
    profile: &RigProfile,
    equipment: Option<&EquipmentContext>,
    limb: usize,
    target: Vec3,
    intended: &str,
) -> Option<Vec3> {
    let center =
        std::array::from_fn(|axis| (profile.roots[0][axis] + profile.roots[1][axis]) * 0.5);
    let side = crate::motion::sub(profile.roots[limb], center);
    let width = side[0].hypot(side[2]).max(1e-9);
    let ready = crate::motion::add(
        target,
        [side[0] / width * 0.035, 0.035, side[2] / width * 0.035],
    );
    valid(profile, equipment, limb, ready, intended).then_some(ready)
}

fn valid(
    profile: &RigProfile,
    equipment: Option<&EquipmentContext>,
    limb: usize,
    ready: Vec3,
    intended: &str,
) -> bool {
    if profile.hand_frames.is_some() && equipment.is_some() {
        crate::contact_feasibility::candidate(profile, limb, ready, 0., equipment, Some(intended))
            .is_some()
    } else {
        profile.reachable(limb, ready)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plan() -> PerformancePlan {
        let track = [
            0, 0x99, 38, 100, 0x83, 0x60, 0x99, 38, 100, 0x83, 0x60, 0x99, 38, 100, 0x83, 0x60,
            0x99, 38, 100, 0x83, 0x60, 0x99, 38, 100, 0x83, 0x60, 0xff, 0x2f, 0,
        ];
        let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
        bytes.extend((track.len() as u32).to_be_bytes());
        bytes.extend(track);
        crate::build_plan(
            &bytes,
            &crate::model::Selection {
                tracks: vec![0],
                ..crate::model::Selection::default()
            },
        )
        .unwrap()
    }

    #[test]
    fn nearby_destinations_keep_a_reachable_ready_point_on_the_departure_side() {
        let mut plan = plan();
        let profile = RigProfile::primitive();
        let a = [0.36, 0.98, 0.47];
        plan.hits[0].target = a;
        plan.hits[0].piece_id = "tomLow".into();
        plan.hits[1].target = [0.40, 1.17, 0.58];
        plan.hits[1].piece_id = "crashRight".into();
        plan.hits[1].time = plan.hits[0].time + 1.2;
        let limbs = [vec![], vec![0, 1], vec![], vec![]];
        let make = |p: &PerformancePlan| ReadyPoses::for_plan(p, &limbs, Some(&profile), None);
        let ready = make(&plan).nearby(1, &plan.hits[0]).unwrap();
        assert_eq!(ready[1], a[1] + 0.10);
        assert!(ready[0] > 0. && ready[0] < a[0]);
        assert!(!nearby_pair(
            &plan.hits[0],
            &plan.hits[1],
            [0.37, 1.02, 0.50]
        ));
        for gap in [0.25, 4.] {
            plan.hits[1].time = plan.hits[0].time + gap;
            assert!(make(&plan).nearby(1, &plan.hits[0]).is_none());
        }
    }

    #[test]
    fn high_repeats_lower_only_across_a_shared_break() {
        let mut plan = plan();
        let profile = RigProfile::primitive();
        let limbs = [vec![0, 2], vec![1, 3], vec![], vec![]];
        for (i, hit) in plan.hits.iter_mut().enumerate() {
            let limb = i % 2;
            hit.limb = Some(limb);
            hit.time = if i < 2 { 0. } else { 2. };
            hit.piece_id = ["crash", "crashRight"][limb].into();
            hit.target = [if limb == 0 { -0.42 } else { 0.42 }, 1.3, 0.6];
        }
        let make = |p: &PerformancePlan| ReadyPoses::for_plan(p, &limbs, Some(&profile), None);
        let relaxed = make(&plan);
        for limb in 0..2 {
            let hit = &plan.hits[limb];
            let rest = relaxed.nearby(limb, hit).unwrap();
            assert!(rest[1] < hit.target[1] && rest[1] > profile.rest_tips[limb][1]);
            assert!(rest[0].signum() == hit.target[0].signum() && rest[2] < hit.target[2]);
            assert!(profile.reachable(limb, rest));
        }
        // Changing only the returning target can also exceed the budget.
        let mut wide = plan.clone();
        wide.hits[2].target[0] += 0.8;
        assert_eq!(make(&wide).nearby(0, &wide.hits[0]), None);
        // The right hand keeps time while the left waits.
        plan.hits[1].time = 1.;
        let active = make(&plan);
        for limb in 0..2 {
            let hit = &plan.hits[limb];
            assert_eq!(active.nearby(limb, hit), None);
            assert!(active.repeated(limb, hit).unwrap()[1] > hit.target[1]);
        }
    }

    #[test]
    fn repeated_contacts_keep_distinct_targets_and_negative_results() {
        let mut plan = plan();
        let targets = [
            [-0.04, 0.95, 0.5],
            [0.04, 0.95, 0.5],
            [-0.04, 0.95, 0.5],
            [8., 0.95, 8.],
            [-0.04, 0.95, 0.5],
        ];
        for (hit, target) in plan.hits.iter_mut().zip(targets) {
            hit.target = target;
            hit.limb = Some(0);
        }
        let limbs = [vec![0, 1, 2, 3, 4], vec![], vec![], vec![]];
        let profile = RigProfile::primitive();
        let cache = ReadyPoses::for_plan(&plan, &limbs, Some(&profile), None);
        assert_eq!(cache.repeated[0]["snare"].len(), 3);
        assert_eq!(
            cache.repeated(0, &plan.hits[0]),
            Some([-0.04 - 0.035, 0.95 + 0.035, 0.5])
        );
        assert_eq!(
            cache.repeated(0, &plan.hits[1]),
            Some([0.04 - 0.035, 0.95 + 0.035, 0.5])
        );
        assert_eq!(cache.repeated(0, &plan.hits[3]), None);
        // A different calibration cannot reuse the previous Motion's witness.
        let mut distant = profile.clone();
        for root in &mut distant.roots[..2] {
            root[2] -= 5.;
        }
        let other = ReadyPoses::for_plan(&plan, &limbs, Some(&distant), None);
        assert_eq!(other.repeated(0, &plan.hits[0]), None);
        assert!(cache.repeated(0, &plan.hits[0]).is_some());
        assert_eq!(
            ReadyPoses::for_plan(&plan, &limbs, None, None),
            ReadyPoses::default()
        );
    }

    #[test]
    fn snare_return_yields_to_the_opposite_cymbal_approach_only_with_time_to_wait() {
        use crate::model::Instrument::{Crash, Ride};
        let profile = RigProfile::primitive();
        let mut p = plan();
        let home = [-0.45, 0.96, 0.45];
        let start = &mut p.hits[0];
        start.time = 1.;
        start.target = [-0.07, 0.82, 0.62];
        let opposite = &mut p.hits[1];
        opposite.time = 1.31;
        opposite.instrument = Crash;
        opposite.target = [-0.4, 1.16, 0.66];
        let next = &mut p.hits[2];
        next.time = 1.92;
        next.instrument = Ride;
        next.target = [0.62, 1.16, 0.62];
        let rest = |p: &PerformancePlan| {
            uncrossed_rest(p, &[1], &profile, 1, &p.hits[0], &p.hits[2], home)
        };
        assert!(rest(&p).unwrap()[0] > 0.);
        p.hits[1].time = 1.;
        assert!(rest(&p).is_none());
        p.hits[1].time = 1.31;
        p.hits[2].time = 1.42;
        assert!(rest(&p).is_none());
        p.hits[2].time = 1.92;
        p.hits[2].target[0] = -0.5;
        assert!(rest(&p).is_none());
    }

    #[test]
    fn distant_opening_tom_has_its_own_ready_pose_only_before_the_first_hit() {
        let mut plan = plan();
        let profile = RigProfile::primitive();
        let limbs = [vec![], vec![0, 1], vec![], vec![]];
        let cache = |p: &PerformancePlan| ReadyPoses::for_plan(p, &limbs, Some(&profile), None);
        let home = cache(&plan).home(1);
        assert_eq!(cache(&plan).opening(1), None);
        let hit = &mut plan.hits[0];
        hit.instrument = crate::model::Instrument::TomLow;
        hit.piece_id = "tomLow".into();
        hit.target = [0.50, 0.95, 0.47];
        let ready = cache(&plan);
        assert!(crate::motion::distance(ready.opening(1).unwrap(), plan.hits[0].target) < 0.06);
        assert_eq!(ready.home(1), home);
        plan.hits[0].target = home.unwrap();
        assert_eq!(cache(&plan).opening(1), None);
        plan.hits[0].target = [5., 0., 0.];
        assert_eq!(cache(&plan).opening(1), None);
    }

    #[test]
    fn prepared_restore_rebuilds_ready_cache_without_order_dependent_state() {
        let original = super::super::Motion::with_profile(plan(), RigProfile::primitive()).unwrap();
        assert!(!original.ready_poses.repeated[0].is_empty());
        let profile = serde_json::to_string(original.profile.as_ref().unwrap()).unwrap();
        let restored = super::super::Motion::from_prepared_json(
            &original.prepared_json(),
            &original.plan.midi_hash,
            &profile,
        )
        .unwrap();
        assert_eq!(original.ready_poses, restored.ready_poses);
        for time in [2.5, -0.5, 0.0, 1.25, 0.75, 1.5, 2.5, 0.0] {
            for limb in 0..4 {
                assert_eq!(
                    original.raw_stroke_with_piece(limb, time),
                    restored.raw_stroke_with_piece(limb, time)
                );
            }
            assert_eq!(original.evaluate_rig(time), restored.evaluate_rig(time));
        }
    }
}
