//! Only generated for a mapped choked cymbal and a free opposite hand.
use super::*;
impl Motion {
    pub(super) fn prepare_chokes(&mut self, grid: &[f64]) {
        self.plan.choke_grabs.clear();
        for (id, hit) in self
            .plan
            .hits
            .iter()
            .enumerate()
            .filter(|(_, h)| {
                matches!(
                    h.articulation.as_str(),
                    "crashChoke" | "rideChoke" | "splashChoke" | "chinaChoke"
                )
            })
            .take(64)
        {
            let Some(striker @ 0..=1) = hit.limb else {
                continue;
            };
            let l = 1 - striker;
            let t = hit.time + 0.120;
            let start = t - 0.15;
            let end = t + 0.43;
            let lane = &self.limbs[l];
            let idx = lane.partition_point(|&i| self.plan.hits[i].time <= start - 0.025);
            if lane
                .get(idx)
                .is_some_and(|&i| self.plan.hits[i].time < end + 0.025)
                || self
                    .recoveries
                    .iter()
                    .chain(&self.refinements)
                    .flatten()
                    .any(|r| r.start < end && start < r.end)
                || self.plan.hits[id + 1..]
                    .iter()
                    .take_while(|h| h.time < t + 0.07)
                    .any(|h| h.piece_id == hit.piece_id)
                || start < -crate::model::PRE_ROLL
                || t + 0.07 > self.plan.duration + crate::model::TAIL
            {
                continue;
            }
            let Some(piece) = self
                .plan
                .kit
                .iter()
                .find(|p| p.id == hit.piece_id && p.geometry.is_some())
            else {
                continue;
            };
            let mut grab = None;
            let free = self.limbs[striker]
                .get(self.limbs[striker].partition_point(|&i| i <= id))
                .is_none_or(|&i| self.plan.hits[i].time >= t + 0.65);
            if free
                && self.recoveries[striker]
                    .iter()
                    .chain(&self.refinements[striker])
                    .all(|r| r.start > t + 0.65 || r.end < start)
            {
                if let Some(samples) = self.recovery_samples(striker, t - 0.06, t + 0.61, grid) {
                    for offset in [0., -0.025, 0.03] {
                        let Some(anchor) = self.recovery_sample(striker, t + offset) else {
                            continue;
                        };
                        let pose = anchor.hands[striker];
                        let hold = Recovery {
                            start: t - 0.06,
                            peak: t + offset,
                            release: t + 0.30,
                            end: t + 0.61,
                            movement: Movement::Reach {
                                pose,
                                lift: 0.,
                                ret: [0.; 3],
                            },
                        };
                        if self.check_recovery(striker, hold, &samples).is_none() {
                            continue;
                        }
                        let slot = self.recoveries[striker].partition_point(|r| r.end < start);
                        self.recoveries[striker].insert(slot, hold);
                        grab = self.find_grab(l, t, start, end, piece, grid);
                        if grab.is_some() {
                            break;
                        }
                        self.recoveries[striker].remove(slot);
                    }
                }
            }
            let Some((path, edge, normal)) =
                grab.or_else(|| self.find_grab(l, t, start, end, piece, grid))
            else {
                continue;
            };
            self.plan.choke_grabs.push(crate::model::ChokeGrab {
                hit_id: id,
                limb: l,
                time: t,
                edge,
                normal,
            });
            self.recoveries[l].push(path);
            self.recoveries[l].sort_by(|a, b| a.start.total_cmp(&b.start));
        }
    }

    fn find_grab(
        &self,
        l: usize,
        t: f64,
        start: f64,
        end: f64,
        piece: &crate::model::KitPiece,
        grid: &[f64],
    ) -> Option<(Recovery, Vec3, Vec3)> {
        let at = self.recovery_sample(l, t)?;
        let p = &at.p;
        let root = p.roots[l];
        let (center, normal, radius) = crate::contact::surface(piece);
        let (center, normal) = crate::contact::radial_frame(piece)
            .map_or((center, normal), |(profile, origin, _)| {
                (origin, rotate(profile.rotation, [0., 1., 0.]))
            });
        let projected = sub(root, center);
        let near = normalized(sub(projected, mul(normal, dot(projected, normal))));
        let side = cross(normal, near);
        let mut targets = Vec::new();
        // Reach with the pad beyond the stick grip. Keep the stick in the
        // remaining fingers and test its entire length, including the butt.
        let pad = add(p.grip_offsets[l], mul(local_forearm(p, l), 0.035));
        for azimuth in [0., 0.35, -0.35, 0.7, -0.7, 1., -1.] {
            let ray = normalized(add(near, mul(side, azimuth)));
            let (edge, n) = crate::contact::project_surface(piece, add(center, mul(ray, radius)));
            for pitch in [-0.3, -0.6, -0.9, 0., 0.3] {
                for yaw in [-1.4, -1., -0.6, -0.2, 0.2, 0.6, 1., 1.4] {
                    let rotation = turn(
                        crate::rig::pitch_rotation(p.contact_rotations[l], pitch),
                        [0., 1., 0.],
                        yaw,
                    );
                    let end_joint = sub(edge, rotate(rotation, pad));
                    let tip = add(end_joint, p.offset(l, rotation));
                    for swivel in [0., 0.4, -0.4, 0.8, -0.8] {
                        let pose = p.solve_hand_with_rotation(l, tip, rotation, swivel);
                        if !pose.reachable
                            || distance(pose.end, end_joint) > 1e-7
                            || !crate::posture::anatomical(p, l, tip, &pose)
                        {
                            continue;
                        }
                        let mut hands = at.hands;
                        hands[l] = pose;
                        if !self
                            .recovery_limits(t, l, p, hands)
                            .iter()
                            .all(|&x| x >= -1e-10)
                        {
                            continue;
                        }
                        let cost = distance(at.hands[l].tip, tip)
                            + distance(at.hands[l].middle, pose.middle);
                        targets.push((cost, pose, edge, n));
                    }
                }
            }
        }
        targets.sort_by(|a, b| a.0.total_cmp(&b.0));
        if targets.is_empty() {
            return None;
        }
        let samples = self.recovery_samples(l, start, end, grid)?;
        let i = samples.partition_point(|s| s.t < t);
        for (_, pose, edge, normal) in targets.into_iter().take(32) {
            for lift in [0.06, 0.10, 0., 0.14] {
                let mut path = Recovery {
                    start,
                    peak: t,
                    release: t + 0.07,
                    end,
                    movement: Movement::Reach {
                        pose,
                        lift,
                        ret: [0.; 3],
                    },
                };
                if self.check_recovery(l, path, &samples[..i]).is_none() {
                    continue;
                }
                for dt in [0.225, 0.3, 0.425] {
                    path.end = t + dt;
                    for ret in [
                        [0.; 3],
                        [0., 0.05, 0.],
                        [0., 0.12, 0.],
                        [0.08, 0.04, 0.],
                        [-0.08, 0.04, 0.],
                        [0., 0.06, -0.08],
                        [0., 0.04, 0.08],
                        [0., -0.04, 0.],
                    ] {
                        path.movement = Movement::Reach { pose, lift, ret };
                        if self
                            .check_recovery(
                                l,
                                path,
                                &samples[i - 1..samples.partition_point(|s| s.t < t + dt)],
                            )
                            .is_some()
                        {
                            return Some((path, edge, normal));
                        }
                    }
                }
                break;
            }
        }
        None
    }
}
