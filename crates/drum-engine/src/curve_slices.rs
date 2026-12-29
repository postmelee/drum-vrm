//! Speculative physical curve fits on time bands. The owner traverses the
//! complete score in canonical order. Reuse only fits whose overlapping
//! predecessors (including both endpoints and a possible merge) are unchanged.
use super::{optimizer, Segment};
use crate::motion::MAX_GRIP_SLICES;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

type Key = (usize, usize, usize);
type Dependency = (usize, [u64; 2], [u64; 8]);

#[derive(Serialize, Deserialize)]
pub(crate) struct Fit {
    dependencies: Vec<Dependency>,
    merged: bool,
    parameters: Option<optimizer::Parameters>,
}

#[derive(Default)]
pub(crate) enum Work {
    #[default]
    Serial,
    Slice {
        offset: usize,
        stride: usize,
        fits: Vec<(Key, Fit)>,
    },
    Replay(BTreeMap<Key, Fit>),
}

// Keep a short overlap of neighboring motion in each band. This is a cache
// hit optimization only. Even a long sustained stroke crossing a boundary
// must match the owner's exact predecessors before reuse.
const OVERLAP: f64 = 0.45;
impl Work {
    pub(crate) fn slice(offset: usize, stride: usize) -> Result<Self, String> {
        if !(2..=MAX_GRIP_SLICES).contains(&stride) || offset >= stride {
            return Err("Invalid curve partition".into());
        }
        Ok(Self::Slice {
            offset,
            stride,
            fits: vec![],
        })
    }
    pub(crate) fn result(self, tag: u64) -> Result<String, String> {
        let Self::Slice {
            offset,
            stride,
            fits,
        } = self
        else {
            return Err("Missing curve partition".into());
        };
        let payload =
            serde_json::to_string(&(tag, offset, stride, fits)).map_err(|e| e.to_string())?;
        Ok(format!("{}:{payload}", checksum(payload.as_bytes())))
    }
    // The checksum binds accidental corruption or mixed jobs. The owner
    // independently validates the merged geometry on the full lattice.
    pub(crate) fn replay(tag: u64, parts: Vec<String>) -> Result<Self, String> {
        let bad = || "Invalid curve partition".to_owned();
        let stride = parts.len();
        if !(2..=MAX_GRIP_SLICES).contains(&stride)
            || parts.iter().map(String::len).sum::<usize>() > 8 * 1024 * 1024
        {
            return Err(bad());
        }
        let mut cache = BTreeMap::new();
        for (offset, part) in parts.into_iter().enumerate() {
            let (hash, payload) = part.split_once(':').ok_or_else(bad)?;
            if hash.parse::<u64>().ok() != Some(checksum(payload.as_bytes())) {
                return Err(bad());
            }
            let (id, index, count, fits): (u64, usize, usize, Vec<(Key, Fit)>) =
                serde_json::from_str(payload).map_err(|_| bad())?;
            if (id, index, count) != (tag, offset, stride) {
                return Err(bad());
            }
            for (key, fit) in fits {
                if fit
                    .parameters
                    .is_some_and(|p| p.iter().any(|v| v.abs() > optimizer::MAX_COEFFICIENT))
                    || cache.insert(key, fit).is_some()
                {
                    return Err(bad());
                }
            }
        }
        Ok(Self::Replay(cache))
    }
    pub(super) fn in_range(&self, start: f64, duration: f64, overlap: bool) -> bool {
        let Self::Slice { offset, stride, .. } = self else {
            return true;
        };
        let band = duration / *stride as f64;
        let pad = if overlap { OVERLAP } else { 0. };
        (*offset == 0 || start >= band * *offset as f64 - pad)
            && (*offset + 1 == *stride || start < band * (*offset + 1) as f64 + pad)
    }
    pub(super) fn replay_fit(
        &self,
        key: Key,
        scope: [f64; 2],
        selected: &[Segment],
    ) -> Option<(bool, Option<optimizer::Parameters>)> {
        let Self::Replay(cache) = self else {
            return None;
        };
        let fit = cache.get(&key)?;
        (fit.dependencies == dependencies(selected, scope)).then_some((fit.merged, fit.parameters))
    }
    pub(super) fn record(
        &mut self,
        key: Key,
        scope: [f64; 2],
        selected: &[Segment],
        merged: bool,
        fitted: Option<&Segment>,
    ) {
        if let Self::Slice { fits, .. } = self {
            fits.push((
                key,
                Fit {
                    dependencies: dependencies(selected, scope),
                    merged,
                    parameters: fitted.map(|s| s.parameters),
                },
            ));
        }
    }
}

fn dependencies(selected: &[Segment], [a, b]: [f64; 2]) -> Vec<Dependency> {
    // The immutable input determines the endpoint keys for each limb and
    // interval. The fit only changes its eight coefficients.
    // Per limb the selected segments are ordered and non-overlapping.
    // Keep both touching endpoints and the original limb order in the key.
    (0..2)
        .flat_map(|limb| {
            let first = selected.partition_point(|s| s.limb < limb || s.limb == limb && s.end < a);
            selected[first..]
                .iter()
                .take_while(move |s| s.limb == limb && s.start <= b)
        })
        .map(|s| {
            (
                s.limb,
                [s.start.to_bits(), s.end.to_bits()],
                s.parameters.map(f64::to_bits),
            )
        })
        .collect()
}

pub(crate) fn checksum(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf29ce484222325u64, |h, b| {
        (h ^ *b as u64).wrapping_mul(0x100000001b3)
    })
}
