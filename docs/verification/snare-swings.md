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
