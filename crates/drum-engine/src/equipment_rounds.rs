//! Keep the adaptive equipment grid on the grip owner. Persistent slice
//! workers return equipment ordinals, then speculate on physical hand curves.
use super::{prepared, tool_pair_path::slices, Motion};
use crate::physical_hand_path::slices::{checksum, Work};
use crate::{equipment_motion::PathSample, initialize_grip, Performance};
use wasm_bindgen::prelude::*;

pub(super) struct EquipmentRounds {
    pub(super) pending: Vec<f64>,
    pub(super) proposed: Vec<PathSample>,
    pub(super) refinement: usize,
}

impl EquipmentRounds {
    pub(super) fn new(motion: &Motion) -> Result<Self, String> {
        Ok(Self {
            pending: prepared::equipment_times(&motion.plan)?,
            proposed: Vec::new(),
            refinement: 0,
        })
    }
}

#[wasm_bindgen]
pub struct EquipmentSearch {
    motion: Motion,
    rounds: EquipmentRounds,
    complete: Option<[Vec<f64>; 2]>,
    curve_tag: Option<u64>,
    route_tag: Option<u64>,
}

fn error(s: String) -> JsValue {
    JsValue::from_str(&s)
}

#[wasm_bindgen]
impl EquipmentSearch {
    pub fn start(
        plan: &str,
        profile: &str,
        conservative: bool,
    ) -> Result<EquipmentSearch, JsValue> {
        let motion = initialize_grip(plan, profile, conservative).map_err(error)?;
        let rounds = EquipmentRounds::new(&motion).map_err(error)?;
        Ok(Self {
            motion,
            rounds,
            complete: None,
            curve_tag: None,
            route_tag: None,
        })
    }

    pub fn sample(
        &self,
        offset: usize,
        stride: usize,
        times: Option<Vec<f64>>,
    ) -> Result<Vec<u8>, JsValue> {
        self.motion
            .equipment_slice_at(
                times.as_deref().unwrap_or(&self.rounds.pending),
                offset,
                stride,
            )
            .map_err(error)
    }

    // The caller cannot set, remove or reorder the owner's sample times.
    pub fn advance(&mut self, choices: &[u8]) -> Result<Vec<f64>, JsValue> {
        if self.complete.is_some() {
            return Err(JsValue::from_str("이미 장비 경로가 준비되었습니다."));
        }
        self.complete = self
            .motion
            .advance_equipment(&mut self.rounds, Some(choices))
            .map_err(error)?;
        Ok(if self.complete.is_some() {
            Vec::new()
        } else {
            self.rounds.pending.clone()
        })
    }

    // Workers prepare exact swivel hints while the grip owner retains the
    // sole authoritative path and repair budget.
    pub fn begin_route(&mut self) -> Result<String, JsValue> {
        if self.complete.is_none() || self.curve_tag.is_some() || self.route_tag.is_some() {
            return Err(error("Missing equipment route".into()));
        }
        self.motion.prepare_torso();
        let json = self.motion.prepared_json();
        self.route_tag = Some(checksum(json.as_bytes()));
        Ok(json)
    }
    pub fn route_slice(
        &mut self,
        json: &str,
        offset: usize,
        stride: usize,
    ) -> Result<String, JsValue> {
        if self.complete.is_some() {
            return Err(error("Already prepared equipment".into()));
        }
        slices::compute(&mut self.motion, json, offset, stride).map_err(error)
    }
    pub fn begin_routed_curves(&mut self, parts: Vec<String>) -> Result<String, JsValue> {
        let tag = self
            .route_tag
            .ok_or_else(|| error("Missing route inputs".into()))?;
        let hints = slices::replay(tag, parts).map_err(error)?;
        self.motion.prepare_hand_graph(hints).map_err(error)?;
        self.route_tag = None;
        let json = self.motion.prepared_json();
        self.curve_tag = Some(checksum(json.as_bytes()));
        Ok(json)
    }
    pub fn begin_curves(&mut self) -> Result<String, JsValue> {
        if self.complete.is_none() || self.curve_tag.is_some() || self.route_tag.is_some() {
            return Err(error("Missing equipment path".into()));
        }
        self.motion.prepare_hand_controls().map_err(error)?;
        let json = self.motion.prepared_json();
        self.curve_tag = Some(checksum(json.as_bytes()));
        Ok(json)
    }
    pub fn curve_slice(&self, json: &str, offset: usize, stride: usize) -> Result<String, JsValue> {
        let mut work = Work::slice(offset, stride).map_err(error)?;
        let profile = self
            .motion
            .requested_grip_profile
            .as_ref()
            .or(self.motion.profile.as_ref());
        let profile_json = serde_json::to_string(&profile).map_err(|e| error(e.to_string()))?;
        let motion = Motion::read_tracks(json, &self.motion.plan.midi_hash, &profile_json, true)
            .map_err(error)?;
        if !motion.hand_swivels.is_empty() {
            motion.fit_hand_curves(&mut work);
        }
        work.result(checksum(json.as_bytes())).map_err(error)
    }
    pub fn finish_curves(self, parts: Vec<String>) -> Result<Performance, JsValue> {
        let tag = self
            .curve_tag
            .ok_or_else(|| error("Missing curve inputs".into()))?;
        let work = Work::replay(tag, parts).map_err(error)?;
        let pitches = self
            .complete
            .ok_or_else(|| error("Missing equipment path".into()))?;
        let motion = self.motion.finish_curves(pitches, work).map_err(error)?;
        Ok(Performance { motion })
    }
    pub fn finish(self) -> Result<Performance, JsValue> {
        if self.curve_tag.is_some() || self.route_tag.is_some() {
            return Err(error("Already preparing curves".into()));
        }
        let unsupported = self
            .complete
            .ok_or_else(|| JsValue::from_str("장비 경로 준비가 완료되지 않았습니다."))?;
        let motion = self
            .motion
            .finish_with_equipment(unsupported)
            .map_err(error)?;
        Ok(Performance { motion })
    }
}
