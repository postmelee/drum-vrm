//! Disposable result of the current planning worker's late motion scans.
//! Never embedded in Prepared, loaded from a project or retained by the client.
//! As in the curve worker, checksums detect mix-ups, not untrusted senders.
use super::{bounded_values, Motion};
use crate::{
    motion::{clearance_arc::Arc, forearm_roll},
    physical_hand_path::slices::checksum,
};
use serde::{Deserialize, Serialize};

const MAX_BYTES: usize = 8 * 1024 * 1024;
const MAX_ROLL: usize = 128_000;
const INVALID: &str = "Invalid fresh worker motion data";

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct WorkerMemo {
    source: u64,
    contacts: u64,
    pub(super) lattice: Option<String>,
    approach: usize,
    #[serde(deserialize_with = "read_roll")]
    roll: Vec<[f64; 3]>,
    arcs: [Vec<Arc>; 2],
    sockets: [Vec<Arc>; 2],
    strokes: Vec<u8>,
}

fn read_roll<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<[f64; 3]>, D::Error> {
    bounded_values::<D, _, MAX_ROLL>(d)
}

fn contacts(motion: &Motion) -> u64 {
    let mut bytes = Vec::new();
    for hit in &motion.plan.hits {
        // Pivot rates vanish at impact. Check both sides of the contact too.
        for time in [hit.time - 0.004, hit.time, hit.time + 0.004] {
            for component in motion.evaluate_rig(time) {
                bytes.extend(component.to_le_bytes());
            }
        }
    }
    checksum(&bytes)
}

impl WorkerMemo {
    fn decode(json: &str, source: &str) -> Result<Self, String> {
        if json.len() > MAX_BYTES || source.len() > super::MAX_BYTES {
            return Err(INVALID.into());
        }
        let (hash, content) = json.split_once(':').ok_or(INVALID)?;
        if hash.parse::<u64>().ok() != Some(checksum(content.as_bytes())) {
            return Err(INVALID.into());
        }
        let memo: Self = serde_json::from_str(content).map_err(|_| INVALID)?;
        if memo.source != checksum(source.as_bytes())
            || memo.strokes.len() > 8192
            || memo.strokes.iter().any(|&id| id > 4)
        {
            return Err(INVALID.into());
        }
        Ok(memo)
    }

    pub(super) fn restore_roll(&self, motion: &mut Motion) -> Result<(), String> {
        let approach = forearm_roll::directions();
        let direction = *approach.get(self.approach).ok_or(INVALID)?;
        if motion.plan.hits.len() > 4096
            || (motion.requested_grip_profile.is_none() && self.approach != 0)
            || motion
                .requested_grip_profile
                .as_ref()
                .or(motion.profile.as_ref())
                .is_none_or(|p| p.conservative_grip().is_none())
        {
            return Err(INVALID.into());
        }
        let times = motion.roll_times();
        if self.roll.len() != times.len()
            || self.roll.iter().any(|&[l, r, angle]| {
                !(0.0..=1.0).contains(&l)
                    || !(0.0..=1.0).contains(&r)
                    || angle.abs() > std::f64::consts::PI
            })
            || self.roll.windows(2).zip(times.windows(2)).any(|(p, t)| {
                (0..2).any(|i| {
                    (p[0][i] - p[1][i]).abs() > forearm_roll::ROLL_RATE * (t[1] - t[0]) + 1e-9
                })
            })
        {
            return Err(INVALID.into());
        }
        motion.forearm_approach = direction;
        motion.forearm_roll = times
            .into_iter()
            .zip(&self.roll)
            .map(|(t, &[l, r, a])| (t, [l, r], a))
            .collect();
        Ok(())
    }

    pub(super) fn restore_arcs(&self, motion: &mut Motion) -> Result<(), String> {
        for limb in 0..2 {
            if !Arc::valid_track(&self.arcs[limb], motion.plan.duration, false)
                || !Arc::valid_track(&self.sockets[limb], motion.plan.duration, true)
            {
                return Err(INVALID.into());
            }
        }
        motion.clearance_arcs.clone_from(&self.arcs);
        motion.socket_swivels.clone_from(&self.sockets);
        Ok(())
    }

    pub(super) fn verify(&self, motion: &Motion) -> Result<(), String> {
        if self.strokes != motion.stroke_choices
            || self.contacts != contacts(motion)
            || self.source != checksum(motion.prepared_json().as_bytes())
        {
            return Err(INVALID.into());
        }
        Ok(())
    }

    pub(super) fn restore_strokes(&self, motion: &mut Motion) {
        motion.prepare_strokes(Some(&self.strokes));
    }
}

impl Motion {
    pub(crate) fn worker_memo(&self) -> Option<String> {
        if self.forearm_roll.is_empty()
            || self.forearm_roll.len() > MAX_ROLL
            || self.plan.hits.len() > 4096
        {
            return None;
        }
        let memo = WorkerMemo {
            source: checksum(self.prepared_json().as_bytes()),
            contacts: contacts(self),
            lattice: self.validated_lattice.clone(),
            approach: forearm_roll::directions()
                .iter()
                .position(|d| d == &self.forearm_approach)?,
            roll: self
                .forearm_roll
                .iter()
                .map(|&(_, [l, r], a)| [l, r, a])
                .collect(),
            arcs: self.clearance_arcs.clone(),
            sockets: self.socket_swivels.clone(),
            strokes: self.stroke_choices.clone(),
        };
        let payload = serde_json::to_string(&memo).ok()?;
        let out = format!("{}:{payload}", checksum(payload.as_bytes()));
        (out.len() <= MAX_BYTES).then_some(out)
    }

    pub(crate) fn from_worker_json(
        json: &str,
        midi: &str,
        profile: &str,
        memo: &str,
    ) -> Result<Self, String> {
        let cache = WorkerMemo::decode(memo, json)?;
        Self::restore_tracks(json, midi, profile, false, Some(cache))
    }
}
