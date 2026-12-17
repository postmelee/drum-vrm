use super::*;
use crate::equipment::{local_geometry, RadialSurfaceProfile};
use crate::motion::inspection_tests::two_strokes;

const EPS: f64 = 1e-10;

#[test]
fn rebound_keeps_an_outward_socket_exit_without_moving_the_wrist_or_stick() {
    let p = RigProfile::primitive().turned(0.37);
    let [right, forward] = crate::clearance::body_axes(&p);
    for limb in 0..2 {
        let root = p.roots[limb];
        let side = mul(right, if limb == 0 { -1. } else { 1. });
        let elbow = add(root, [0., -p.lengths[limb][0], 0.]);
        let end = add(elbow, mul(forward, p.lengths[limb][1]));
        let h = HandSolution {
            middle: elbow,
            end,
            rotation: p.contact_rotations[limb],
            tip: add(end, p.offset(limb, p.contact_rotations[limb])),
            reachable: true,
        };
        let sign = if limb == 0 { -1. } else { 1. };
        let before = h.swivel_elbow(root, sign * 0.02);
        let inward = h.swivel_elbow(root, -sign * 0.01);
        assert!(dot(sub(inward.middle, root), side) < 0.);
        let fixed = preserve_exit(&p, limb, before.middle, inward);
        assert!(dot(sub(fixed.middle, root), side) > 0.);
        assert!((distance(root, fixed.middle) - p.lengths[limb][0]).abs() < EPS);
        assert!((distance(fixed.middle, end) - p.lengths[limb][1]).abs() < EPS);
        assert_eq!(fixed.end, h.end);
        assert_eq!(fixed.rotation, h.rotation);
        assert_eq!(fixed.tip, h.tip);
    }
}

fn hat(tilt: f64, scale: f64) -> KitPiece {
    let mut piece = default_kit().into_iter().find(|p| p.id == "hihat").unwrap();
    let mut geometry = local_geometry(&piece);
    geometry.reference_radius = 0.18;
    geometry.surface.radial_profile = Some(RadialSurfaceProfile {
        bell_radius: None,
        rotation: [(tilt / 2.).sin(), 0., 0., (tilt / 2.).cos()],
        origin: [0.013, 0.002, -0.005],
        points: vec![[0., 0.006], [0.10, 0.], [0.18, -0.008]],
    });
    piece.radius = 0.18 * scale;
    piece.geometry = Some(geometry);
    piece
}

fn incoming(lip: Vec3, rotation: Quat) -> HandSolution {
    let [back, _] = *crate::stick_geometry::profile().terminal.last().unwrap();
    HandSolution {
        middle: [0.; 3],
        end: [0.; 3],
        tip: add(lip, rotate(rotation, [0., 0., back])),
        rotation,
        reachable: true,
    }
}

#[test]
fn shaft_touches_the_lip_and_the_tip_clears_the_bow() {
    let terminal = &crate::stick_geometry::profile().terminal;
    let [back, width] = *terminal.last().unwrap();
    for (tilt, scale, yaw, opening) in [
        (0., 1., 0., [0.; 3]),
        (0.18, 0.8, 0.4, [0., 0.018, 0.]),
        (-0.22, 1.1, -0.3, [0.002, 0.012, -0.001]),
    ] {
        let piece = hat(tilt, scale);
        let surface = &piece.geometry.as_ref().unwrap().surface;
        let profile = surface.radial_profile.as_ref().unwrap();
        let origin = add(piece.position, mul(profile.origin, scale));
        // Mechanical travel is absolute. Only the fitted cymbal scales.
        let world = |local| {
            add(
                add(origin, opening),
                mul(rotate(profile.rotation, local), scale),
            )
        };
        let lip = world([0., -0.008, -0.18]);
        let up = rotate(profile.rotation, [0., 1., 0.]);
        let hand = incoming(lip, turn(profile.rotation, up, yaw));
        let edge = shoulder(&piece, opening, &hand).expect("inward approach");
        assert!(distance(edge.point, lip) < EPS);
        assert!((dot(edge.normal, edge.normal) - 1.).abs() < EPS);
        assert!(dot(edge.normal, up) > 0.);
        let q = turn(hand.rotation, edge.axis, edge.angle);
        assert!((q.iter().map(|v| v * v).sum::<f64>() - 1.).abs() < EPS);
        let shaft = rotate(q, [0., 0., 1.]);
        assert!(dot(shaft, edge.normal).abs() < EPS);
        let center = sub(edge.tip, mul(shaft, back));
        assert!(distance(sub(center, mul(edge.normal, width)), lip) < EPS);
        assert!((distance(edge.tip, lip) - back.hypot(width)).abs() < EPS);
        // The entire taper and the bow stay on opposite sides of the
        // tangent plane. Checking the tip alone would miss shaft clipping.
        for &[offset, radius] in terminal {
            let axis_point = sub(edge.tip, mul(shaft, offset));
            assert!(dot(sub(axis_point, lip), edge.normal) >= radius - EPS);
        }
        for &[r, h] in &profile.points {
            assert!(dot(sub(world([0., h, -r]), lip), edge.normal) <= EPS);
        }
    }
}

#[test]
fn unsupported_or_unreachable_edges_leave_the_original_contact_in_place() {
    let mut piece = hat(0., 1.);
    let lip = add(piece.position, [0.013, -0.006, -0.185]);
    let hand = incoming(lip, [0., 0., 0., 1.]);
    let attempt = |p: &KitPiece, h: &HandSolution| shoulder(p, [0.; 3], h);
    assert!(attempt(&piece, &hand).is_some());
    let outward = incoming(lip, [0., 1., 0., 0.]);
    assert!(attempt(&piece, &outward).is_none());
    let steep = incoming(lip, turn(hand.rotation, [1., 0., 0.], 0.4));
    assert!(attempt(&piece, &steep).is_none());
    let distant = incoming(add(lip, [0., 0.14, 0.]), hand.rotation);
    assert!(attempt(&piece, &distant).is_none());
    piece.radius = 0.06;
    assert!(attempt(&piece, &hand).is_none());
    piece.radius = 0.18;
    piece.geometry.as_mut().unwrap().surface.radial_profile = None;
    assert!(attempt(&piece, &hand).is_none());
    piece.geometry = None;
    assert!(attempt(&piece, &hand).is_none());
}

#[test]
fn explicit_playing_zones_take_priority_over_hat_velocity() {
    use Instrument::*;
    let mut hit = two_strokes().plan.hits.remove(0);
    for (piece, zone, velocity, expected) in [
        (Hihat, "closed", 95, false),
        (Hihat, "closed", 96, true),
        (OpenHat, "open", 95, false),
        (OpenHat, "open", 96, true),
        (OpenHat, "edge", 28, true),
        (Hihat, "bow", 127, false),
        (OpenHat, "bell", 127, false),
        (Ride, "edge", 35, true),
        (Ride, "bell", 127, false),
        (Crash, "crash", 70, true),
        (Crash, "splash", 70, true),
        (Crash, "china", 70, true),
        (Crash, "bow", 127, false),
        (Snare, "edge", 127, false),
        (PedalHat, "closed", 127, false),
    ] {
        hit.instrument = piece;
        hit.articulation = zone.into();
        hit.velocity = velocity;
        assert_eq!(
            edge_candidate(&hit),
            expected,
            "{piece:?} {zone} {velocity}"
        );
    }
}

#[test]
fn accents_anticipate_release_and_overlap_without_restarting_or_jumping() {
    let mut hits = two_strokes().plan.hits;
    for (i, hit) in hits.iter_mut().enumerate() {
        hit.time = 1. + i as f64 * 0.08;
        hit.velocity = 120;
        hit.limb = Some(i);
    }
    let nod = |t| accent_motion(&hits, t);
    assert_eq!(nod(0.8), 0.);
    assert_eq!(nod(1.4), 0.);
    assert!(nod(0.96) > 0. && nod(1.2) > 0.);
    assert!(nod(1.08) > accent_motion(&hits[1..], 1.08));
    for hit in &hits {
        for offset in [-0.105, 0., 0.035, 0.246] {
            let t = hit.time + offset;
            assert!((nod(t - 1e-7) - nod(t + 1e-7)).abs() < 1e-7);
        }
    }
    let chord = vec![hits[0].clone(); 64];
    let peak = accent_motion(&chord, 1.035);
    assert!(peak > nod(1.035) && peak < 0.013);
    hits[0].limb = None;
    hits[1].velocity = 30;
    assert_eq!(accent_motion(&hits, 1.04), 0.);
}

fn isolated_stroke() -> (RigProfile, HandSolution, Stroke) {
    let p = RigProfile::primitive();
    let root = p.roots[0];
    let (middle, end) = two_bone_lengths(
        root,
        add(root, [0., -0.36, 0.24]),
        p.bend_poles[0],
        p.lengths[0],
    );
    let hand = HandSolution {
        middle,
        end,
        tip: add(end, STICK_VECTOR),
        rotation: [0., 0., 0., 1.],
        reachable: true,
    };
    let stroke = Stroke {
        time: 1.,
        start: 0.92,
        end: 1.08,
        axis: [1., 0., 0.],
        radians: 0.,
        shift: [0.; 3],
        velocity: 120,
        wrist_share: 0.,
        snap: [0.; 2],
        pivot_rate: [0.; 3],
        clearance_rate: [[0.; 3]; 2],
        planted_tip: None,
        shoulder: false,
    };
    (p, hand, stroke)
}

#[test]
fn stroke_checks_match_rendered_hands_with_an_existing_technique() {
    let mut motion = crate::motion::inspection_tests::crossed_swing(0.16);
    let stroke = Stroke {
        time: -0.125,
        start: -0.165,
        end: -0.085,
        radians: 0.04,
        ..isolated_stroke().2
    };
    let original = pose_hands(&motion.evaluate_rig(stroke.time))[0];
    motion.strokes[0].push(stroke);
    let p = motion.profile.as_ref().unwrap();
    for time in [-0.501, stroke.start, -0.14, stroke.time, -0.103, stroke.end] {
        let turned = p.turned(crate::body_motion::at(&motion.body_turns, time));
        let expected = pose_hands(&motion.evaluate_rig(time));
        for (hand, rendered) in motion.performing_hands(time, &turned).iter().zip(expected) {
            assert_eq!(hand.middle, rendered.middle);
            assert_eq!(hand.end, rendered.end);
            assert_eq!(hand.tip, rendered.tip);
            assert_eq!(hand.rotation, rendered.rotation);
            assert_eq!(hand.reachable, rendered.reachable);
        }
    }
    assert_ne!(
        pose_hands(&motion.evaluate_rig(stroke.time))[0].rotation,
        original.rotation
    );
}

#[test]
fn tip_crash_without_pitch_bias_has_no_motion_outside_the_impact_window() {
    let (p, hand, stroke) = isolated_stroke();
    let wide = Stroke {
        start: stroke.time - 0.110,
        end: stroke.time + 0.110,
        wrist_share: 0.3,
        snap: [0.; 2],
        pivot_rate: [0.4, -1.2, 0.],
        ..stroke
    };
    let active = Stroke {
        start: stroke.time - sticking::IMPACT_WINDOW,
        end: stroke.time + sticking::IMPACT_WINDOW,
        ..wide
    };
    for i in -110..=110 {
        let t = stroke.time + f64::from(i) / 1000.;
        let a = wide.apply(t, &p, 0, hand);
        let b = active.apply(t, &p, 0, hand);
        assert!(distance(a.tip, b.tip) < EPS);
        assert!(distance(a.middle, b.middle) < EPS);
        assert!(distance(a.end, b.end) < EPS);
        assert!(a
            .rotation
            .into_iter()
            .zip(b.rotation)
            .all(|(x, y)| (x - y).abs() < EPS));
    }
}

#[test]
fn snare_clearance_keeps_the_attack_and_release_independent() {
    let (p, hand, stroke) = isolated_stroke();
    let lifted = Stroke {
        clearance_rate: [[0., 0.75, 0.], [0.; 3]],
        ..stroke
    };
    let flam = Stroke {
        start: stroke.time,
        clearance_rate: [[0.; 3], [-1., 0., -1.]],
        ..stroke
    };
    let tip = |s: Stroke, time| s.apply(time, &p, 0, hand).tip;
    for t in [stroke.start, stroke.time, stroke.end] {
        assert_eq!(tip(lifted, t), tip(stroke, t));
        assert!(distance(tip(flam, t), hand.tip) < EPS);
    }
    let before = stroke.time - 0.02;
    let after = stroke.time + 0.02;
    assert_eq!(tip(flam, before), hand.tip);
    assert!(tip(lifted, before)[1] > tip(stroke, before)[1]);
    assert_eq!(tip(lifted, after), tip(stroke, after));
    let delta = sub(tip(flam, after), tip(stroke, after));
    assert!(delta[0] < 0. && delta[1].abs() < EPS && delta[2] < 0.);
}

#[test]
fn wrist_corner_pivot_preserves_the_rebounding_tip_and_ignores_axial_motion() {
    let (p, hand, stroke) = isolated_stroke();
    let lever = sub(hand.tip, hand.end);
    assert_eq!(corner_pivot(lever, lever), [0.; 3]);
    assert_eq!(corner_pivot([0.; 3], [1.; 3]), [0.; 3]);
    let pivot_rate = corner_pivot(lever, [2., 0., 0.]);
    assert!((dot(pivot_rate, pivot_rate).sqrt() - 4.).abs() < EPS);
    let corrected = Stroke {
        pivot_rate,
        ..stroke
    };
    for t in [stroke.start, stroke.time, stroke.end] {
        assert_eq!(
            corrected.apply(t, &p, 0, hand).end,
            stroke.apply(t, &p, 0, hand).end
        );
    }
    for dt in [-PROBE, PROBE] {
        let mut h = hand;
        h.tip[0] += dt.abs();
        let old = stroke.apply(stroke.time + dt, &p, 0, h);
        let new = corrected.apply(stroke.time + dt, &p, 0, h);
        assert!(new.reachable && distance(new.tip, old.tip) < EPS);
        assert!(distance(new.end, hand.end) < distance(old.end, hand.end));
        assert!((distance(new.end, new.middle) - p.lengths[0][1]).abs() < EPS);
    }
}

#[test]
fn routed_wrist_only_borrows_rebound_for_a_downward_corner() {
    let share = |after| wrist_share(1.002, 1., after, 0.080, 0.045, 120);
    assert_eq!(share(1.004), 0.);
    assert!(share(0.998) < EPS);
    assert_eq!(share(0.970), 0.42);
    let (p, hand, mut stroke) = isolated_stroke();
    stroke.end = 1.045;
    stroke.wrist_share = share(0.996);
    assert!((0.0..0.42).contains(&stroke.wrist_share));
    let at = stroke.apply(1., &p, 0, hand);
    assert!(distance(at.tip, hand.tip) < EPS);
    let y = |dt: f64, offset: f64| {
        let mut h = hand;
        h.tip[1] += offset;
        stroke.apply(1. + dt, &p, 0, h).end[1]
    };
    let residual = y(-PROBE, 0.002) + y(PROBE, -0.004) - 2. * at.end[1];
    assert!(residual.abs() < 0.0002);
}

#[test]
fn short_rebound_turns_the_stick_without_transferring_the_entire_impulse_to_the_arm() {
    let (p, hand, stroke) = isolated_stroke();
    let root = p.roots[0];
    let impact = stroke.apply(1., &p, 0, hand);
    assert!(distance(impact.tip, hand.tip) < EPS);
    let raised = stroke.apply(1.02, &p, 0, hand);
    assert!(raised.reachable);
    assert!(raised.tip[1] > impact.tip[1] + 0.009);
    assert!((raised.end[1] - hand.end[1]).abs() < (raised.tip[1] - impact.tip[1]) * 0.5);
    assert!((distance(root, raised.middle) - p.lengths[0][0]).abs() < EPS);
    assert!((distance(raised.end, raised.middle) - p.lengths[0][1]).abs() < EPS);
    assert_eq!(stroke.apply(stroke.end, &p, 0, hand).tip, hand.tip);
}

#[test]
fn elbow_carries_through_contact_and_wrist_recovery_scales_with_available_time() {
    let (p, hand, mut stroke) = isolated_stroke();
    for span in [0.025, 0.080] {
        stroke.end = stroke.time + span;
        let at = |delta| stroke.apply(stroke.time + delta, &p, 0, hand);
        let dt = 1e-6;
        let (a, b, c) = (at(-dt), at(0.), at(dt));
        assert!(distance(b.middle, hand.middle) < EPS && distance(b.end, hand.end) < EPS);
        assert!(a.middle[1] < b.middle[1] && b.middle[1] < c.middle[1]);
        for (prev, now, next) in [(a.middle, b.middle, c.middle), (a.end, b.end, c.end)] {
            assert!(distance(sub(next, now), sub(now, prev)) / dt < 0.001);
        }
        // By the time translation peaks the tip is already descending.
        let early = at(span * 0.25);
        let late = at(span * 0.375);
        assert!(late.end[1] > early.end[1] && late.tip[1] < early.tip[1]);
        assert_eq!(at(span).tip, hand.tip);
    }
}

#[test]
fn repeated_strokes_follow_the_next_hit_on_the_same_hand() {
    for limb in [0, 1] {
        for gap in [0.125, 0.25] {
            let mut template = two_strokes().plan.hits.remove(0);
            template.instrument = Instrument::Snare;
            template.articulation = "center".into();
            template.limb = Some(limb);
            let hits = [110, 35, 35, 110, 110]
                .into_iter()
                .enumerate()
                .map(|(i, v)| {
                    let mut hit = template.clone();
                    hit.time = gap * i as f64;
                    hit.velocity = v;
                    hit
                })
                .collect::<Vec<_>>();
            let gains = hits
                .windows(2)
                .map(|pair| {
                    (
                        snap_gain(&pair[0], &pair[1], false),
                        snap_gain(&pair[1], &pair[0], true),
                    )
                })
                .collect::<Vec<_>>();
            let [down, tap, up, full] = gains[..] else {
                unreachable!()
            };
            assert!(down.0 < full.0 && tap.0 < up.0);
            assert!(up.1 > full.1 && full.1 > tap.1);
            assert_eq!(tap, (0., 0.));
            let mut next = hits[1].clone();
            for time in [0.065, 0.65] {
                next.time = time;
                assert_eq!(snap_gain(&hits[0], &next, false), 0.);
            }
            next.time = gap;
            next.articulation = "sideStick".into();
            assert_eq!(snap_gain(&hits[0], &next, false), 0.);
            next.instrument = Instrument::Crash;
            assert_eq!(snap_gain(&hits[0], &next, false), 0.);
        }
    }
}

#[test]
fn snap_turns_the_stick_without_dragging_the_elbow_or_changing_contact() {
    let (p, hand, base) = isolated_stroke();
    let stroke = Stroke {
        snap: [1.25, 0.9],
        ..base
    };
    for j in -80_i32..=80 {
        let t = stroke.time + f64::from(j) * 0.001;
        let a = base.apply(t, &p, 0, hand);
        let b = stroke.apply(t, &p, 0, hand);
        assert_eq!(a.middle, b.middle);
        assert_eq!(a.end, b.end);
        if j == 0 || j.abs() == 80 {
            assert_eq!(a.tip, b.tip);
        } else {
            assert!(b.tip[1] > a.tip[1]);
        }
    }
    assert_eq!(stroke.variant(1).unwrap().snap, [0.; 2]);
    assert_eq!(stroke.variant(4).unwrap().snap, [0.625, 0.45]);
    assert!(base.variant(3).is_none());
}

#[test]
fn connected_velocity_sweep_has_no_twenty_step_switch() {
    let mut first = two_strokes().plan.hits.remove(0);
    first.instrument = Instrument::Snare;
    first.articulation = "center".into();
    let mut second = first.clone();
    second.time = first.time + 0.125;
    for t in [0.25, 0.75] {
        first.velocity = 80;
        let a = [19, 20, 21].map(|d| {
            second.velocity = first.velocity + d;
            sticking::stroke_envelope(t, &first, &second)
        });
        assert!(a[0] != a[1] && a[1] != a[2]);
        assert!((a[0] - a[2]).abs() < 0.2);
        first.velocity = 38;
        second.velocity = 59;
        let quiet = sticking::stroke_envelope(t, &first, &second);
        second.velocity = 65;
        assert_eq!(quiet, sticking::stroke_envelope(t, &first, &second));
    }
}
