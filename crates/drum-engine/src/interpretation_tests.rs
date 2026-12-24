//! Independently authored MIDI cases, not excerpts from an uploaded song.
use crate::interpretation::{self, InterpretationKind, MappingProfile, SourceMessage};
use crate::model::{Instrument, Selection};
use crate::{build_plan, load_motion};

fn file(events: &[&[u8]]) -> Vec<u8> {
    let mut track = events.concat();
    track.extend([0, 0xff, 0x2f, 0]);
    let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
    bytes.extend((track.len() as u32).to_be_bytes());
    bytes.extend(track);
    bytes
}
fn selection(profile: MappingProfile, count_in: bool) -> Selection {
    Selection {
        tracks: vec![0],
        channel: None,
        mapping_profile: profile,
        count_in_note75: count_in,
        ..Selection::default()
    }
}

#[test]
fn songsterr_downloader_maps_only_verified_drum_articulations() {
    use Instrument::*;
    let profile = MappingProfile::SongsterrDownloader;
    let expected = [
        (0, Snare, "snare", "center"),
        (85, Snare, "snare", "center"),
        (1, Snare, "snare", "sideStick"),
        (2, Snare, "snare", "rimshot"),
        (3, Hihat, "hihat", "closed"),
        (4, OpenHat, "openHat", "halfOpen"),
        (5, OpenHat, "openHat", "open"),
        (6, PedalHat, "pedalHat", "footClose"),
        (7, Kick, "kick", "center"),
        (8, Kick, "kick", "center"),
        (9, TomHigh, "tomHigh", "center"),
        (10, TomHigh, "tomHigh", "center"),
        (11, TomMid, "tomMid", "center"),
        (12, TomMid, "tomMid", "center"),
        (13, TomLow, "tomLow", "center"),
        (87, TomLow, "tomLow", "center"),
        (14, Ride, "ride", "edge"),
        (15, Ride, "ride", "outer"),
        (16, Ride, "ride", "bell"),
        (17, Ride, "ride", "rideChoke"),
        (18, Crash, "crash", "splash"),
        (19, Crash, "crash", "splashChoke"),
        (20, Crash, "crash", "china"),
        (21, Crash, "crash", "chinaChoke"),
        (22, Crash, "crash", "crash"),
        (23, Crash, "crash", "crashChoke"),
        (24, Crash, "crashRight", "crash"),
        (25, Crash, "crashRight", "crashChoke"),
    ];
    for note in 0..128 {
        let actual = interpretation::mapped_note(profile, note);
        if let Some((_, instrument, piece, articulation)) = expected.iter().find(|x| x.0 == note) {
            let actual = actual.unwrap();
            assert_eq!(actual.instrument, *instrument);
            assert_eq!(actual.piece_id, *piece);
            assert_eq!(actual.articulation, *articulation);
        } else {
            assert!(actual.is_none(), "unexpected mapping for {note}");
        }
    }
    assert!(interpretation::mapped_note(MappingProfile::Gm, 0).is_none());
    assert!(interpretation::mapped_note(MappingProfile::LogicDkdGm, 8).is_none());
    assert_eq!(
        interpretation::mapped_note(MappingProfile::Gm, 38)
            .unwrap()
            .instrument,
        Snare
    );
}

#[test]
fn automatic_mapping_compares_all_profiles_and_distinguishes_semantic_ties() {
    let analyze = |keys: &[u8]| {
        let mut counts = [0usize; 128];
        for &key in keys {
            counts[key as usize] += 1;
        }
        interpretation::analyze_mapping(&counts)
    };
    let plain = analyze(&[36, 38, 42, 36]);
    assert_eq!(plain.selected, Some(MappingProfile::Gm));
    assert!(!plain.ambiguous); // GM and Logic give the same meanings here.
    assert_eq!(plain.total_notes, 4);
    assert_eq!(
        plain
            .candidates
            .iter()
            .map(|c| c.mapped)
            .collect::<Vec<_>>(),
        vec![4, 4, 0]
    );
    for key in [40, 52] {
        let tied = analyze(&[36, key]);
        assert_eq!(tied.selected, Some(MappingProfile::Gm));
        assert!(tied.ambiguous); // Same hit count, different articulation/role.
    }
    let logic = analyze(&[32, 34, 36, 38]);
    assert_eq!(logic.selected, Some(MappingProfile::LogicDkdGm));
    assert!(!logic.ambiguous);
    let compatibility = analyze(&[0, 3, 5, 8, 12, 22, 87, 4]);
    assert_eq!(
        compatibility.selected,
        Some(MappingProfile::SongsterrDownloader)
    );
    assert_eq!(compatibility.candidates[2].unmapped, 0);
    assert!(!compatibility.ambiguous);
    assert!(analyze(&[0, 38]).ambiguous); // Disjoint supported subsets also disagree.
    for keys in [&[][..], &[127, 127][..]] {
        let empty = analyze(keys);
        assert_eq!(empty.selected, None);
        assert!(!empty.ambiguous);
        assert!(empty.candidates.iter().all(|c| c.mapped == 0));
    }
}

#[test]
fn automatic_mapping_uses_only_suggested_tracks_and_channel_positive_notes() {
    // Melodic notes outnumber drums, but must not bias channel-10 interpretation.
    let bytes = file(&[
        &[0, 0x90, 38, 80],
        &[0, 0x90, 38, 80],
        &[0, 0x90, 52, 80],
        &[0, 0x99, 0, 90],
        &[120, 0x99, 8, 0],
        &[0, 0x89, 8, 80],
    ]);
    let info = crate::inspect(&bytes).unwrap();
    assert_eq!(info.suggested_channel, Some(9));
    assert_eq!(info.mapping_analysis.total_notes, 1);
    assert_eq!(
        info.mapping_analysis.selected,
        Some(MappingProfile::SongsterrDownloader)
    );
    let nonstandard_channel = file(&[&[0, 0x92, 0, 90], &[120, 0x92, 8, 100]]);
    let info = crate::inspect(&nonstandard_channel).unwrap();
    assert_eq!(info.suggested_tracks, vec![0]);
    assert_eq!(info.suggested_channel, None);
    assert_eq!(info.mapping_analysis.total_notes, 2);
    assert_eq!(
        info.mapping_analysis.selected,
        Some(MappingProfile::SongsterrDownloader)
    );
    // Inspection/recommendation does not change the default explicit planning API.
    assert!(build_plan(&nonstandard_channel, &selection(MappingProfile::Gm, false)).is_err());
}

#[test]
fn songsterr_downloader_preserves_evidence_and_reports_unsupported_notes() {
    let bytes = file(&[
        &[0, 0x99, 0, 93],
        &[120, 0x89, 0, 64],
        &[0, 0x99, 8, 0],
        &[120, 0xff, 0x51, 3, 0x0b, 0x71, 0xb0],
        &[120, 0x99, 8, 101],
        &[120, 0x99, 87, 82],
        &[120, 0x99, 4, 90],
        &[120, 0x99, 23, 90],
        &[120, 0x99, 38, 90],
        &[0, 0xb9, 4, 12],
    ]);
    let gm = build_plan(&bytes, &selection(MappingProfile::Gm, false)).unwrap();
    let plan = build_plan(
        &bytes,
        &selection(MappingProfile::SongsterrDownloader, false),
    )
    .unwrap();
    assert_eq!(
        serde_json::to_value(&plan.source_events).unwrap(),
        serde_json::to_value(&gm.source_events).unwrap()
    );
    assert_eq!(plan.midi_hash, gm.midi_hash);
    assert_eq!(plan.duration, gm.duration);
    assert_eq!(
        plan.hits
            .iter()
            .map(|h| (h.note, h.velocity, h.time_us))
            .collect::<Vec<_>>(),
        vec![
            (0, 93, 0),
            (8, 101, 437500),
            (87, 82, 625000),
            (4, 90, 812500),
            (23, 90, 1000000)
        ]
    );
    assert_eq!(plan.hits[2].source_event_id, "0:5");
    assert_eq!(plan.mapping_version, "3");
    assert_eq!(gm.mapping_version, "1");
    assert_eq!(
        crate::hihat_motion::evaluate(&plan.hihat_motion, 0.8125),
        0.5
    );
    assert_eq!(plan.hits[4].articulation, "crashChoke");
    assert_eq!(
        plan.interpretations
            .iter()
            .filter(|i| i.kind == InterpretationKind::Unmapped)
            .count(),
        1
    );
    assert_eq!(
        plan.diagnostics
            .iter()
            .filter(|d| d.code == "UNMAPPED_NOTE")
            .count(),
        1
    );
    let json = serde_json::to_string(&plan).unwrap();
    assert!(json.contains("\"mappingProfile\":\"songsterrDownloader\""));
    let loaded = load_motion(&json, None).unwrap();
    assert_eq!(loaded.plan.interpretations, plan.interpretations);
    let mut tampered = plan.clone();
    tampered.mapping_profile = MappingProfile::Gm;
    assert!(interpretation::validate_interpretation(&tampered).is_err());
}

#[test]
fn source_messages_survive_mapping_without_becoming_strikes() {
    let bytes = file(&[
        &[0, 0x90, 38, 100],
        &[1, 0x80, 38, 64],
        &[1, 0x90, 38, 0],
        &[1, 0xb0, 4, 85],
        &[1, 0xb0, 1, 12],
        &[1, 0xc0, 8],
        &[1, 0xe0, 0, 64],
        &[1, 0xa0, 38, 31],
        &[1, 0xd0, 20],
        &[1, 0x90, 99, 111],
    ]);
    let plan = build_plan(&bytes, &selection(MappingProfile::Gm, false)).unwrap();
    assert_eq!(plan.schema_version, 2);
    assert_eq!(plan.hits.len(), 1);
    assert_eq!(plan.source_events.len(), 10);
    assert_eq!(plan.interpretations.len(), 10);
    assert_eq!(
        plan.source_events[1].message,
        SourceMessage::NoteOff {
            key: 38,
            velocity: 64
        }
    );
    assert_eq!(
        plan.source_events[2].message,
        SourceMessage::NoteOn {
            key: 38,
            velocity: 0
        }
    );
    assert_eq!(
        plan.source_events[3].message,
        SourceMessage::Controller {
            controller: 4,
            value: 85
        }
    );
    assert_eq!(
        plan.source_events[6].message,
        SourceMessage::PitchBend { value: 8192 }
    );
    assert_eq!(plan.source_events[9].id, "0:9");
    assert_eq!(plan.source_events[9].tick, 9);
    assert_eq!(plan.source_events[9].time_us, 9375);
    assert_eq!(plan.interpretations[9].kind, InterpretationKind::Unmapped);
    assert!(plan.diagnostics.iter().any(|d| d.code == "UNMAPPED_NOTE"));
    interpretation::validate_interpretation(&plan).unwrap();
    let json = serde_json::to_string(&plan).unwrap();
    let loaded = load_motion(&json, None).unwrap();
    assert_eq!(
        loaded.plan.source_events[3].message,
        plan.source_events[3].message
    );
    assert_eq!(loaded.plan.interpretations, plan.interpretations);
}

#[test]
fn logic_mapping_and_explicit_count_in_are_separate_from_gm() {
    let bytes = file(&[
        &[0, 0x90, 75, 100],
        &[120, 0x90, 32, 90],
        &[120, 0x90, 40, 70],
        &[120, 0x90, 52, 80],
    ]);
    let gm = build_plan(&bytes, &selection(MappingProfile::Gm, false)).unwrap();
    assert_eq!(gm.hits.len(), 2);
    assert_eq!(gm.hits[0].articulation, "electric");
    assert_eq!(gm.hits[1].instrument, Instrument::Crash);
    let logic = build_plan(&bytes, &selection(MappingProfile::LogicDkdGm, false)).unwrap();
    assert_eq!(logic.hits.len(), 3);
    assert_eq!(logic.hits[0].articulation, "rimshotEdge");
    assert_eq!(logic.hits[1].articulation, "rimshot");
    assert_eq!(logic.hits[2].instrument, Instrument::Ride);
    assert_eq!(logic.interpretations[0].kind, InterpretationKind::Unmapped);
    let cue = build_plan(&bytes, &selection(MappingProfile::LogicDkdGm, true)).unwrap();
    assert_eq!(cue.interpretations[0].kind, InterpretationKind::CountIn);
    assert_eq!(cue.source_events[0].id, "0:0");
    assert_eq!(cue.hits.len(), logic.hits.len());
    assert!(cue.diagnostics.iter().all(|d| d.code != "UNMAPPED_NOTE"));
    let gm_intent = build_plan(&bytes, &selection(MappingProfile::Gm, true)).unwrap();
    assert!(gm_intent
        .interpretations
        .iter()
        .any(|i| i.kind == InterpretationKind::CountIn));
    assert!(serde_json::from_str::<Selection>(
        r#"{"tracks":[0],"channel":null,"mappingProfile":"logicDkdModWheel"}"#
    )
    .is_err());
}

#[test]
fn two_crashes_have_distinct_instances_and_unchanged_source_times() {
    let bytes = file(&[
        &[0, 0x90, 49, 120],
        &[0, 0x90, 57, 90],
        &[120, 0x90, 36, 80],
    ]);
    for profile in [MappingProfile::Gm, MappingProfile::LogicDkdGm] {
        let plan = build_plan(&bytes, &selection(profile, false)).unwrap();
        assert_eq!(plan.hits[0].instrument, Instrument::Crash);
        assert_eq!(plan.hits[1].instrument, Instrument::Crash);
        assert_eq!(plan.hits[0].piece_id, "crash");
        assert_eq!(plan.hits[1].piece_id, "crashRight");
        assert_ne!(plan.hits[0].target, plan.hits[1].target);
        assert_eq!(plan.hits[0].time_us, plan.hits[1].time_us);
        assert_eq!(plan.hits[0].source_event_id, "0:0");
        assert_eq!(plan.hits[1].source_event_id, "0:1");
        interpretation::validate_interpretation(&plan).unwrap();
    }
}

#[test]
fn source_and_interpretation_tampering_is_rejected() {
    let bytes = file(&[
        &[0, 0x90, 32, 90],
        &[120, 0xb0, 4, 10],
        &[120, 0x90, 75, 110],
    ]);
    let original = build_plan(&bytes, &selection(MappingProfile::LogicDkdGm, true)).unwrap();
    for case in 0..11 {
        let mut plan = original.clone();
        match case {
            0 => plan.hits[0].piece_id = "crash".into(),
            1 => plan.hits[0].velocity = 89,
            2 => plan.source_events[0].tick += 1,
            3 => plan.interpretations[2].kind = InterpretationKind::Unmapped,
            4 => plan.mapping_profile = MappingProfile::Gm,
            5 => {
                plan.source_events[1].message = SourceMessage::Controller {
                    controller: 128,
                    value: 10,
                }
            }
            6 => plan.source_events[1].id = plan.source_events[0].id.clone(),
            7 => plan.interpretations[0].hit_id = Some(99),
            8 => plan.duration += 0.1,
            9 => plan.end_tick = plan.end_tick.map(|tick| tick + 1),
            _ => plan.source_events[1].time_us += 1,
        }
        assert!(
            interpretation::validate_interpretation(&plan).is_err(),
            "case {case}"
        );
        assert!(
            load_motion(&serde_json::to_string(&plan).unwrap(), None).is_err(),
            "load case {case}"
        );
    }
}

#[test]
fn legacy_plan_migration_does_not_invent_discarded_source() {
    let bytes = file(&[&[0, 0x90, 57, 90], &[120, 0x90, 38, 60]]);
    let plan = build_plan(&bytes, &selection(MappingProfile::Gm, false)).unwrap();
    let mut value = serde_json::to_value(plan).unwrap();
    value["schemaVersion"] = 1.into();
    for field in [
        "mappingProfile",
        "mappingVersion",
        "countInNote75",
        "sourceEvents",
        "interpretations",
    ] {
        value.as_object_mut().unwrap().remove(field);
    }
    let kit = value["kit"].as_array_mut().unwrap();
    kit.retain(|piece| piece["id"] != "crashRight");
    for piece in kit {
        piece.as_object_mut().unwrap().remove("instrument");
    }
    let left_target = value["kit"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == "crash")
        .unwrap()["position"]
        .clone();
    value["hits"][0]["target"] = left_target;
    value["hits"][0]["limb"] = 0.into();
    for hit in value["hits"].as_array_mut().unwrap() {
        for field in ["pieceId", "articulation", "sourceEventId"] {
            hit.as_object_mut().unwrap().remove(field);
        }
    }
    let motion = load_motion(&value.to_string(), None).unwrap();
    assert_eq!(motion.plan.schema_version, 1);
    assert!(motion.plan.source_events.is_empty());
    assert!(motion.plan.interpretations.is_empty());
    assert_eq!(motion.plan.hits[0].piece_id, "crash");
    assert_eq!(motion.plan.hits[0].articulation, "legacy");
}

#[test]
fn source_selection_keeps_track_event_identity_across_channel_filtering() {
    let bytes = file(&[
        &[0, 0x91, 38, 100],
        &[120, 0xb1, 4, 60],
        &[0, 0x90, 38, 110],
    ]);
    let mut selected = selection(MappingProfile::Gm, false);
    selected.channel = Some(0);
    let plan = build_plan(&bytes, &selected).unwrap();
    assert_eq!(plan.source_events.len(), 1);
    assert_eq!(plan.source_events[0].id, "0:2");
    assert_eq!(plan.hits[0].source_event_id, "0:2");
    assert_eq!(plan.hits[0].time_us, 125_000);
}

#[test]
fn explicit_omission_preserves_source_and_only_changes_arranged_events() {
    let bytes = file(&[
        &[0, 0x90, 32, 100],
        &[0, 0x90, 49, 110],
        &[0, 0x90, 57, 105],
        &[0, 0x90, 36, 90],
        &[120, 0x80, 32, 64],
    ]);
    let original = build_plan(&bytes, &selection(MappingProfile::LogicDkdGm, false)).unwrap();
    let mut selected = selection(MappingProfile::LogicDkdGm, false);
    selected.omitted_source_event_ids = vec!["0:0".into()];
    let arranged = build_plan(&bytes, &selected).unwrap();
    assert_eq!(
        serde_json::to_value(&arranged.source_events).unwrap(),
        serde_json::to_value(&original.source_events).unwrap()
    );
    assert_eq!(arranged.duration, original.duration);
    assert_eq!(arranged.midi_hash, original.midi_hash);
    assert_eq!(arranged.hits.len(), 3);
    assert_eq!(
        arranged.interpretations[0].kind,
        InterpretationKind::Omitted
    );
    assert_eq!(
        arranged.interpretations[0].piece_id.as_deref(),
        Some("snare")
    );
    assert_eq!(
        arranged.interpretations[0].articulation.as_deref(),
        Some("rimshotEdge")
    );
    assert_eq!(arranged.interpretations[0].hit_id, None);
    assert_eq!(
        arranged.interpretations[4].kind,
        InterpretationKind::Preserved
    );
    for hit in &arranged.hits {
        let original_hit = original
            .hits
            .iter()
            .find(|old| old.source_event_id == hit.source_event_id)
            .unwrap();
        assert_eq!(hit.time_us, original_hit.time_us);
        assert_eq!(hit.velocity, original_hit.velocity);
        assert_eq!(hit.note, original_hit.note);
    }
    let loaded = load_motion(&serde_json::to_string(&arranged).unwrap(), None).unwrap();
    assert_eq!(
        loaded.plan.omitted_source_event_ids,
        selected.omitted_source_event_ids
    );
    assert_eq!(loaded.plan.interpretations, arranged.interpretations);
    // Removing the explicit instruction cannot silently preserve its derived omission.
    let mut forged = arranged.clone();
    forged.omitted_source_event_ids.clear();
    assert!(load_motion(&serde_json::to_string(&forged).unwrap(), None).is_err());
    let mut forged = original;
    forged.omitted_source_event_ids = selected.omitted_source_event_ids;
    assert!(load_motion(&serde_json::to_string(&forged).unwrap(), None).is_err());
}

#[test]
fn arrangement_rejects_unknown_nonpositive_conflicting_and_foot_directives() {
    let bytes = file(&[
        &[0, 0x90, 38, 100],
        &[24, 0x80, 38, 64],
        &[24, 0x90, 38, 0],
        &[24, 0xb0, 4, 60],
        &[24, 0x90, 36, 90],
        &[24, 0x90, 75, 100],
        &[24, 0x90, 99, 100],
    ]);
    for ids in [
        vec!["0:99"],
        vec!["0:1"],
        vec!["0:2"],
        vec!["0:3"],
        vec!["0:0", "0:0"],
    ] {
        let mut selected = selection(MappingProfile::Gm, true);
        selected.omitted_source_event_ids = ids.iter().map(|id| id.to_string()).collect();
        assert!(build_plan(&bytes, &selected).is_err(), "omitted {ids:?}");
    }
    for (id, hand) in [
        ("0:0", 2),
        ("0:1", 0),
        ("0:2", 1),
        ("0:3", 1),
        ("0:4", 0),
        ("0:5", 0),
        ("0:6", 0),
        ("0:99", 1),
    ] {
        let mut selected = selection(MappingProfile::Gm, true);
        selected.hand_overrides.insert(id.into(), hand);
        assert!(build_plan(&bytes, &selected).is_err(), "hand {id} {hand}");
    }
    let mut selected = selection(MappingProfile::Gm, false);
    selected.omitted_source_event_ids.push("0:0".into());
    selected.hand_overrides.insert("0:0".into(), 0);
    assert!(build_plan(&bytes, &selected).is_err());
    selected.hand_overrides.clear();
    selected.channel = Some(1);
    assert!(build_plan(&bytes, &selected).is_err());
}

#[test]
fn omission_recomputes_hihat_pairs_and_preparation_from_remaining_events() {
    let bytes = file(&[
        &[0, 0x90, 36, 90],
        &[48, 0x90, 44, 70],
        &[48, 0x90, 46, 85],
        &[24, 0x90, 44, 65],
        &[120, 0x90, 38, 90],
    ]);
    let mut selected = selection(MappingProfile::Gm, false);
    selected.hihat_policy = crate::hihat::HihatPolicy::ShortOpenClose;
    let original = build_plan(&bytes, &selected).unwrap();
    assert_eq!(original.controls.len(), 1);
    assert_eq!(original.controls[0].release_start_time_us, 50_000);
    for omitted in ["0:2", "0:3"] {
        selected.omitted_source_event_ids = vec![omitted.into()];
        let arranged = build_plan(&bytes, &selected).unwrap();
        assert!(arranged.controls.is_empty());
        assert!(arranged
            .interpretations
            .iter()
            .all(|i| i.kind != InterpretationKind::Control));
        assert!(arranged
            .interpretations
            .iter()
            .any(|i| i.source_event_id == omitted && i.kind == InterpretationKind::Omitted));
        interpretation::validate_interpretation(&arranged).unwrap();
        let mut forged = arranged;
        forged.controls = original.controls.clone();
        assert!(load_motion(&serde_json::to_string(&forged).unwrap(), None).is_err());
    }
    selected.omitted_source_event_ids = vec!["0:1".into()];
    let arranged = build_plan(&bytes, &selected).unwrap();
    assert_eq!(arranged.controls.len(), 1);
    assert_eq!(arranged.controls[0].release_start_time_us, 0);
    assert_eq!(arranged.controls[0].open_source_event_id, "0:2");
    assert_eq!(arranged.controls[0].source_event_id, "0:3");
    interpretation::validate_interpretation(&arranged).unwrap();
}

#[test]
fn all_strikes_can_be_explicitly_omitted_and_old_plans_default_to_no_edits() {
    let bytes = file(&[&[0, 0x90, 38, 100], &[120, 0x80, 38, 0]]);
    let mut selected = selection(MappingProfile::Gm, false);
    selected.omitted_source_event_ids.push("0:0".into());
    let arranged = build_plan(&bytes, &selected).unwrap();
    assert!(arranged.hits.is_empty());
    assert_eq!(arranged.source_events.len(), 2);
    load_motion(&serde_json::to_string(&arranged).unwrap(), None).unwrap();

    let original = build_plan(&bytes, &selection(MappingProfile::Gm, false)).unwrap();
    let mut old_json = serde_json::to_value(&original).unwrap();
    old_json
        .as_object_mut()
        .unwrap()
        .remove("omittedSourceEventIds");
    old_json.as_object_mut().unwrap().remove("handOverrides");
    let loaded = load_motion(&old_json.to_string(), None).unwrap();
    assert!(loaded.plan.omitted_source_event_ids.is_empty());
    assert!(loaded.plan.hand_overrides.is_empty());
    let mut legacy = original;
    legacy.schema_version = 1;
    legacy.source_events.clear();
    legacy.interpretations.clear();
    legacy.omitted_source_event_ids.push("0:0".into());
    assert!(interpretation::validate_interpretation(&legacy).is_err());
    legacy.omitted_source_event_ids.clear();
    legacy.hand_overrides.insert("0:0".into(), 0);
    assert!(interpretation::validate_interpretation(&legacy).is_err());
}

#[test]
fn explicit_hands_survive_roundtrip_and_competing_choices_remain_diagnostic() {
    let bytes = file(&[&[0, 0x90, 38, 100], &[120, 0x90, 38, 70]]);
    let mut selected = selection(MappingProfile::Gm, false);
    selected.hand_overrides.insert("0:0".into(), 1);
    selected.hand_overrides.insert("0:1".into(), 0);
    let plan = build_plan(&bytes, &selected).unwrap();
    assert_eq!(
        plan.hits.iter().map(|hit| hit.limb).collect::<Vec<_>>(),
        [Some(1), Some(0)]
    );
    let loaded = load_motion(&serde_json::to_string(&plan).unwrap(), None).unwrap();
    assert_eq!(loaded.plan.hand_overrides, selected.hand_overrides);
    assert_eq!(
        loaded
            .plan
            .hits
            .iter()
            .map(|hit| hit.limb)
            .collect::<Vec<_>>(),
        [Some(1), Some(0)]
    );
    let mut forged = plan;
    forged.hits[0].limb = Some(0);
    assert!(load_motion(&serde_json::to_string(&forged).unwrap(), None).is_err());

    let bytes = file(&[
        &[0, 0x90, 38, 100],
        &[0, 0x90, 42, 80],
        &[120, 0x90, 36, 90],
    ]);
    selected.hand_overrides.insert("0:1".into(), 1);
    let plan = build_plan(&bytes, &selected).unwrap();
    assert_eq!(
        plan.hits[..2]
            .iter()
            .filter(|hit| hit.limb == Some(1))
            .count(),
        1
    );
    assert_eq!(
        plan.hits[..2]
            .iter()
            .filter(|hit| hit.limb.is_none())
            .count(),
        1
    );
    assert!(plan.hits[..2]
        .iter()
        .all(|hit| hit.time_us == 0 && hit.limb != Some(0)));
    assert_eq!(
        plan.diagnostics
            .iter()
            .filter(|d| d.code == "HAND_OVERRIDE_INFEASIBLE")
            .count(),
        1
    );
    let loaded = load_motion(&serde_json::to_string(&plan).unwrap(), None).unwrap();
    assert_eq!(
        loaded
            .plan
            .hits
            .iter()
            .map(|hit| hit.limb)
            .collect::<Vec<_>>(),
        plan.hits.iter().map(|hit| hit.limb).collect::<Vec<_>>()
    );
}

#[test]
fn unreachable_forced_hand_does_not_fall_back_to_a_reachable_other_hand() {
    let bytes = file(&[&[0, 0x90, 38, 100], &[120, 0x80, 38, 0]]);
    let mut selected = selection(MappingProfile::Gm, false);
    selected.hand_overrides.insert("0:0".into(), 1);
    let plan = build_plan(&bytes, &selected).unwrap();
    let mut profile = crate::rig::RigProfile::primitive();
    profile.id = "independent-asymmetric-reach-fixture".into();
    profile.rest_tips[1][0] += 2.5 - profile.roots[1][0];
    profile.roots[1][0] = 2.5;
    assert!(profile.reachable(0, plan.hits[0].target));
    assert!(!profile.reachable(1, plan.hits[0].target));
    let motion = crate::motion::Motion::with_profile(plan, profile.clone()).unwrap();
    assert_eq!(motion.plan.hits[0].limb, None);
    assert_eq!(motion.plan.hits[0].time_us, 0);
    assert!(motion
        .plan
        .diagnostics
        .iter()
        .any(|d| d.code == "HAND_OVERRIDE_INFEASIBLE"));
    let loaded = load_motion(
        &serde_json::to_string(&motion.plan).unwrap(),
        Some(&serde_json::to_string(&profile).unwrap()),
    )
    .unwrap();
    assert_eq!(loaded.plan.hits[0].limb, None);
    assert_eq!(
        loaded
            .plan
            .diagnostics
            .iter()
            .filter(|d| d.code == "HAND_OVERRIDE_INFEASIBLE")
            .count(),
        1
    );
}

#[test]
fn unmapped_note33_does_not_close_a_gm_hihat() {
    let bytes = file(&[&[0, 0x90, 46, 80], &[12, 0x91, 33, 80], &[12, 0x90, 44, 65]]);
    let mut selected = selection(MappingProfile::Gm, false);
    selected.hihat_policy = crate::hihat::HihatPolicy::ShortOpenClose;
    let gm = build_plan(&bytes, &selected).unwrap();
    assert_eq!(gm.controls.len(), 1);
    assert_eq!(gm.controls[0].source_event_id, "0:2");
    assert_eq!(gm.controls[0].release_start_time_us, -100_000);
    assert_eq!(gm.interpretations[1].kind, InterpretationKind::Unmapped);
    interpretation::validate_interpretation(&gm).unwrap();
    selected.mapping_profile = MappingProfile::LogicDkdGm;
    let logic = build_plan(&bytes, &selected).unwrap();
    assert!(logic.controls.is_empty());
    assert!(logic
        .diagnostics
        .iter()
        .any(|d| d.code == "HIHAT_INTENT_CONFLICT"));
    interpretation::validate_interpretation(&logic).unwrap();
}

#[test]
fn songsterr_choke_reserves_the_free_hand_and_reconstructs_on_seek() {
    use crate::motion::{distance, Motion};
    use crate::rig::RigProfile;
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
    let mut profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
    for frame in profile.hand_frames.as_mut().unwrap() {
        frame.palm_roll_range = Some([-std::f64::consts::FRAC_PI_2, std::f64::consts::FRAC_PI_2]);
    }
    let mut source = build_plan(
        &file(&[
            &[0, 0x99, 0, 96],
            &[0x81, 0x70, 0x99, 5, 94],
            &[0x81, 0x70, 0x99, 23, 94],
            &[0x8b, 0x20, 0x99, 8, 108],
            &[0x83, 0x60, 0x99, 23, 99],
            &[0, 0x99, 0, 80],
        ]),
        &selection(MappingProfile::SongsterrDownloader, false),
    )
    .unwrap();
    source.kit = crate::phrase_tests::reference_native_phrase(&[(0, 38, 96)])
        .0
        .kit;
    source.hits[2].limb = None;
    source
        .hand_overrides
        .insert(source.hits[2].source_event_id.clone(), 1);
    crate::contact::apply(&mut source, &profile);
    let motion = Motion::with_profile(source, profile.clone()).unwrap();
    assert_eq!(motion.plan.choke_grabs.len(), 1);
    let grab = &motion.plan.choke_grabs[0];
    assert_eq!((grab.hit_id, grab.limb), (2, 0));
    assert_eq!(grab.time, motion.plan.hits[2].time + 0.120);
    let restored = Motion::from_prepared_json(
        &motion.prepared_json(),
        &motion.plan.midi_hash,
        &serde_json::to_string(&profile).unwrap(),
    )
    .unwrap();
    for t in [
        grab.time,
        0.,
        grab.time + 0.07,
        grab.time - 0.1,
        grab.time + 0.4,
        grab.time,
    ] {
        let pose = motion.evaluate_rig(t);
        assert_eq!(pose, restored.evaluate_rig(t));
        for l in 0..2 {
            let point = |i| std::array::from_fn(|d| pose[l * 12 + i + d] as f64);
            for (n, i) in [0, 3].into_iter().enumerate() {
                assert!((distance(point(i), point(i + 3)) - profile.lengths[l][n]).abs() < 1e-6);
            }
        }
    }
    assert_eq!(restored.plan.choke_grabs.len(), 1);
}
