use super::*;
use crate::equipment_motion::{EquipmentContext, PathSample};
use std::sync::Arc;

pub(super) fn two_strokes() -> Motion {
    let track = [
        0, 0x99, 38, 100, 0x83, 0x60, 0x99, 38, 100, 0x83, 0x60, 0xff, 0x2f, 0,
    ];
    let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
    bytes.extend((track.len() as u32).to_be_bytes());
    bytes.extend(track);
    let plan = crate::build_plan(
        &bytes,
        &Selection {
            tracks: vec![0],
            ..Selection::default()
        },
    )
    .unwrap();
    Motion::new(plan).unwrap()
}

fn tilted_transition() -> Motion {
    let mut m = two_strokes();
    m.limbs = [vec![0, 1], vec![], vec![], vec![]];
    for h in &mut m.plan.hits {
        h.limb = Some(0);
    }
    let target = m.plan.kit.iter_mut().find(|p| p.id == "crash").unwrap();
    target.geometry = Some(crate::equipment::PieceGeometry {
        hoop: None,
        version: 1,
        source: "mesh-bounds".into(),
        reference_radius: target.radius,
        body: crate::equipment::LocalBox {
            center: [0.; 3],
            half_extents: [0.2, 0.01, 0.2],
            rotation: None,
        },
        surface: crate::equipment::Surface {
            center: [0.; 3],
            normal: [0., 0.8, -0.6],
            radius: target.radius,
            radial_profile: None,
            motion: None,
        },
    });
    m.plan.hits[1].piece_id = target.id.clone();
    m.plan.hits[1].target = target.position;
    m.plan.hits[1].instrument = Instrument::Crash;
    m.plan.hits[1].time = 0.32;
    m
}

#[test]
fn count_in_releases_the_grip_gradually_into_the_first_tilted_surface() {
    let mut m = tilted_transition();
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
    let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    let track = [
        0, 0x99, 75, 100, 0x83, 0x60, 0x99, 36, 100, 0, 0xff, 0x2f, 0,
    ];
    let mut midi = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
    midi.extend((track.len() as u32).to_be_bytes());
    midi.extend(track);
    let cues = crate::build_plan(
        &midi,
        &Selection {
            tracks: vec![0],
            count_in_note75: true,
            ..Default::default()
        },
    )
    .unwrap();
    m.count_in = crate::count_in::CountInTrack::prepare(&cues, &profile);
    let times = m.count_in.transition_times();
    let [_, _, exit, end] = times[..] else {
        panic!("expected one cue")
    };
    // Hold the target plane fixed throughout the transition so this
    // measures only the cue weight, independently of travel from rest.
    m.plan.hits[0].time = end - 0.2;
    m.plan.hits[1].time = end;
    m.plan.hits[0].piece_id = m.plan.hits[1].piece_id.clone();
    let at = |t| m.forearm_normal(t, 0, m.plan.hits[1].target);
    assert_eq!(at(exit), [0., 1., 0.]);
    assert_eq!(at(end), [0., 0.8, -0.6]);
    let mid = at((exit + end) / 2.);
    assert!(
        (mid[2] + 1. / 10_f64.sqrt()).abs() < 1e-10,
        "{exit} {end} {mid:?}"
    );
    assert!(distance(at(end - 1e-6), at(end + 1e-6)) < 1e-6);
}

#[test]
fn grip_turns_between_planes_without_changing_the_intended_surface() {
    let mut m = tilted_transition();
    let at = |t| m.forearm_normal(t, 0, m.raw_stroke_at(0, t).0);
    assert_eq!(at(0.), [0., 1., 0.]);
    assert_eq!(at(0.32), [0., 0.8, -0.6]);
    assert_eq!(m.contact_piece_at(0, 0.15999), Some("snare"));
    assert_eq!(m.contact_piece_at(0, 0.16), Some("crash"));
    assert!(distance(at(0.15999), at(0.16001)) < 0.001);
    assert!((distance(at(0.16), [0.; 3]) - 1.).abs() < 1e-12);
    assert_eq!(at(0.095), at(0.));
    assert_eq!(at(0.225), at(0.32));
    // Short transfers and separated preparation/recovery must switch the
    // intended plane at the same phases with and without tip guidance.
    for interval in [0.32, 1.8] {
        m.plan.duration = interval;
        m.plan.hits[1].time = interval;
        for step in -50..=240 {
            let time = f64::from(step) / 100.;
            assert_eq!(
                m.stroke_surface_at(0, time),
                m.raw_stroke_with_piece(0, time).2
            );
        }
    }
}

#[test]
fn grip_comparison_preserves_source_coverage_and_failure_depth_after_transfer() {
    let mut open = two_strokes();
    let mut other = two_strokes();
    other.path_failures.insert("equipment", (2, 0.001));
    let encoded = serde_json::to_string(&other.grip_comparison()).unwrap();
    let score = serde_json::from_str(&encoded).unwrap();
    assert!(open.prefers_open_grip(None));
    open.path_failures.insert("equipment", (1, 0.0010005));
    assert!(!open.prefers_open_grip(None));
    assert!(open.prefers_open_grip(Some(&score)));
    for (count, depth) in [(3, 0.0001), (1, 0.001002)] {
        open.path_failures.insert("equipment", (count, depth));
        assert!(!open.prefers_open_grip(Some(&score)));
    }
    open.path_failures.clear();
    open.plan.hits[0].limb = None;
    assert!(!open.prefers_open_grip(Some(&score)));
    other.plan.hits[0].limb = None;
    assert!(open.prefers_open_grip(Some(&other.grip_comparison())));
    open.plan
        .diagnostics
        .push(Diagnostic::new("CONTACT_PITCH_LIMIT", String::new()));
    assert!(!open.prefers_open_grip(Some(&other.grip_comparison())));
}

#[test]
fn provisional_pitch_warning_requires_a_final_actual_source_failure() {
    let mut motion = two_strokes();
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
    let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    let target = [-0.10, 0.90, 0.65];
    let equipment = Arc::new(EquipmentContext::new(
        vec![],
        crate::equipment::kit_geometry(&[]),
    ));
    let (angle, hand) = (-16..=16)
        .find_map(|step| {
            let angle = step as f64 * 0.05;
            let hand = crate::equipment_motion::HandEnvironment {
                equipment: Some(&equipment),
                intended_piece: Some("snare"),
            }
            .solve(&profile, 0, target, 0., angle, false)?;
            crate::hand_coordination::source_pose_valid(&profile, 0, &hand, f64::INFINITY)
                .then_some((angle, hand))
        })
        .expect("the authored source should have a clear ordinary pose");
    let orientation = profile.encode_hand_orientation(0, target, 0., angle, hand.rotation);
    motion.profile = Some(profile);
    motion.equipment = Some(equipment);
    motion.limbs = [vec![0, 1], vec![], vec![], vec![]];
    for (index, hit) in motion.plan.hits.iter_mut().enumerate() {
        hit.time = index as f64 + 1.;
        hit.limb = Some(0);
        hit.target = target;
        hit.piece_id = "snare".into();
    }
    motion.hand_swivels = [1., 2.]
        .map(|time| crate::hand_coordination::SwivelSample {
            time,
            angles: [angle, 0.],
            orientations: [orientation, None],
        })
        .to_vec();
    motion.plan.diagnostics = vec![Diagnostic::new(
        "TOOL_EQUIPMENT_PATH_CLEARANCE",
        "An independently observed interior collision.".into(),
    )];
    let hits_before = serde_json::to_string(&motion.plan.hits).unwrap();
    let pose_before = motion.evaluate_rig(1.);
    assert!(motion.source_pose_is_clear(0, 1.));
    motion.reconcile_source_pitch_warnings([vec![1.], vec![]]);
    assert_eq!(motion.plan.diagnostics.len(), 1);
    assert_eq!(
        motion.plan.diagnostics[0].code,
        "TOOL_EQUIPMENT_PATH_CLEARANCE"
    );
    assert_eq!(motion.evaluate_rig(1.), pose_before);

    // A real contact obstruction must keep the provisional warning even when
    // the same hand orientation was previously valid. An unknown source time
    // likewise cannot be silently considered resolved.
    let mut geometry = crate::equipment::kit_geometry(&[]);
    geometry.bodies.push(crate::equipment::EquipmentBox {
        piece_id: "unrelated-obstacle".into(),
        center: target,
        half_extents: [0.02; 3],
        rotation: None,
        kind: "body",
    });
    motion.equipment = Some(Arc::new(EquipmentContext::new(vec![], geometry)));
    assert!(!motion.source_pose_is_clear(0, 1.));
    motion.reconcile_source_pitch_warnings([vec![1., 3.], vec![]]);
    let warning = motion.plan.diagnostics.last().unwrap();
    assert_eq!(warning.code, "CONTACT_PITCH_LIMIT");
    assert_eq!(warning.time, Some(1.));
    assert!(warning.message.starts_with("2 provisional"));
    assert_eq!(
        serde_json::to_string(&motion.plan.hits).unwrap(),
        hits_before
    );
}

#[test]
fn repeated_contact_rebound_keeps_the_source_reach_envelope() {
    let mut motion = two_strokes();
    let mut profile = RigProfile::primitive();
    profile.roots[1] = [0.09, 1.07, 0.12];
    let root = profile.roots[1];
    let target = [0.27, 1.08, 0.89];
    let radius = distance(root, target);
    motion.profile = Some(profile);
    motion.equipment = None;
    motion.ready_poses = ready_pose::ReadyPoses::default();
    motion.limbs = [vec![], vec![0, 1], vec![], vec![]];
    for hit in &mut motion.plan.hits {
        hit.target = target;
        hit.piece_id = "tomMid".into();
    }
    motion.plan.hits[0].time = 1.;
    for interval in [0.0625, 0.125, 0.25] {
        motion.plan.hits[1].time = 1. + interval;
        let mut peak_lift = 0_f64;
        for step in 0..=120 {
            let time = 1. + interval * step as f64 / 120.;
            let tip = motion.raw_stroke_at(1, time).0;
            assert!(distance(root, tip) <= radius + 1e-12);
            peak_lift = peak_lift.max(tip[1] - target[1]);
        }
        assert!(peak_lift > 0.01, "repeat rebound should remain visible");
        for hit in &motion.plan.hits {
            assert_eq!(motion.raw_stroke_at(1, hit.time).0, target);
        }
    }
}

#[test]
fn cross_kit_preparation_does_not_jump_at_a_grazing_tom_boundary() {
    // Independently authored close rack geometry. A framewise radial expansion
    // used to release and retract near the two reserved box faces, moving the
    // tip by centimetres while the source chord moved only a few millimetres.
    let mut motion = two_strokes();
    let mut profile = RigProfile::primitive();
    profile.roots[1] = [0.11, 1.10, 0.11];
    profile.rest_tips[1] = [-0.38, 0.94, 0.45];
    motion.profile = Some(profile);
    motion.ready_poses = ready_pose::ReadyPoses::default();
    motion.plan.duration = 7.5;
    motion.plan.hits[0].time = 6.375;
    motion.plan.hits[0].target = [-0.08, 0.82, 0.62];
    motion.plan.hits[0].piece_id = "snare".into();
    motion.plan.hits[1].time = 7.;
    motion.plan.hits[1].target = [0.28, 1.13, 0.86];
    motion.plan.hits[1].piece_id = "tomMid".into();
    motion.limbs = [vec![], vec![0, 1], vec![], vec![]];
    let mut geometry = crate::equipment::kit_geometry(&[]);
    for (id, center, half_extents) in [
        ("tomHigh", [-0.16, 1.05, 0.91], [0.166, 0.176, 0.200]),
        ("tomMid", [0.28, 1.02, 0.91], [0.179, 0.182, 0.212]),
    ] {
        geometry.bodies.push(crate::equipment::EquipmentBox {
            piece_id: id.into(),
            center,
            half_extents,
            rotation: None,
            kind: "body",
        });
    }
    motion.equipment = Some(Arc::new(EquipmentContext::new(vec![], geometry)));
    let mut previous = motion.raw_stroke_at(1, 6.68).0;
    let mut peak = 0_f64;
    for step in 1..=3200 {
        let time = 6.68 + step as f64 / 10_000.;
        let point = motion.raw_stroke_at(1, time).0;
        peak = peak.max(distance(previous, point) * 10_000.);
        previous = point;
    }
    // A regression bound for this authored route, not a physiological policy.
    assert!(
        peak < 6.,
        "grazing boundary produces a tip-speed spike: {peak}"
    );
    for hit in &motion.plan.hits {
        assert_eq!(motion.raw_stroke_at(1, hit.time).0, hit.target);
    }
}

#[test]
fn final_inspection_reports_an_interior_collision_between_clear_control_knots() {
    // Authored two-stroke fixture: both source impacts are clear, while the
    // rebound passes through a small overhead obstacle between stored knots.
    let mut motion = two_strokes();
    motion.profile = Some(RigProfile::primitive());
    for hit in &mut motion.plan.hits {
        hit.limb = Some(0);
    }
    motion.limbs = [vec![0, 1], vec![], vec![], vec![]];
    motion.ready_poses = ready_pose::ReadyPoses::for_plan(
        &motion.plan,
        &motion.limbs,
        motion.profile.as_ref(),
        None,
    );
    let start = motion.plan.hits[0].time;
    let end = motion.plan.hits[1].time;
    motion.equipment_path = [start, end]
        .map(|time| PathSample {
            time,
            lift: [0.; 2],
            pitch: [0.; 2],
        })
        .to_vec();
    let middle = (start + end) * 0.5;
    let center = pose_hands(&motion.evaluate_rig(middle))[0].tip;
    let mut geometry = crate::equipment::kit_geometry(&[]);
    geometry.bodies.push(crate::equipment::EquipmentBox {
        piece_id: "overhead-obstacle".into(),
        center,
        half_extents: [0.008; 3],
        rotation: None,
        kind: "body",
    });
    motion.equipment = Some(Arc::new(EquipmentContext::new(vec![], geometry)));
    let clearance = |time| {
        motion
            .pose_equipment_clearance(time, &motion.evaluate_rig(time))
            .unwrap()
            .physical_tool
    };
    for time in [start, end] {
        assert!(clearance(time) > 0., "source impact at {time} is not clear");
    }
    assert!(clearance(middle) < -0.001);
    let before = [start, middle, end].map(|time| motion.evaluate_rig(time));
    motion.plan.diagnostics.clear();
    motion.inspect_final_path();
    let diagnostic = motion
        .plan
        .diagnostics
        .iter()
        .find(|d| d.code == "TOOL_EQUIPMENT_PATH_CLEARANCE")
        .expect("an interior physical collision must survive final diagnostics");
    assert!(diagnostic
        .time
        .is_some_and(|time| time > start && time < end));
    assert_eq!(
        before,
        [start, middle, end].map(|time| motion.evaluate_rig(time)),
        "inspection must not repair or otherwise change the motion"
    );
}

#[test]
fn final_inspection_matches_both_packed_hands_across_the_stroke() {
    let (motion, _) = upward_palm_replay(-0.125);
    let profile = motion.profile.as_ref().unwrap();
    for i in -120..=240 {
        let time = i as f64 / 240.;
        let turned = profile.turned(crate::body_motion::at(&motion.body_turns, time));
        let packed = pose_hands(&motion.evaluate_rig(time));
        let hands = motion.inspection_hands(time, &turned, &mut PostureSummary::default());
        for (a, b) in packed.into_iter().zip(hands) {
            assert_eq!(a.middle, b.middle);
            assert_eq!(a.end, b.end);
            assert_eq!(a.tip, b.tip);
            assert_eq!(a.rotation, b.rotation);
            assert_eq!(a.reachable, b.reachable);
        }
    }
}

#[test]
fn final_posture_inspection_reports_a_nonimpact_violation_without_changing_poses() {
    let mut motion = two_strokes();
    let mut profile = RigProfile::primitive();
    profile.roots[0] = [-0.2, 1.3, 0.1];
    profile.roots[1] = [0.2, 1.3, 0.1];
    for limb in 0..2 {
        profile.lengths[limb] = [0.3, 0.27];
        profile.grip_offsets[limb] = [0., 0., 0.03];
        profile.tip_offsets[limb] = [0., 0., 0.31];
        profile.contact_rotations[limb] = [0., 0., 0., 1.];
    }
    let frame = crate::rig::HandControlFrame {
        forearm: [0., 0., 1.],
        palm: [0., 1., 0.],
        desired_palm: [0., 1., 0.],
        palm_roll_range: None,
        palm_reference: None,
    };
    profile.hand_frames = Some([frame.clone(), frame]);
    profile.rest_tips[0] = [-0.1, 0.95, 0.65];
    profile.rest_tips[1] = [0.1, 0.95, 0.65];
    motion.profile = Some(profile.clone());
    // An idle interval has no impacts to trigger the former impact-only check.
    motion.plan.hits.clear();
    motion.limbs = std::array::from_fn(|_| vec![]);
    motion.ready_poses = ready_pose::ReadyPoses::default();
    motion.equipment_path = [(0., 0.), (0.5, -0.6), (1., 0.)]
        .map(|(time, pitch)| PathSample {
            time,
            lift: [0.; 2],
            pitch: [pitch, 0.],
        })
        .to_vec();
    let valid = |time| {
        pose_hands(&motion.evaluate_rig(time))
            .iter()
            .enumerate()
            .all(|(limb, hand)| crate::posture::anatomical(&profile, limb, hand.tip, hand))
    };
    assert!(
        valid(0.) && valid(1.),
        "idle endpoints must be within bounds"
    );
    assert!(!valid(0.5), "the middle must exceed a common posture bound");
    let before = [0., 0.5, 1.].map(|time| motion.evaluate_rig(time));
    let sources_before = serde_json::to_string(&motion.plan.source_events).unwrap();
    motion.plan.diagnostics.clear();
    motion.inspect_final_path();
    let diagnostics: Vec<_> = motion
        .plan
        .diagnostics
        .iter()
        .filter(|d| d.code == "POSTURE_LIMIT")
        .collect();
    assert_eq!(diagnostics.len(), 1);
    assert!(diagnostics[0]
        .time
        .is_some_and(|time| time > 0. && time < 1.));
    assert_eq!(before, [0., 0.5, 1.].map(|time| motion.evaluate_rig(time)));
    assert_eq!(
        sources_before,
        serde_json::to_string(&motion.plan.source_events).unwrap()
    );
}

#[test]
fn isolated_hit_uses_its_own_hand_gap_even_during_an_opposite_groove() {
    let mut motion = two_strokes();
    motion.plan.hits[0].limb = Some(0);
    motion.plan.hits[1].limb = Some(0);
    motion.plan.hits[1].time = 2.;
    motion.plan.duration = 2.5;
    motion.limbs = [vec![0, 1], vec![], vec![], vec![]];
    let contact = [0.12, 1.08, 0.46];
    motion.plan.hits[0].target = contact;
    motion.plan.hits[1].target = contact;
    let resting = rest_tip(0);
    let returning = motion.raw_stroke_at(0, 0.24);
    let approaching = motion.raw_stroke_at(0, 1.70);
    assert!(distance(returning.0, resting) > 0.05);
    assert!(distance(approaching.0, resting) > 0.05);
    assert_eq!(motion.raw_stroke_at(0, 1.).0, resting);
    assert_eq!(motion.raw_stroke_at(0, 0.).0, contact);
    let mut opposite = motion.plan.hits[0].clone();
    opposite.limb = Some(1);
    opposite.target = rest_tip(1);
    for i in 0..=16 {
        opposite.time = i as f64 / 8.;
        motion.limbs[1].push(motion.plan.hits.len());
        motion.plan.hits.push(opposite.clone());
    }
    assert_eq!(motion.raw_stroke_at(0, 2.), (contact, 0.));
    assert_eq!(motion.raw_stroke_at(0, 1.70), approaching);
    assert_eq!(motion.raw_stroke_at(0, 0.24), returning);
    // When the other stick departs from our waiting point on the same
    // beat, finish the return at the distance minimum, before it crosses.
    let floor = transfer::hand_transition_duration(distance(contact, resting), 0.18);
    motion.plan.hits[2].target = resting;
    assert_eq!(motion.raw_stroke_at(0, floor + 0.001).0, resting);
    assert_eq!(motion.raw_stroke_at(0, 1.70), approaching);
    motion.plan.hits[2].target = rest_tip(1);
    // Reflect the schedule to check an isolated right-hand stroke too.
    motion.limbs.swap(0, 1);
    for hit in &mut motion.plan.hits {
        hit.limb = hit.limb.map(|l| 1 - l);
        hit.target[0] *= -1.;
    }
    assert_eq!(motion.raw_stroke_at(1, 0.24).0[0], -returning.0[0]);
    assert_eq!(motion.raw_stroke_at(1, 1.70).0[0], -approaching.0[0]);
}

fn upward_palm_replay(time: f64) -> (Motion, RigProfile) {
    let mut motion = two_strokes();
    motion.plan.hits.clear();
    motion.limbs = Default::default();
    motion.ready_poses = Default::default();
    motion.plan.diagnostics.clear();
    let mut requested = RigProfile::primitive();
    requested.hand_frames = Some([0, 1].map(|l| {
        let side = if l == 0 { 1. } else { -1. };
        requested.roots[l] = [-0.2 * side, 1.3, 0.1];
        requested.lengths[l] = [0.3, 0.27];
        requested.rest_tips[l] = [-0.2 * side, 1., 0.71];
        requested.grip_offsets[l] = [0., 0., 0.03];
        requested.tip_offsets[l] = [0., 0., 0.31];
        requested.contact_rotations[l] = [0., 0., 0., 1.];
        crate::rig::HandControlFrame {
            forearm: [0., 0., 1.],
            palm: [side, 0., 0.],
            desired_palm: [side, 0., 0.],
            palm_roll_range: Some([-PI / 2., PI / 2.]),
            palm_reference: Some(crate::rig::PalmReference::ShaftHeading),
        }
    }));
    let base = requested.conservative_grip().unwrap();
    motion.profile = Some(base.clone());
    let orientations = [0, 1].map(|l| {
        let angle = if l == 0 { 0.15_f64 } else { -0.15 };
        let rotation = [0., 0., angle.sin(), angle.cos()];
        assert!(requested.hand_orientation_policy_valid(l, rotation));
        assert!(!base.hand_orientation_policy_valid(l, rotation));
        let (tip, pitch) = motion.stroke_at(l, time);
        base.encode_hand_orientation(l, tip, -pitch, 0., rotation)
    });
    motion.hand_orientations =
        vec![crate::hand_coordination::OrientationSample { time, orientations }];
    (motion, requested)
}

#[test]
fn packed_clearance_pass_keeps_torso_without_equipment_and_diagnostic_order() {
    let t = -0.125;
    for with_equipment in [false, true] {
        let (mut motion, _) = upward_palm_replay(t);
        let profile = motion.profile.as_mut().unwrap();
        profile.rest_tips[0] = [0., 1.12, 0.1];
        let base = profile.clone();
        let pose = motion.evaluate_rig(t);
        let hands = pose_hands(&pose);
        let expected = hands
            .iter()
            .enumerate()
            .map(|(limb, hand)| -crate::clearance::upper_body_core(&base, limb, hand).minimum())
            .fold(0_f64, f64::max);
        assert!(expected > 1e-6);
        if with_equipment {
            let mut geometry = crate::equipment::kit_geometry(&[]);
            geometry.bodies.push(crate::equipment::EquipmentBox {
                piece_id: "obstacle".into(),
                center: hands[0].tip,
                half_extents: [0.03; 3],
                rotation: None,
                kind: "body",
            });
            motion.equipment = Some(Arc::new(EquipmentContext::new(vec![], geometry)));
        }
        motion.inspect_final_path();
        assert_eq!(motion.path_failures["torso"], (1, expected));
        assert_eq!(
            motion.path_failures.contains_key("equipment"),
            with_equipment
        );
        let mut end = motion.plan.diagnostics.iter().rev();
        assert_eq!(end.next().unwrap().code, "UPPER_BODY_PATH_CLEARANCE");
        assert_eq!(end.next().unwrap().code, "POSTURE_LIMIT");
        if with_equipment {
            assert_eq!(end.next().unwrap().code, "EQUIPMENT_PATH_CLEARANCE");
        }
        assert_eq!(motion.evaluate_rig(t), pose);
    }
}

#[test]
fn final_posture_inspection_uses_requested_palm_range_and_preserves_pre_roll() {
    let time = -0.125;
    let (mut motion, requested) = upward_palm_replay(time);
    motion.inspect_final_path();
    assert_eq!(motion.plan.diagnostics[0].time, Some(time));
    assert_eq!(motion.path_failures["palm"].0, 1);
    motion.plan.diagnostics.clear();
    motion.path_failures.clear();
    motion.requested_grip_profile = Some(requested);
    motion.inspect_final_path();
    assert!(!motion.path_failures.contains_key("palm"));
    assert!(
        motion.plan.diagnostics.is_empty(),
        "{:?}",
        motion.plan.diagnostics
    );
}

#[test]
fn clearance_arc_repairs_an_obstructed_pre_roll_and_preserves_the_endpoint() {
    let peak = -0.10;
    let (mut motion, requested) = upward_palm_replay(peak);
    motion.requested_grip_profile = Some(requested);
    motion.equipment_path = [(-0.20, 0.), (peak, 0.04), (0., 0.)]
        .map(|(time, height)| PathSample {
            time,
            lift: [height, 0.],
            pitch: [0.; 2],
        })
        .to_vec();
    let mut geometry = crate::equipment::kit_geometry(&[]);
    geometry.bodies.push(crate::equipment::EquipmentBox {
        piece_id: "overhead-obstacle".into(),
        center: pose_hands(&motion.evaluate_rig(peak))[0].tip,
        half_extents: [0.005; 3],
        rotation: None,
        kind: "body",
    });
    motion.equipment = Some(Arc::new(EquipmentContext::new(vec![], geometry)));
    let before = motion.evaluate_rig(0.);
    motion.inspect_final_path();
    let diagnostic = motion
        .plan
        .diagnostics
        .iter()
        .find(|d| d.code == "TOOL_EQUIPMENT_PATH_CLEARANCE")
        .unwrap();
    assert!(diagnostic.time.unwrap() < 0.);
    motion.prepare_clearance_arcs();
    let apex = motion.evaluate_rig(peak);
    for i in (-96..=0).rev() {
        let t = i as f64 / 480.;
        let pose = motion.evaluate_rig(t);
        assert!(
            motion
                .pose_equipment_clearance(t, &pose)
                .unwrap()
                .physical_tool
                >= 0.
        );
        assert!(motion.pose_tool_pair_clearance(t, &pose).unwrap() >= crate::posture::MARGIN);
    }
    assert_eq!(motion.evaluate_rig(0.), before);
    assert_eq!(motion.evaluate_rig(peak), apex);
}

pub(super) fn crossed_swing(end_lift: f64) -> Motion {
    let peak = -0.125;
    let (mut motion, mut profile) = upward_palm_replay(peak);
    // Each tip reaches across the centre line. Only the left one rises.
    profile.rest_tips[0] = [0.055, 0.96, 0.65];
    profile.rest_tips[1] = [-0.055, 1.04, 0.65];
    motion.profile = Some(profile.clone());
    motion.equipment = Some(Arc::new(EquipmentContext::new(
        vec![],
        crate::equipment::kit_geometry(&[]),
    )));
    motion.equipment_path = [(-0.25, 0.), (peak, 0.08), (0., end_lift)]
        .map(|(time, height)| PathSample {
            time,
            lift: [height, 0.],
            pitch: [0.; 2],
        })
        .to_vec();
    motion.hand_orientations[0].orientations = [0, 1].map(|l| {
        let yaw = if l == 0 { 0.22_f64 } else { -0.22 };
        let rotation = [0., yaw.sin(), 0., yaw.cos()];
        let (tip, pitch) = motion.stroke_at(l, peak);
        profile.encode_hand_orientation(l, tip, -pitch, 0., rotation)
    });
    motion
}

#[test]
fn clearance_arc_separates_crossed_shafts_during_a_free_swing() {
    let peak = -0.125;
    let mut motion = crossed_swing(0.);
    let gap = |m: &Motion, t| m.pose_tool_pair_clearance(t, &m.evaluate_rig(t)).unwrap();
    assert!(gap(&motion, peak) < -0.005);
    motion.inspect_final_path();
    let diagnostic = motion
        .plan
        .diagnostics
        .iter()
        .find(|d| d.code == "TOOL_PAIR_PATH_CLEARANCE")
        .unwrap();
    assert!(diagnostic.time.unwrap() < 0.);
    motion.prepare_clearance_arcs();
    for i in -120..=0 {
        let t = i as f64 / 480.;
        assert!(
            gap(&motion, t) >= crate::posture::MARGIN,
            "{t} {:?}",
            motion.clearance_arcs
        );
    }
}
