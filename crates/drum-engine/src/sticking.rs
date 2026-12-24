//! Deterministic default groove roles and soft technique candidates, not a
//! transcription of the original drummer or physiological limits. Reach, timing
//! and simultaneous limb occupancy are checked separately by the planner.
use crate::model::{Hit, Instrument, PerformancePlan};

#[derive(Clone, Copy)]
pub(super) struct Context {
    pub preferred: usize,
    /// Default right-handed groove ownership, below feasibility/explicit edits
    /// but above geometric convenience. Fills remain free to use both hands.
    pub role: Option<usize>,
    pub quarter: f64,
    pub horizon: f64,
}

fn groove(instrument: Instrument) -> bool {
    matches!(
        instrument,
        Instrument::Hihat | Instrument::OpenHat | Instrument::Ride
    )
}

fn head(instrument: Instrument) -> bool {
    matches!(
        instrument,
        Instrument::Snare | Instrument::TomHigh | Instrument::TomMid | Instrument::TomLow
    )
}

pub(super) fn contexts(plan: &PerformancePlan) -> Vec<Context> {
    let mut next_groove = vec![None; plan.hits.len()];
    let mut next_head = vec![None; plan.hits.len()];
    let mut next = None;
    let mut following_head = None;
    for (index, hit) in plan.hits.iter().enumerate().rev() {
        next_head[index] = following_head;
        if head(hit.instrument) {
            following_head = Some(hit.time);
        }
        if groove(hit.instrument) {
            next = Some(hit.time);
        }
        next_groove[index] = next;
    }
    let mut previous: Option<f64> = None;
    let mut previous_head: Option<f64> = None;
    plan.hits
        .iter()
        .enumerate()
        .map(|(index, hit)| {
            if groove(hit.instrument) {
                previous = Some(hit.time);
            }
            let tempo_at = plan
                .tempo_map
                .partition_point(|tempo| tempo.tick <= hit.tick);
            let quarter = tempo_at.checked_sub(1).map_or(0.5, |at| {
                plan.tempo_map[at].microseconds_per_quarter as f64 / 1e6
            });
            let groove_window = (quarter * 2.0).clamp(0.35, 1.2);
            let near_groove = previous
                .into_iter()
                .chain(next_groove[index])
                .any(|time| (time - hit.time).abs() <= groove_window);
            // A fill ending on a drum head breaks cymbal-groove ownership. The
            // next hi-hat must not pull its preceding crash into the right hand
            // across a completed tom/snare run.
            let after_fill = previous_head.is_some_and(|time| {
                hit.time > time
                    && hit.time - time <= groove_window
                    && previous.is_none_or(|groove_time| time > groove_time)
            });
            let preferred = if hit.instrument == Instrument::Crash
                && (hit.piece_id == "crashRight" || (near_groove && !after_fill))
            {
                1
            } else {
                super::preferred_limb(hit.instrument)
            };
            let fill_window = (quarter * 0.8).clamp(0.15, 0.4);
            let in_head_run = previous_head
                .into_iter()
                .chain(next_head[index])
                .any(|time| {
                    let dt = (time - hit.time).abs();
                    dt > 0.0 && dt <= fill_window
                });
            let role = if groove(hit.instrument)
                || (hit.instrument == Instrument::Crash && near_groove && !after_fill)
            {
                Some(1)
            } else if hit.instrument == Instrument::Snare && near_groove && !in_head_run {
                Some(0)
            } else {
                None
            };
            if head(hit.instrument) {
                previous_head = Some(hit.time);
            }
            Context {
                preferred,
                role,
                quarter,
                horizon: (quarter * 2.0).clamp(0.35, 1.2),
            }
        })
        .collect()
}

/// Give both lead candidates the destination before beam pruning. Consecutive
/// strokes on one surface may use a double or alternate. Reserve the far hand
/// for the exit, leaving its approach free of the last stroke on the near head.
pub(super) fn route_accents(plan: &PerformancePlan, right: [f64; 3], contexts: &mut [Context]) {
    use Instrument::*;
    let hands: Vec<_> = plan
        .hits
        .iter()
        .enumerate()
        .filter(|(_, h)| !matches!(h.instrument, Kick | PedalHat))
        .map(|(i, _)| i)
        .collect();
    let spread = |a: usize, b: usize| {
        super::dot(super::sub(plan.hits[b].target, plan.hits[a].target), right)
    };
    let hat = |i: usize| matches!(plan.hits[i].instrument, Hihat | OpenHat);
    let mut groups = hands
        .chunk_by(|&a, &b| {
            let (x, y) = (&plan.hits[a], &plan.hits[b]);
            x.time_us == y.time_us
                || ((x.instrument == Crash && hat(b)) || (y.instrument == Crash && hat(a)))
                    && y.time - x.time < super::MIN_INTERVAL - 1e-9
        })
        .peekable();
    let mut run = Vec::new();
    // Track an uninterrupted hat groove after a joint hat/crash accent.
    // When that same crash repeats over a snare, swapping hands sends
    // the recovering high stick through the other hand's repeated downswing.
    let mut accent: Option<(usize, usize)> = None;
    let edited = |i: usize| {
        plan.hand_overrides
            .contains_key(&plan.hits[i].source_event_id)
    };
    while let Some(group) = groups.next() {
        let previous = accent.take();
        if let &[i] = group {
            // A solo crash followed by a long rest and a joint accent
            // can leave the sticks crossed in the ready pose. Keep the
            // same hand on the crash across the rest.
            if plan.hits[i].instrument == Crash
                && plan.hits[i].piece_id != "crashRight"
                && !edited(i)
            {
                if let Some(&&[a, b]) = groups.peek() {
                    let (repeat, cymbal) = if hat(a) { (b, a) } else { (a, b) };
                    if hat(cymbal)
                        && plan.hits[repeat].instrument == Crash
                        && plan.hits[i].piece_id == plan.hits[repeat].piece_id
                        && plan.hits[a].time - plan.hits[i].time > contexts[i].horizon
                        && !edited(a)
                        && !edited(b)
                    {
                        contexts[i].role = Some(0);
                    }
                }
            }
            if let Some((crash, first)) = previous {
                if hat(i) && !edited(i) && plan.hits[i].piece_id == plan.hits[first].piece_id {
                    accent = Some((crash, first));
                }
            }
        }
        if let &[a, b] = group {
            let pair = [plan.hits[a].instrument, plan.hits[b].instrument];
            let dx = spread(a, b);
            let (crash, other) = if pair[0] == Crash { (a, b) } else { (b, a) };
            if pair.contains(&Crash) && hat(other) && !edited(a) && !edited(b) {
                accent = Some((crash, other));
            }
            let repeated_accent = pair.contains(&Snare)
                && pair.contains(&Crash)
                && !edited(a)
                && !edited(b)
                && previous.is_some_and(|(first, _)| {
                    plan.hits[first].piece_id == plan.hits[crash].piece_id
                        && plan.hits[crash].time - plan.hits[first].time <= contexts[crash].horizon
                });
            // An immediate return to a solo hat is a continuation of the
            // crossed groove. Let its normal cost and reach tests decide
            // the snare/crash pair, especially after a two-handed fill.
            let returns_to_hat = pair.contains(&Snare)
                && groups.peek().is_some_and(|group| {
                    matches!(**group, [i] if matches!(plan.hits[i].instrument, Hihat | OpenHat)
                    && plan.hits[i].time - plan.hits[b].time <= contexts[b].horizon)
                });
            if pair.contains(&Crash)
                && (!returns_to_hat || repeated_accent)
                && pair.iter().all(|&i| i == Crash || head(i))
                && dx.abs() > 1e-4
            {
                contexts[a].role = Some(usize::from(dx < 0.));
                contexts[b].role = Some(usize::from(dx > 0.));
            }
        }
        let &[i] = group else {
            run.clear();
            continue;
        };
        let hit = &plan.hits[i];
        if !head(hit.instrument) && hit.instrument != Crash {
            run.clear();
            continue;
        }
        if let Some(&last) = run.last() {
            let previous: &Hit = &plan.hits[last];
            let window = (0.4 * contexts[i].quarter).clamp(0.08, 0.15);
            if hit.time - previous.time > window {
                run.clear();
            } else if hit.piece_id != previous.piece_id {
                let dx = spread(last, i);
                if dx.abs() >= 0.18 {
                    let exit = usize::from(dx > 0.);
                    contexts[i].role = Some(exit);
                    contexts[last].role = Some(1 - exit);
                    // Alternating would send the penultimate hand to the
                    // exit. At high transfer effort leave room for a double
                    // instead of biasing every stroke in the roll.
                    if let Some(&j) = run.iter().rev().nth(1) {
                        let travel = super::distance(plan.hits[j].target, hit.target);
                        if travel <= 3.0 * (hit.time - plan.hits[j].time) {
                            for (step, &j) in run.iter().rev().take(8).enumerate() {
                                contexts[j].preferred = (1 - exit + step) % 2;
                            }
                        }
                    }
                }
                run.clear();
            }
        }
        run.push(i);
    }

    // When both cymbals sit beyond the snare on the same side, returning
    // the crash hand through a hat downstroke can cross the shafts. Keep
    // the groove hand on both plates and the other hand on the snare.
    // This is a preference only. Existing reach and timing checks still win.
    for (start, window) in hands.windows(4).enumerate() {
        let [a, b, c, d] = [window[0], window[1], window[2], window[3]];
        let [before, crash, plate, after] = [a, b, c, d].map(|i| &plan.hits[i]);
        if before.instrument != Snare
            || after.instrument != Snare
            || before.articulation != "center"
            || after.articulation != "center"
            || crash.instrument != Crash
            || crash.articulation != "crash"
            || !hat(c)
            || window.iter().any(|&i| edited(i))
            || !(super::MIN_INTERVAL..=0.15).contains(&(crash.time - before.time))
            || plate.time - crash.time < super::MIN_INTERVAL
            || after.time - plate.time < super::MIN_INTERVAL
            || after.time - crash.time > 0.18 + 0.22 + 0.02
            || start > 0 && before.time - plan.hits[hands[start - 1]].time < super::MIN_INTERVAL
            || hands
                .get(start + 4)
                .is_some_and(|&i| plan.hits[i].time - after.time < super::MIN_INTERVAL)
        {
            continue;
        }
        if spread(a, b) < -0.18 && spread(d, c) < -0.18 {
            for (i, hand) in [(a, 0), (b, 1), (c, 1), (d, 0)] {
                contexts[i].role = Some(hand);
            }
        }
    }
}

/// Giving up the last hat buys the right hand one more subdivision for
/// its crossing. Compare the transfer to *both* destinations. The left
/// hand must be able to get back to the head in the same interval.
fn releases_crossed_hand(
    previous: &Hit,
    last: &Hit,
    alternate: &Hit,
    drum: &Hit,
    crash: &Hit,
) -> bool {
    let time = crash.time - last.time;
    let step = last.time - previous.time;
    if !(super::MIN_INTERVAL..=0.25).contains(&time)
        || !(super::MIN_INTERVAL..=0.11).contains(&step)
    {
        return false;
    }
    let direct = super::distance(last.target, crash.target) / time;
    let right = super::distance(previous.target, crash.target) / (time + step);
    let left = super::distance(alternate.target, drum.target) / time;
    direct > 3. && left.max(right) < direct
}

/// Both bow sectors have the same time to get back to the head. Compare
/// squared travel at the elbow, wrist and tip after accounting for clearance.
/// The static solve is a preference only. The beam and full path still run.
fn handoff_rank(
    profile: &super::RigProfile,
    equipment: &crate::equipment_motion::EquipmentContext,
    hat: &Hit,
    head: &Hit,
) -> (bool, f64) {
    let pose = |hit: &Hit| {
        crate::contact_feasibility::candidate(
            profile,
            0,
            hit.target,
            0.,
            Some(equipment),
            Some(&hit.piece_id),
        )
    };
    let travel = super::distance(hat.target, head.target).powi(2);
    let (Some(from), Some(to)) = (pose(hat), pose(head)) else {
        return (true, f64::INFINITY);
    };
    (
        crate::clearance::hand_clearance(profile, 0, &from) < 0.,
        travel
            + super::distance(from.end, to.end).powi(2)
            + super::distance(from.middle, to.middle).powi(2),
    )
}

/// A dense hat run into a simultaneous hat and crash can leave the snare
/// stick trapped below a crossed arm. Work back from the accent so the free
/// hand is already on the cymbal side. Keep the original bow radius and
/// mechanism height. Only use a second sector with a physical approach.
pub(super) fn hat_pickups(
    plan: &mut PerformancePlan,
    profile: &super::RigProfile,
    equipment: &crate::equipment_motion::EquipmentContext,
    contexts: &mut [Context],
) {
    use super::{add, dot, mul, sub};
    use Instrument::*;
    let [right, forward] = crate::clearance::body_axes(profile);
    let shoulders = mul(add(profile.roots[0], profile.roots[1]), 0.5);
    let hands: Vec<_> = plan
        .hits
        .iter()
        .enumerate()
        .filter(|(_, h)| !matches!(h.instrument, Kick | PedalHat))
        .map(|(i, _)| i)
        .collect();
    let mut run = Vec::new();
    let hits = &mut plan.hits;
    let chords: Vec<_> = hands
        .chunk_by(|&a, &b| hits[a].time_us == hits[b].time_us)
        .collect();
    for group in chords {
        if let &[i] = group {
            if hits[i].instrument == Hihat {
                run.push(i);
                continue;
            }
        }
        let pickup = std::mem::take(&mut run);
        let &[a, b] = group else { continue };
        let edited = |i: usize| plan.hand_overrides.contains_key(&hits[i].source_event_id);
        if pickup.len() < 3 || edited(a) || edited(b) {
            continue;
        }
        let (hat, crash, exit) = match (hits[a].instrument, hits[b].instrument) {
            (Hihat, Crash) => (a, b, None),
            (Crash, Hihat) => (b, a, None),
            (instrument, Crash) if head(instrument) => (pickup[pickup.len() - 1], b, Some(a)),
            (Crash, instrument) if head(instrument) => (pickup[pickup.len() - 1], a, Some(b)),
            _ => continue,
        };
        let right_crash = dot(sub(hits[crash].target, shoulders), right) > 0.;
        if right_crash != exit.is_some() || dot(sub(hits[hat].target, shoulders), right) >= 0. {
            continue;
        }
        let mut next = exit.unwrap_or(hat);
        let mut burst = Vec::new();
        for &i in pickup.iter().rev().take(8) {
            let dt = hits[next].time - hits[i].time;
            let limit = if exit == Some(next) { 0.25 } else { 0.11 };
            if !(super::MIN_INTERVAL..=limit).contains(&dt)
                || hits[i].piece_id != hits[hat].piece_id
                || hits[i].articulation != hits[hat].articulation
                || hits[i].target != hits[hat].target
                || edited(i)
            {
                break;
            }
            burst.push(i);
            next = i;
        }
        if burst.len() < 3 {
            continue;
        }
        let Some(piece) = plan
            .kit
            .iter()
            .find(|p| p.id == hits[hat].piece_id && p.geometry.is_some())
        else {
            continue;
        };
        let opening = sub(
            hits[hat].target,
            crate::contact::target(piece, &hits[hat].articulation, shoulders),
        );
        let fits = |l, h: &Hit| {
            super::profile_contact_reachable(profile, l, h, Some(equipment), &plan.kit)
        };
        if !fits(1, &hits[hat]) {
            continue;
        }
        let side_contact = |depth| {
            let side = add(sub(piece.position, right), mul(forward, depth));
            let mut candidate = hits[hat].clone();
            candidate.target = add(
                crate::contact::target(piece, &candidate.articulation, side),
                opening,
            );
            candidate
        };
        if let Some(drum) = exit {
            if !fits(1, &hits[crash]) || !fits(0, &hits[drum]) {
                continue;
            }
            // Compare a far sector 30 degrees outside straight ahead with
            // the near sector used by alternating pickups.
            let release = [3_f64.sqrt(), -0.5]
                .into_iter()
                .map(side_contact)
                .filter(|candidate| {
                    releases_crossed_hand(
                        &hits[burst[1]],
                        &hits[hat],
                        candidate,
                        &hits[drum],
                        &hits[crash],
                    ) && fits(0, candidate)
                })
                .min_by(|a, b| {
                    let a = handoff_rank(profile, equipment, a, &hits[drum]);
                    let b = handoff_rank(profile, equipment, b, &hits[drum]);
                    a.0.cmp(&b.0).then_with(|| a.1.total_cmp(&b.1))
                });
            if let Some(candidate) = release {
                hits[hat].target = candidate.target;
                contexts[hat].role = Some(0);
                contexts[hat].preferred = 0;
            }
            continue;
        }
        let candidate = side_contact(-0.5);
        if !fits(0, &candidate) || !fits(0, &hits[crash]) {
            continue;
        }
        contexts[crash].role = Some(0);
        for (step, i) in burst.into_iter().enumerate() {
            if step % 2 == 0 {
                hits[i].target = candidate.target;
                contexts[i].role = Some(0);
                contexts[i].preferred = 0;
            }
        }
    }
}

#[derive(Clone, Copy)]
struct HandEvent {
    limb: usize,
    time: f64,
    instrument: Instrument,
    target: [f64; 3],
    velocity: u8,
}

#[derive(Clone, Default)]
pub(super) struct History {
    events: Vec<HandEvent>,
}

impl History {
    pub fn record(&mut self, limb: usize, hit: &Hit) {
        if limb >= 2 {
            return;
        }
        if self.events.len() == 8 {
            self.events.remove(0);
        }
        self.events.push(HandEvent {
            limb,
            time: hit.time,
            instrument: hit.instrument,
            target: hit.target,
            velocity: hit.velocity,
        });
    }

    pub fn cost(&self, limb: usize, hit: &Hit, context: Context) -> f64 {
        if limb >= 2 || !head(hit.instrument) {
            return 0.0;
        }
        let Some(previous) = self.events.last() else {
            return 0.0;
        };
        // One phrase's candidate vocabulary does not propagate through a cymbal
        // groove, a simultaneous chord or a long rest.
        let window = (context.quarter * 0.8).clamp(0.15, 0.4);
        let dt = hit.time - previous.time;
        if !head(previous.instrument) || dt <= 0.0 || dt > window {
            return 0.0;
        }
        let mut cost = 0.0;
        if previous.limb == limb {
            let third = self.events.iter().rev().nth(1).is_some_and(|before| {
                head(before.instrument)
                    && before.limb == limb
                    && previous.time > before.time
                    && previous.time - before.time <= window
            });
            let same_surface = super::distance(previous.target, hit.target) < 0.025;
            let rebound_tap = same_surface && hit.velocity as f64 <= previous.velocity as f64 * 0.8;
            // A controlled accent→tap double can be cheaper than changing hands;
            // an extended one-hand run stays expensive, including across toms.
            cost += if third {
                3.0 + 0.08 / dt
            } else if rebound_tap {
                0.12
            } else {
                0.65 + 0.025 / dt
            };
        }
        let mut hands = vec![limb];
        let mut time = hit.time;
        for event in self.events.iter().rev() {
            if !head(event.instrument) || time <= event.time || time - event.time > window {
                break;
            }
            hands.push(event.limb);
            time = event.time;
            if hands.len() == 8 {
                break;
            }
        }
        hands.reverse();
        // All rotations and both lead hands remain candidates. The weak cost
        // admits singles, doubles and paradiddles without forcing every fill
        // into a rudiment or treating an incomplete fragment as proof of intent.
        let patterns: [&[usize]; 3] = [&[0, 1], &[0, 0, 1, 1], &[0, 1, 0, 0, 1, 0, 1, 1]];
        let mismatch = patterns
            .iter()
            .flat_map(|pattern| {
                (0..pattern.len())
                    .flat_map(move |phase| (0..2).map(move |mirror| (*pattern, phase, mirror)))
            })
            .map(|(pattern, phase, mirror)| {
                hands
                    .iter()
                    .enumerate()
                    .filter(|(index, hand)| {
                        **hand != (pattern[(index + phase) % pattern.len()] ^ mirror)
                    })
                    .count()
            })
            .min()
            .unwrap_or(0);
        cost + mismatch as f64 * 0.12
    }
}

pub(super) fn repeated_surface(a: &Hit, b: &Hit) -> bool {
    a.piece_id == b.piece_id
        && a.instrument == b.instrument
        && matches!(
            (a.instrument, a.articulation.as_str()),
            (Instrument::Snare, "center")
                | (Instrument::Hihat, "closed" | "bow")
                | (Instrument::OpenHat, "open" | "halfOpen" | "bow")
                | (Instrument::Ride, "bow")
        )
        && a.articulation == b.articulation
        && (b.time - a.time).abs() <= 0.35
        && crate::motion::distance(a.target, b.target) < 0.02
}

/// Accent-aware transfer envelope: a low following tap stays low after an
/// accent, while a following accent receives later preparation. The endpoints
/// remain zero and its apex stays bounded by the normal velocity lift.
pub(super) fn stroke_envelope(phase: f64, a: &Hit, b: &Hit) -> f64 {
    let phase = phase.clamp(0.0, 1.0);
    let delta = f64::from(b.velocity) - f64::from(a.velocity);
    let mut peak = if delta > 20. {
        0.67
    } else if delta < -20. {
        0.33
    } else {
        0.5
    };
    if delta.abs() > 18. && delta.abs() < 24. && repeated_surface(a, b) {
        // A small peak shift can change the entire crossing route in a
        // quiet snare exchange. Retain that timing and fade in for accents.
        let weight = if a.instrument == Instrument::Snare {
            super::smooth((f64::from(a.velocity.max(b.velocity)) - 80.) / 16.)
        } else {
            1.
        };
        let blended = 0.5 + 0.17 * delta.signum() * super::smooth((delta.abs() - 18.) / 6.);
        peak += weight * (blended - peak);
    }
    let local = if phase <= peak {
        phase / peak
    } else {
        (1.0 - phase) / (1.0 - peak)
    };
    // A squared sine has zero velocity at contacts and at the peak.
    (local * std::f64::consts::FRAC_PI_2).sin().powi(2)
}

pub(super) const IMPACT_WINDOW: f64 = 0.080;

/// Fraction of the available approach or rebound, capped at 80 ms.
pub(super) fn impact_phase(delta: f64, window: f64) -> f64 {
    let span = window.min(IMPACT_WINDOW);
    if delta.abs() >= span {
        1.
    } else {
        delta.abs() / span
    }
}

/// Lift envelope in metres, shared between stick pivot and wrist translation.
/// Both times are seconds. Negative delta approaches the source hit.
/// A side with no available window keeps its original path.
pub(super) fn impact_lift(delta: f64, window: f64, velocity: u8) -> f64 {
    let phase = impact_phase(delta, window);
    // Heuristic one-sided speeds in m/s. Rebound releases less energy
    // than the downstroke. The exact contact still has zero extra lift.
    let strength = velocity as f64 / 127.;
    let speed = if delta < 0. {
        0.44 + 1.50 * strength
    } else {
        0.25 + 0.90 * strength
    };
    // t(1-t)^3 peaks at 1/4 and joins the routed path at zero speed
    // and acceleration. Maximum addition at velocity 127 is 16.37 mm.
    speed * delta.abs() * (1. - phase).powi(3)
}

/// A short floor-tom exit can send the opposite arm across the torso.
/// Keep an isolated outside crash on the tom side by moving along its rim.
pub(super) fn floor_tom_exits(
    plan: &mut PerformancePlan,
    profile: &super::RigProfile,
    equipment: &crate::equipment_motion::EquipmentContext,
    contexts: &mut [Context],
) {
    use super::{add, dot, mul, sub};
    use Instrument::*;
    let [right, forward] = crate::clearance::body_axes(profile);
    let mid = mul(add(profile.roots[0], profile.roots[1]), 0.5);
    let hands: Vec<_> = plan
        .hits
        .iter()
        .enumerate()
        .filter(|(_, h)| !matches!(h.instrument, Kick | PedalHat))
        .map(|(i, _)| i)
        .collect();
    let mut cache = std::collections::BTreeMap::new();
    for (n, pair) in hands.windows(2).enumerate() {
        let (prev, i) = (pair[0], pair[1]);
        let (a, h) = (&plan.hits[prev], &plan.hits[i]);
        if a.instrument != TomLow
            || h.instrument != Crash
            || h.articulation != "crash"
            || !(super::MIN_INTERVAL..=0.15).contains(&(h.time - a.time))
            || hands
                .get(n + 2)
                .is_some_and(|&j| plan.hits[j].time - h.time < super::MIN_INTERVAL)
            || [a, h]
                .iter()
                .any(|x| plan.hand_overrides.contains_key(&x.source_event_id))
        {
            continue;
        }
        let side = dot(sub(a.target, mid), right).signum();
        if dot(sub(h.target, mid), right) * side < 0.18 {
            continue;
        }
        let hand = usize::from(side > 0.);
        let point = cache.entry((h.piece_id.clone(), hand)).or_insert_with(|| {
            let piece = plan
                .kit
                .iter()
                .find(|k| k.id == h.piece_id && k.geometry.is_some())?;
            let observer = add(piece.position, add(mul(right, -side), mul(forward, 0.1)));
            let target = crate::contact::target(piece, &h.articulation, observer);
            (crate::contact::valid_target(piece, target)
                && crate::contact_feasibility::has_clear_body_approach(
                    profile,
                    hand,
                    target,
                    Some(equipment),
                    Some(&piece.id),
                ))
            .then_some(target)
        });
        if let Some(target) = *point {
            contexts[i].role = Some(hand);
            plan.hits[i].target = target;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::impact_lift;

    #[test]
    fn isolated_left_crash_and_hat_prefer_one_hand_between_snare_hits() {
        for hat in [42, 46] {
            let (mut plan, _) = crate::phrase_tests::reference_native_phrase(&[
                (480, 38, 86),
                (112, 49, 99),
                (212, hat, 92),
                (104, 38, 91),
            ]);
            let roles = |p: &super::PerformancePlan| {
                let mut c = super::contexts(p);
                super::route_accents(p, [1., 0., 0.], &mut c);
                c.iter().map(|h| h.role).collect::<Vec<_>>()
            };
            let expected = [Some(0), Some(1), Some(1), Some(0)];
            assert_eq!(roles(&plan), expected);
            let id = plan.hits[0].source_event_id.clone();
            plan.hand_overrides.insert(id, 1);
            assert_ne!(roles(&plan), expected);
            plan.hand_overrides.clear();
            plan.hits[3].time += 0.3;
            assert_ne!(roles(&plan), expected);
        }
    }

    #[test]
    fn impact_preserves_contact_and_releases_at_a_lower_speed() {
        for velocity in [1, 65, 127] {
            let lift = |delta| impact_lift(delta, 0.08, velocity);
            assert_eq!(lift(0.), 0.);
            let dt = 1e-8;
            let attack = lift(-dt) / dt;
            let rebound = lift(dt) / dt;
            let strength = velocity as f64 / 127.;
            assert!((attack - (0.44 + 1.50 * strength)).abs() < 1e-6);
            assert!((rebound - (0.25 + 0.90 * strength)).abs() < 1e-6);
            assert!(attack > rebound && rebound > 0.);
        }
    }

    #[test]
    fn fast_repeats_shorten_the_lift_and_join_the_routed_path_smoothly() {
        for sign in [-1., 1.] {
            for (window, span) in [(0.015, 0.015), (0.080, 0.080), (0.240, 0.080)] {
                let lift = |age| impact_lift(sign * age, window, 127);
                let peak = lift(span / 4.);
                assert!(peak > 0. && peak <= 0.01637);
                for i in 0..=100 {
                    assert!((0.0..=peak).contains(&lift(span * (i as f64 / 100.))));
                }
                assert_eq!(lift(span), 0.);
                assert_eq!(lift(span + 0.001), 0.);
                assert!(lift(span - 1e-6) / 1e-6 < 1e-7);
            }
            assert_eq!(impact_lift(0., 0., 127), 0.);
            assert_eq!(impact_lift(sign * 0.001, 0., 127), 0.);
        }
    }
}
