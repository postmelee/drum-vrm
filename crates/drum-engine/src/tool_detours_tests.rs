use super::*;
use crate::motion::inspection_tests::{crossed_swing, two_strokes};
use std::sync::Arc;

// Independent numeric fixture. Give the crossing a free interval bounded
// by two actual source contacts and keep its inspection grid deliberately sparse.
fn swing() -> Motion {
    let mut m = crossed_swing(0.);
    m.plan.duration = 1.;
    m.plan.hits = two_strokes().plan.hits;
    m.limbs[0] = vec![0, 1];
    for (i, h) in m.plan.hits.iter_mut().enumerate() {
        h.time = i as f64;
        h.limb = Some(0);
        h.target = m.profile.as_ref().unwrap().rest_tips[0];
    }
    for s in &mut m.equipment_path {
        s.time += 0.625;
    }
    for s in &mut m.hand_orientations {
        s.time += 0.625;
    }
    m
}

#[test]
fn physical_pair_gate_preserves_source_contacts_and_seek_order() {
    let mut m = swing();
    let endpoints = [0., 1.].map(|t| m.evaluate_rig(t));
    let events = m
        .plan
        .hits
        .iter()
        .map(|h| (h.time, h.target, h.limb))
        .collect::<Vec<_>>();
    assert!(m.final_gaps(0.5).unwrap()[0] < -0.005);
    m.settle_tools(&[0., 0.5, 1.]);
    assert_eq!(m.tool_detours[0].len(), 1);
    assert!(m.tool_detours[1].is_empty());
    let apex = m.evaluate_rig(0.5);
    for i in (0..=768).rev() {
        let t = 0.3 + i as f64 / 1920.;
        assert!(m.final_gaps(t).unwrap()[0] >= posture::MARGIN, "{t}");
    }
    assert_eq!(endpoints, [0., 1.].map(|t| m.evaluate_rig(t)));
    assert_eq!(apex, m.evaluate_rig(0.5));
    assert_eq!(
        events,
        m.plan
            .hits
            .iter()
            .map(|h| (h.time, h.target, h.limb))
            .collect::<Vec<_>>()
    );
    m.inspect_final_path();
    assert!(!m
        .plan
        .diagnostics
        .iter()
        .any(|d| d.code == "TOOL_PAIR_PATH_CLEARANCE"));
}

#[test]
fn protected_stroke_reports_an_unresolved_crossing() {
    let mut m = swing();
    m.plan.hits[0].articulation = "sideStick".into();
    let original = m.evaluate_rig(0.5);
    m.settle_tools(&[0., 0.5, 1.]);
    assert!(m.tool_detours.iter().all(Vec::is_empty));
    assert_eq!(original, m.evaluate_rig(0.5));
    m.inspect_final_path();
    assert!(m
        .plan
        .diagnostics
        .iter()
        .any(|d| d.code == "TOOL_PAIR_PATH_CLEARANCE"));
}

#[test]
fn equipment_detour_rechecks_both_tools_and_the_approach() {
    let mut m = swing();
    m.profile.as_mut().unwrap().rest_tips[1] = [0.19, 1.04, 0.65];
    let mut geometry = crate::equipment::kit_geometry(&[]);
    let (p, h) = m.technique_sample(0.5).unwrap();
    geometry.bodies.push(crate::equipment::EquipmentBox {
        piece_id: "overhead".into(),
        center: h[0].tip,
        half_extents: [0.003; 3],
        rotation: None,
        kind: "body",
    });
    m.equipment = Some(Arc::new(equipment_motion::EquipmentContext::new(
        vec![],
        geometry,
    )));
    let before = [0., 1.].map(|t| m.evaluate_rig(t));
    assert!(m.final_gaps(0.5).unwrap()[1] < 0.);
    m.settle_tools(&[0., 0.5, 1.]);
    for i in 0..=768 {
        let t = 0.4 + i as f64 / 3840.;
        let gaps = m.final_gaps(t).unwrap();
        assert!(gaps.into_iter().all(|g| g >= 0.), "{t} {gaps:?}");
        let (_, hands) = m.technique_sample(t).unwrap();
        let [upper, lower] = p.lengths[0];
        assert!((distance(p.roots[0], hands[0].middle) - upper).abs() < 1e-7);
        assert!((distance(hands[0].middle, hands[0].end) - lower).abs() < 1e-7);
    }
    assert_eq!(before, [0., 1.].map(|t| m.evaluate_rig(t)));
}

#[test]
fn tucking_the_wrist_preserves_the_socket_and_two_bone_chain() {
    let m = swing();
    let (p, hands) = m.technique_sample(0.5).unwrap();
    let r = Recovery {
        start: 0.4,
        peak: 0.5,
        release: 0.5,
        end: 0.6,
        movement: Movement::Tuck {
            axis: [1., 0., 0.],
            angle: -0.16,
            shift: [0., -0.015, -0.04],
        },
    };
    for (l, h) in hands.into_iter().enumerate() {
        let [a, b] = p.lengths[l];
        for t in [0.5, 0.4, 0.6, 0.45, 0.55, 0.5] {
            let out = r.at(l, t, &p, h);
            assert!(out.reachable);
            assert!((distance(p.roots[l], out.middle) - a).abs() < 1e-7);
            assert!((distance(out.middle, out.end) - b).abs() < 1e-7);
            assert!(distance(out.tip, add(out.end, p.offset(l, out.rotation))) < 1e-7);
            assert_eq!(out.tip == h.tip, t <= r.start || t >= r.end);
        }
    }
}

#[test]
fn taper_and_grip_offsets_change_opposite_arm_clearance() {
    // The tip alone is 4 mm off a straight arm. Substituting a full shaft
    // at the point of contact would introduce an artificial 2 mm overlap.
    let mut p = RigProfile::primitive();
    p.tip_offsets[1] = [0., 0., 0.31];
    p.roots[0] = [-0.4, 1., 0.];
    let [_, r] = clearance::arm_radii(&p, 0);
    let left = HandSolution {
        middle: [-0.2, 1., 0.],
        end: [0.2, 1., 0.],
        tip: [0.2, 1., 0.3],
        rotation: [0., 0., 0., 1.],
        reachable: true,
    };
    let at = |z: f64| HandSolution {
        middle: [0.2, 1., -0.5],
        end: [0., 1., z - 0.31],
        tip: [0., 1., z],
        rotation: [0., 0., 0., 1.],
        reachable: true,
    };
    let gap = |z| clearance::tool_arm_clearance(&p, 1, &[left, at(z)]);
    assert!(gap(-r - 0.004) >= posture::MARGIN);
    assert!(gap(-r + 0.001) < 0.);
    // A lateral grip offset hides a shaft intersection from the old
    // wrist-to-tip line. Neither tool touches the other.
    p.grip_offsets[1] = [0., -0.08, 0.];
    let mut shifted = at(0.2);
    shifted.end[1] += 0.08;
    assert!(clearance::pair_clearance(&p, &left, &shifted).cross > 0.);
    assert!(clearance::tool_pair_clearance(&p, &left, &shifted) > 0.);
    assert!(clearance::tool_arm_clearance(&p, 1, &[left, shifted]) < -r);
}

#[test]
fn separate_an_opposite_forearm_without_changing_either_stick_contact() {
    let mut m = swing();
    // The stationary tool points across the set at the moving forearm.
    // At maximum lift its tip would cross the elbow-to-wrist midpoint.
    let (p, hands) = m.technique_sample(0.5).unwrap();
    let target = mul(add(hands[0].middle, hands[0].end), 0.5);
    let half = std::f64::consts::FRAC_1_SQRT_2;
    m.profile.as_mut().unwrap().rest_tips[1] = target;
    m.hand_orientations[0].orientations[1] =
        p.encode_hand_orientation(1, target, 0., 0., [0., -half, 0., half]);
    let before = m.final_gaps(0.5).unwrap();
    assert!(before[0] > 0. && before[4] < -0.01, "{before:?}");
    let endpoints = [0., 1.].map(|t| m.evaluate_rig(t));
    m.settle_tools(&[0., 0.5, 1.]);
    assert_eq!(m.arm_detours[0].len(), 1);
    // A later timing pass must not restore the intersecting arm, even when
    // both stick tips follow their original paths.
    let fixed = m.recovery_sample(0, 0.5).unwrap();
    assert!(fixed.preserves_arms(0, fixed.hands[0]));
    assert!(!fixed.preserves_arms(0, hands[0]));
    assert!(m.arm_detours[1].is_empty());
    let peak = m.evaluate_rig(0.5);
    for i in (0..=768).rev() {
        let t = 0.3 + i as f64 / 1920.;
        let gaps = m.final_gaps(t).unwrap();
        assert!(
            gaps[4] >= posture::MARGIN && gaps.iter().all(|&g| g >= 0.),
            "{t} {gaps:?}"
        );
        let (_, revised) = m.technique_sample(t).unwrap();
        assert!(distance(revised[1].tip, target) < 1e-8);
        let [upper, lower] = p.lengths[0];
        assert!((distance(p.roots[0], revised[0].middle) - upper).abs() < 1e-7);
        assert!((distance(revised[0].middle, revised[0].end) - lower).abs() < 1e-7);
    }
    assert_eq!(endpoints, [0., 1.].map(|t| m.evaluate_rig(t)));
    assert_eq!(peak, m.evaluate_rig(0.5));
}

#[test]
fn rounded_cue_boundary_never_reverses_the_peak_interval() {
    // Reproduce a clipped interval without depending on cue assignment.
    let mut m = swing();
    let start = 0.000_025;
    let end = 0.252_025 - crate::count_in::WINDOW;
    assert_eq!(end - start, 0.032);
    assert!(start + 0.016 > end - 0.016);
    m.plan.hits[0].time = start;
    m.plan.hits[1].time = end;
    let peak = (start + end) * 0.5;
    let original = m.evaluate_rig(peak);
    for obstacle in [Obstacle::Hardware(0), Obstacle::Pair, Obstacle::Arm(1)] {
        assert_eq!(m.free_swing(obstacle, 0, peak, 0.09), Some((start, end)));
        assert!(m
            .single_detour(obstacle, peak, &[start, peak, end])
            .is_none());
    }
    assert_eq!(original, m.evaluate_rig(peak));
}
