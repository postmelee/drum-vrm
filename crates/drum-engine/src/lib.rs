//! MIDI parsing, immutable performance planning and random-access rig evaluation.
//! Public JSON fields match src/types.ts; the pose buffer is an owned Float32Array.

mod body_motion;
pub mod clearance;
mod contact;
mod contact_events;
mod contact_feasibility;
mod count_in;
pub mod equipment;
mod equipment_motion;
mod fit;
mod hand_coordination;
pub mod hihat;
mod hihat_motion;
pub mod interpretation;
mod midi;
pub mod model;
pub mod motion;
mod physical_hand_path;
mod posture;
pub mod rig;
pub mod stick_geometry;

use model::{MidiInfo, PerformancePlan, Selection};
use motion::Motion;
use rig::RigProfile;
use wasm_bindgen::prelude::*;

pub fn inspect(bytes: &[u8]) -> Result<MidiInfo, String> {
    Ok(midi::parse(bytes)?.info)
}

pub fn build_plan(bytes: &[u8], selection: &Selection) -> Result<PerformancePlan, String> {
    let parsed = midi::parse(bytes)?;
    let mut plan = parsed.plan(bytes, selection)?;
    contact::apply(&mut plan, &RigProfile::primitive());
    motion::assign(&mut plan);
    Ok(plan)
}

/// Pure Rust boundary shared by native regression tests and the WASM exports.
pub fn load_motion(plan_json: &str, profile_json: Option<&str>) -> Result<Motion, String> {
    let plan = read_plan(plan_json)?;
    match profile_json {
        Some(json) => Motion::with_profile(plan, RigProfile::from_json(json)?),
        None => Motion::new(plan),
    }
}

fn read_plan(plan_json: &str) -> Result<PerformancePlan, String> {
    if plan_json.len() > 128 * 1024 * 1024 {
        return Err("연주 계획 크기가 한계를 초과합니다.".into());
    }
    let mut plan: PerformancePlan =
        serde_json::from_str(plan_json).map_err(|e| format!("연주 계획 형식 오류: {e}"))?;
    interpretation::normalize_legacy(&mut plan);
    Ok(plan)
}

#[wasm_bindgen]
pub fn inspect_midi(bytes: &[u8]) -> Result<String, JsValue> {
    inspect(bytes)
        .and_then(|info| serde_json::to_string(&info).map_err(|e| e.to_string()))
        .map_err(|e| JsValue::from_str(&e))
}

/// Assign the fingers and picking of an independent, authored tab part.
#[wasm_bindgen]
pub fn plan_frets(json: &str) -> Result<String, JsValue> {
    fret_engine::plan_frets(json).map_err(|error| JsValue::from_str(&error))
}

/// Parse and assign source events without constructing body or equipment motion tracks.
#[wasm_bindgen]
pub fn plan_midi(bytes: &[u8], selection_json: &str) -> Result<String, JsValue> {
    let result = (|| {
        let selection: Selection = serde_json::from_str(selection_json)
            .map_err(|e| format!("트랙 선택 형식 오류: {e}"))?;
        let mut plan = build_plan(bytes, &selection)?;
        contact::refresh_events(&mut plan);
        serde_json::to_string(&plan).map_err(|e| e.to_string())
    })();
    result.map_err(|error: String| JsValue::from_str(&error))
}

#[wasm_bindgen]
pub fn fit_kit(profile_json: &str, kit_json: &str) -> Result<String, JsValue> {
    fit::fit_kit_json(profile_json, kit_json).map_err(|error| JsValue::from_str(&error))
}

/// Mount-only alternatives use the same static certificate and candidate limit.
#[wasm_bindgen]
pub fn fit_hardware(
    profile_json: &str,
    kit_json: &str,
    prefer_ride: bool,
    previous_clear: bool,
) -> Result<String, JsValue> {
    fit::fit_hardware_json(profile_json, kit_json, prefer_ride, previous_clear)
        .map_err(|error| JsValue::from_str(&error))
}

/// Shared bodies, mounting hardware and pedal envelopes in world coordinates.
#[wasm_bindgen]
pub fn kit_geometry(kit_json: &str) -> Result<String, JsValue> {
    equipment::kit_geometry_json(kit_json).map_err(|error| JsValue::from_str(&error))
}

/// Shared no-MIDI calibration preview. No source notes are synthesized or edited.
#[wasm_bindgen]
pub fn ready_pose(profile_json: &str, kit_json: &str) -> Result<Vec<f32>, JsValue> {
    let result = (|| {
        let profile = RigProfile::from_json(profile_json)?;
        if kit_json.len() > 128 * 1024 {
            return Err("키트 배치 크기가 한계를 초과합니다.".into());
        }
        let kit: Vec<model::KitPiece> =
            serde_json::from_str(kit_json).map_err(|e| format!("키트 배치 형식 오류: {e}"))?;
        if !fit::valid(&kit) {
            return Err("키트 배치가 지원 범위를 벗어납니다.".into());
        }
        posture::ready_pose(&profile, &kit)
    })();
    result.map_err(|error: String| JsValue::from_str(&error))
}

/// Share compiled code across same-origin planning workers. Each worker
/// instantiates its own memory, imports and evaluator from this module.
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
pub fn compiled_module() -> JsValue {
    wasm_bindgen::module()
}

#[wasm_bindgen]
pub struct Performance {
    motion: Motion,
}

fn initialize_grip(
    plan_json: &str,
    profile_json: &str,
    conservative: bool,
) -> Result<Motion, String> {
    Motion::initialize_grip(
        read_plan(plan_json)?,
        RigProfile::from_json(profile_json)?,
        conservative,
    )
}

/// A temporary player has no prepared transfer, project or inspection API.
/// Its clock is the original MIDI clock, including the normal pre-roll.
#[wasm_bindgen]
pub struct OpeningPlayer {
    motion: Motion,
}

#[wasm_bindgen]
impl OpeningPlayer {
    #[wasm_bindgen(constructor)]
    pub fn new(plan_json: &str, profile_json: &str) -> Result<OpeningPlayer, JsValue> {
        initialize_grip(plan_json, profile_json, false)
            .and_then(Motion::opening_player)
            .map(|motion| Self { motion })
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn plan_json(&self) -> String {
        serde_json::to_string(&self.motion.plan).expect("validated MIDI plan")
    }

    pub fn transition_at(&self, song_time: f64, next: &[f32], weight: f64) -> Vec<f32> {
        self.motion.transition_at(song_time, next, weight)
    }

    pub fn evaluate_rig_at(&self, song_time: f64) -> Vec<f32> {
        self.motion.evaluate_rig(song_time)
    }
}

#[wasm_bindgen]
impl Performance {
    /// Only the planning workers split a long performance. Both candidates
    /// still use the same Rust solver, ranking and prepared transfer.
    pub fn compares_grips(profile_json: &str) -> bool {
        RigProfile::from_json(profile_json).is_ok_and(|p| p.conservative_grip().is_some())
    }

    pub fn from_grip_candidate(
        plan_json: &str,
        profile_json: &str,
        conservative: bool,
        choices: Option<Vec<u8>>,
    ) -> Result<Performance, JsValue> {
        initialize_grip(plan_json, profile_json, conservative)
            .and_then(|motion| motion.finish_planning(choices.as_deref()))
            .map(|motion| Self { motion })
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn equipment_slice(
        plan_json: &str,
        profile_json: &str,
        conservative: bool,
        offset: usize,
        stride: usize,
    ) -> Result<Vec<u8>, JsValue> {
        initialize_grip(plan_json, profile_json, conservative)
            .and_then(|motion| motion.equipment_slice(offset, stride))
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn grip_comparison(&self) -> String {
        serde_json::to_string(&self.motion.grip_comparison()).expect("validated grip comparison")
    }

    pub fn prefers_open_grip(&self, comparison: Option<String>) -> Result<bool, JsValue> {
        let other = comparison
            .as_deref()
            .map(serde_json::from_str)
            .transpose()
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        Ok(self.motion.prefers_open_grip(other.as_ref()))
    }

    #[wasm_bindgen(constructor)]
    pub fn new(bytes: &[u8], selection_json: &str) -> Result<Performance, JsValue> {
        let result = (|| {
            let selection: Selection = serde_json::from_str(selection_json)
                .map_err(|e| format!("트랙 선택 형식 오류: {e}"))?;
            Motion::new(build_plan(bytes, &selection)?)
        })();
        result
            .map(|motion| Self { motion })
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn from_json(plan_json: &str) -> Result<Performance, JsValue> {
        load_motion(plan_json, None)
            .map(|motion| Self { motion })
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn from_json_with_profile(
        plan_json: &str,
        profile_json: &str,
    ) -> Result<Performance, JsValue> {
        load_motion(plan_json, Some(profile_json))
            .map(|motion| Self { motion })
            .map_err(|e| JsValue::from_str(&e))
    }

    /// Internal worker transfer, not a persisted project or user-import format.
    pub fn prepared_json(&self) -> String {
        self.motion.prepared_json()
    }
    /// Private optimization for a live MIDI planning response only.
    pub fn worker_memo(&self) -> Option<String> {
        self.motion.worker_memo()
    }

    pub fn from_worker_json(
        prepared_json: &str,
        expected_midi_hash: &str,
        expected_profile_json: &str,
        memo: &str,
    ) -> Result<Performance, JsValue> {
        Motion::from_worker_json(
            prepared_json,
            expected_midi_hash,
            expected_profile_json,
            memo,
        )
        .map(|motion| Self { motion })
        .map_err(|e| JsValue::from_str(&e))
    }

    pub fn from_prepared_json(
        prepared_json: &str,
        expected_midi_hash: &str,
        expected_profile_json: &str,
    ) -> Result<Performance, JsValue> {
        Motion::from_prepared_json(prepared_json, expected_midi_hash, expected_profile_json)
            .map(|motion| Self { motion })
            .map_err(|e| JsValue::from_str(&e))
    }

    pub fn plan_json(&self) -> String {
        // Every serializable number is validated before constructing Performance.
        serde_json::to_string(&self.motion.plan).expect("validated finite performance plan")
    }

    pub fn evaluate_at(&self, song_time: f64) -> Vec<f32> {
        self.motion.evaluate(song_time)
    }

    pub fn evaluate_rig_at(&self, song_time: f64) -> Vec<f32> {
        self.motion.evaluate_rig(song_time)
    }

    pub fn inspect_pose_at(&self, song_time: f64) -> String {
        self.motion.inspect_pose(song_time)
    }

    pub fn evaluate_hihat_at(&self, song_time: f64) -> f64 {
        hihat_motion::evaluate(&self.motion.plan.hihat_motion, song_time)
    }
}

#[cfg(test)]
mod interpretation_tests;
#[cfg(test)]
mod phrase_tests;
#[cfg(test)]
mod tests;
