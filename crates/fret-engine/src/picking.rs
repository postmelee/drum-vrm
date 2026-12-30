//! A pick can cross a string only at a written attack. Keep the movement
//! between contacts implicit, even for syncopated or palm-muted patterns.

use super::{Frame, Kind};

const DOWN: i8 = 1;
const UP: i8 = -1;
const EPS: f64 = 0.01; // quarter notes, for rounded MIDI subdivisions

#[derive(Clone, Copy)]
struct Attack {
    index: usize,
    beat: f64,
    time: f64,
    end: f64,
    direction: i8,
    palm: bool,
    strings: usize,
    low: usize,
}

impl Attack {
    // 0 = count, 1 = e, 2 = &, 3 = a. Swing and tuplets remain off this grid.
    fn slot(self) -> Option<u8> {
        let phase = self.beat.rem_euclid(1.0) * 4.0;
        ((phase - phase.round()).abs() <= 4.0 * EPS).then(|| phase.round() as u8 % 4)
    }

    fn rest_before(self, previous: Self) -> f64 {
        let span = self.time - previous.time;
        (self.beat - previous.beat) * ((self.time - previous.end) / span).clamp(0.0, 1.0)
    }
}

// The same "&" is up in eighths and down in sixteenths. A nearby e/a
// establishes the quicker pulse. Keep it across a skipped subdivision
// between two strumming bursts, but don't extend a fill across a rest.
fn quick_pulse(hits: &[Attack], i: usize) -> bool {
    let current = hits[i];
    let distance = |s: &Attack| {
        if matches!(s.slot(), Some(1 | 3)) {
            (s.beat - current.beat).abs()
        } else {
            f64::INFINITY
        }
    };
    let left = hits[..i]
        .iter()
        .rev()
        .take(3)
        .map(distance)
        .fold(f64::INFINITY, f64::min);
    let right = hits[i + 1..]
        .iter()
        .take(3)
        .map(distance)
        .fold(f64::INFINITY, f64::min);
    left.min(right) <= 0.25 + EPS
        || (current.strings > 1
            && left.max(right) <= 0.75 + EPS
            && current.rest_before(hits[i - 1]) < 0.5 - EPS
            && hits[i + 1].rest_before(current) < 0.5 - EPS)
}

fn inferred(hits: &[Attack], i: usize, kind: Kind) -> i8 {
    let hit = hits[i];
    let previous = i.checked_sub(1).map(|j| hits[j]);
    // A bass line alternates actual short attacks and resets after a gap.
    // A sustained or slurred event never consumes the next direction.
    if matches!(kind, Kind::Bass) && hit.strings == 1 {
        return previous
            .filter(|p| {
                let gap = hit.beat - p.beat;
                (0.0..=0.5 + EPS).contains(&gap) && hit.rest_before(*p) < 0.5 - EPS
            })
            .map_or(DOWN, |p| -p.direction);
    }
    match hit.slot() {
        Some(0) => DOWN,
        Some(2) => {
            // A broad, isolated chord after a real rest can start with the
            // low strings. Keep an eighth-note pickup paired with its beat.
            let isolated = hit.strings >= 4
                && hit.low <= 2
                && previous.is_some_and(|p| {
                    hit.beat - p.beat >= 1.0 - EPS && hit.rest_before(p) >= 0.5 - EPS
                })
                && hits
                    .get(i + 1)
                    .is_none_or(|n| n.beat - hit.beat >= 1.0 - EPS);
            if isolated || quick_pulse(hits, i) {
                DOWN
            } else {
                UP
            }
        }
        Some(_) => UP,
        None => {
            let phase = hit.beat.rem_euclid(1.0);
            if (phase - 2.0 / 3.0).abs() <= EPS && previous.is_none_or(|p| hit.beat - p.beat > 0.5)
            {
                // A swung eighth returns upward, even at a slow tempo.
                UP
            } else {
                previous
                    .filter(|p| hit.time - p.time < 0.32 || hit.beat - p.beat < 0.5)
                    .map_or(DOWN, |p| -p.direction)
            }
        }
    }
}

pub(super) fn assign(frames: &mut [Frame], kind: Kind, warnings: &mut Vec<String>) {
    let mut hits = Vec::with_capacity(frames.len());
    for (index, f) in frames.iter_mut().enumerate() {
        let mut hit = Attack {
            index,
            beat: f.beat,
            time: f.time,
            end: f.end,
            direction: f.pick,
            palm: false,
            strings: 0,
            low: usize::MAX,
        };
        for n in f.notes.iter().filter(|n| !n.tie && !n.legato) {
            hit.palm |= n.palm;
            hit.strings += 1;
            hit.low = hit.low.min(n.string);
        }
        if hit.strings == 0 {
            f.pick = 0;
        } else {
            hits.push(hit);
        }
    }
    for i in 0..hits.len() {
        let hit = hits[i];
        let direction = if hit.palm {
            if hit.direction == UP {
                warnings.push(format!(
                    "Frame {} at {:.6} s has a written upstroke (-1). Palm mute plays down (+1).",
                    hit.index, hit.time
                ));
            }
            DOWN
        } else if hit.direction != 0 {
            hit.direction
        } else {
            inferred(&hits, i, kind)
        };
        hits[i].direction = direction;
        frames[hit.index].pick = direction;
    }
}
