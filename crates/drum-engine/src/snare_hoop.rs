//! Measured snare hoop and taper contact. The primary head marker and
//! original time stay fixed. Hoop checks supplement the head clearance test.
use super::*;

#[path = "snare_bead.rs"]
mod bead;
#[path = "cross_stick.rs"]
pub(super) mod cross_stick;
#[path = "side_stick.rs"]
pub(super) mod side_stick;

fn stroke_window(interval: f64) -> f64 {
    (interval.abs() * 0.49).min(0.065)
}

#[derive(Clone, Copy)]
pub(super) struct Hoop {
    center: Vec3,
    up: Vec3,
    radius: f64,
    tube: f64,
}

struct Contact {
    hoop: Vec3,
    stick: Vec3,
    normal: Vec3,
    gap: f64,
    back: f64,
}

impl Hoop {
    pub(super) fn clears(self, p: &RigProfile, limb: usize, h: &HandSolution) -> bool {
        let (direction, length) = stick(p, limb, h);
        self.contact(h.tip, direction, length).gap >= 0.
    }

    pub(super) fn measured(piece: &KitPiece) -> Option<Self> {
        let g = piece.geometry.as_ref()?;
        let rim = g.hoop.as_ref()?;
        if !crate::equipment::valid_piece_geometry(piece) {
            return None;
        }
        let scale = piece.radius / g.reference_radius;
        Some(Self {
            center: add(piece.position, mul(rim.center, scale)),
            up: normalized(g.surface.normal),
            radius: rim.radius * scale,
            tube: rim.tube_radius * scale,
        })
    }

    /// Distance from the hoop centerline to the solid of revolution of the
    /// stick. For each hoop azimuth project onto the actual linear taper in
    /// the stick's axial/radial plane, including the cylindrical shaft.
    fn contact(&self, tip: Vec3, axis: Vec3, length: f64) -> Contact {
        self.contact_from(tip, axis, length, 0.)
    }

    /// Clip the exterior to a station along the tool. The grip is not a cap.
    fn contact_from(&self, tip: Vec3, axis: Vec3, length: f64, from: f64) -> Contact {
        let profile = &crate::stick_geometry::profile().terminal;
        let first = profile.partition_point(|p| p[0] <= from);
        let [a, r] = profile[first - 1];
        let start_radius = profile
            .get(first)
            .map_or(r, |[b, s]| r + (from - a) * (s - r) / (b - a));
        let x = normalized(cross(
            self.up,
            if self.up[0].abs() < 0.9 {
                [1., 0., 0.]
            } else {
                [0., 0., 1.]
            },
        ));
        let z = cross(self.up, x);
        let at = |angle: f64| {
            let (s, c) = angle.sin_cos();
            let ring = add(self.center, mul(add(mul(x, c), mul(z, s)), self.radius));
            let delta = sub(ring, tip);
            let along = dot(delta, axis);
            let lateral = sub(delta, mul(axis, along));
            let radial = dot(lateral, lateral).sqrt();
            let mut best = f64::INFINITY;
            let mut back = 0.;
            let mut radius = 0.;
            let mut start = [from, start_radius];
            let width = profile.last().unwrap()[1];
            for &[b, rb] in profile[first..]
                .iter()
                .chain(&[[length, width], [length, 0.]])
            {
                let [a, ra] = start;
                let (ds, dr) = (b - a, rb - ra);
                let t =
                    (((along - a) * ds + (radial - ra) * dr) / (ds * ds + dr * dr)).clamp(0., 1.);
                let (u, v) = (a + t * ds, ra + t * dr);
                let d2 = (along - u).powi(2) + (radial - v).powi(2);
                if d2 < best {
                    best = d2;
                    back = u;
                    radius = v;
                }
                start = [b, rb];
            }
            let stick = add(add(tip, mul(axis, back)), mul(normalized(lateral), radius));
            let normal = normalized(sub(stick, ring));
            Contact {
                hoop: add(ring, mul(normal, self.tube)),
                stick,
                normal,
                gap: best.sqrt() - self.tube,
                back,
            }
        };
        // Bracket each local minimum around the ring. A stick crossing the
        // entire drum can approach two different sides.
        const N: usize = 48;
        let step = 2. * PI / N as f64;
        let gaps: [f64; N] = std::array::from_fn(|i| at(step * i as f64).gap);
        let mut best = at(0.);
        for i in 0..N {
            if gaps[i] > gaps[(i + 1) % N] || gaps[i] >= gaps[(i + N - 1) % N] {
                continue;
            }
            let mut a = step * (i as f64 - 1.);
            let mut b = a + 2. * step;
            for _ in 0..30 {
                let third = (b - a) / 3.;
                if at(a + third).gap < at(b - third).gap {
                    b -= third;
                } else {
                    a += third;
                }
            }
            let c = at((a + b) * 0.5);
            if c.gap < best.gap {
                best = c;
            }
        }
        best
    }

    fn pitch(&self, tip: Vec3, axis: Vec3, length: f64) -> Option<(Vec3, f64)> {
        let angle = dot(self.up, axis).clamp(-1., 1.).asin();
        let turn_axis = cross(axis, self.up);
        if dot(turn_axis, turn_axis) < 1e-8 {
            return None;
        }
        let turn_axis = normalized(turn_axis);
        let heading = normalized(cross(self.up, turn_axis));
        let at = |a: f64| {
            self.contact(
                tip,
                add(mul(heading, a.cos()), mul(self.up, a.sin())),
                length,
            )
        };
        // A centered point-tip rimshot would need a pitch below the minimum
        // head clearance of the taper. Reject before changing the arm.
        let (mut lo, mut hi) = ((angle - 0.065).max(0.), (angle + 0.065).min(0.42));
        const RESERVE: f64 = 4e-7;
        if lo >= hi || at(lo).gap > RESERVE || at(hi).gap < RESERVE {
            return None;
        }
        for _ in 0..22 {
            let mid = 0.5 * (lo + hi);
            if at(mid).gap < RESERVE {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        let c = at(hi);
        (c.back >= 0.020 && c.back < length && c.gap.abs() < 1e-6 && dot(c.normal, self.up) > 0.)
            .then_some((turn_axis, hi - angle))
    }

    /// The tip can stay planted even when the taper is too high for a
    /// rimshot. Keep a clear incoming pitch and only raise a low shaft.
    fn plant_pitch(&self, tip: Vec3, axis: Vec3, length: f64) -> Option<(Vec3, f64)> {
        let turn_axis = cross(axis, self.up);
        let slope = dot(axis, self.up);
        if !(0.0..=0.42_f64.sin()).contains(&slope) {
            return None;
        }
        if self.contact(tip, axis, length).gap >= 0.0008 {
            return Some((normalized(turn_axis), 0.));
        }
        let (pivot, radians) = self.pitch(tip, axis, length)?;
        let lift = (radians + 0.025).max(0.);
        (lift <= 0.065).then_some((pivot, lift))
    }
}

fn stick(p: &RigProfile, limb: usize, h: &HandSolution) -> (Vec3, f64) {
    let (butt, tip) = crate::equipment_motion::stick_segment(p, limb, h);
    (normalized(sub(butt, tip)), distance(butt, tip))
}

/// Fallback phase when the longer cross-stick regrip cannot be certified.
pub(super) fn plant_wrist(
    stroke: &Stroke,
    time: f64,
    profile: &RigProfile,
    limb: usize,
    hand: &mut HandSolution,
    wrist: Vec3,
) -> Vec3 {
    let Some(anchor) = stroke.planted_tip else {
        return wrist;
    };
    let delta = (time - stroke.time).abs();
    let window = if time < stroke.time {
        stroke.time - stroke.start
    } else {
        stroke.end - stroke.time
    };
    let support = 1. - smooth((delta / window - 0.20) / 0.80);
    let moving = add(wrist, profile.offset(limb, hand.rotation));
    // Rotate back towards the raised butt while the bead stays put.
    let swing = 0.065 * smooth(delta / (0.4 * window)) * support;
    hand.rotation = turn(hand.rotation, stroke.axis, swing);
    sub(
        lerp(moving, anchor, support),
        profile.offset(limb, hand.rotation),
    )
}

impl Motion {
    pub(crate) fn snare_hoop_contact(&self, time: f64, pose: &[f32]) -> Option<serde_json::Value> {
        let i = self.plan.hits.partition_point(|h| h.time < time - 1e-8);
        let hit = self.plan.hits[i..]
            .iter()
            .take_while(|h| h.time <= time + 1e-8)
            .find(|h| {
                h.instrument == Instrument::Snare
                    && h.limb.is_some_and(|l| l < 2)
                    && matches!(
                        h.articulation.as_str(),
                        "rimshot" | "rimshotEdge" | "sideStick"
                    )
            })?;
        let hoop = Hoop::measured(self.plan.kit.iter().find(|p| p.id == hit.piece_id)?)?;
        let limb = hit.limb?;
        let hand = pose_hands(pose)[limb];
        let (axis, length) = stick(self.profile.as_ref()?, limb, &hand);
        let c = hoop.contact(hand.tip, axis, length);
        let bead = bead::primary(&self.plan, hit)
            .is_some_and(|i| self.plan.contact_events[i].tool_part == ToolPart::StickBead);
        let marker = if bead {
            sub(hand.tip, hoop.bead_offset(axis))
        } else {
            hand.tip
        };
        let support = self.cross_stick_support(limb, time).unwrap_or(hit.target);
        let error = distance(marker, support);
        let mut inspection = serde_json::json!({
            "hitId":hit.id,"limb":limb,"articulation":hit.articulation,
            "headPoint":marker, "headMarker":if bead {"stickBead"} else {"stickTip"},
            "tipErrorMeters":error,"gapMeters":c.gap,"distanceFromTipMeters":c.back,
            "hoopPoint":c.hoop,"stickPoint":c.stick,"normal":c.normal,
            "dualContact":error<=1e-6 && c.gap.abs()<=1e-6 && c.back>=0.020
                && (hit.articulation!="rimshot" || bead)
        });
        if hit.articulation == "sideStick" {
            let profile = self.profile.as_ref()?;
            let grip = add(hand.end, rotate(hand.rotation, profile.grip_offsets[limb]));
            let butt = hoop.butt_contact(support, hand.tip, axis, length, distance(grip, hand.tip));
            let (dual, details) = butt.inspect(error, c.gap);
            inspection["dualContact"] = dual.into();
            inspection["butt"] = details;
        }
        Some(inspection)
    }

    pub(super) fn prepare_snare_hoops(&mut self, times: &[f64]) {
        for limb in 0..2 {
            for (i, &idx) in self.limbs[limb].iter().enumerate() {
                let hit = &self.plan.hits[idx];
                let planted = hit.articulation == "sideStick";
                let central = hit.articulation == "rimshot";
                if hit.instrument != Instrument::Snare
                    || (!planted && !central && hit.articulation != "rimshotEdge")
                {
                    continue;
                }
                let Some(hoop) = self
                    .plan
                    .kit
                    .iter()
                    .find(|piece| piece.id == hit.piece_id)
                    .and_then(Hoop::measured)
                else {
                    continue;
                };
                let time = hit.time;
                let span = |j: usize| {
                    self.limbs[limb]
                        .get(j)
                        .map_or(0.065, |&k| stroke_window(time - self.plan.hits[k].time))
                };
                let (pre, post) = (span(i.wrapping_sub(1)), span(i + 1));
                if pre.min(post) < 0.030 {
                    continue;
                }
                let k = self.strokes[limb].partition_point(|s| s.time < time);
                // Temporarily remove an accepted pitch bias so the tangent is
                // solved against the routed pose once. Recover it on failure.
                let old = (self.strokes[limb].get(k).is_some_and(|s| s.time == time))
                    .then(|| self.strokes[limb].remove(k));
                let candidate = |motion: &Motion| {
                    let profile = motion.profile.as_ref()?;
                    let hand = pose_hands(&motion.evaluate_rig(time))[limb];
                    if distance(hand.tip, hit.target) > 1e-6 {
                        return None;
                    }
                    let (direction, length) = stick(profile, limb, &hand);
                    let (axis, radians, shift) = if central {
                        hoop.central_pitch(hand.tip, direction, length)?
                    } else {
                        let (a, angle) = if planted {
                            hoop.plant_pitch(hand.tip, direction, length)?
                        } else {
                            hoop.pitch(hand.tip, direction, length)?
                        };
                        (a, angle, [0.; 3])
                    };
                    // A nearby transfer can leave the long recovery window
                    // outside a valid wrist or reach envelope. Keep the same
                    // contact but try a shorter recovery before giving up.
                    let attempt = |(window, wrist_share): (f64, f64), lift: f64, outward: bool| {
                        let (axis, radians, shift) = if outward {
                            hoop.outward_pitch(hand.tip, direction, length, limb)?
                        } else {
                            (axis, radians, shift)
                        };
                        let stroke = Stroke {
                            time,
                            start: time - pre.min(window),
                            end: time + post.min(window),
                            axis,
                            radians,
                            velocity: hit.velocity,
                            shift,
                            wrist_share,
                            snap: [0.; 2],
                            pivot_rate: [0.; 3],
                            clearance_rate: [[0., lift, 0.], [0.; 3]],
                            planted_tip: planted.then_some(hit.target),
                            shoulder: false,
                        };
                        // Flams have no ordinary independent bias. Recheck both
                        // hands, anatomy and equipment before inserting one.
                        let stroke = motion.checked_stroke(limb, stroke, times)?;
                        let safe = |t: f64| {
                            let p = profile.turned(crate::body_motion::at(&motion.body_turns, t));
                            let mut hands = motion.performing_hands(t, &p);
                            let h = stroke.apply(t, &p, limb, hands[limb]);
                            hands[limb] = h;
                            if !h.reachable
                                || crate::clearance::tool_pair_clearance(&p, &hands[0], &hands[1])
                                    < 0.003
                            {
                                return false;
                            }
                            let (d, len) = stick(&p, limb, &h);
                            let c = hoop.contact(h.tip, d, len);
                            let marker = if central {
                                sub(h.tip, hoop.bead_offset(d))
                            } else {
                                h.tip
                            };
                            c.gap >= 0.
                                && (t != time
                                    || ((planted || c.gap < 1e-6)
                                        && distance(marker, hit.target) < 1e-6))
                        };
                        if !safe(time) {
                            return None;
                        }
                        for bound in [stroke.start, stroke.end] {
                            let dt = bound - time;
                            let n = (dt.abs() * 400.).ceil() as usize;
                            if (1..=n).any(|j| !safe(time + dt * j as f64 / n as f64))
                                || (1..20).any(|j| !safe(time + dt.signum() * j as f64 / 4000.))
                            {
                                return None;
                            }
                        }
                        Some(stroke)
                    };
                    let windows = [(0.065, 0.28), (0.050, 0.15), (0.035, 0.0)];
                    let direct = windows.into_iter().find_map(|w| attempt(w, 0., false));
                    if direct.is_some() || !central {
                        return direct;
                    }
                    // If the stick arrives too flat over the near hoop, raise
                    // the approach only. Keep the release and target intact.
                    for lift in [0.25, 0.50, 0.75] {
                        if let Some(s) = windows[..2].iter().find_map(|&w| attempt(w, lift, false))
                        {
                            return Some(s);
                        }
                    }
                    attempt(windows[0], 0., true)
                };
                let primary = bead::primary(&self.plan, hit);
                let mut solved = candidate(self);
                if central && solved.is_none() && primary.is_some() {
                    let other = 1 - limb;
                    if let Some((j, mut release)) = self.flam_release(other, hit) {
                        let side = if other == 0 { -1. } else { 1. };
                        for (across, back) in [(1., 1.), (1.5, 1.75), (2.1, 1.)] {
                            release.clearance_rate[1] = [side * across, 0., -back];
                            let Some(stroke) = self.checked_stroke(other, release, times) else {
                                continue;
                            };
                            self.strokes[other].insert(j, stroke);
                            solved = candidate(self)
                                .filter(|s| self.flam_pair_valid(limb, s, &stroke, &hoop));
                            if solved.is_some() {
                                break;
                            }
                            self.strokes[other].remove(j);
                        }
                    }
                }
                let accepted = solved.and_then(|s| {
                    if central {
                        self.plan.contact_events[primary?].tool_part = ToolPart::StickBead;
                    }
                    Some(s)
                });
                if let Some(s) = accepted.or(old) {
                    self.strokes[limb].insert(k, s);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn snare(tilt: f64, scale: f64) -> KitPiece {
        let mut p = default_kit()
            .into_iter()
            .find(|p| p.instrument == Instrument::Snare)
            .unwrap();
        let mut g = crate::equipment::local_geometry(&p);
        g.reference_radius = 0.1778;
        g.surface.radius = 0.1708;
        g.surface.center = [0.; 3];
        g.surface.normal = [0., tilt.cos(), tilt.sin()];
        g.hoop = Some(crate::equipment::SnareHoop {
            center: mul(g.surface.normal, -0.003),
            radius: 0.1778,
            tube_radius: 0.007,
        });
        p.radius = scale * g.reference_radius;
        p.geometry = Some(g);
        p
    }

    #[test]
    fn tip_and_taper_meet_a_tilted_scaled_snare_without_touching_the_head_twice() {
        for (tilt, scale) in [(0., 1.), (-0.07, 1.05), (0.1, 0.96)] {
            let p = snare(tilt, scale);
            let rim = Hoop::measured(&p).unwrap();
            let heading = [1., 0., 0.];
            let tip = add(p.position, mul(heading, 0.86 * 0.1708 * scale));
            let axis = normalized(add(heading, mul(rim.up, 0.245)));
            let (pivot, angle) = rim.pitch(tip, axis, 0.415).unwrap();
            let rotated = rotate(turn([0., 0., 0., 1.], pivot, angle), axis);
            let c = rim.contact(tip, rotated, 0.415);
            assert!((0.0..1e-6).contains(&c.gap));
            assert!((0.025..0.07).contains(&c.back));
            assert!(distance(c.hoop, c.stick) < 1e-6);
            assert!(
                (distance(c.hoop, add(rim.center, mul(heading, rim.radius))) - rim.tube).abs()
                    < 1e-7
            );
            assert!(dot(rotated, rim.up) * 0.020 > 0.003706);
            assert!(rim.pitch(p.position, axis, 0.415).is_none());
            assert!(rim.contact(p.position, axis, 0.415).gap > 0.02);
        }
    }

    #[test]
    fn a_clear_side_stick_can_pivot_without_reaching_a_rimshot_pitch() {
        let piece = snare(0., 1.);
        let rim = Hoop::measured(&piece).unwrap();
        let tip = add(piece.position, [0.86 * 0.1708, 0., 0.]);
        let high = normalized([1., 0.40, 0.]);
        assert!(rim.pitch(tip, high, 0.415).is_none());
        let (axis, lift) = rim.plant_pitch(tip, high, 0.415).unwrap();
        assert_eq!(lift, 0.);
        assert!(dot(cross(axis, high), rim.up) > 0.);
        assert!(rim.plant_pitch(tip, rim.up, 0.415).is_none());
        assert!(rim.plant_pitch(tip, [1., 0., 0.], 0.415).is_none());
    }

    #[test]
    fn unsupported_or_spoofed_hoops_never_drive_motion() {
        let mut p = snare(0., 1.);
        p.geometry.as_mut().unwrap().source = "mesh-bounds".into();
        assert!(Hoop::measured(&p).is_none());
        let mut p = snare(0., 1.);
        p.geometry
            .as_mut()
            .unwrap()
            .hoop
            .as_mut()
            .unwrap()
            .tube_radius = 0.008;
        assert!(Hoop::measured(&p).is_none());
        p.geometry.as_mut().unwrap().hoop = None;
        assert!(Hoop::measured(&p).is_none());
        p.geometry = None;
        assert!(Hoop::measured(&p).is_none());
    }

    #[test]
    fn planted_phase_rotates_the_butt_and_releases_the_tip_at_the_window_boundary() {
        let profile = RigProfile::primitive();
        let end = add(profile.roots[0], [0., -0.32, 0.2]);
        let tip = add(end, profile.offset(0, [0., 0., 0., 1.]));
        let stroke = Stroke {
            time: 1.,
            start: 0.935,
            end: 1.065,
            axis: [1., 0., 0.],
            radians: 0.,
            shift: [0.; 3],
            velocity: 90,
            wrist_share: 0.28,
            snap: [0.; 2],
            pivot_rate: [0.; 3],
            shoulder: false,
            planted_tip: Some(tip),
            clearance_rate: [[0.; 3]; 2],
        };
        let at = |t: f64| {
            let hand = HandSolution {
                middle: add(end, [0., 0., -0.25]),
                end,
                tip,
                rotation: [0., 0., 0., 1.],
                reachable: true,
            };
            stroke.apply(t, &profile, 0, hand)
        };
        for t in [1.012, 1., 0.988] {
            let h = at(t);
            assert!(h.reachable);
            assert!(distance(h.tip, tip) < 1e-8);
            if t != 1. {
                assert!(distance(h.end, end) > 0.001);
            }
        }
        assert!(distance(at(1.04).tip, tip) > 0.0001);
        assert_eq!(at(stroke.end).tip, tip);
    }
}
