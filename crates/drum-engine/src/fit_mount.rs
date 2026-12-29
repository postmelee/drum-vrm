//! A mount edit is the only operation allowed to try these local alternatives.
//! Start at the accepted seat. A full fit of the original request remains the
//! fallback. Every trial uses the request's shared search budget.
use super::{
    fixed_layout_fit, kit_clearance_ids, valid, FitCache, KitFitProposal, PieceAdjustment,
};
use crate::model::{Instrument, KitPiece, PieceMount};
use crate::rig::RigProfile;

#[derive(Clone, Copy)]
pub(super) struct Request {
    pub prefer_ride: bool,
    pub previous_clear: bool,
}

const STEP: f64 = 0.005;
const RADII: usize = 2;
const AXES: [(usize, f64); 4] = [(2, 1.), (2, -1.), (0, 1.), (0, -1.)];
const PHASES: usize = 24;

struct Pair {
    floor: usize,
    ride: usize,
    support: usize,
}

impl Pair {
    fn identify(kit: &[KitPiece]) -> Option<Self> {
        let floor = kit
            .iter()
            .position(|p| p.id == "tomLow" && p.instrument == Instrument::TomLow)?;
        let ride = kit
            .iter()
            .position(|p| p.id == "ride" && p.instrument == Instrument::Ride)?;
        let support = match &kit[floor].mount {
            Some(PieceMount::StandClamp { support_piece_id })
                if support_piece_id == &kit[ride].id =>
            {
                ride
            }
            None => floor,
            _ => return None,
        };
        Some(Self {
            floor,
            ride,
            support,
        })
    }

    // Never rotate a user-specified tripod. A failed probe leaves no phase
    // on the candidate, even when its last attempt reached the work limit.
    fn orient(&self, kit: &mut [KitPiece], cache: &FitCache, previous_clear: bool) -> bool {
        let rejected = kit_clearance_ids(kit);
        if rejected.is_empty() {
            return true;
        }
        let related = |id: &String| id == &kit[self.support].id || id == &kit[self.floor].id;
        if kit[self.support].stand_rotation.is_some()
            || !rejected.iter().any(related)
            || (!previous_clear && !rejected.iter().all(related))
        {
            return false;
        }
        for index in 0..PHASES as i32 {
            if !cache.candidate() {
                break;
            }
            let turns = if index % 2 == 0 {
                -index / 2
            } else {
                (index + 1) / 2
            };
            kit[self.support].stand_rotation = Some(turns as f64 * std::f64::consts::PI / 12.);
            if kit_clearance_ids(kit).is_empty() {
                return true;
            }
        }
        kit[self.support].stand_rotation = None;
        false
    }
}

/// Keep every playing surface in place when the newly loaded stand can turn.
pub(super) fn orient(
    kit: &[KitPiece],
    cache: &FitCache,
    request: Request,
) -> Option<Vec<KitPiece>> {
    let pair = Pair::identify(kit)?;
    let mut next = kit.to_vec();
    if pair.orient(&mut next, cache, request.previous_clear)
        && next[pair.support].stand_rotation != kit[pair.support].stand_rotation
    {
        Some(next)
    } else {
        None
    }
}

/// Only a clean starting assembly qualifies. Try one horizontal axis on
/// one member of the pair, shortest steps first. Never accumulate offsets.
/// A routed stand still needs the complete posture, paired-hand and leg checks.
pub(super) fn local_fit(
    profile: &RigProfile,
    kit: &[KitPiece],
    cache: &FitCache,
    request: Request,
) -> Option<KitFitProposal> {
    if !request.previous_clear {
        return None;
    }
    let pair = Pair::identify(kit)?;
    let pieces = if request.prefer_ride {
        [pair.ride, pair.floor]
    } else {
        [pair.floor, pair.ride]
    };
    for radius in 1..=RADII {
        for index in pieces {
            for (axis, direction) in AXES {
                if !cache.candidate() {
                    return None;
                }
                let mut next = kit.to_vec();
                let mut translation = [0.; 3];
                translation[axis] = radius as f64 * STEP * direction;
                next[index].position[axis] += translation[axis];
                if !valid(&next) || !pair.orient(&mut next, cache, true) {
                    continue;
                }
                if let Some(mut result) = fixed_layout_fit(profile, &next, &[[0.; 3]], cache) {
                    result.piece_adjustments.push(PieceAdjustment {
                        piece_id: next[index].id.clone(),
                        translation,
                    });
                    return Some(result);
                }
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn out_of_range() -> Vec<KitPiece> {
        let mut kit = crate::model::default_kit();
        let ride = kit.iter_mut().find(|p| p.id == "ride").unwrap();
        ride.stand_rotation = None;
        ride.position = [1.85, 1.15, 1.95];
        let floor = kit.iter_mut().find(|p| p.id == "tomLow").unwrap();
        floor.stand_rotation = None;
        floor.mount = Some(PieceMount::StandClamp {
            support_piece_id: "ride".into(),
        });
        kit
    }

    #[test]
    fn failed_phases_restore_input_and_share_the_parent_budget() {
        let mut kit = out_of_range();
        let original = serde_json::to_string(&kit).unwrap();
        let pair = Pair::identify(&kit).unwrap();
        let cache = FitCache::default();
        assert!(!pair.orient(&mut kit, &cache, true));
        assert_eq!(cache.candidates.get(), PHASES);
        assert_eq!(serde_json::to_string(&kit).unwrap(), original);

        let cache = FitCache::default();
        cache.limit.set(3);
        let edit = Request {
            prefer_ride: true,
            previous_clear: true,
        };
        assert!(local_fit(&RigProfile::primitive(), &kit, &cache, edit).is_none());
        assert_eq!(cache.candidates.get(), 3);
        assert!(cache.exhausted.get());
        assert_eq!(serde_json::to_string(&kit).unwrap(), original);
    }

    #[test]
    fn mount_trials_preserve_fixed_orientations_and_skip_existing_conflicts() {
        let mut kit = out_of_range();
        let pair = Pair::identify(&kit).unwrap();
        kit[pair.ride].stand_rotation = Some(0.6);
        let cache = FitCache::default();
        assert!(!pair.orient(&mut kit, &cache, true));
        assert_eq!(kit[pair.ride].stand_rotation, Some(0.6));
        let edit = Request {
            prefer_ride: false,
            previous_clear: false,
        };
        assert!(local_fit(&RigProfile::primitive(), &kit, &cache, edit).is_none());
        assert_eq!(cache.candidates.get(), 0);

        kit[pair.floor].mount = None;
        let legs = Pair::identify(&kit).unwrap();
        assert_eq!(legs.support, pair.floor);
        kit[pair.floor].mount = Some(PieceMount::StandClamp {
            support_piece_id: "crash".into(),
        });
        assert!(Pair::identify(&kit).is_none());
        kit[pair.floor].mount = None;
        kit[pair.ride].instrument = Instrument::Crash;
        assert!(Pair::identify(&kit).is_none());
    }
}
