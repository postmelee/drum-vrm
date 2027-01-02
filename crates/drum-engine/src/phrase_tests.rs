//! Authored phrase cases verify observable scheduling, rather than a particular
//! cost formula or the contents of a user's MIDI file.
use crate::interpretation::MappingProfile;
use crate::model::{PerformancePlan, Selection};
use crate::motion::Motion;
use crate::{build_plan, load_motion, rig::RigProfile};

fn vlq(mut value: u32) -> Vec<u8> {
    let mut out = vec![(value & 127) as u8];
    while value > 127 {
        value >>= 7;
        out.push((value as u8 & 127) | 128);
    }
    out.reverse();
    out
}
fn fixture(with_hat: bool) -> Vec<u8> {
    let mut track = vec![0, 0xff, 0x51, 3, 0x04, 0xf9, 0xc7]; // 326087 us/q, approximately184 BPM.
    for index in 0..24 {
        track.extend(vlq(if index == 0 { 0 } else { 120 }));
        track.extend([
            0x90,
            if index % 3 == 0 { 40 } else { 38 },
            if index % 2 == 0 { 110 } else { 60 },
        ]);
        if with_hat && index % 2 == 0 {
            track.extend([0, 0x90, 42, 72]);
        }
    }
    track.extend(vlq(480));
    track.extend([0xff, 0x2f, 0]);
    let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
    bytes.extend((track.len() as u32).to_be_bytes());
    bytes.extend(track);
    bytes
}
fn plan(with_hat: bool) -> PerformancePlan {
    build_plan(
        &fixture(with_hat),
        &Selection {
            tracks: vec![0],
            mapping_profile: MappingProfile::LogicDkdGm,
            ..Selection::default()
        },
    )
    .unwrap()
}
fn max_run(limbs: &[usize]) -> usize {
    let mut longest = 0;
    let mut run = 0;
    let mut previous = None;
    for &limb in limbs {
        run = if previous == Some(limb) { run + 1 } else { 1 };
        longest = longest.max(run);
        previous = Some(limb);
    }
    longest
}

#[test]
fn unaccompanied_fast_snare_uses_both_hands_with_original_accents_and_times() {
    let source = plan(false);
    let motion = Motion::with_profile(source.clone(), RigProfile::primitive()).unwrap();
    assert!(motion.plan.hits.iter().all(|hit| hit.limb.is_some()));
    let hands: Vec<_> = motion
        .plan
        .hits
        .iter()
        .map(|hit| hit.limb.unwrap())
        .collect();
    assert!(
        hands.iter().filter(|&&hand| hand == 0).count() >= 8,
        "{hands:?}"
    );
    assert!(
        hands.iter().filter(|&&hand| hand == 1).count() >= 8,
        "{hands:?}"
    );
    assert!(max_run(&hands) <= 2, "{hands:?}");
    for (index, hit) in motion.plan.hits.iter().enumerate() {
        assert_eq!(hit.tick, index as u64 * 120);
        assert_eq!(hit.time_us, (hit.tick * 326087 + 240) / 480);
        assert_eq!(hit.velocity, if index % 2 == 0 { 110 } else { 60 });
        assert_eq!(hit.source_event_id, source.hits[index].source_event_id);
        assert_eq!(hit.articulation, source.hits[index].articulation);
    }
}

#[test]
fn occupied_other_hand_is_respected_without_dropping_a_feasible_roll() {
    let source = plan(true);
    let motion = Motion::with_profile(source.clone(), RigProfile::primitive()).unwrap();
    assert!(
        motion.plan.hits.iter().all(|hit| hit.limb.is_some()),
        "{:?}",
        motion.plan.diagnostics
    );
    assert_eq!(motion.plan.hits.len(), 36);
    for (index, hit) in motion.plan.hits.iter().enumerate() {
        assert_eq!(hit.time_us, source.hits[index].time_us);
        assert_eq!(hit.velocity, source.hits[index].velocity);
        for other in motion
            .plan
            .hits
            .iter()
            .filter(|other| other.id != hit.id && other.time_us == hit.time_us)
        {
            assert_ne!(hit.limb, other.limb);
        }
    }
    for hand in 0..2 {
        let assigned: Vec<_> = motion
            .plan
            .hits
            .iter()
            .filter(|hit| hit.limb == Some(hand))
            .collect();
        for pair in assigned.windows(2) {
            assert!(pair[1].time - pair[0].time >= 0.045 - 1e-9);
        }
    }
}

#[test]
fn phrase_replanning_and_shuffled_seeks_survive_round_trip() {
    let source = plan(true);
    let profile = RigProfile::primitive();
    let motion = Motion::with_profile(source.clone(), profile.clone()).unwrap();
    let repeated = Motion::with_profile(source, profile.clone()).unwrap();
    assert_eq!(
        serde_json::to_value(&motion.plan).unwrap(),
        serde_json::to_value(&repeated.plan).unwrap()
    );
    let restored = load_motion(
        &serde_json::to_string(&motion.plan).unwrap(),
        Some(&serde_json::to_string(&profile).unwrap()),
    )
    .unwrap();
    let times = [-0.5, -0.1, 0.0, 0.03, 0.081522, 0.45, 0.98, 1.43, 1.9, 2.1];
    let forward: Vec<_> = times
        .iter()
        .map(|&time| motion.evaluate_rig(time))
        .collect();
    for index in [8, 0, 4, 2, 9, 1, 6, 7, 3, 5] {
        assert_eq!(forward[index], restored.evaluate_rig(times[index]));
        assert!(forward[index].iter().all(|value| value.is_finite()));
    }
}

fn short_plan(events: &[u8]) -> PerformancePlan {
    short_plan_for(events, MappingProfile::default())
}

fn short_plan_for(events: &[u8], mapping_profile: MappingProfile) -> PerformancePlan {
    let mut track = events.to_vec();
    track.extend([0x83, 0x60, 0xff, 0x2f, 0]);
    let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
    bytes.extend((track.len() as u32).to_be_bytes());
    bytes.extend(track);
    build_plan(
        &bytes,
        &Selection {
            tracks: vec![0],
            mapping_profile,
            ..Selection::default()
        },
    )
    .unwrap()
}

fn authored_sequence(events: &[(u32, u8, u8)]) -> PerformancePlan {
    let mut track = Vec::new();
    for &(delta, note, velocity) in events {
        track.extend(vlq(delta));
        track.extend([0x90, note, velocity]);
    }
    short_plan(&track)
}

#[test]
fn rapid_toms_and_mixed_fills_use_available_hands_without_retiming() {
    for notes in [
        vec![48; 24],
        vec![45; 24],
        vec![43; 24],
        (0..24).map(|index| [38, 48, 45, 43][index / 6]).collect(),
    ] {
        let events: Vec<_> = notes
            .iter()
            .enumerate()
            .map(|(index, &note)| (if index == 0 { 0 } else { 80 }, note, 95))
            .collect();
        let mut source = authored_sequence(&events);
        // Authored compact target fixture isolates sticking from the physical
        // default kit. Each tom is intentionally reachable by either hand.
        for piece in &mut source.kit {
            match piece.id.as_str() {
                "tomHigh" => piece.position = [-0.20, 0.95, 0.65],
                "tomMid" => piece.position = [0.20, 0.93, 0.65],
                "tomLow" => piece.position = [0.36, 0.80, 0.42],
                _ => {}
            }
        }
        for hit in &mut source.hits {
            hit.target = source
                .kit
                .iter()
                .find(|piece| piece.id == hit.piece_id)
                .unwrap()
                .position;
        }
        let motion = Motion::with_profile(source.clone(), RigProfile::primitive()).unwrap();
        let hands: Vec<_> = motion
            .plan
            .hits
            .iter()
            .map(|hit| hit.limb.unwrap())
            .collect();
        assert!(max_run(&hands) <= 2, "notes={notes:?}, hands={hands:?}");
        assert!(hands.contains(&0) && hands.contains(&1));
        for (before, after) in source.hits.iter().zip(&motion.plan.hits) {
            assert_eq!(before.time_us, after.time_us);
            assert_eq!(before.source_event_id, after.source_event_id);
            assert_eq!(before.velocity, after.velocity);
        }
    }
}

/// Original native geometry supplies measured hand/tool frames; positions come
/// from the current shared Studio layout, not the compact sticking-only fixture.
pub(crate) fn reference_native_phrase(events: &[(u32, u8, u8)]) -> (PerformancePlan, RigProfile) {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
    let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    let measured: Vec<crate::model::KitPiece> =
        serde_json::from_value(fixture["kit"].clone()).unwrap();
    let mut plan = authored_sequence(events);
    plan.kit = crate::model::default_kit();
    for piece in &mut plan.kit {
        piece.geometry = measured
            .iter()
            .find(|reference| reference.id == piece.id)
            .unwrap()
            .geometry
            .clone();
    }
    crate::contact::apply(&mut plan, &profile);
    (plan, profile)
}

#[test]
fn reference_rack_tom_fill_uses_both_hands_at_actual_head_contacts() {
    // Independently authored six-note phrase: two snare singles followed by
    // four rapid high-tom singles. Feet never consume the other hand. A raised
    // ready-pose certificate alone must not hide an unreachable impact.
    let (source, profile) = reference_native_phrase(&[
        (0, 38, 90),
        (80, 38, 80),
        (80, 50, 90),
        (80, 50, 80),
        (80, 50, 90),
        (80, 50, 80),
    ]);
    let target = source.hits[2].target;
    let equipment = crate::equipment_motion::EquipmentContext::for_kit(&source.kit);
    for limb in 0..2 {
        assert!(
            crate::contact_feasibility::hand_probe_fits(
                &profile,
                limb,
                target,
                equipment.as_deref(),
                Some("tomHigh")
            ),
            "reference high-tom contact/preparation is unavailable to hand {limb}"
        );
    }
    let mut planned = source.clone();
    crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
    let hands: Vec<_> = planned.hits[2..]
        .iter()
        .map(|hit| hit.limb.expect("all four tom hits remain assigned"))
        .collect();
    assert!(hands.contains(&0) && hands.contains(&1), "{hands:?}");
    assert!(max_run(&hands) <= 2, "{hands:?}");
    for (before, after) in source.hits.iter().zip(&planned.hits) {
        assert_eq!(before.time_us, after.time_us);
        assert_eq!(before.source_event_id, after.source_event_id);
        assert_eq!(before.velocity, after.velocity);
    }
}

#[test]
fn reference_simultaneous_snare_and_floor_tom_keep_independent_hands() {
    // A repeated two-surface chord is not an unaccompanied tom fill. Forcing
    // tom alternation here would steal the simultaneous snare's hand.
    let events: Vec<_> = (0..6)
        .flat_map(|index| {
            let velocity = if index % 2 == 0 { 75 } else { 105 };
            [
                (if index == 0 { 0 } else { 160 }, 38, velocity),
                (0, 43, velocity),
            ]
        })
        .collect();
    let (source, profile) = reference_native_phrase(&events);
    let mut planned = source.clone();
    crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
    for pair in planned.hits.chunks_exact(2) {
        assert_eq!(pair[0].time_us, pair[1].time_us);
        assert_eq!(pair[0].limb, Some(0));
        assert_eq!(pair[1].limb, Some(1));
    }
    for (before, after) in source.hits.iter().zip(&planned.hits) {
        assert_eq!(before.time_us, after.time_us);
        assert_eq!(before.source_event_id, after.source_event_id);
        assert_eq!(before.velocity, after.velocity);
    }
}

#[test]
fn raised_floor_tom_mount_keeps_an_unobstructed_fill_on_its_path() {
    // Independent single-stroke fill. The ride supports the tom but is never
    // struck. Neither the unchanged heads nor their clear transfers need
    // another hand or a different arm path after this small stand adjustment.
    let (mut source, profile) = reference_native_phrase(&[
        (0, 38, 72),
        (180, 50, 97),
        (240, 43, 105),
        (180, 50, 81),
        (240, 43, 96),
        (300, 38, 87),
    ]);
    let floor = source.kit.iter_mut().find(|p| p.id == "tomLow").unwrap();
    floor.position[1] += 0.02;
    crate::contact::apply(&mut source, &profile);
    let legs = Motion::with_profile(source.clone(), profile.clone()).unwrap();
    for piece in &mut source.kit {
        match piece.id.as_str() {
            "tomLow" => {
                piece.stand_rotation = None;
                piece.mount = Some(crate::model::PieceMount::StandClamp {
                    support_piece_id: "ride".into(),
                });
            }
            "ride" => {
                piece.position[0] += 0.005;
                piece.stand_rotation = Some(15_f64.to_radians());
            }
            _ => {}
        }
    }
    let clamp = Motion::with_profile(source, profile).unwrap();
    assert_eq!(legs.plan.hits.len(), 6);
    assert_eq!(clamp.plan.hits.len(), 6);
    for (a, b) in legs.plan.hits.iter().zip(&clamp.plan.hits) {
        assert!(a.limb.is_some());
        assert_eq!(a.limb, b.limb);
        assert_eq!(a.time_us, b.time_us);
        assert_eq!(a.target, b.target);
    }
    let mut worst = 0_f32;
    for frame in 0..=180 {
        let t = frame as f64 / 120.;
        let a = legs.evaluate_rig(t);
        let b = clamp.evaluate_rig(t);
        for i in 0..24 {
            worst = worst.max((a[i] - b[i]).abs());
        }
    }
    assert!(worst < 1e-6, "arm coordinate drift {worst} m");
}

fn authored_cross_body_floor_phrase() -> (PerformancePlan, RigProfile) {
    let events: Vec<_> = (0..8)
        .map(|index| (if index == 0 { 0 } else { 80 }, 43, 80 + index * 5))
        .collect();
    let (mut source, profile) = reference_native_phrase(&events);
    // An independently authored single-drum arrangement isolates body-aware
    // hand assignment from unrelated stands. Both hands can reach this head
    // with valid tool/posture witnesses; only the right approach clears the
    // ordinary torso. The same original native bones and hand frames apply.
    source.kit.retain(|piece| piece.id == "tomLow");
    source.kit[0].position = [0.45, 0.80, 0.50];
    crate::contact::apply(&mut source, &profile);
    (source, profile)
}

fn assert_phrase_sources_unchanged(source: &PerformancePlan, planned: &PerformancePlan) {
    assert_eq!(
        serde_json::to_value(&source.source_events).unwrap(),
        serde_json::to_value(&planned.source_events).unwrap()
    );
    assert_eq!(source.hits.len(), planned.hits.len());
    for (before, after) in source.hits.iter().zip(&planned.hits) {
        assert_eq!(before.source_event_id, after.source_event_id);
        assert_eq!(before.time_us, after.time_us);
        assert_eq!(before.time, after.time);
        assert_eq!(before.velocity, after.velocity);
    }
}

#[test]
fn quiet_alternating_center_roll_keeps_short_rebounds_on_restore() {
    // At 120 BPM and 480 PPQ a hand repeats after 38.54 ms.
    let events = [(0, 38, 40), (18, 38, 48), (19, 38, 35), (18, 38, 42)];
    let (source, profile) = reference_native_phrase(&events);
    let mut planned = source.clone();
    crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
    assert_phrase_sources_unchanged(&source, &planned);
    let snare = planned.kit.iter().find(|p| p.id == "snare").unwrap();
    for pair in planned.hits.windows(2) {
        assert_ne!(pair[0].limb.unwrap(), pair[1].limb.unwrap());
        assert_ne!(pair[0].target, pair[1].target);
    }
    for triple in planned.hits.windows(3) {
        assert_eq!(triple[0].target, triple[2].target);
    }
    let right = crate::clearance::body_axes(&profile)[0];
    for (before, after) in source.hits.iter().zip(&planned.hits) {
        assert!(crate::contact::valid_target(snare, after.target));
        let offset = crate::motion::sub(after.target, before.target);
        let lateral = offset
            .into_iter()
            .zip(right)
            .map(|(x, y)| x * y)
            .sum::<f64>();
        assert_eq!(lateral > 0., after.limb == Some(1));
    }
    let motion = Motion::with_profile(source, profile.clone()).unwrap();
    let restored = Motion::from_prepared_json(
        &motion.prepared_json(),
        &motion.plan.midi_hash,
        &serde_json::to_string(&profile).unwrap(),
    )
    .unwrap();
    for h in motion.plan.hits.iter().rev() {
        assert_eq!(restored.evaluate_rig(h.time), motion.evaluate_rig(h.time));
    }
    let raw = authored_sequence(&events);
    assert!(raw.hits.iter().all(|h| h.limb.is_some()));
    assert!(load_motion(&serde_json::to_string(&raw).unwrap(), None).is_ok());
}

#[test]
fn quiet_roll_prepares_only_the_finishing_hand_for_a_nearby_side_stick() {
    use crate::motion::distance;
    // The opposite hand plays a backbeat while the final roll hand goes
    // to the hoop. A delayed side-stick leaves the usual split untouched.
    let prepare = |gap| {
        let (source, profile) = reference_native_phrase(&[
            (0, 38, 38),
            (30, 38, 34),
            (24, 38, 37),
            (25, 38, 42),
            (20, 38, 36),
            (80, 38, 82),
            (gap, 37, 91),
        ]);
        let mut plan = source.clone();
        crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
        assert_phrase_sources_unchanged(&source, &plan);
        assert!(plan.hits.iter().all(|h| h.limb.is_some()));
        assert_eq!(plan.hits[0].target, plan.hits[2].target);
        assert_eq!(plan.hits[2].target, plan.hits[4].target);
        assert_eq!(plan.hits[1].target, plan.hits[3].target);
        (source.hits[0].target, plan.hits)
    };
    let (center, near) = prepare(170);
    let (_, far) = prepare(430);
    assert_eq!(near[4].limb, near[6].limb);
    assert_ne!(near[4].limb, near[5].limb);
    assert_eq!(near[4].limb, far[4].limb);
    assert_eq!(near[3].target, far[3].target);
    assert_eq!(near[6].target, far[6].target);
    let rim = near[6].target;
    assert!(distance(near[4].target, rim) < distance(far[4].target, rim));
    assert!((distance(near[4].target, center) - distance(far[4].target, center)).abs() < 1e-9);
}

#[test]
fn side_sticks_between_a_roll_and_a_return_to_center_keep_their_radius_and_split_sides() {
    use crate::motion::{distance, sub};
    let (source, profile) = reference_native_phrase(&[
        (0, 38, 38),
        (30, 38, 34),
        (24, 38, 37),
        (25, 38, 42),
        (20, 38, 36),
        (80, 38, 82),
        (160, 37, 91),
        (140, 37, 82),
        (120, 38, 42),
        (48, 38, 89),
    ]);
    let mut plan = source.clone();
    crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
    assert_phrase_sources_unchanged(&source, &plan);
    let snare = source.kit.iter().find(|p| p.id == "snare").unwrap();
    let (center, _, _) = crate::contact::surface(snare);
    let right = crate::clearance::body_axes(&profile)[0];
    assert_ne!(plan.hits[6].limb, plan.hits[7].limb);
    for i in [6, 7] {
        let before = source.hits[i].target;
        let after = plan.hits[i].target;
        assert!((distance(after, center) - distance(before, center)).abs() < 1e-9);
        let delta = sub(after, before);
        let shift = delta
            .into_iter()
            .zip(right)
            .map(|(a, b)| a * b)
            .sum::<f64>();
        assert!(shift.abs() > 1e-3);
        assert_eq!(shift > 0., plan.hits[i].limb == Some(1));
    }
    let mut edited = source.clone();
    edited.hand_overrides.insert(
        source.hits[7].source_event_id.clone(),
        plan.hits[7].limb.unwrap(),
    );
    crate::motion::assign_measured_contacts_for_test(&mut edited, &profile);
    for i in [6, 7] {
        assert_eq!(edited.hits[i].target, source.hits[i].target);
    }
}

#[test]
fn two_contact_roll_skips_accents_slow_taps_and_hand_edits() {
    for (step, velocity, edited) in [(30, 49, false), (80, 40, false), (30, 40, true)] {
        let (source, profile) =
            reference_native_phrase(&[(0, 38, 36), (step, 38, velocity), (step, 38, 33)]);
        let mut planned = source.clone();
        if edited {
            planned
                .hand_overrides
                .insert(source.hits[0].source_event_id.clone(), 0);
        }
        crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
        for (a, b) in source.hits.iter().zip(&planned.hits) {
            assert_eq!(a.target, b.target);
            assert!(b.limb.is_some());
        }
    }
}

#[test]
fn short_rebound_requires_quiet_interleaved_center_strokes_in_both_planner_and_loader() {
    for events in [
        [(0, 38, 40), (16, 38, 40), (16, 38, 40)], // shorter than 35 ms
        [(0, 38, 40), (6, 38, 40), (31, 38, 40)],  // near-simultaneous lead
        [(0, 38, 40), (18, 38, 49), (19, 38, 40)],
        [(0, 38, 40), (18, 40, 40), (19, 38, 40)],
        [(0, 38, 40), (18, 42, 40), (19, 38, 40)],
    ] {
        let mut plan = authored_sequence(&events);
        assert!(plan.hits.iter().any(|h| h.limb.is_none()), "{events:?}");
        for (h, limb) in plan.hits.iter_mut().zip([0, 1, 0]) {
            h.limb = Some(limb);
        }
        assert!(load_motion(&serde_json::to_string(&plan).unwrap(), None).is_err());
    }
}

#[test]
fn simultaneous_floor_and_rack_toms_use_separate_reachable_hands() {
    for (a, b) in [(41, 45), (47, 41), (43, 47), (45, 43)] {
        let (source, profile) = reference_native_phrase(&[
            (0, a, 96),
            (0, 36, 82),
            (0, b, 90),
            (240, a, 96),
            (0, b, 90),
        ]);
        let mut planned = source.clone();
        crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
        assert_phrase_sources_unchanged(&source, &planned);
        let eq = crate::equipment_motion::EquipmentContext::for_kit(&planned.kit);
        for h in &planned.hits {
            let piece = planned.kit.iter().find(|p| p.id == h.piece_id).unwrap();
            assert!(crate::contact::valid_target(piece, h.target));
            if h.instrument == crate::model::Instrument::TomMid {
                assert_ne!(source.hits[h.id].target, h.target);
                assert!(crate::contact_feasibility::has_clear_body_approach(
                    &profile,
                    0,
                    h.target,
                    eq.as_deref(),
                    Some(&h.piece_id)
                ));
            } else {
                assert_eq!(source.hits[h.id].target, h.target);
            }
            assert_eq!(
                h.limb,
                Some(match h.note {
                    36 => 3,
                    41 | 43 => 1,
                    _ => 0,
                })
            );
        }
    }
}

#[test]
fn tom_pair_preserves_explicit_hands_and_does_not_hide_impossible_chords() {
    let (mut plan, profile) = reference_native_phrase(&[
        (0, 45, 95),
        (0, 41, 92),
        (240, 45, 95),
        (0, 41, 92),
        (0, 38, 92),
    ]);
    let forced = plan.hits[0].source_event_id.clone();
    plan.hand_overrides.insert(forced, 1);
    let original = plan.hits.clone();
    crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
    for (before, after) in original.iter().zip(&plan.hits) {
        assert_eq!(before.target, after.target);
        assert_eq!(before.time_us, after.time_us);
    }
    assert!(plan.hits[0].limb != Some(0));
    assert!(plan.hits[2..].iter().any(|hit| hit.limb.is_none()));
}

#[test]
fn isolated_tom_and_ride_share_the_kit_without_moving_the_cymbal_contact() {
    // Include a pedal between the two near-simultaneous hand strikes.
    for (first, last) in [(43, 51), (51, 43)] {
        let (source, profile) =
            reference_native_phrase(&[(0, first, 100), (2, 36, 95), (6, last, 92)]);
        let mut planned = source.clone();
        crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
        assert_phrase_sources_unchanged(&source, &planned);
        for (original, hit) in source.hits.iter().zip(&planned.hits) {
            if hit.note == 43 {
                let piece = planned.kit.iter().find(|p| p.id == hit.piece_id).unwrap();
                assert_eq!(hit.limb, Some(0));
                assert_ne!(hit.target, original.target);
                assert!(crate::contact::valid_target(piece, hit.target));
            } else {
                assert_eq!(hit.limb, Some(if hit.note == 51 { 1 } else { 3 }));
                assert_eq!(hit.target, original.target);
            }
        }
    }
}

#[test]
fn tom_contact_stays_put_for_spaced_notes_and_explicit_hands() {
    for (gap, forced) in [(160, false), (0, true)] {
        let (mut source, profile) = reference_native_phrase(&[(0, 43, 100), (gap, 51, 92)]);
        if forced {
            source
                .hand_overrides
                .insert(source.hits[0].source_event_id.clone(), 1);
        }
        let target = source.hits[0].target;
        crate::motion::assign_measured_contacts_for_test(&mut source, &profile);
        assert_eq!(source.hits[0].target, target);
    }
}

#[test]
fn a_clear_body_approach_takes_priority_over_fast_fill_alternation() {
    let (source, profile) = authored_cross_body_floor_phrase();
    let target = source.hits[0].target;
    let equipment = crate::equipment_motion::EquipmentContext::for_kit(&source.kit);
    for limb in 0..2 {
        assert!(crate::contact_feasibility::hand_probe_fits(
            &profile,
            limb,
            target,
            equipment.as_deref(),
            Some("tomLow")
        ));
        assert_eq!(
            crate::contact_feasibility::has_clear_body_approach(
                &profile,
                limb,
                target,
                equipment.as_deref(),
                Some("tomLow")
            ),
            limb == 1
        );
    }
    let mut planned = source.clone();
    crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
    assert!(planned.hits.iter().all(|hit| hit.limb == Some(1)));
    assert_phrase_sources_unchanged(&source, &planned);
}

#[test]
fn a_body_witness_preference_does_not_override_an_explicit_hand_choice() {
    let (mut source, profile) = authored_cross_body_floor_phrase();
    let overridden = source.hits[3].source_event_id.clone();
    source.hand_overrides.insert(overridden.clone(), 0);
    let mut planned = source.clone();
    crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
    for hit in &planned.hits {
        assert_eq!(
            hit.limb,
            Some(usize::from(hit.source_event_id != overridden))
        );
    }
    assert_eq!(planned.hand_overrides, source.hand_overrides);
    assert_phrase_sources_unchanged(&source, &planned);
}

#[test]
fn a_missing_neutral_body_witness_does_not_drop_the_only_available_hat_hand() {
    let events: Vec<_> = (0..8)
        .map(|index| (if index == 0 { 0 } else { 240 }, 42, 75))
        .collect();
    let (source, profile) = reference_native_phrase(&events);
    let target = source.hits[0].target;
    let equipment = crate::equipment_motion::EquipmentContext::for_kit(&source.kit);
    for limb in 0..2 {
        assert!(!crate::contact_feasibility::has_clear_body_approach(
            &profile,
            limb,
            target,
            equipment.as_deref(),
            Some("hihat")
        ));
    }
    assert!(crate::contact_feasibility::hand_probe_fits(
        &profile,
        1,
        target,
        equipment.as_deref(),
        Some("hihat")
    ));
    let mut planned = source.clone();
    crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
    assert!(planned.hits.iter().all(|hit| hit.limb == Some(1)));
    assert_phrase_sources_unchanged(&source, &planned);
}

fn reachable_crashes(plan: &mut PerformancePlan) {
    // An authored compact kit makes the left cymbal reachable by either hand;
    // a preference must never make an unreachable default target look feasible.
    for (piece, target) in [
        ("crash", [-0.35, 1.12, 0.48]),
        ("crashRight", [0.38, 1.12, 0.48]),
    ] {
        plan.kit
            .iter_mut()
            .find(|entry| entry.id == piece)
            .unwrap()
            .position = target;
        for hit in plan.hits.iter_mut().filter(|hit| hit.piece_id == piece) {
            hit.target = target;
        }
    }
}

#[test]
fn studio_crash_continues_the_crossed_hat_hand_but_releases_after_a_floor_fill() {
    // The compact sticking fixtures bypass the equipment and torso checks
    // that can reverse the groove role on a measured Studio kit.
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
    let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    for hat in [42, 46] {
        let (mut plan, _) = reference_native_phrase(&[
            (0, hat, 85),
            (240, 38, 92),
            (0, hat, 85),
            (240, hat, 82),
            (240, 49, 116),
            (0, 36, 105),
            (480, hat, 80),
            (0, 38, 88),
            (240, 43, 105),
            (120, 49, 118),
            (480, hat, 86),
        ]);
        let floor = plan.hits[8].source_event_id.clone();
        plan.hand_overrides.insert(floor, 1);
        let before = plan.hits.clone();
        crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
        for (old, hit) in before.iter().zip(&plan.hits) {
            assert_eq!(hit.time_us, old.time_us);
            assert_eq!(hit.source_event_id, old.source_event_id);
            assert_eq!(hit.piece_id, old.piece_id);
            let expected = match hit.note {
                36 => 3,
                38 => 0,
                49 if hit.id == 9 => 0,
                _ => 1,
            };
            assert_eq!(hit.limb, Some(expected), "hit {}", hit.id);
        }
        plan.hand_overrides
            .insert(plan.hits[4].source_event_id.clone(), 0);
        crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
        assert_eq!(plan.hits[4].limb, Some(0));
    }
}

#[test]
fn crash_replacing_a_hat_beat_keeps_the_groove_hand() {
    let mut source = authored_sequence(&[
        (0, 42, 75),
        (240, 42, 70),
        (240, 49, 110),
        (240, 42, 75),
        (240, 42, 70),
    ]);
    reachable_crashes(&mut source);
    let motion = Motion::with_profile(source, RigProfile::primitive()).unwrap();
    assert!(
        motion.plan.hits.iter().all(|hit| hit.limb == Some(1)),
        "{:?}",
        motion
            .plan
            .hits
            .iter()
            .map(|hit| (hit.note, hit.limb))
            .collect::<Vec<_>>()
    );
}

#[test]
fn a_backbeat_with_a_hat_does_not_turn_the_next_crash_into_a_fill_exit() {
    for chord in [[38, 42], [42, 38]] {
        let mut source = authored_sequence(&[
            (0, 42, 75),
            (480, chord[0], 90),
            (0, chord[1], 90),
            (240, 49, 110),
            (240, 42, 75),
        ]);
        reachable_crashes(&mut source);
        let motion = Motion::with_profile(source, RigProfile::primitive()).unwrap();
        for hit in &motion.plan.hits {
            assert_eq!(hit.limb, Some(usize::from(hit.note != 38)));
        }
    }
}

#[test]
fn simultaneous_hat_crash_and_dual_crash_keep_both_original_impacts() {
    let mut source = authored_sequence(&[
        (0, 42, 75),
        (240, 42, 70),
        (0, 49, 110),
        (480, 49, 110),
        (0, 57, 115),
        (240, 42, 70),
    ]);
    reachable_crashes(&mut source);
    let motion = Motion::with_profile(source.clone(), RigProfile::primitive()).unwrap();
    assert_eq!(motion.plan.hits.len(), source.hits.len());
    for (before, after) in source.hits.iter().zip(&motion.plan.hits) {
        assert_eq!(before.time_us, after.time_us);
        assert_eq!(before.source_event_id, after.source_event_id);
        assert!(after.limb.is_some());
    }
    for pair in [[1, 2], [3, 4]] {
        assert_ne!(
            motion.plan.hits[pair[0]].limb,
            motion.plan.hits[pair[1]].limb
        );
    }
    assert_eq!(motion.plan.hits[1].limb, Some(1));
    assert_eq!(motion.plan.hits[2].limb, Some(0));
    assert_eq!(motion.plan.hits[3].limb, Some(0));
    assert_eq!(motion.plan.hits[4].limb, Some(1));
}

#[test]
fn crash_and_head_chords_open_outward_across_a_groove_and_ignore_the_kick() {
    for head in [38, 48, 45] {
        for notes in [[head, 49], [49, head]] {
            let mut plan = authored_sequence(&[
                (0, 42, 75),
                (240, notes[0], 105),
                (0, 36, 96),
                (0, notes[1], 110),
                (120, 45, 92),
            ]);
            reachable_crashes(&mut plan);
            let source = plan.clone();
            crate::motion::assign_measured_contacts_for_test(&mut plan, &RigProfile::primitive());
            for (before, after) in source.hits.iter().zip(&plan.hits) {
                assert_eq!(before.time_us, after.time_us);
                if after.tick == 240 {
                    assert_eq!(
                        after.limb,
                        Some(match after.note {
                            49 => 0,
                            36 => 3,
                            _ => 1,
                        })
                    );
                }
            }
        }
    }
}

#[test]
fn a_fast_pickup_changes_its_lead_when_the_destination_switches_sides() {
    for (crash, lead) in [(49, 1), (57, 0)] {
        let mut plan = authored_sequence(&[(0, 38, 88), (0, 36, 98), (96, crash, 110)]);
        reachable_crashes(&mut plan);
        crate::motion::assign_measured_contacts_for_test(&mut plan, &RigProfile::primitive());
        assert_eq!(plan.hits[0].limb, Some(lead));
        assert_eq!(plan.hits[2].limb, Some(1 - lead));
        plan.hand_overrides
            .insert(plan.hits[0].source_event_id.clone(), 1 - lead);
        crate::motion::assign_measured_contacts_for_test(&mut plan, &RigProfile::primitive());
        assert_eq!(plan.hits[0].limb, Some(1 - lead));
    }
}

#[test]
fn snare_crash_between_a_tom_chord_and_a_solo_hat_can_resume_the_groove() {
    let mut plan = authored_sequence(&[
        (0, 43, 96),
        (0, 49, 110),
        (300, 38, 102),
        (0, 49, 108),
        (300, 46, 85),
        (0, 36, 98),
    ]);
    reachable_crashes(&mut plan);
    crate::motion::assign_measured_contacts_for_test(&mut plan, &RigProfile::primitive());
    let hand = |note, tick| {
        plan.hits
            .iter()
            .find(|h| h.note == note && h.tick == tick)
            .unwrap()
            .limb
    };
    assert_eq!(hand(49, 0), Some(0));
    assert_eq!(hand(43, 0), Some(1));
    assert_eq!(hand(38, 300), Some(0));
    assert_eq!(hand(49, 300), Some(1));
    assert_eq!(hand(46, 600), Some(1));
}

#[test]
fn crash_pair_timing_keeps_source_offsets_and_respects_long_rests() {
    for (lead, second) in [(42, 49), (49, 42)] {
        for (offset, expected) in [(10, 0), (44, 1)] {
            // At 120 bpm and 480 PPQ these gaps straddle the 45 ms hand limit.
            let mut plan = authored_sequence(&[
                (0, lead, 98),
                (offset, second, 98),
                (220, 42, 83),
                (220, 49, 105),
                (0, 38, 98),
                (200, 42, 86),
            ]);
            reachable_crashes(&mut plan);
            let source = plan.clone();
            crate::motion::assign_measured_contacts_for_test(&mut plan, &RigProfile::primitive());
            assert_phrase_sources_unchanged(&source, &plan);
            assert_eq!(plan.hits[3].limb, Some(expected), "{lead} {offset}");
        }
        for (rest, expected) in [(450, 1), (1500, 0)] {
            let mut plan = authored_sequence(&[
                (0, 42, 84),
                (220, 49, 100),
                (rest, lead, 95),
                (0, second, 97),
            ]);
            reachable_crashes(&mut plan);
            let source = plan.clone();
            crate::motion::assign_measured_contacts_for_test(&mut plan, &RigProfile::primitive());
            assert_phrase_sources_unchanged(&source, &plan);
            assert_eq!(plan.hits[1].limb, Some(expected), "{lead} {rest}");
        }
    }
}

#[test]
fn repeated_crash_keeps_the_near_hand_across_uninterrupted_hat_strokes() {
    for (first, second) in [(42, 49), (49, 42)] {
        for (gap, hats, manual, expected) in [
            (180, 2, false, 0),
            (125, 4, false, 0),
            (180, 2, true, 1),
            (180, 0, false, 0),
            (180, 1, false, 0),
            (400, 2, false, 1),
        ] {
            let mut phrase = vec![(0, first, 95), (0, second, 85)];
            for _ in 0..hats {
                phrase.extend([(gap, 36, 96), (0, 42, 79)]);
            }
            let end = if first == 42 { [38, 49] } else { [49, 38] };
            phrase.extend([(gap, end[0], 107), (0, end[1], 102), (gap, 42, 72)]);
            let mut plan = authored_sequence(&phrase);
            reachable_crashes(&mut plan);
            let target = plan.hits.iter().rposition(|h| h.note == 49).unwrap();
            if manual {
                plan.hand_overrides
                    .insert(plan.hits[target].source_event_id.clone(), 1);
            }
            let original = plan.clone();
            crate::motion::assign_measured_contacts_for_test(&mut plan, &RigProfile::primitive());
            assert_phrase_sources_unchanged(&original, &plan);
            assert!(plan.hits.iter().all(|hit| hit.limb.is_some()));
            assert_eq!(plan.hits[target].limb, Some(expected), "{phrase:?}");
            assert_eq!(
                plan.hits.iter().find(|h| h.note == 38).unwrap().limb,
                Some(1 - expected)
            );
        }
    }
}

#[test]
fn rapid_hats_leave_time_for_a_distant_crash_and_snare_in_either_source_order() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
    let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    for (first, second) in [(57, 38), (38, 57)] {
        for (gap, forced, release) in [(180, false, true), (360, false, false), (180, true, false)]
        {
            let (mut plan, _) = reference_native_phrase(&[
                (0, 38, 92),
                (240, 42, 75),
                (90, 42, 84),
                (0, 36, 94),
                (90, 42, 88),
                (gap, first, 108),
                (0, second, 98),
            ]);
            if forced {
                plan.hand_overrides
                    .insert(plan.hits[4].source_event_id.clone(), 1);
            }
            let original = plan.clone();
            crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
            assert_phrase_sources_unchanged(&original, &plan);
            assert!(plan.hits.iter().all(|h| h.limb.is_some()));
            let hats: Vec<_> = plan.hits.iter().filter(|h| h.note == 42).collect();
            assert_eq!(hats[0].limb, Some(1));
            assert_eq!(hats[1].limb, Some(1));
            assert_eq!(hats[2].limb, Some(usize::from(!release)));
            assert_eq!(hats[2].target != hats[1].target, release);
            for h in &plan.hits[5..] {
                assert_eq!(h.limb, Some(usize::from(h.note == 57)));
            }
        }
    }
}

#[test]
fn fast_hat_pickup_alternates_into_the_crash_without_changing_the_bow_radius() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
    let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    for (interval, expected) in [(72, [0, 1, 0, 1]), (180, [1; 4])] {
        let (mut plan, _) = reference_native_phrase(&[
            (0, 42, 85),
            (0, 38, 95),
            (interval, 42, 80),
            (interval, 42, 91),
            (0, 36, 96),
            (interval, 42, 85),
            (interval, 49, 110),
            (0, 42, 90),
        ]);
        crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
        assert!(plan.hits.iter().all(|h| h.limb.is_some()));
        let hats: Vec<_> = plan.hits.iter().filter(|h| h.note == 42).collect();
        let piece = plan.kit.iter().find(|p| p.id == hats[0].piece_id).unwrap();
        let center = crate::contact::radial_frame(piece)
            .map_or_else(|| crate::contact::surface(piece).0, |(_, origin, _)| origin);
        let radius = crate::motion::distance(center, hats[0].target);
        for (h, hand) in hats.iter().skip(1).zip(expected) {
            assert_eq!(h.limb, Some(hand));
            assert!((crate::motion::distance(center, h.target) - radius).abs() < 1e-6);
            assert_eq!(h.target != hats[0].target, hand == 0);
        }
    }
}

#[test]
fn dual_crashes_favor_outward_hands_in_both_source_orders_after_a_hat_groove() {
    for notes in [[49, 57], [57, 49]] {
        let mut source = authored_sequence(&[
            (0, 42, 75),
            (240, 42, 75),
            (240, notes[0], 115),
            (0, notes[1], 115),
            (0, 36, 110),
            (240, 42, 75),
        ]);
        reachable_crashes(&mut source);
        let motion = Motion::with_profile(source.clone(), RigProfile::primitive()).unwrap();
        for (before, after) in source.hits.iter().zip(&motion.plan.hits) {
            assert_eq!(before.time_us, after.time_us);
            assert_eq!(before.source_event_id, after.source_event_id);
            assert!(after.limb.is_some());
            if after.note == 49 {
                assert_eq!(after.limb, Some(0));
            }
            if after.note == 57 {
                assert_eq!(after.limb, Some(1));
            }
            if after.note == 36 {
                assert_eq!(after.limb, Some(3));
            }
        }
    }
}

#[test]
fn idle_hand_takes_a_distant_crash_after_a_fast_floor_tom_hit() {
    let mut source =
        authored_sequence(&[(0, 42, 75), (240, 43, 110), (80, 49, 120), (240, 42, 75)]);
    reachable_crashes(&mut source);
    let floor = [0.42, 1.05, 0.5];
    source
        .kit
        .iter_mut()
        .find(|piece| piece.id == "tomLow")
        .unwrap()
        .position = floor;
    source.hits[1].target = floor;
    source
        .hand_overrides
        .insert(source.hits[1].source_event_id.clone(), 1);
    let motion = Motion::with_profile(source.clone(), RigProfile::primitive()).unwrap();
    assert_eq!(motion.plan.hits[1].limb, Some(1));
    assert_eq!(motion.plan.hits[2].limb, Some(0));
    assert!(motion.plan.hits.iter().all(|hit| hit.limb.is_some()));
    for (before, after) in source.hits.iter().zip(&motion.plan.hits) {
        assert_eq!(before.time_us, after.time_us);
        assert_eq!(before.velocity, after.velocity);
    }
}

#[test]
fn next_accent_changes_preparation_without_moving_either_contact() {
    let motion = |velocities: [u8; 2]| {
        let mut plan = authored_sequence(&[(0, 38, velocities[0]), (240, 38, velocities[1])]);
        // A stored feasible one-hand phrase isolates its procedural stroke from
        // the independent sticking optimizer, as manual overrides will do.
        for hit in &mut plan.hits {
            hit.limb = Some(0);
        }
        Motion::new(plan).unwrap()
    };
    let down_tap = motion([115, 45]);
    let tap_up = motion([45, 115]);
    let tip_y = |motion: &Motion, t| motion.evaluate_rig(t)[10];
    assert!(tip_y(&down_tap, 0.0825) > tip_y(&down_tap, 0.1675));
    assert!(tip_y(&tap_up, 0.1675) > tip_y(&tap_up, 0.0825));
    assert!(tip_y(&tap_up, 0.1675) > tip_y(&down_tap, 0.0825));
    for motion in [&down_tap, &tap_up] {
        for hit in &motion.plan.hits {
            let pose = motion.evaluate_rig(hit.time);
            for axis in 0..3 {
                assert!((pose[9 + axis] as f64 - hit.target[axis]).abs() < 1e-6);
            }
        }
    }
}

#[test]
fn controlled_accent_tap_double_keeps_the_other_hand_on_its_groove() {
    let mut events = Vec::new();
    for index in 0..6 {
        events.push((if index == 0 { 0 } else { 80 }, 42, 75));
        events.push((0, 38, 110));
        events.push((80, 38, 45));
    }
    let source = authored_sequence(&events);
    let motion = Motion::with_profile(source.clone(), RigProfile::primitive()).unwrap();
    for group in motion.plan.hits.chunks(3) {
        assert_eq!(group[0].limb, Some(1));
        assert_eq!(group[1].limb, Some(0));
        assert_eq!(group[2].limb, Some(0));
    }
    for (before, after) in source.hits.iter().zip(&motion.plan.hits) {
        assert_eq!(before.velocity, after.velocity);
        assert_eq!(before.time_us, after.time_us);
    }
}

#[test]
fn restored_assignments_cannot_use_a_hand_for_a_kick_or_a_foot_for_a_snare() {
    for (note, limb, target) in [(36, 0, [-0.2, 1.0, 0.45]), (38, 3, [0.20, 0.105, 0.62])] {
        let mut plan = short_plan(&[0, 0x90, note, 80]);
        let hit = &mut plan.hits[0];
        hit.limb = Some(limb);
        hit.target = target;
        plan.kit
            .iter_mut()
            .find(|piece| piece.id == hit.piece_id)
            .unwrap()
            .position = target;
        assert!(load_motion(&serde_json::to_string(&plan).unwrap(), None).is_err());
    }
}

#[test]
fn restored_assignments_cannot_bypass_interval_or_transfer_limits() {
    let mut fast = short_plan(&[0, 0x90, 38, 80, 1, 0x90, 38, 80]);
    assert!(load_motion(&serde_json::to_string(&fast).unwrap(), None).is_ok());
    for hit in &mut fast.hits {
        hit.limb = Some(0);
    }
    assert!(load_motion(&serde_json::to_string(&fast).unwrap(), None).is_err());

    let mut transfer = short_plan(&[0, 0x90, 49, 80, 48, 0x90, 57, 80]);
    for (hit, target) in transfer
        .hits
        .iter_mut()
        .zip([[-0.45, 1.0, 0.45], [0.45, 1.0, 0.45]])
    {
        hit.target = target;
        hit.limb = Some(0);
        transfer
            .kit
            .iter_mut()
            .find(|piece| piece.id == hit.piece_id)
            .unwrap()
            .position = target;
    }
    assert!(load_motion(&serde_json::to_string(&transfer).unwrap(), None).is_err());
    // Both targets are reachable individually, and the exact same source can
    // satisfy the transfer using one hand per cymbal without changing timing.
    transfer.hits[1].limb = Some(1);
    assert!(load_motion(&serde_json::to_string(&transfer).unwrap(), None).is_ok());
}

fn distant_crash_motion(events: &[(u32, u8, u8)]) -> Motion {
    let mut source = authored_sequence(events);
    for (id, target) in [
        ("crash", [-0.65, 1.45, 0.48]),
        ("crashRight", [0.42, 1.4, 0.48]),
    ] {
        source
            .kit
            .iter_mut()
            .find(|piece| piece.id == id)
            .unwrap()
            .position = target;
        for hit in source.hits.iter_mut().filter(|hit| hit.piece_id == id) {
            hit.target = target;
        }
    }
    for hit in &mut source.hits {
        hit.limb = None;
        source.hand_overrides.insert(hit.source_event_id.clone(), 0);
    }
    let original = serde_json::to_value(&source.source_events).unwrap();
    let motion = Motion::with_profile(source, RigProfile::primitive()).unwrap();
    assert!(motion.plan.hits.iter().all(|hit| hit.limb == Some(0)));
    assert_eq!(
        serde_json::to_value(&motion.plan.source_events).unwrap(),
        original
    );
    motion
}

fn left_tip(motion: &Motion, time: f64) -> [f64; 3] {
    let pose = motion.evaluate_rig(time);
    [pose[9] as f64, pose[10] as f64, pose[11] as f64]
}

fn assert_hand_continuous(motion: &Motion, time: f64) {
    let before = motion.evaluate_rig(time - 1e-5);
    let after = motion.evaluate_rig(time + 1e-5);
    for index in (0..12).chain(57..61) {
        assert!(
            (after[index] - before[index]).abs() < 1e-4,
            "jump at {time}s, component {index}: {} -> {}",
            before[index],
            after[index]
        );
    }
}

#[test]
fn final_distant_crash_recovers_gradually_then_settles_over_the_snare() {
    let motion = distant_crash_motion(&[(480, 49, 115)]);
    let hit = &motion.plan.hits[0];
    let settled = left_tip(&motion, hit.time + 0.7);
    assert!(crate::motion::distance(left_tip(&motion, hit.time), hit.target) < 1e-6);
    // A large cross-body return must not already be over at the old 180 ms cutoff.
    assert!(crate::motion::distance(left_tip(&motion, hit.time + 0.19), settled) > 0.05);
    assert_eq!(settled, left_tip(&motion, hit.time + 0.8));
    for index in 1..700 {
        assert_hand_continuous(&motion, hit.time + index as f64 / 1000.0);
    }
    let ready = motion
        .plan
        .kit
        .iter()
        .find(|piece| piece.id == "snare")
        .unwrap()
        .position;
    assert!((settled[1] - ready[1] - 0.035).abs() < 1e-6);
    // Recover above the snare into the left hand's own ready corridor,
    // leaving the shared contact column available to an alternating hand.
    assert!(settled[0] < ready[0]);
    assert!(((settled[0] - ready[0]).hypot(settled[2] - ready[2]) - 0.035).abs() < 1e-6);
}

#[test]
fn separated_recovery_and_preparation_join_the_idle_pose_without_a_jump() {
    let motion = distant_crash_motion(&[(480, 49, 115), (960, 38, 75)]);
    let first = &motion.plan.hits[0];
    let second = &motion.plan.hits[1];
    let idle = left_tip(&motion, first.time + 0.6);
    assert_eq!(idle, left_tip(&motion, first.time + 0.7));
    for index in 1..1000 {
        assert_hand_continuous(&motion, first.time + index as f64 / 1000.0);
    }
    for hit in [first, second] {
        assert!(crate::motion::distance(left_tip(&motion, hit.time), hit.target) < 1e-6);
    }
    assert_eq!(motion.plan.hits[0].time_us, 500000);
    assert_eq!(motion.plan.hits[1].time_us, 1500000);
}

#[test]
fn overlapping_long_transfer_windows_do_not_switch_to_an_unfinished_ready_pose() {
    let motion = distant_crash_motion(&[(480, 49, 115), (480, 57, 100)]);
    let first = &motion.plan.hits[0];
    let second = &motion.plan.hits[1];
    for index in 1..500 {
        assert_hand_continuous(&motion, first.time + index as f64 / 1000.0);
    }
    for hit in [first, second] {
        assert!(crate::motion::distance(left_tip(&motion, hit.time), hit.target) < 1e-6);
    }
    assert_eq!(second.time_us - first.time_us, 500000);
}

#[test]
fn hat_tom_pairs_can_change_sector_without_changing_pedal_height_or_manual_choices() {
    for (hat, tom) in [(46, 45), (42, 47)] {
        let (original, profile) =
            reference_native_phrase(&[(240, hat, 90), (0, tom, 100), (240, tom, 96), (0, hat, 92)]);
        let mut planned = original.clone();
        crate::motion::assign_measured_contacts_for_test(&mut planned, &profile);
        assert_phrase_sources_unchanged(&original, &planned);
        for (old, new) in original.hits.iter().zip(&planned.hits) {
            assert_eq!(new.articulation, old.articulation);
            assert_eq!(new.limb, Some(usize::from(new.note != hat)));
            if new.note == hat {
                let piece = planned.kit.iter().find(|k| k.id == new.piece_id).unwrap();
                let (_, origin, _) = crate::contact::radial_frame(piece).unwrap();
                assert!(
                    (crate::motion::distance(old.target, origin)
                        - crate::motion::distance(new.target, origin))
                    .abs()
                        < 1e-8
                );
                assert!((old.target[1] - new.target[1]).abs() < 1e-9);
            } else {
                assert_eq!(new.target, old.target);
            }
        }
        let mut edited = original.clone();
        edited
            .hand_overrides
            .insert(edited.hits[0].source_event_id.clone(), 1);
        crate::motion::assign_measured_contacts_for_test(&mut edited, &profile);
        assert_eq!(edited.hits[0].target, original.hits[0].target);
        assert_ne!(edited.hits[0].limb, Some(0));
        assert!(edited.hits[..2].iter().any(|h| h.limb.is_none()));
    }
}

fn songsterr_phrase(events: &[(u32, u8, u8)]) -> (PerformancePlan, RigProfile) {
    let mut track = Vec::new();
    for &(delta, note, v) in events {
        track.extend(vlq(delta));
        track.extend([0x99, note, v]);
    }
    let mut plan = short_plan_for(&track, MappingProfile::SongsterrDownloader);
    let (reference, profile) = reference_native_phrase(&[(0, 38, 90)]);
    plan.kit = reference.kit;
    crate::contact::apply(&mut plan, &profile);
    (plan, profile)
}

#[test]
fn songsterr_unisons_keep_source_events_and_distinct_surface_contacts_on_restore() {
    let (plan, profile) = songsterr_phrase(&[
        (240, 13, 84),
        (0, 87, 84),
        (0, 7, 110),
        (480, 3, 71),
        (0, 5, 71),
        (0, 0, 88),
        (480, 5, 79),
        (0, 15, 99),
        (480, 13, 104),
        (92, 24, 117),
        (480, 15, 82),
        (0, 24, 90),
        (960, 5, 92),
        (0, 24, 97),
    ]);
    let motion = Motion::with_profile(plan.clone(), profile.clone()).unwrap();
    assert_phrase_sources_unchanged(&plan, &motion.plan);
    let hits = &motion.plan.hits;
    assert_eq!(hits.len(), 14);
    assert!(
        hits.iter().all(|h| h.limb.is_some()),
        "{:?}",
        motion.plan.diagnostics
    );
    for [i, j] in [[0, 1], [3, 4]] {
        assert_eq!(hits[i].limb, hits[j].limb);
        assert_eq!(hits[i].target, hits[j].target);
        assert_ne!(hits[i].source_event_id, hits[j].source_event_id);
    }
    for [i, j] in [[4, 5], [6, 7], [10, 11]] {
        assert_ne!(hits[i].limb, hits[j].limb);
    }
    assert_eq!([hits[12].limb, hits[13].limb], [Some(0), Some(1)]);
    let restored = load_motion(
        &serde_json::to_string(&motion.plan).unwrap(),
        Some(&serde_json::to_string(&profile).unwrap()),
    )
    .unwrap();
    for h in hits.iter().rev() {
        let pose = motion.evaluate_rig(h.time);
        assert_eq!(restored.evaluate_rig(h.time), pose);
        let limb = h.limb.unwrap();
        if limb < 2 {
            let index = 12 * limb + 9;
            let tip = std::array::from_fn(|axis| pose[index + axis] as f64);
            assert!(crate::motion::distance(tip, h.target) < 1e-5, "{}", h.note);
        }
    }
}

#[test]
fn unison_exceptions_preserve_independent_strokes_and_hand_edits() {
    let (source, _) = songsterr_phrase(&[(0, 9, 90), (0, 10, 90)]);
    assert_eq!(crate::motion::contact_layers(&source), vec![None, Some(0)]);
    for change in 0..8 {
        let mut plan = source.clone();
        let h = &mut plan.hits[1];
        match change {
            0 => h.velocity -= 1,
            1 => h.channel += 1,
            2 => h.track += 1,
            3 => h.tick += 1,
            4 => h.target[0] += 0.001,
            5 => h.note = 9,
            6 => {
                plan.hand_overrides.insert(h.source_event_id.clone(), 1);
            }
            _ => plan.mapping_profile = MappingProfile::Gm,
        }
        assert_eq!(crate::motion::contact_layers(&plan), vec![None, None]);
    }
}

#[test]
fn crash_return_preference_cannot_override_measured_reach_or_manual_sticking() {
    for hat in [3, 5] {
        let (source, profile) =
            songsterr_phrase(&[(360, 0, 90), (120, 22, 105), (220, hat, 80), (100, 0, 90)]);
        let mut plan = source.clone();
        crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
        assert_phrase_sources_unchanged(&source, &plan);
        assert!(plan.hits.iter().all(|h| h.limb.is_some()));
        let manual = 1 - plan.hits[0].limb.unwrap();
        plan.hand_overrides
            .insert(plan.hits[0].source_event_id.clone(), manual);
        crate::motion::assign_measured_contacts_for_test(&mut plan, &profile);
        assert_eq!(plan.hits[0].limb, Some(manual));
        assert_phrase_sources_unchanged(&source, &plan);
    }
}

#[test]
fn simultaneous_crashes_keep_two_contacts_on_the_selected_plate() {
    use crate::motion::{assign_measured_contacts_for_test, distance};
    for note in [22, 24] {
        let (source, profile) = songsterr_phrase(&[(480, note, 90), (0, note, 99), (0, 8, 95)]);
        let mut plan = source.clone();
        assign_measured_contacts_for_test(&mut plan, &profile);
        assert_phrase_sources_unchanged(&source, &plan);
        let [a, b] = [&plan.hits[0], &plan.hits[1]];
        assert!(a.limb.is_some() && b.limb.is_some() && a.limb != b.limb);
        let piece = plan
            .kit
            .iter()
            .find(|p| p.id == source.hits[0].piece_id)
            .unwrap();
        for hit in [a, b] {
            assert_eq!(piece.id, hit.piece_id);
            assert!(crate::contact::valid_target(piece, hit.target));
        }
        assert!(distance(a.target, b.target) >= 0.04);
        let mut edited = source.clone();
        edited
            .hand_overrides
            .insert(source.hits[0].source_event_id.clone(), 0);
        assign_measured_contacts_for_test(&mut edited, &profile);
        assert_eq!(edited.hits[0].target, source.hits[0].target);
        assert_eq!(edited.hits[1].target, source.hits[1].target);
    }
}

#[test]
fn fast_floor_tom_release_uses_the_measured_head_and_respects_edits() {
    use crate::motion::{assign_measured_contacts_for_test, distance};
    for (gap, edited, move_point) in [
        (96, None, true),
        (96, Some(0), false),
        (96, Some(1), false),
        (240, None, false),
    ] {
        let (mut plan, profile) = songsterr_phrase(&[(240, 87, 92), (gap, 24, 97)]);
        if let Some(i) = edited {
            let id = plan.hits[i as usize].source_event_id.clone();
            plan.hand_overrides.insert(id, 1);
        }
        let original = plan.clone();
        assign_measured_contacts_for_test(&mut plan, &profile);
        assert_phrase_sources_unchanged(&original, &plan);
        let piece = plan
            .kit
            .iter()
            .find(|k| k.id == plan.hits[0].piece_id)
            .unwrap();
        let (center, _, radius) = crate::contact::surface(piece);
        let target = plan.hits[0].target;
        assert!(crate::contact::valid_target(piece, target));
        if move_point {
            assert!(target[0] < center[0] && target[2] > center[2]);
            assert!((distance(center, target) / radius - 0.4).abs() < 1e-6);
        } else {
            assert_eq!(target, original.hits[0].target);
        }
    }
}

#[test]
fn rapid_floor_tom_and_paired_cymbals_replay_without_moving_the_beads() {
    let (plan, profile) = songsterr_phrase(&[
        (240, 87, 91),
        (93, 87, 84),
        (94, 24, 102),
        (0, 15, 81),
        (0, 8, 92),
    ]);
    let performance = Motion::with_profile(plan.clone(), profile.clone()).unwrap();
    assert_phrase_sources_unchanged(&plan, &performance.plan);
    let hits = &performance.plan.hits;
    assert!(hits.iter().all(|h| h.limb.is_some()));
    assert_ne!(hits[2].limb, hits[3].limb);
    let restored = Motion::from_prepared_json(
        &performance.prepared_json(),
        &performance.plan.midi_hash,
        &serde_json::to_string(&profile).unwrap(),
    )
    .unwrap();
    let t = hits[2].time;
    for time in [t, t + 0.04, t - 0.06, t - 0.02, t] {
        let pose = performance.evaluate_rig(time);
        assert_eq!(pose, restored.evaluate_rig(time));
        if time == t {
            for h in &hits[2..4] {
                let start = 12 * h.limb.unwrap() + 9;
                let tip = std::array::from_fn(|axis| pose[start + axis] as f64);
                assert!(crate::motion::distance(tip, h.target) < 1e-5);
            }
        }
    }
}
