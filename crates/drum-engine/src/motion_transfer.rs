//! Bounded clearance guidance for travel between distinct contact surfaces.
//! This shapes the raw tip path; the whole-tool equipment query remains the
//! authority. A tip arc alone does not certify the wrist, shaft or elbow route.
use super::{distance, Vec3, MAX_TIP_SPEED};
use crate::equipment::{box_world_half_extents, EquipmentBox};

pub(super) const MAX_HAND_REBOUND: f64 = 0.11;
pub(crate) const MAX_HAND_TRANSITION: f64 = 0.65;
const READY_CLEARANCE: f64 = 0.035;
const MAX_ARCH_HEIGHT: f64 = 0.20;
const CORRIDOR_MARGIN: f64 = 0.008;
const TOP_MARGIN: f64 = 0.012;
// max |d/du (16 u² (1-u)²)| = 16 / (3 sqrt(3)) < 3.08.
const ARCH_SLOPE_BOUND: f64 = 3.08;

/// Distance-owned lower bound for a free hand transition. It preserves the
/// existing preparation/recovery floors and the 0.65 s transition cap.
pub(crate) fn hand_transition_duration(distance: f64, minimum: f64) -> f64 {
    (distance / 2.5).clamp(minimum, MAX_HAND_TRANSITION)
}

/// Use spare time to settle gently without consuming the next preparation.
/// Tight gaps keep the existing lower bound; their caller connects contacts
/// directly instead of inserting an unfinished ready-pose recovery.
pub(crate) fn settling_duration(distance: f64, available: f64) -> f64 {
    hand_transition_duration(distance, 0.18)
        .max(available.max(0.) * 0.5)
        .min(MAX_HAND_TRANSITION)
}

/// Allocate only this hand's slack. The opposite hand may be keeping time
/// throughout the gap. Both the solver and the evaluator use these windows.
/// Each leg supplies (travel in metres, seconds before reaching a cue).
pub(super) fn hand_windows(
    gap: f64,
    approach: Option<(f64, f64)>,
    return_leg: Option<(f64, f64)>,
) -> (f64, f64) {
    // Budget less discretionary travel between two strikes than at an
    // open end of the phrase. Never shorten the distance-owned minimum.
    let limit = if approach.is_some() && return_leg.is_some() {
        0.60
    } else {
        MAX_HAND_TRANSITION
    };
    let leg = |segment: Option<(f64, f64)>, floor: f64| {
        let Some((distance, clear)) = segment else {
            return (0., 0.);
        };
        let base = hand_transition_duration(distance, floor);
        // A wrist-only tap needs no extra transport. For a longer reach,
        // start earlier and let the arm follow the rebound back to ready.
        let desired = floor + 0.65 * (distance - 0.06).max(0.);
        (base, (desired.min(clear).min(limit) - base).max(0.))
    };
    let (prep, early) = leg(approach, 0.22);
    let (recovery, late) = leg(return_leg, 0.18);
    // Leave a real hold between legs. Never turn a separated stroke into
    // a direct transfer by spending all of its spare time on travel.
    let spare = (gap - prep - recovery - 0.12).max(0.);
    let scale = if early + late > 0. {
        (0.85 * spare / (early + late)).min(1.)
    } else {
        0.
    };
    (prep + early * scale, recovery + late * scale)
}

/// Time the wrist from the immutable strike, independently of arm travel.
/// Meet the smooth return at the apex with zero speed, then ease to rest.
pub(super) fn ready_pulse(from_impact: f64, duration: f64, apex: f64) -> f64 {
    if from_impact <= apex {
        (std::f64::consts::FRAC_PI_2 * from_impact / apex).sin()
    } else {
        super::smooth((duration - from_impact) / (duration - apex))
    }
}

fn in_box(point: Vec3, body: &EquipmentBox) -> bool {
    let extents = box_world_half_extents(body);
    (0..3).all(|axis| (point[axis] - body.center[axis]).abs() <= extents[axis] + CORRIDOR_MARGIN)
}

fn box_interval(a: Vec3, b: Vec3, body: &EquipmentBox) -> Option<(f64, f64)> {
    box_interval_bounds(a, b, body.center, box_world_half_extents(body))
}

fn box_interval_bounds(a: Vec3, b: Vec3, center: Vec3, half_extents: Vec3) -> Option<(f64, f64)> {
    let (mut enter, mut leave) = (0_f64, 1_f64);
    for axis in 0..3 {
        let delta = b[axis] - a[axis];
        let extent = half_extents[axis] + CORRIDOR_MARGIN;
        if delta.abs() < 1e-9 {
            if (a[axis] - center[axis]).abs() >= extent {
                return None;
            }
        } else {
            let near = (center[axis] - extent - a[axis]) / delta;
            let far = (center[axis] + extent - a[axis]) / delta;
            enter = enter.max(near.min(far));
            leave = leave.min(near.max(far));
        }
    }
    (enter < leave).then_some((enter, leave))
}

fn crosses_body(a: Vec3, b: Vec3, body: &EquipmentBox, kit: &[crate::model::KitPiece]) -> bool {
    if box_interval(a, b, body).is_none() {
        return false;
    }
    // A vertical tom rebound can pass the empty corner of a cymbal's
    // enclosing box. Every rotated ring lies inside a sphere about the
    // spindle. Use its horizontal footprint only to reject false positives.
    // The shaft, hardware and swept instrument checks still run as usual.
    let Some((profile, origin, scale)) = kit
        .iter()
        .find(|piece| piece.id == body.piece_id)
        .and_then(crate::contact::radial_frame)
    else {
        return true;
    };
    let radius = profile
        .points
        .iter()
        .map(|p| p[0].hypot(p[1]))
        .fold(0., f64::max);
    let (dx, dz) = (b[0] - a[0], b[2] - a[2]);
    let (x, z) = (origin[0] - a[0], origin[2] - a[2]);
    let t = ((x * dx + z * dz) / (dx * dx + dz * dz).max(1e-18)).clamp(0., 1.);
    (x - dx * t).hypot(z - dz * t) <= radius * scale + CORRIDOR_MARGIN
}

/// Optional complete tip route around the edge of a higher contact surface.
/// Selection depends only on immutable endpoints, duration and equipment; phase
/// merely evaluates the selected two-leg C1 path. It already contains clearance
/// travel, so callers must not add another arch or project its points afterward.
/// Endpoint boxes contain intended surface contacts; the final whole-tool query
/// still checks those surfaces, the shaft and every support without exemptions.
pub(super) fn clearance_waypoint(
    a: Vec3,
    b: Vec3,
    phase: f64,
    duration: f64,
    same_target: bool,
    bodies: &[EquipmentBox],
    kit: &[crate::model::KitPiece],
) -> Option<Vec3> {
    if same_target || (a[1] - b[1]).abs() < TOP_MARGIN {
        return None;
    }
    let (lower, upper) = if a[1] < b[1] { (a, b) } else { (b, a) };
    let mut best: Option<(f64, Vec3)> = None;
    for body in bodies {
        let extents = box_world_half_extents(body);
        let bottom = body.center[1] - extents[1];
        let top = body.center[1] + extents[1];
        if lower[1] >= bottom - TOP_MARGIN
            || upper[1] < bottom - TOP_MARGIN
            || upper[1] > top + TOP_MARGIN
            || [0, 2].into_iter().any(|axis| {
                (upper[axis] - body.center[axis]).abs() > extents[axis] + CORRIDOR_MARGIN
            })
        {
            continue;
        }
        let height = upper[1].max(top + TOP_MARGIN);
        if height - upper[1] > MAX_ARCH_HEIGHT {
            continue;
        }
        for axis in [0, 2] {
            for sign in [-1., 1.] {
                let edge = body.center[axis] + sign * (extents[axis] + CORRIDOR_MARGIN);
                let inside = (sign * (edge - lower[axis])).max(0.);
                // Leave the footprint before rising to its underside. This
                // also handles a floor tom sitting slightly beneath a ride.
                let offset = inside * (height - lower[1]) / (bottom - TOP_MARGIN - lower[1]);
                let mut corner = [lower[0], height, lower[2]];
                corner[axis] += sign * offset;
                let outside = sign * (lower[axis] - edge);
                if outside > 2. * extents[axis]
                    && bodies.iter().any(|source| {
                        let half = box_world_half_extents(source);
                        (lower[1] - source.center[1] - half[1]).abs() <= TOP_MARGIN
                            && [0, 2].into_iter().all(|i| {
                                (lower[i] - source.center[i]).abs() <= half[i] + CORRIDOR_MARGIN
                            })
                    })
                {
                    // Starting over a full body width beyond the rim leaves room
                    // for a lateral approach. Reach clearance height at the rim
                    // instead of lifting vertically
                    // over the departure contact before starting lateral travel.
                    let fraction = (edge - lower[axis]) / (upper[axis] - lower[axis]);
                    if !fraction.is_finite() || !(0.0..1.0).contains(&fraction) {
                        continue;
                    }
                    corner = super::lerp(lower, upper, fraction);
                    corner[axis] = edge;
                    corner[1] = height;
                }
                let length = distance(a, corner) + distance(corner, b);
                if 1.5 * length > MAX_TIP_SPEED * duration
                    || best.is_some_and(|(old, _)| length >= old)
                    || bodies.iter().any(|obstacle| {
                        in_box(corner, obstacle)
                            || [(a, corner), (corner, b)].into_iter().any(|(from, to)| {
                                !in_box(from, obstacle)
                                    && !in_box(to, obstacle)
                                    && crosses_body(from, to, obstacle, kit)
                            })
                    })
                {
                    continue;
                }
                best = Some((length, corner));
            }
        }
    }
    let (length, corner) = best?;
    let split = distance(a, corner) / length;
    let phase = phase.clamp(0., 1.);
    Some(if phase <= split {
        super::lerp(a, corner, super::smooth(phase / split))
    } else {
        super::lerp(corner, b, super::smooth((phase - split) / (1. - split)))
    })
}

/// Retain the authored stroke lift and add only a bounded, smooth travel arch.
/// The extra guide uses the remaining chord-speed budget. Whole-tool routing and
/// equipment correction still require sampled velocity checks;
/// the planner's endpoint speed limit is not a full-trajectory certificate.
pub(super) fn lift(
    a: Vec3,
    b: Vec3,
    phase: f64,
    stroke_lift: f64,
    duration: f64,
    same_target: bool,
    bodies: &[EquipmentBox],
) -> f64 {
    let distinct = !same_target && (b[0] - a[0]).hypot(b[2] - a[2]) >= 1e-6;
    let mut height = a[1].max(b[1]) + READY_CLEARANCE;
    let mut crossing_amplitude = 0_f64;
    let mut ceiling = f64::INFINITY;
    for body in bodies {
        let extents = box_world_half_extents(body);
        let top = body.center[1] + extents[1];
        let bottom = body.center[1] - extents[1];
        // Only the tip's bounded travel corridor informs this guide. This is
        // not an obstacle exemption: the final whole-tool query keeps every
        // body, including equipment above this corridor and all support rods.
        if top < a[1].min(b[1]) || bottom > a[1].max(b[1]) + MAX_ARCH_HEIGHT {
            continue;
        }
        let mut enter = 0_f64;
        let mut leave = 1_f64;
        for axis in [0, 2] {
            let delta = b[axis] - a[axis];
            let extent = extents[axis] + CORRIDOR_MARGIN;
            if delta.abs() < 1e-9 {
                if (a[axis] - body.center[axis]).abs() > extent {
                    leave = -1.;
                }
            } else {
                let near = (body.center[axis] - extent - a[axis]) / delta;
                let far = (body.center[axis] + extent - a[axis]) / delta;
                enter = enter.max(near.min(far));
                leave = leave.min(near.max(far));
            }
        }
        if enter <= leave {
            // Keep a route that passes below an overhead surface. Test height
            // at this body's XZ entry/exit, not at remote route endpoints: a
            // high crash can descend below the other crash before reaching it.
            // Vaulting every nearby body instead lifts that safe chord into it.
            let corridor_height = [enter, leave]
                .map(|weight| a[1] + (b[1] - a[1]) * weight)
                .into_iter()
                .fold(f64::NEG_INFINITY, f64::max);
            let room = bottom - TOP_MARGIN - corridor_height;
            if room > 0. {
                // Anchor the optional arch to the higher contact, independent
                // of where the edge projects onto a sloping transfer. Keep
                // room for one normal rebound if it fits locally. A tighter
                // local underpass always wins, including beneath a high start.
                let at_high_end = bottom - TOP_MARGIN - a[1].max(b[1]);
                ceiling = ceiling.min(room).min(at_high_end.max(MAX_HAND_REBOUND));
                continue;
            }
            height = height.max(top + TOP_MARGIN);
            // The tip follows smoothstep in XZ, not linear time. Clearing the
            // obstacle only at the arch's midpoint can still enter its near
            // wall below the head. Size the same bounded arch at both corridor
            // boundaries, converted back to stroke phase. Endpoint boundaries
            // remain exact source contacts; the whole-tool query still owns
            // acceptance there and throughout the path.
            for weight in [enter, leave] {
                if weight > 0. && weight < 1. {
                    let u = 0.5 - ((1. - 2. * weight).asin() / 3.).sin();
                    let arch = 16. * u.powi(2) * (1. - u).powi(2);
                    let y = a[1] + (b[1] - a[1]) * weight;
                    crossing_amplitude = crossing_amplitude.max((top + TOP_MARGIN - y) / arch);
                }
            }
        }
    }
    // Smoothstep's chord derivative is at most 1.5. Do not make an already
    // rapid transfer longer merely to reach an ideal clearance height.
    let budget = ((MAX_TIP_SPEED * duration - 1.5 * distance(a, b)).max(0.) / ARCH_SLOPE_BOUND)
        .min(MAX_ARCH_HEIGHT);
    let amplitude = (height - 0.5 * (a[1] + b[1]))
        .max(crossing_amplitude)
        .clamp(0., budget);
    let u = phase.clamp(0., 1.);
    let arch = 16. * u.powi(2) * (1. - u).powi(2);
    let requested = if distinct {
        stroke_lift.max(amplitude * arch)
    } else {
        stroke_lift
    };
    if ceiling.is_finite() {
        // Smooth compression preserves zero lift and does not introduce a hard
        // velocity corner when the rebound meets the corridor ceiling.
        ceiling * (requested / ceiling).tanh()
    } else {
        requested
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hand_travel_borrows_only_unused_time_and_leaves_room_for_cues() {
        let reach = Some((0.50, 0.65));
        let (prep, recovery) = hand_windows(1.5, reach, reach);
        assert!(prep > 0.45 && recovery > 0.41);
        assert_eq!(hand_windows(0.40, reach, reach), (0.22, 0.20));
        let (prep, recovery) = hand_windows(0.6, reach, reach);
        assert!(prep > 0.22 && recovery > 0.20 && prep + recovery < 0.50);
        let (prep, recovery) = hand_windows(1.5, Some((0.5, 0.28)), Some((0.5, 0.32)));
        assert_eq!((prep, recovery), (0.28, 0.32));
        assert_eq!(hand_windows(2., Some((1., 2.)), None), (0.65, 0.));
        assert_eq!(hand_windows(2., None, Some((1., 2.))), (0., 0.65));
        let far = Some((1., 2.));
        assert_eq!(hand_windows(2., far, far), (0.60, 0.60));
        let capped = Some((2., 2.));
        assert_eq!(hand_windows(2., capped, capped), (0.65, 0.65));
    }

    #[test]
    fn longer_ready_travel_keeps_the_wrist_attack_and_eases_into_the_hold() {
        for apex in [0.09, 0.11] {
            for duration in [0.30, 0.44, 0.65] {
                let pulse = |dt| ready_pulse(dt, duration, apex);
                assert_eq!(pulse(0.), 0.);
                assert_eq!(pulse(duration), 0.);
                assert!((pulse(apex) - 1.).abs() < 1e-12);
                assert!((pulse(0.04) - ready_pulse(0.04, 2. * apex, apex)).abs() < 1e-12);
                assert!(pulse(duration - 1e-6) < 1e-9);
                assert!((pulse(apex - 1e-6) - pulse(apex + 1e-6)).abs() < 1e-9);
            }
        }
    }
    fn body(center: Vec3, half_extents: Vec3) -> EquipmentBox {
        EquipmentBox {
            piece_id: "independent-obstacle".into(),
            center,
            half_extents,
            rotation: None,
            kind: "body",
        }
    }
    fn point(a: Vec3, b: Vec3, u: f64, duration: f64, bodies: &[EquipmentBox]) -> Vec3 {
        let mut p = super::super::lerp(a, b, super::super::smooth(u));
        p[1] += lift(a, b, u, 0., duration, false, bodies);
        p
    }
    #[test]
    fn a_radial_surface_releases_empty_box_corners_but_blocks_a_chord() {
        let mut ride = crate::model::default_kit()
            .into_iter()
            .find(|p| p.instrument == crate::model::Instrument::Ride)
            .unwrap();
        ride.geometry = Some(crate::equipment::local_geometry(&ride));
        let bounds = crate::equipment::body(&ride).unwrap();
        let [x, y, z] = bounds.center;
        let edge = ride.radius * 0.85;
        let from = [x - edge, y - 0.3, z - edge];
        let to = [x - edge, y + 0.3, z - edge];
        assert!(crosses_body(from, to, &bounds, &[]));
        let kit = [ride];
        assert!(!crosses_body(from, to, &bounds, &kit));
        assert!(!crosses_body(to, from, &bounds, &kit));
        // Both ends are outside the disk but the chord crosses its centre.
        assert!(crosses_body(
            from,
            [x + edge, y + 0.3, z + edge],
            &bounds,
            &kit
        ));
        let rim = x + kit[0].radius + 0.5 * CORRIDOR_MARGIN;
        assert!(crosses_body(
            [rim, y - 0.3, z],
            [rim, y + 0.3, z],
            &bounds,
            &kit
        ));
    }
    #[test]
    fn oriented_bodies_keep_conservative_world_space_transfer_guides() {
        let q = [(0.4_f64).sin(), 0., 0., (0.4_f64).cos()];
        let mut oriented = body([0.1, 1.2, 0.3], [0.12, 0.04, 0.25]);
        oriented.rotation = Some(q);
        let bounds = body(oriented.center, box_world_half_extents(&oriented));
        // The broad guide encloses every oriented corner. It may discourage
        // an empty AABB corner, but cannot certify clearance inside real metal.
        for x in [-1., 1.] {
            for y in [-1., 1.] {
                for z in [-1., 1.] {
                    let local = [x * 0.12, y * 0.04, z * 0.25];
                    let point = super::super::add(crate::rig::rotate(q, local), oriented.center);
                    assert!(in_box(point, &oriented));
                }
            }
        }
        let a = [-0.4, 0.8, 0.2];
        let b = [0.4, 1.25, 0.35];
        for step in 0..=20 {
            let u = step as f64 / 20.;
            assert_eq!(
                lift(a, b, u, 0.04, 0.5, false, &[oriented.clone()]),
                lift(a, b, u, 0.04, 0.5, false, std::slice::from_ref(&bounds)),
            );
            assert_eq!(
                clearance_waypoint(a, b, u, 0.5, false, &[oriented.clone()], &[]),
                clearance_waypoint(a, b, u, 0.5, false, std::slice::from_ref(&bounds), &[]),
            );
        }
    }
    #[test]
    fn single_corner_leaves_a_cymbal_footprint_before_rising_to_its_contact() {
        let a = [0., 0.8, 0.48];
        let b = [0., 1.2, 0.7];
        let bodies = [body([0., 1.15, 0.7], [0.3, 0.05, 0.25])];
        let duration = 0.25;
        let mut previous = a;
        for step in 0..=1000 {
            let u = step as f64 / 1000.;
            let point = clearance_waypoint(a, b, u, duration, false, &bodies, &[]).unwrap();
            let reverse = clearance_waypoint(b, a, 1. - u, duration, false, &bodies, &[]).unwrap();
            assert!(distance(point, reverse) < 1e-12);
            // The rendered flat upper surface is an intended contact only at
            // the endpoint. Interior travel must stay outside the solid plate.
            assert!(
                point[0].abs() >= 0.3
                    || (point[2] - 0.7).abs() >= 0.25
                    || point[1] <= 1.10
                    || point[1] >= 1.20 - 1e-12,
                "crossed cymbal: {point:?}"
            );
            if step > 0 {
                assert!(distance(previous, point) * 1000. / duration <= MAX_TIP_SPEED + 1e-8);
            }
            previous = point;
        }
        assert_eq!(
            clearance_waypoint(a, b, 0., duration, false, &bodies, &[]),
            Some(a)
        );
        assert_eq!(
            clearance_waypoint(a, b, 1., duration, false, &bodies, &[]),
            Some(b)
        );
        assert!(clearance_waypoint(a, b, 0.5, 0.01, false, &bodies, &[]).is_none());
        assert!(clearance_waypoint(a, b, 0.5, duration, true, &bodies, &[]).is_none());
    }
    #[test]
    fn long_approach_travels_toward_rim_during_the_ascent() {
        let a = [-0.6, 0.8, 0.4];
        let b = [0.4, 1.0, 0.4];
        let bodies = [
            body([0.4, 0.98, 0.4], [0.16, 0.02, 0.16]),
            body([-0.6, 0.7, 0.4], [0.16, 0.1, 0.16]),
        ];
        let point = clearance_waypoint(a, b, 0.2, 0.5, false, &bodies, &[]).unwrap();
        assert!(point[0] - a[0] > point[1] - a[1]);
        for step in 0..=120 {
            let u = step as f64 / 120.;
            let p = clearance_waypoint(a, b, u, 0.5, false, &bodies, &[]).unwrap();
            if p[0] >= 0.24 {
                assert!(p[1] >= 1.0 - 1e-12);
            }
            let reverse = clearance_waypoint(b, a, 1. - u, 0.5, false, &bodies, &[]).unwrap();
            assert!(distance(p, reverse) < 1e-12);
        }
    }

    #[test]
    fn clears_an_intervening_body_without_moving_either_contact() {
        let a = [-0.3, 1., 0.];
        let b = [0.3, 1., 0.];
        let bodies = [body([0., 0.94, 0.], [0.10, 0.10, 0.10])];
        assert_eq!(point(a, b, 0., 0.5, &bodies), a);
        assert_eq!(point(a, b, 1., 0.5, &bodies), b);
        for step in 0..=240 {
            let u = step as f64 / 240.;
            let p = point(a, b, u, 0.5, &bodies);
            if p[0].abs() <= 0.10 {
                assert!(p[1] > 1.042, "obstacle crossing at {p:?}");
            }
        }
    }
    #[test]
    fn high_to_low_transfer_recovers_above_source_before_descending() {
        let a = [-0.3, 1.2, 0.];
        let b = [0.3, 0.9, 0.];
        assert!(point(a, b, 0.2, 0.5, &[])[1] > a[1]);
        assert!(point(a, b, 0.5, 0.5, &[])[1] > a[1]);
        assert_eq!(point(a, b, 1., 0.5, &[]), b);
    }
    #[test]
    fn off_center_obstacle_is_cleared_when_the_tip_enters_its_corridor() {
        // The old midpoint-only arch passed the middle of this route but
        // struck the near wall of the obstacle in either travel direction.
        let endpoints = [[-0.3, 1., 0.], [0.3, 1., 0.]];
        let bodies = [body([-0.18, 1., 0.], [0.03, 0.05, 0.05])];
        for (a, b) in [(endpoints[0], endpoints[1]), (endpoints[1], endpoints[0])] {
            assert_eq!(point(a, b, 0., 0.5, &bodies), a);
            assert_eq!(point(a, b, 1., 0.5, &bodies), b);
            let mut crossed = false;
            for step in 0..=1000 {
                let p = point(a, b, step as f64 / 1000., 0.5, &bodies);
                if (p[0] + 0.18).abs() <= 0.03 + CORRIDOR_MARGIN {
                    crossed = true;
                    assert!(p[1] >= 1.05 + TOP_MARGIN - 1e-10, "wall crossing: {p:?}");
                }
            }
            assert!(crossed);
        }
    }
    #[test]
    fn overhead_surface_keeps_tom_transfer_and_same_surface_rebound_below_it() {
        let bodies = [body([0.15, 1.15, 0.], [0.25, 0.05, 0.25])];
        let a = [0., 1.03, 0.];
        let b = [0.3, 0.82, 0.];
        for (a, b, same) in [(a, b, false), (b, a, false), (a, a, true)] {
            for step in 0..=1000 {
                let u = step as f64 / 1000.;
                let rebound = 0.11 * (std::f64::consts::PI * u).sin();
                let clearance_lift = lift(a, b, u, rebound, 0.25, same, &bodies);
                let y = a[1] + (b[1] - a[1]) * super::super::smooth(u) + clearance_lift;
                assert!(y < 1.10 - TOP_MARGIN + 1e-10, "overhead crossing: {y}");
                assert!(clearance_lift >= 0.);
            }
            assert_eq!(lift(a, b, 0., 0., 0.25, same, &bodies), 0.);
            assert_eq!(lift(a, b, 1., 0., 0.25, same, &bodies), 0.);
        }
    }
    #[test]
    fn sloping_underpass_keeps_the_same_arc_when_a_clear_edge_moves() {
        let high = [-0.28, 1.12, 0.84];
        let low = [0.46, 0.84, 0.56];
        let lid = |x| body([x, 1.18, 0.56], [0.16, 0.03, 0.18]);
        for (a, b) in [(high, low), (low, high)] {
            for step in 0..=120 {
                let u = step as f64 / 120.;
                let rebound = 0.08 * (std::f64::consts::PI * u).sin();
                let guided = |x| lift(a, b, u, rebound, 0.30, false, &[lid(x)]);
                let fixed = guided(0.48);
                for x in [0.46, 0.475, 0.485, 0.50] {
                    assert_eq!(guided(x), fixed, "edge at {x}, phase {u}");
                }
                assert!(fixed <= MAX_HAND_REBOUND);
                if (1..120).contains(&step) {
                    assert!(fixed > 0.);
                }
            }
            assert_eq!(point(a, b, 0., 0.30, &[lid(0.48)]), a);
            assert!(distance(point(a, b, 1., 0.30, &[lid(0.48)]), b) < 1e-12);
        }
    }

    #[test]
    fn a_tighter_local_underpass_still_limits_the_whole_transfer() {
        let high = [0., 1.11, 0.];
        let low = [0.6, 0.85, 0.];
        let far = body([0.6, 1.16, 0.], [0.12, 0.025, 0.1]);
        let near = body([0.10, 1.16, 0.], [0.12, 0.025, 0.1]);
        let guide = |bodies: &[EquipmentBox]| lift(high, low, 0.5, 0.08, 0.30, false, bodies);
        let local = guide(std::slice::from_ref(&near));
        assert!(local > 0. && local < 1.16 - 0.025 - TOP_MARGIN - high[1]);
        assert!(local < guide(std::slice::from_ref(&far)));
        assert_eq!(guide(&[near.clone(), far.clone()]), local);
        assert_eq!(guide(&[far, near]), local);
    }

    #[test]
    fn descending_crash_to_hat_keeps_the_underpass_reached_before_the_overhead_crash() {
        let a = [0.8, 1.4, 0.];
        let b = [-0.3, 0.8, 0.];
        let bodies = [body([-0.25, 1.1, 0.], [0.15, 0.05, 0.2])];
        for (a, b) in [(a, b), (b, a)] {
            for step in 0..=1000 {
                let u = step as f64 / 1000.;
                let mut point = super::super::lerp(a, b, super::super::smooth(u));
                point[1] += lift(
                    a,
                    b,
                    u,
                    0.11 * (std::f64::consts::PI * u).sin(),
                    0.5,
                    false,
                    &bodies,
                );
                if (point[0] + 0.25).abs() <= 0.15 + CORRIDOR_MARGIN {
                    assert!(point[1] < 1.05 - TOP_MARGIN, "overhead crossing: {point:?}");
                }
            }
        }
    }
    #[test]
    fn added_arch_obeys_its_duration_budget_and_preserves_same_surface_strokes() {
        let a = [-0.3, 1., 0.];
        let b = [0.3, 1., 0.];
        let bodies = [body([0., 1.05, 0.], [0.1, 0.15, 0.1])];
        for duration in [0.08, 0.125, 0.25, 0.5] {
            let mut previous = point(a, b, 0., duration, &bodies);
            for step in 1..=1000 {
                let u = step as f64 / 1000.;
                let next = point(a, b, u, duration, &bodies);
                assert!(distance(previous, next) * 1000. / duration <= MAX_TIP_SPEED + 1e-6);
                previous = next;
                let authored = (std::f64::consts::PI * u).sin() * 0.09;
                assert_eq!(lift(a, b, u, authored, duration, true, &bodies), authored);
            }
        }
        // An impossible-time chord gets no additional detour or timing shift.
        assert_eq!(lift(a, b, 0.5, 0., 0.02, false, &bodies), 0.);
    }
    #[test]
    fn remote_equipment_does_not_change_the_travel_guide() {
        let a = [-0.3, 1., 0.];
        let b = [0.3, 1., 0.];
        let bodies = [body([3., 1.1, 3.], [0.5, 0.5, 0.5])];
        assert_eq!(
            lift(a, b, 0.5, 0., 0.4, false, &bodies),
            lift(a, b, 0.5, 0., 0.4, false, &[])
        );
    }
}
