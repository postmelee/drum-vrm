use super::*;
use crate::motion::inspection_tests::two_strokes;

#[test]
fn snare_doubles_and_alternation_exclude_flams_and_special_zones() {
    let mut m = two_strokes();
    let mut a = m.plan.hits[0].clone();
    a.time = 0.;
    a.articulation = "center".into();
    let mut b = a.clone();
    m.limbs[1].clear();
    for (gap, allowed) in [(0.07, false), (0.075, false), (0.125, true), (0.166, true)] {
        b.time = gap;
        assert_eq!(HeadSwing::between(&a, &b).is_some(), allowed);
    }
    let arc = HeadSwing::between(&a, &b).unwrap();
    assert!(matches!(m.overlap(0, arc, &a), Overlap::Free));
    m.limbs[1].push(0);
    m.plan.hits[0] = a.clone();
    for (t, allowed) in [(0., false), (0.03, false), (0.083, true), (0.16, false)] {
        m.plan.hits[0].time = t;
        assert_eq!(
            matches!(m.overlap(0, arc, &a), Overlap::Interleaved(_)),
            allowed
        );
    }
    m.plan.hits[0].time = 0.083;
    m.plan.hits[0].articulation = "rimshot".into();
    assert!(matches!(m.overlap(0, arc, &a), Overlap::Blocked));
    m.plan.hits[0].articulation = "center".into();
    m.limbs[1].push(0);
    assert!(matches!(m.overlap(0, arc, &a), Overlap::Blocked));
    b.articulation = "sideStick".into();
    assert!(HeadSwing::between(&a, &b).is_none());
}

#[test]
fn ghost_pairs_stay_low_and_accents_raise_the_next_preparation() {
    let mut a = two_strokes().plan.hits.remove(0);
    a.articulation = "center".into();
    let mut b = a.clone();
    b.time = a.time + 0.16;
    let mut swing = |from, to| {
        a.velocity = from;
        b.velocity = to;
        HeadSwing::between(&a, &b)
    };
    assert!(swing(48, 48).is_none());
    let up = swing(40, 120).unwrap();
    let down = swing(120, 40).unwrap();
    assert!(down.skew < 0. && up.skew > 0.);
    assert!(down.lift < up.lift && up.lift < swing(120, 120).unwrap().lift);
}

#[test]
fn alternating_roll_lifts_both_sticks_without_moving_joints_or_impact() {
    let (plan, mut profile) = crate::phrase_tests::reference_native_phrase(&[(80, 38, 110); 10]);
    // Use the current full palm range. The historical fixture only
    // permits a roll to one side of the neutral grip.
    for frame in profile.hand_frames.as_mut().unwrap() {
        frame.palm_roll_range = Some([-PI / 2., PI / 2.]);
    }
    let request = serde_json::to_string(&profile).unwrap();
    let mut m = Motion::with_profile(plan, profile).unwrap();
    let restored =
        Motion::from_prepared_json(&m.prepared_json(), &m.plan.midi_hash, &request).unwrap();
    let swings = std::mem::take(&mut m.head_swings);
    for (limb, lane) in swings.iter().enumerate() {
        assert!(!lane.is_empty(), "missing arm {limb}");
        let mut peak = 0_f64;
        for swing in lane.iter().rev() {
            for i in (0..=20).rev() {
                let t = match i {
                    0 => swing.start,
                    20 => swing.end,
                    _ => swing.start + (swing.end - swing.start) * f64::from(i) / 20.,
                };
                let base = pose_hands(&m.evaluate_rig(t))[limb];
                let hand = pose_hands(&restored.evaluate_rig(t))[limb];
                assert_eq!(hand.middle, base.middle);
                assert_eq!(hand.end, base.end);
                if i == 0 || i == 20 {
                    assert_eq!(hand.tip, base.tip);
                    assert_eq!(hand.rotation, base.rotation);
                } else {
                    peak = peak.max(hand.tip[1] - base.tip[1]);
                }
            }
        }
        assert!(peak > 0.04, "arm {limb} peak {peak}");
    }
}

#[test]
fn terminal_rate_changes_independently_of_lift_without_a_second_apex() {
    let a = two_strokes().plan.hits.remove(0);
    let mut b = a.clone();
    b.time = a.time + 0.24;
    let mut arc = HeadSwing::between(&a, &b).unwrap();
    arc.lift = 0.16;
    for slope in [0., 0.75, 3., 4.5, 7., 12.] {
        let width = arc.end - arc.peak();
        arc.snap = [0., slope * arc.lift / width];
        assert_eq!(arc.angle(arc.start), 0.);
        assert_eq!(arc.angle(arc.end), 0.);
        assert!((arc.angle(arc.peak()) - arc.lift).abs() < 1e-10);
        let mut last = 0.;
        for n in 1..=100 {
            let next = arc.angle(arc.end - width * n as f64 / 100.);
            assert!(next >= last && next <= arc.lift + 1e-12);
            last = next;
        }
        let rate = arc.angle(arc.end - 1e-7) / 1e-7;
        assert!((rate - slope.min(7.) * arc.lift / width).abs() < 0.001);
    }
    // A smaller fallback is local to the requested end.
    arc.lift = 0.;
    assert_eq!(arc.angle(arc.peak()), 0.);
    assert_eq!(arc.angle(arc.start + 0.01), 0.);
    assert!(arc.angle(arc.end - 0.005) > 0.);
}

#[test]
fn separate_approach_and_release_leave_air_between_them_and_preserve_rim_exits() {
    let mut h = two_strokes().plan.hits.remove(0);
    h.time = 1.;
    for instrument in [Instrument::TomLow, Instrument::Snare] {
        h.instrument = instrument;
        let prep = HeadSwing::single(&h, 0.25, true).unwrap();
        let release = HeadSwing::single(&h, 0.25, false).unwrap();
        assert!(release.end - h.time < 0.125 && h.time - prep.start < 0.125);
        assert!(prep.angle(h.time) == 0. && release.angle(h.time) == 0.);
    }
    h.articulation = "rimshot".into();
    assert!(HeadSwing::single(&h, 0.6, false).is_none());
    assert!(HeadSwing::single(&h, 0.6, true).is_some());
    for art in ["sideStick", "buzzRoll"] {
        h.articulation = art.into();
        assert!(HeadSwing::single(&h, 0.6, true).is_none());
    }
    h.instrument = Instrument::Ride;
    h.articulation = "bow".into();
    assert!(HeadSwing::single(&h, 0.6, true).is_none());
}

// 500 ticks per quarter at the default tempo gives integer milliseconds.
// Exercise the measured rig's original left and right palm limits.
fn repeated(gap: u32, velocity: u8, first: usize, alternating: bool) -> Motion {
    let mut track = Vec::new();
    for i in 0..if alternating { 17 } else { 9 } {
        track.push((
            if i == 0 { 500 } else { gap - 10 },
            vec![0x99, 38, velocity],
        ));
        track.push((10, vec![0x89, 38, 0]));
    }
    track.push((500, vec![0xff, 0x2f, 0]));
    let bytes = crate::tests::smf(0, 500, vec![track]);
    let mut selection = Selection {
        tracks: vec![0],
        channel: Some(9),
        ..Selection::default()
    };
    let source = crate::build_plan(&bytes, &selection).unwrap();
    for (i, h) in source.hits.iter().enumerate() {
        selection.hand_overrides.insert(
            h.source_event_id.clone(),
            if alternating { (i + first) % 2 } else { first },
        );
    }
    let mut plan = crate::build_plan(&bytes, &selection).unwrap();
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
    let profile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    plan.kit = serde_json::from_value(fixture["kit"].clone()).unwrap();
    let snare = plan.kit.iter().find(|p| p.id == "snare").unwrap();
    for h in &mut plan.hits {
        h.target = snare.position;
    }
    let motion = Motion::with_profile(plan, profile).unwrap();
    for (i, h) in motion.plan.hits.iter().enumerate() {
        assert_eq!(
            h.limb,
            Some(if alternating { (i + first) % 2 } else { first })
        );
        assert_eq!(h.velocity, velocity);
        assert!((h.time - 0.5 - i as f64 * gap as f64 / 1000.).abs() < 1e-8);
    }
    motion
}

struct StrokeMetrics {
    rise: f64,
    angle: f64,
    attack: f64,
    release: f64,
}

fn measure(m: &Motion, limb: usize, i: usize) -> StrokeMetrics {
    let lane = &m.limbs[limb];
    let start = m.plan.hits[lane[i]].time;
    let end = m.plan.hits[lane[i + 1]].time;
    let sample = |t| pose_hands(&m.evaluate_rig(t))[limb];
    let first = sample(start).tip[1];
    let last = sample(end).tip[1];
    let mut rise = 0_f64;
    let (mut low, mut high) = (PI, -PI);
    for i in 0..=100 {
        let h = sample(start + (end - start) * i as f64 / 100.);
        rise = rise.max(h.tip[1] - first);
        let pitch = rotate(h.rotation, [0., 0., 1.])[1].clamp(-1., 1.).asin();
        high = high.max(pitch);
        low = low.min(pitch);
    }
    StrokeMetrics {
        rise,
        angle: (high - low).to_degrees(),
        attack: (sample(end - 0.005).tip[1] - last) / 0.005,
        release: (sample(start + 0.005).tip[1] - first) / 0.005,
    }
}

#[test]
fn ordinary_accents_keep_speed_into_impact_and_separate_from_taps() {
    let [ghost, medium, accent] = [35, 75, 110].map(|v| measure(&repeated(250, v, 0, false), 0, 3));
    assert!(
        ghost.rise < 0.075 && medium.rise > ghost.rise + 0.04 && accent.rise > medium.rise + 0.07
    );
    assert!(accent.angle > 30. && accent.angle > ghost.angle + 15.);
    assert!(accent.attack > 3. && accent.release > 1.5);
    assert!(medium.attack > ghost.attack && accent.attack > medium.attack);
}

#[test]
fn equal_accents_in_a_roll_keep_both_hands_moving_in_either_order() {
    for first in [0, 1] {
        let m = repeated(80, 110, first, true);
        for pair in 0..7 {
            let [a, b] = [0, 1].map(|l| measure(&m, l, pair));
            assert!((a.rise - b.rise).abs() < 0.025);
            for hit in [a, b] {
                assert!(hit.rise > 0.22 && hit.rise < 0.30);
                assert!(hit.attack > 2.5 && hit.release > 1.5);
            }
        }
    }
}

#[test]
fn an_airborne_descent_keeps_the_crossover_and_still_finishes_the_attack() {
    let h = two_strokes().plan.hits.remove(0);
    let mut prep = HeadSwing::single(&h, 0.33, true).unwrap();
    prep.snap = [0., 2.];
    let apex = prep.peak();
    let high = prep.angle(apex);
    assert!(high > 0.);
    prep.use_existing_height(0.15, 0.3);
    assert_eq!(prep.angle(apex), high);
    prep.use_existing_height(0.3, 0.3);
    assert!((prep.angle(apex) - high / 2.).abs() < 1e-12);
    prep.use_existing_height(0.5, 0.3);
    assert_eq!(prep.angle(apex), 0.);
    assert_eq!(prep.angle(prep.end - 0.09), 0.);
    assert!(prep.angle(prep.end - 0.005) > 0.);
    assert_eq!(prep.angle(prep.end), 0.);
}
