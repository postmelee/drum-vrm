//! A grip knot a fraction of a millisecond from an impact can send
//! the wrist across a large arc while the stick tip barely moves.
//! Resolve only the free side of the hit, after the torso turn is known.
use super::transfer_pace::{motion, rapid_crossing, CHECK_HZ};
use super::*;
use std::f64::consts::{PI, TAU};

const STEP: f64 = 4. / CHECK_HZ;
const WINDOW: f64 = 0.040;
const MIN_WINDOW: f64 = 0.010;
const MAX_TRIALS: usize = 64;

#[derive(Clone, Copy)]
enum GripArc {
    Direct,
    Follow,
    Offset(f64),
}

#[derive(Clone, Copy)]
pub(in crate::motion) struct Impact {
    hit: f64,
    pub(super) edge: f64,
    contact: HandSolution,
    outer: HandSolution,
    // Elbow adjustment in fractions of upper-arm length.
    ahead: f64,
    lift: f64,
    slope: f64,
    arc: GripArc,
}

fn bearing(h: HandSolution) -> Option<Vec3> {
    let line = normalized(sub(h.tip, h.middle));
    let lower = sub(h.end, h.middle);
    let radial = sub(lower, mul(line, dot(lower, line)));
    (dot(radial, radial) > 1e-12).then(|| normalized(radial))
}

// The orientation mapping the socket onto the new shaft still has one
// free twist. Project onto the nearest wrist-flex boundary if needed.
// This turns neither the wrist position nor the reconstructed tip.
fn ease_flex(p: &RigProfile, l: usize, h: &mut HandSolution, limit: f64) {
    let actual = normalized(sub(h.end, h.middle));
    let neutral = rotate(h.rotation, local_forearm(p, l));
    let target = crate::posture::MAX_WRIST_SWING.cos();
    let cosine = dot(actual, neutral);
    if cosine >= target {
        return;
    }
    let axis = normalized(sub(h.tip, h.end));
    let axial = dot(neutral, axis) * dot(actual, axis);
    let a = cosine - axial;
    let b = dot(cross(axis, neutral), actual);
    let angle = b.atan2(a);
    let half = ((target - axial) / a.hypot(b).max(1e-12))
        .clamp(-1., 1.)
        .acos();
    let twist = angle - angle.clamp(-half, half);
    h.rotation = turn(h.rotation, axis, twist.clamp(-limit, limit));
}

impl Impact {
    fn start(&self) -> f64 {
        self.hit.min(self.edge)
    }
    fn end(&self) -> f64 {
        self.hit.max(self.edge)
    }

    fn pose(&self, l: usize, t: f64, p: &RigProfile, old: HandSolution) -> Option<HandSolution> {
        if t <= self.start() || t >= self.end() {
            return Some(old);
        }
        let u = (t - self.hit) / (self.edge - self.hit);
        // Cubic Hermite with the selected initial slope and a flat
        // far end. We follow the original moving tip at both ends.
        let w = smooth(u) + self.slope * u * (1. - u).powi(2);
        let bell = 4. * u * (1. - u);
        let a = self.contact;
        let b = self.outer;
        let [upper, lower] = p.lengths[l];
        let root = p.roots[l];
        let guide = normalized(sub(lerp(a.middle, b.middle, w), root));
        let forward = crate::clearance::body_axes(p)[1];
        let bias = add(mul(forward, self.ahead), [0., self.lift, 0.]);
        // Fade into the moving route. Match its direction and velocity at
        // the join while suppressing the original turn near the impact.
        let rejoin = match self.arc {
            GripArc::Follow => u * (2. - u),
            _ => u.powi(4),
        };
        let aimed = normalized(add(guide, mul(bias, bell)));
        let original = normalized(sub(old.middle, root));
        let middle = add(root, mul(normalized(lerp(aimed, original, rejoin)), upper));

        // The wrist is on the intersection of two spheres about the
        // elbow and moving tip. Blending the radial vectors can pass
        // through zero near a half turn. Interpolate their angle instead.
        let start = bearing(a)?;
        let end = bearing(b)?;
        let angle = |axis| {
            dot(cross(start, end), axis).atan2(dot(start, end) - dot(start, axis) * dot(end, axis))
        };
        let axis = normalized(sub(old.tip, middle));
        let reference = normalized(add(
            normalized(sub(a.tip, a.middle)),
            normalized(sub(b.tip, b.middle)),
        ));
        let center = angle(reference);
        let arc = center + (angle(axis) - center + PI).rem_euclid(TAU) - PI;
        let angle = match self.arc {
            GripArc::Offset(radians) => arc * w + radians * bell,
            _ => arc * w,
        };
        let pole = rotate(turn([0., 0., 0., 1.], axis, angle), start);
        let pole = if rejoin > 0. {
            lerp(pole, bearing(old)?, rejoin)
        } else {
            pole
        };
        let mut rotation = blend(blend(a.rotation, b.rotation, w), old.rotation, rejoin);
        let offset = p.offset(l, rotation);
        let (end, tip) =
            two_bone_lengths(middle, old.tip, pole, [lower, distance(offset, [0.; 3])]);
        if distance(tip, old.tip) > 1e-9 {
            return None;
        }
        let goal = sub(old.tip, end);
        let normal = cross(offset, goal);
        let length = dot(normal, normal).sqrt();
        if length > 1e-14 {
            rotation = turn(
                rotation,
                mul(normal, 1. / length),
                length.atan2(dot(offset, goal)),
            );
        } else if dot(offset, goal) <= 0. {
            return None;
        }
        let mut h = HandSolution {
            middle,
            end,
            rotation,
            tip: old.tip,
            reachable: old.reachable,
        };
        ease_flex(p, l, &mut h, bell * (1. - rejoin));
        Some(h)
    }

    // A long correction can overlap a second change of direction in a
    // fast swing. Try rejoining before it. Compare the two releases on
    // the *same* longer interval, including motion after the short join.
    fn early_release(
        self,
        m: &Motion,
        l: usize,
        rows: &[Sample],
        jump: f64,
        grid: &[f64],
    ) -> Option<Self> {
        let at = self.hit + STEP;
        let early = m.transfer_samples(l, self.hit, self.hit + MIN_WINDOW, grid, Some(at))?;
        if early.iter().any(|s| !s.hands[l].reachable) {
            return None;
        }
        let short = Self::fit(m, l, &early, false, jump, GripArc::Direct)?;
        let evaluate = |curve: Self| {
            rows.iter()
                .map(|s| curve.pose(l, s.t, &s.p, s.hands[l]))
                .collect::<Option<Vec<_>>>()
        };
        let trial = evaluate(short)?;
        let probe = rows.partition_point(|s| s.t < at - 1e-9);
        if distance(self.contact.end, trial[probe].end) > 8. * STEP {
            return None;
        }
        let held = evaluate(self)?;
        let old = motion(rows, |i| rows[i].hands[l]);
        let longer = motion(rows, |i| held[i]);
        let cost = motion(rows, |i| trial[i]);
        (cost.gentler_release(&longer, &old)
            && rows
                .iter()
                .zip(trial)
                .take_while(|(s, _)| s.t < short.edge)
                .all(|(s, h)| s.allows_hand(m, l, h)))
        .then_some(short)
    }

    // Order shapes by wrist speed, breaking close ties with the
    // elbow speed and the size of the first step out of the contact.
    fn fit(
        m: &Motion,
        l: usize,
        rows: &[Sample],
        reverse: bool,
        jump: f64,
        arc: GripArc,
    ) -> Option<Self> {
        let first = if reverse { rows.len() - 1 } else { 0 };
        let last = rows.len() - 1 - first;
        let hit = rows[first].t;
        let edge = rows[last].t;
        let contact = rows[first].hands[l];
        let outer = rows[last].hands[l];
        let at = hit + (edge - hit).signum() * STEP;
        let index = rows.partition_point(|s| s.t < at - 1e-9);
        let old = motion(rows, |i| rows[i].hands[l]);
        let score = |curve: &Self, bound: f64| {
            let evaluate = |s: &Sample| curve.pose(l, s.t, &s.p, s.hands[l]);
            let step = distance(contact.end, evaluate(&rows[index])?.end);
            if step >= 0.8 * jump || (!matches!(arc, GripArc::Direct) && step > 8. * STEP) {
                return None;
            }
            // Reject bad directions cheaply. Every winner must still
            // clear the complete grid, including the other arm's curve.
            if !rows
                .iter()
                .step_by(12)
                .all(|s| evaluate(s).is_some_and(|h| s.allows_hand(m, l, h)))
            {
                return None;
            }
            let trial = rows.iter().map(evaluate).collect::<Option<Vec<_>>>()?;
            let cost = motion(rows, |i| trial[i]);
            let value = cost.peak[1] + 0.25 * cost.peak[0] + 0.5 * step / STEP;
            (value < bound
                && cost.smoother_joints(&old)
                && cost.no_harder_stop(&old)
                && rows.iter().zip(trial).all(|(s, h)| s.allows_hand(m, l, h)))
            .then_some(value)
        };
        let mut best = None;
        let mut bound = f64::INFINITY;
        for slope in [0., 1., 2.] {
            for ahead in [0., -0.01, 0.01, -0.04, 0.04] {
                for lift in [0., 0.025, -0.025, 0.035, -0.035, 0.05, -0.05] {
                    let curve = Self {
                        hit,
                        edge,
                        contact,
                        outer,
                        ahead,
                        lift,
                        slope,
                        arc,
                    };
                    if let Some(value) = score(&curve, bound) {
                        best = Some(curve);
                        bound = value;
                    }
                }
            }
        }
        best
    }
}

impl Motion {
    pub(in crate::motion) fn at_impact(
        &self,
        l: usize,
        t: f64,
        p: &RigProfile,
        h: HandSolution,
    ) -> HandSolution {
        let lane = &self.impacts[l];
        lane.get(lane.partition_point(|row| row.end() <= t))
            .and_then(|i| i.pose(l, t, p, h))
            .unwrap_or(h)
    }

    pub(in crate::motion) fn prepare_impacts(&mut self) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
            || self.equipment.is_none()
        {
            return;
        }
        let grid = self.inspection_times();
        for l in 0..2 {
            let mut trials = 0;
            let lane = &self.limbs[l];
            'hits: for (i, &id) in lane.iter().enumerate() {
                let t = self.plan.hits[id].time;
                let Some((start, end)) = self.count_in.free_interval(t, WINDOW) else {
                    continue;
                };
                let time = |j: usize| self.plan.hits[lane[j]].time;
                // Divide short same-hand gaps once. Either hit may need a
                // correction without overwriting the other side's solution.
                let lo = if i == 0 {
                    start.max(0.)
                } else {
                    start.max((t + time(i - 1)) * 0.5)
                };
                let hi = if i + 1 == lane.len() {
                    end
                } else {
                    end.min((t + time(i + 1)) * 0.5)
                };
                let hand = |m: &Self, at| m.playback_arms(at)?.hands[l];
                let Some(contact) = hand(self, t).filter(|h| h.reachable) else {
                    continue;
                };
                for edge in [lo, hi] {
                    let width = (edge - t).abs();
                    if width < MIN_WINDOW {
                        continue;
                    }
                    let sign = (edge - t).signum();
                    let Some(next) = hand(self, t + sign * STEP).filter(|h| h.reachable) else {
                        continue;
                    };
                    let jump = distance(contact.end, next.end);
                    if jump <= 8. * STEP
                        || jump <= 2. * distance(contact.tip, next.tip)
                        || self.protected_gesture(l, t.min(edge), t.max(edge))
                    {
                        continue;
                    }
                    let crossing = sign > 0.
                        && lane.get(i + 1).is_some_and(|&next| {
                            rapid_crossing(l, &self.plan.hits[id], &self.plan.hits[next])
                        });
                    if let Some(turn) = self.find_impact(l, t, edge, jump, &grid, crossing) {
                        self.impacts[l].push(turn);
                    }
                    trials += 1;
                    if trials == MAX_TRIALS {
                        break 'hits;
                    }
                }
            }
        }
    }

    fn find_impact(
        &self,
        l: usize,
        t: f64,
        edge: f64,
        jump: f64,
        grid: &[f64],
        crossing: bool,
    ) -> Option<Impact> {
        let sign = (edge - t).signum();
        let span = (edge - t).abs();
        let shorter = [0.032, 0.024, 0.016, MIN_WINDOW]
            .into_iter()
            .filter(|&width| width < span - 1e-9)
            .map(|width| t + sign * width);
        let mut deferred = Vec::new();
        for edge in std::iter::once(edge).chain(shorter) {
            let at = t + sign * STEP;
            let rows = self.transfer_samples(l, t.min(edge), t.max(edge), grid, Some(at))?;
            if rows.iter().all(|s| s.hands[l].reachable) {
                if let Some(curve) = Impact::fit(self, l, &rows, sign < 0., jump, GripArc::Direct) {
                    if crossing && edge - t > MIN_WINDOW + 1e-9 {
                        if let Some(short) = curve.early_release(self, l, &rows, jump, grid) {
                            return Some(short);
                        }
                    }
                    return Some(curve);
                }
                deferred.push(rows);
            }
        }
        // At a tight pass a straight interpolation of the grip can run
        // out of space. Follow the routed hand sooner or bend around the
        // elbow-to-tip axis. Keep both endpoints and the same limits.
        let turn = 8_f64.to_radians();
        for rows in deferred {
            for arc in [
                GripArc::Follow,
                GripArc::Offset(turn),
                GripArc::Offset(-turn),
            ] {
                if let Some(curve) = Impact::fit(self, l, &rows, sign < 0., jump, arc) {
                    return Some(curve);
                }
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alternate_grip_arcs_keep_the_bead_lengths_and_moving_join() {
        let (mut m, _) = super::super::free_transfer_tests::planned(&[(191, 43, 96)], &[1]);
        let original = m.impacts[1].pop().unwrap();
        let sample = |t| m.recovery_sample(1, t).unwrap();
        let step = |u| sample(original.hit + u * (original.edge - original.hit));
        let midpoint = step(0.5);
        let direct = original
            .pose(1, midpoint.t, &midpoint.p, midpoint.hands[1])
            .unwrap();
        for arc in [
            GripArc::Follow,
            GripArc::Offset(8_f64.to_radians()),
            GripArc::Offset(-8_f64.to_radians()),
        ] {
            let turn = Impact { arc, ..original };
            let pose = |s: &Sample| turn.pose(1, s.t, &s.p, s.hands[1]).unwrap();
            assert!(distance(pose(&midpoint).end, direct.end) > 1e-5);
            for t in [turn.hit - STEP, turn.hit, turn.edge, turn.edge + STEP] {
                let s = sample(t);
                let h = pose(&s);
                assert_eq!(h.end, s.hands[1].end);
                assert_eq!(h.middle, s.hands[1].middle);
                assert_eq!(h.rotation, s.hands[1].rotation);
            }
            for i in 1..160 {
                let s = step(i as f64 / 160.);
                let h = pose(&s);
                let [upper, lower] = s.p.lengths[1];
                assert_eq!(h.tip, s.hands[1].tip);
                assert!((distance(s.p.roots[1], h.middle) - upper).abs() < 1e-8);
                assert!((distance(h.middle, h.end) - lower).abs() < 1e-8);
                assert!(distance(add(h.end, s.p.offset(1, h.rotation)), h.tip) < 1e-8);
            }
            let near = sample(turn.edge - 1e-6);
            assert!(distance(pose(&near).end, near.hands[1].end) < 1e-8);
            assert!(distance(pose(&near).middle, near.hands[1].middle) < 1e-8);
        }
    }
}
