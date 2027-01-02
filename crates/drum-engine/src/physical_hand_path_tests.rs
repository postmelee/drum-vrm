use super::*;

fn profile() -> RigProfile {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
    let mut p: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    for frame in p.hand_frames.as_mut().unwrap() {
        frame.palm_roll_range = None;
    }
    p
}
fn input(t: f64) -> HandCoordinationInput {
    HandCoordinationInput {
        time: t,
        profile: profile(),
        tips: [
            [-0.13 + 0.02 * t, 1.03 + 0.01 * t * t, 0.63],
            [0.13, 1.03, 0.63],
        ],
        pitches: [0.2 + if t < 0. { 0.15 * t } else { -0.08 * t }, 0.2],
        cue_orientation: None,
        equipment: None,
        intended_stick_contact: false,
        close_tool_approach: false,
        intended_pieces: [None, None],
    }
}
fn controls() -> Vec<SwivelSample> {
    [-1., 0., 1., 2.]
        .map(|time| SwivelSample {
            time,
            angles: [0.1; 2],
            orientations: [None; 2],
        })
        .to_vec()
}
fn segment(limb: usize, start: f64, end: f64, source: bool) -> Segment {
    let controls = controls();
    Segment {
        limb,
        start,
        end,
        from: key_at(start, limb, source, 1., &controls, &[], &input).unwrap(),
        to: key_at(end, limb, source, -1., &controls, &[], &input).unwrap(),
        parameters: [0.03, -0.01, 0.02, 0.01, 0.01, -0.01, 0.02, 0.],
    }
}
fn reference_equipment() -> std::sync::Arc<equipment_motion::EquipmentContext> {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
    let kit: Vec<crate::model::KitPiece> = serde_json::from_value(fixture["kit"].clone()).unwrap();
    equipment_motion::EquipmentContext::for_kit(&kit).unwrap()
}

#[test]
fn curve_workers_require_identical_neighbors_on_both_sides() {
    use slices::Work;
    let key = (0, 1, 2);
    let scope = [0., 1.];
    let mut selected = [segment(0, 1., 2., false), segment(1, -1., 0., true)];
    let mut first = Work::slice(0, 2).unwrap();
    first.record(key, scope, &selected, true, Some(&selected[1]));
    let parts = vec![
        first.result(7).unwrap(),
        Work::slice(1, 2).unwrap().result(7).unwrap(),
    ];
    let work = Work::replay(7, parts).unwrap();
    assert_eq!(
        work.replay_fit(key, scope, &selected),
        Some((true, Some(selected[1].parameters)))
    );
    for i in 0..2 {
        let value = selected[i].parameters[0];
        selected[i].parameters[0] = f64::from_bits(value.to_bits() + 1);
        assert!(work.replay_fit(key, scope, &selected).is_none());
        selected[i].parameters[0] = value;
    }
    assert!(work.replay_fit((1, 1, 2), scope, &selected).is_none());
}

#[test]
fn curve_workers_reject_mixed_reordered_and_damaged_parts() {
    use slices::Work;
    for (offset, stride) in [(0, 1), (1, 0), (2, 2), (5, 5), (0, 6)] {
        assert!(Work::slice(offset, stride).is_err());
    }
    let mut parts: Vec<_> = (0..5)
        .map(|i| Work::slice(i, 5).unwrap().result(9).unwrap())
        .collect();
    assert!(Work::replay(9, parts.clone()).is_ok());
    assert!(Work::replay(8, parts.clone()).is_err());
    parts.swap(1, 3);
    assert!(Work::replay(9, parts.clone()).is_err());
    parts.swap(1, 3);
    parts[0].push(' ');
    assert!(Work::replay(9, parts).is_err());
}

#[test]
fn short_circuit_acceptance_matches_all_measured_residuals() {
    let equipment = reference_equipment();
    let controls = controls();
    for time in [0., 0.22, 0.6, 1.] {
        let mut s = sample(time, &controls, &[], &input);
        for context in [None, Some(equipment.clone())] {
            s.input.equipment = context;
            for limb in 0..2 {
                for intended in [None, Some("snare".to_owned())] {
                    s.input.intended_pieces[limb] = intended;
                    for close in [true, false] {
                        s.input.close_tool_approach = close;
                        let h = &s.hands[limb];
                        let c = constraints(&s, &s.hands, limb);
                        let p = &s.input.profile;
                        let expected = c[..3].iter().all(|&r| r <= NUMERIC_TOLERANCE)
                            && posture::anatomical(p, limb, h.tip, h)
                            && p.hand_orientation_policy_valid(limb, h.rotation);
                        assert_eq!(physical_valid(&s, &s.hands, limb), expected);
                    }
                }
            }
        }
    }
}

#[test]
fn restart_keeps_last_worst_witness_and_distinguishes_unsolved_rows() {
    let clear = Some([-10.; 5]);
    let violation = Some([1.; 5]);
    let larger = Some([-10., 3., 0., 0., 0.]);
    assert_eq!(worst_sample(&[]), None);
    assert_eq!(worst_sample(&[violation, clear, violation]), Some(2));
    assert_eq!(worst_sample(&[larger, violation, clear]), Some(0));
    assert_eq!(worst_sample(&[None, larger, None, violation]), Some(2));
}

#[test]
fn collocation_reuses_only_fixed_terms_and_preserves_the_other_hand() {
    let equipment = reference_equipment();
    let controls = controls();
    let selected = [segment(1, 0.15, 0.85, false)];
    for source in [true, false] {
        let mut phase = segment(0, 0., 1., source);
        for time in [0., 0.01, 0.19, 0.57, 0.75, 1.] {
            let mut s = sample(time, &controls, &[], &input);
            if source {
                s.input.equipment = Some(equipment.clone());
                s.input.intended_pieces[0] = Some("snare".to_owned());
            }
            let basis = phase.basis(&s.input.profile, time, s.targets[0]).unwrap();
            let fixed = selected_hands(&s, &selected).unwrap();
            let core = clearance::CoreQuery::new(&s.input.profile, 0);
            let hint = std::cell::Cell::new(0);
            for k in 0..8 {
                phase.parameters[k] += 1e-5;
                let expected = candidate_hands(&s, &phase, &selected).unwrap();
                let mut probed = fixed;
                probed[0] = basis.solve(&s.input.profile, &phase).unwrap();
                let rows = constraints(&s, &expected, 0);
                let trial = probe_constraints(&s, &probed, 0, [true; 5], &core, None, true);
                assert_eq!(
                    rows.map(|v| v.max(0.).to_bits()),
                    trial.map(|v| v.max(0.).to_bits())
                );
                assert_eq!(
                    rows.map(f64::to_bits),
                    constraints(&s, &probed, 0).map(f64::to_bits)
                );
                for bits in 0..32 {
                    let active = std::array::from_fn(|i| bits & (1 << i) != 0);
                    let masked =
                        probe_constraints(&s, &probed, 0, active, &core, Some(&hint), false);
                    for i in 0..5 {
                        let expected = if active[i] { rows[i] } else { 0. };
                        assert_eq!(masked[i].to_bits(), expected.to_bits());
                    }
                }
                assert_eq!(
                    probed[0].rotation.map(f64::to_bits),
                    expected[0].rotation.map(f64::to_bits)
                );
                assert_eq!(
                    probed[1].rotation.map(f64::to_bits),
                    expected[1].rotation.map(f64::to_bits)
                );
            }
        }
    }
}

#[test]
fn independent_overlapping_tracks_replay_exact_tip_and_fixed_bones() {
    let controls = controls();
    let segments = vec![segment(0, 0., 1., true), segment(1, 0.25, 0.75, true)];
    for t in [0., 0.25, 0.6, 1., 0.7, 0.6] {
        let s = sample(t, &controls, &[], &input);
        for limb in 0..2 {
            let actual = at(
                &segments,
                &s.input.profile,
                limb,
                t,
                s.angles[limb],
                s.targets[limb],
            );
            if limb == 1 && !(0.25..=0.75).contains(&t) {
                assert!(actual.is_none());
                continue;
            }
            let h = actual.unwrap();
            assert!(distance(h.tip, s.hands[limb].tip) < 1e-12);
            assert!(
                (distance(s.input.profile.roots[limb], h.middle)
                    - s.input.profile.lengths[limb][0])
                    .abs()
                    < 1e-12
            );
            assert!((distance(h.middle, h.end) - s.input.profile.lengths[limb][1]).abs() < 1e-12);
            if t == segments[limb].start || t == segments[limb].end {
                assert!(distance(h.middle, s.hands[limb].middle) < 1e-11);
                assert!(distance(h.end, s.hands[limb].end) < 1e-11);
            }
        }
    }
}
#[test]
fn ordinary_join_preserves_original_inside_derivative_at_piecewise_pitch_knot() {
    let controls = controls();
    let seg = segment(0, 0., 1., false);
    let epsilon = 1e-6;
    let zero = sample(0., &controls, &[], &input);

    let right = sample(epsilon, &controls, &[], &input);
    let curve = seg
        .at(
            &right.input.profile,
            epsilon,
            right.angles[0],
            right.hands[0].tip,
        )
        .unwrap();
    let left_rate = mul(sub(right.hands[0].end, zero.hands[0].end), 1. / epsilon);
    let curve_rate = mul(sub(curve.end, zero.hands[0].end), 1. / epsilon);
    assert!(
        distance(left_rate, curve_rate) < 1e-3,
        "left {left_rate:?}, curve {curve_rate:?}"
    );
    let left_elbow = mul(
        sub(right.hands[0].middle, zero.hands[0].middle),
        1. / epsilon,
    );
    let curve_elbow = mul(sub(curve.middle, zero.hands[0].middle), 1. / epsilon);
    assert!(distance(left_elbow, curve_elbow) < 1e-3);
}
#[test]
fn source_basis_preserves_impact_pose_but_allows_feasible_departure_tangent() {
    let epsilon = 1e-6;
    assert_eq!(correction_weight(0., true, false), 0.);
    assert_eq!(correction_weight(1., true, false), 0.);
    assert!(correction_weight(epsilon, true, false) / epsilon > 1.);
    assert!(correction_weight(epsilon, false, false) / epsilon < 0.0001);
    assert!(correction_weight(1. - epsilon, true, false) / epsilon < 0.0001);
}
#[test]
fn overlapping_preparation_cannot_hide_partial_cue_exit() {
    let cue_input = |t: f64| {
        let mut x = input(t);
        if (0.2..=0.8).contains(&t) {
            let weight = if t < 0.3 {
                (t - 0.2) / 0.1
            } else if t <= 0.6 {
                1.
            } else {
                (0.8 - t) / 0.2
            };
            x.cue_orientation = Some(crate::count_in::CueOrientation {
                rotations: [
                    x.profile.contact_rotations[0],
                    x.profile.contact_rotations[1],
                ],
                swivels: [0.1; 2],
                weight,
            });
        }
        x
    };
    let spans = [vec![[0.2, 0.3], [0.4, 0.9], [0.6, 0.8]], vec![]];
    let (available, _) = available_spans(&spans[0], &cue_input);
    assert!(available.contains(&[0.6, 0.9]), "{available:?}");
    assert!(!available.iter().any(|s| s[0] < 0.6 && s[1] > 0.3));
}

#[test]
fn ordinary_phase_ends_align_to_safe_controls_without_uncovered_tails() {
    let controls: Vec<_> = (0..=10)
        .map(|i| SwivelSample {
            time: i as f64 / 10.,
            angles: [0.1; 2],
            orientations: [None; 2],
        })
        .collect();
    let quiet = |t: f64| {
        let mut x = input(0.2);
        x.time = t;
        x.tips = [x.profile.rest_tips[0], x.profile.rest_tips[1]];
        x.pitches = [0.; 2];
        x
    };
    let witness = sample(0.7, &controls, &[], &quiet);
    assert!(
        feasible_endpoint(0.7, 0, -1., &controls, &[], &quiet),
        "{:?}",
        constraints(&witness, &witness.hands, 0)
    );
    let authored = [vec![[0., 0.683_535]], vec![]];
    let sources = [vec![0., 1.], vec![]];
    let spans = canonical(&authored, &sources, &controls, &[], &quiet);
    assert!(spans[0].contains(&[0., 0.7]), "{:?}", spans[0]);
    assert!(spans[0].contains(&[0.7, 0.8]));

    let unsafe_control = |t: f64| {
        let mut x = quiet(t);
        if (t - 0.7).abs() < 0.0001 {
            x.tips[0] = x.profile.roots[0];
        }
        x
    };
    let spans = canonical(&authored, &sources, &controls, &[], &unsafe_control);
    assert!(spans[0].contains(&[0., 0.8]), "{:?}", spans[0]);
    // Outward-aligned recovery and preparation share one interval, rather than
    // dropping preparation when its original start lies in the extended tail.
    let authored = [vec![[0., 0.683_535], [0.72, 1.]], vec![]];
    let spans = canonical(&authored, &sources, &controls, &[], &unsafe_control);
    assert_eq!(spans[0], vec![[0., 1.]]);

    let sources = [vec![0., 0.75, 1.], vec![]];
    let mut controls = controls;
    controls.push(SwivelSample {
        time: 0.75,
        angles: [0.1; 2],
        orientations: [None; 2],
    });
    controls.sort_by(|a, b| a.time.total_cmp(&b.time));
    let spans = canonical(&authored, &sources, &controls, &[], &unsafe_control);
    assert!(spans[0].contains(&[0., 0.75]));
    assert!(!spans[0].iter().any(|s| s[0] < 0.75 && s[1] > 0.75));
}

#[test]
fn aligned_phase_union_preserves_source_splits_and_held_gaps() {
    let spans = merged_phase_coverage(vec![[0., 0.8], [0.6, 1.]], &[0.75]);
    assert_eq!(spans, vec![[0., 0.75], [0.75, 1.]]);
    // Disjoint entry/exit coverage cannot fill an analytically held interval.
    let spans = merged_phase_coverage(vec![[0., 0.3], [0.6, 0.8], [0.7, 1.]], &[0.3, 0.6, 0.9]);
    assert_eq!(spans, vec![[0., 0.3], [0.6, 0.9], [0.9, 1.]]);
}

#[test]
fn certified_pose_seed_maps_all_four_physical_degrees_exactly() {
    let controls = controls();
    let s = sample(0.31, &controls, &[], &input);
    let original = segment(0, 0., 1., true);
    let mut witness_curve = original.clone();
    witness_curve.parameters = [0.15, -0.03, 0.22, 0.02, 0.11, -0.08, 0.03, -0.01];
    let witness = witness_curve
        .at(&s.input.profile, s.input.time, s.angles[0], s.targets[0])
        .unwrap();
    let mut seeded = original;
    seeded.parameters = seed_from_hand(&seeded, &s, &witness).unwrap();
    let actual = seeded
        .at(&s.input.profile, s.input.time, s.angles[0], s.targets[0])
        .unwrap();
    assert!(distance(actual.middle, witness.middle) < 1e-11);
    assert!(distance(actual.end, witness.end) < 1e-11);
    assert!(
        distance(
            rotate(actual.rotation, [0.2, -0.4, 0.3]),
            rotate(witness.rotation, [0.2, -0.4, 0.3])
        ) < 1e-11
    );
}

#[test]
fn plane_and_lever_twist_repair_preserves_measured_wrist_flex_and_contacts() {
    let controls = controls();
    let mut baseline = segment(1, 0., 1., true);
    baseline.parameters = [0.; 8];
    let mut repaired = baseline.clone();
    repaired.parameters = [0.15, -0.10, -0.12, 0.05, 0., 0., 0., 0.];
    let mut elbow_changed = false;
    for step in 0..=100 {
        let time = step as f64 / 100.;
        let s = sample(time, &controls, &[], &input);
        let p = &s.input.profile;
        let before = baseline.at(p, time, s.angles[1], s.targets[1]).unwrap();
        let after = repaired.at(p, time, s.angles[1], s.targets[1]).unwrap();
        assert!((p.wrist_deviation(1, &before) - p.wrist_deviation(1, &after)).abs() < 1e-12);
        assert!(distance(after.tip, s.targets[1]) < 1e-12);
        assert!((distance(after.middle, after.end) - p.lengths[1][1]).abs() < 1e-12);
        elbow_changed |= distance(before.middle, after.middle) > 0.005;
        if step == 0 || step == 100 {
            assert!(distance(before.middle, after.middle) < 1e-12);
            assert!(distance(before.end, after.end) < 1e-12);
            assert_eq!(before.rotation, after.rotation);
        }
    }
    assert!(
        elbow_changed,
        "the preserved wrist must not disable arm-path repair"
    );
}

#[test]
fn overlapping_hand_phases_share_every_validation_time() {
    let controls = controls();
    let spans = [vec![[0.113, 0.437]], vec![[0.227, 0.519]]];
    let inspection = [0.319_791_666_666_667];
    let times = shared_sample_times(&spans, &controls, &inspection);
    assert!(times.contains(&inspection[0]));
    let left = samples(0.113, 0.437, &times, &controls, &[], &input);
    let right = samples(0.227, 0.519, &times, &controls, &[], &input);
    let overlap = |xs: Vec<Sample>| {
        xs.into_iter()
            .map(|s| s.input.time)
            .filter(|t| *t >= 0.227 && *t <= 0.437)
            .collect::<Vec<_>>()
    };
    assert_eq!(overlap(left), overlap(right));
    assert!(times
        .windows(2)
        .all(|p| p[1] - p[0] <= 1. / CHECK_HZ + 1e-12));
}

#[test]
fn held_cue_endpoints_remain_exact_while_only_held_interiors_are_excluded() {
    let controls = controls();
    let cue_input = |t: f64| {
        let mut x = input(t);
        let endpoint = t == 0. || t == 1.;
        x.cue_orientation = Some(crate::count_in::CueOrientation {
            rotations: x.profile.contact_rotations[..2].try_into().unwrap(),
            swivels: [0.1; 2],
            weight: if endpoint { 1. } else { 0.5 },
        });
        x.intended_stick_contact = endpoint;
        x
    };
    let mut samples: Vec<_> = [0., 0.5, 1.]
        .into_iter()
        .map(|t| sample(t, &controls, &[], &cue_input))
        .collect();
    assert!(!has_held_cue(&samples));
    samples[1].input.intended_stick_contact = true;
    assert!(has_held_cue(&samples));
    samples[1].input.intended_stick_contact = false;
    // A smooth release can begin arbitrarily close to weight one. Only the
    // authored exact plateau is held; numerical closeness is not a new hold.
    samples[1].input.cue_orientation.as_mut().unwrap().weight = 1. - 5e-11;
    assert!(!has_held_cue(&samples));
    samples[1].input.cue_orientation.as_mut().unwrap().weight = 1.;
    assert!(has_held_cue(&samples));
}

#[test]
fn invalid_active_other_hand_cannot_silently_fall_back_during_joint_validation() {
    let controls = controls();
    let s = sample(0.5, &controls, &[], &input);
    let left = segment(0, 0., 1., true);
    let mut right = segment(1, 0.25, 0.75, true);
    right.parameters = [0.; 8];
    right.parameters[4] = std::f64::consts::PI;
    assert!(right
        .at(&s.input.profile, 0.5, s.angles[1], s.targets[1])
        .is_none());
    assert!(candidate_hands(&s, &left, &[right]).is_none());
}

#[test]
fn ordinary_boundary_widens_for_outward_first_order_not_repairable_curvature() {
    let h = DERIVATIVE_STEP;
    assert!(outward_tangent(0., 0.6 * h, 1.2 * h));
    assert!(!outward_tangent(0., -0.6 * h, -1.2 * h));
    assert!(!outward_tangent(0., h * h, 4. * h * h));
    assert!(!outward_tangent(-0.01, -0.01 + 0.6 * h, -0.01 + 1.2 * h));
}

#[test]
fn one_adjacent_merge_never_crosses_an_own_source_contact_or_a_gap() {
    let spans = [[0., 0.2], [0.2, 0.3], [0.3, 0.6], [0.6, 0.8]];
    assert_eq!(coalesced_span(&spans, 2, &[0., 0.6, 0.8]), Some([0.2, 0.6]));
    assert_eq!(
        coalesced_span(&spans, 1, &[0., 0.3, 0.6, 0.8]),
        Some([0., 0.3])
    );
    assert_eq!(coalesced_span(&spans, 2, &[0., 0.3, 0.6, 0.8]), None);
    let gaps = [[0., 0.2], [0.3, 0.6]];
    assert_eq!(coalesced_span(&gaps, 1, &[0., 0.6]), None);
}

#[test]
fn ordinary_requested_target_does_not_inherit_legacy_ik_clamping() {
    let p = profile();
    let requested = [0.2, 1.1, 3.0];
    let hand = p.solve_hand_with_rotation(1, requested, p.contact_rotations[1], 0.);
    assert!(!hand.reachable);
    assert!(distance(hand.tip, requested) > 0.1);
    assert_eq!(effective_target(requested, false, &hand), requested);
    assert_eq!(effective_target(requested, true, &hand), hand.tip);
}

#[test]
fn safe_but_reversing_witness_motion_prefers_lower_motion_endpoint_path() {
    let inputs = |time: f64| {
        let mut i = input(0.);
        i.time = time;
        i.tips = [i.profile.rest_tips[0], i.profile.rest_tips[1]];
        i.pitches = [0.; 2];
        i.pitches[0] += 0.02 * (std::f64::consts::TAU * time).sin().powi(2);
        i
    };
    let controls = controls();
    let times: Vec<_> = (0..=480).map(|i| i as f64 / 480.).collect();
    let samples = samples(0., 1., &times, &controls, &[], &inputs);
    assert!(
        samples.iter().all(|s| physical_valid(s, &s.hands, 0)),
        "{:?}",
        samples
            .iter()
            .filter(|s| !physical_valid(s, &s.hands, 0))
            .take(3)
            .map(|s| (s.input.time, constraints(s, &s.hands, 0)))
            .collect::<Vec<_>>()
    );
    let base = make_segment(0, 0., 1., &[0., 1.], &controls, &[], &inputs).unwrap();
    let curve = optimize_segment(base, &samples, &[], None)
        .expect("safe witness reversals should simplify");
    let before = original_motion_cost(&samples, &[], 0);
    let after = motion_cost(
        &samples,
        &(0..samples.len()).collect::<Vec<_>>(),
        &curve,
        &[],
    );
    assert!(after < before * 0.01, "before {before}, after {after}");
    for s in &samples {
        let h = candidate_hands(s, &curve, &[]).unwrap();
        assert!(physical_valid(s, &h, 0));
        assert!(distance(h[0].tip, s.targets[0]) < 1e-12);
        if s.input.time == 0. || s.input.time == 1. {
            assert!(distance(h[0].middle, s.hands[0].middle) < 1e-12);
            assert!(distance(h[0].end, s.hands[0].end) < 1e-12);
        }
    }
}

#[test]
fn guide_restart_keeps_the_tip_and_both_contacts_on_the_original_lattice() {
    let inputs = |t: f64| {
        let mut row = input(t);
        row.tips = [row.profile.rest_tips[0], row.profile.rest_tips[1]];
        row.tips[0][0] -= 0.015 * t;
        row.pitches = [0.; 2];
        row.pitches[0] = 0.03 * (std::f64::consts::TAU * t).sin().powi(2);
        row.intended_pieces[0] = Some(if t < 0.5 { "cymbal" } else { "drum" }.to_owned());
        row
    };
    let controls = controls();
    let times: Vec<_> = (0..=480).map(|i| i as f64 / CHECK_HZ).collect();
    let mut path = samples(0., 1., &times, &controls, &[], &inputs);
    let count = path.len();
    let all: Vec<_> = (0..count).collect();
    let base = make_segment(0, 0., 1., &[0., 1.], &controls, &[], &inputs).unwrap();
    let retry = |samples: &[Sample]| refit_from_guide(&base, samples, &[], &all);
    let guide = retry(&path).expect("a feasible branch lowers the original motion cost");
    assert!(motion_cost(&path, &all, &guide, &[]) < original_motion_cost(&path, &[], 0));
    for (index, s) in path.iter().enumerate() {
        let pair = candidate_hands(s, &guide, &[]).unwrap();
        assert!(physical_valid(s, &pair, 0));
        assert!(distance(pair[0].tip, s.targets[0]) < 1e-9);
        assert_eq!(pair[1].end, s.hands[1].end);
        if index == 0 || index + 1 == count {
            assert!(distance(pair[0].end, s.hands[0].end) < 1e-9);
            assert!(distance(pair[0].middle, s.hands[0].middle) < 1e-9);
        }
    }
    let mut short = base.clone();
    short.end = short.start + crate::motion::transfer::MAX_HAND_TRANSITION;
    assert!(refit_from_guide(&short, &path, &[], &all).is_none());
    let different = path.last_mut().unwrap().input.intended_pieces[0].take();
    path.last_mut().unwrap().input.intended_pieces[0] = Some("cymbal".into());
    assert!(retry(&path).is_none());
    path.last_mut().unwrap().input.intended_pieces[0] = different;
    for index in [count / 4, count - 1 - count / 4] {
        path[index].hands[1] = path[index].hands[0];
    }
    assert!(retry(&path).is_none());
}

#[test]
fn transfer_retry_reduces_both_joint_peaks_and_preserves_both_impacts() {
    let inputs = |time: f64| {
        let mut i = input(time);
        i.tips = [i.profile.rest_tips[0], i.profile.rest_tips[1]];
        i.pitches = [0.; 2];
        i
    };
    let controls = controls();
    let duration = 0.125;
    let times: Vec<_> = (1..60).map(|i| i as f64 / CHECK_HZ).collect();
    let samples = samples(0., duration, &times, &controls, &[], &inputs);
    let all: Vec<_> = (0..samples.len()).collect();
    let retry = |segment: &Segment| recovery::relax_transfer(segment, &samples, &[], &all);
    let mut fast = make_segment(0, 0., duration, &[0., duration], &controls, &[], &inputs).unwrap();
    assert!(retry(&fast).is_none());
    fast.parameters = [0.36, 0.24, 0.04, 0., 0.04, 0.08, 0., 0.];
    let smooth = retry(&fast).expect("relax a fast plane change between two hits");
    let peaks = |segment: &Segment| {
        let [start, first, last, end] = [0, 1, samples.len() - 2, samples.len() - 1]
            .map(|i| candidate_hands(&samples[i], segment, &[]).unwrap()[0]);
        [
            distance(start.middle, first.middle).max(distance(last.middle, end.middle)),
            distance(start.end, first.end).max(distance(last.end, end.end)),
        ]
    };
    let [elbow, wrist] = peaks(&smooth);
    assert!(elbow < peaks(&fast)[0] && wrist < peaks(&fast)[1]);
    assert!(motion_cost(&samples, &all, &smooth, &[]) < motion_cost(&samples, &all, &fast, &[]));
    for s in &samples {
        let hands = candidate_hands(s, &smooth, &[]).unwrap();
        assert!(physical_valid(s, &hands, 0));
        assert!(distance(hands[0].tip, s.targets[0]) < 1e-12);
        if s.input.time == 0. || s.input.time == duration {
            let old = candidate_hands(s, &fast, &[]).unwrap()[0];
            assert!(distance(old.middle, hands[0].middle) < 1e-12);
            assert!(distance(old.end, hands[0].end) < 1e-12);
        }
    }
    fast.to.source = false;
    assert!(retry(&fast).is_none());
}

#[test]
fn abrupt_plane_turn_retries_wrist_flex_without_moving_the_impact_or_breaking_clearance() {
    let inputs = |time: f64| {
        let mut i = input(time);
        i.tips = [i.profile.rest_tips[0], i.profile.rest_tips[1]];
        i.pitches = [0.; 2];
        i
    };
    let controls = controls();
    let duration = 0.08;
    let times: Vec<_> = (1..39).map(|i| i as f64 / CHECK_HZ).collect();
    let samples = samples(0., duration, &times, &controls, &[], &inputs);
    let all: Vec<_> = (0..samples.len()).collect();
    for impact in [0., duration] {
        let neutral = make_segment(0, 0., duration, &[impact], &controls, &[], &inputs).unwrap();
        let initial = initial_constraints(&neutral, &samples, &[]);
        let retry = |s| recovery::try_wrist_flex(&neutral, s, &samples, &[], &initial, &all);
        assert!(retry(&neutral).is_none());
        let mut fast = neutral.clone();
        fast.parameters[0] = 0.45;
        let eased = retry(&fast).expect("the stationary wrist is a valid low-speed alternative");
        for sample in &samples {
            let hands = candidate_hands(sample, &eased, &[]).unwrap();
            assert!(physical_valid(sample, &hands, 0));
            assert!(distance(hands[0].tip, sample.targets[0]) < 1e-12);
            if sample.input.time == impact {
                let original = candidate_hands(sample, &fast, &[]).unwrap()[0];
                assert!(distance(hands[0].middle, original.middle) < 1e-12);
                assert!(distance(hands[0].end, original.end) < 1e-12);
            }
        }
    }
}

#[test]
fn final_pair_relaxes_a_detour_without_moving_a_contact_or_its_peer() {
    // A free approach and a source-to-source reach. Deliberately install
    // the same unnecessary plane excursion in both.
    for (duration, approach) in [(0.115, true), (0.85, false)] {
        let inputs = |time: f64| {
            let mut i = input(time);
            i.tips = [i.profile.rest_tips[0], i.profile.rest_tips[1]];
            i.pitches = [0.; 2];
            i.intended_pieces[0] = Some(if time < duration / 2. { "a" } else { "b" }.to_owned());
            i
        };
        let controls = controls();
        let grid: Vec<_> = (1..(duration * CHECK_HZ).ceil() as usize)
            .map(|i| i as f64 / CHECK_HZ)
            .collect();
        let sample = |_: &Segment| samples(0., duration, &grid, &controls, &[], &inputs);
        let sources = [0., duration];
        let mut old = make_segment(
            0,
            0.,
            duration,
            &sources[usize::from(approach)..],
            &controls,
            &[],
            &inputs,
        )
        .unwrap();
        old.parameters = [0.36, 0.24, 0.04, 0., 0.04, 0.08, 0., 0.];
        let mut selected = [old.clone()];
        recovery::ease_reaches(&mut selected, sample);
        let rows = sample(&old);
        let all: Vec<_> = (0..rows.len()).collect();
        let [new] = selected;
        assert!(
            motion_cost(&rows, &all, &new, &[]) < motion_cost(&rows, &all, &old, &[]),
            "{duration}"
        );
        for s in &rows {
            let hands = candidate_hands(s, &new, &[]).unwrap();
            assert!(physical_valid(s, &hands, 0));
            assert!(distance(hands[0].tip, s.targets[0]) < 1e-10);
            assert_eq!(hands[1].end, s.hands[1].end);
            if s.input.time == 0. || s.input.time == duration {
                let peer = candidate_hands(s, &old, &[]).unwrap()[0];
                assert!(distance(hands[0].middle, peer.middle) < 1e-10);
                assert!(distance(hands[0].end, peer.end) < 1e-10);
            }
        }
        let mut same = [old.clone()];
        recovery::ease_reaches(&mut same, |s| {
            let mut rows = sample(s);
            rows.last_mut().unwrap().input.intended_pieces[0] = Some("a".to_owned());
            rows
        });
        assert_eq!(same[0], old);
    }
}

#[test]
fn indexed_source_windows_preserve_exact_and_nearby_boundaries() {
    let times: Vec<f64> = (0..3000).map(|i| i as f64 * 0.125).collect();
    for source in [-1., 0., 0.125, 3.25, 374.875, 400.] {
        for delta in [-1.1e-9, -1e-9, -0.9e-9, 0., 0.9e-9, 1e-9, 1.1e-9] {
            let time = source + delta;
            assert_eq!(
                source_at(&times, time),
                times.iter().any(|t| (*t - time).abs() < 1e-9)
            );
            let end = time + 0.125;
            assert_eq!(
                source_inside(&times, time, end),
                times.iter().any(|&t| t > time && t < end)
            );
        }
    }
    assert!(!source_at(&[], 0.));
    assert!(!source_inside(&[], -1., 1.));
}

#[test]
fn curve_replay_ignores_only_disjoint_segments_in_both_hands() {
    use slices::Work;
    let mut selected: Vec<_> = (0..2)
        .flat_map(|limb| {
            (-2..4).map(move |i| segment(limb, i as f64 / 2., (i + 1) as f64 / 2., false))
        })
        .collect();
    let scope = [0., 1.];
    let key = (1, 0, 2);
    let mut first = Work::slice(0, 2).unwrap();
    first.record(key, scope, &selected, false, None);
    let parts = vec![
        first.result(7).unwrap(),
        Work::slice(1, 2).unwrap().result(7).unwrap(),
    ];
    let work = Work::replay(7, parts).unwrap();
    for i in 0..selected.len() {
        let outside = selected[i].end < scope[0] || selected[i].start > scope[1];
        let value = selected[i].parameters[0];
        selected[i].parameters[0] = 0.;
        assert_eq!(work.replay_fit(key, scope, &selected).is_some(), outside);
        selected[i].parameters[0] = value;
    }
}
