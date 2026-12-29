use super::*;
use crate::phrase_tests::reference_native_phrase;

#[test]
fn only_join_repeated_bows_without_a_rest_or_surface_change() {
    let (plan, _) = reference_native_phrase(&[(0, 51, 95), (120, 51, 75)]);
    let a = &plan.hits[0];
    let mut b = plan.hits[1].clone();
    assert_eq!(a.articulation, "outer");
    for (gap, allowed) in [(0.074, false), (0.075, true), (0.35, true), (0.351, false)] {
        b.time = a.time + gap;
        assert_eq!(eligible(a, &b), allowed);
    }
    b.time = a.time + 0.16;
    let mut other = b.clone();
    other.piece_id.push('2');
    assert!(!eligible(a, &other));
    other = b.clone();
    other.target[1] += 0.021;
    assert!(!eligible(a, &other));
    for art in ["inner", "edge", "bell"] {
        other = b.clone();
        other.articulation = art.into();
        assert!(!eligible(a, &other));
        b.articulation = art.into();
        assert!(!eligible(&other, &b));
        other.time = a.time;
        assert_eq!(eligible(&other, &b), art == "inner");
    }
}

fn exercise(limb: usize, note: u8, ticks: u32) -> (Motion, RigProfile) {
    // Put a single cymbal within either hand's reach. The full kit is
    // covered separately by the phrase and clearance regressions.
    let strokes = [
        (480, note, 110),
        (ticks, note, 35),
        (ticks, note, 35),
        (ticks, note, 110),
        (ticks, note, 110),
    ];
    let (mut plan, profile) = reference_native_phrase(&strokes);
    let piece = plan.hits[0].piece_id.clone();
    plan.kit.retain(|p| p.id == piece);
    plan.kit[0].position = [if limb == 0 { -0.46 } else { 0.46 }, 1.05, 0.64];
    for hit in &mut plan.hits {
        hit.limb = None;
        plan.hand_overrides
            .insert(hit.source_event_id.clone(), limb);
    }
    crate::contact::apply(&mut plan, &profile);
    let m = Motion::with_profile(plan, profile.clone()).unwrap();
    (m, profile)
}

#[test]
fn bow_repeats_keep_contacts_and_bones_and_move_the_elbow_less() {
    for (limb, note, ticks) in [(0, 42, 120), (1, 46, 240), (0, 59, 240), (1, 51, 120)] {
        let (mut base, profile) = exercise(limb, note, ticks);
        let request = serde_json::to_string(&profile).unwrap();
        let replay =
            Motion::from_prepared_json(&base.prepared_json(), &base.plan.midi_hash, &request)
                .unwrap();
        let lane = std::mem::take(&mut base.cymbal_returns[limb]);
        assert_eq!(lane.len(), 4, "note {note}, hand {limb}");
        let mut height = [0.; 4];
        let mut approach = [0.; 4];
        let mut travel = [0.; 2];
        for (index, arc) in lane.iter().enumerate().rev() {
            for t in [arc.start, arc.end] {
                assert_eq!(base.evaluate_rig(t), replay.evaluate_rig(t));
            }
            assert_eq!(arc.start, base.plan.hits[index].time);
            assert_eq!(arc.end, base.plan.hits[index + 1].time);
            let tip_at = |t| pose_hands(&replay.evaluate_rig(t))[limb].tip;
            let down = tip_at(arc.end)[1];
            approach[index] = (tip_at(arc.end - 0.005)[1] - down) / 0.005;
            let mut previous = [pose_hands(&base.evaluate_rig(arc.end))[limb].middle; 2];
            let mut top = down;
            for j in (0..100).rev() {
                let t = arc.start + (arc.end - arc.start) * j as f64 / 100.;
                let before = pose_hands(&base.evaluate_rig(t))[limb];
                let pose = replay.evaluate_rig(t);
                let h = pose_hands(&pose)[limb];
                let root = [
                    pose[12 * limb] as f64,
                    pose[12 * limb + 1] as f64,
                    pose[12 * limb + 2] as f64,
                ];
                let [upper, lower] = profile.lengths[limb];
                assert!((distance(root, h.middle) - upper).abs() < 1e-6);
                assert!((distance(h.middle, h.end) - lower).abs() < 1e-6);
                assert!(distance(add(h.end, profile.offset(limb, h.rotation)), h.tip) < 1e-6);
                for (i, arm) in [before, h].iter().enumerate() {
                    travel[i] += distance(previous[i], arm.middle);
                    previous[i] = arm.middle;
                }
                top = top.max(h.tip[1]);
            }
            height[index] = top - down;
        }
        // Compare two consecutive returns from a quiet beat.
        assert!(height[2] > height[1] + 0.04, "note {note}: {height:?}");
        assert!(approach[2] > approach[1] + 1., "note {note}: {approach:?}");
        assert!(travel[1] < travel[0], "note {note}: {travel:?}");
        base.cymbal_returns[limb] = lane;
        for arc in &base.cymbal_returns[limb] {
            for t in [arc.peak, arc.end - 0.005, arc.start + 0.001] {
                assert_eq!(base.evaluate_rig(t), replay.evaluate_rig(t));
            }
        }
    }
}
