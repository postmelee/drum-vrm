//! Assignment for authored tablature. String 1 is the lowest sounding string.
//! Nothing here retimes events, transposes a note or depends on a display rig.

mod fingering;

use serde::{Deserialize, Serialize};

const MAX_STRINGS: usize = 8;
const MAX_FRAMES: usize = 16_384;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Guitar,
    Bass,
}

impl Kind {
    fn scale(self) -> f64 {
        match self {
            Self::Guitar => 0.648,
            Self::Bass => 0.864,
        }
    }
}

#[derive(Debug, Deserialize)]
struct Input {
    kind: Kind,
    strings: usize,
    #[serde(default)]
    capo: u8,
    frames: Vec<Frame>,
}

#[derive(Debug, Deserialize, Serialize)]
struct Frame {
    time: f64,
    end: f64,
    beat: f64,
    pick: i8,
    notes: Vec<Note>,
    #[serde(skip_deserializing)]
    position: f64,
}

#[derive(Debug, Deserialize, Serialize)]
struct Note {
    string: usize,
    fret: u8,
    finger: i8,
    dead: bool,
    tie: bool,
    legato: bool,
    slide: u8,
    hammer: bool,
    palm: bool,
    bend: Vec<(f64, f64)>,
    vibrato: bool,
    into: i8,
}

#[derive(Debug, Serialize)]
struct Plan {
    frames: Vec<Frame>,
    warnings: Vec<String>,
}

fn validate(input: &Input) -> Result<(), String> {
    if !(1..=MAX_STRINGS).contains(&input.strings)
        || input.capo > 36
        || input.frames.len() > MAX_FRAMES
    {
        return Err("Unsupported capo, string or frame count".into());
    }
    let mut last = f64::NEG_INFINITY;
    for (i, frame) in input.frames.iter().enumerate() {
        if !(frame.time.is_finite()
            && frame.end.is_finite()
            && frame.beat.is_finite()
            && frame.time > last
            && frame.end > frame.time
            && (-1..=1).contains(&frame.pick))
        {
            return Err(format!("Invalid time or pick at frame {i}"));
        }
        last = frame.time;
        let mut used = [false; MAX_STRINGS];
        for n in &frame.notes {
            if !(1..=input.strings).contains(&n.string)
                || std::mem::replace(&mut used[n.string - 1], true)
                || n.fret > 36 - input.capo
                || !(-2..=4).contains(&n.finger)
                || !(-1..=1).contains(&n.into)
                || n.slide > 6
                || n.bend
                    .iter()
                    .any(|&(at, value)| !(0.0..=1.0).contains(&at) || !value.is_finite())
                || n.bend.windows(2).any(|p| p[0].0 > p[1].0)
            {
                return Err(format!("Invalid or duplicate tab contact at frame {i}"));
            }
        }
    }
    Ok(())
}

// A down/up pendulum continues across skipped subdivisions. For tuplets
// and off-grid strikes without a unique phase, alternate adjacent attacks.
fn pick(frames: &mut [Frame]) {
    let mut last: Option<(f64, f64, i8)> = None;
    for i in 0..frames.len() {
        if !frames[i].notes.iter().any(|n| !n.tie && !n.legato) {
            frames[i].pick = 0;
            continue;
        }
        let Frame {
            time, beat, pick, ..
        } = frames[i];
        let direction = if pick != 0 {
            pick
        } else if (beat * 4.0 - (beat * 4.0).round()).abs() < 0.04 {
            let short = |gap: f64| gap > 0.0 && gap < 0.375;
            let sixteenths = last.is_some_and(|(_, b, _)| short(beat - b))
                || frames.get(i + 1).is_some_and(|f| short(f.beat - beat))
                || (beat * 2.0 - (beat * 2.0).round()).abs() > 0.25;
            let phase = (beat * if sixteenths { 4.0 } else { 2.0 }).round();
            if phase.rem_euclid(2.0) == 0.0 {
                1
            } else {
                -1
            }
        } else {
            last.filter(|&(t, _, _)| time - t < 0.32)
                .map_or(1, |(_, _, d)| -d)
        };
        frames[i].pick = direction;
        last = Some((time, beat, direction));
    }
}

fn plan(mut input: Input) -> Result<Plan, String> {
    validate(&input)?;
    let warnings = fingering::assign(&mut input.frames, input.kind, input.capo)?;
    pick(&mut input.frames);
    Ok(Plan {
        frames: input.frames,
        warnings,
    })
}

/// Deterministic native and WASM boundary. A rejected part gets no partial plan.
pub fn plan_frets(json: &str) -> Result<String, String> {
    if json.len() > 16 * 1024 * 1024 {
        return Err("Tab exceeds 16 MiB".into());
    }
    let input = serde_json::from_str(json).map_err(|e| e.to_string())?;
    serde_json::to_string(&plan(input)?).map_err(|e| e.to_string())
}
