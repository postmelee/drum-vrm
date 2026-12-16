//! Conservative whole-segment queries against an authored surface of revolution.
//! A tangent plane at one contact cannot describe a cymbal's bell and bow.
use crate::{
    equipment::{EquipmentBox, RadialSurfaceProfile},
    model::Vec3,
    motion::sub,
    rig::rotate,
};

fn inverse(q: [f64; 4]) -> [f64; 4] {
    [-q[0], -q[1], -q[2], q[3]]
}

/// A separate zero-clearance certificate for a shoulder on the outer lip.
/// The signed proxy in `interval` may be negative at a true tangency because
/// it uses the steepest slope anywhere on the bell. Test even the tip cap here.
pub(super) fn shoulder_supported(tip: Vec3, butt: Vec3, profile: &RadialSurfaceProfile) -> bool {
    let [tip, butt] =
        [tip, butt].map(|p| rotate(inverse(profile.rotation), sub(p, profile.origin)));
    let axis = sub(butt, tip);
    let length = axis[0].hypot(axis[1]).hypot(axis[2]);
    let taper = &crate::stick_geometry::profile().terminal;
    let [back, width] = *taper.last().unwrap();
    if length <= back || axis[1] >= 0. {
        return false;
    }
    let mut start = tip;
    for pair in taper.windows(2) {
        let end = std::array::from_fn(|i| tip[i] + axis[i] * (pair[1][0] / length));
        if !supported_section(start, end, [pair[0][1], pair[1][1]], profile) {
            return false;
        }
        start = end;
    }
    supported_section(start, butt, [width; 2], profile)
}

fn supported_section(a: Vec3, b: Vec3, radii: [f64; 2], profile: &RadialSurfaceProfile) -> bool {
    let [rim, height] = *profile.points.last().unwrap();
    let [dx, dy, dz] = sub(b, a);
    let horizontal = dx * dx + dz * dz;
    if horizontal <= 1e-20 {
        return false;
    }
    // Every possible contact radius lies in the swept axis range expanded
    // on BOTH sides by the maximum radius of this section.
    let closest = (-(a[0] * dx + a[2] * dz) / horizontal).clamp(0., 1.);
    let width = radii[0].max(radii[1]);
    let low = ((a[0] + closest * dx).hypot(a[2] + closest * dz) - width).max(0.);
    if low > rim {
        return true;
    }
    let ra = a[0].hypot(a[2]);
    let rb = b[0].hypot(b[2]);
    let high = (ra.max(rb) + width).min(rim);
    let (p, radius) = if (ra - rim).abs() < (rb - rim).abs() {
        (a, ra)
    } else {
        (b, rb)
    };
    if radius <= 1e-10 {
        return false;
    }
    let radial = |v: Vec3| (v[0] * p[0] + v[2] * p[2]) / radius;
    let out = radial([dx, dy, dz]);
    if out <= 1e-10 {
        return false;
    }
    // Use the lip as the origin for projections onto the upward normal
    // perpendicular to the shaft. The lower support of a linear taper is
    // the lesser endpoint-ball support, including the butt end.
    let slope = -dy / out;
    let norm = slope.hypot(1.);
    let project = |r: f64, y: f64| (y - height + slope * (r - rim)) / norm;
    let bottom = (project(radial(a), a[1]) - radii[0]).min(project(radial(b), b[1]) - radii[1]);
    // At each radius the entire circular profile is below the radial maximum.
    // Its support is linear between knots, with a filled centre disk.
    let support = |r: f64| {
        let points = &profile.points;
        let i = points
            .partition_point(|p| p[0] < r)
            .clamp(1, points.len() - 1);
        let [a, b] = [points[i - 1], points[i]];
        let y = a[1] + (r - a[0]).clamp(0., b[0] - a[0]) * (b[1] - a[1]) / (b[0] - a[0]);
        project(r, y)
    };
    let top = profile
        .points
        .iter()
        .filter(|p| low <= p[0] && p[0] <= high)
        .map(|p| project(p[0], p[1]))
        .fold(support(low).max(support(high)), f64::max);
    bottom >= top - 1e-10 // same 0.1 nm coordinate allowance as the contact gate
}

/// A 1-Lipschitz lower bound on distance to the body below the declared upper
/// profile, clipped to the measured body box and outer profile radius. Filling
/// the centre hole and the space below the surface is deliberately conservative:
/// approaching a playing surface from underneath cannot become a valid strike.
#[cfg(test)]
fn point_bound(
    point: Vec3,
    body: &EquipmentBox,
    profile: &RadialSurfaceProfile,
    slope: f64,
) -> f64 {
    let local = rotate(inverse(profile.rotation), sub(point, profile.origin));
    let radius = local[0].hypot(local[2]);
    let points = &profile.points;
    let index = points
        .partition_point(|p| p[0] < radius)
        .clamp(1, points.len() - 1);
    let [a, b] = [points[index - 1], points[index]];
    let height = a[1] + (radius - a[0]).clamp(0., b[0] - a[0]) * (b[1] - a[1]) / (b[0] - a[0]);
    let relative = sub(point, body.center);
    let relative = body
        .rotation
        .map_or(relative, |q| rotate(inverse(q), relative));
    let box_bound = (0..3)
        .map(|axis| relative[axis].abs() - body.half_extents[axis])
        .fold(f64::NEG_INFINITY, f64::max);
    ((local[1] - height) / (1. + slope * slope).sqrt())
        .max(radius - points.last().unwrap()[0])
        .max(box_bound)
}

/// Lower bound for a tapered segment. Endpoint samples alone could miss a bow
/// crossing. Exact radial extrema and piecewise-profile maxima certify each
/// interval; long shafts above the bow usually pass without subdivision.
/// A finite subdivision budget returns an unresolved conservative bound; it
/// never converts an uncertain interval into clearance.
/// `required_clearance` is the caller's proof threshold, not extra geometry:
/// tangent contact needs zero, while a free obstacle needs its full margin.
pub(super) fn interval(
    start: Vec3,
    end: Vec3,
    radii: [f64; 2],
    body: &EquipmentBox,
    profile: &RadialSurfaceProfile,
    required_clearance: f64,
) -> f64 {
    let slope = profile
        .points
        .windows(2)
        .map(|p| ((p[1][1] - p[0][1]) / (p[1][0] - p[0][0])).abs())
        .fold(0., f64::max);
    let origin = profile.origin;
    let inverse_profile = inverse(profile.rotation);
    let local = [start, end].map(|point| rotate(inverse_profile, sub(point, origin)));
    let box_local = [start, end].map(|point| {
        let relative = sub(point, body.center);
        body.rotation
            .map_or(relative, |q| rotate(inverse(q), relative))
    });
    let norm = (1. + slope * slope).sqrt();
    let point = |ends: [Vec3; 2], t: f64| -> Vec3 {
        std::array::from_fn(|axis| ends[0][axis] + (ends[1][axis] - ends[0][axis]) * t)
    };
    let height = |radius: f64| {
        let points = &profile.points;
        let index = points
            .partition_point(|p| p[0] < radius)
            .clamp(1, points.len() - 1);
        let [a, b] = [points[index - 1], points[index]];
        a[1] + (radius - a[0]).clamp(0., b[0] - a[0]) * (b[1] - a[1]) / (b[0] - a[0])
    };
    let bound = |a: f64, b: f64| {
        let [p, q] = [point(local, a), point(local, b)];
        let dx = q[0] - p[0];
        let dz = q[2] - p[2];
        let length_squared = dx * dx + dz * dz;
        let closest = if length_squared > 1e-20 {
            (-(p[0] * dx + p[2] * dz) / length_squared).clamp(0., 1.)
        } else {
            0.
        };
        let low = (p[0] + dx * closest).hypot(p[2] + dz * closest);
        let high = p[0].hypot(p[2]).max(q[0].hypot(q[2]));
        let maximum_height = profile
            .points
            .iter()
            .filter(|point| point[0] >= low && point[0] <= high)
            .map(|point| point[1])
            .fold(height(low).max(height(high)), f64::max);
        let [pa, pb] = [point(box_local, a), point(box_local, b)];
        let box_bound = (0..3)
            .flat_map(|axis| {
                [-1., 1.]
                    .map(|sign| (sign * pa[axis]).min(sign * pb[axis]) - body.half_extents[axis])
            })
            .fold(f64::NEG_INFINITY, f64::max);
        let radius =
            (radii[0] + (radii[1] - radii[0]) * a).max(radii[0] + (radii[1] - radii[0]) * b);
        ((p[1].min(q[1]) - maximum_height) / norm)
            .max(low - profile.points.last().unwrap()[0])
            .max(box_bound)
            - radius
    };
    let mut pending = vec![(0., 1., 0_u8)];
    let mut minimum = f64::INFINITY;
    let mut visits = 0;
    while let Some((a, b, depth)) = pending.pop() {
        let lower = bound(a, b);
        visits += 1;
        if lower >= required_clearance
            || bound(a, a) <= required_clearance
            || bound(b, b) <= required_clearance
            || depth == 16
            || visits >= 256
        {
            minimum = minimum.min(lower);
            continue;
        }
        let mid = (a + b) * 0.5;
        pending.push((mid, b, depth + 1));
        pending.push((a, mid, depth + 1));
    }
    minimum
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> (EquipmentBox, RadialSurfaceProfile) {
        (
            EquipmentBox {
                piece_id: "cymbal".into(),
                center: [0., -0.02, 0.],
                half_extents: [0.25, 0.05, 0.25],
                rotation: None,
                kind: "body",
            },
            RadialSurfaceProfile {
                bell_radius: Some(0.06),
                origin: [0.; 3],
                rotation: [0., 0., 0., 1.],
                points: vec![
                    [0., 0.],
                    [0.03, 0.02],
                    [0.06, -0.005],
                    [0.20, -0.025],
                    [0.25, -0.03],
                ],
            },
        )
    }

    #[test]
    fn shoulder_tangency_certifies_only_intended_contact_and_preserves_the_margin() {
        let (body, profile) = fixture();
        let [back, width] = *crate::stick_geometry::profile().terminal.last().unwrap();
        let slope: f64 = 0.17;
        let offset = width / slope.hypot(1.);
        let shoulder = [0.25 + slope * offset, -0.03 + offset, 0.];
        // Oblique strike: the shaft is perpendicular to [slope, 1, 0].
        let d = [0.8, -0.8 * slope, 0.6];
        let at = |distance: f64| -> Vec3 {
            std::array::from_fn(|i| shoulder[i] + distance * d[i] / d[1].hypot(1.))
        };
        let tip = at(-back);
        let butt = at(0.32);
        assert!(interval(shoulder, butt, [width; 2], &body, &profile, 0.) < 0.);
        assert!(shoulder_supported(tip, butt, &profile));
        let surface = crate::equipment::Surface {
            center: [0.; 3],
            normal: [0., 1., 0.],
            radius: 0.25,
            radial_profile: Some(profile.clone()),
            motion: None,
        };
        let query = |t, b, required| {
            super::super::tapered_surface_clearance::<true>(b, t, &body, &surface, true, required)
        };
        assert_eq!(query(tip, butt, 0.), 0.);
        assert!(
            super::super::tapered_surface_clearance::<false>(butt, tip, &body, &surface, true, 0.)
                < 0.
        );
        assert!(query(tip, butt, 0.002) < 0.);
        let lower = |p| sub(p, [0., 0.00001, 0.]);
        assert!(!shoulder_supported(lower(tip), lower(butt), &profile));
        assert!(query(lower(tip), lower(butt), 0.) < 0.);

        let mut rotated = profile.clone();
        let q = [0.21_f64.sin(), 0., 0., 0.21_f64.cos()];
        rotated.rotation = q;
        rotated.origin = [0.5, 0.9, -0.1];
        let move_point = |p| crate::motion::add(rotate(q, p), rotated.origin);
        assert!(shoulder_supported(
            move_point(tip),
            move_point(butt),
            &rotated
        ));
        // A narrow interior peak defeats an outer-lip-only check. It lies
        // inside the otherwise exempt 20 mm terminal region.
        let mut peaked = profile;
        peaked.points.insert(4, [0.202, -0.010]);
        assert!(!shoulder_supported(tip, butt, &peaked));
    }

    #[test]
    fn rejects_bow_crossing_between_clear_segment_endpoints() {
        let (body, profile) = fixture();
        // Both ends are outside the disk; the centre crosses its raised bell.
        assert!(
            interval(
                [-0.3, 0.01, 0.],
                [0.3, 0.01, 0.],
                [0.003; 2],
                &body,
                &profile,
                0.,
            ) < 0.
        );
    }

    #[test]
    fn certifies_shaft_above_bow_without_extending_bell_tangent() {
        let (body, profile) = fixture();
        assert!(
            interval(
                [0.07, 0.015, 0.],
                [0.30, 0.005, 0.],
                [0.003, 0.006],
                &body,
                &profile,
                0.,
            ) > 0.
        );
        assert!(
            interval(
                [0.07, -0.03, 0.],
                [0.2, -0.035, 0.],
                [0.003; 2],
                &body,
                &profile,
                0.,
            ) < 0.
        );
    }

    #[test]
    fn refines_positive_rim_bound_until_the_requested_margin_is_proven() {
        let (body, profile) = fixture();
        // The low butt is far outside the disk, while the high tip passes near
        // its edge. The whole-interval radial bound is positive but too loose
        // to prove the free-obstacle margin; one plane need not bound both ends.
        let a = [-0.35, -0.14, -0.4];
        let b = [-0.247, 0.04, -0.07];
        let margin = 0.002;
        let tangent = interval(a, b, [0.006; 2], &body, &profile, 0.);
        let clear = interval(a, b, [0.006; 2], &body, &profile, margin);
        assert!(tangent > 0. && tangent < margin);
        assert!(
            clear >= margin,
            "ambiguous positive bound {tangent}: {clear}"
        );

        // An endpoint genuinely inside the required margin remains unresolved;
        // refining the proof threshold never exempts the tip or shrinks the tool.
        let close = interval(
            [-0.36, -0.03, 0.],
            [-0.25675, -0.03, 0.],
            [0.006; 2],
            &body,
            &profile,
            margin,
        );
        assert!(close >= 0. && close < margin);
        assert!(
            interval(
                [-0.36, -0.03, 0.],
                [-0.249, -0.03, 0.],
                [0.006; 2],
                &body,
                &profile,
                margin,
            ) < 0.
        );
    }

    #[test]
    fn bell_contact_cannot_exempt_a_later_bow_crossing() {
        let (mut body, mut profile) = fixture();
        body.half_extents = [0.26, 0.06, 0.26];
        profile.points = vec![
            [0.008, -0.004],
            [0.03048, 0.],
            [0.06096, -0.022],
            [0.2032, -0.038],
            [0.254, -0.044],
        ];
        let tip = [-0.02194422083, 0., -0.02115376024];
        let butt = [-0.09499178237, -0.10595165694, -0.41569564666];
        // A bow crossing over 120 mm from the tip is outside the intended
        // terminal contact region, regardless of the tangent at the bell.
        let start = std::array::from_fn(|axis| tip[axis] + (butt[axis] - tip[axis]) * 0.07);
        assert!(interval(start, butt, [0.003, 0.006], &body, &profile, 0.) < 0.);
    }

    #[test]
    fn rotated_profile_and_body_preserve_the_same_certificate() {
        let (body, profile) = fixture();
        let a = [0.07, 0.015, 0.];
        let b = [0.30, 0.005, 0.];
        let before = interval(a, b, [0.003, 0.006], &body, &profile, 0.);
        let angle = 0.37_f64;
        let q = [(angle / 2.).sin(), 0., 0., (angle / 2.).cos()];
        let mut moved_body = body.clone();
        moved_body.center = rotate(q, body.center);
        moved_body.rotation = Some(q);
        let mut moved_profile = profile.clone();
        moved_profile.origin = rotate(q, profile.origin);
        moved_profile.rotation = q;
        let after = interval(
            rotate(q, a),
            rotate(q, b),
            [0.003, 0.006],
            &moved_body,
            &moved_profile,
            0.,
        );
        assert!((before - after).abs() < 1e-12);
    }

    #[test]
    fn result_is_a_lower_bound_on_dense_signed_profile_samples() {
        let (body, profile) = fixture();
        let slope = 0.025 / 0.03;
        for i in 0..40 {
            let a = [-0.27, -0.04 + i as f64 * 0.003, 0.015];
            let b = [0.27, 0.045 - i as f64 * 0.001, -0.02];
            for required in [0., 0.002, 0.01] {
                let bound = interval(a, b, [0.002, 0.006], &body, &profile, required);
                for step in 0..=1000 {
                    let t = step as f64 / 1000.;
                    let point = std::array::from_fn(|axis| a[axis] + (b[axis] - a[axis]) * t);
                    assert!(
                        bound
                            <= point_bound(point, &body, &profile, slope) - (0.002 + 0.004 * t)
                                + 1e-12
                    );
                }
            }
        }
    }
}
