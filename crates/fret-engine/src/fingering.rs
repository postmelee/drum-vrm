//! Viterbi search over playable chord grips. A state assigns one finger per
//! fretted string and an index-finger station, independent of note ordering.

use super::{Frame, Kind, Note, PowerGrip, MAX_STRINGS};

type Fingers = [i8; MAX_STRINGS];

#[derive(Clone, Copy)]
struct Contact<'a> {
    note: &'a Note,
    until: f64,
    held: bool,
}

struct Chord<'a> {
    capo: f64,
    fifth: Option<Fifth>,
    contacts: [Option<Contact<'a>>; MAX_STRINGS],
    row: usize,
    time: f64,
    end: f64,
}

#[derive(Clone, Copy)]
struct Grip {
    fingers: Fingers,
    position: f64,
    x: f64,
    cost: f64,
    wide: bool,
}

#[derive(Clone, Copy, Default)]
struct Path {
    breaks: usize,
    cost: f64,
    previous: usize,
}

fn wire(kind: Kind, fret: f64) -> f64 {
    kind.scale() * (-fret / 12.0).exp2()
}

// Price the two reaches once per chord, before enumerating the very
// same assignments. A two-fret shape at the G/B boundary need not be
// a fifth. An open bass, third voice or slide has its own mechanics.
struct Fifth {
    low: usize,
    ring: f64,
    little: f64,
}

fn fifth(
    kind: Kind,
    hand: Option<&PowerGrip>,
    contacts: &[Option<Contact>; MAX_STRINGS],
    capo: u8,
) -> Option<Fifth> {
    let hand = hand?;
    if !matches!(kind, Kind::Guitar) {
        return None;
    }
    let mut courses = contacts.iter().flatten();
    let [a, b] = [courses.next()?, courses.next()?];
    if courses.next().is_some()
        || [a, b].iter().any(|c| {
            let n = c.note;
            c.held
                || n.dead
                || n.fret == 0
                || n.tie
                || n.legato
                || n.hammer
                || n.slide != 0
                || n.into != 0
                || !n.bend.is_empty()
                || n.vibrato
        })
    {
        return None;
    }
    let low = a.note.string - 1;
    if b.note.string != a.note.string + 1
        || b.note.fret != a.note.fret + 2
        || hand.tuning[low + 1] != hand.tuning[low] + 5
    {
        return None;
    }
    let root = wire(kind, f64::from(a.note.fret + capo));
    let top = wire(kind, f64::from(b.note.fret + capo));
    // Match the guitar's 10.6 mm bridge and 7 mm nut spacing.
    let spacing = 0.0106 - 0.0036 * (root + top) * 0.5 / kind.scale();
    let span = (root - top).hypot(spacing);
    let strain = |limit: f64| ((span - limit).max(0.0) / 0.006).powi(2).min(4.0);
    Some(Fifth {
        low,
        ring: strain(hand.ring),
        little: strain(hand.little),
    })
}

fn inspect(kind: Kind, chord: &Chord, fingers: Fingers) -> Grip {
    let mut cost = 0.0;
    let mut wide = false;
    let mut index = None;
    let mut projected = 0.0;
    let mut count = 0;
    let mut first = [None; 5];
    for (s, &finger) in fingers.iter().enumerate() {
        let Some(note) = chord.contacts[s].map(|c| c.note) else {
            continue;
        };
        if note.fret == 0 || finger <= 0 {
            continue;
        }
        let f = finger as usize;
        let depth = f64::from(note.fret);
        if let Some(start) = first[f] {
            // The pad can span a short bar. A full index barre can pass
            // beneath higher notes, but never across a ringing open string.
            cost += [0.0, 0.65, 1.8, 1.05, 2.2][f] * (1.0 + (s - start) as f64 * 0.03);
            continue;
        }
        first[f] = Some(s);
        // Below mid-neck on a long scale the little finger commonly
        // covers a whole tone above the index, not three frets.
        let low = match kind {
            Kind::Guitar => 0.0,
            Kind::Bass => ((11.0 - depth - chord.capo) / 5.0).clamp(0.0, 1.0),
        };
        let offset = f64::from(finger - 1) - low * [0.0, 0.0, 0.0, 0.5, 1.0][f];
        let ideal = depth - offset;
        if f == 1 {
            index = Some(depth);
        }
        projected += ideal;
        count += 1;
        cost += [0.0, 0.0, 0.15, 0.085, 0.20][f];
        if note.bend.iter().any(|&(_, amount)| amount.abs() >= 0.75) {
            // Prefer a supported ring-finger bend when the other notes allow it.
            cost += [0.0, 1.45, 0.65, 0.0, 1.2][f];
        }
        // Where the index already anchors the grip, the other fingers can
        // curl onto the same or adjacent wire without reaching past the nut.
        let compression = if fingers.contains(&1) { 0.16 } else { 0.8 };
        cost += (1.0 - ideal).max(0.0) * compression;
        for (j, &other) in fingers[..s].iter().enumerate() {
            if other <= 0 || other == finger {
                continue;
            }
            let Some(prev) = chord.contacts[j].map(|c| c.note).filter(|n| n.fret > 0) else {
                continue;
            };
            let df = (finger - other).unsigned_abs() as usize;
            let dy = (s - j) as f64
                * match kind {
                    Kind::Guitar => 0.008,
                    Kind::Bass => 0.013,
                };
            let span = (wire(kind, depth + chord.capo)
                - wire(kind, f64::from(prev.fret) + chord.capo))
            .hypot(dy);
            let excess = (span - [0.0, 0.043, 0.076, 0.103][df]).max(0.0);
            cost += (excess / 0.018).powi(2);
            wide |= excess > 0.021;
            let steps = note.fret.abs_diff(prev.fret);
            if steps == 0 {
                cost += (df - 1) as f64 * 0.22;
            } else {
                let ideal = f64::from(steps) + if steps >= 2 { low } else { 0.0 };
                cost += 0.35 * (df as f64 - ideal).abs();
                if steps >= 2 && df == 1 {
                    cost += 0.18;
                }
            }
        }
    }
    if let Some(shape) = &chord.fifth {
        // Any pair closer than index/little must manage at least the
        // index/ring stretch. Ties and slides retain priority over cost.
        let low = shape.low;
        cost += if (fingers[low], fingers[low + 1]) == (1, 4) {
            shape.little
        } else {
            shape.ring
        };
    }
    let position = index
        .unwrap_or_else(|| {
            if count > 0 {
                projected / f64::from(count)
            } else {
                chord
                    .contacts
                    .iter()
                    .flatten()
                    .find(|c| c.note.fret > 0)
                    .map_or(1.0, |c| f64::from(c.note.fret))
            }
        })
        .clamp(1.0, 36.0);
    Grip {
        fingers,
        position,
        x: wire(kind, position + chord.capo),
        cost,
        wide,
    }
}

// Enumerate in string order. Canonical same-fret order removes arbitrary
// permutations. Explicit assignments (including the thumb) stay authoritative.
fn enumerate(kind: Kind, chord: &Chord, mut fingers: Fingers, from: usize, grips: &mut Vec<Grip>) {
    let Some(s) = (from..MAX_STRINGS).find(|&s| chord.contacts[s].is_some_and(|c| c.note.fret > 0))
    else {
        grips.push(inspect(kind, chord, fingers));
        return;
    };
    let note = chord.contacts[s].unwrap().note;
    let range = if note.finger >= 0 {
        note.finger..=note.finger
    } else {
        1..=4
    };
    'next: for finger in range {
        for (j, &other) in fingers[..s].iter().enumerate() {
            let Some(prev) = chord.contacts[j].map(|c| c.note).filter(|n| n.fret > 0) else {
                continue;
            };
            if other == finger {
                if prev.fret != note.fret
                    || (j + 1..s).any(|k| {
                        chord.contacts[k].is_some_and(|c| {
                            (!c.note.dead && c.note.fret < note.fret)
                                || (c.note.fret == note.fret && fingers[k] != finger)
                        })
                    })
                {
                    continue 'next;
                }
            } else if other > 0
                && finger > 0
                && (prev.finger < 0 || note.finger < 0)
                && (prev.fret <= note.fret) != (other < finger)
            {
                continue 'next;
            }
        }
        fingers[s] = finger;
        enumerate(kind, chord, fingers, s + 1, grips);
    }
}

fn transition(prev: &Chord, a: &Grip, next: &Chord, b: &Grip) -> (usize, f64) {
    let gap = (next.time - prev.end).max(0.0);
    let dt = next.time - prev.time;
    let weight = (1.0 - gap / 0.85).clamp(0.0, 1.0);
    let travel = (b.x - a.x).abs();
    let mut cost = travel / 0.037 * (0.42 + (0.16 / dt).min(1.2));
    // Do not reward a multi-fret hop over a feasible local fingering merely
    // because both end poses are cheap. Use seconds and metres here.
    cost += ((travel - dt * 0.66).max(0.0) / 0.050).powi(2);
    let mut breaks = 0;
    if prev.row + 1 == next.row {
        for (s, (&left, &right)) in prev.contacts.iter().zip(&next.contacts).enumerate() {
            let (Some(l), Some(r)) = (left, right) else {
                continue;
            };
            let old = l.note;
            let new = r.note;
            let (f, g) = (a.fingers[s], b.fingers[s]);
            if r.held || new.tie {
                breaks += usize::from(f != g || old.fret != new.fret);
            } else if matches!(old.slide, 1 | 2) && old.fret > 0 && new.fret > 0 {
                breaks += usize::from(f != g);
            } else if old.hammer && new.legato && old.fret > 0 && new.fret > 0 {
                breaks += usize::from(f.cmp(&g) != old.fret.cmp(&new.fret));
            } else if old.fret > 0 && new.fret > 0 {
                if old.fret == new.fret && f != g {
                    cost += 1.1;
                } else if old.fret != new.fret && f == g && b.position == a.position {
                    cost += 0.3;
                }
            }
        }
    }
    (breaks, cost * weight)
}

struct Row<'a> {
    chord: Chord<'a>,
    grips: Vec<Grip>,
    paths: Vec<Path>,
}

fn compare(a: &Path, b: &Path) -> std::cmp::Ordering {
    a.breaks.cmp(&b.breaks).then(a.cost.total_cmp(&b.cost))
}

fn search(
    frames: &[Frame],
    kind: Kind,
    capo: u8,
    hand: Option<&PowerGrip>,
    warnings: &mut Vec<String>,
) -> Result<Vec<Option<Grip>>, String> {
    let mut active: [Option<Contact>; MAX_STRINGS] = [None; MAX_STRINGS];
    let mut rows: Vec<Row> = Vec::new();
    let mut edges = 0;
    for (i, frame) in frames.iter().enumerate() {
        for slot in &mut active {
            *slot = slot
                .filter(|c| c.until > frame.time + 1e-7)
                .map(|c| Contact { held: true, ..c });
        }
        for note in &frame.notes {
            active[note.string - 1] = Some(Contact {
                note,
                until: frame.end,
                held: false,
            });
        }
        if !active.iter().flatten().any(|c| c.note.fret > 0) {
            continue;
        }
        let chord = Chord {
            capo: f64::from(capo),
            contacts: active,
            fifth: fifth(kind, hand, &active, capo),
            row: i,
            time: frame.time,
            end: frame.end,
        };
        let mut grips = Vec::new();
        enumerate(kind, &chord, [-1; MAX_STRINGS], 0, &mut grips);
        if grips.is_empty() {
            return Err(format!("No compatible fingers for chord at frame {i}"));
        }
        let paths = if let Some(prev) = rows.last() {
            edges += prev.grips.len() * grips.len();
            if edges > 8_000_000 {
                return Err("Too many fingering transitions".into());
            }
            grips
                .iter()
                .map(|b| {
                    prev.grips
                        .iter()
                        .enumerate()
                        .map(|(j, a)| {
                            let (breaks, cost) = transition(&prev.chord, a, &chord, b);
                            let before = &prev.paths[j];
                            Path {
                                breaks: before.breaks + breaks,
                                cost: before.cost + cost + b.cost,
                                previous: j,
                            }
                        })
                        .min_by(compare)
                        .unwrap()
                })
                .collect()
        } else {
            grips
                .iter()
                .map(|g| Path {
                    cost: g.cost,
                    ..Path::default()
                })
                .collect()
        };
        rows.push(Row {
            chord,
            grips,
            paths,
        });
    }
    let mut chosen = vec![None; frames.len()];
    let Some(last) = rows.last() else {
        return Ok(chosen);
    };
    let mut index = (0..last.grips.len())
        .min_by(|&j, &k| compare(&last.paths[j], &last.paths[k]))
        .unwrap();
    for (n, row) in rows.iter().enumerate().rev() {
        let grip = row.grips[index];
        let path = row.paths[index];
        let i = row.chord.row;
        if grip.wide {
            warnings.push(format!("Frame {i} exceeds the preferred finger span"));
        }
        if n > 0 && path.breaks != rows[n - 1].paths[path.previous].breaks {
            warnings.push(format!(
                "Frame {i} cannot preserve every held, sliding or legato finger"
            ));
        }
        chosen[i] = Some(grip);
        index = path.previous;
    }
    warnings.reverse();
    Ok(chosen)
}

pub(super) fn assign(
    frames: &mut [Frame],
    kind: Kind,
    capo: u8,
    hand: Option<&PowerGrip>,
) -> Result<Vec<String>, String> {
    let mut warnings = Vec::new();
    let chosen = search(frames, kind, capo, hand, &mut warnings)?;
    // An open string does not send the left hand back to the nut. Use
    // the free interval to prepare the next fretted attack.
    let mut next = chosen
        .iter()
        .flatten()
        .next_back()
        .map_or(1.0, |g| g.position);
    for (frame, choice) in frames.iter_mut().zip(chosen).rev() {
        if let Some(g) = choice {
            next = g.position;
        }
        frame.position = next;
        for note in &mut frame.notes {
            if note.finger >= 0 {
                continue;
            }
            note.finger = match (note.fret, note.dead) {
                (0, true) => 1,
                (0, false) => -1,
                _ => choice.unwrap().fingers[note.string - 1],
            };
        }
    }
    Ok(warnings)
}
