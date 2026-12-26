//! Deterministic, post-routing articulation. Keep the source anchors for
//! assignment and restore, then certify a small fixed-length arm adjustment.
use super::*;
use crate::contact_events::{ContactRole, ToolPart};
use crate::rig::{rotate, HandSolution, Quat};

#[path = "cymbal_return.rs"]
mod cymbal_return;
pub(super) use cymbal_return::CymbalReturn;

#[path = "snare_swing.rs"]
mod snare_swing;
pub(super) use snare_swing::HeadSwing;

#[path = "snare_hoop.rs"]
mod snare_hoop;
pub(super) use snare_hoop::cross_stick::CrossStick;
pub(super) use snare_hoop::side_stick::Hold;

#[derive(Clone, Copy)]
pub(super) struct Stroke {
    time: f64,
    start: f64,
    end: f64,
    axis: Vec3,
    radians: f64,
    shift: Vec3,
    velocity: u8,
    wrist_share: f64,
    snap: [f64; 2],
    pivot_rate: Vec3,
    clearance_rate: [Vec3; 2],
    planted_tip: Option<Vec3>,
    shoulder: bool,
}

/// A routed wrist can already be falling faster on exit than on entry.
/// Use only enough of the available rebound to oppose that downward change.
/// Both displacements use equal time steps, so the units cancel.
fn wrist_share(before: f64, at: f64, after: f64, pre: f64, post: f64, velocity: u8) -> f64 {
    let lift =
        sticking::impact_lift(-PROBE, pre, velocity) + sticking::impact_lift(PROBE, post, velocity);
    if lift > 0. {
        ((2. * at - before - after) / lift).clamp(0., 0.42)
    } else {
        0.
    }
}

const PROBE: f64 = 0.004;

/// One monotone Hermite half-stroke, measured from the contact toward
/// the apex. Compress steep approaches instead of overshooting the apex.
fn stroke_height(dt: f64, width: f64, lift: f64, rate: f64) -> f64 {
    let u = dt / width;
    let slope = (rate * width / lift).min(7.);
    lift * if slope > 3. {
        1. - (1. - u).powi(3) / (1. + (slope - 3.) * u)
    } else {
        smooth(u) + slope * u * (1. - u).powi(2)
    }
}

// Only the component perpendicular to the wrist-to-tip lever can be
// absorbed by pivoting about the tip. Dampen short levers and cap the
// difference between incoming and outgoing angular speeds at 4 rad/s.
fn corner_pivot(lever: Vec3, velocity_jump: Vec3) -> Vec3 {
    let rate = mul(
        cross(lever, velocity_jump),
        1. / (dot(lever, lever) + 0.04_f64.powi(2)),
    );
    mul(rate, 4. / dot(rate, rate).sqrt().max(4.))
}

pub(super) fn cross([x, y, z]: Vec3, [a, b, c]: Vec3) -> Vec3 {
    [y * c - z * b, z * a - x * c, x * b - y * a]
}

pub(super) fn turn(q: Quat, axis: Vec3, angle: f64) -> Quat {
    let (s, c) = (angle * 0.5).sin_cos();
    let v = [q[0], q[1], q[2]];
    let [x, y, z] = add(mul(v, c), mul(add(mul(axis, q[3]), cross(axis, v)), s));
    [x, y, z, c * q[3] - s * dot(axis, v)]
}

/// Keep the routed upper arm outside the shoulder through wrist roll and
/// rebound. Only swivel around the shoulder–wrist axis. Neither tool endpoint,
/// the wrist, nor either segment length changes.
fn preserve_exit(
    profile: &RigProfile,
    limb: usize,
    before: Vec3,
    hand: HandSolution,
) -> HandSolution {
    preserve_outward_margin(profile, limb, before, hand, 0.002)
}

pub(super) fn preserve_outward_margin(
    profile: &RigProfile,
    limb: usize,
    before: Vec3,
    mut hand: HandSolution,
    limit: f64,
) -> HandSolution {
    let root = profile.roots[limb];
    let outward = mul(
        crate::clearance::body_axes(profile)[0],
        if limb == 0 { -1. } else { 1. },
    );
    let margin = dot(sub(before, root), outward).min(limit);
    if margin <= 0. {
        return hand;
    }
    let lateral = dot(sub(hand.middle, root), outward);
    if lateral >= 0.012 {
        return hand;
    }
    // Near tangency a very small lateral loss can put the elbow itself in
    // the torso. Leave a tenth of a millimetre for interpolation and packing.
    let radius = crate::clearance::core_arm_radii(profile, limb)[0];
    let gap = crate::clearance::core_torso_clearance(profile, hand.middle, hand.middle, radius);
    let target = margin.max(lateral + (0.0001 - gap).clamp(0., 0.001));
    if lateral >= target {
        return hand;
    }
    let axis = normalized(sub(hand.end, root));
    let mut remaining = 0.10_f64;
    // Refine the tangent estimate once on the actual elbow circle.
    for _ in 0..2 {
        let upper = sub(hand.middle, root);
        let lost = target - dot(upper, outward);
        let slope = dot(cross(axis, upper), outward);
        if lost <= 0. || slope.abs() <= 1e-6 {
            break;
        }
        let angle = (lost / slope).clamp(-remaining, remaining);
        let candidate = hand.swivel_elbow(root, angle);
        if dot(sub(candidate.middle, hand.middle), outward) <= 0. {
            break;
        }
        hand = candidate;
        remaining -= angle.abs();
    }
    hand
}

// Each side of a hit owns at most 49% of the same-hand gap. Use the
// adjacent hit for preparation/release, even when another limb intervenes.
fn snap_gain(hit: &Hit, neighbor: &Hit, incoming: bool) -> f64 {
    if !sticking::repeated_surface(hit, neighbor) {
        return 0.;
    }
    let gap = (hit.time - neighbor.time).abs();
    let room = smooth((gap - 0.075) / 0.05) * smooth((0.35 - gap) / 0.10);
    let accent = |v: u8| smooth((f64::from(v) - 35.) / 75.);
    let current = accent(hit.velocity);
    let adjacent = accent(neighbor.velocity);
    room * if incoming {
        current * (1. + 0.25 * (1. - adjacent))
    } else {
        0.25 * current + 0.65 * adjacent
    }
}

impl Stroke {
    // IDs are internal to one fresh worker reply. Reconstruct the same
    // bounded choices from the plan without accepting arbitrary angles.
    fn variant(mut self, id: u8) -> Option<Self> {
        match id {
            1 => self.snap = [0.; 2],
            2 if self.pivot_rate != [0.; 3] => {
                self.snap = [0.; 2];
                self.pivot_rate = [0.; 3];
            }
            3 if self.snap != [0.; 2] => {}
            4 if self.snap != [0.; 2] => self.snap = self.snap.map(|x| x * 0.5),
            _ => return None,
        }
        Some(self)
    }

    fn apply(
        &self,
        time: f64,
        profile: &RigProfile,
        limb: usize,
        mut h: HandSolution,
    ) -> HandSolution {
        let weight = if time < self.time {
            smooth((time - self.start) / (self.time - self.start))
        } else {
            smooth((self.end - time) / (self.end - self.time))
        };
        if weight <= 0. {
            return h;
        }
        h.rotation = turn(h.rotation, self.axis, self.radians * weight);
        let root = profile.roots[limb];
        let tip = add(h.tip, mul(self.shift, weight));
        let window = if time < self.time {
            self.time - self.start
        } else {
            self.end - self.time
        };
        let delta = time - self.time;
        let phase = sticking::impact_phase(delta, window);
        // An optional snare approach or flam release borrows the same
        // envelope as the rebound. It vanishes exactly at both contacts.
        let rate = self.clearance_rate[usize::from(delta >= 0.)];
        let tip = add(tip, mul(rate, delta.abs() * (1. - phase).powi(3)));
        let lift = sticking::impact_lift(delta, window, self.velocity);
        // A smooth route keeps the fast reversal in the stick. On a downward
        // corner, the wrist can take a bounded share to soften that corner.
        let share = self.wrist_share + (0.28 - self.wrist_share) * smooth(phase / 0.42);
        let lever = profile.offset(limb, h.rotation);
        let mut wrist = sub(add(tip, [0., lift * share, 0.]), lever);
        let axis = cross(lever, [0., 1., 0.]);
        let arm = dot(axis, axis).sqrt();
        if arm > 1e-8 && lift > 0. {
            // Dampen near-vertical grips as the horizontal lever collapses.
            let tilt = (1. - share) * lift * arm / (arm * arm + 0.04_f64.powi(2));
            h.rotation = turn(h.rotation, mul(axis, 1. / arm), tilt);
        }
        // Split the correction across approach and recovery. Preserve the
        // moving tip including rebound, with no extra rotation at contact.
        let rate = dot(self.pivot_rate, self.pivot_rate).sqrt();
        if rate > 1e-8 && delta != 0. && phase < 1. {
            let fixed = add(wrist, profile.offset(limb, h.rotation));
            let angle = 0.5 * rate * delta.abs() * (1. - phase).powi(3);
            h.rotation = turn(h.rotation, mul(self.pivot_rate, 1. / rate), angle);
            wrist = sub(fixed, profile.offset(limb, h.rotation));
        }
        // Shape the same impact pulse about the solved wrist. Leave the
        // pivot correction and arm travel alone. The angle is zero at impact
        // and decays with zero slope where the routed preparation takes over.
        let gain = self.snap[usize::from(delta >= 0.)];
        if gain > 0. && lift > 0. {
            let axis = cross(profile.offset(limb, h.rotation), [0., 1., 0.]);
            let radius = dot(axis, axis).sqrt();
            if radius > 1e-8 {
                let angle =
                    gain * lift * (1. + 2. * phase) * radius / (radius * radius + 0.12_f64.powi(2));
                h.rotation = turn(h.rotation, mul(axis, 1. / radius), angle);
            }
        }
        // The elbow starts to recover before the wrist. The signed envelope
        // crosses zero with matching speed even for unequal windows. Project
        // onto the elbow's arc, fading out where it cannot move vertically.
        let carry = 0.12 * delta * (1. - phase).powi(3) * (self.velocity as f64 / 127.);
        let wrist = snare_hoop::plant_wrist(self, time, profile, limb, &mut h, wrist);
        let pole = sub(h.middle, root);
        let tangent = cross(normalized(sub(wrist, root)), pole);
        let turn = carry * tangent[1] / (tangent[1].powi(2) + 0.10_f64.powi(2));
        let pole = add(pole, mul(tangent, turn));
        (h.middle, h.end) = two_bone_lengths(root, wrist, pole, profile.lengths[limb]);
        h.reachable = h.reachable && distance(wrist, h.end) < 1e-6;
        h.tip = add(h.end, profile.offset(limb, h.rotation));
        h
    }
}

fn edge_candidate(hit: &Hit) -> bool {
    match hit.instrument {
        // GM hat notes identify pedal state, not stick part. Infer an accent
        // only on unspecified hats. Never override an explicit bow or bell.
        Instrument::Hihat | Instrument::OpenHat => {
            hit.articulation == "edge"
                || (matches!(hit.articulation.as_str(), "open" | "halfOpen" | "closed")
                    && hit.velocity >= 96)
        }
        Instrument::Crash => matches!(
            hit.articulation.as_str(),
            "crash" | "edge" | "splash" | "china" | "crashChoke" | "chinaChoke" | "splashChoke"
        ),
        Instrument::Ride => hit.articulation == "edge",
        _ => false,
    }
}

struct Edge {
    point: Vec3,
    normal: Vec3,
    axis: Vec3,
    angle: f64,
    tip: Vec3,
}

// A support plane through the near lip, tangent to the shaft. The
// angle depends on bow slope, yaw and the incoming pose, not a fixed preset.
fn shoulder(piece: &KitPiece, opening: Vec3, hand: &HandSolution) -> Option<Edge> {
    let (surface, origin, scale) = crate::contact::radial_frame(piece)?;
    let [radius, height] = *surface.points.last()?;
    let [back, width] = *crate::stick_geometry::profile().terminal.last()?;
    let up = rotate(surface.rotation, [0., 1., 0.]);
    let center = add(add(origin, opening), mul(up, height * scale));
    let d = rotate(hand.rotation, [0., 0., 1.]);
    let radial = sub(sub(hand.tip, mul(d, back)), center);
    let radial = normalized(sub(radial, mul(up, dot(radial, up))));
    let point = add(center, mul(radial, radius * scale));
    let heading = normalized(sub(d, mul(up, dot(d, up))));
    let inward = -dot(radial, heading);
    if inward < 0.45 || radius * scale < back + width {
        return None;
    }
    let slope = surface
        .points
        .windows(2)
        .rev()
        .take_while(|p| (radius - p[1][0]) * scale < back + width)
        .map(|p| (p[0][1] - p[1][1]) / (p[1][0] - p[0][0]))
        .fold(0., f64::max);
    let pitch = dot(d, up).clamp(-1., 1.).asin();
    let wanted = pitch.max((inward * (slope + 0.014)).atan());
    let angle = wanted - pitch;
    if angle > 0.42 || wanted > 0.42 {
        return None;
    }
    let axis = normalized(cross(heading, up));
    let direction = add(mul(heading, wanted.cos()), mul(up, wanted.sin()));
    let normal = normalized(add(up, mul(radial, wanted.tan() / inward)));
    let tip = add(add(point, mul(normal, width)), mul(direction, back));
    if distance(tip, hand.tip) > 0.085 {
        return None;
    }
    Some(Edge {
        point,
        normal,
        axis,
        angle,
        tip,
    })
}

// Bounded bias in the *local tangent frame*. These small engineering
// preferences distinguish tip strokes from the flatter rimshot approach.
// They do not assert a second, simultaneous shaft/rim contact.
fn tip_bias(hit: &Hit, d: Vec3, normal: Vec3) -> (Vec3, f64) {
    let axis = cross(d, normal);
    if dot(axis, axis) < 1e-8 {
        return ([1., 0., 0.], 0.);
    }
    let pitch = dot(d, normal).clamp(-1., 1.).asin();
    let preferred = match hit.instrument {
        Instrument::Snare if matches!(hit.articulation.as_str(), "rimshot" | "rimshotEdge") => {
            -0.065
        }
        Instrument::Snare if hit.articulation == "sideStick" => pitch,
        Instrument::Snare | Instrument::TomHigh | Instrument::TomMid | Instrument::TomLow => {
            -0.11 - 0.08 * (hit.velocity as f64 / 127.)
        }
        Instrument::Ride if hit.articulation == "bell" => -0.16,
        Instrument::Ride | Instrument::Hihat | Instrument::OpenHat => -0.075,
        _ => pitch,
    };
    (
        normalized(axis),
        ((preferred - pitch) * 0.45).clamp(-0.065, 0.065),
    )
}

impl Motion {
    pub(super) fn shoulder_active(&self, limb: usize, time: f64) -> bool {
        let lane = &self.strokes[limb];
        let i = lane.partition_point(|s| s.end <= time);
        lane.get(i).is_some_and(|s| s.start < time && s.shoulder)
    }

    pub(super) fn apply_technique(
        &self,
        limb: usize,
        time: f64,
        p: &RigProfile,
        h: HandSolution,
    ) -> HandSolution {
        let track = &self.strokes[limb];
        let index = track.partition_point(|s| s.end <= time);
        let base = self
            .side_hold(limb, time, p)
            .unwrap_or_else(|| match track.get(index) {
                Some(s) if s.start < time => s.apply(time, p, limb, h),
                _ => h,
            });
        let hand = preserve_exit(p, limb, h.middle, self.cross_stick_at(limb, time, p, base));
        let hand = self.head_swing_at(limb, time, p, hand);
        let hand = self.cymbal_at(limb, time, p, hand);
        self.recovery_at_time(limb, time, p, hand)
    }

    fn accepts_stroke(&self, limb: usize, stroke: &Stroke) -> bool {
        let (Some(profile), Some(ctx)) = (&self.profile, &self.equipment) else {
            return false;
        };
        // As in inspect_posture_path, a conservative base route does not
        // narrow the wrist roll the player actually requested.
        let policy = self.requested_grip_profile.as_ref().unwrap_or(profile);
        let safe = |time: f64| {
            if self.count_in.is_active(time) {
                return false;
            }
            let p = profile.turned(crate::body_motion::at(&self.body_turns, time));
            let mut hands = self.performing_hands(time, &p);
            let h = preserve_exit(
                &p,
                limb,
                hands[limb].middle,
                stroke.apply(time, &p, limb, hands[limb]),
            );
            if !h.reachable
                || !policy.hand_orientation_policy_valid(limb, h.rotation)
                || !crate::posture::anatomical_violation_valid(
                    crate::posture::anatomical_violation(&p, limb, h.tip, &h),
                )
                || crate::clearance::upper_body_core(&p, limb, &h).minimum() < 0.001
            {
                return false;
            }
            hands[limb] = h;
            if crate::clearance::tool_pair_clearance(&p, &hands[0], &hands[1]) < 0.003 {
                return false;
            }
            let c = crate::equipment_motion::assess_stroke(
                &p,
                limb,
                &h,
                ctx,
                self.contact_piece_at(limb, time),
                stroke.shoulder,
            );
            c.physical_tool >= -1e-7 && c.body >= 0.
        };
        safe(stroke.time)
            && [stroke.start, stroke.end].into_iter().all(|bound| {
                let span = bound - stroke.time;
                // The shaft can graze the near lip and leave the intended
                // contact region within one normal inspection interval.
                if stroke.shoulder
                    && (1..20).any(|i| !safe(stroke.time + span.signum() * i as f64 / 4000.))
                {
                    return false;
                }
                let n = (span.abs() * 200.).ceil() as usize;
                (1..n).all(|i| safe(stroke.time + span * (i as f64 / n as f64)))
            })
    }

    fn checked_stroke(&self, limb: usize, stroke: Stroke, times: &[f64]) -> Option<Stroke> {
        // The regular clearance grid can miss a posture violation at an
        // interior control knot. Check the final inspector's samples too.
        let profile = self.profile.as_ref()?;
        let policy = self.requested_grip_profile.as_ref().unwrap_or(profile);
        let start = times.partition_point(|t| *t <= stroke.start);
        let end = times.partition_point(|t| *t < stroke.end);
        let accepted = |s: &Stroke| {
            self.accepts_stroke(limb, s)
                && times[start..end].iter().all(|&t| {
                    let p = profile.turned(crate::body_motion::at(&self.body_turns, t));
                    let controls = crate::hand_coordination::at_with_orientations(
                        &self.hand_swivels,
                        &self.hand_orientations,
                        t,
                    );
                    let (tip, pitch) = self.stroke_at(limb, t);
                    let Some(h) = self.hand_solution_at(t, limb, &p, &controls, tip, pitch) else {
                        return false;
                    };
                    let h = s.apply(t, &p, limb, h);
                    policy.hand_orientation_policy_valid(limb, h.rotation)
                        && crate::posture::anatomical_violation_valid(
                            crate::posture::anatomical_violation(&p, limb, h.tip, &h),
                        )
                })
        };
        let limit = if stroke.snap == [0.; 2] { 2 } else { 4 };
        [3, 4, 1, 2]
            .into_iter()
            .filter(|&id| id <= limit)
            .filter_map(|id| stroke.variant(id))
            .find(accepted)
    }

    pub(super) fn prepare_techniques(&mut self) {
        self.prepare_strokes(None);
    }

    pub(super) fn prepare_strokes(&mut self, saved: Option<&[u8]>) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
            || self.equipment.is_none()
        {
            return;
        }
        let times = self.inspection_times();
        let mut choices = Vec::new();
        let mut select = |motion: &Motion, limb, stroke: Stroke| {
            let chosen = match saved.and_then(|ids| ids.get(choices.len())) {
                Some(0) => None,
                Some(&id) => stroke.variant(id),
                None => motion.checked_stroke(limb, stroke, &times),
            };
            choices.push(match chosen {
                None => 0,
                Some(s) if s.snap != [0.; 2] && s.snap == stroke.snap => 3,
                Some(s) if s.snap != [0.; 2] => 4,
                Some(s) if s.pivot_rate == stroke.pivot_rate => 1,
                Some(_) => 2,
            });
            chosen
        };
        for idx in 0..self.plan.contact_events.len() {
            let ev = &self.plan.contact_events[idx];
            let (Some(limb @ 0..=1), Some(id)) = (ev.limb, ev.hit_id) else {
                continue;
            };
            if ev.role != ContactRole::Primary || ev.tool_part != ToolPart::StickTip {
                continue;
            }
            let lane = &self.limbs[limb];
            let at = lane.partition_point(|&i| self.plan.hits[i].time < ev.time);
            let Some(hit) = lane.get(at).map(|&i| &self.plan.hits[i]) else {
                continue;
            };
            if hit.id != id {
                continue;
            }
            let Some(piece) = self.plan.kit.iter().find(|p| p.id == hit.piece_id) else {
                continue;
            };
            // The routed crossing owns fast rolls and flams. Independent
            // single-hand adjustments could both pass between contact samples.
            let other = &self.limbs[1 - limb];
            let first = other.partition_point(|&i| self.plan.hits[i].time < hit.time - 0.110);
            if other[first..]
                .iter()
                .map(|&i| &self.plan.hits[i])
                .take_while(|h| h.time <= hit.time + 0.110)
                .any(|h| distance(h.target, hit.target) < 0.18)
            {
                continue;
            }
            let window = |i: usize| {
                lane.get(i).map_or(0.110, |&i| {
                    ((self.plan.hits[i].time - hit.time).abs() * 0.49).min(0.110)
                })
            };
            let pre = window(at.wrapping_sub(1));
            let post = window(at + 1);
            let shortest = pre.min(post);
            if shortest < 0.022 {
                continue;
            }
            let hand = pose_hands(&self.evaluate_rig(hit.time))[limb];
            let before = pose_hands(&self.evaluate_rig(hit.time - PROBE))[limb].end;
            let after = pose_hands(&self.evaluate_rig(hit.time + PROBE))[limb].end;
            let share = wrist_share(before[1], hand.end[1], after[1], pre, post, hit.velocity);
            let lift = sticking::impact_lift(-PROBE, pre, hit.velocity)
                + sticking::impact_lift(PROBE, post, hit.velocity);
            let mut jump = mul(sub(add(before, after), mul(hand.end, 2.)), 1. / PROBE);
            jump[1] += lift * share / PROBE;
            let (axis, radians) = tip_bias(
                hit,
                rotate(hand.rotation, [0., 0., 1.]),
                ev.local_normal.unwrap_or([0., 1., 0.]),
            );
            let base = Stroke {
                time: hit.time,
                start: hit.time - pre,
                end: hit.time + post,
                axis,
                radians,
                shift: [0.; 3],
                velocity: hit.velocity,
                wrist_share: share,
                snap: [at.wrapping_sub(1), at + 1].map(|i| {
                    lane.get(i)
                        .map_or(0., |&j| snap_gain(hit, &self.plan.hits[j], i < at))
                }),
                pivot_rate: corner_pivot(sub(hand.tip, hand.end), jump),
                clearance_rate: [[0.; 3]; 2],
                planted_tip: None,
                shoulder: false,
            };
            let edge = edge_candidate(hit)
                .then(|| shoulder(piece, ev.mechanism_offset, &hand))
                .flatten()
                .filter(|e| shortest >= 0.045 && distance(e.tip, hand.tip) <= shortest * 0.75)
                .and_then(|e| {
                    let s = Stroke {
                        shoulder: true,
                        axis: e.axis,
                        radians: e.angle,
                        // Reserve 0.4 micrometres for f32 marker rounding.
                        // A rounded centre just below a tangent would lose
                        // its whole-shaft support certificate on replay.
                        shift: add(sub(e.tip, hand.tip), mul(e.normal, 4e-7)),
                        ..base
                    };
                    select(self, limb, s).map(|s| (e, s))
                });
            let Some((edge, s)) = edge else {
                // A tip-only crash retains the routed pitch. Its lift,
                // pivot and carry all vanish at the impact envelope's end.
                // A later elbow constraint belongs to the return stroke
                // and must not cancel a safe rebound at this contact.
                let mut base = base;
                if hit.instrument == Instrument::Crash
                    && limb == 1
                    && base.radians == 0.
                    && self.recovery_at(hit.time).is_some()
                {
                    base.start = base.start.max(hit.time - sticking::IMPACT_WINDOW);
                    base.end = base.end.min(hit.time + sticking::IMPACT_WINDOW);
                }
                if let Some(s) = select(self, limb, base) {
                    self.strokes[limb].push(s);
                }
                continue;
            };
            self.strokes[limb].push(s);
            let event = &mut self.plan.contact_events[idx];
            event.tool_part = ToolPart::StickShoulder;
            event.surface_id = "edge".into();
            event.id = format!("hit:{id}:edge");
            let scale = piece.radius / piece.geometry.as_ref().unwrap().reference_radius;
            event.local_point = mul(sub(edge.point, piece.position), 1. / scale);
            event.local_normal = Some(edge.normal);
        }
        self.stroke_choices = choices;
        self.prepare_snare_hoops(&times);
        self.prepare_side_holds(&times);
        self.prepare_cross_sticks(&times);
        self.prepare_head_swings(&times);
        self.prepare_cymbal_returns(&times);
    }
}

/// Accent anticipation and follow-through, summed without restarting the
/// previous nod. Saturation keeps simultaneous hits within one small gesture.
pub(super) fn accent_motion(hits: &[Hit], time: f64) -> f64 {
    let start = hits.partition_point(|h| h.time < time - 0.246);
    let mut energy = 0.;
    for hit in hits[start..].iter().take_while(|h| h.time <= time + 0.105) {
        if hit.limb.is_none() {
            continue;
        }
        let beat = match hit.instrument {
            Instrument::Kick | Instrument::Crash | Instrument::Snare => 1.,
            Instrument::TomHigh | Instrument::TomMid | Instrument::TomLow => 0.74,
            _ => 0.28,
        };
        let dt = time - hit.time;
        let envelope = if dt < 0.035 {
            smooth((dt + 0.105) / 0.140)
        } else {
            smooth((0.246 - dt) / 0.211)
        };
        energy += envelope * beat * smooth((hit.velocity as f64 - 45.) / 75.);
    }
    0.013 * energy / (0.8 + energy)
}

#[cfg(test)]
#[path = "stroke_technique_tests.rs"]
mod tests;
