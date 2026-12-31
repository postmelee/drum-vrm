use super::*;
use crate::phrase_tests::reference_native_phrase;

fn planned(notes: &[(u32, u8, u8)], limbs: &[usize]) -> (Motion, Motion) {
    let (mut q, p) = reference_native_phrase(notes);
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
    for notes in [
        [(180, 43, 88), (76, 57, 113)],
        [(180, 57, 104), (76, 43, 93)],
    ] {
        let (mut m, replay) = planned(&notes, &[1, 1]);
        let a = m.plan.hits[0].time;
        let b = m.plan.hits[1].time;
        assert_eq!(m.pacing[1].len(), 1);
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
        assert!(after[0] <= before[0]);
        assert!(after[1] < before[1] * 0.95);
        assert!(after[2] <= before[2].min(super::super::MAX_TIP_SPEED));
    }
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
