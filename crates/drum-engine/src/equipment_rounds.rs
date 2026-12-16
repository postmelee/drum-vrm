//! Keep the adaptive equipment grid on the grip owner. Persistent slice
//! workers see a read-only copy of its pending times and return ordinals.
use super::{prepared, Motion};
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

    pub fn finish(self) -> Result<Performance, JsValue> {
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
