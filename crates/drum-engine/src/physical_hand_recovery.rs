//! A rigid forearm can force a large bend-plane correction right at a hit.
//! Let the wrist share that motion when the extra freedom improves the fit.
use super::*;

// Engineering trigger in m/s. It is not a physical limit on an impact.
const FAST_JOINT: f64 = 8.;
const TRANSFER_SPEED: f64 = 3.5;
const RIGID_ELBOW_SPEED: f64 = 6.;
const PLANE_CORRECTION: f64 = 0.25;
const WRIST_TRANSFER_SPEED: f64 = 3.;
const STRONG_FLEX: f64 = 0.5;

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
    let retry = |range: std::ops::Range<usize>, scale: f64| {
        let mut seed = fitted.clone();
        for v in &mut seed.parameters[range] {
            *v *= scale;
        }
        let initial = initial_constraints(&seed, samples, selected);
        let candidate = fit_segment(seed, samples, selected, &initial, None, false)?;
        better(candidate, fitted, before, samples, selected, all)
    };
    retry_transfer(before, &fitted.parameters[4..], retry)
}

fn retry_transfer<T>(
    [elbow, wrist]: [f64; 2],
    flex: &[f64],
    retry: impl Fn(std::ops::Range<usize>, f64) -> Option<T>,
) -> Option<T> {
    if elbow.max(wrist) < TRANSFER_SPEED {
        // A large wrist correction can reverse a moderately fast incoming
        // rebound. Keep most of the feasible seed on this gentler retry.
        if wrist >= WRIST_TRANSFER_SPEED && flex.iter().any(|v| v.abs() >= STRONG_FLEX) {
            return retry(0..4, 0.75);
        }
        return None;
    }
    // Try less plane/twist while retaining wrist motion. For a fast wrist
    // also try less flex, then a smaller reduction across both groups.
    // These are independent starts, never cumulative easing of the result.
    retry(0..4, 0.5).or_else(|| {
        if flex.iter().all(|v| *v == 0.) {
            // A rigid approach may have no feasible solution near half of
            // its large plane turn. Restart closer to the neutral arm and
            // let the solver share the motion with the wrist.
            if elbow >= RIGID_ELBOW_SPEED {
                return retry(0..4, 0.3);
            }
            None
        } else if wrist >= TRANSFER_SPEED {
            retry(4..8, 0.5).or_else(|| retry(0..8, 0.7))
        } else {
            None
        }
    })
}

#[test]
fn reserve_extra_starts_for_rigid_elbows_and_large_wrist_corrections() {
    let rigid = [0.; 4];
    let flex = [0., 0., -0.5, 0.];
    let accept = |range, scale| Some((range, scale));
    let reject_half = |range, scale| (scale != 0.5).then_some((range, scale));
    assert_eq!(retry_transfer([6., 3.], &rigid, accept), Some((0..4, 0.5)));
    assert_eq!(
        retry_transfer([6., 3.], &rigid, reject_half),
        Some((0..4, 0.3))
    );
    assert_eq!(retry_transfer([5.9, 3.], &rigid, reject_half), None);
    assert_eq!(retry_transfer([3., 3.], &flex, accept), Some((0..4, 0.75)));
    assert_eq!(retry_transfer([3., 2.9], &flex, accept), None);
    assert_eq!(retry_transfer([3., 3.], &rigid, accept), None);
}
