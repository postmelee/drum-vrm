//! Independent, synthetic examples. No uploaded material in the test suite.
use fret_engine::plan_frets;
use serde_json::{json, Value};

fn note(string: i32, fret: i32) -> Value {
    json!({"string":string, "fret":fret, "finger":-2, "dead":false,
        "tie":false,"legato":false,"slide":0,"hammer":false,"palm":false,
        "bend":[],"vibrato":false,"into":0})
}

fn frame(beat: f64, notes: Vec<Value>) -> Value {
    json!({"time":beat*0.5,"end":beat*0.5+0.125,"beat":beat,
        "pick":0,"notes":notes})
}

fn part(kind: &str, frames: Vec<Value>) -> Value {
    json!({"kind":kind,"strings":if kind=="bass"{4}else{6},"frames":frames})
}

fn solve(tab: &Value) -> Value {
    serde_json::from_str(&plan_frets(&tab.to_string()).unwrap()).unwrap()
}

fn fingers(f: &Value) -> Vec<i64> {
    f["notes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n["finger"].as_i64().unwrap())
        .collect()
}

fn picks(plan: &Value) -> Vec<i64> {
    plan["frames"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["pick"].as_i64().unwrap())
        .collect()
}

#[test]
fn preserves_order_techniques_bend_and_timing() {
    let mut source = note(4, 8);
    source["palm"] = json!(true);
    source["bend"] = json!([[0.0, 0.0], [0.5, 1.5], [1.0, 1.0]]);
    source["vibrato"] = json!(true);
    source["into"] = json!(-1);
    let input = part("guitar", vec![frame(0.25, vec![source, note(2, 0)])]);
    let mut result = solve(&input);
    assert_eq!(result, solve(&input));
    let f = &mut result["frames"][0];
    assert_eq!(fingers(f), vec![3, -1]);
    assert_eq!(f["position"], 6.0);
    f.as_object_mut().unwrap().remove("position");
    f["pick"] = json!(0);
    for n in f["notes"].as_array_mut().unwrap() {
        n["finger"] = json!(-2);
    }
    assert_eq!(f, &input["frames"][0]);
}

#[test]
fn index_barre_can_cross_higher_notes_but_not_an_open_string() {
    let notes = vec![
        note(6, 3),
        note(3, 5),
        note(5, 3),
        note(4, 4),
        note(2, 5),
        note(1, 3),
    ];
    let plan = solve(&part("guitar", vec![frame(0.0, notes)]));
    assert_eq!(fingers(&plan["frames"][0]), vec![1, 4, 1, 2, 3, 1]);
    let notes = vec![note(1, 3), note(2, 0), note(3, 3)];
    let plan = solve(&part("guitar", vec![frame(0.0, notes)]));
    let f = fingers(&plan["frames"][0]);
    assert_ne!(f[0], f[2]);
}

#[test]
fn shared_slide_grip_and_tied_note_have_no_new_pick() {
    let mut a = frame(0.0, vec![note(2, 3), note(3, 5)]);
    for n in a["notes"].as_array_mut().unwrap() {
        n["slide"] = json!(2);
    }
    let mut b = frame(0.5, vec![note(2, 8), note(3, 10)]);
    for n in b["notes"].as_array_mut().unwrap() {
        n["legato"] = json!(true);
    }
    let mut c = frame(1.0, vec![note(2, 8), note(3, 10)]);
    for n in c["notes"].as_array_mut().unwrap() {
        n["tie"] = json!(true);
    }
    let plan = solve(&part("guitar", vec![a, b, c]));
    for row in plan["frames"].as_array().unwrap() {
        assert_eq!(fingers(row), vec![1, 3]);
    }
    assert_eq!(picks(&plan), [1, 0, 0]);
    assert_eq!(plan["warnings"], json!([]));
}

#[test]
fn hammer_pull_and_mixed_chord() {
    let mut a = frame(0.0, vec![note(1, 5)]);
    a["notes"][0]["hammer"] = json!(true);
    let mut b = frame(0.5, vec![note(1, 7)]);
    b["notes"][0]["legato"] = json!(true);
    b["notes"][0]["hammer"] = json!(true);
    let mut c = frame(1.0, vec![note(1, 5), note(2, 7)]);
    c["notes"][0]["legato"] = json!(true);
    let plan = solve(&part("guitar", vec![a, b, c]));
    let f = &plan["frames"];
    assert!(fingers(&f[0])[0] < fingers(&f[1])[0]);
    assert!(fingers(&f[2])[0] < fingers(&f[1])[0]);
    assert_eq!(picks(&plan), [1, 0, 1]);
}

#[test]
fn low_bass_prefers_short_span_and_open_prepares_next_position() {
    let mut muted = frame(1.5, vec![note(1, 0)]);
    muted["notes"][0]["dead"] = json!(true);
    let plan = solve(&part(
        "bass",
        vec![
            frame(0.0, vec![note(1, 2)]),
            frame(0.5, vec![note(1, 4)]),
            frame(1.0, vec![note(1, 0)]),
            muted,
            frame(2.0, vec![note(1, 12)]),
        ],
    ));
    let f = &plan["frames"];
    assert_eq!(fingers(&f[0]), [1]);
    assert_eq!(fingers(&f[1]), [4]);
    assert_eq!(fingers(&f[2]), [-1]);
    assert_eq!(fingers(&f[3]), [1]);
    assert_eq!(f[2]["position"], f[4]["position"]);
}

#[test]
fn explicit_fingers_picks_and_conflicts_are_visible() {
    let mut a = frame(0.0, vec![note(1, 5), note(2, 7)]);
    a["notes"][0]["finger"] = json!(0);
    a["notes"][1]["finger"] = json!(4);
    a["pick"] = json!(-1);
    let mut b = frame(1.0, vec![note(2, 7)]);
    b["notes"][0]["finger"] = json!(2);
    b["notes"][0]["tie"] = json!(true);
    let plan = solve(&part("guitar", vec![a, b]));
    assert_eq!(fingers(&plan["frames"][0]), [0, 4]);
    assert_eq!(fingers(&plan["frames"][1]), [2]);
    assert_eq!(picks(&plan), [-1, 0]);
    assert_eq!(plan["warnings"].as_array().unwrap().len(), 1);
}

#[test]
fn metric_phase_across_skips_tuplets_and_sixteenths() {
    let frames = [
        0.,
        0.5,
        1.5,
        2.,
        2.25,
        2.5,
        2.75,
        3.,
        3. + 1. / 3.,
        3. + 2. / 3.,
        4.,
    ]
    .into_iter()
    .map(|beat| frame(beat, vec![note(2, 0)]))
    .collect();
    let plan = solve(&part("guitar", frames));
    assert_eq!(picks(&plan), [1, -1, -1, 1, -1, 1, -1, 1, -1, 1, 1]);
}

#[test]
fn overlapping_voices_reserve_the_held_finger() {
    let mut a = frame(0.0, vec![note(2, 5)]);
    a["end"] = json!(1.0);
    let plan = solve(&part("guitar", vec![a, frame(0.5, vec![note(3, 7)])]));
    let f = &plan["frames"];
    assert_eq!(fingers(&f[0]), [1]);
    assert_eq!(fingers(&f[1]), [3]);
    assert_eq!(plan["warnings"], json!([]));
}

#[test]
fn rejects_invalid_contacts_and_impossible_grips() {
    let bad = [
        vec![note(1, 2), note(1, 3)],
        vec![note(0, 2)],
        vec![note(7, 2)],
        vec![note(1, 37)],
        (1..=5).map(|s| note(s, s + 1)).collect(),
    ];
    for notes in bad {
        let input = part("guitar", vec![frame(0.0, notes)]);
        assert!(plan_frets(&input.to_string()).is_err());
    }
    let mut a = frame(0.0, vec![note(2, 1)]);
    a["end"] = json!(0);
    assert!(plan_frets(&part("guitar", vec![a]).to_string()).is_err());
    let a = frame(0.0, vec![note(2, 1)]);
    assert!(plan_frets(&part("guitar", vec![a.clone(), a]).to_string()).is_err());
    let far = solve(&part(
        "guitar",
        vec![frame(0.0, vec![note(1, 1), note(2, 30)])],
    ));
    assert!(!far["warnings"].as_array().unwrap().is_empty());
}

#[test]
fn capo_shortens_reach_and_keeps_authored_frets() {
    let mut input = part("bass", vec![frame(0.0, vec![note(1, 1), note(2, 5)])]);
    assert!(!solve(&input)["warnings"].as_array().unwrap().is_empty());
    input["capo"] = json!(12);
    let plan = solve(&input);
    assert_eq!(plan["warnings"], json!([]));
    let notes = &plan["frames"][0]["notes"];
    assert_eq!(notes[0]["fret"], 1);
    assert_eq!(notes[1]["fret"], 5);
    input["capo"] = json!(32);
    assert!(plan_frets(&input.to_string()).is_err());
}

#[test]
fn assignment_has_no_dependency_on_string_enumeration_order() {
    for low in 1..=12 {
        let notes = vec![note(2, low), note(3, low + 2), note(4, low + 2)];
        let forward = part("guitar", vec![frame(0.0, notes.clone())]);
        let reverse = part(
            "guitar",
            vec![frame(0.0, notes.into_iter().rev().collect())],
        );
        let a = solve(&forward);
        let b = solve(&reverse);
        let expected = fingers(&a["frames"][0]);
        assert_eq!(expected, vec![1, 3, 4]);
        let mut actual = fingers(&b["frames"][0]);
        actual.reverse();
        assert_eq!(actual, expected);
        assert_eq!(a["frames"][0]["position"], b["frames"][0]["position"]);
    }
}
