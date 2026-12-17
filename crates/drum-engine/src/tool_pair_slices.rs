//! Speculative swivel choices for the existing pair repair. Workers may
//! see different neighboring repairs. Only a single unchanged hand query
//! may reuse its chosen swivel. The owner still tests both tools together.
use super::{swivel_angles, MAX_REPAIR_EVALUATIONS};
use crate::{
    equipment_motion::{PathSample, MAX_LIFT},
    hand_coordination::{search_approach, Approach, Approaches, MAX_CONTROL_KNOTS},
    model::{PRE_ROLL, TAIL},
    motion::{prepared::MAX_EQUIPMENT_SAMPLES, Motion, MAX_GRIP_SLICES},
    physical_hand_path::slices::checksum,
};
use serde::Deserialize;
use std::collections::HashMap;

type Key = (u64, usize, u64, u64);
type Hint = (Key, u8);
const MAX_HINTS: usize = 65_536;

pub(in crate::motion) enum Hints {
    Serial,
    Slice {
        offset: usize,
        stride: usize,
        values: Vec<Hint>,
    },
    Replay(HashMap<Key, u8>, Approaches),
}
fn band(time: f64, stride: usize) -> usize {
    ((time + PRE_ROLL) as usize) % stride
}
impl Hints {
    pub(in crate::motion) fn includes(&self, time: f64) -> bool {
        match self {
            Self::Slice { offset, stride, .. } => band(time, *stride) == *offset,
            _ => true,
        }
    }
    pub(super) fn budget(&self) -> usize {
        match self {
            Self::Slice { stride, .. } => MAX_REPAIR_EVALUATIONS / stride,
            _ => MAX_REPAIR_EVALUATIONS,
        }
    }
    pub(super) fn get(&self, key: &Key) -> Option<u8> {
        match self {
            Self::Replay(map, _) => map.get(key).copied(),
            _ => None,
        }
    }
    pub(super) fn record(&mut self, key: Key, id: u8) {
        if let Self::Slice { stride, values, .. } = self {
            if values.len() < MAX_HINTS / *stride {
                values.push((key, id));
            }
        }
    }
}
fn invalid() -> String {
    "Invalid tool partition".to_owned()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Inputs {
    body_turns: Vec<f64>,
    equipment_path: Vec<PathSample>,
}

pub(in crate::motion) fn compute(
    motion: &mut Motion,
    json: &str,
    offset: usize,
    stride: usize,
) -> Result<String, String> {
    if !(2..=MAX_GRIP_SLICES).contains(&stride) || offset >= stride || json.len() > 8 * 1024 * 1024
    {
        return Err(invalid());
    }
    let data: Inputs = serde_json::from_str(json).map_err(|_| invalid())?;
    if data.equipment_path.len() > MAX_EQUIPMENT_SAMPLES
        || data.body_turns.len() > crate::hand_coordination::MAX_CONTROL_KNOTS
        || data.body_turns.iter().any(|v| v.abs() > 0.24 + 1e-9)
        || data.equipment_path.iter().any(|s| {
            s.time < -PRE_ROLL
                || s.time > motion.plan.duration + TAIL + 1. / 30.
                || s.lift.iter().any(|v| *v < 0. || *v > MAX_LIFT + 1e-9)
                || s.pitch.iter().any(|v| v.abs() > 0.60 + 1e-9)
        })
        || data
            .equipment_path
            .windows(2)
            .any(|w| w[1].time <= w[0].time)
    {
        return Err(invalid());
    }
    // Verify all immutable inputs against the worker's own initialized
    // MIDI, profile and grip before trusting this route as a cache source.
    let body = std::mem::replace(&mut motion.body_turns, data.body_turns);
    let track = std::mem::replace(&mut motion.equipment_path, data.equipment_path);
    let mut hints = Hints::Slice {
        offset,
        stride,
        values: vec![],
    };
    let matched = motion.prepared_json() == json;
    let mut searches = Vec::new();
    if matched {
        motion.prepare_tool_pair_path(&mut hints);
        if motion
            .profile
            .as_ref()
            .and_then(|p| p.hand_frames.as_ref())
            .is_some_and(|frames| frames.iter().any(|f| f.palm_roll_range.is_some()))
        {
            if let Ok(times) = crate::motion::prepared::control_times(
                &motion.plan,
                &motion.count_in.transition_times(),
            ) {
                for time in times.into_iter().filter(|&t| hints.includes(t)) {
                    let input = motion.hand_coordination_input(time);
                    searches.extend((0..2).filter_map(|limb| search_approach(&input, limb)));
                }
            }
        }
    }
    motion.body_turns = body;
    motion.equipment_path = track;
    if !matched {
        return Err(invalid());
    }
    let Hints::Slice { values, .. } = hints else {
        unreachable!()
    };
    let tag = checksum(json.as_bytes());
    let encode = |rows: &[Approach]| {
        serde_json::to_string(&(tag, offset, stride, &values, rows)).map_err(|_| invalid())
    };
    let mut payload = encode(&searches)?;
    // Preserve the existing wire budget even for a dense, uneven partition.
    if payload.len() + 21 > 8 * 1024 * 1024 / stride {
        payload = encode(&[])?;
    }
    Ok(format!("{}:{payload}", checksum(payload.as_bytes())))
}
pub(in crate::motion) fn replay(tag: u64, parts: Vec<String>) -> Result<Hints, String> {
    let stride = parts.len();
    if !(2..=MAX_GRIP_SLICES).contains(&stride)
        || parts.iter().map(String::len).sum::<usize>() > 8 * 1024 * 1024
    {
        return Err(invalid());
    }
    let mut cache = HashMap::new();
    let mut approaches = Approaches::new();
    for (offset, part) in parts.into_iter().enumerate() {
        let (hash, payload) = part.split_once(':').ok_or_else(invalid)?;
        if hash.parse::<u64>().ok() != Some(checksum(payload.as_bytes())) {
            return Err(invalid());
        }
        let (id, index, count, values, searches): (u64, usize, usize, Vec<Hint>, Vec<Approach>) =
            serde_json::from_str(payload).map_err(|_| invalid())?;
        if (id, index, count) != (tag, offset, stride)
            || values.len() > MAX_HINTS / stride
            || approaches.len() + searches.len() > 2 * MAX_CONTROL_KNOTS
        {
            return Err(invalid());
        }
        for row in searches {
            if !row.valid()
                || band(f64::from_bits(row.time), stride) != offset
                || approaches.insert((row.time, row.limb), row).is_some()
            {
                return Err(invalid());
            }
        }
        let swivels = swivel_angles().count();
        for (key, ordinal) in values {
            if key.1 >= 2
                || ordinal as usize >= swivels
                || !f64::from_bits(key.0).is_finite()
                || !f64::from_bits(key.2).is_finite()
                || !f64::from_bits(key.3).is_finite()
                || band(f64::from_bits(key.0), stride) != offset
                || cache.insert(key, ordinal).is_some_and(|old| old != ordinal)
            {
                return Err(invalid());
            }
        }
    }
    Ok(Hints::Replay(cache, approaches))
}

#[cfg(test)]
#[test]
fn reject_invalid_swivel_hints_even_with_valid_checksums() {
    let first = ((-PRE_ROLL).to_bits(), 0, 1_f64.to_bits(), 0);
    let part = |offset: usize, values: &[Hint]| {
        let payload =
            serde_json::to_string(&(42_u64, offset, 2, values, Vec::<Approach>::new())).unwrap();
        format!("{}:{payload}", checksum(payload.as_bytes()))
    };
    let ordered = |values: &[Hint]| replay(42, vec![part(0, values), part(1, &[])]);
    let hints = ordered(&[(first, 0)]).unwrap();
    assert_eq!(hints.get(&first), Some(0));
    assert_eq!(hints.get(&(first.0, 0, first.2 + 1, 0)), None);
    assert_eq!(hints.budget(), MAX_REPAIR_EVALUATIONS);
    assert!(ordered(&[(first, swivel_angles().count() as u8)]).is_err());
    assert!(ordered(&[(first, 0), (first, 1)]).is_err());
    assert!(ordered(&[((first.0, 2, first.2, 0), 0)]).is_err());
    assert!(ordered(&[((first.0, 0, f64::NAN.to_bits(), 0), 0)]).is_err());
    assert!(replay(42, vec![part(0, &[]), part(1, &[(first, 0)])]).is_err());
}
