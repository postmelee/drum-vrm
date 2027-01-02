# Pit participation and captured motion

This is a local test of the optional [Band Studio floor](../../specs/architecture/band-stage.md)
on the audience worktree based on `45f4964`. The earlier
[club floor](club-floor.md) and [band](band-stage.md) measurements describe
their own builds. The recording, score, motion banks, observations, scenes,
models and renders stay private. The checked-in tests use synthetic input.

## Evidence from footage

See [reference notes and papers](../research/club-floor.md) for source
links and interpretation. The private run analysed silent player images in
memory. The retained observations contain numbers, without images or audio.
This was a single-camera estimate. A tracking pass over a local file can be
run separately with [the capture commands](../../specs/architecture/band-stage.md#motion-from-a-local-video).

- The supplied demonstration yielded 1,319 distinct presentation times
  from 0 to 43.933 seconds at 30 Hz. The final nominal sample of the 44 s
  video was unavailable. The two MediaPipe passes produced 1,276 and 1,287
  detections. Vision 2D returned 1,235, Vision 3D 1,225. At least one
  3D estimator returned data at 1,294 times. The remaining 25 are missing.
- The fit used MediaPipe 0.10.32 and Pose Landmarker Heavy float16 v1.
  The SHA-256 checked by the [tracker](../../scripts/audience/capture/track.py)
  is `64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b`.
  The [Vision helper](../../scripts/audience/capture/vision.m) was compiled
  locally. A separate 114-frame local render exercised detector input
  and both passes without a remote player.
- The 11 clips cover seven move types. Some cuts share frames. Heading
  guides disambiguate turns. The right ankle in the turn near 30.57–30.967 s
  was obscured. Its path uses a hand-keyed estimate, a leg extension interval
  from 30.655 to 30.892 s and a left-hand support at 30.98–31.055 s.
  The comparison player marks the ankle edit and retains the pre-edit
  estimate on the left. Estimates, corrections and the fitted motion remain
  distinct. The fit can be repeated from the numeric observations.
- The second source was the NJ.com crowd. Between 12.267 and 21.7 s,
  113 samples produced 198 pose hypotheses, with multiple detections in
  56 images. These figures can include partial and duplicate bodies.
  The 108 accepted projected elbow bends had a median of 60.5° and an
  interquartile range of 30.2–102.9°. These are 2D angles and cannot
  establish the correctness of the simulated 3D poses or forces.

## Rig fit

The [direction check](../../scripts/audience/capture/fidelity.mjs) compares
the field of estimated joint vectors to the fitted skeleton in the same
camera basis. It omits corrected intervals for affected joints, samples
with endpoint weight below 0.42 and degenerate vectors. Counts for limbs
include both sides. It uses the source times before any stage transition,
mirroring or retiming.

| Direction | Observations | Median | P95 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Pelvis to shoulder midpoint | 1,073 | 1.85° | 5.46° | 11.96° |
| Upper arm | 2,106 | 1.99° | 10.04° | 32.85° |
| Forearm | 2,047 | 2.17° | 13.84° | 98.06° |
| Thigh | 2,142 | 4.94° | 19.16° | 52.49° |
| Shin | 2,116 | 5.18° | 16.98° | 63.12° |

The largest forearm difference is the right arm in the first frame of a
turn. It is visible in the source study. Loop and performance clips blend
the beginning and end into a stance. Rapid reversals still have larger
residuals. All values compare two estimates from one source, so none
establish an absolute position or real-world motion capture accuracy.

A synthetic 40 Hz sequence exposed a resampling bug. A missing observation
could pull a stationary wrist about 42 mm toward the pelvis on a 30 Hz
grid. Interpolating between observed coordinates passed a 2 mm bound in
the fixture. A 0.75 s clip produces 24 rows including both endpoints.
The fit and the runtime agree on rounding half-frame durations.

A pivot with just one airborne source sample exposed a support bug.
The next approach moved the preceding flat shoe by as much as 33.38 mm
per performance frame in a two-step. Twelve samples failed. The fit
now keeps each anchor outside the other's approach and release ramps.
On short turns the ramps share only the gap. The import check protects
this constraint before baking. The synthetic test covers gaps of one
through nine samples. Repeating the complete local fit produced identical
motion, fitted joint observations and summary bytes.

## Take and traffic

The measured concert runs for 257.5935 s with 228 people. Seven openings
began at recording times 8.30, 28.70, 66.20, 111.60, 159.55, 189.10
and 231.60 s. These are results of this recording and score. The engine
does not store a list of song-specific cues.

The [path counts](../../scripts/audience/traffic.mjs) use the ellipse
and completeness rules in the [floor specification](../../specs/architecture/band-stage.md).
The invitations, visits and performances overlap. They cannot be added.

| Measure | Events | Distinct people |
| --- | ---: | ---: |
| Scheduled visits | 267 | 70 |
| At least one stored position inside the ellipse | 243 | 67 |
| From outside to inner radius below 0.84 and back outside | 97 | 57 |
| Featured motion phrases on the floor | 47 | 41 |

Of those 57, 53 began in the surrounding audience. The 47 motion phrases
used every one of the 11 fitted clips. In opening order, the minimum
numbers of bodies in the counting ellipse were 3, 5, 3, 4, 3, 3 and 6.
The respective maxima in the six seconds after each opening were 38,
37, 38, 44, 38, 41 and 37.

## Impulse and recovery

The [simulator](../../src/band/crowd/contact.ts) and the reactions use
simplified collision shapes. Pair counts refer to impulses strong enough
to produce a recorded reaction, after cooldown. The two records for all
1,599 events agreed on time, impulse and approach speed, with opposite
normals. Of the 495 central events, 226 had two active visitors and
177 had one. In 197 cases one of the two received an additional impact
from another person within the next 450 ms. Repeated visits and contacts
by one person are possible.

- Median central approach speed was 1.74 m/s and P95 was 4.21 m/s.
  Median simulated normal impulse was 67.47 N·s. The corresponding
  individual normal velocity changes had median 1.02 m/s.
- At 252 of the 266 central approaches at 1.65 m/s or above, the
  separating velocity along the hit normal increased by more than
  0.50 m/s. This uses the displacement in the 1/6 s before and after
  each impact, including other contacts, movement goals and smoothing.
- The bake produced 654 hand reaches, 4,330 guard cues and 10,497
  adjusted footfalls. The computed wrist centre at peak reach matched
  the requested target to within 0.001 mm. This checks the common rig
  transform. It cannot establish skin or hand clearance.

For a paired comparison, run the [choreographer](../../src/band/crowd/choreography.ts)
on the stored data twice with the same paths, foot corrections, guards,
hand targets and timing. Omit only the impact records from the second
call. Compare each participant to that participant's baseline. A new
landing requires a shoe more than 18 mm off the floor and then at most
1 mm above it within 1.2 s, sampled at 60 Hz from impact.

| Check | All 990 participant responses | 135 isolated responses |
| --- | ---: | ---: |
| Chest shifted along the impulse after 7 frames | 919 | 135 |
| Median signed chest shift | 74.92 mm | 67.42 mm |
| Median extra pelvis drop after 7 frames | 39.07 mm | 32.51 mm |
| First landing, median | 150 ms | 150 ms |
| First landing, P95 | 300 ms | 317 ms |
| A first landing shifted over 10 mm along the normal | 919 | 133 |

An isolated participant had no other recorded hit in the preceding
1.225 s or following 1.23 s. Compare both shoes at their respective
first landings and count a response once if either exceeds 10 mm.
The clock includes steps already in flight. It does not measure a
person's reaction latency. A later blow can reverse an earlier one.
This is a check on staged movements and cannot validate measured forces,
long-term balance or injury risk.

## Full floor and loops

The [floor audit](../../scripts/audience/audit.mjs) sampled all 15,456
frames at 60 Hz. That includes 3,523,968 body evaluations and 34,299,458
nearby pair comparisons. No sampled marker crossed its review threshold.
The four marker separation rows use distances normalized by mean body
scale. The other rows use world distances. Numbers are rounded here.

| Check | Measured extreme | Review threshold |
| --- | ---: | ---: |
| Unreachable ankle distance | <0.001 mm | 0.1 mm maximum |
| Shoe pad penetration | <0.001 mm | 1 mm maximum |
| Consecutive flat support drift | 0.00585 mm | 1 mm maximum |
| Neighbour spacing outside a phrase | 492.79 mm | 450 mm minimum |
| Spacing during an active phrase | 1,310.92 mm | 1,180 mm minimum |
| Head to head | 258.34 mm | 226 mm minimum |
| Chest to chest | 339.12 mm | 300 mm minimum |
| Wrist to another head | 181.68 mm | 170 mm minimum |
| Ankle to another ankle | 142.55 mm | 128 mm minimum |

A close look at the shoe pads and head markers cannot rule out
intersections of the rendered clothes, fingers, elbows or shoes.
Intervals between samples can contain additional contacts.

The [GLB checks](../../scripts/audience/live-check.mjs) loaded the
exported animation through Three.js. The eleven single-person clips
accounted for 16,992 sampled frames at 480 Hz. The 40 s group loops used
240 Hz for 36 entrants and 120 Hz for all 228 people. Across the 13 files,
the maximum sampled planted ankle deviation was 0.594 mm, deepest pad
penetration 0.301 mm and maximum end-to-start channel discrepancy below
1e-12 after accounting for quaternion sign. The room viewer opened each
file offline. The group film matched at exactly 0 and 40 s before
encoding. The last encoded frame is one frame short of 40 s.

The original six-person export still passed 37,991 GLB pose evaluations.
A separate group bake and check with no supplied motion also passed.
These loops have a fixed 40 s group clock. They use the same simulation
as the live performance with a separate, repeating drive signal.

## Cameras and interaction

- The 64-cut studio had 18 selected pairs and 21 dancer shots covering
  19 distinct dancers. All 18 impacts and 21 dance subjects were captured
  at their peak times. Reordered seeks to 130.61 s gave identical image
  hashes for the collision, dancer and pit views. The camera editor
  loaded a cut list, changed shot 33, reversed its side, exported it and
  restored the edited file. Both languages, single-frame stepping,
  playback, TAB, a language change at 164.82 s and widths down to 390 px
  were checked offline.
- The pair viewer offered all 1,599 contacts. The selection by recording
  time, pair and group modes, frame stepping, speed, orbit and language
  changes were exercised. The motion comparison retained its edit markers.
- A first split view clipped 39 head markers near the frame edges.
  The [framing pass](../../src/band/crowd/replay-plan.ts) now predicts
  the projected positions of both heads and all four shoes. Two of the
  six chosen shots needed a wider view. No head marker was clipped in
  the final 2,160 frames. Each foot strip agreed with the isolated rig
  on every frame. The same checks passed at 720p30 for the automatic
  six-shot selection and one manually chosen English shot. A separate
  38-frame, 720p30 sound render exercised motion blur and the usual mix.

## Band checks

The shared drummer displayed Jungle Pocket. The other four characters
were the take's stored profiles. Repeating the instrument audit on the
last studio returned a byte-identical result to the previous local
studio before refining the leg fit. The three fretted parts had 784,
492 and 655 grips. Across 62,250 loaded pad samples on the 60 Hz grid,
the maximum gap was 0.912 mm. The string checker reported zero findings.
The checks use the plan and fitted instrument markers without making
a claim of identical fingering to the musicians in the recording.

The previously observed [drum limitation](band-stage.md) remains.
`TOOL_PAIR_PATH_CLEARANCE` reports two whole-stick proxy overlaps, worst
signed clearance −6.1 mm, at 52.358333 s on the score clock. This maps
to 52.22508 s on the recording. Three close views were inspected around
the crossing. Stick proxies do not determine actual mesh overlap.
No score, audio or hit time was moved.

Re-reading the supplied GP and SMF and repeating fret assignment gave the
same 136 bars, track event counts, voice, tempo map and three fretted
parts as the stored take. The MIDI hash, recording SHA-256 and WASM
identifier matched. The imported recording and the supplied MP3 were
also byte-identical. The matching plans verify the input and repeatability
of the fit. Comparing the animation with a particular player's fingers
would require a view of those hands.

## Tracking a whole visit

All 97 complete crossings had a recorded contact in this take. Eight
belonged to the original four people. The others were distributed over
53 people. The visit list covers 385 participant records for 352 distinct
collisions. In 33 cases both participants had qualifying visits. No
single visit involved more than seven different contact partners.

For the [visit list](../../scripts/audience/traffic.mjs), compare the
inside spans with the ellipse test on the interpolated source path at
60 Hz within each visit. All 28,359 samples agreed. One visit included a
second entry. The person displayed as #207 left at 242.122 s, came back
at 242.382 s and left again at 242.784 s. These are crossings of a fixed
measuring region, independent of the moving boundary in the shot.

- The offline pair inspector stepped through the start, main hit and
  return of all 97 visits. Time selection, a top view, hiding secondary
  contacts, the skeleton overlay, a language change, playback and seeking
  were checked. Returning to the same time gave identical pixels. The
  layout check included 320 px portrait and 740 × 355 landscape.
- An initial angle left only 29.59 reference pixels between two head
  markers. The [camera pass](../../scripts/audience/visit-camera.mjs)
  compares arcs over the time when both markers are visible. The planned
  minimum over 69,702 frames for all 97 visits at 60 Hz was 31.50 px.
  The marker diameter is at most 30 px in the 1920 × 1080 layout.
- A manual edit used `--visits 3,40,73,89`. The mint shirt followed
  #093 across the gap, #072 through a dance phrase, #080 through eight
  hits involving seven people and #207 through the re-entry. All four
  came from outside the original four. Each shot kept the concert and
  the corresponding rig at one recording time. The closest two marks
  were 45.07 px apart. All 3,451 head marks were inside the left view.
  The support mask agreed with the isolated rig on all 2,871 frames.
- The automatic English edit at 720p30 passed the same checks on 1,475
  frames. A 180-frame English pair replay before and after sharing the
  canvas utilities had the same marker bounds and decoded YUV SHA-256.

## Delivered movies

All eight H.264 movies were decoded at 1920 × 1080, 60 fps. The checks
compared 160 × 90 luma thumbnails on every frame. Of 30,711 frames, none
had mean luma below one and none exactly repeated the preceding thumbnail.
All four sound versions use the supplied recording encoded as AAC.

| Movie | Recording start | Video length | Frames | Audio windows | Minimum correlation |
| --- | ---: | ---: | ---: | ---: | ---: |
| Live | 0 s | 257.60 s | 15,456 | 64 | 0.997211 |
| Pit | 108 s | 46 s | 2,760 | 13 | 0.998946 |
| Contact | 157 s | 21 s | 1,260 | 7 | 0.997717 |
| Floor | 0 s | 28 s | 1,680 | 8 | 0.997571 |
| Club | Silent | 40 s | 2,400 | — | — |
| Study | Silent | 35.4 s | 2,124 | — | — |
| Replay | Silent | 36 s | 2,160 | — | — |
| Visits | Silent | 47.85 s | 2,871 | — | — |

Decode the recording and each mix to mono at 16 kHz. Remove the DC
component in 1.26 s windows and search within ±300 ms after applying
the start time. The best shift in all 92 measured windows was zero
samples. The maximum absolute difference between video packet presentation
time and the frame index divided by 60 was below 0.34 µs in these films.
This measures the media clocks. It cannot validate the visual timing of
each note. The final frame of the full film covers the end of the MP3.

A kick at 12.40 s showed several separate shoes in the initial five-tap
exposure. The [adaptive shutter](../../scripts/band-shutter.mjs) uses
15 taps during a featured phrase in the dancer view and 45 within 550 ms
of its focus time. Compare the JPEG luma crops against 65 taps. At
12.40 s the RMS difference in a 348 × 252 crop at (900, 650) fell from
8.503 to 0.872. At 12.35 s it fell from 5.160 to 0.639 in a 310 × 226
crop at (1160, 510). These are two image-space comparisons.

The update to Live touched eight 120-frame groups and the Pit edit
seven. The final counts at 5, 15 and 45 taps were 14,962 / 277 / 217
and 2,335 / 227 / 198. The unchanged 14,496 and 1,920 video packets
matched by SHA-256. Every video timestamp and duration matched. The
11,095 and 1,983 audio packets matched in content, timing and duration.

The local viewing page was exercised offline in Korean and English with
the final files. All eight selections and 19 links resolved. The six
pair and four visitor cues linked to the corresponding source times.
The checks also covered seeking, speed, switching films, language,
frame stepping, the expanded player and layouts down to 320 px.
The page, footage, numerical captures and personal assets remain local.

## Code checks

- `npm run typecheck` and `npm test -- --maxWorkers=2 --no-cache` passed.
  The suite had 1,169 tests in 136 files.
- `python -B -W error -m unittest discover -s scripts/audience/capture -v`
  passed five tests. Ruff 0.14.10 passed its checks and formatting check
  on the seven Python files with a 104-column format width.
- The change uses the take's existing WASM module. No Rust changes were needed.
