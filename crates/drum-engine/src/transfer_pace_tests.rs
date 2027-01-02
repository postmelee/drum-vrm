use super::*;
use crate::phrase_tests::reference_native_phrase;

pub(super) fn planned(notes: &[(u32, u8, u8)], limbs: &[usize]) -> (Motion, Motion) {
    planned_with_tom(notes, limbs, [0.; 3])
}

fn planned_with_tom(notes: &[(u32, u8, u8)], limbs: &[usize], shift: Vec3) -> (Motion, Motion) {
    let (mut q, p) = reference_native_phrase(notes);
    if shift != [0.; 3] {
        let tom = q.kit.iter_mut().find(|piece| piece.id == "tomLow").unwrap();
        tom.position = add(tom.position, shift);
        crate::contact::apply(&mut q, &p);
    }
    for (hit, &hand) in q.hits.iter().zip(limbs) {
        q.hand_overrides.insert(hit.source_event_id.clone(), hand);
    }
    let m = Motion::initialize_grip(q, p.clone(), p.conservative_grip().is_some())
        .unwrap()
        .finish_planning(None)
        .unwrap();
    assert!(m.path_failures.is_empty(), "{:?}", m.path_failures);
    let replay = Motion::from_prepared_json(
        &m.prepared_json(),
        &m.plan.midi_hash,
        &serde_json::to_string(&p).unwrap(),
    )
    .unwrap();
    (m, replay)
}

#[test]
fn fast_transfers_keep_both_contacts_and_reduce_wrist_peak() {
    fn check(notes: [(u32, u8, u8); 2]) -> bool {
        let (mut m, replay) = planned(&notes, &[1, 1]);
        let a = m.plan.hits[0].time;
        let b = m.plan.hits[1].time;
        let count = m.pacing[1].len();
        assert_eq!(count, replay.pacing[1].len(), "{notes:?}");
        assert!(count <= 1, "{notes:?}");
        assert!(m.plan.hits.iter().all(|hit| hit.limb == Some(1)));
        let pose = |m: &Motion, t: f64| m.technique_sample(t).unwrap().1[1];
        for t in [b, (a + b) * 0.5, a, b + 0.01, a - 0.01, (a + b) * 0.5] {
            assert_eq!(m.evaluate_rig(t), replay.evaluate_rig(t));
        }
        m.pacing[1].clear();
        for t in [a - 0.01, a, b, b + 0.01] {
            assert_eq!(pose(&m, t).end, pose(&replay, t).end);
            assert_eq!(pose(&m, t).tip, pose(&replay, t).tip);
        }
        let step = (b - a) / 512.;
        let peak = |motion: &Motion| {
            let mut prev = pose(motion, a);
            let mut high = [0f64; 3];
            for i in 1..=512 {
                let t = a + i as f64 * step;
                let (p, hands) = motion.technique_sample(t).unwrap();
                let h = hands[1];
                if count == 0 {
                    let raw = pose(&m, t);
                    assert_eq!((h.middle, h.end, h.tip), (raw.middle, raw.end, raw.tip));
                }
                for (slot, (v, w)) in high.iter_mut().zip([
                    (h.middle, prev.middle),
                    (h.end, prev.end),
                    (h.tip, prev.tip),
                ]) {
                    *slot = slot.max(distance(v, w) / step);
                }
                let [upper, lower] = p.lengths[1];
                assert!((distance(p.roots[1], h.middle) - upper).abs() < 1e-7);
                assert!((distance(h.middle, h.end) - lower).abs() < 1e-7);
                assert!(distance(add(h.end, p.offset(1, h.rotation)), h.tip) < 1e-7);
                prev = h;
            }
            high
        };
        let before = peak(&m);
        let after = peak(&replay);
        if count == 0 {
            assert_eq!(before, after, "{notes:?}");
            return false;
        }
        assert!(after[0] <= before[0], "{notes:?}: {before:?} -> {after:?}");
        assert!(
            after[1] < before[1] * 0.95,
            "{notes:?}: {before:?} -> {after:?}"
        );
        assert!(
            after[2] <= before[2].min(super::super::MAX_TIP_SPEED),
            "{notes:?}: {before:?} -> {after:?}"
        );
        true
    }

    // The upstream arm path can differ between builds.
    // Check contacts and restore on every path, including blocked transfers.
    // Require an actual speed reduction in each direction.
    let outward = [76, 75].map(|gap| check([(180, 43, 88), (gap, 57, 113)]));
    let back = [180, 192].map(|start| check([(start, 57, 104), (76, 43, 93)]));
    assert!(outward.contains(&true), "no paced tom to crash transfer");
    assert!(back.contains(&true), "no paced crash to tom transfer");
}

#[test]
fn waiting_turn_leaves_the_striker_and_other_hits_alone() {
    let (mut m, replay) = planned(
        &[(180, 46, 87), (112, 38, 96), (112, 38, 104), (112, 46, 73)],
        &[1, 0, 0, 1],
    );
    assert_eq!(m.waiting_sticks.iter().map(Vec::len).sum::<usize>(), 1);
    let l = usize::from(m.waiting_sticks[0].is_empty());
    let move_at = m.waiting_sticks[l][0];
    let peak = move_at.peak;
    assert!(
        m.waiting_interval(1 - l, peak).is_none(),
        "a simultaneous hit has no free interval"
    );
    for t in [peak, peak + 0.03, peak - 0.04, peak] {
        assert_eq!(m.evaluate_rig(t), replay.evaluate_rig(t));
    }
    m.waiting_sticks[l].clear();
    let gap = |m: &Motion| m.recovery_sample(l, peak).unwrap().before[9];
    assert!(gap(&m) < -1e-6);
    assert!(gap(&replay) >= 0.0005);
    for hit in &m.plan.hits {
        let j = hit.limb.unwrap();
        let old = m.technique_sample(hit.time).unwrap().1[j];
        let new = replay.technique_sample(hit.time).unwrap().1[j];
        assert_eq!(old.end, new.end);
        assert_eq!(old.tip, new.tip);
        assert_eq!(old.rotation, new.rotation);
    }
}

#[test]
fn an_off_grid_grip_turn_keeps_the_bead_path_and_replays_on_either_side() {
    // One tick to either side of the 200 ms pose knot at 480 PPQ.
    // Include a following crash to exercise the incoming turn under load.
    for (notes, dir) in [
        (&[(191, 43, 96)][..], 1.),
        (&[(193, 43, 95), (101, 57, 111)][..], -1.),
    ] {
        let (mut m, replay) = planned(notes, &[1, 1][..notes.len()]);
        let hit = m.plan.hits[0].time;
        assert_eq!(m.impacts[1].len(), 1, "{notes:?}");
        m.impacts[1].clear();
        let hand = |m: &Motion, t| m.playback_arms(t).unwrap().hands[1].unwrap();
        let join = replay.impacts[1][0].edge;
        let probe = join - dir * 1e-6;
        let raw = hand(&m, probe);
        let turned = hand(&replay, probe);
        // Over a microsecond the moving join must match the old path
        // to within 1 cm/s. A flat stop at this boundary fails this.
        assert_eq!(hand(&m, join).end, hand(&replay, join).end);
        assert!(distance(raw.end, turned.end) < 1e-8);
        assert!(distance(raw.middle, turned.middle) < 1e-8);
        let contact = hand(&m, hit);
        let measure = |motion: &Motion| distance(contact.end, hand(motion, hit + dir / 960.).end);
        assert!(measure(&m) > 0.030);
        assert!(measure(&replay) < 0.008);
        for t in [hit + dir * 0.060, hit, hit - dir * 0.006] {
            assert_eq!(replay.evaluate_rig(t), m.evaluate_rig(t));
        }
        let mid = replay.evaluate_rig(hit + dir * 0.022);
        let mut last = [contact; 2];
        let mut peak = [[0_f64; 2]; 2];
        for i in 1..=336 {
            let t = hit + dir * i as f64 / 7680.;
            let before = m.recovery_sample(1, t).unwrap();
            let after = replay.recovery_sample(1, t).unwrap();
            assert!(before.allows(after.before, crate::posture::MARGIN));
            let old = before.hands[1];
            let h = after.hands[1];
            assert_eq!(h.tip, old.tip);
            assert_eq!(before.hands[0].end, after.hands[0].end);
            let p = &after.p;
            let [upper, lower] = p.lengths[1];
            assert!((distance(p.roots[1], h.middle) - upper).abs() < 1e-8);
            assert!((distance(h.middle, h.end) - lower).abs() < 1e-8);
            assert!(distance(add(h.end, p.offset(1, h.rotation)), h.tip) < 1e-8);
            for (j, pose) in [old, h].into_iter().enumerate() {
                peak[j][0] = peak[j][0].max(distance(last[j].middle, pose.middle));
                peak[j][1] = peak[j][1].max(distance(last[j].end, pose.end));
                last[j] = pose;
            }
        }
        assert!(peak[1][0] < peak[0][0]);
        assert!(peak[1][1] < 0.5 * peak[0][1]);
        assert_eq!(replay.evaluate_rig(hit + dir * 0.022), mid);
    }
}

#[test]
fn shifted_floor_toms_release_continuously_toward_the_open_hat() {
    fn check(notes: &[(u32, u8, u8)], index: usize, shift: Vec3) -> bool {
        let (mut source, replay) = planned_with_tom(notes, &[1; 3][..notes.len()], shift);
        let t = source.plan.hits[index].time;
        let first_step = t + 1. / 960.;
        assert_eq!(
            source.evaluate_rig(first_step),
            replay.evaluate_rig(first_step)
        );
        source.impacts[1].clear();
        for hit in &source.plan.hits {
            assert_eq!(hit.limb, Some(1));
            assert_eq!(source.evaluate_rig(hit.time), replay.evaluate_rig(hit.time));
        }

        let hand = |m: &Motion, at| m.playback_arms(at).unwrap().hands[1].unwrap();
        let contact = hand(&source, t);
        let raw = hand(&source, first_step);
        let fixed = hand(&replay, first_step);
        let before = distance(contact.end, raw.end);
        let after = distance(contact.end, fixed.end);
        let corrected = raw.end != fixed.end;
        if corrected {
            assert!(before > 8. / 960., "{notes:?} produced {before} m");
            assert!(before > 2. * distance(contact.tip, raw.tip));
            assert!(
                after <= 8. / 960. && after < 0.8 * before,
                "{notes:?}: {before} -> {after}"
            );
        }

        // Check the whole release and the return to the original route. A
        // smaller first step alone could simply postpone the discontinuity.
        let mut peak = [0_f64; 2];
        let mut last = [contact.end; 2];
        let mut previous = [[0.; 3]; 2];
        let mut acceleration_sq = [0.; 2];
        for i in 1..=336 {
            let at = t + i as f64 / 7680.;
            let raw = source.recovery_sample(1, at).unwrap();
            let fixed = replay.recovery_sample(1, at).unwrap();
            assert!(raw.allows(fixed.before, crate::posture::MARGIN));
            assert_eq!(raw.hands[1].tip, fixed.hands[1].tip);
            if !corrected {
                assert_eq!(raw.hands[1].end, fixed.hands[1].end);
            }
            for (j, h) in [raw.hands[1], fixed.hands[1]].into_iter().enumerate() {
                let step = sub(h.end, last[j]);
                peak[j] = peak[j].max(dot(step, step));
                if i > 1 {
                    // Equal steps in time give both curves the same scale factor.
                    let delta = sub(step, previous[j]);
                    acceleration_sq[j] += dot(delta, delta);
                }
                last[j] = h.end;
                previous[j] = step;
            }
        }
        assert_eq!(last[0], last[1]);
        if corrected {
            assert!(peak[1] < peak[0], "{notes:?}: {peak:?}");
            assert!(
                acceleration_sq[1] < acceleration_sq[0],
                "{notes:?}: {acceleration_sq:?}"
            );
        }
        corrected
    }

    // The planner can keep the original path if all candidates are blocked.
    // Exercise both kit shifts and require a smooth release below the
    // first-step limit on each layout, independent of the upstream path.
    let left = [112, 114].map(|gap| check(&[(196, 43, 91), (gap, 46, 113)], 0, [-0.02, 0., 0.]));
    let right = [97, 99].map(|gap| {
        check(
            &[(218, 46, 120), (145, 43, 105), (gap, 46, 120)],
            1,
            [0.04, 0., 0.03],
        )
    });
    assert!(
        left.contains(&true),
        "no smooth release with tom shifted left"
    );
    assert!(
        right.contains(&true),
        "no smooth release with tom shifted right"
    );
}

#[test]
fn only_a_solved_crossing_emits_a_shared_turn_and_restore_derives_it_again() {
    // Both phrases cross the centre line. The slightly longer one already
    // has a good path, so geometry alone must not trigger a shared turn.
    for (ticks, accepted) in [(122, true), (124, false)] {
        let (mut q, p) = reference_native_phrase(&[(180, 43, 90), (ticks, 46, 100)]);
        for hit in &mut q.hits {
            hit.limb = Some(1);
            q.hand_overrides.insert(hit.source_event_id.clone(), 1);
        }
        let m = Motion::initialize_grip(q, p.clone(), p.conservative_grip().is_some())
            .unwrap()
            .finish_planning(None)
            .unwrap();
        assert!(m.path_failures.is_empty());
        assert_eq!(m.plan.paced_crossings.len(), usize::from(accepted));
        let json = serde_json::to_string(&m.plan).unwrap();
        let source: crate::model::PerformancePlan = serde_json::from_str(&json).unwrap();
        assert!(source.paced_crossings.is_empty());
        let worker = m.prepared_json();
        assert!(!worker.contains("pacedCrossings"));
        let replay = Motion::from_prepared_json(
            &worker,
            &m.plan.midi_hash,
            &serde_json::to_string(&p).unwrap(),
        )
        .unwrap();
        assert_eq!(replay.plan.paced_crossings, m.plan.paced_crossings);
        if accepted {
            let cue = &m.plan.paced_crossings[0];
            assert_eq!((cue.from_hit_id, cue.to_hit_id), (0, 1));
            let a = &m.plan.hits[0];
            let b = &m.plan.hits[1];
            let rate = distance(a.target, b.target) / (b.time - a.time);
            assert!((cue.tip_speed_fraction * super::super::MAX_TIP_SPEED - rate).abs() < 1e-12);
            assert_eq!(m.pacing[1].len(), 1);
            for u in [1., 0.6, 0., 0.6] {
                let t = a.time + u * (b.time - a.time);
                assert_eq!(m.evaluate_rig(t), replay.evaluate_rig(t));
            }
        }
    }
}

#[test]
fn crossing_screen_requires_room_on_both_sides_and_the_playing_direction() {
    let (q, _) = reference_native_phrase(&[(192, 43, 83), (96, 46, 111)]);
    let [mut a, mut b]: [_; 2] = q.hits.try_into().unwrap();
    a.target[0] = 0.54;
    b.target[0] = -0.36;
    assert!(transfer_pace::rapid_crossing(1, &a, &b));
    assert!(!transfer_pace::rapid_crossing(0, &a, &b));
    a.target[0] = -0.54;
    b.target[0] = 0.36;
    assert!(transfer_pace::rapid_crossing(0, &a, &b));
    b.target[0] = 0.10;
    assert!(!transfer_pace::rapid_crossing(0, &a, &b));
    b.target[0] = 0.36;
    b.time = a.time + 0.145;
    assert!(!transfer_pace::rapid_crossing(0, &a, &b));
    b.time = a.time + 0.040;
    assert!(!transfer_pace::rapid_crossing(0, &a, &b));
}

#[test]
fn ordinary_contact_does_not_acquire_an_impact_turn() {
    let (m, _) = planned(&[(192, 43, 96)], &[1]);
    assert!(m.impacts.iter().all(Vec::is_empty));
}
