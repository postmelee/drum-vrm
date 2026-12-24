//! Deterministic musical contact regions in the measured playing-surface frame.
//! A near-player direction selects a sector, not an instruction to hit every rim.
pub use crate::contact_events::{append_count_in_events, refresh_events, ContactEvent};
use crate::{
    model::*,
    motion::{add, distance, sub},
    rig::RigProfile,
};

fn dot(a: Vec3, b: Vec3) -> f64 {
    a.into_iter().zip(b).map(|(a, b)| a * b).sum()
}
fn mul(a: Vec3, n: f64) -> Vec3 {
    a.map(|v| v * n)
}
pub fn surface(piece: &KitPiece) -> (Vec3, Vec3, f64) {
    if let Some(g) = &piece.geometry {
        let scale = piece.radius / g.reference_radius;
        (
            add(piece.position, mul(g.surface.center, scale)),
            g.surface.normal,
            g.surface.radius * scale,
        )
    } else {
        (piece.position, [0., 1., 0.], piece.radius)
    }
}
/// Engineering regions, not dimensions prescribed by the source teaching text.
pub fn radial_fraction(instrument: Instrument, articulation: &str) -> f64 {
    match articulation {
        "bell" => 0.12,
        "inner" => 0.38,
        "outer" if instrument == Instrument::Ride => 0.64,
        "outer" => 0.62,
        "edge" | "rimshotEdge" | "sideStick" => 0.86,
        "crash" | "china" | "splash" | "crashChoke" | "chinaChoke" | "splashChoke" => 0.88,
        "rideChoke" => 0.64,
        _ if matches!(instrument, Instrument::Hihat | Instrument::OpenHat) => 0.62,
        _ => 0.,
    }
}
/// Distinct implemented contact regions, shared by fit and source planning.
/// Equivalent regions (for example center/rimshot and sideStick/rimshotEdge)
/// need one geometric probe; they remain distinct musical articulations.
pub fn articulations_for_fit(piece: &KitPiece) -> &'static [&'static str] {
    match piece.instrument {
        Instrument::Snare => &["center", "rimshotEdge"],
        Instrument::Hihat | Instrument::OpenHat => &["center", "edge"],
        Instrument::Ride => &["bell", "inner", "outer", "edge"],
        Instrument::Crash => &["crash"],
        _ => &["center"],
    }
}
pub fn target(piece: &KitPiece, articulation: &str, observer: Vec3) -> Vec3 {
    if matches!(piece.instrument, Instrument::Kick | Instrument::PedalHat) {
        return piece.position;
    }
    if let Some((profile, origin, scale)) = radial_frame(piece) {
        let local = crate::rig::rotate(inverse(profile.rotation), sub(observer, origin));
        let length = local[0].hypot(local[2]);
        let direction = if length > 1e-9 {
            [local[0] / length, 0., local[2] / length]
        } else {
            [0., 0., -1.]
        };
        let rim = profile.points.last().unwrap()[0];
        let mut radius = rim * radial_fraction(piece.instrument, articulation);
        if articulation == "bell" {
            if let Some(bell_radius) = profile.bell_radius {
                // On the ride, meet the player-facing slope of the bell,
                // clear of the crown seam. Leave the bow and edge distinct
                // even if a custom surface declares an unusually wide bell.
                if piece.instrument == Instrument::Ride {
                    radius = radius.max((0.75 * bell_radius).min(0.18 * rim));
                }
                // Fixed mounting hardware does not shrink with a compact shell.
                // Keep the musical contact inside the declared bell region,
                // outside its central felt plus the complete tool's radius.
                // If the bell is too small, normal collision checks still reject
                // it: clamping never grants an own-hardware exemption.
                let stick_radius = crate::stick_geometry::profile().terminal.last().unwrap()[1];
                let mounting_clearance =
                    crate::equipment::CYMBAL_FELT_RADIUS + stick_radius + crate::posture::MARGIN;
                radius = radius.max(mounting_clearance / scale).min(bell_radius);
            }
        }
        let height = radial_height(&profile.points, radius).0;
        return add(
            origin,
            mul(
                crate::rig::rotate(
                    profile.rotation,
                    [direction[0] * radius, height, direction[2] * radius],
                ),
                scale,
            ),
        );
    }
    let (center, normal, radius) = surface(piece);
    add(
        center,
        mul(
            sector_direction(center, normal, observer),
            radius * radial_fraction(piece.instrument, articulation),
        ),
    )
}
fn sector_direction(center: Vec3, normal: Vec3, observer: Vec3) -> Vec3 {
    // An imported surface can be nearly unit length. Even a small residual
    // normal component would dominate when the player is directly overhead.
    let squared = dot(normal, normal);
    let project = |v| sub(v, mul(normal, dot(v, normal) / squared));
    let direction = project(sub(observer, center));
    let length = distance(direction, [0.; 3]);
    if length > 1e-8 {
        mul(direction, 1. / length)
    } else {
        let axis = (0..3)
            .min_by(|&a, &b| normal[a].abs().total_cmp(&normal[b].abs()))
            .unwrap();
        let mut basis = [0.; 3];
        basis[axis] = 1.;
        let projected = project(basis);
        mul(projected, 1. / distance(projected, [0.; 3]).max(1e-9))
    }
}

fn inverse(q: [f64; 4]) -> [f64; 4] {
    [-q[0], -q[1], -q[2], q[3]]
}
pub(crate) fn radial_frame(
    piece: &KitPiece,
) -> Option<(&crate::equipment::RadialSurfaceProfile, Vec3, f64)> {
    let geometry = piece.geometry.as_ref()?;
    let profile = geometry.surface.radial_profile.as_ref()?;
    let scale = piece.radius / geometry.reference_radius;
    Some((
        profile,
        add(piece.position, mul(profile.origin, scale)),
        scale,
    ))
}
/// The playable footprint uses the authored radial frame when present, not a
/// tangent plane sampled at a different point on the curved bow. Padding is in
/// planning metres; each caller retains its own existing region fraction.
pub fn inside_playable_region(piece: &KitPiece, point: Vec3, fraction: f64, padding: f64) -> bool {
    if let Some((profile, origin, scale)) = radial_frame(piece) {
        let local = crate::rig::rotate(inverse(profile.rotation), sub(point, origin));
        return local[0].hypot(local[2])
            <= profile.points.last().unwrap()[0] * scale * fraction + padding;
    }
    let (center, normal, radius) = surface(piece);
    let delta = sub(point, center);
    distance(sub(delta, mul(normal, dot(delta, normal))), [0.; 3]) <= radius * fraction + padding
}
fn radial_height(points: &[[f64; 2]], radius: f64) -> (f64, f64) {
    let index = points
        .partition_point(|point| point[0] < radius)
        .clamp(1, points.len() - 1);
    let [a, b] = [points[index - 1], points[index]];
    let slope = (b[1] - a[1]) / (b[0] - a[0]);
    (a[1] + (radius - a[0]).clamp(0., b[0] - a[0]) * slope, slope)
}
/// Profile-local curved contact, including cymbal bows/bells. Unknown imported
/// surfaces retain their declared plane instead of inventing a radial profile.
pub fn normal_at(piece: &KitPiece, world_point: Vec3) -> Vec3 {
    radial_normal(piece, world_point, false)
}

/// Only the grip uses this plane. Above a cymbal bell, projecting a
/// passing bead onto the steep wall can swivel the wrist abruptly at
/// the bow seam. Continue the outer slope across the raised cap, fading
/// its horizontal component to zero at the spindle. Keep the measured
/// profile at and near contact, including deliberate bell attacks.
pub(crate) fn grip_normal_at(piece: &KitPiece, world_point: Vec3) -> Vec3 {
    radial_normal(piece, world_point, true)
}

fn radial_normal(piece: &KitPiece, world_point: Vec3, flight: bool) -> Vec3 {
    let Some((profile, origin, scale)) = radial_frame(piece) else {
        return surface(piece).1;
    };
    let local = mul(
        crate::rig::rotate(inverse(profile.rotation), sub(world_point, origin)),
        1. / scale,
    );
    let radius = local[0].hypot(local[2]);
    let (height, mut slope) = radial_height(&profile.points, radius);
    if flight {
        if let Some(bell) = profile.bell_radius.filter(|&b| radius <= b) {
            let clearance = (local[1] - height) * scale;
            if clearance > 0.03 {
                let bow = radial_height(&profile.points, bell.next_up()).1;
                let weight = crate::motion::smooth((clearance - 0.03) / 0.06);
                slope += weight * (bow * (radius / bell) - slope);
            }
        }
    }
    let normal = if radius > 1e-9 {
        [-slope * local[0] / radius, 1., -slope * local[2] / radius]
    } else {
        [0., 1., 0.]
    };
    let normal = mul(normal, 1. / distance(normal, [0.; 3]));
    crate::rig::rotate(profile.rotation, normal)
}
/// Project onto the static declared surface, not onto a plane through the
/// queried tip. Curved profiles use their authored local Y axis; this is an
/// axial projection rather than a closest-triangle query. The caller owns the
/// playable-region bounds and any mechanism displacement.
pub fn project_surface(piece: &KitPiece, point: Vec3) -> (Vec3, Vec3) {
    if let Some((profile, origin, scale)) = radial_frame(piece) {
        let local = mul(
            crate::rig::rotate(inverse(profile.rotation), sub(point, origin)),
            1. / scale,
        );
        let height = radial_height(&profile.points, local[0].hypot(local[2])).0;
        let projected = add(
            origin,
            mul(
                crate::rig::rotate(profile.rotation, [local[0], height, local[2]]),
                scale,
            ),
        );
        return (projected, normal_at(piece, projected));
    }
    let (center, normal, _) = surface(piece);
    (
        sub(point, mul(normal, dot(sub(point, center), normal))),
        normal,
    )
}
/// A measured surface moves only when its authored mechanism declares that
/// capability. Unknown imported meshes and electronic pads remain fixed.
pub fn mechanism_offset(piece: &KitPiece, opening: f64) -> Vec3 {
    if !matches!(piece.instrument, Instrument::Hihat | Instrument::OpenHat) {
        return [0.; 3];
    }
    match &piece.geometry {
        None => [0., crate::equipment::HIHAT_MAX_OPENING * opening, 0.],
        Some(geometry) => geometry.surface.motion.as_ref().map_or([0.; 3], |motion| {
            mul(motion.axis, motion.travel_meters * opening)
        }),
    }
}
/// Let quieter phrases land a little nearer the player. Start a roll from
/// one common point. After assignment a quiet alternating roll may use one
/// fixed point per hand. An explicit rimshot keeps its centre anchor.
fn head_contacts(plan: &mut PerformancePlan, observer: Vec3) {
    for piece in &plan.kit {
        if piece.geometry.is_none()
            || radial_frame(piece).is_some()
            || !matches!(
                piece.instrument,
                Instrument::Snare | Instrument::TomHigh | Instrument::TomMid | Instrument::TomLow
            )
        {
            continue;
        }
        let (center, normal, radius) = surface(piece);
        let toward = sector_direction(center, normal, observer);
        let mut head: Vec<_> = plan
            .hits
            .iter_mut()
            .filter(|h| {
                h.piece_id == piece.id && matches!(h.articulation.as_str(), "center" | "rimshot")
            })
            .collect();
        for run in head.chunk_by_mut(|a, b| b.time_us.saturating_sub(a.time_us) <= 450_000) {
            if run.iter().any(|h| h.articulation == "rimshot") {
                continue;
            }
            let velocity = run.iter().map(|h| h.velocity as usize).sum::<usize>() / run.len();
            // Keep ordinary fills centred on the more distant toms. Their
            // approach from the snare can already be near the reach limit.
            let fraction: f64 = match (piece.instrument, velocity) {
                (Instrument::Snare, 0..=79) => 0.07,
                (Instrument::Snare, 80..=95) | (_, 0..=79) => 0.035,
                _ => continue,
            };
            let point = add(center, mul(toward, (fraction * radius).min(0.012)));
            for hit in run {
                hit.target = point;
            }
        }
    }
}
pub fn apply(plan: &mut PerformancePlan, profile: &RigProfile) {
    plan.hihat_motion = crate::hihat_motion::prepare(plan);
    plan.diagnostics
        .retain(|diagnostic| diagnostic.code != "HIHAT_SURFACE_STATIC");
    let observer = mul(add(profile.roots[0], profile.roots[1]), 0.5);
    let mut static_opening = plan
        .hihat_motion
        .anchors
        .iter()
        .any(|anchor| anchor.opening > 0.)
        && plan.kit.iter().any(|piece| {
            piece.instrument == Instrument::Hihat
                && piece.geometry.is_some()
                && distance(mechanism_offset(piece, 1.), [0.; 3]) < 1e-12
        });
    for hit in &mut plan.hits {
        if let Some(piece) = plan.kit.iter().find(|p| p.id == hit.piece_id) {
            hit.target = if piece.geometry.is_some() {
                target(piece, &hit.articulation, observer)
            } else {
                piece.position
            };
            if matches!(hit.instrument, Instrument::Hihat | Instrument::OpenHat) {
                let opening = crate::hihat_motion::evaluate(&plan.hihat_motion, hit.time);
                let offset = mechanism_offset(piece, opening);
                hit.target = add(hit.target, offset);
                static_opening |= opening > 0. && distance(offset, [0.; 3]) < 1e-12;
            }
        }
    }
    head_contacts(plan, observer);
    if static_opening {
        plan.diagnostics.push(Diagnostic::new("HIHAT_SURFACE_STATIC", "The selected hi-hat surface has no movable upper cymbal. Openness changes the pedal state; the displayed strike surface remains fixed.".into()));
    }
}
/// A restored plan may contain the legacy anchor or a measured region contact.
/// Do not permit arbitrary world-space offsets to bypass the kit contract.
pub fn valid_target(piece: &KitPiece, target: Vec3) -> bool {
    if distance(piece.position, target) < 1e-9 {
        return true;
    }
    if piece.geometry.is_none() {
        return matches!(piece.instrument, Instrument::Hihat | Instrument::OpenHat)
            && (target[0] - piece.position[0]).abs() < 1e-9
            && (target[2] - piece.position[2]).abs() < 1e-9
            && (-1e-9..=crate::equipment::HIHAT_MAX_OPENING + 1e-9)
                .contains(&(target[1] - piece.position[1]));
    }
    if matches!(piece.instrument, Instrument::Kick | Instrument::PedalHat) {
        return false;
    }
    if let Some((profile, origin, scale)) = radial_frame(piece) {
        let local = mul(
            crate::rig::rotate(inverse(profile.rotation), sub(target, origin)),
            1. / scale,
        );
        let radius = local[0].hypot(local[2]);
        let allowance = distance(mechanism_offset(piece, 1.), [0.; 3]) / scale;
        return inside_playable_region(piece, target, 0.95, (allowance + 1e-9) * scale)
            && (local[1] - radial_height(&profile.points, radius).0).abs() <= allowance + 1e-6;
    }
    let (center, normal, radius) = surface(piece);
    let delta = sub(target, center);
    // A declared moving surface translates along its shared axis. This is a
    // bounded acceptance envelope; preparation re-derives the exact timed target.
    let offset = mechanism_offset(piece, 1.);
    let projection = dot(offset, normal);
    let amount = if projection.abs() > 1e-9 {
        (dot(delta, normal) / projection).clamp(0., 1.)
    } else {
        0.
    };
    let on_plane = sub(delta, mul(offset, amount));
    dot(on_plane, normal).abs() < 1e-6 && distance(on_plane, [0.; 3]) <= radius * 0.95 + 1e-9
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn musical_region_is_not_a_universal_nearest_edge() {
        let kit = default_kit();
        let observer = [0., 1.2, -0.2];
        let snare = kit.iter().find(|p| p.id == "snare").unwrap();
        assert_eq!(target(snare, "center", observer), snare.position);
        let ride = kit.iter().find(|p| p.id == "ride").unwrap();
        let bell = target(ride, "bell", observer);
        let bow = target(ride, "outer", observer);
        let edge = target(ride, "edge", observer);
        assert!(distance(bell, ride.position) < distance(bow, ride.position));
        assert!(distance(bow, ride.position) < distance(edge, ride.position));
        assert!(edge[2] < ride.position[2]);
        assert_eq!(edge, target(ride, "edge", observer));
    }
    fn tilted_piece(normal: Vec3) -> KitPiece {
        let mut piece = default_kit().into_iter().find(|p| p.id == "ride").unwrap();
        piece.position = [0.4, 0.9, 0.7];
        piece.radius = 0.32;
        piece.geometry = Some(crate::equipment::PieceGeometry {
            hoop: None,
            version: 1,
            source: "mesh-bounds".into(),
            reference_radius: 0.20,
            body: crate::equipment::LocalBox {
                center: [0.08, 0.04, -0.06],
                half_extents: [0.23, 0.09, 0.23],
                rotation: None,
            },
            surface: crate::equipment::Surface {
                center: [0.08, 0.12, -0.06],
                normal,
                radius: 0.19,
                radial_profile: None,
                motion: None,
            },
        });
        piece
    }
    #[test]
    fn quieter_head_runs_share_a_bounded_point_on_the_measured_plane() {
        // At 100 PPQ, 90 ticks is exactly the 450 ms repeat boundary.
        let track = [
            0, 0x99, 38, 50, 45, 0x99, 48, 60, 45, 0x99, 38, 100, 91, 0x99, 38, 80, 91, 0x99, 38,
            96, 91, 0x99, 38, 50, 10, 0x99, 38, 70, 0, 0xff, 0x2f, 0,
        ];
        let mut midi = b"MThd\0\0\0\x06\0\0\0\x01\0\x64MTrk".to_vec();
        midi.extend((track.len() as u32).to_be_bytes());
        midi.extend(track);
        let selection = Selection {
            tracks: vec![0],
            ..Selection::default()
        };
        let mut plan = crate::build_plan(&midi, &selection).unwrap();
        let profile = RigProfile::primitive();
        let observer = mul(add(profile.roots[0], profile.roots[1]), 0.5);
        let mut snare = tilted_piece([0., 0.6, 0.8]);
        snare.id = "snare".into();
        snare.instrument = Instrument::Snare;
        let (center, normal, radius) = surface(&snare);
        let tom = plan
            .kit
            .iter_mut()
            .find(|p| p.instrument == Instrument::TomHigh)
            .unwrap();
        let original = tom.position;
        assert_eq!(plan.hits[1].target, original);
        tom.geometry = Some(crate::equipment::local_geometry(tom));
        let (tom_center, _, tom_radius) = surface(tom);
        *plan
            .kit
            .iter_mut()
            .find(|p| p.instrument == Instrument::Snare)
            .unwrap() = snare.clone();
        plan.hits[6].articulation = "rimshot".into();
        let source = plan.hits.clone();
        apply(&mut plan, &profile);
        let hits = &plan.hits;
        assert_eq!(hits[0].target, hits[2].target);
        assert!((distance(hits[0].target, center) - 0.012).abs() < 1e-12);
        assert!(
            (distance(hits[1].target, tom_center) - (0.035 * tom_radius).min(0.012)).abs() < 1e-12
        );
        assert!((distance(hits[3].target, center) - 0.035 * radius).abs() < 1e-12);
        for i in [0, 2, 3] {
            let shift = sub(hits[i].target, center);
            assert!(dot(shift, normal).abs() < 1e-12);
            assert!(dot(shift, sub(observer, center)) > 0.);
            assert!(valid_target(&snare, hits[i].target));
        }
        assert!(hits[4..].iter().all(|hit| hit.target == center));
        let targets: Vec<_> = hits.iter().map(|h| h.target).collect();
        apply(&mut plan, &profile);
        for ((h, original), point) in plan.hits.iter().zip(source).zip(targets) {
            assert_eq!(h.target, point);
            assert_eq!(h.time_us, original.time_us);
            assert_eq!(h.velocity, original.velocity);
            assert_eq!(h.source_event_id, original.source_event_id);
        }
    }
    #[test]
    fn nearly_unit_normal_keeps_an_overhead_sector_in_the_plane() {
        let piece = tilted_piece([0., 0.999999, 0.]);
        let (center, normal, _) = surface(&piece);
        let direction = sector_direction(center, normal, add(center, [0., 0.4, 0.]));
        assert!(dot(direction, normal).abs() < 1e-12);
        assert!((dot(direction, direction) - 1.).abs() < 1e-12);
        assert!(valid_target(&piece, add(center, mul(direction, 0.012))));
    }

    #[test]
    fn measured_tilt_scale_and_translation_preserve_the_playing_plane() {
        let piece = tilted_piece([0.0, 0.6, 0.8]);
        let (center, normal, radius) = surface(&piece);
        assert!(distance(center, [0.528, 1.092, 0.604]) < 1e-12);
        assert!((radius - 0.304).abs() < 1e-12);
        let observer = add(center, [0.4, 1.3, -0.8]);
        for articulation in ["bell", "inner", "outer", "edge"] {
            let hit = target(&piece, articulation, observer);
            let radial = sub(hit, center);
            assert!(dot(radial, normal).abs() < 1e-12);
            assert!(
                (distance(radial, [0.0; 3])
                    - radius * radial_fraction(piece.instrument, articulation))
                .abs()
                    < 1e-12
            );
            assert!(dot(radial, sub(observer, center)) > 0.0);
            assert!(valid_target(&piece, hit));
            let shift = [-0.7, 0.3, 0.4];
            let mut moved = piece.clone();
            moved.position = add(piece.position, shift);
            assert!(
                distance(
                    target(&moved, articulation, add(observer, shift)),
                    add(hit, shift)
                ) < 1e-12
            );
        }
    }
    #[test]
    fn airborne_grip_crosses_a_tilted_bell_without_changing_attack_normals() {
        let mut piece = tilted_piece([0., 1., 0.]);
        let q = [0.1_f64.sin(), 0., 0., 0.1_f64.cos()];
        let geometry = piece.geometry.as_mut().unwrap();
        piece.radius = 0.8 * geometry.reference_radius;
        geometry.surface.radial_profile = Some(crate::equipment::RadialSurfaceProfile {
            origin: [0.; 3],
            rotation: q,
            points: vec![[0., 0.], [0.04, -0.03], [0.14, -0.04]],
            bell_radius: Some(0.04),
        });
        let point = |r, y| add(piece.position, crate::rig::rotate(q, mul([r, y, 0.], 0.8)));
        let left = point(0.04 - 1e-8, 0.12);
        let right = point(0.04 + 1e-8, 0.12);
        assert!(distance(normal_at(&piece, left), normal_at(&piece, right)) > 0.4);
        let aim = |p| grip_normal_at(&piece, p);
        assert!(distance(aim(left), aim(right)) < 1e-6);
        assert!(distance(aim(point(0., 0.12)), crate::rig::rotate(q, [0., 1., 0.])) < 1e-8);
        for p in [point(0.02, -0.015), point(0.035, -0.01), right] {
            assert_eq!(aim(p), normal_at(&piece, p));
        }
    }

    #[test]
    fn curved_profile_targets_and_normals_follow_tilted_bell_bow_and_edge() {
        let mut piece = tilted_piece([0., 1., 0.]);
        let angle = 0.19_f64;
        let rotation = [(angle / 2.).sin(), 0., 0., (angle / 2.).cos()];
        let origin = [0.02, 0.04, 0.05];
        let points = vec![[0., 0.02], [0.04, 0.01], [0.12, -0.01], [0.2, -0.03]];
        piece.geometry.as_mut().unwrap().surface.radial_profile =
            Some(crate::equipment::RadialSurfaceProfile {
                origin,
                rotation,
                points: points.clone(),
                bell_radius: None,
            });
        let scale = piece.radius / piece.geometry.as_ref().unwrap().reference_radius;
        let world_origin = add(piece.position, mul(origin, scale));
        for articulation in ["bell", "inner", "outer", "edge"] {
            let point = target(&piece, articulation, [0., 1.2, -0.4]);
            let local = mul(
                crate::rig::rotate(inverse(rotation), sub(point, world_origin)),
                1. / scale,
            );
            let radius = local[0].hypot(local[2]);
            assert!((radius - 0.2 * radial_fraction(piece.instrument, articulation)).abs() < 1e-12);
            assert!((local[1] - radial_height(&points, radius).0).abs() < 1e-12);
            assert!(valid_target(&piece, point));
            assert!((distance(normal_at(&piece, point), [0.; 3]) - 1.).abs() < 1e-12);
            assert!(!valid_target(&piece, add(point, [0., 0.01, 0.])));
            let direction = crate::rig::rotate(rotation, [0., 1., 0.]);
            for height in [-0.08, 0.08] {
                let query = add(point, mul(direction, height));
                let (projected, normal) = project_surface(&piece, query);
                assert!(distance(projected, point) < 1e-12);
                assert_eq!(
                    dot(sub(query, projected), normal).is_sign_positive(),
                    height > 0.
                );
            }
        }
    }
    #[test]
    fn radial_playable_region_and_projection_follow_rigid_tilt() {
        let mut base = tilted_piece([0., 1., 0.]);
        let origin = [0.02, 0.04, 0.05];
        let points = vec![[0., 0.02], [0.04, 0.01], [0.12, -0.01], [0.2, -0.03]];
        // Historical projected-plane radii need not equal the radial surface.
        base.geometry.as_mut().unwrap().surface.radius = 0.12;
        base.geometry.as_mut().unwrap().surface.radial_profile =
            Some(crate::equipment::RadialSurfaceProfile {
                origin,
                rotation: [0., 0., 0., 1.],
                points: points.clone(),
                bell_radius: None,
            });
        let scale = base.radius / base.geometry.as_ref().unwrap().reference_radius;
        let world_origin = add(base.position, mul(origin, scale));
        let observer = add(world_origin, [0.3, 0.7, -0.5]);
        let base_target = target(&base, "crash", observer);
        let translation = [0.4, -0.2, 0.3];
        for degrees in [0_f64, 15., 20., 25.] {
            let angle = degrees.to_radians() / 2.;
            let rotation = [angle.sin(), 0., 0., angle.cos()];
            let mut piece = base.clone();
            piece.position = add(base.position, translation);
            piece
                .geometry
                .as_mut()
                .unwrap()
                .surface
                .radial_profile
                .as_mut()
                .unwrap()
                .rotation = rotation;
            let transform = |point| {
                add(
                    add(world_origin, translation),
                    crate::rig::rotate(rotation, sub(point, world_origin)),
                )
            };
            let hit = target(&piece, "crash", transform(observer));
            assert!(distance(hit, transform(base_target)) < 1e-12);
            assert!(valid_target(&piece, hit));
            assert!(inside_playable_region(&piece, hit, 0.96, 0.));
            let up = crate::rig::rotate(rotation, [0., 1., 0.]);
            let (projected, _) = project_surface(&piece, add(hit, mul(up, 0.08)));
            assert!(distance(projected, hit) < 1e-12);
            let radius = 0.2 * 0.98;
            let outside = transform(add(
                world_origin,
                mul([radius, radial_height(&points, radius).0, 0.], scale),
            ));
            assert!(!inside_playable_region(&piece, outside, 0.96, 0.));
            assert!(!valid_target(&piece, outside));
            let below = sub(hit, mul(up, 0.01));
            assert!(inside_playable_region(&piece, below, 0.96, 0.));
            assert!(
                !valid_target(&piece, below),
                "footprint does not grant surface contact"
            );
        }
    }
    #[test]
    fn observer_aligned_with_any_plane_normal_uses_a_finite_tangent() {
        let diagonal = 1.0 / 3.0_f64.sqrt();
        for normal in [
            [1.0, 0.0, 0.0],
            [0.0, 1.0, 0.0],
            [0.0, 0.0, 1.0],
            [diagonal; 3],
        ] {
            let piece = tilted_piece(normal);
            let (center, _, radius) = surface(&piece);
            for observer in [center, add(center, mul(normal, 1.7))] {
                let hit = target(&piece, "edge", observer);
                assert!(hit.into_iter().all(f64::is_finite));
                assert!(dot(sub(hit, center), normal).abs() < 1e-12);
                assert!((distance(hit, center) - radius * 0.86).abs() < 1e-12);
                assert!(valid_target(&piece, hit));
                assert_eq!(hit, target(&piece, "edge", observer));
            }
        }
    }
    #[test]
    fn compact_bell_contact_avoids_fixed_mount_without_leaving_declared_region() {
        let mut piece = tilted_piece([0., 1., 0.]);
        piece.geometry.as_mut().unwrap().reference_radius = 0.254;
        let angle = 0.2_f64;
        let rotation = [(angle / 2.).sin(), 0., 0., (angle / 2.).cos()];
        piece.geometry.as_mut().unwrap().surface.radial_profile =
            Some(crate::equipment::RadialSurfaceProfile {
                origin: [0., 0.03, 0.12],
                rotation,
                points: vec![
                    [0.008, -0.004],
                    [0.03048, 0.],
                    [0.06096, -0.022],
                    [0.2032, -0.038],
                    [0.254, -0.044],
                ],
                bell_radius: Some(0.06096),
            });
        let clearance = crate::equipment::CYMBAL_FELT_RADIUS
            + crate::stick_geometry::profile().terminal.last().unwrap()[1]
            + crate::posture::MARGIN;
        for scale in [0.60, 0.68, 0.76, 1.] {
            piece.radius = 0.254 * scale;
            let (profile, origin, _) = radial_frame(&piece).unwrap();
            let observer = add(origin, [0., 0.7, -0.5]);
            let point = target(&piece, "bell", observer);
            let local = crate::rig::rotate(inverse(rotation), sub(point, origin));
            let radial = local[0].hypot(local[2]);
            assert!(radial >= clearance - 1e-12);
            assert!(radial <= profile.bell_radius.unwrap() * scale + 1e-12);
            assert!((radial - (0.254 * 0.18 * scale).max(clearance)).abs() < 1e-12);
            assert!(local[2] < 0.);
            assert!(valid_target(&piece, point));
            assert_eq!(point, target(&piece, "bell", observer));
        }
        // An undersized declared bell cannot be made feasible by moving its
        // contact onto the bow. It remains subject to the equipment checks.
        piece.radius = 0.254 * 0.3;
        let (profile, origin, scale) = radial_frame(&piece).unwrap();
        let point = target(&piece, "bell", add(origin, [0., 0.7, -0.5]));
        let local = crate::rig::rotate(inverse(rotation), sub(point, origin));
        assert!((local[0].hypot(local[2]) - profile.bell_radius.unwrap() * scale).abs() < 1e-12);
        assert!(local[0].hypot(local[2]) < clearance);
    }
    #[test]
    fn restored_target_bounds_keep_legacy_anchors_without_accepting_arbitrary_offsets() {
        let piece = tilted_piece([0.0, 0.6, 0.8]);
        let (center, normal, radius) = surface(&piece);
        assert!(valid_target(&piece, piece.position)); // Legacy anchor is off the new measured plane.
        assert!(dot(sub(piece.position, center), normal).abs() > 0.01);
        assert!(valid_target(&piece, add(center, [radius * 0.95, 0.0, 0.0])));
        assert!(!valid_target(
            &piece,
            add(center, [radius * 0.9501, 0.0, 0.0])
        ));
        assert!(valid_target(&piece, add(center, mul(normal, 0.5e-6))));
        assert!(!valid_target(&piece, add(center, mul(normal, 2.0e-6))));
        assert!(!valid_target(&piece, [f64::NAN, 0.0, 0.0]));
        assert!(!valid_target(&piece, [f64::INFINITY, 0.0, 0.0]));
        let mut legacy = piece.clone();
        legacy.geometry = None;
        assert!(valid_target(&legacy, legacy.position));
        assert!(!valid_target(&legacy, center));
        for instrument in [Instrument::Kick, Instrument::PedalHat] {
            let mut pedal = piece.clone();
            pedal.instrument = instrument;
            assert_eq!(target(&pedal, "edge", [0.0; 3]), pedal.position);
            assert!(valid_target(&pedal, pedal.position));
            assert!(!valid_target(&pedal, center));
        }
    }
}
