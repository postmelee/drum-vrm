//! Coordinate both arms through a hat release or a snare roll. Inspect the
//! routed pose (including rebound and clearance) before choosing any change.
use super::{
    add,
    clearance_arc::{packed, Sample},
    distance, dot, forearm_roll, lerp, mul, smooth, sub, two_bone_lengths, Motion,
};
use crate::{
    model::{Hit, Instrument, Vec3},
    rig::{HandSolution, RigProfile},
};

#[path = "crash_follow.rs"]
mod crash_follow;
#[path = "free_turn.rs"]
mod free_turn;
#[path = "hat_approach.rs"]
mod hat_approach;
#[path = "snare_exchange.rs"]
mod snare_exchange;
#[path = "tom_transfer.rs"]
mod tom_transfer;

const HZ: f64 = 960.;
const MAX_PHRASES: usize = 16;
const SHARP_TURN: f64 = 1.2;
const TOM_ENTRY_RADIUS: f64 = 0.018;

// Read only the ordered hand hits. The tom hand is still travelling when
// the other hand starts the roll. This does not split or reassign snare hits.
fn tom_roll_entry(hands: &[&Hit]) -> Option<(usize, f64)> {
    let [tom, first, _, _] = hands else {
        return None;
    };
    if !matches!(
        tom.instrument,
        Instrument::TomHigh | Instrument::TomMid | Instrument::TomLow
    ) || !hands[1..].iter().all(|h| {
        h.instrument == Instrument::Snare
            && h.articulation == "center"
            && h.piece_id == first.piece_id
    }) || !hands.windows(2).all(|w| {
        w[0].limb != w[1].limb && (1..=100_000).contains(&w[1].time_us.saturating_sub(w[0].time_us))
    }) {
        return None;
    }
    Some((tom.limb?, first.time))
}

fn hat_to_crash(a: &Hit, b: &Hit) -> bool {
    matches!(a.instrument, Instrument::Hihat | Instrument::OpenHat)
        && b.instrument == Instrument::Crash
        && (0.12..=0.35).contains(&(b.time - a.time))
}

fn crash_to_snare(a: &Hit, b: &Hit) -> bool {
    a.instrument == Instrument::Crash
        && b.instrument == Instrument::Snare
        && b.articulation != "sideStick"
        && (0.2..=0.55).contains(&(b.time - a.time))
}

#[derive(Clone, Copy, Debug)]
pub(super) struct HatRelease {
    start: f64,
    end: f64,
    left: f64,
    takes_hat: bool,
}

#[derive(Clone, Copy, PartialEq)]
enum Focus {
    Elbow,
    Hat,
    Recovery,
    RollContact,
    RollTravel,
}

// The crossing arm can encounter several different constraints in less
// than one bridge width. Keep an elbow guide for the whole gesture. At
// playback the wrist still comes from the original solved hand.
pub(super) struct Recovery {
    start: f64,
    end: f64,
    poles: Vec<(f64, Vec3)>,
}

impl Recovery {
    fn project(p: &RigProfile, hand: HandSolution, pole: Vec3) -> Option<HandSolution> {
        let root = p.roots[1];
        let (middle, wrist) = two_bone_lengths(root, hand.end, sub(pole, root), p.lengths[1]);
        (distance(wrist, hand.end) < 1e-7).then_some(HandSolution { middle, ..hand })
    }

    fn at(&self, time: f64, p: &RigProfile, hand: HandSolution) -> Option<HandSolution> {
        if time <= self.start || time >= self.end {
            return Some(hand);
        }
        let i = self.poles.partition_point(|(t, _)| *t < time);
        let (a, left) = self.poles[i - 1];
        let (b, right) = self.poles[i];
        let pole = lerp(left, right, (time - a) / (b - a));
        let guided = Self::project(p, hand, pole)?;
        // The wrist can curve between two valid poles. Preserve the side
        // of the socket on the actual pose, including fractional seeks.
        let guided = super::technique::preserve_outward_margin(p, 1, hand.middle, guided, 0.0001);
        // Legal knots don't guarantee a legal arc. An elbow already inward
        // of the socket can still be clear of the torso. Check the packed
        // arm itself while preserving the wrist and grip on fractional seeks.
        let cosine = guided.wrist_cosine(p, 1);
        let limit = crate::posture::MAX_WRIST_SWING.cos();
        let core = crate::clearance::CoreQuery::new(p, 1);
        let overlap = core.penetration(&packed(guided));
        if cosine >= limit && overlap == 0. {
            return Some(guided);
        }
        let required = limit.min(hand.wrist_cosine(p, 1));
        let allowed = core.penetration(&packed(hand));
        if cosine >= required && overlap <= allowed {
            return Some(guided);
        }
        let mut best = hand;
        let (mut ok, mut bad) = (0., 1.);
        for _ in 0..12 {
            let f = 0.5 * (ok + bad);
            let h = Self::project(p, hand, lerp(hand.middle, guided.middle, f))?;
            if h.wrist_cosine(p, 1) >= required && core.penetration(&packed(h)) <= allowed {
                ok = f;
                best = h;
            } else {
                bad = f;
            }
        }
        Some(best)
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct Bridge {
    start: f64,
    end: f64,
    poles: [Vec3; 2],
    guide: Guide,
}

#[derive(Clone, Copy, Debug)]
enum Guide {
    Arc {
        pivot: Option<[Vec3; 2]>,
        weight: f64,
        swivel: f64,
    },
    Hat(hat_approach::Approach),
    Transfer(f64),
    HoldGrip,
    Follow,
}

impl Bridge {
    fn at(self, l: usize, time: f64, p: &RigProfile, base: HandSolution) -> Option<HandSolution> {
        if time <= self.start || time >= self.end {
            return Some(base);
        }
        let u = (time - self.start) / (self.end - self.start);
        let (pivot, weight, swivel) = match self.guide {
            // The first pole is the exact impact elbow. Interpolate from
            // there immediately so a bend-plane change in the first tick
            // cannot leak through a fade-in. Ease out into the live route.
            Guide::Transfer(turn) => (None, smooth(4. * (1. - u)), turn * smooth(4. * u)),
            Guide::Hat(guide) => return guide.at(time, p, base, self.poles),
            Guide::HoldGrip => return Some(base),
            Guide::Follow => return self.follow_at(time, p, base),
            Guide::Arc {
                pivot,
                weight,
                swivel,
            } => {
                let ramp = if pivot.is_some() { 2. } else { 4. };
                (pivot, weight * smooth(ramp * u.min(1. - u)), swivel)
            }
        };
        let hand = if let Some(wrist) = pivot {
            base.pivot_toward(lerp(wrist[0], wrist[1], u), weight)
        } else {
            base
        };
        let pole = lerp(base.middle, lerp(self.poles[0], self.poles[1], u), weight);
        let (middle, actual) =
            two_bone_lengths(p.roots[l], hand.end, sub(pole, p.roots[l]), p.lengths[l]);
        (distance(actual, hand.end) < 1e-7)
            .then_some(HandSolution { middle, ..hand }.swivel_elbow(p.roots[l], swivel * weight))
    }
}

fn turn(a: HandSolution, b: HandSolution, c: HandSolution) -> f64 {
    let delta = |x, y, z| distance(add(x, z), mul(y, 2.));
    delta(a.middle, b.middle, c.middle).hypot(delta(a.end, b.end, c.end)) * HZ
}

// Penalize sharp turns both between adjacent samples and across four ticks.
// Include peak wrist speed so a quieter hit cannot hide a faster return.
fn effort(hands: &[HandSolution]) -> f64 {
    let mut peak: f64 = 0.;
    let mut cost = 0.;
    let mut speed: f64 = 0.;
    for w in hands.windows(3) {
        let dv = turn(w[0], w[1], w[2]);
        peak = peak.max(dv);
        cost += dv * dv;
        speed = speed.max(distance(w[1].end, w[2].end) * HZ);
    }
    let mut coarse_peak: f64 = 0.;
    for w in hands.windows(9) {
        let d = turn(w[0], w[4], w[8]) / 4.;
        coarse_peak = coarse_peak.max(d);
        cost += d * d * 0.5;
    }
    cost + peak * peak + speed * speed * 1.2 + coarse_peak * coarse_peak
}

fn smoother_return(old: &[Sample], new: &[Sample]) -> bool {
    // Anatomical, physical tool, arm and torso limits apply at each
    // sample. Compare the two broader proxies over the whole gesture.
    let mut before = [0_f64; 2];
    let mut after = [0_f64; 2];
    for (a, b) in old.iter().zip(new) {
        let limits = |s: &Sample| {
            let [tool, _, shaft, skin, core, anatomy, palm] = s.before[0];
            [
                tool, shaft, skin, core, anatomy, palm, s.pair[0], s.pair[1], s.pair[3],
            ]
        };
        if limits(a)
            .into_iter()
            .zip(limits(b))
            .any(|(x, y)| y < x.min(0.) - 1e-10)
        {
            return false;
        }
        for (s, minima) in [(a, &mut before), (b, &mut after)] {
            minima[0] = minima[0].min(s.before[0][1]);
            minima[1] = minima[1].min(s.pair[2]);
        }
    }
    let wrist = |s: &Sample| s.hands[0].end;
    let peak = |path: &[Sample]| {
        path.windows(17)
            .map(|w| distance(add(wrist(&w[0]), wrist(&w[16])), mul(wrist(&w[8]), 2.)))
            .fold(0., f64::max)
    };
    let speed = |path: &[Sample]| {
        path.windows(2)
            .map(|w| distance(wrist(&w[0]), wrist(&w[1])))
            .fold(0., f64::max)
    };
    // The cylindrical stick proxy can overestimate a tapered shaft.
    // Never add a new warning class or increase combined peak deficits.
    // Keep the physical stick margin even if the proxy already overlaps.
    before
        .into_iter()
        .zip(after)
        .all(|(x, y)| y >= x - 0.0005 && (x < 0. || y >= 0.))
        && after.iter().sum::<f64>() >= before.iter().sum::<f64>()
        && old
            .iter()
            .zip(new)
            .all(|(a, b)| b.pair[3] >= a.pair[3].min(crate::posture::MARGIN) - 1e-10)
        && speed(new) <= speed(old)
        && peak(old) >= 0.02
        && peak(new) < peak(old) * 0.9
}

impl Motion {
    pub(super) fn recovery_at(&self, time: f64) -> Option<&Recovery> {
        let i = self.crash_recoveries.partition_point(|r| r.end <= time);
        self.crash_recoveries.get(i).filter(|r| r.start < time)
    }

    pub(super) fn bridge_arm(
        &self,
        l: usize,
        time: f64,
        p: &RigProfile,
        hand: HandSolution,
    ) -> HandSolution {
        if l == 1 {
            if let Some(r) = self.recovery_at(time) {
                return r.at(time, p, hand).unwrap_or(hand);
            }
        }
        let track = &self.arm_bridges[l];
        let i = track.partition_point(|b| b.end <= time);
        track
            .get(i)
            .and_then(|b| b.at(l, time, p, hand))
            .unwrap_or(hand)
    }

    fn overlaps_recovery(&self, from: f64, to: f64) -> bool {
        self.crash_recoveries
            .iter()
            .any(|r| r.start < to && r.end > from)
    }

    fn ease_recovery(&mut self, grid: &[Sample], contacts: &[Sample]) -> bool {
        let start = grid[0].time;
        let end = grid.last().unwrap().time;
        if self.overlaps_recovery(start, end)
            || self.arm_bridges[1]
                .iter()
                .any(|b| b.start < end && b.end > start)
        {
            return false;
        }
        // Constrain off-grid hits directly. The nearest grid samples can
        // both be valid while their interpolation at the impact is not.
        let mut samples: Vec<_> = grid.iter().chain(contacts).collect();
        samples.sort_by(|a, b| a.time.total_cmp(&b.time));
        samples.dedup_by(|a, b| a.time == b.time);
        let last = samples.len() - 1;
        let mut hands: Vec<_> = samples.iter().map(|s| s.hands[1]).collect();
        // Work from a frozen pass, first across the gesture and finally
        // across a video frame. Shorten the window symmetrically at joins.
        for radius in [32, 16, 8] {
            let prev: Vec<_> = hands.iter().map(|h| h.middle).collect();
            for i in 1..last {
                let s = samples[i];
                let r = radius.min(i.min(last - i));
                let sum = prev[i - r..=i + r].iter().copied().fold([0.; 3], add);
                let mean = mul(sum, 1. / (2 * r + 1) as f64);
                // Reprojection between knots can turn a barely outward arm
                // inward at the shoulder. Keep some of the original margin.
                let right = crate::clearance::body_axes(&s.profile)[0];
                let lateral = |p| dot(sub(p, s.profile.roots[1]), right);
                let margin = lateral(s.hands[1].middle).min(0.0002);
                // Approach the mean only as far as the measured arm permits.
                // Keep the previous feasible pole when the search fails.
                let (mut lo, mut hi) = (0., 1.);
                let mut weight = 1.;
                for _ in 0..6 {
                    let pole = lerp(prev[i], mean, weight);
                    if let Some(hand) = Recovery::project(&s.profile, s.hands[1], pole)
                        .filter(|h| lateral(h.middle) >= margin && self.accepts_arm(s, 1, *h))
                    {
                        hands[i] = hand;
                        if weight == 1. {
                            break;
                        }
                        lo = weight;
                    } else {
                        hi = weight;
                    }
                    weight = (lo + hi) * 0.5;
                }
            }
        }
        let recovery = Recovery {
            start,
            end,
            poles: samples
                .iter()
                .zip(hands)
                .map(|(s, h)| (s.time, h.middle))
                .collect(),
        };
        // Compare only uniformly spaced poses, including the joins.
        let before: Vec<_> = grid.iter().map(|s| s.hands[1]).collect();
        let Some(after) = grid
            .iter()
            .map(|s| recovery.at(s.time, &s.profile, s.hands[1]))
            .collect::<Option<Vec<_>>>()
        else {
            return false;
        };
        if effort(&after) >= effort(&before) * 0.99
            || !contacts.iter().all(|s| {
                recovery
                    .at(s.time, &s.profile, s.hands[1])
                    .is_some_and(|h| self.accepts_arm(s, 1, h))
            })
        {
            return false;
        }
        self.crash_recoveries.push(recovery);
        self.crash_recoveries
            .sort_by(|a, b| a.start.total_cmp(&b.start));
        true
    }

    fn accepts_arm(&self, s: &Sample, l: usize, hand: HandSolution) -> bool {
        let limits = self.arc_limits(s.time, &s.profile, l, hand, 0.);
        let mut hands = s.hands;
        hands[l] = hand;
        let pair = forearm_roll::pair_limits(&s.profile, &hands.map(packed));
        limits
            .into_iter()
            .zip(s.before[l])
            .chain(pair.into_iter().zip(s.pair))
            .all(|(new, old)| new >= old.min(0.) - 1e-10)
    }

    fn ease_arm(&mut self, l: usize, begin: f64, end: f64, hit: f64, focus: Focus) {
        let start = ((begin - hit) * HZ).floor() as i32 - 96;
        let stop = ((end - hit) * HZ).ceil() as i32 + 96;
        let Some(samples) = (start..=stop)
            .map(|i| {
                let time = hit + i as f64 / HZ;
                if self.count_in.is_active(time) {
                    None
                } else {
                    self.arm_sample(time)
                }
            })
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        // Off-grid impacts must pass the same geometry checks as the lattice.
        let hits = &self.plan.hits;
        let first = hits.partition_point(|h| h.time < samples[0].time);
        let Some(contacts) = hits[first..]
            .iter()
            .take_while(|h| h.time <= samples.last().unwrap().time)
            .filter(|h| h.limb.is_some_and(|id| id < 2))
            .map(|h| self.arm_sample(h.time))
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        let focus = if focus == Focus::Recovery {
            if self.ease_recovery(&samples, &contacts) {
                return;
            }
            Focus::Elbow
        } else {
            focus
        };
        let mut hands: Vec<_> = samples.iter().map(|s| s.hands[l]).collect();
        let roll = matches!(focus, Focus::RollContact | Focus::RollTravel);
        let mut peaks = Vec::new();
        if !roll {
            peaks.extend((96..samples.len() - 96).filter_map(|i| {
                let dv = turn(hands[i - 1], hands[i], hands[i + 1]);
                (dv > SHARP_TURN).then_some((i, dv))
            }));
            peaks.sort_by(|a, b| b.1.total_cmp(&a.1));
        }
        if focus != Focus::Elbow {
            peaks.insert(0, ((-start) as usize, 0.));
        }
        let radii: &[usize] = if roll {
            &[56, 48, 36, 24, 16, 12]
        } else {
            &[80, 56, 36, 24, 16]
        };
        let choices: &[(f64, f64)] = if roll {
            &[
                (1., 0.),
                (0.75, 0.),
                (0.5, 0.),
                (0.25, 0.),
                (1., 0.05),
                (1., -0.05),
            ]
        } else {
            &[(1., 0.), (0.5, 0.), (1., 0.05), (1., -0.05)]
        };
        for (i, _) in peaks.into_iter().take(10) {
            let mut best = None;
            let mut score = effort(&hands[i - 96..=i + 96]);
            let pivot = focus != Focus::Elbow && samples[i].time == hit;
            for &radius in radii {
                let a = i - radius;
                let b = i + radius;
                let from = samples[a].time;
                let to = samples[b].time;
                if self.arm_bridges[l]
                    .iter()
                    .any(|k| k.start < to && k.end > from)
                    || (l == 1 && self.overlaps_recovery(from, to))
                {
                    continue;
                }
                if pivot && !roll && radius > 24 {
                    continue;
                }
                if pivot {
                    let ix = self.limbs[l].partition_point(|&id| self.plan.hits[id].time <= from);
                    if self.limbs[l][ix..]
                        .iter()
                        .map(|&id| self.plan.hits[id].time)
                        .take_while(|&t| t < to)
                        .any(|t| t != hit)
                    {
                        continue;
                    }
                }
                // At an impact keep the wrist at its exact contact position.
                // Between impacts let the wrist follow the transfer instead
                // of stopping in space as the tip passes the rim.
                let wrist = pivot.then(|| match focus {
                    Focus::RollTravel => [hands[a].end, hands[b].end],
                    _ => [hands[i].end; 2],
                });
                for &(weight, swivel) in choices {
                    let bridge = Bridge {
                        start: from,
                        end: to,
                        poles: [hands[a].middle, hands[b].middle],
                        guide: Guide::Arc {
                            pivot: wrist,
                            swivel,
                            weight,
                        },
                    };
                    let mut moved = hands[i - 96..=i + 96].to_vec();
                    let mut valid = true;
                    for j in a + 1..b {
                        let s = &samples[j];
                        let Some(h) = bridge.at(l, s.time, &s.profile, hands[j]) else {
                            valid = false;
                            break;
                        };
                        if !self.accepts_arm(s, l, h) {
                            valid = false;
                            break;
                        }
                        moved[j + 96 - i] = h;
                    }
                    if !valid {
                        continue;
                    }
                    let cost = effort(&moved);
                    if cost < score * 0.99
                        && contacts
                            .iter()
                            .filter(|s| s.time > from && s.time < to)
                            .all(|s| {
                                bridge
                                    .at(l, s.time, &s.profile, s.hands[l])
                                    .is_some_and(|h| self.accepts_arm(s, l, h))
                            })
                    {
                        score = cost;
                        best = Some((bridge, moved));
                    }
                }
            }
            if let Some((bridge, moved)) = best {
                hands[i - 96..=i + 96].copy_from_slice(&moved);
                self.arm_bridges[l].push(bridge);
                self.arm_bridges[l].sort_by(|a, b| a.start.total_cmp(&b.start));
            }
        }
    }

    // Wrist reversals often straddle several solver ticks. Compare the
    // incoming and outgoing displacements over 1/120 s on the 960 Hz grid.
    fn ease_roll_wrists(&mut self, l: usize, begin: f64, end: f64) {
        let count = ((end - begin) * HZ).ceil() as usize;
        let Some(wrists) = (0..count)
            .map(|i| {
                self.arm_sample(begin + i as f64 / HZ)
                    .map(|s| s.hands[l].end)
            })
            .collect::<Option<Vec<_>>>()
        else {
            return;
        };
        let mut changes: Vec<_> = wrists
            .windows(17)
            .enumerate()
            .filter_map(|(i, w)| {
                let step = distance(add(w[0], w[16]), mul(w[8], 2.));
                (step >= 0.006).then_some((begin + (i + 8) as f64 / HZ, step))
            })
            .collect();
        changes.sort_by(|a, b| b.1.total_cmp(&a.1));
        let mut attempted = Vec::<f64>::new();
        for (time, _) in changes {
            let ids = &self.limbs[l];
            let next = ids.partition_point(|&id| self.plan.hits[id].time <= time - 0.016);
            let contact = ids
                .get(next)
                .map(|&id| self.plan.hits[id].time)
                .filter(|&t| t < time + 0.016);
            let t = contact.unwrap_or(time);
            if attempted.iter().any(|&prev| (prev - t).abs() <= 0.022) {
                continue;
            }
            let focus = if contact.is_some() {
                Focus::RollContact
            } else {
                Focus::RollTravel
            };
            self.ease_arm(l, t, t, t, focus);
            attempted.push(t);
            if attempted.len() == 6 {
                break;
            }
        }
    }

    // Identify both arms' shared travel before clearance is planned. Keep
    // contact heading selection and rebound search independent of this pass.
    pub(super) fn prepare_hat_releases(&mut self) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
        {
            return;
        }
        let releases = self.limbs[1]
            .windows(2)
            .filter_map(|w| {
                let a = &self.plan.hits[w[0]];
                let b = &self.plan.hits[w[1]];
                if !hat_to_crash(a, b) {
                    return None;
                }
                let k = self.limbs[0].partition_point(|&id| self.plan.hits[id].time < a.time);
                let left = &self.plan.hits[*self.limbs[0].get(k)?];
                if left.time >= b.time {
                    return None;
                }
                let hat = matches!(left.instrument, Instrument::Hihat | Instrument::OpenHat);
                let detached = |i: usize| {
                    self.limbs[0]
                        .get(i)
                        .is_none_or(|&id| (self.plan.hits[id].time - left.time).abs() >= 0.4)
                };
                let backbeat = left.time == a.time
                    && left.instrument == Instrument::Snare
                    && detached(k.wrapping_sub(1))
                    && detached(k + 1);
                if !(hat || backbeat) {
                    return None;
                }
                Some(HatRelease {
                    start: a.time - 0.15,
                    end: b.time,
                    left: left.time,
                    takes_hat: hat,
                })
            })
            .take(MAX_PHRASES)
            .collect();
        self.hat_releases = Some(releases);
    }
    pub(super) fn release_weight(&self, time: f64) -> Option<f64> {
        const EDGE: f64 = 0.05;
        let track = self.hat_releases.as_ref()?;
        let at = track.partition_point(|p| p.end + EDGE <= time);
        let weight = track[at..]
            .iter()
            .take_while(|p| p.start < time + EDGE)
            .map(|p| smooth(1. + (time - p.start).min(p.end - time) / EDGE))
            .fold(0., f64::max);
        Some(weight)
    }

    fn recovery_end(&self, crash: f64) -> f64 {
        let right = &self.limbs[1];
        let next = right.partition_point(|&id| self.plan.hits[id].time <= crash);
        right
            .get(next)
            .map_or(crash + 0.2, |&id| self.plan.hits[id].time.min(crash + 0.2))
    }

    // A crossed hand can change swivel bins on both sides of a crash
    // even while the other hand rests. Keep the planned grip and clearance
    // path. Only guide the elbow when the full window is free of left hits.
    fn solo_recoveries(&self, budget: usize) -> Vec<(f64, f64, f64)> {
        let left = &self.limbs[0];
        self.limbs[1]
            .windows(2)
            .filter_map(|w| {
                let a = &self.plan.hits[w[0]];
                let b = &self.plan.hits[w[1]];
                if !hat_to_crash(a, b) {
                    return None;
                }
                let start = a.time - 0.15;
                let end = self.recovery_end(b.time);
                let i = left.partition_point(|&id| self.plan.hits[id].time < start - 0.1);
                if left
                    .get(i)
                    .is_some_and(|&id| self.plan.hits[id].time <= end + 0.1)
                {
                    return None;
                }
                Some((start, end, a.time))
            })
            .take(budget)
            .collect()
    }

    // A constrained roll can come to rest for just one or two ticks
    // between two fast turns. Round the reversal away from contacts,
    // then certify the resulting hand path with the clearance arcs in place.
    fn ease_crash_returns(&mut self) {
        let mut budget = MAX_PHRASES;
        for i in 1..self.limbs[0].len() {
            if budget == 0 {
                break;
            }
            let a = &self.plan.hits[self.limbs[0][i - 1]];
            let b = &self.plan.hits[self.limbs[0][i]];
            if !crash_to_snare(a, b) {
                continue;
            }
            let first = self
                .forearm_roll
                .partition_point(|s| s.0 < (a.time + 0.05).max(b.time - 0.2));
            let end = self.forearm_roll.partition_point(|s| s.0 <= b.time - 0.02);
            let track = &self.forearm_roll[first..end];
            if !track.windows(2).any(|w| {
                let t = w[1].0;
                w[0].1[0] > 0. && w[1].1[0] == 0. && self.forearm_controls(t + 0.02, 0).0 > 0.
            }) {
                continue;
            }
            budget -= 1;
            let start = track[0].0;
            let stop = track.last().unwrap().0;
            let n = ((stop - start) * HZ).ceil() as usize;
            let times = |i: usize| start + (stop - start) * i as f64 / n as f64;
            let Some(old) = (0..=n)
                .map(|j| self.arm_sample(times(j)))
                .collect::<Option<Vec<_>>>()
            else {
                continue;
            };
            let original: Vec<_> = track.iter().map(|s| s.1[0]).collect();
            // With a close shaft crossing, keep half the planned turn in
            // reserve for the change of wrist offset on a shared rig.
            let blend = if old.iter().any(|s| s.pair[2] < 0.) {
                0.5
            } else {
                1.
            };
            // Sample the continuous roll on a regular grid. Event knots
            // can be much closer than the regular control spacing.
            let mut eased: Vec<_> = track
                .iter()
                .map(|&(t, [v, _], _)| {
                    let mean = (-2i32..=2)
                        .map(|j| {
                            self.forearm_controls(t + f64::from(j) / 120., 0).0
                                * f64::from(3 - j.abs())
                        })
                        .sum::<f64>()
                        / 9.;
                    v + blend * (mean - v) * smooth((t - start).min(stop - t) / 0.04)
                })
                .collect();
            // Preserve both endpoint values and the original roll rate
            // even where the filtered weights fade into the source track.
            let last = track.len() - 1;
            for j in 1..last {
                let step = (track[j].0 - track[j - 1].0) * forearm_roll::ROLL_RATE;
                let room = (stop - track[j].0) * forearm_roll::ROLL_RATE;
                eased[j] = eased[j]
                    .clamp(eased[j - 1] - step, eased[j - 1] + step)
                    .clamp(original[last] - room, original[last] + room);
            }
            for (row, v) in self.forearm_roll[first..end].iter_mut().zip(eased) {
                row.1[0] = v;
            }
            let new = (0..=n)
                .map(|j| self.arm_sample(times(j)))
                .collect::<Option<Vec<_>>>();
            if !new.is_some_and(|new| smoother_return(&old, &new)) {
                for (row, v) in self.forearm_roll[first..end].iter_mut().zip(original) {
                    row.1[0] = v;
                }
            }
        }
    }

    // Rank the remaining crash returns by elbow reversal rather than by
    // song order. Spend only unused phrase slots on these extra guides.
    fn ease_cymbal_returns(&mut self, slots: usize) -> usize {
        if slots == 0 {
            return 0;
        }
        let mut candidates = Vec::new();
        let pairs = self.limbs[1].windows(2).filter_map(|w| {
            let a = &self.plan.hits[w[0]];
            let b = &self.plan.hits[w[1]];
            (a.instrument == Instrument::Crash
                && matches!(
                    b.instrument,
                    Instrument::Ride | Instrument::Hihat | Instrument::OpenHat
                )
                && (0.12..=0.45).contains(&(b.time - a.time)))
            .then_some((a.time, b.time))
        });
        for (start, end) in pairs.take(32) {
            if self.overlaps_recovery(start - 0.1, end + 0.1)
                || self.arm_bridges[1]
                    .iter()
                    .any(|b| b.start < end + 0.1 && b.end > start - 0.1)
            {
                continue;
            }
            let times = (start * 120.).ceil() as i64..=(end * 120.).floor() as i64;
            let Some(points) = times
                .map(|j| {
                    let t = j as f64 / 120.;
                    let profile = self
                        .profile
                        .as_ref()?
                        .turned(crate::body_motion::at(&self.body_turns, t));
                    let controls = crate::hand_coordination::at_with_orientations(
                        &self.hand_swivels,
                        &self.hand_orientations,
                        t,
                    );
                    let (tip, pitch) = self.stroke_at(1, t);
                    self.hand_solution_at(t, 1, &profile, &controls, tip, pitch)
                        .map(|h| h.middle)
                })
                .collect::<Option<Vec<_>>>()
            else {
                continue;
            };
            let peak = points
                .windows(3)
                .map(|w| distance(add(w[0], w[2]), mul(w[1], 2.)))
                .fold(0., f64::max);
            if peak > 0.020 {
                candidates.push((peak, start, end));
            }
        }
        candidates.sort_by(|a, b| b.0.total_cmp(&a.0));
        let attempts = candidates.len().min(slots).min(12);
        for (_, start, end) in candidates.into_iter().take(attempts) {
            self.ease_arm(1, start, end, start, Focus::Recovery);
        }
        slots - attempts
    }

    // Reserve the remaining searches for an actual elbow reversal. A normal
    // snare rebound can turn the wrist sharply while the elbow stays quiet.
    fn sharp_tom_entry(&self, limb: usize, time: f64) -> bool {
        let span = (TOM_ENTRY_RADIUS * HZ).ceil() as i32;
        let Some(points) = (-span..=span)
            .map(|i| Some(self.arm_sample(time + i as f64 / HZ)?.hands[limb].middle))
            .collect::<Option<Vec<_>>>()
        else {
            return false;
        };
        points
            .windows(3)
            .any(|w| distance(add(w[0], w[2]), mul(w[1], 2.)) * HZ > SHARP_TURN)
    }

    pub(super) fn prepare_arm_continuity(&mut self) {
        if self
            .profile
            .as_ref()
            .is_none_or(|p| p.hand_frames.is_none())
        {
            return;
        }
        self.quiet_rolls();
        self.ease_crash_returns();
        let mut phrases: Vec<_> = self
            .hat_releases
            .iter()
            .flatten()
            .map(|p| (p.start, p.end, p.left, p.takes_hat, None))
            .collect();
        // Include the approach into a quiet alternating run when the last
        // hand goes straight to the rim. Preserve the roll and rim targets.
        let hands: Vec<_> = self
            .plan
            .hits
            .iter()
            .filter(|h| h.limb.is_some_and(|l| l < 2))
            .collect();
        for run in hands.chunk_by(|a, b| super::snare_roll::roll_pair(a, b)) {
            if run.len() < 3 {
                continue;
            }
            let last = run[run.len() - 1];
            let hand = &self.limbs[last.limb.unwrap()];
            let j = hand.partition_point(|&id| self.plan.hits[id].time <= last.time);
            let Some(&rim_id) = hand.get(j) else {
                continue;
            };
            let rim = &self.plan.hits[rim_id];
            if rim.piece_id == last.piece_id
                && rim.articulation == "sideStick"
                && rim.time_us.saturating_sub(last.time_us) <= super::snare_roll::RIM_EXIT_US
            {
                // End after the rim excursion. A second hand may still be
                // coming back to the head while the first one rebounds.
                let deadline = rim.time + super::snare_roll::RIM_EXIT_US as f64 / 1e6;
                let return_time = (0..2)
                    .filter_map(|l| {
                        let ids = &self.limbs[l];
                        let at = ids.partition_point(|&id| self.plan.hits[id].time < rim.time);
                        let stroke = &self.plan.hits[*ids.get(at)?];
                        let next = &self.plan.hits[*ids.get(at + 1)?];
                        (stroke.time <= deadline
                            && stroke.piece_id == rim.piece_id
                            && stroke.articulation == "sideStick"
                            && next.piece_id == rim.piece_id
                            && next.articulation == "center"
                            && next.time_us.saturating_sub(stroke.time_us)
                                <= super::snare_roll::RIM_EXIT_US)
                            .then_some(next.time + 0.1)
                    })
                    .fold(rim.time, f64::max);
                phrases.push((
                    (run[0].time - 0.35).max(last.time - 0.5),
                    return_time,
                    last.time,
                    false,
                    Some(((run[0].time - 0.1).max(last.time - 0.5), rim.time)),
                ));
            }
        }
        let entries: Vec<_> = hands
            .windows(4)
            .filter_map(tom_roll_entry)
            .take(MAX_PHRASES)
            .collect();
        phrases.sort_by(|a, b| a.0.total_cmp(&b.0));
        let remaining = MAX_PHRASES.saturating_sub(phrases.len());
        for (a, b, t, hat, roll) in phrases.into_iter().take(MAX_PHRASES) {
            if let Some((start, rim)) = roll {
                for l in 0..2 {
                    self.ease_roll_wrists(l, start, rim);
                }
            }
            self.ease_arm(0, a, b, t, if hat { Focus::Hat } else { Focus::Elbow });
            // With an isolated backbeat the right arm still has to return
            // across the kit after the crash. Inspect its rebound up to the
            // next right-hand stroke, without extending the grip adjustment.
            let recovery = roll.is_none() && !hat;
            let end = if recovery { self.recovery_end(b) } else { b };
            self.ease_arm(
                1,
                a,
                end,
                t,
                if recovery || hat {
                    Focus::Recovery
                } else {
                    Focus::Elbow
                },
            );
        }
        let solos = self.solo_recoveries(remaining);
        let slots = remaining - solos.len();
        for (start, end, hat) in solos {
            self.ease_arm(1, start, end, hat, Focus::Recovery);
        }
        let mut slots = self.ease_cymbal_returns(slots);
        for (limb, time) in entries {
            if slots == 0 {
                break;
            }
            if self.sharp_tom_entry(limb, time) {
                self.ease_arm(
                    limb,
                    time - TOM_ENTRY_RADIUS,
                    time + TOM_ENTRY_RADIUS,
                    time,
                    Focus::Elbow,
                );
                slots -= 1;
            }
        }
        self.ease_tom_to_hat();
        self.ease_crash_follow();
        self.ease_tom_transfers();
        self.ease_snare_exchanges();
        self.ease_cymbal_lifts();
        for t in self.sharp_transfer_turns() {
            self.ease_arm(1, t - 0.003, t + 0.003, t, Focus::Elbow);
        }
        self.ease_free_turns();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::motion::inspection_tests::crossed_swing;

    #[test]
    fn alternating_snare_entry_guides_the_tom_hand_on_either_side() {
        let template = super::super::inspection_tests::two_strokes().plan.hits[0].clone();
        let entry = |hits: &[Hit; 4]| tom_roll_entry(&hits.each_ref());
        for tom in [Instrument::TomHigh, Instrument::TomMid, Instrument::TomLow] {
            for limb in [0, 1] {
                let hits = std::array::from_fn(|i| {
                    let mut h = template.clone();
                    h.time_us = 1_500_000 + 100_000 * i as u64;
                    h.time = h.time_us as f64 / 1e6;
                    h.instrument = if i == 0 { tom } else { Instrument::Snare };
                    h.piece_id = h.instrument.default_piece_id().into();
                    h.articulation = "center".into();
                    h.limb = Some((limb + i) % 2);
                    h
                });
                assert_eq!(entry(&hits), Some((limb, 1.6)));
                let mut changed = hits.clone();
                changed[2].limb = changed[1].limb;
                assert_eq!(entry(&changed), None);
                changed = hits.clone();
                changed[3].time_us += 1;
                assert_eq!(entry(&changed), None);
                changed = hits.clone();
                changed[0].time_us = changed[1].time_us;
                assert_eq!(entry(&changed), None);
                changed = hits.clone();
                changed[1].articulation = "rimshot".into();
                assert_eq!(entry(&changed), None);
                changed = hits;
                changed[3].piece_id = "aux-snare".into();
                assert_eq!(entry(&changed), None);
            }
        }
    }

    #[test]
    fn elbow_only_guide_keeps_both_wrists_and_tools_exact_on_seek() {
        let mut motion = crossed_swing(0.04);
        let (start, end) = (-0.165, -0.085);
        let times = [start, -0.151, -0.125, -0.096, end];
        let before = times.map(|t| motion.evaluate_rig(t));
        let poles = [start, end].map(|t| motion.arc_sample(t).unwrap().hands[0].middle);
        motion.arm_bridges[0].push(Bridge {
            start,
            end,
            poles,
            guide: Guide::Arc {
                pivot: None,
                weight: 1.,
                swivel: 0.,
            },
        });
        let after = times.map(|t| motion.evaluate_rig(t));
        assert_ne!(before[2][3..6], after[2][3..6]);
        for (i, &t) in times.iter().enumerate().rev() {
            assert_eq!(after[i], motion.evaluate_rig(t));
            assert_eq!(&before[i][..3], &after[i][..3]);
            assert_eq!(&before[i][6..], &after[i][6..]);
        }
    }

    #[test]
    fn returning_wrist_requires_a_quieter_turn_and_real_stick_clearance() {
        let m = crossed_swing(0.);
        let path = |offset: f64| {
            (0..17)
                .map(|i| {
                    let mut s = m.arc_sample(-0.125).unwrap();
                    s.hands[0].end[0] += if i == 8 { offset } else { 0. };
                    s.before[0] = [1.; 7];
                    s.pair = [1.; 4];
                    s
                })
                .collect::<Vec<_>>()
        };
        let old = path(0.012);
        let mut candidate = path(0.005);
        assert!(smoother_return(&old, &candidate));
        assert!(!smoother_return(&old, &path(0.0119)));
        assert!(!smoother_return(&path(0.009), &candidate));
        candidate[3].pair[3] = 0.0019;
        assert!(!smoother_return(&old, &candidate));
        candidate[3].pair[3] = 0.002;
        candidate[1].before[0][4] = -0.0001;
        assert!(!smoother_return(&old, &candidate));
        candidate[1].before[0][4] = 0.;
        candidate[3].pair[2] = -0.0001;
        assert!(!smoother_return(&old, &candidate));
    }

    #[test]
    fn solo_crash_respects_both_comparison_margins_and_the_next_right_stroke() {
        let mut m = super::super::inspection_tests::two_strokes();
        let mut hit = m.plan.hits[0].clone();
        let mut add = |time, instrument, limb| {
            hit.time = time;
            hit.instrument = instrument;
            hit.limb = Some(limb);
            hit.clone()
        };
        m.plan.hits = vec![
            add(0.5, Instrument::Snare, 0),
            add(1., Instrument::Hihat, 1),
            add(1.28, Instrument::Crash, 1),
            add(1.45, Instrument::Ride, 1),
            add(1.6, Instrument::Snare, 0),
        ];
        m.limbs = [vec![0, 4], vec![1, 2, 3], vec![], vec![]];
        assert_eq!(m.solo_recoveries(1), vec![(0.85, 1.45, 1.)]);
        assert!(m.solo_recoveries(0).is_empty());
        m.plan.hits[4].time = 1.54;
        assert!(m.solo_recoveries(1).is_empty());
        m.plan.hits[4].time = 1.6;
        m.plan.hits[0].time = 0.8;
        assert!(m.solo_recoveries(1).is_empty());
    }

    #[test]
    fn release_windows_fade_only_at_outer_edges_and_allow_seeks() {
        let mut motion = crossed_swing(0.);
        let release = |start| HatRelease {
            start,
            end: start + 0.5,
            left: start + 0.2,
            takes_hat: true,
        };
        motion.hat_releases = Some(vec![release(1.), release(1.48)]);
        for t in [1.5, 1.1, 1.95, 1.49, 1., 1.48] {
            assert_eq!(motion.release_weight(t), Some(1.));
        }
        for t in [2.1, 0.8] {
            assert_eq!(motion.release_weight(t), Some(0.));
        }
        for t in [0.975, 2.005] {
            assert!((motion.release_weight(t).unwrap() - 0.5).abs() < 1e-12);
        }
    }

    #[test]
    fn quiet_wrist_follows_the_same_tip_and_preserves_the_socket_on_seek() {
        let mut motion = crossed_swing(0.);
        let hit = -0.125;
        let wrist = motion.arc_sample(hit).unwrap().hands[0].end;
        let path: Vec<_> = (-24..=24)
            .map(|i| motion.arc_sample(hit + i as f64 / HZ).unwrap())
            .collect();
        let bridge = Bridge {
            start: path[0].time,
            end: path[48].time,
            poles: [path[0].hands[0].middle, path[48].hands[0].middle],
            guide: Guide::Arc {
                pivot: Some([wrist; 2]),
                weight: 1.,
                swivel: 0.,
            },
        };
        motion.arm_bridges[0].push(bridge);
        let forward: Vec<_> = path.iter().map(|s| motion.evaluate_rig(s.time)).collect();
        for (s, pose) in path.iter().zip(forward).rev() {
            assert_eq!(motion.evaluate_rig(s.time), pose);
            let hand = motion.arc_sample(s.time).unwrap().hands[0];
            assert_eq!(hand.tip, s.hands[0].tip);
            assert!(distance(add(hand.end, s.profile.offset(0, hand.rotation)), hand.tip) < 1e-7);
            let [a, b] = s.profile.lengths[0];
            assert!((distance(s.profile.roots[0], hand.middle) - a).abs() < 1e-7);
            assert!((distance(hand.middle, hand.end) - b).abs() < 1e-7);
            if s.time == hit || s.time == bridge.start || s.time == bridge.end {
                assert!(distance(hand.end, s.hands[0].end) < 1e-10);
                for (a, b) in hand.rotation.into_iter().zip(s.hands[0].rotation) {
                    assert!((a - b).abs() < 1e-10);
                }
            }
        }
        assert!(
            distance(
                motion.arc_sample(path[13].time).unwrap().hands[0].end,
                path[13].hands[0].end
            ) > 1e-6
        );
    }

    #[test]
    fn travelling_wrist_follows_its_segment_without_moving_the_routed_tip() {
        let motion = crossed_swing(0.04);
        let [start, end] = [-0.165, -0.085];
        let [a, b] = [start, end].map(|t| motion.arc_sample(t).unwrap().hands[0]);
        let bridge = Bridge {
            start,
            end,
            poles: [a.middle, b.middle],
            guide: Guide::Arc {
                pivot: Some([a.end, b.end]),
                weight: 1.,
                swivel: 0.,
            },
        };
        assert!(distance(a.end, b.end) > 1e-4);
        for u in [0., 0.25, 0.5, 0.75, 1.] {
            let t = start + u * (end - start);
            let sample = motion.arc_sample(t).unwrap();
            let base = sample.hands[0];
            let moved = bridge.at(0, t, &sample.profile, base).unwrap();
            let expected = base.pivot_toward(lerp(a.end, b.end, u), smooth(2. * u.min(1. - u)));
            assert!(distance(moved.end, expected.end) < 1e-9);
            assert_eq!(moved.tip, base.tip);
            let offset = sample.profile.offset(0, moved.rotation);
            assert!(distance(add(moved.end, offset), moved.tip) < 1e-7);
        }
    }

    #[test]
    fn an_interior_elbow_jump_costs_more_than_a_continuous_pass() {
        let base = crossed_swing(0.).arc_sample(-0.125).unwrap().hands[0];
        let mut track = [base; 49];
        for (i, h) in track.iter_mut().enumerate() {
            h.middle[0] += i as f64 / HZ;
        }
        let smooth_cost = effort(&track);
        track[12].middle[0] += 0.006;
        assert!(effort(&track) > smooth_cost + 1.);
    }

    #[test]
    fn fractional_recovery_stays_inside_the_moving_wrist_arc() {
        let p = crossed_swing(0.).profile.unwrap();
        let root = p.roots[1];
        let [upper, lower] = p.lengths[1];
        let middle = add(root, [0., -upper, 0.]);
        let end = add(middle, [0., 0., lower]);
        let rotation = p.contact_rotations[1];
        let base = HandSolution {
            middle,
            end,
            rotation,
            tip: add(end, p.offset(1, rotation)),
            reachable: true,
        };
        let pole = base.swivel_elbow(root, 1.25).middle;
        let limit = crate::posture::MAX_WRIST_SWING;
        assert!(p.wrist_deviation(1, &Recovery::project(&p, base, pole).unwrap()) > limit);
        let guide = Recovery {
            start: 0.,
            end: 1. / HZ,
            poles: vec![(0., pole), (1. / HZ, pole)],
        };
        let at = guide.at(0.25 / HZ, &p, base).unwrap();
        assert!((limit - 0.001..=limit).contains(&p.wrist_deviation(1, &at)));
        assert_eq!(
            (at.end, at.tip, at.rotation),
            (base.end, base.tip, base.rotation)
        );
        assert!((distance(root, at.middle) - upper).abs() < 1e-10);
        assert!((distance(at.middle, end) - lower).abs() < 1e-10);
    }

    #[test]
    fn arm_checks_preserve_signed_deficits_and_pair_clearance() {
        let motion = crossed_swing(0.);
        for time in [-0.24, -0.125, -0.08, 0.] {
            let full = motion.arc_sample(time).unwrap();
            let fast = motion.arm_sample(time).unwrap();
            assert_eq!(full.pair, fast.pair);
            for (a, b) in full
                .before
                .iter()
                .flatten()
                .zip(fast.before.iter().flatten())
            {
                assert!((a.min(0.) - b.min(0.)).abs() < 1e-10);
            }
        }
    }

    #[test]
    fn fractional_recovery_keeps_an_inward_upper_arm_clear_of_the_torso() {
        let mut p = RigProfile::primitive();
        p.roots[0] = [-0.2, 1.3, 0.1];
        p.roots[1] = [0.2, 1.3, 0.1];
        p.lengths[1] = [0.24, 0.27];
        // The socket is on the outside of the elbow even before guiding.
        let x = 0.2 - 0.0116;
        let z = 0.1 + (0.24_f64.powi(2) - 0.05_f64.powi(2) - 0.0116_f64.powi(2)).sqrt();
        let base = HandSolution {
            middle: [x, 1.25, z],
            end: [x, 0.98, z],
            tip: [x, 0.98, z + 0.34],
            rotation: [0., 0., 0., 1.],
            reachable: true,
        };
        let pole = sub(base.middle, [0.001, 0., 0.]);
        let raw = Recovery::project(&p, base, pole).unwrap();
        let gap = |h| crate::clearance::upper_body_core(&p, 1, &packed(h)).minimum();
        assert!(gap(base) > 0. && gap(raw) < 0.);
        let guide = Recovery {
            start: 0.,
            end: 1. / HZ,
            poles: vec![(0., pole), (1. / HZ, pole)],
        };
        let at = guide.at(0.25 / HZ, &p, base).unwrap();
        assert!(gap(at) >= 0.);
        assert!(at.middle[0] < base.middle[0]);
        assert_eq!(
            (at.end, at.tip, at.rotation),
            (base.end, base.tip, base.rotation)
        );
    }

    #[test]
    fn fractional_recovery_corrects_inward_drift_without_moving_the_wrist() {
        let p = RigProfile::primitive().turned(0.37);
        let [right, forward] = crate::clearance::body_axes(&p);
        let root = p.roots[1];
        let [upper, lower] = p.lengths[1];
        // Keep the elbow clear of the torso so only the socket margin
        // contributes, without the additional elbow capsule correction.
        let middle = add(root, mul(add(mul(forward, 0.6), [0., -0.8, 0.]), upper));
        let end = add(middle, mul(add(mul(forward, 0.8), [0., 0.6, 0.]), lower));
        let rotation = p.contact_rotations[1];
        let base = HandSolution {
            middle,
            end,
            rotation,
            tip: add(end, p.offset(1, rotation)),
            reachable: true,
        }
        .swivel_elbow(root, 0.01);
        let pole = sub(middle, mul(right, 0.000003));
        let path = Recovery {
            start: 0.,
            end: 1. / HZ,
            poles: vec![(0., pole), (1. / HZ, pole)],
        };
        let raw = Recovery::project(&p, base, pole).unwrap();
        assert!(dot(sub(raw.middle, root), right) < 0.);
        let at = path.at(1. / (4. * HZ), &p, base).unwrap();
        let margin = dot(sub(at.middle, root), right);
        assert!((0.000099..0.000101).contains(&margin), "{margin}");
        assert_eq!(at.end, end);
        assert_eq!(at.tip, base.tip);
        assert_eq!(at.rotation, rotation);
    }

    #[test]
    fn crash_recovery_settles_a_swivel_and_keeps_off_grid_contacts_and_seek_order() {
        let mut motion = crossed_swing(0.);
        let at = -0.125;
        let mut grid: Vec<_> = (-40..=40)
            .map(|i| motion.arc_sample(at + i as f64 / HZ).unwrap())
            .collect();
        let contact = at + 0.4 / HZ;
        let contacts = [contact, contact].map(|t| motion.arc_sample(t).unwrap());
        let middle = grid[40].hands[1].middle;
        let sample = &mut grid[40];
        let root = sample.profile.roots[1];
        let right = crate::clearance::body_axes(&sample.profile)[0];
        sample.hands[1] = [-0.12, 0.12]
            .map(|angle| sample.hands[1].swivel_elbow(root, angle))
            .into_iter()
            .min_by(|a, b| dot(a.middle, right).total_cmp(&dot(b.middle, right)))
            .unwrap();
        sample.before[1] =
            motion.arc_limits(at, &sample.profile, 1, sample.hands[1], f64::INFINITY);
        sample.pair = forearm_roll::pair_limits(&sample.profile, &sample.hands.map(packed));
        let jump = distance(middle, sample.hands[1].middle);
        assert!(jump > 0.001);
        assert!(motion.ease_recovery(&grid, &contacts));
        assert!(!motion.ease_recovery(&grid, &contacts));
        let recovery = &motion.crash_recoveries[0];
        assert_eq!(recovery.poles.len(), grid.len() + 1);
        let settled = motion.arc_sample(at).unwrap().hands[1];
        assert!(distance(middle, settled.middle) < jump * 0.5);
        let forward: Vec<_> = grid.iter().map(|s| motion.evaluate_rig(s.time)).collect();
        for (s, pose) in grid.iter().zip(forward).rev() {
            assert_eq!(pose, motion.evaluate_rig(s.time));
        }
        for s in grid.iter().chain(&contacts) {
            let h = motion.arc_sample(s.time).unwrap().hands[1];
            assert_eq!(h.tip, s.hands[1].tip);
            assert_eq!(h.rotation, s.hands[1].rotation);
            assert_eq!(h.end, s.hands[1].end);
            let [a, b] = s.profile.lengths[1];
            assert!((distance(s.profile.roots[1], h.middle) - a).abs() < 1e-7);
            assert!((distance(h.middle, h.end) - b).abs() < 1e-7);
            assert!(motion.accepts_arm(s, 1, h));
        }
    }
}
