//! A rigid forearm can force a large bend-plane correction right at a hit.
//! Let the wrist share that motion when the extra freedom improves the fit.
use super::*;

// Engineering trigger in m/s. It is not a physical limit on an impact.
const FAST_JOINT: f64 = 8.;
const TRANSFER_SPEED: f64 = 3.5;
const PLANE_CORRECTION: f64 = 0.25;

/// Sample one lattice interval in from an immutable impact. Other controls
/// can lie arbitrarily close to that time, so skip very short differences.
fn impact_speeds(segment: &Segment, samples: &[Sample]) -> Option<[f64; 2]> {
    let mut speeds = [0_f64; 2];
    let pose = |s: &Sample| {
        segment.at(
            &s.input.profile,
            s.input.time,
            s.angles[segment.limb],
            s.targets[segment.limb],
        )
    };
    let mut measure = |at: &Sample, near: &Sample| {
        let dt = (near.input.time - at.input.time).abs();
        if dt <= 1e-9 {
            return None;
        }
        let a = pose(at)?;
        let b = pose(near)?;
        speeds[0] = speeds[0].max(distance(a.middle, b.middle) / dt);
        speeds[1] = speeds[1].max(distance(a.end, b.end) / dt);
        Some(())
    };
    if segment.from.source {
        let next = samples.partition_point(|s| s.input.time < segment.start + 1. / CHECK_HZ);
        measure(samples.first()?, samples.get(next)?)?;
    }
    if segment.to.source {
        let prev = samples.partition_point(|s| s.input.time <= segment.end - 1. / CHECK_HZ);
        measure(samples.last()?, samples.get(prev.checked_sub(1)?)?)?;
    }
    Some(speeds)
}

/// One neutral full-flex retry, reusing the unseeded constraint measurements.
/// Keep the rigid solution on any failure. The accepted path still has to beat
/// the old dense motion objective and pass all of fit_segment's physical gates.
pub(super) fn try_wrist_flex(
    neutral: &Segment,
    rigid: &Segment,
    samples: &[Sample],
    selected: &[Segment],
    initial: &[Option<[f64; 5]>],
    all: &[usize],
) -> Option<Segment> {
    let before = impact_speeds(rigid, samples)?;
    if before[0].max(before[1]) <= FAST_JOINT {
        return None;
    }
    let flex = fit_segment(neutral.clone(), samples, selected, initial, None, false)?;
    better(flex, rigid, before, samples, selected, all)
}

fn better(
    candidate: Segment,
    current: &Segment,
    before: [f64; 2],
    samples: &[Sample],
    selected: &[Segment],
    all: &[usize],
) -> Option<Segment> {
    let after = impact_speeds(&candidate, samples)?;
    (after[0] < before[0]
        && after[1] < before[1]
        && motion_cost(samples, all, &candidate, selected)
            < motion_cost(samples, all, current, selected))
    .then_some(candidate)
}

/// Adjacent fitted phases can still reverse sharply about their common
/// impact. Relax corrections in the seed, then solve all
/// degrees of freedom again with both impact poses locked.
pub(super) fn relax_transfer(
    fitted: &Segment,
    samples: &[Sample],
    selected: &[Segment],
    all: &[usize],
) -> Option<Segment> {
    if !(fitted.from.source && fitted.to.source)
        || fitted.parameters[0].abs() + fitted.parameters[1].abs() < PLANE_CORRECTION
    {
        return None;
    }
    let before = impact_speeds(fitted, samples)?;
    if before[0].max(before[1]) < TRANSFER_SPEED {
        return None;
    }
    let retry = |range: std::ops::Range<usize>, scale: f64| {
        let mut seed = fitted.clone();
        for v in &mut seed.parameters[range] {
            *v *= scale;
        }
        let initial = initial_constraints(&seed, samples, selected);
        let candidate = fit_segment(seed, samples, selected, &initial, None, false)?;
        better(candidate, fitted, before, samples, selected, all)
    };
    // Try less plane/twist while retaining wrist motion. For a fast wrist
    // also try less flex, then a smaller reduction across both groups.
    // These are independent starts, never cumulative easing of the result.
    retry(0..4, 0.5).or_else(|| {
        if before[1] >= TRANSFER_SPEED && fitted.parameters[4..].iter().any(|v| *v != 0.) {
            retry(4..8, 0.5).or_else(|| retry(0..8, 0.7))
        } else {
            None
        }
    })
}
