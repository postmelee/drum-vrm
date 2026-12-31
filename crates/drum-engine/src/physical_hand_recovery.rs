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

/// Signed velocity at the source end of a segment. Skip controls that can
/// lie arbitrarily close to the impact. Use the same lattice on both sides.
fn impact_velocity(segment: &Segment, samples: &[Sample], start: bool) -> Option<[Vec3; 2]> {
    let (at, near) = if start {
        let i = samples.partition_point(|s| s.input.time < segment.start + 1. / CHECK_HZ);
        (samples.first()?, samples.get(i)?)
    } else {
        let i = samples.partition_point(|s| s.input.time <= segment.end - 1. / CHECK_HZ);
        (samples.last()?, samples.get(i.checked_sub(1)?)?)
    };
    let dt = near.input.time - at.input.time;
    if dt.abs() <= 1e-9 {
        return None;
    }
    let pose = |s: &Sample| {
        segment.at(
            &s.input.profile,
            s.input.time,
            s.angles[segment.limb],
            s.targets[segment.limb],
        )
    };
    let a = pose(at)?;
    let b = pose(near)?;
    Some([
        mul(sub(b.middle, a.middle), 1. / dt),
        mul(sub(b.end, a.end), 1. / dt),
    ])
}

fn impact_speeds(segment: &Segment, samples: &[Sample]) -> Option<[f64; 2]> {
    let mut speeds = [0_f64; 2];
    for (start, source) in [(true, segment.from.source), (false, segment.to.source)] {
        if source {
            let v = impact_velocity(segment, samples, start)?;
            for joint in 0..2 {
                speeds[joint] = speeds[joint].max(distance(v[joint], [0.; 3]));
            }
        }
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

fn refit(
    fitted: &Segment,
    samples: &[Sample],
    selected: &[Segment],
    all: &[usize],
    before: [f64; 2],
    range: std::ops::Range<usize>,
    scale: f64,
) -> Option<Segment> {
    let mut seed = fitted.clone();
    for v in &mut seed.parameters[range] {
        *v *= scale;
    }
    let initial = initial_constraints(&seed, samples, selected);
    let candidate = fit_segment(seed, samples, selected, &initial, None, false)?;
    better(candidate, fitted, before, samples, selected, all)
}

/// Revisit large detours after the opposite hand has its final path.
/// The coordinator owns this pass so slicing cannot change the result.
pub(super) fn ease_reaches(selected: &mut [Segment], sample: impl Fn(&Segment) -> Vec<Sample>) {
    let mut tried = 0;
    for index in 0..selected.len() {
        let s = &selected[index];
        if !s.to.source || s.parameters[0].abs() + s.parameters[1].abs() < 2. * PLANE_CORRECTION {
            continue;
        }
        let rows = sample(s);
        let last = rows.len() - 1;
        let l = s.limb;
        if rows[0].input.intended_pieces[l] == rows[last].input.intended_pieces[l] {
            continue;
        }
        let Some(before) = impact_speeds(s, &rows) else {
            continue;
        };
        let all: Vec<_> = (0..rows.len()).collect();
        let replacement = if !s.from.source {
            if before[0] < TRANSFER_SPEED {
                continue;
            }
            refit(s, &rows, selected, &all, before, 0..8, 0.2)
        } else {
            // Compare with the original curve before either arm detoured.
            let close = before[0].hypot(before[1]) >= TRANSFER_SPEED
                && rows.iter().any(|r| {
                    !r.input.close_tool_approach
                        && clearance::tool_pair_clearance(
                            &r.input.profile,
                            &r.hands[0],
                            &r.hands[1],
                        ) < posture::MARGIN
                });
            let costly = s.end - s.start > crate::motion::transfer::MAX_HAND_TRANSITION
                && motion_cost(&rows, &all, s, selected) > original_motion_cost(&rows, &[], l);
            if !close && !costly {
                continue;
            }
            // Use the earlier hand only to seed the optimizer. The fit
            // must pass all physical gates against the settled peer and
            // improve both impact speeds and dense motion cost.
            [last / 2, 4 * last / 5]
                .into_iter()
                .filter_map(|i| {
                    let parameters = seed_from_hand(s, &rows[i], &rows[i].hands[l])?;
                    let seed = Segment {
                        parameters,
                        ..s.clone()
                    };
                    let initial = initial_constraints(&seed, &rows, selected);
                    let fit = fit_segment(seed, &rows, selected, &initial, Some(i), false)?;
                    better(fit, s, before, &rows, selected, &all)
                })
                .min_by(|a, b| {
                    let cost = |fit| motion_cost(&rows, &all, fit, selected);
                    cost(a).total_cmp(&cost(b))
                })
        };
        if let Some(fit) = replacement {
            selected[index] = fit;
        }
        tried += 1;
        if tried == 64 {
            break;
        }
    }
}
// The plane offset is weight * (p0 + skew * p1). At the shared hit
// skew goes from +1 to -1 and the weight derivative changes sign.
// Large same-signed offsets on those two sides therefore reverse the
// elbow even if neither phase alone reaches the fast-transfer trigger.
fn reverses_plane(incoming: &[f64; 8], outgoing: &[f64; 8]) -> bool {
    let a = incoming[0] + incoming[1];
    let b = outgoing[0] - outgoing[1];
    a * b > 0. && a.abs().min(b.abs()) >= 2. * PLANE_CORRECTION
}

// On a rigid forearm a large change of twist can compound a reversal of
// the elbow plane. The exit alone may be slow enough to pass the usual
// speed gate. Check the two signed velocities at their shared impact.
fn reverses_twist(a: &[f64; 8], b: &[f64; 8]) -> bool {
    let incoming = a[2] + a[3];
    let outgoing = b[2] - b[3];
    incoming * outgoing > 0.
        && incoming.abs().min(outgoing.abs()) >= 1.
        && a[4..].iter().chain(&b[4..]).all(|v| *v == 0.)
}

fn ease_rigid_pair(
    pair: [&Segment; 2],
    samples: &[Vec<Sample>; 2],
    selected: &[Segment],
) -> Option<[Segment; 2]> {
    let jump = |[a, b]: [&Segment; 2]| {
        let v = impact_velocity(a, &samples[0], false)?;
        let w = impact_velocity(b, &samples[1], true)?;
        Some([distance(v[0], w[0]), distance(v[1], w[1])])
    };
    let before = jump(pair)?;
    if before[0] < 4. || before[1] < 3. {
        return None;
    }
    let relax = |index: usize| {
        let s = pair[index];
        let rows = &samples[index];
        let speeds = impact_speeds(s, rows)?;
        let all: Vec<_> = (0..rows.len()).collect();
        // Keep most of the clearance detour first. If infeasible, preserve
        // the bend plane in the seed and release the twist independently.
        refit(s, rows, selected, &all, speeds, 0..4, 0.75)
            .or_else(|| refit(s, rows, selected, &all, speeds, 2..4, 0.65))
    };
    let candidate = [relax(0)?, relax(1)?];
    let after = jump(candidate.each_ref())?;
    (after[0] < before[0] && after[1] < before[1]).then_some(candidate)
}

pub(super) fn ease_reversals(selected: &mut [Segment], sample: impl Fn(&Segment) -> Vec<Sample>) {
    for i in 1..selected.len() {
        let (a, b) = (&selected[i - 1], &selected[i]);
        if a.limb != b.limb
            || a.end != b.start
            || !(a.from.source && a.to.source && b.from.source && b.to.source)
            || !reverses_plane(&a.parameters, &b.parameters)
        {
            continue;
        }
        if reverses_twist(&a.parameters, &b.parameters) {
            if let Some(pair) = ease_rigid_pair([a, b], &[sample(a), sample(b)], selected) {
                [selected[i - 1], selected[i]] = pair;
                continue;
            }
        }
        let ease = |s: &Segment| {
            let samples = sample(s);
            let speeds = impact_speeds(s, &samples)?;
            if speeds[0] < 3. {
                return None;
            }
            let all: Vec<_> = (0..samples.len()).collect();
            refit(s, &samples, selected, &all, speeds, 0..4, 0.5)
        };
        // They share only the immutable endpoint. Validate against the
        // already chosen opposite arm, and replace both or neither.
        if let Some(pair) = ease(a).and_then(|a| ease(b).map(|b| [a, b])) {
            [selected[i - 1], selected[i]] = pair;
        }
    }
}

/// Relax corrections in the seed, then solve all degrees of freedom
/// again with both endpoints locked.
pub(super) fn relax_transfer(
    fitted: &Segment,
    samples: &[Sample],
    selected: &[Segment],
    all: &[usize],
) -> Option<Segment> {
    let plane = fitted.parameters[0].abs() + fitted.parameters[1].abs();
    let flex = &fitted.parameters[4..];
    let wrist_only = plane < PLANE_CORRECTION;
    if !fitted.to.source || (wrist_only && !flex.iter().any(|v| v.abs() >= 0.3)) {
        return None;
    }
    let before = impact_speeds(fitted, samples)?;
    let retry = |range, scale| refit(fitted, samples, selected, all, before, range, scale);
    if !fitted.from.source {
        // A free approach has only one impact. Start near neutral when
        // both the arm and the wrist have been wound up for that impact.
        return if before[0].min(before[1]) >= TRANSFER_SPEED
            && flex.iter().any(|v| v.abs() >= STRONG_FLEX)
        {
            retry(0..8, 0.05)
        } else {
            None
        };
    }
    if wrist_only {
        // A nearly stationary elbow can hide a sharp wrist-only return.
        let [elbow, wrist] = before;
        return if wrist >= 1.25 && wrist > 4. * elbow {
            retry(0..8, 0.2)
        } else {
            None
        };
    }
    let first = retry_transfer(before, flex, retry);
    // A transfer can become elbow-led after the first correction. Test
    // the resulting stroke, including its remaining wrist flex, once.
    let stroke = first.as_ref().unwrap_or(fitted);
    if (stroke.parameters[0] - stroke.parameters[1]).abs() >= 2. * PLANE_CORRECTION
        && stroke.parameters[4..].iter().any(|&v| v != 0.)
    {
        // Do not hide a reversal at the shared hit by fixing just the
        // outgoing phase. The paired pass needs both original turns.
        if selected.iter().rev().any(|prev| {
            prev.limb == stroke.limb
                && prev.end == stroke.start
                && prev.from.source
                && prev.to.source
                && reverses_plane(&prev.parameters, &stroke.parameters)
        }) {
            return first;
        }
        if let Some(peaks) = impact_speeds(stroke, samples) {
            if peaks[0] >= 3. && peaks[1] < 0.75 * peaks[0] {
                return refit(stroke, samples, selected, all, peaks, 0..8, 0.5).or(first);
            }
        }
    }
    first
}

#[test]
fn paired_elbow_seed_uses_the_two_sides_of_the_same_impact() {
    let incoming = [0.3, 0.25, 0., 0., 0., 0., 0., 0.];
    let outgoing = [0.3, -0.25, 0., 0., 0., 0., 0., 0.];
    assert!(reverses_plane(&incoming, &outgoing));
    assert!(!reverses_plane(&outgoing, &incoming));
    assert!(!reverses_plane(&incoming, &outgoing.map(|v| -v)));
    assert!(!reverses_plane(&incoming, &outgoing.map(|v| 0.5 * v)));
}

#[test]
fn rigid_twist_uses_opposite_skew_signs_and_skips_existing_wrist_flex() {
    let mut a = [0., 0., 0.3, 0.8, 0., 0., 0., 0.];
    let b = [0., 0., 0.3, -0.8, 0., 0., 0., 0.];
    assert!(reverses_twist(&a, &b));
    assert!(!reverses_twist(&b, &a));
    assert!(!reverses_twist(&a, &b.map(|v| -v)));
    a[6] = 0.1;
    assert!(!reverses_twist(&a, &b));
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
