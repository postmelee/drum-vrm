//! Opaque, version-bound worker transfer. This is not a persistent project format.
//! The checksum detects stale/mixed/accidentally edited messages; it is not an
//! authenticity signature. Independent validation remains mandatory on import.
use super::{validate_plan, Motion, PLANNER_VERSION};
use crate::{
    body_motion, equipment_motion::PathSample, hand_coordination, model::*, rig::RigProfile,
};
use hand_coordination::{OrientationSample, SwivelSample};
use serde::{Deserialize, Serialize};
#[path = "worker_memo.rs"]
mod worker_memo;
use worker_memo::WorkerMemo;
const FORMAT_VERSION: u32 = 11;
const MAX_BYTES: usize = 128 * 1024 * 1024;
pub(super) const MAX_EQUIPMENT_SAMPLES: usize = 16_000;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Prepared {
    format_version: u32,
    checksum: String,
    profile_hash: String,
    conservative_grip: bool,
    plan: PerformancePlan,
    profile: Option<RigProfile>,
    #[serde(deserialize_with = "bounded_track")]
    body_turns: Vec<f64>,
    #[serde(deserialize_with = "bounded_track")]
    hand_swivels: Vec<SwivelSample>,
    #[serde(deserialize_with = "bounded_track")]
    hand_orientations: Vec<OrientationSample>,
    #[serde(deserialize_with = "bounded_physical_track")]
    hand_pose_segments: Vec<crate::physical_hand_path::Segment>,
    #[serde(deserialize_with = "bounded_equipment_track")]
    equipment_path: Vec<PathSample>,
    #[serde(deserialize_with = "bounded_track")]
    grip_choices: Vec<(f64, u16)>,
    #[serde(deserialize_with = "bounded_rebound_track")]
    rebound_choices: Vec<u16>,
}
fn bounded_track<'de, D, T>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    bounded_values::<D, T, { hand_coordination::MAX_CONTROL_KNOTS }>(deserializer)
}
fn bounded_physical_track<'de, D>(
    deserializer: D,
) -> Result<Vec<crate::physical_hand_path::Segment>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    bounded_values::<
        D,
        crate::physical_hand_path::Segment,
        { crate::physical_hand_path::MAX_SEGMENTS },
    >(deserializer)
}
// Refined equipment times, controls, count-in transitions and 120 Hz.
fn bounded_rebound_track<'de, D>(deserializer: D) -> Result<Vec<u16>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    bounded_values::<D, u16, { 8 * MAX_EQUIPMENT_SAMPLES }>(deserializer)
}
fn bounded_equipment_track<'de, D>(deserializer: D) -> Result<Vec<PathSample>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    bounded_values::<D, PathSample, MAX_EQUIPMENT_SAMPLES>(deserializer)
}
fn bounded_values<'de, D, T, const LIMIT: usize>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    struct TrackVisitor<T, const LIMIT: usize>(std::marker::PhantomData<T>);
    impl<'de, T: Deserialize<'de>, const LIMIT: usize> serde::de::Visitor<'de>
        for TrackVisitor<T, LIMIT>
    {
        type Value = Vec<T>;
        fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
            f.write_str("a bounded numeric motion track")
        }
        fn visit_seq<A: serde::de::SeqAccess<'de>>(self, mut seq: A) -> Result<Vec<T>, A::Error> {
            let mut values = Vec::with_capacity(seq.size_hint().unwrap_or(0).min(LIMIT));
            while let Some(value) = seq.next_element()? {
                if values.len() >= LIMIT {
                    return Err(serde::de::Error::custom(
                        "prepared motion track exceeds planning budget",
                    ));
                }
                values.push(value);
            }
            Ok(values)
        }
    }
    deserializer.deserialize_seq(TrackVisitor::<T, LIMIT>(std::marker::PhantomData))
}
fn fingerprint(value: &impl Serialize) -> String {
    let bytes = serde_json::to_vec(value).expect("validated finite worker transfer");
    let hash = bytes.iter().fold(0xcbf29ce484222325u64, |h, b| {
        (h ^ *b as u64).wrapping_mul(0x100000001b3)
    });
    format!("fnv1a64:{hash:016x}")
}
impl Prepared {
    fn checksum(&self) -> String {
        fingerprint(&(
            self.format_version,
            &self.profile_hash,
            self.conservative_grip,
            &self.plan,
            &self.profile,
            &self.body_turns,
            &self.hand_swivels,
            &self.hand_orientations,
            &self.hand_pose_segments,
            &self.equipment_path,
            &self.grip_choices,
            &self.rebound_choices,
        ))
    }
}
/// Same exact time grid for worker preparation and transfer validation.
fn merge_times(mut samples: Vec<(f64, u8)>) -> Vec<f64> {
    samples.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut result: Vec<(f64, u8)> = Vec::with_capacity(samples.len());
    for sample in samples {
        if let Some(previous) = result.last_mut().filter(|p| (p.0 - sample.0).abs() < 1e-9) {
            if sample.1 > previous.1 {
                *previous = sample;
            }
        } else {
            result.push(sample);
        }
    }
    result.into_iter().map(|s| s.0).collect()
}
pub(super) fn equipment_times(plan: &PerformancePlan) -> Result<Vec<f64>, String> {
    let count = ((plan.duration + PRE_ROLL + TAIL) * 30.0).ceil() as usize + 1;
    let mut samples: Vec<_> = (0..count)
        .map(|i| (i as f64 / 30.0 - PRE_ROLL, 0))
        .collect();
    samples.extend(
        plan.hits
            .iter()
            .filter(|h| h.limb.is_some_and(|l| l < 2))
            .map(|h| (h.time, 2)),
    );
    let times = merge_times(samples);
    if times.len() > MAX_EQUIPMENT_SAMPLES {
        return Err(format!("장비 경로 표본 {}개가 한계 {MAX_EQUIPMENT_SAMPLES}개를 초과합니다. 더 짧은 MIDI 구간이나 적은 트랙으로 다시 준비하세요.", times.len()));
    }
    Ok(times)
}
pub(super) fn control_times(
    plan: &PerformancePlan,
    cue_transitions: &[f64],
) -> Result<Vec<f64>, String> {
    let count = ((plan.duration + PRE_ROLL + TAIL) / hand_coordination::STEP).ceil() as usize + 1;
    let mut samples: Vec<_> = (0..count)
        .map(|i| (i as f64 * hand_coordination::STEP - PRE_ROLL, 0))
        .collect();
    samples.extend(
        plan.hits
            .iter()
            .filter(|h| h.limb.is_some_and(|l| l < 2))
            .map(|h| (h.time, 2)),
    );
    samples.extend(
        crate::count_in::control_times_for_plan(plan)
            .into_iter()
            .map(|t| (t, 1)),
    );
    samples.extend(cue_transitions.iter().copied().map(|time| (time, 1)));
    let times = merge_times(samples);
    hand_coordination::check_control_budget(times.len())?;
    Ok(times)
}
impl Motion {
    pub(super) fn check_hand_controls(&self) -> Result<(), String> {
        if let Some(profile) = &self.profile {
            for sample in &self.hand_orientations {
                let controls = hand_coordination::at_with_orientations(
                    &self.hand_swivels,
                    &self.hand_orientations,
                    sample.time,
                );
                let turned = profile.turned(body_motion::at(&self.body_turns, sample.time));
                let requested = self
                    .requested_grip_profile
                    .as_ref()
                    .map(|p| p.turned(body_motion::at(&self.body_turns, sample.time)));
                for limb in 0..2 {
                    let (tip, pitch) = self.stroke_at(limb, controls.time);
                    if controls.orientations[limb].is_some()
                        && self
                            .hand_solution_at(sample.time, limb, &turned, &controls, tip, pitch)
                            .is_none_or(|hand| {
                                !requested
                                    .as_ref()
                                    .unwrap_or(&turned)
                                    .hand_orientation_policy_valid(limb, hand.rotation)
                            })
                    {
                        return Err("준비된 연주의 손 방향이 그립 정책과 일치하지 않습니다.".into());
                    }
                }
            }
        }
        Ok(())
    }
    // Bind the owner's dense scan to the motion inputs *at validation*.
    // Late diagnostics and roll/stroke choices never drive this lattice.
    pub(super) fn lattice_key(&self, segments: &[crate::physical_hand_path::Segment]) -> String {
        fingerprint(&(
            &self.plan.hits,
            &self.plan.kit,
            self.plan.duration,
            &self.profile,
            &self.body_turns,
            &self.hand_swivels,
            &self.hand_orientations,
            segments,
            &self.equipment_path,
            self.hand_source_times(),
            self.hand_path_spans(),
            self.inspection_times(),
            self.count_in.transition_times(),
        ))
    }
    pub fn prepared_json(&self) -> String {
        let requested = self
            .requested_grip_profile
            .as_ref()
            .or(self.profile.as_ref());
        let mut prepared = Prepared {
            format_version: FORMAT_VERSION,
            checksum: String::new(),
            profile_hash: fingerprint(&requested),
            conservative_grip: self.requested_grip_profile.is_some(),
            plan: self.plan.clone(),
            profile: requested.cloned(),
            body_turns: self.body_turns.clone(),
            hand_swivels: self.hand_swivels.clone(),
            hand_orientations: self.hand_orientations.clone(),
            hand_pose_segments: self.hand_pose_segments.clone(),
            equipment_path: self.equipment_path.clone(),
            grip_choices: self.grip_transfers.iter().map(|t| t.selection()).collect(),
            rebound_choices: self.rebound_path.iter().map(|k| k.choice).collect(),
        };
        // Restore derives these cues from verified contacts and solved motion.
        prepared.plan.choke_grabs.clear();
        prepared.plan.paced_crossings.clear();
        prepared.checksum = prepared.checksum();
        serde_json::to_string(&prepared).expect("validated finite worker transfer")
    }
    pub fn from_prepared_json(
        json: &str,
        midi_hash: &str,
        profile_json: &str,
    ) -> Result<Self, String> {
        Self::read_tracks(json, midi_hash, profile_json, false)
    }

    // A slice worker receives only the tracks preceding physical curve
    // fitting. Only the public import path may install a playable evaluator.
    pub(super) fn read_tracks(
        json: &str,
        midi_hash: &str,
        profile_json: &str,
        curve_input: bool,
    ) -> Result<Self, String> {
        Self::restore_tracks(json, midi_hash, profile_json, curve_input, None)
    }

    fn restore_tracks(
        json: &str,
        midi_hash: &str,
        profile_json: &str,
        curve_input: bool,
        memo: Option<WorkerMemo>,
    ) -> Result<Self, String> {
        if json.len() > MAX_BYTES {
            return Err("준비된 연주 전달 크기가 한계를 초과합니다.".into());
        }
        let mut p: Prepared =
            serde_json::from_str(json).map_err(|e| format!("준비된 연주 형식 오류: {e}"))?;
        if p.format_version != FORMAT_VERSION
            || p.plan.planner_version != PLANNER_VERSION
            || p.plan.engine_version != env!("CARGO_PKG_VERSION")
            || p.plan.midi_hash != midi_hash
            || p.checksum != p.checksum()
        {
            return Err("준비된 연주의 버전·원본·체크섬이 일치하지 않습니다.".into());
        }
        let expected_profile = if profile_json.is_empty() {
            None
        } else {
            Some(RigProfile::from_json(profile_json)?)
        };
        if p.profile_hash != fingerprint(&p.profile)
            || p.profile_hash != fingerprint(&expected_profile)
        {
            return Err("준비된 연주의 리그 프로필이 요청과 일치하지 않습니다.".into());
        }
        let mut requested_grip_profile = None;
        if p.conservative_grip {
            let effective = p
                .profile
                .as_ref()
                .and_then(RigProfile::conservative_grip)
                .ok_or_else(|| {
                    "요청한 그립으로부터 보수적인 경로를 복원할 수 없습니다.".to_string()
                })?;
            requested_grip_profile = p.profile.replace(effective);
        }
        validate_plan(&p.plan)?;
        if let Some(profile) = &p.profile {
            profile.validate()?;
            if p.plan.calibration_id != profile.id {
                return Err("준비된 연주의 보정 ID가 일치하지 않습니다.".into());
            }
            for limb in 2..4 {
                let anchor = super::pedal_contact(&p.plan, profile, limb);
                let instrument = if limb == 2 {
                    Instrument::PedalHat
                } else {
                    Instrument::Kick
                };
                if p.plan.hits.iter().any(|hit| {
                    hit.instrument == instrument && super::distance(hit.target, anchor) > 1e-6
                }) {
                    return Err("준비된 연주의 페달 접촉 위치가 일치하지 않습니다.".into());
                }
            }
        } else if p.plan.calibration_id != "primitive-v1" {
            return Err("준비된 연주에 리그 프로필이 필요합니다.".into());
        }
        let body_count = if p
            .profile
            .as_ref()
            .is_some_and(|profile| profile.torso_pivot.is_some())
        {
            ((p.plan.duration + PRE_ROLL + TAIL) / body_motion::STEP).ceil() as usize + 1
        } else {
            0
        };
        if p.body_turns.len() != body_count
            || p.body_turns
                .iter()
                .any(|v| !v.is_finite() || v.abs() > 0.24 + 1e-9)
            || p.body_turns.first().is_some_and(|v| v.abs() > 0.06 + 1e-9)
            || p.body_turns
                .windows(2)
                .any(|w| (w[1] - w[0]).abs() > 0.06 + 1e-9)
        {
            return Err("준비된 연주의 몸통 경로가 유효하지 않습니다.".into());
        }
        if p.hand_swivels.iter().any(|s| {
            !s.time.is_finite()
                || s.angles.iter().any(|a| {
                    !a.is_finite()
                        || a.abs() > hand_coordination::MAX_SWIVEL + 1e-9
                        || (a / hand_coordination::ANGLE_STEP
                            - (a / hand_coordination::ANGLE_STEP).round())
                        .abs()
                            > 1e-8
                })
                || (0..2).any(|limb| {
                    let range = p
                        .profile
                        .as_ref()
                        .and_then(|profile| profile.hand_frames.as_ref())
                        .and_then(|frames| frames[limb].palm_roll_range);
                    match (s.orientations[limb], range) {
                        (None, None) => false,
                        (Some(q), Some(_)) => !crate::rig::valid_orientation(q, 1e-8),
                        _ => true,
                    }
                })
        }) || p.hand_swivels.windows(2).any(|w| {
            w[1].time <= w[0].time
                || (0..2).any(|i| {
                    (w[1].angles[i] - w[0].angles[i]).abs()
                        > hand_coordination::MAX_SAMPLE_RATE * (w[1].time - w[0].time) + 1e-9
                })
        }) {
            return Err("준비된 연주의 양손 경로가 유효하지 않습니다.".into());
        }
        if (p.hand_swivels.is_empty() && !p.hand_orientations.is_empty())
            || p.hand_orientations.len() < p.hand_swivels.len()
            || p.hand_orientations.len() > hand_coordination::MAX_CONTROL_KNOTS
            || p.hand_orientations
                .windows(2)
                .any(|w| w[1].time <= w[0].time)
            || p.hand_orientations.iter().any(|s| {
                !s.time.is_finite()
                    || p.hand_swivels
                        .first()
                        .is_none_or(|first| s.time < first.time)
                    || p.hand_swivels.last().is_none_or(|last| s.time > last.time)
                    || (0..2).any(|limb| {
                        let bounded = p
                            .profile
                            .as_ref()
                            .and_then(|p| p.hand_frames.as_ref())
                            .is_some_and(|frames| frames[limb].palm_roll_range.is_some());
                        match (s.orientations[limb], bounded) {
                            (None, false) => false,
                            (Some(q), true) => !crate::rig::valid_orientation(q, 1e-8),
                            _ => true,
                        }
                    })
            })
            || p.hand_swivels.iter().any(|original| {
                p.hand_orientations
                    .binary_search_by(|s| s.time.total_cmp(&original.time))
                    .map_or(true, |i| {
                        p.hand_orientations[i].orientations != original.orientations
                    })
            })
        {
            return Err("준비된 연주의 손 방향 제어점이 유효하지 않습니다.".into());
        }
        let equipment_times =
            if p.profile.is_some() && p.plan.kit.iter().any(|piece| piece.geometry.is_some()) {
                equipment_times(&p.plan)?
            } else {
                Vec::new()
            };
        if p.equipment_path.len() > MAX_EQUIPMENT_SAMPLES
            || (equipment_times.is_empty() && !p.equipment_path.is_empty())
            || equipment_times.iter().any(|time| {
                p.equipment_path
                    .binary_search_by(|s| s.time.total_cmp(time))
                    .map_or(true, |i| {
                        p.equipment_path[i].time.to_bits() != time.to_bits()
                    })
            })
            || p.equipment_path.iter().any(|s| {
                !s.time.is_finite()
                    || equipment_times.first().is_none_or(|start| s.time < *start)
                    || equipment_times.last().is_none_or(|end| s.time > *end)
                    || s.lift.iter().any(|v| {
                        !v.is_finite() || *v < 0.0 || *v > crate::equipment_motion::MAX_LIFT + 1e-9
                    })
                    || s.pitch
                        .iter()
                        .any(|v| !v.is_finite() || v.abs() > 0.60 + 1e-9)
            })
            || p.equipment_path.windows(2).any(|w| {
                let dt = w[1].time - w[0].time;
                dt <= 0.0
                    || (0..2).any(|i| {
                        (w[1].lift[i] - w[0].lift[i]).abs()
                            > crate::equipment_motion::LIFT_RATE * dt + 1e-9
                            || (w[1].pitch[i] - w[0].pitch[i]).abs()
                                > crate::equipment_motion::PITCH_RATE * dt + 1e-9
                    })
            })
            || p.plan.hits.iter().any(|hit| {
                hit.limb.filter(|&l| l < 2).is_some_and(|limb| {
                    !p.equipment_path.is_empty()
                        && p.equipment_path
                            .binary_search_by(|s| s.time.total_cmp(&hit.time))
                            .map_or(true, |index| p.equipment_path[index].lift[limb] != 0.0)
                })
            })
        {
            return Err("준비된 연주의 장비 접근 경로가 유효하지 않습니다.".into());
        }
        if let Some(profile) = &p.profile {
            for hit in &p.plan.hits {
                if let Some(limb) = hit.limb.filter(|&limb| limb < 2) {
                    let pitch =
                        crate::equipment_motion::sample(&p.equipment_path, hit.time, limb).1;
                    let turned = profile.turned(body_motion::at(&p.body_turns, hit.time));
                    let hands = hand_coordination::at_with_orientations(
                        &p.hand_swivels,
                        &p.hand_orientations,
                        hit.time,
                    );
                    let reachable = turned
                        .solve_hand_with_swivel_and_orientation(
                            limb,
                            hit.target,
                            pitch,
                            hands.angles[limb],
                            hands.orientations[limb],
                        )
                        .map_or_else(
                            || {
                                turned.hand_frames.is_none()
                                    && turned.reachable_at_pitch(limb, hit.target, pitch)
                            },
                            |hand| hand.reachable && super::distance(hand.tip, hit.target) < 1e-5,
                        );
                    if !reachable {
                        return Err(
                            "준비된 연주의 양손 경로가 원본 타격 접촉을 보존하지 않습니다.".into(),
                        );
                    }
                }
            }
        }
        // Reuse the complete plan/assignment/index validation path. Only expensive
        // torso/DP planning is skipped, using the already validated numeric tracks.
        if p.hand_pose_segments.len() > p.hand_swivels.len().saturating_mul(6) {
            return Err("준비된 연주의 물리 팔 경로가 유효하지 않습니다.".into());
        }
        let hand_pose_segments = p.hand_pose_segments;
        let mut motion = Self::initialize_with_tracks(
            p.plan,
            p.profile,
            Some((
                p.body_turns,
                p.hand_swivels,
                p.hand_orientations,
                p.equipment_path,
            )),
            requested_grip_profile,
        )?;
        // Rebuild cue timing from the same ready poses exactly once, then
        // validate required source and transition knots. Structural/rate checks
        // above still precede any replay; no serialized cue timing is trusted.
        let times = if motion
            .profile
            .as_ref()
            .is_some_and(|profile| profile.hand_frames.is_some())
        {
            control_times(&motion.plan, &motion.count_in.transition_times())?
        } else {
            Vec::new()
        };
        if motion.hand_swivels.len() != times.len()
            || motion
                .hand_swivels
                .iter()
                .zip(times)
                .any(|(sample, time)| sample.time.to_bits() != time.to_bits())
        {
            return Err("준비된 연주의 양손 경로가 유효하지 않습니다.".into());
        }
        let mut reserved_body = motion.body_turns.clone();
        body_motion::reserve_neutral(&mut reserved_body, &motion.count_in.held_intervals());
        if reserved_body != motion.body_turns {
            return Err("준비된 연주의 몸통 경로가 유효하지 않습니다.".into());
        }
        if motion.hand_swivels.iter().any(|sample| {
            motion.count_in.orientation(sample.time).is_some_and(|cue| {
                cue.weight == 1.
                    && (0..2).any(|limb| (sample.angles[limb] - cue.swivels[limb]).abs() > 1e-9)
            })
        }) {
            return Err("준비된 연주의 양손 경로가 유효하지 않습니다.".into());
        }
        if curve_input {
            if !hand_pose_segments.is_empty()
                || !p.grip_choices.is_empty()
                || !p.rebound_choices.is_empty()
            {
                return Err("Unexpected finalized tracks in curve input".into());
            }
            return Ok(motion);
        }
        if !hand_pose_segments.is_empty() {
            if motion
                .profile
                .as_ref()
                .is_none_or(|p| p.hand_frames.is_none())
            {
                return Err("준비된 연주의 물리 팔 경로가 유효하지 않습니다.".into());
            }
            // Only the one-shot response, already bound to all prepared
            // bytes, can reuse a completed grid. Projects, cached transfers
            // and ordinary serial planning always run the full scan here.
            let checked = memo
                .as_ref()
                .and_then(|m| m.lattice.as_ref())
                .is_some_and(|key| key == &motion.lattice_key(&hand_pose_segments));
            let grid = (!checked).then(|| motion.inspection_times());
            crate::physical_hand_path::validate(
                &hand_pose_segments,
                &motion.hand_swivels,
                &motion.hand_orientations,
                &motion.hand_path_spans(),
                &motion.hand_source_times(),
                grid.as_deref(),
                |time| motion.hand_coordination_input(time),
            )?;
        }
        motion.hand_pose_segments = hand_pose_segments;
        if let Some(cache) = &memo {
            cache.restore_roll(&mut motion)?;
        } else {
            motion.prepare_forearm_roll();
        }
        motion.prepare_grip_transfers(Some(&p.grip_choices))?;
        motion.prepare_rebound_path(Some(&p.rebound_choices))?;
        motion.prepare_hat_releases();
        if let Some(cache) = &memo {
            cache.restore_arcs(&mut motion)?;
        } else {
            motion.prepare_clearance_arcs();
        }
        motion.prepare_arm_continuity();
        if let Some(cache) = &memo {
            cache.restore_strokes(&mut motion);
        } else {
            motion.prepare_techniques();
        }
        motion.prepare_recoveries();
        motion.prepare_turns();
        motion.prepare_impacts();
        // Paired-tool cues are source contacts too, although they are not Hits.
        if let Some(profile) = &motion.profile {
            motion.check_hand_controls()?;
            for cue in &motion.count_in.cues {
                let turned = profile.turned(body_motion::at(&motion.body_turns, cue.time));
                let controls = hand_coordination::at_with_orientations(
                    &motion.hand_swivels,
                    &motion.hand_orientations,
                    cue.time,
                );
                let hands = std::array::from_fn::<_, 2, _>(|limb| {
                    let (tip, pitch) = motion.stroke_at(limb, cue.time);
                    turned
                        .solve_hand_with_swivel_and_orientation(
                            limb,
                            tip,
                            -pitch,
                            controls.angles[limb],
                            controls.orientations[limb],
                        )
                        .map(|hand| {
                            motion.count_in.orientation(cue.time).map_or(hand, |cue| {
                                cue.apply(&turned, limb, tip, controls.angles[limb], hand)
                            })
                        })
                });
                let [Some(left), Some(right)] = hands else {
                    return Err("준비된 연주의 카운트인 접촉이 보존되지 않았습니다.".into());
                };
                if !left.reachable
                    || !right.reachable
                    || crate::count_in::shaft_contact_points(&turned, &[left, right])
                        .iter()
                        .any(|point| super::distance(*point, cue.contact_point) > 1e-5)
                    || crate::count_in::contact_tool_clearance(&turned, &left, &right, true) < 0.
                {
                    return Err("준비된 연주의 카운트인 접촉이 보존되지 않았습니다.".into());
                }
            }
        }

        if let Some(cache) = memo {
            cache.verify(&motion)?;
        }
        Ok(motion)
    }
}

#[cfg(test)]
mod tests {
    fn control(arm: crate::rig::Quat) -> crate::rig::OrientationControl {
        arm
    }
    use super::*;
    use crate::{build_plan, rig::HandControlFrame};
    fn sample(with_profile: bool) -> Motion {
        let track = [
            0, 0x99, 38, 100, 0x81, 0x70, 0x99, 42, 90, 0x81, 0x70, 0xff, 0x2f, 0,
        ];
        let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
        bytes.extend((track.len() as u32).to_be_bytes());
        bytes.extend(track);
        let plan = build_plan(
            &bytes,
            &Selection {
                tracks: vec![0],
                ..Selection::default()
            },
        )
        .unwrap();
        if !with_profile {
            return Motion::new(plan).unwrap();
        }
        let mut profile = RigProfile::primitive();
        profile.torso_pivot = Some([0., 0.9, -0.1]);
        let frame = HandControlFrame {
            forearm: [0., 0., 1.],
            palm: [0., 1., 0.],
            desired_palm: [0., 1., 0.],
            palm_roll_range: None,
            palm_reference: None,
        };
        profile.hand_frames = Some([frame.clone(), frame]);
        Motion::with_profile(plan, profile).unwrap()
    }
    fn profile_json(m: &Motion) -> String {
        m.profile
            .as_ref()
            .map_or(String::new(), |p| serde_json::to_string(p).unwrap())
    }

    #[test]
    fn curve_workers_replay_the_serial_fit_across_band_edges() {
        use crate::physical_hand_path::slices::{checksum, Work};
        let fixture = sample(true);
        let new = || {
            Motion::initialize_grip(
                fixture.plan.clone(),
                fixture.profile.clone().unwrap(),
                false,
            )
            .unwrap()
        };
        let serial = new().finish_planning(None).unwrap();
        let mut owner = new();
        let pitches = owner.prepare_equipment_path(None).unwrap();
        owner.prepare_hand_controls().unwrap();
        let tracks = owner.prepared_json();
        let tag = checksum(tracks.as_bytes());
        let profile = profile_json(&owner);
        let parts = (0..3)
            .map(|offset| {
                let worker =
                    Motion::read_tracks(&tracks, &owner.plan.midi_hash, &profile, true).unwrap();
                let mut work = Work::slice(offset, 3).unwrap();
                worker.fit_hand_curves(&mut work);
                work.result(tag).unwrap()
            })
            .collect();
        let replay = owner
            .finish_curves(pitches, Work::replay(tag, parts).unwrap())
            .unwrap();
        assert_eq!(replay.prepared_json(), serial.prepared_json());
        assert!(!replay.hand_pose_segments.is_empty());
        assert!(serial.validated_lattice.is_none());
        let key = replay.validated_lattice.as_ref().unwrap();
        assert_eq!(key, &replay.lattice_key(&replay.hand_pose_segments));
        assert_ne!(key, &replay.lattice_key(&[]));
        assert!(Motion::read_tracks(
            &serial.prepared_json(),
            &serial.plan.midi_hash,
            &profile,
            true
        )
        .is_err());
    }
    #[test]
    fn transfer_rejects_changed_count_in_body_and_elbow_witnesses() {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
        let profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
        let track = [
            0, 0x99, 75, 100, 0x83, 0x60, 0x99, 75, 100, 0x83, 0x60, 0x99, 36, 100, 0x83, 0x60,
            0xff, 0x2f, 0,
        ];
        let mut bytes = b"MThd\0\0\0\x06\0\0\0\x01\x01\xe0MTrk".to_vec();
        bytes.extend((track.len() as u32).to_be_bytes());
        bytes.extend(track);
        let mut plan = build_plan(
            &bytes,
            &Selection {
                tracks: vec![0],
                count_in_note75: true,
                ..Default::default()
            },
        )
        .unwrap();
        plan.kit.retain(|piece| piece.id == "kick");
        let motion = Motion::with_profile(plan, profile).unwrap();
        assert_eq!(motion.count_in.cues.len(), 2);
        let prepared: Prepared = serde_json::from_str(&motion.prepared_json()).unwrap();
        for body in [true, false] {
            let mut edited = prepared.clone();
            if body {
                edited.body_turns.iter_mut().for_each(|yaw| *yaw += 0.001);
            } else {
                edited.hand_swivels.iter_mut().for_each(|sample| {
                    sample.angles[0] = (sample.angles[0] + 0.05).min(hand_coordination::MAX_SWIVEL)
                });
            }
            edited.checksum = edited.checksum();
            let error = Motion::from_prepared_json(
                &serde_json::to_string(&edited).unwrap(),
                &motion.plan.midi_hash,
                &profile_json(&motion),
            )
            .err()
            .unwrap();
            assert_eq!(
                error,
                if body {
                    "준비된 연주의 몸통 경로가 유효하지 않습니다."
                } else {
                    "준비된 연주의 양손 경로가 유효하지 않습니다."
                }
            );
        }
    }
    fn sample_equipment() -> Motion {
        let original = sample(true);
        let mut plan = original.plan;
        plan.kit.retain(|p| p.id == "snare" || p.id == "hihat");
        for piece in &mut plan.kit {
            piece.geometry = Some(crate::equipment::local_geometry(piece));
        }
        Motion::with_profile(plan, original.profile.unwrap()).unwrap()
    }
    #[test]
    fn fresh_worker_scans_restore_identical_poses_and_reject_changed_controls() {
        use crate::physical_hand_path::slices::checksum;
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("fixtures/native-natural-grip30.json")).unwrap();
        let mut profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
        for frame in profile.hand_frames.as_mut().unwrap() {
            frame.palm_roll_range =
                Some([-std::f64::consts::FRAC_PI_2, std::f64::consts::FRAC_PI_2]);
        }
        let request = serde_json::to_string(&profile).unwrap();
        let motion = Motion::with_profile(sample(false).plan, profile).unwrap();
        let prepared = motion.prepared_json();
        let memo = motion.worker_memo().unwrap();
        let hash = &motion.plan.midi_hash;
        let restore = |memo: &str| Motion::from_worker_json(&prepared, hash, &request, memo);
        let replay = restore(&memo).unwrap();
        let ordinary = Motion::from_prepared_json(&prepared, hash, &request).unwrap();
        for tick in (-45..=90).rev() {
            let t = f64::from(tick) / 120.;
            assert_eq!(replay.evaluate_rig(t), ordinary.evaluate_rig(t));
        }
        assert!(restore("").is_err());
        assert!(restore(&format!("0{memo}x")).is_err());
        assert!(Motion::from_worker_json(&prepared, "wrong", &request, &memo).is_err());
        assert!(Motion::from_worker_json(&prepared, hash, "", &memo).is_err());
        let (_, content) = memo.split_once(':').unwrap();
        for i in 0..8 {
            let mut value: serde_json::Value = serde_json::from_str(content).unwrap();
            match i {
                0 => value["source"] = 0.into(),
                1 => value["contacts"] = 0.into(),
                2 => value["approach"] = 64.into(),
                3 => value["roll"][0][0] = (-1.).into(),
                4 => value["roll"][0][2] = 4.into(),
                5 => value["roll"] = serde_json::json!([]),
                6 => value["strokes"] = serde_json::json!([5]),
                _ => {
                    value["arcs"][0] = serde_json::json!([{
                        "start":0.01,"peak":0.01,"end":0.05,"turn":"Swivel","angle":1.0
                    }])
                }
            }
            let text = value.to_string();
            assert!(restore(&format!("{}:{text}", checksum(text.as_bytes()))).is_err());
        }
        assert!(sample(false).worker_memo().is_none());
    }
    #[test]
    fn equipment_slices_preserve_prepared_bytes_and_reject_invalid_choices() {
        let original = sample_equipment();
        let start = || {
            Motion::initialize_grip(
                original.plan.clone(),
                original.profile.clone().unwrap(),
                false,
            )
            .unwrap()
        };
        let motion = start();
        assert!(motion.equipment_slice(0, 0).is_err());
        assert!(motion.equipment_slice(4, 4).is_err());
        assert!(motion.equipment_slice(0, 6).is_err());
        assert!(motion.equipment_slice(5, 5).is_err());
        let times = equipment_times(&motion.plan).unwrap();
        let mut merged = vec![u8::MAX; times.len() * 2];
        for offset in (0..5).rev() {
            let part = motion.equipment_slice(offset, 5).unwrap();
            for (i, pair) in part.chunks_exact(2).enumerate() {
                let index = 2 * (i * 5 + offset);
                merged[index..index + 2].copy_from_slice(pair);
            }
        }
        let parallel = motion.finish_planning(Some(&merged)).unwrap();
        let serial = start().finish_planning(None).unwrap();
        assert_eq!(parallel.prepared_json(), serial.prepared_json());
        let mut owner = start();
        let mut rounds = crate::motion::EquipmentRounds::new(&owner).unwrap();
        assert!(owner.equipment_slice_at(&[f64::NAN], 0, 3).is_err());
        assert!(owner.equipment_slice_at(&[-100.], 0, 3).is_err());
        loop {
            let mut values = vec![0; rounds.pending.len() * 2];
            for offset in (0..4).rev() {
                let part = owner
                    .equipment_slice_at(&rounds.pending, offset, 4)
                    .unwrap();
                for (i, pair) in part.chunks_exact(2).enumerate() {
                    let index = 2 * (i * 4 + offset);
                    values[index..index + 2].copy_from_slice(pair);
                }
            }
            assert!(owner
                .advance_equipment(&mut rounds, Some(&values[2..]))
                .is_err());
            if let Some(done) = owner.advance_equipment(&mut rounds, Some(&values)).unwrap() {
                let adaptive = owner.finish_with_equipment(done).unwrap();
                assert_eq!(adaptive.prepared_json(), serial.prepared_json());
                break;
            }
        }
        assert!(start().finish_planning(Some(&merged[2..])).is_err());
        let hit = serial.plan.hits.iter().find(|h| h.limb.is_some()).unwrap();
        let time = times.iter().position(|&time| time == hit.time).unwrap();
        let index = 2 * time + hit.limb.unwrap();
        for invalid in [u8::MAX, crate::equipment_motion::PITCH_OFFSETS.len() as u8] {
            merged[index] = invalid;
            assert!(start().finish_planning(Some(&merged)).is_err());
        }
    }
    #[test]
    fn route_slices_preserve_prepared_bytes_and_reject_invalid_choices() {
        use crate::motion::tool_pair_path::slices;
        use crate::physical_hand_path::slices::checksum;
        let fixture = sample_equipment();
        let start = || {
            Motion::initialize_grip(
                fixture.plan.clone(),
                fixture.profile.clone().unwrap(),
                false,
            )
            .unwrap()
        };
        let mut owner = start();
        let pitches = owner.prepare_equipment_path(None).unwrap();
        owner.prepare_torso();
        let json = owner.prepared_json();
        let tag = checksum(json.as_bytes());
        let mut worker = start();
        let initial = worker.prepared_json();
        let mut parts = (0..3)
            .map(|offset| slices::compute(&mut worker, &json, offset, 3).unwrap())
            .collect::<Vec<_>>();
        assert_eq!(worker.prepared_json(), initial);
        assert!(slices::compute(&mut worker, &json, 3, 3).is_err());
        assert!(slices::compute(&mut worker, &json, 0, 6).is_err());
        let mut stale = start();
        stale.plan.midi_hash.push('x');
        assert!(slices::compute(&mut stale, &json, 0, 3).is_err());
        let hints = slices::replay(tag, parts.clone()).unwrap();
        assert!(slices::replay(tag ^ 1, parts.clone()).is_err());
        parts.swap(0, 2);
        assert!(slices::replay(tag, parts.clone()).is_err());
        parts.swap(0, 2);
        parts[2].push('x');
        assert!(slices::replay(tag, parts).is_err());
        owner.prepare_hand_graph(hints).unwrap();
        let actual = owner.finish_curves(pitches, Default::default()).unwrap();
        let serial = start().finish_planning(None).unwrap();
        assert_eq!(actual.prepared_json(), serial.prepared_json());
    }
    fn sample_orientations(mixed: bool) -> Motion {
        let fixture: serde_json::Value =
            serde_json::from_str(include_str!("fixtures/native-reference.json")).unwrap();
        let mut profile: RigProfile = serde_json::from_value(fixture["profile"].clone()).unwrap();
        if mixed {
            profile.hand_frames.as_mut().unwrap()[1].palm_roll_range = None;
        }
        let mut plan = sample(false).plan;
        crate::contact::apply(&mut plan, &profile);
        Motion::with_profile(plan, profile).unwrap()
    }
    #[test]
    fn worker_transfer_rejects_unbound_physical_controls_even_with_valid_checksum() {
        let original = sample_orientations(false);
        let text = original.prepared_json();
        let baseline: Prepared = serde_json::from_str(&text).unwrap();
        let profile = profile_json(&original);
        let hash = &original.plan.midi_hash;
        assert!(Motion::from_prepared_json(&text, hash, &profile).is_ok());
        let key = serde_json::json!({
            "forearm": [0.,0.,1.], "forearm_rate": [0.,0.,0.],
            "plane": 0., "plane_rate": 0., "rotation": [0.,0.,0.,1.],
            "rotation_rate": [0.,0.,0.,0.], "source": false
        });
        let record = serde_json::json!({
            "limb": 0, "start": baseline.hand_swivels[0].time,
            "end": baseline.hand_swivels[1].time,
            "from": key, "to": key, "parameters": [0.,0.,0.,0.,0.,0.,0.,0.]
        });
        for case in 0..6 {
            let mut edited = baseline.clone();
            let mut record = record.clone();
            match case {
                0 => record["start"] = serde_json::json!(-999.),
                1 => record["from"]["forearm"] = serde_json::json!([0., -2., 0.]),
                2 => record["to"]["rotation"] = serde_json::json!([0., 1., 0., 0.]),
                3 => record["limb"] = serde_json::json!(2),
                4 => record["parameters"][0] = serde_json::json!(4.),
                _ => (),
            }
            edited.hand_pose_segments = vec![serde_json::from_value(record).unwrap()];
            if case != 5 {
                edited.checksum = edited.checksum();
            }
            assert!(Motion::from_prepared_json(
                &serde_json::to_string(&edited).unwrap(),
                hash,
                &profile
            )
            .is_err());
        }
    }
    #[test]
    fn worker_orientation_track_roundtrip_and_policy_validation() {
        for mixed in [false, true] {
            let original = sample_orientations(mixed);
            let text = original.prepared_json();
            let profile = profile_json(&original);
            let hash = &original.plan.midi_hash;
            let restored = Motion::from_prepared_json(&text, hash, &profile).unwrap();
            for time in [0.417, -0.5, 0., 0.25, 0.125, 0.75, -0.1, 0.417] {
                assert_eq!(original.evaluate_rig(time), restored.evaluate_rig(time));
            }
            let prepared: Prepared = serde_json::from_str(&text).unwrap();
            assert_eq!(original.hand_orientations, restored.hand_orientations);
            for case in 0..6 {
                let mut edited = prepared.clone();
                match case {
                    0 => {
                        edited.hand_orientations.remove(0);
                    }
                    1 => edited.hand_orientations[1].time = edited.hand_orientations[0].time,
                    2 => edited.hand_orientations[0].orientations[0] = None,
                    3 => {
                        edited.hand_orientations[0].orientations[0] =
                            Some(control([0., 0., 0., 2.]))
                    }
                    4 => edited.hand_orientations[0].orientations[0] = Some([0.; 4]),
                    _ => edited.hand_orientations.last_mut().unwrap().time += 1.,
                }
                edited.checksum = edited.checksum();
                assert!(Motion::from_prepared_json(
                    &serde_json::to_string(&edited).unwrap(),
                    hash,
                    &profile
                )
                .is_err());
            }
            assert!(prepared
                .hand_swivels
                .iter()
                .all(|s| s.orientations[0].is_some() && s.orientations[1].is_none() == mixed));
            let mut stale = prepared.clone();
            stale.hand_swivels[0].orientations[0] = Some(control([0.12345, 0., 0., 1.]));
            assert_ne!(stale.checksum(), prepared.checksum);
            assert!(Motion::from_prepared_json(
                &serde_json::to_string(&stale).unwrap(),
                hash,
                &profile
            )
            .is_err());
            for orientation in [
                None,
                Some(control([0., 0., 0., 10.])),
                Some(control([f64::NAN, 0., 0., 1.])),
            ] {
                let mut edited = prepared.clone();
                edited.hand_swivels[0].orientations[0] = orientation;
                edited.checksum = edited.checksum();
                assert!(Motion::from_prepared_json(
                    &serde_json::to_string(&edited).unwrap(),
                    hash,
                    &profile
                )
                .is_err());
            }
            if mixed {
                let mut edited = prepared.clone();
                edited.hand_swivels[0].orientations[1] = Some(control([0., 0., 0., 1.]));
                edited.checksum = edited.checksum();
                assert!(Motion::from_prepared_json(
                    &serde_json::to_string(&edited).unwrap(),
                    hash,
                    &profile
                )
                .is_err());
            }
            let mut missing: serde_json::Value = serde_json::from_str(&text).unwrap();
            missing["handSwivels"][0]
                .as_object_mut()
                .unwrap()
                .remove("orientations");
            assert!(Motion::from_prepared_json(&missing.to_string(), hash, &profile).is_err());
        }
    }
    #[test]
    fn exact_source_times_take_priority_over_nearby_sampling_grid() {
        let mut plan = sample(false).plan;
        plan.hits[0].time = 0.1;
        plan.hits[0].time_us = 100_000;
        assert_ne!(18.0f64 / 30.0 - PRE_ROLL, plan.hits[0].time);
        for times in [
            equipment_times(&plan).unwrap(),
            control_times(&plan, &[]).unwrap(),
        ] {
            assert!(times
                .iter()
                .any(|t| t.to_bits() == plan.hits[0].time.to_bits()));
            assert_eq!(times.iter().filter(|t| (**t - 0.1).abs() < 1e-9).count(), 1);
        }
    }
    #[test]
    fn refined_equipment_controls_preserve_mandatory_times_and_worker_poses() {
        let original = sample_equipment();
        let text = original.prepared_json();
        let mut prepared: Prepared = serde_json::from_str(&text).unwrap();
        let time = (prepared.equipment_path[0].time + prepared.equipment_path[1].time) * 0.5;
        let controls: [_; 2] = std::array::from_fn(|limb| {
            crate::equipment_motion::sample(&prepared.equipment_path, time, limb)
        });
        prepared.equipment_path.insert(
            1,
            PathSample {
                time,
                lift: controls.map(|s| s.0),
                pitch: controls.map(|s| s.1),
            },
        );
        prepared.checksum = prepared.checksum();
        let restored = Motion::from_prepared_json(
            &serde_json::to_string(&prepared).unwrap(),
            &original.plan.midi_hash,
            &profile_json(&original),
        )
        .unwrap();
        for t in [time, 0.0, 0.1, -0.5, 0.417, 0.75] {
            assert_eq!(original.evaluate_rig(t), restored.evaluate_rig(t));
        }
        // Adding controls is allowed; removing even one mandatory control is not.
        prepared.equipment_path.remove(0);
        prepared.checksum = prepared.checksum();
        assert!(Motion::from_prepared_json(
            &serde_json::to_string(&prepared).unwrap(),
            &original.plan.midi_hash,
            &profile_json(&original),
        )
        .is_err());
    }
    #[test]
    fn equipment_tracks_transfer_exactly_and_reject_recomputed_checksum_tampering() {
        let original = sample_equipment();
        assert!(!original.equipment_path.is_empty());
        let text = original.prepared_json();
        let profile = profile_json(&original);
        let hash = &original.plan.midi_hash;
        let restored = Motion::from_prepared_json(&text, hash, &profile).unwrap();
        assert_eq!(original.equipment_path, restored.equipment_path);
        for t in [0.0, 0.1, 0.25, -0.5, 0.417, 0.75, 0.1] {
            assert_eq!(original.evaluate_rig(t), restored.evaluate_rig(t));
            assert_eq!(original.inspect_pose(t), restored.inspect_pose(t));
        }
        let prepared: Prepared = serde_json::from_str(&text).unwrap();
        for change in 0..8 {
            let mut edited = prepared.clone();
            match change {
                0 => {
                    edited.equipment_path.pop();
                }
                1 => edited.equipment_path[0].time += 0.00001,
                2 => edited.equipment_path[0].lift[0] = -0.01,
                3 => edited.equipment_path[0].lift[0] = 0.21,
                4 => edited.equipment_path[0].pitch[0] = 0.61,
                5 => {
                    edited.equipment_path[0].pitch[0] = 0.6;
                    edited.equipment_path[1].pitch[0] = -0.6;
                }
                6 => {
                    for s in &mut edited.equipment_path {
                        s.lift = [0.01; 2];
                    }
                }
                _ => {
                    edited.equipment_path =
                        vec![edited.equipment_path[0]; MAX_EQUIPMENT_SAMPLES + 1]
                }
            }
            edited.checksum = edited.checksum();
            assert!(
                Motion::from_prepared_json(
                    &serde_json::to_string(&edited).unwrap(),
                    hash,
                    &profile
                )
                .is_err(),
                "tamper {change}"
            );
        }
    }
    #[test]
    fn worker_transfer_preserves_exact_poses_and_shuffled_evaluation() {
        for with_profile in [false, true] {
            let original = sample(with_profile);
            let restored = Motion::from_prepared_json(
                &original.prepared_json(),
                &original.plan.midi_hash,
                &profile_json(&original),
            )
            .unwrap();
            assert_eq!(
                serde_json::to_string(&original.plan).unwrap(),
                serde_json::to_string(&restored.plan).unwrap()
            );
            assert_eq!(original.body_turns, restored.body_turns);
            assert_eq!(original.hand_swivels, restored.hand_swivels);
            for t in [0.417, -0.5, 0.0, 0.25, 0.125, 0.75, -0.1, 0.417] {
                assert_eq!(original.evaluate_rig(t), restored.evaluate_rig(t));
                assert_eq!(original.inspect_pose(t), restored.inspect_pose(t));
            }
        }
    }
    #[test]
    fn oversized_runtime_tracks_stop_during_deserialization() {
        let original = sample(false);
        let mut p: Prepared = serde_json::from_str(&original.prepared_json()).unwrap();
        p.body_turns = vec![0.0; hand_coordination::MAX_CONTROL_KNOTS + 1];
        p.checksum = p.checksum();
        let error = Motion::from_prepared_json(
            &serde_json::to_string(&p).unwrap(),
            &original.plan.midi_hash,
            "",
        )
        .err()
        .unwrap();
        assert!(error.contains("planning budget"));
    }
    #[test]
    fn transfer_rejects_identity_checksum_and_structural_tampering() {
        let original = sample(true);
        let text = original.prepared_json();
        let profile = profile_json(&original);
        let hash = &original.plan.midi_hash;
        assert!(Motion::from_prepared_json(&text, "wrong-source", &profile).is_err());
        assert!(Motion::from_prepared_json(&text, hash, "").is_err());
        let prepared: Prepared = serde_json::from_str(&text).unwrap();
        // Neither earlier quaternion interpretation may be restored as the
        // new independent arm/grip control, even with a recomputed checksum.
        for version in 4..FORMAT_VERSION {
            let mut old_frame = prepared.clone();
            old_frame.format_version = version;
            old_frame.checksum = old_frame.checksum();
            assert!(Motion::from_prepared_json(
                &serde_json::to_string(&old_frame).unwrap(),
                hash,
                &profile
            )
            .is_err());
        }
        let mut edited = prepared.clone();
        edited.hand_swivels[0].angles[0] += 0.05;
        assert!(Motion::from_prepared_json(
            &serde_json::to_string(&edited).unwrap(),
            hash,
            &profile
        )
        .is_err());
        for change in 0..9 {
            let mut edited = prepared.clone();
            match change {
                0 => edited.format_version += 1,
                1 => edited.body_turns.pop().map(|_| ()).unwrap(),
                2 => edited.hand_swivels[0].angles[0] = 0.81,
                3 => edited.hand_swivels[1].time = edited.hand_swivels[0].time,
                4 => edited.plan.hits[0].limb = Some(3),
                5 => edited.plan.planner_version = "different-planner".into(),
                6 => edited.grip_choices.push((0., 1)),
                7 => edited.rebound_choices.push(u16::MAX),
                _ => {
                    edited.hand_swivels[0].angles[0] = -0.8;
                    edited.hand_swivels[1].angles[0] = 0.8;
                }
            }
            edited.checksum = edited.checksum();
            assert!(
                Motion::from_prepared_json(
                    &serde_json::to_string(&edited).unwrap(),
                    hash,
                    &profile
                )
                .is_err(),
                "tamper {change}"
            );
        }
    }
}
