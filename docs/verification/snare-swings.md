# Fast snare returns and shared arm turns

Local follow-up for [#71](https://github.com/postmelee/drum-vrm/issues/71)
on 2026-12-17. Compare [v61](connected-strokes.md) at `5a99d34` with the
[v62 wrist arcs](../../specs/architecture/performance-expression.md#stroke-articulation)
on the same measured kit and four scores. The v62 WASM SHA-256 is
`58638c2ad713f4b2eb419f511fcb51e9ed43ae18267be1b7f0de194dc535c3c0`.
Regenerate prepared data from MIDI. The transfer shape remains format 11.

## What changed in the roll

In Transparent Girl 1, the hands alternate every 82.873 ms. An opposite
hit within 110 ms and 180 mm excluded the individual wrist pulse on
both hands. Inspect the entire 165.746 ms between strikes of one hand.
Let the stick turn about the solved wrist through the other hand's beat.
Keep the individual exclusion for flams and close crossings.

A first trial reached 64.64° on a shared wrist. A steep forearm at
the top of a return left too little room for another upward rotation.
Scale the entire arc by that posture and fade longer gaps out by 225 ms.
In the first excerpt, 24 of 26 returns gained height. The left return
at 56.931 s kept its original path because the wrist drop reached
53.4% of forearm length. At 58.589 s the left return retained its route
after the safety checks. In the second excerpt 26 of 27 returns changed.

Run `node scripts/stroke-review.mjs PREPARED_JSON 56.50 58.81 --returns`
with each matching WASM. Average all 26 complete native returns, including
unchanged ones. Use the exact endpoints and equal steps of at most 1 ms.
The reference hand direction comes from the calibrated forearm in the
grip frame. Undo the shortest rotation from the initial forearm direction
to the current one and take the largest angular separation of that hand
direction from its starting value. This measures relative swing in 3D.
It does not isolate anatomical flexion.

| Mean per return | v61 | v62 |
| --- | ---: | ---: |
| Peak tip rise (mm) | 93.0 | 180.3 |
| Time to peak (ms) | 85.0 | 84.7 |
| Shaft elevation range (°) | 15.3 | 29.6 |
| Hand swing relative to forearm (°) | 21.1 | 33.3 |
| Peak shaft speed (rad/s) | 6.98 | 11.73 |
| Peak tip speed (m/s) | 3.05 | 4.68 |
| First upward / last downward step (m/s, vertical) | 0.04 / 0.05 | 1.61 / 1.79 |
| Tip travel (mm) | 217.0 | 390.0 |
| Wrist / elbow travel (mm) | 128.2 / 103.3 | 128.2 / 103.3 |

Repeat on the preferred shared VRM at 120 Hz with each endpoint rounded
to the nearest frame. Measure rise above the target. At 56.50–58.81 s
mean peak rise went from 92.8 to 180.1 mm, shaft elevation range from
15.1° to 28.8° and relative hand swing from 20.2° to 31.6°. Wrist travel
went from 113.0 to 112.4 mm. Fitting the raised stick increased shared
elbow travel from 70.4 to 84.7 mm. At 67–69.5 s mean rise went from
90.0 to 176.1 mm and relative swing from 18.3° to 28.9°.

## Local visual review

The preferred shared VRM was confirmed before capture. The 24 s comparison
uses matching Clean cameras, 30 fps and the same WAV offset of +1.375 s.
Start at 1× with no blur. At 6 s compare the side view at 0.25×, then
repeat with blur from 12 s. At edit time 14.73 s the returning stick
rises well above the striking one. The two alternations are easier to
distinguish in the front view too. Check the second roll at 18 s.
The 9 s v62 comparison isolates the existing optional 90° export shutter.
With the center and four shutter samples, the maximum distance between
sampled native tip positions per frame averaged 8.66 → 14.77 mm over
134 hand-frames in the first roll. This is a world-space motion measure.
Visible blur also depends on the camera. Preview and shutter settings
are unchanged.

The separate full comparison keeps blur off through 6,101 frames and
includes the audio ending. Checked decoded frames, the held tail and
audio sync. Correlation with the source at five full-song windows
exceeded 0.9986 at 8 kHz mono. The short edits exceeded 0.9995 at 1×
and 0.9857 at 0.25× with proportionally slowed audio. Captures stay local.

## Shared joints and regression matrix

Spread the [shared grip turn](../../specs/architecture/rig-contract.md)
over a wider range of tip separations. Ease into axial roll at moderate
reach, with a higher onset for folded and extended arms. Applying the
same low onset everywhere increased an existing Andromeda elbow change
at 139.275 s from 22.13 to 29.90 mm. The reach-dependent onset retained
22.13 mm. No model names or frame history enter either adjustment.

Count changes in successive displacement vectors above 20 mm at 120 Hz,
across both arms and all nine shared profiles. This screen includes
intentional reversals. It measures a different property from travel.

| Score | Elbow samples | Wrist samples | Markers within 1 mm | Serial plan / prepared / worker restore (s) |
| --- | ---: | ---: | ---: | ---: |
| Transparent Girl 1 | 307 → 267 | 445 → 429 | 15,534 / 15,534 | 66.92 / 3.27 / 1.23 |
| Drummer 5, 5/8 | 165 → 154 | 254 → 252 | 14,769 / 14,769 | 49.88 / 2.41 / 0.94 |
| Andromeda | 120 → 115 | 406 → 403 | 6,093 / 6,093 | 23.15 / 3.04 / 0.49 |
| Tunnel | 208 → 206 | 468 → 459 | 8,802 / 8,802 | 29.70 / 2.31 / 0.52 |

All six newly flagged v61 samples fell below 20 mm. Of 2,373 flagged
samples, 100 went below the threshold and 12 others rose above it.
The eight new elbow and four new wrist samples reached 20.07–21.65 mm.
Inspect the demo left arm near 153.5 s and the right elbow at 107.525 s
in the 5/8 take. Combined counts fell on all profiles. One profile had
one additional wrist sample over the four scores. Peak wrist bend was
59.513°. Peak elbow displacement change stayed at 47.57 mm and peak
wrist change fell from 50.22 to 49.89 mm.

All 5,016 hit records, contact events and diagnostic lists matched v61.
Existing posture and equipment advisories remain. Across 2,466,941 samples
at 3,840 Hz, tool pair, tool-to-equipment and upper body core gaps stayed
above −1 µm. These checks do not certify skin or clothing clearance.
Native elbow and wrist positions matched v61 at every 120 Hz frame.
Native tip positions also matched around 58.9–59.3 s in the demo,
102–106 s on the quiet 5/8 take, 100.9–101.2 s in Tunnel and
116.9–117.5 s in Andromeda. The 17 demo hat accents retained 8.68 rad/s
mean peak shaft speed and one tip reversal each.

Forward and reverse evaluation matched on 77,095 native and 693,855
shared poses. Alternating seeks from both ends after worker restore
matched all native frames byte for byte. Times above are individual Node
WASM runs with concurrent checks. Browser selection latency remains
unmeasured. Rust release tests (498), Clippy, formatting, WASM and web
builds and the web suite (563 tests) passed.

## Shared elbow follow-up

Compare the shared adapter at `8de27af` with the local follow-up on
2026-12-17. Both runs used the same v62 WASM hash above, prepared plans,
native poses and nine fitted profiles. No change to strike times, native
motion, the export shutter or the prepared format was needed.

The lifted stick made the upper arm follow each reversal. Suppressing
axial grip roll reduced elbow travel but raised peak wrist bend from
42.38° to 58.84° in the first passage. Keep the grip and guide the elbow
around the fixed shoulder-to-wrist axis toward a steady direction relative
to the torso. The [roll envelope](../../specs/architecture/performance-expression.md#shared-elbow-posture)
also protects the pickup and release. Away from the roll, use the
[distance between sticks and reach](../../specs/architecture/rig-contract.md)
to ease grip opening, bend direction and axial rotation. An isolated
strike has no return to blend. This preserves the original single-hit
pose on both sides.

### Preferred shared VRM

Repeat the same-hand measurements above at 120 Hz with the nearest
frame at each endpoint. The columns give means per completed return.

| Demo time (s) | Returns | Elbow travel (mm) | Wrist travel (mm) | Tip rise (mm) | Shaft range (°) | Peak shaft speed (rad/s) | Relative hand swing (°) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 56.50–58.81 | 26 | 84.7 → 69.2 | 112.4 | 180.1 | 28.8 | 11.7 | 31.6 → 33.6 |
| 67–69.5 | 27 | 83.3 → 69.5 | 117.9 | 176.1 | 27.4 | 11.0 | 28.9 → 29.9 |

Single values were unchanged. The wrist positions, tip positions and tool
rotations matched exactly in both windows. Relative swing changes with
the forearm direction. For the 28 strictly alternating hits in each run,
sum travel of both elbows over complete frame intervals inside the first
and last hits. At 56.517–58.754 s it fell from 2.434 to 2.033 m (16.5%).
At 67.132–69.382 s it fell from 2.456 to 2.071 m (15.7%). Peak elbow
speed stayed near 3.62 and 3.35 m/s, respectively. Across the nine rigs
the tips matched during both runs. Three rigs with a subsequent cuff
correction showed wrist differences up to 4.77 mm between hits.

### Displacement changes at 120 Hz

Compare `|p[i+1] − 2p[i] + p[i−1]|` for the same score, rig, arm,
joint and frame. The eight elbow and four wrist samples newly above
20 mm in v62 all fell below it. No new sample crossed the threshold
relative to either v62 or v61.

| Score | Elbow samples above 20 mm | Wrist samples above 20 mm | Markers within 1 mm |
| --- | ---: | ---: | ---: |
| Transparent Girl 1 | 267 → 245 | 429 → 421 | 15,534 / 15,534 |
| Drummer 5, 5/8 | 154 → 112 | 252 → 249 | 14,769 / 14,769 |
| Andromeda | 115 → 110 | 403 → 401 | 6,093 / 6,093 |
| Tunnel | 206 → 206 | 459 → 458 | 8,802 / 8,802 |

The 12 samples appear in the following order in the local quarter-speed
comparison. Two cuts each cover two measurements on the same rig.

| Edit (s) | Score | Source (s) | Joint | Change (mm) |
| ---: | --- | ---: | --- | ---: |
| 1.6 | Transparent Girl 1 | 153.458 | Left elbow | 21.579 → 19.661 |
| 1.6 | Transparent Girl 1 | 153.458 | Left wrist | 20.698 → 19.500 |
| 4.8 | Transparent Girl 1 | 153.500 | Left elbow | 21.414 → 19.894 |
| 5.0 | Transparent Girl 1 | 153.550 | Left elbow | 20.364 → 19.174 |
| 8.0 | Transparent Girl 1 | 153.550 | Left wrist | 20.107 → 18.580 |
| 11.2 | Drummer 5, 5/8 | 52.283 | Right elbow | 20.204 → 19.877 |
| 14.4 | Drummer 5, 5/8 | 107.525 | Right elbow | 21.655 → 19.608 |
| 17.6 | Drummer 5, 5/8 | 124.883 | Right elbow | 20.161 → 18.920 |
| 20.8 | Drummer 5, 5/8 | 144.875 | Right elbow | 20.091 → 18.058 |
| 24.0 | Andromeda | 0.033 | Right wrist | 20.069 → 19.919 |
| 27.2 | Andromeda | 18.933 | Left elbow | 20.963 → 19.369 |
| 30.4 | Andromeda | 82.200 | Right wrist | 20.290 → 19.919 |

The screen still flags 2,202 samples, including nearby rapid reversals.
Peak wrist bend remained 59.513°. Forward and reverse replay matched
on all 693,855 shared poses. All 45,198 markers passed. These measurements
cannot establish skin or garment clearance. The web build and 565 web
tests passed. The final replay after excluding isolated strikes matched
the comparison pose buffers byte for byte.

Both 1080p comparisons stay private. The preferred VRM edit is 26 s at
60 fps with synchronized audio. The right and left elbow close-ups
start at 3 and 16 s. Graphs show one arm over the displayed shot.
Decoded audio correlations with the aligned WAV exceeded 0.999 at
normal speed and 0.986 at quarter speed. The silent 32 s edit at
30 fps covers seven profiles. White dots identify the measured
samples. Review covered all ten cuts and 33 decoded frame pairs at
the targets and adjacent frames.

## Separating joint pops from strokes

Compare `e72bec0` with the [free arm guides](../../crates/drum-engine/src/free_turn.rs)
and [shared reach changes](../../src/rig-shared.ts). Build this change
against that commit to isolate it from simultaneous MIDI work. The
v62 release WASM SHA-256 for this comparison is
`fe94198149c5609b941bb6f535243b6e5f030ec5da08d51b79a2c3c88d2ae58b`.
Regenerate from MIDI. Keep the same four arrangements, nine shared rigs
and 120 Hz grid starting at −0.5 s. The arm guides are derived on load.

### Screening the movements

The 2,202 flags above map to 578 distinct score, arm, joint and frame
combinations, or 465 if both joints count together. Retain every flag
for the comparison, including strikes. For each sample compare adjacent
tip displacements, distance in time to the nearest strike of that hand,
native arm motion and the result on each shared rig.

- A reversing stick at a strike or rebound can have high displacement
  change. Skip those turns in the native travel search. Look for an elbow
  or wrist doubling back while the bead carries on. Compare both joins
  as well as the middle of each proposed correction.
- Check optional forearm turns on a waiting hand separately. In the
  demo at 153.5 s the grip kept turning and returning while the tip
  barely moved. On distant reaches a short arm could instead run out
  of elbow bend. Compare the clavicle, wrist and tip together.
- A single queue of 32 trials resolved 341 flags. Expanding it to 128
  introduced three new flags in Tunnel. Reserving 32 trials each for
  elbow guides and wrist pivots let smaller wrist turns through. On
  the 5/8 take at 35.317–35.400 s peak shared wrist change fell from
  35.30 to 8.70 mm. At 59.867–59.983 s it fell from 28.66 to 13.28 mm.

| Score | Elbow flags | Wrist flags |
| --- | ---: | ---: |
| Transparent Girl 1 | 245 → 226 | 421 → 378 |
| Drummer 5, 5/8 | 112 → 37 | 249 → 188 |
| Andromeda | 110 → 84 | 401 → 389 |
| Tunnel | 206 → 132 | 458 → 313 |

In total 194 elbow and 261 wrist samples fell below the 20 mm threshold.
No new sample exceeded it. The remaining 1,747 include 348 distinct
score, arm and frame combinations. Of the original flags, 715 were
within 25 ms of a same-hand strike and 24 more had opposing native tip
steps. Of the 455 resolved flags, 451 came from outside these groups.
The shared shoulder can change the arm during a rebound even when the
native guide skips it. The striking arm's pose at impact stayed exact.

Keep the unresolved cases visible.
At 124.692 s on the 5/8 take the turn eased, but the wrist still reverses
at 124.742 s. In Tunnel the left elbow still peaks at 31.47 mm on the
sixth shot's rig at 53.550 s, 21 ms before the next snare. A brief
approach of the two shared shafts within 12 mm also persists near
the waiting grip in shot 10. These checks cannot establish skin or
clothing clearance or classify all remaining turns as intentional.

### Preserving the stroke

During the two strictly alternating runs above, all 4,842 in-run
shared poses matched exactly across the nine rigs. The preferred
VRM kept mean tip rises of 180.1 and 176.1 mm, pitch ranges of 28.8°
and 27.4° and mean peak shaft speeds of 11.7 and 11.0 rad/s. A right
arm adjustment at 69.400–69.450 s follows the final strike. Peak
shared wrist bend across all scores went from 59.513° to 59.535°.

Hit records and contact events matched. Across 2,466,941 native samples
at 3,840 Hz no tool pair, tool against equipment or upper body core
gap fell below −1 µm. The broader planner diagnostics remain. The
demo's posture count fell from 496 to 492 and Andromeda's equipment
warnings from five to two. Other diagnostic records matched.

All 45,198 contact markers passed the 1 mm check. The striking arm
and tool orientation matched exactly on all 30,060 shared hand
contacts. Between hits, nine native and 114 shared tip samples
differed by up to 0.014 and 0.035 mm respectively. Alternating seeks
after worker restore matched all 77,095 native poses. Forward and
reverse shared replay matched all 693,855 poses. Rust formatting,
501 release tests, Clippy with warnings denied and 569 web tests passed.

### Private comparison

The 52 s silent H.264 edit at 1080p60 uses the same view, score time and
rig on both sides. Each shot runs for 2 s at speed, then repeats 800 ms
at quarter speed. Dots mark the frame under test. Values below are the
displacement changes in mm on the displayed rig at that frame.

| Quarter-speed marker (s) | Score | Source (s) | Arm | Elbow | Wrist |
| ---: | --- | ---: | --- | ---: | ---: |
| 3.6 | Tunnel | 59.942 | Right | | 49.89 → 3.27 |
| 8.8 | Tunnel | 47.925 | Right | 47.57 → 6.12 | |
| 14.0 | Transparent Girl 1 | 153.458 | Left | 21.73 → 0.76 | 20.53 → 3.14 |
| 19.2 | Drummer 5 | 165.858 | Right | 37.68 → 4.38 | 44.17 → 4.76 |
| 24.4 | Drummer 5 | 110.283 | Right | 23.92 → 3.41 | |
| 29.6 | Tunnel | 53.475 | Left | 29.98 → 3.89 | |
| 34.8 | Andromeda | 21.725 | Right | 22.96 → 0.47 | |
| 40.0 | Tunnel | 37.617 | Right | 21.84 → 1.84 | 21.92 → 1.94 |
| 45.2 | Transparent Girl 1 | 59.100 | Right | | 45.72 → 3.38 |
| 50.4 | Tunnel | 48.567 | Right | | 22.72 → 7.10 |

Matched the two sets of source frames and the final rig buffers.
Reviewed all ten shots, 60 decoded pairs across both speeds and the
updated frame at 15.65 s. Maximum measured bone error in 4,800
captured poses stayed below 0.00025 mm. Keep the edit, source frames,
per-rig measurements and original media private.

## Two transitions before integration

Compare `efbe6fc` with the [two additional arm guides](../../crates/drum-engine/src/free_turn.rs).
Build on the frozen performance sources to exclude unrelated MIDI and
viewer work in progress. The comparison WASM SHA-256 is
`239779e64b2b13defd73899cc876442b9273b536214c1b4c8d30a82cd18d9b33`.
Use the same 120 Hz displacement change and timeline as above.

| Source | Joint on the displayed rig | Before (mm) | After (mm) | 1× / ¼× in edit (s) |
| --- | --- | ---: | ---: | --- |
| Drummer 5 at 124.742 s | Preferred VRM, right wrist | 34.99 | 6.14 | 2 / 7 |
| Tunnel at 53.550 s | Previous shot 6 rig, left elbow | 31.47 | 4.30 | 12 / 17 |

In the 5/8 take the previous pivot ended at 124.725 s. A wider
correction would overlap it. A straight route toward the next grip
failed the stick separation check. Move the second grip along a short
outward arc around the same moving tip. The earlier correction at
124.692 s stayed intact. The preferred rig's elbow change at the
second turn also fell from 25.45 to 4.75 mm.

The left elbow in Tunnel doubled back while the wrist and bead were
descending toward the snare at 53.571375 s. Preserve the wrist and tool
in the native solve and guide only the bend plane. The earlier elbow
correction at 53.475 s stayed intact. On another rig the left wrist
still turns by 22.12 mm at 53.558 s and continues toward the strike.
The separate turn at 123.025 s in the 5/8 take is outside these changes.

### Checking between frames

Sample 513 native poses per guide at 15,360 Hz. The 5/8 minimum physical
stick gap rose from 1.914 to 2.003 mm. The broader wrist-to-tip segment
proxy still overlaps, with the worst value improving from −6.319 to
−6.137 mm. An earlier 10 mm outward and forward trial made this proxy
up to 0.031 mm worse at some intermediate instants. The selected
15 mm outward and 13 mm forward targets avoided those losses.
Minimum equipment clearance stayed at 18.027 mm on the take and
1.933 mm in Tunnel. Both tip trajectories matched across the samples.

Slide the 120 Hz three-position measurement over the same dense grid
using 128 ticks on each side. Across all phases the native peak fell
from 25.42 to 10.21 mm at the right wrist and from 120.30 to 23.99 mm
at the left elbow. These peaks are separate from the displayed rigs'
values on the original grid.

### Freeze for the camera integration

Across the four scores only three 120 Hz samples per transition and
rig changed, 54 shared poses in total. Of the 1,747 flags, 14 elbow
and nine wrist samples cleared 20 mm with no new flags. The remaining
1,724 include intentional strikes and unresolved motion. Both demo
rolls matched all 4,842 shared poses. Maximum wrist bend stayed at
59.535°. Tip positions and all 45,198 event poses matched exactly.
All markers passed within 1 mm. The MIDI hit lists, contact events
and planner diagnostics matched the parent.

Worker restoration and alternating seeks matched 77,095 native poses.
Forward and reverse evaluation matched 693,855 shared poses.
No physical tool pair, tool against equipment or core clearance fell
below −1 µm across 2,466,941 native poses at 3,840 Hz. The isolated
build passed Rust formatting, 503 release tests, Clippy with warnings
denied, type checking, the web build and 565 web tests.

The local silent comparison is 20 s of H.264 at 1080p60. Verify both
camera windows against the final pose hashes and inspect 44 decoded
frame pairs. The 960 source times kept both tips identical. Maximum
bone error over 1,920 captured poses was under 0.00017 mm. The fixed
views make the sudden elbow return and wrist flick easier to compare
at quarter speed. A full-song review with the integrated camera and
audio still belongs to the release candidate.
